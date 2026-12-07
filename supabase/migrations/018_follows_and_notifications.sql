-- Follow system, per-user 3-level notification bell (off / in_app / push),
-- in-app notification center, reply push preferences, block integration,
-- and FCM device token registry with atomic webhook push claim.
-- Apply after 001–017. Private library notes and private libraries NEVER emit notifications.
begin;

-- 1. Core tables (locked inside mml_private; exposed strictly via validated RPCs)

create table if not exists mml_private.user_follows (
    follower_id uuid not null references auth.users(id) on delete cascade,
    followed_id uuid not null references auth.users(id) on delete cascade,
    notify_level text not null default 'in_app' check (notify_level in ('off', 'in_app', 'push')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (follower_id, followed_id),
    constraint mml_follow_not_self check (follower_id <> followed_id)
);
alter table mml_private.user_follows enable row level security;
revoke all on mml_private.user_follows from public, anon, authenticated;

create index if not exists mml_follows_followed_notify_idx
    on mml_private.user_follows (followed_id, notify_level, created_at desc);

create index if not exists mml_follows_follower_created_idx
    on mml_private.user_follows (follower_id, created_at desc);

create table if not exists mml_private.notification_prefs (
    user_id uuid primary key references auth.users(id) on delete cascade,
    reply_push boolean not null default true,
    reply_in_app boolean not null default true,
    follow_in_app boolean not null default true,
    updated_at timestamptz not null default now()
);
alter table mml_private.notification_prefs enable row level security;
revoke all on mml_private.notification_prefs from public, anon, authenticated;

create table if not exists mml_private.device_push_tokens (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    token text not null unique check (char_length(token) between 20 and 512 and token !~ '[[:cntrl:]\s]'),
    platform text not null default 'android' check (platform in ('android', 'web')),
    locale text not null default 'tr' check (locale in ('tr', 'en')),
    updated_at timestamptz not null default now()
);
alter table mml_private.device_push_tokens enable row level security;
revoke all on mml_private.device_push_tokens from public, anon, authenticated;

create index if not exists mml_push_tokens_user_idx
    on mml_private.device_push_tokens (user_id, updated_at desc);

create table if not exists mml_private.user_notifications (
    id uuid primary key default gen_random_uuid(),
    recipient_id uuid not null references auth.users(id) on delete cascade,
    actor_id uuid references auth.users(id) on delete set null,
    kind text not null check (kind in ('reply', 'post', 'review', 'follow')),
    target_review_id uuid references mml_private.movie_reviews(id) on delete cascade,
    target_reply_id uuid references mml_private.review_replies(id) on delete cascade,
    target_tmdb_id bigint,
    excerpt text not null default '' check (char_length(excerpt) <= 180),
    send_push boolean not null default false,
    push_dispatched_at timestamptz,
    read_at timestamptz,
    created_at timestamptz not null default now()
);
alter table mml_private.user_notifications enable row level security;
revoke all on mml_private.user_notifications from public, anon, authenticated;

create index if not exists mml_notifs_recipient_created_idx
    on mml_private.user_notifications (recipient_id, created_at desc, id desc);

create index if not exists mml_notifs_recipient_unread_idx
    on mml_private.user_notifications (recipient_id)
    where read_at is null;

create index if not exists mml_notifs_created_idx
    on mml_private.user_notifications (created_at);

-- 2. Internal helpers & triggers (block hygiene, reply & post fan-out, 60-day retention)

create or replace function mml_private.is_blocked_pair(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists(
        select 1 from mml_private.user_blocks b
        where (b.blocker_id = p_a and b.blocked_user_id = p_b)
           or (b.blocker_id = p_b and b.blocked_user_id = p_a)
    );
$$;
revoke all on function mml_private.is_blocked_pair(uuid, uuid) from public, anon, authenticated;

create or replace function mml_private.prune_old_notifications()
returns void language sql security definer set search_path = '' as $$
    delete from mml_private.user_notifications
    where created_at < now() - interval '60 days';
$$;
revoke all on function mml_private.prune_old_notifications() from public, anon, authenticated;

-- When a user blocks someone, immediately sever follows in both directions
create or replace function mml_private.trg_block_clears_follows()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    delete from mml_private.user_follows
    where (follower_id = new.blocker_id and followed_id = new.blocked_user_id)
       or (follower_id = new.blocked_user_id and followed_id = new.blocker_id);
    return new;
end;
$$;
revoke all on function mml_private.trg_block_clears_follows() from public, anon, authenticated;

drop trigger if exists mml_trg_block_clears_follows on mml_private.user_blocks;
create trigger mml_trg_block_clears_follows
    after insert on mml_private.user_blocks
    for each row execute function mml_private.trg_block_clears_follows();

-- When someone replies to your review or feed post -> notify parent author (default phone push ON)
create or replace function mml_private.trg_notify_on_reply()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    parent_rev mml_private.movie_reviews%rowtype;
    pref_reply_push boolean := true;
    pref_reply_in_app boolean := true;
    safe_excerpt text;
begin
    if new.status <> 'visible' then
        return new;
    end if;
    select * into parent_rev from mml_private.movie_reviews where id = new.review_id;
    if not found or parent_rev.user_id = new.user_id then
        return new;
    end if;
    if mml_private.is_blocked_pair(parent_rev.user_id, new.user_id) then
        return new;
    end if;

    select coalesce(np.reply_push, true), coalesce(np.reply_in_app, true)
    into pref_reply_push, pref_reply_in_app
    from mml_private.notification_prefs np
    where np.user_id = parent_rev.user_id;

    if not found then
        pref_reply_push := true;
        pref_reply_in_app := true;
    end if;

    if not pref_reply_in_app and not pref_reply_push then
        return new;
    end if;

    -- Never leak spoiler body into notification excerpt / lock screen
    safe_excerpt := case
        when new.is_spoiler then ''
        else left(regexp_replace(coalesce(new.body, ''), '\s+', ' ', 'g'), 140)
    end;

    insert into mml_private.user_notifications(
        recipient_id, actor_id, kind, target_review_id, target_reply_id, target_tmdb_id, excerpt, send_push
    ) values (
        parent_rev.user_id,
        new.user_id,
        'reply',
        parent_rev.id,
        new.id,
        parent_rev.tmdb_id,
        safe_excerpt,
        pref_reply_push
    );
    return new;
end;
$$;
revoke all on function mml_private.trg_notify_on_reply() from public, anon, authenticated;

drop trigger if exists mml_trg_notify_on_reply on mml_private.review_replies;
create trigger mml_trg_notify_on_reply
    after insert on mml_private.review_replies
    for each row execute function mml_private.trg_notify_on_reply();

-- When a followed user creates a new public feed post or movie review -> fan out to followers with bell on
create or replace function mml_private.trg_notify_on_post()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    notif_kind text;
    safe_excerpt text;
begin
    if new.status <> 'visible' then
        return new;
    end if;
    notif_kind := case when new.kind = 'feed' then 'post' else 'review' end;
    safe_excerpt := case
        when new.is_spoiler then ''
        else left(regexp_replace(coalesce(new.body, ''), '\s+', ' ', 'g'), 140)
    end;

    insert into mml_private.user_notifications(
        recipient_id, actor_id, kind, target_review_id, target_tmdb_id, excerpt, send_push
    )
    select
        f.follower_id,
        new.user_id,
        notif_kind,
        new.id,
        new.tmdb_id,
        safe_excerpt,
        (f.notify_level = 'push')
    from mml_private.user_follows f
    where f.followed_id = new.user_id
      and f.follower_id <> new.user_id
      and f.notify_level in ('in_app', 'push')
      and not mml_private.is_blocked_pair(f.follower_id, new.user_id)
    limit 2000;

    return new;
end;
$$;
revoke all on function mml_private.trg_notify_on_post() from public, anon, authenticated;

drop trigger if exists mml_trg_notify_on_post on mml_private.movie_reviews;
create trigger mml_trg_notify_on_post
    after insert on mml_private.movie_reviews
    for each row execute function mml_private.trg_notify_on_post();

-- When someone follows you -> gentle in-app notification (debounced 24h per pair to prevent follow/unfollow spam)
create or replace function mml_private.trg_notify_on_follow()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    pref_follow boolean := true;
begin
    if new.follower_id = new.followed_id then
        return new;
    end if;
    if mml_private.is_blocked_pair(new.follower_id, new.followed_id) then
        return new;
    end if;
    select coalesce(np.follow_in_app, true) into pref_follow
    from mml_private.notification_prefs np
    where np.user_id = new.followed_id;
    if not found then
        pref_follow := true;
    end if;
    if not pref_follow then
        return new;
    end if;
    if exists(
        select 1 from mml_private.user_notifications n
        where n.recipient_id = new.followed_id
          and n.actor_id = new.follower_id
          and n.kind = 'follow'
          and n.created_at > now() - interval '24 hours'
    ) then
        return new;
    end if;
    insert into mml_private.user_notifications(
        recipient_id, actor_id, kind, excerpt, send_push
    ) values (
        new.followed_id, new.follower_id, 'follow', '', false
    );
    return new;
end;
$$;
revoke all on function mml_private.trg_notify_on_follow() from public, anon, authenticated;

drop trigger if exists mml_trg_notify_on_follow on mml_private.user_follows;
create trigger mml_trg_notify_on_follow
    after insert on mml_private.user_follows
    for each row execute function mml_private.trg_notify_on_follow();

-- 3. Public & Authenticated RPCs

create or replace function public.mml_follow_status(p_username text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    viewer uuid := auth.uid();
    handle text := lower(btrim(coalesce(p_username, '')) collate "C");
    target_user uuid;
    f_count int := 0;
    ing_count int := 0;
    is_following boolean := false;
    cur_level text := 'in_app';
    is_blocked boolean := false;
begin
    if handle = '' or not (handle collate "C" ~ '^[a-z][a-z0-9_]{2,23}$') then
        raise exception using errcode='22023', message='invalid_username';
    end if;
    select u.user_id into target_user from mml_private.usernames u where u.username = handle;
    if target_user is null then
        raise exception using errcode='22023', message='not_found';
    end if;

    select count(*)::int into f_count from mml_private.user_follows where followed_id = target_user;
    select count(*)::int into ing_count from mml_private.user_follows where follower_id = target_user;

    if viewer is not null and viewer <> target_user then
        is_blocked := mml_private.is_blocked_pair(viewer, target_user);
        if not is_blocked then
            select true, f.notify_level
            into is_following, cur_level
            from mml_private.user_follows f
            where f.follower_id = viewer and f.followed_id = target_user;
            if not found then
                is_following := false;
                cur_level := 'in_app';
            end if;
        end if;
    end if;

    return jsonb_build_object(
        'username', handle,
        'following', is_following,
        'notify_level', cur_level,
        'follower_count', f_count,
        'following_count', ing_count,
        'can_follow', (viewer is not null and viewer <> target_user and not is_blocked),
        'is_self', (viewer is not null and viewer = target_user),
        'blocked', is_blocked
    );
end;
$$;
revoke all on function public.mml_follow_status(text) from public, anon, authenticated;
grant execute on function public.mml_follow_status(text) to anon, authenticated;

create or replace function public.mml_set_follow(
    p_username text,
    p_following boolean default true,
    p_notify_level text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    handle text := lower(btrim(coalesce(p_username, '')) collate "C");
    target_user uuid;
    eff_level text;
    f_count int := 0;
    ing_count int := 0;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if handle = '' or not (handle collate "C" ~ '^[a-z][a-z0-9_]{2,23}$') then
        raise exception using errcode='22023', message='invalid_username';
    end if;
    select u.user_id into target_user from mml_private.usernames u where u.username = handle;
    if target_user is null then
        raise exception using errcode='22023', message='not_found';
    end if;
    if target_user = owner_id then
        raise exception using errcode='22023', message='cannot_follow_self';
    end if;
    if mml_private.is_blocked_pair(owner_id, target_user) then
        raise exception using errcode='42501', message='blocked_user';
    end if;

    if coalesce(p_following, true) then
        eff_level := coalesce(nullif(btrim(p_notify_level), ''), '');
        if eff_level <> '' and eff_level not in ('off', 'in_app', 'push') then
            raise exception using errcode='22023', message='invalid_notify_level';
        end if;
        if eff_level = '' then
            insert into mml_private.user_follows(follower_id, followed_id, notify_level)
            values (owner_id, target_user, 'in_app')
            on conflict (follower_id, followed_id) do update
                set updated_at = now()
            returning notify_level into eff_level;
        else
            insert into mml_private.user_follows(follower_id, followed_id, notify_level)
            values (owner_id, target_user, eff_level)
            on conflict (follower_id, followed_id) do update
                set notify_level = excluded.notify_level, updated_at = now()
            returning notify_level into eff_level;
        end if;
    else
        delete from mml_private.user_follows
        where follower_id = owner_id and followed_id = target_user;
        eff_level := 'off';
    end if;

    select count(*)::int into f_count from mml_private.user_follows where followed_id = target_user;
    select count(*)::int into ing_count from mml_private.user_follows where follower_id = target_user;

    return jsonb_build_object(
        'username', handle,
        'following', coalesce(p_following, true),
        'notify_level', eff_level,
        'follower_count', f_count,
        'following_count', ing_count
    );
end;
$$;
revoke all on function public.mml_set_follow(text, boolean, text) from public, anon, authenticated;
grant execute on function public.mml_set_follow(text, boolean, text) to authenticated;

create or replace function public.mml_my_follow_lists(
    p_tab text default 'following',
    p_limit int default 60,
    p_offset int default 0
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    tab text := case when p_tab = 'followers' then 'followers' else 'following' end;
    cap int := greatest(1, least(coalesce(p_limit, 60), 100));
    skip int := greatest(0, coalesce(p_offset, 0));
    f_count int := 0;
    ing_count int := 0;
    items jsonb := '[]'::jsonb;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;

    select count(*)::int into f_count from mml_private.user_follows where followed_id = owner_id;
    select count(*)::int into ing_count from mml_private.user_follows where follower_id = owner_id;

    if tab = 'following' then
        select coalesce(jsonb_agg(row_json order by created_at desc), '[]'::jsonb)
        into items
        from (
            select
                f.created_at,
                (
                    mml_private.author_public_info(f.followed_id) ||
                    jsonb_build_object(
                        'notify_level', f.notify_level,
                        'i_follow', true,
                        'follows_me', exists(
                            select 1 from mml_private.user_follows rf
                            where rf.follower_id = f.followed_id and rf.followed_id = owner_id
                        ),
                        'is_public', coalesce((select p.is_public from mml_private.profiles p where p.user_id = f.followed_id), false),
                        'created_at', f.created_at
                    )
                ) as row_json
            from mml_private.user_follows f
            join mml_private.usernames u on u.user_id = f.followed_id
            where f.follower_id = owner_id
              and not mml_private.is_blocked_pair(owner_id, f.followed_id)
            order by f.created_at desc
            limit cap offset skip
        ) sub;
    else
        select coalesce(jsonb_agg(row_json order by created_at desc), '[]'::jsonb)
        into items
        from (
            select
                f.created_at,
                (
                    mml_private.author_public_info(f.follower_id) ||
                    jsonb_build_object(
                        'notify_level', coalesce((
                            select mf.notify_level from mml_private.user_follows mf
                            where mf.follower_id = owner_id and mf.followed_id = f.follower_id
                        ), 'off'),
                        'i_follow', exists(
                            select 1 from mml_private.user_follows mf
                            where mf.follower_id = owner_id and mf.followed_id = f.follower_id
                        ),
                        'follows_me', true,
                        'is_public', coalesce((select p.is_public from mml_private.profiles p where p.user_id = f.follower_id), false),
                        'created_at', f.created_at
                    )
                ) as row_json
            from mml_private.user_follows f
            join mml_private.usernames u on u.user_id = f.follower_id
            where f.followed_id = owner_id
              and not mml_private.is_blocked_pair(owner_id, f.follower_id)
            order by f.created_at desc
            limit cap offset skip
        ) sub;
    end if;

    return jsonb_build_object(
        'tab', tab,
        'follower_count', f_count,
        'following_count', ing_count,
        'rows', items
    );
end;
$$;
revoke all on function public.mml_my_follow_lists(text, int, int) from public, anon, authenticated;
grant execute on function public.mml_my_follow_lists(text, int, int) to authenticated;

create or replace function public.mml_unread_notification_count()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    cnt int := 0;
begin
    if owner_id is null then
        return jsonb_build_object('unread_count', 0);
    end if;
    select count(*)::int into cnt
    from mml_private.user_notifications n
    where n.recipient_id = owner_id and n.read_at is null;
    return jsonb_build_object('unread_count', cnt);
end;
$$;
revoke all on function public.mml_unread_notification_count() from public, anon, authenticated;
grant execute on function public.mml_unread_notification_count() to authenticated;

create or replace function public.mml_list_notifications(
    p_limit int default 30,
    p_unread_only boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    cap int := greatest(1, least(coalesce(p_limit, 30), 60));
    unread_cnt int := 0;
    items jsonb := '[]'::jsonb;
    pref_row mml_private.notification_prefs%rowtype;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;

    -- Opportunistic lightweight cleanup of 60d+ old rows
    delete from mml_private.user_notifications
    where recipient_id = owner_id and created_at < now() - interval '60 days';

    select count(*)::int into unread_cnt
    from mml_private.user_notifications
    where recipient_id = owner_id and read_at is null;

    select * into pref_row from mml_private.notification_prefs where user_id = owner_id;

    select coalesce(jsonb_agg(row_json order by created_at desc, id desc), '[]'::jsonb)
    into items
    from (
        select
            n.created_at,
            n.id,
            jsonb_build_object(
                'id', n.id,
                'kind', n.kind,
                'actor', case
                    when n.actor_id is not null then mml_private.author_public_info(n.actor_id)
                    else jsonb_build_object('username', '', 'display_name', '', 'avatar_id', 'cat-luna')
                end,
                'target_review_id', n.target_review_id,
                'target_reply_id', n.target_reply_id,
                'target_tmdb_id', n.target_tmdb_id,
                'excerpt', n.excerpt,
                'send_push', n.send_push,
                'read', (n.read_at is not null),
                'read_at', n.read_at,
                'created_at', n.created_at
            ) as row_json
        from mml_private.user_notifications n
        where n.recipient_id = owner_id
          and (not coalesce(p_unread_only, false) or n.read_at is null)
          and (n.actor_id is null or not mml_private.is_blocked_pair(owner_id, n.actor_id))
        order by n.created_at desc, n.id desc
        limit cap
    ) sub;

    return jsonb_build_object(
        'unread_count', unread_cnt,
        'prefs', jsonb_build_object(
            'reply_push', coalesce(pref_row.reply_push, true),
            'reply_in_app', coalesce(pref_row.reply_in_app, true),
            'follow_in_app', coalesce(pref_row.follow_in_app, true)
        ),
        'items', items
    );
end;
$$;
revoke all on function public.mml_list_notifications(int, boolean) from public, anon, authenticated;
grant execute on function public.mml_list_notifications(int, boolean) to authenticated;

create or replace function public.mml_mark_notifications_read(p_ids uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    unread_cnt int := 0;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;

    if p_ids is null or cardinality(p_ids) = 0 then
        update mml_private.user_notifications
        set read_at = now()
        where recipient_id = owner_id and read_at is null;
    else
        update mml_private.user_notifications
        set read_at = now()
        where recipient_id = owner_id and read_at is null and id = any(p_ids);
    end if;

    select count(*)::int into unread_cnt
    from mml_private.user_notifications
    where recipient_id = owner_id and read_at is null;

    return jsonb_build_object('ok', true, 'unread_count', unread_cnt);
end;
$$;
revoke all on function public.mml_mark_notifications_read(uuid[]) from public, anon, authenticated;
grant execute on function public.mml_mark_notifications_read(uuid[]) to authenticated;

create or replace function public.mml_update_notification_prefs(
    p_reply_push boolean default true,
    p_reply_in_app boolean default true,
    p_follow_in_app boolean default true
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    insert into mml_private.notification_prefs(user_id, reply_push, reply_in_app, follow_in_app, updated_at)
    values (owner_id, coalesce(p_reply_push, true), coalesce(p_reply_in_app, true), coalesce(p_follow_in_app, true), now())
    on conflict (user_id) do update
        set reply_push = excluded.reply_push,
            reply_in_app = excluded.reply_in_app,
            follow_in_app = excluded.follow_in_app,
            updated_at = now();
    return jsonb_build_object(
        'reply_push', coalesce(p_reply_push, true),
        'reply_in_app', coalesce(p_reply_in_app, true),
        'follow_in_app', coalesce(p_follow_in_app, true)
    );
end;
$$;
revoke all on function public.mml_update_notification_prefs(boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mml_update_notification_prefs(boolean, boolean, boolean) to authenticated;

create or replace function public.mml_register_push_token(
    p_token text,
    p_platform text default 'android',
    p_locale text default 'tr'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    clean_tok text := btrim(coalesce(p_token, ''));
    eff_platform text := case when p_platform = 'web' then 'web' else 'android' end;
    eff_locale text := case when p_locale = 'en' then 'en' else 'tr' end;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if char_length(clean_tok) < 20 or char_length(clean_tok) > 512 or clean_tok ~ '[[:cntrl:]\s]' then
        raise exception using errcode='22023', message='invalid_token';
    end if;

    insert into mml_private.device_push_tokens(user_id, token, platform, locale, updated_at)
    values (owner_id, clean_tok, eff_platform, eff_locale, now())
    on conflict (token) do update
        set user_id = excluded.user_id,
            platform = excluded.platform,
            locale = excluded.locale,
            updated_at = now();

    -- Keep at most 6 active device tokens per user (prunes oldest stale installs)
    delete from mml_private.device_push_tokens
    where id in (
        select id from mml_private.device_push_tokens
        where user_id = owner_id
        order by updated_at desc
        offset 6
    );

    return jsonb_build_object('registered', true, 'platform', eff_platform);
end;
$$;
revoke all on function public.mml_register_push_token(text, text, text) from public, anon, authenticated;
grant execute on function public.mml_register_push_token(text, text, text) to authenticated;

create or replace function public.mml_unregister_push_token(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    clean_tok text := btrim(coalesce(p_token, ''));
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if clean_tok <> '' then
        delete from mml_private.device_push_tokens where user_id = owner_id and token = clean_tok;
    end if;
    return jsonb_build_object('unregistered', true);
end;
$$;
revoke all on function public.mml_unregister_push_token(text) from public, anon, authenticated;
grant execute on function public.mml_unregister_push_token(text) to authenticated;

-- 4. Service-role-only FCM Push Claim & Stale Token Cleanup (called by Cloudflare Worker)

create or replace function public.mml_claim_push_notification(p_notification_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    notif mml_private.user_notifications%rowtype;
    actor_info jsonb;
    actor_name text;
    actor_handle text;
    toks jsonb;
    route_path text;
    title_tr text;
    body_tr text;
    title_en text;
    body_en text;
begin
    if p_notification_id is null then
        return jsonb_build_object('send', false);
    end if;

    -- Atomically claim row once so duplicate webhooks never double-push
    update mml_private.user_notifications
    set push_dispatched_at = now()
    where id = p_notification_id
      and send_push = true
      and push_dispatched_at is null
    returning * into notif;

    if not found then
        return jsonb_build_object('send', false);
    end if;

    select coalesce(jsonb_agg(jsonb_build_object('token', t.token, 'platform', t.platform, 'locale', t.locale)), '[]'::jsonb)
    into toks
    from mml_private.device_push_tokens t
    where t.user_id = notif.recipient_id;

    if jsonb_array_length(toks) = 0 then
        return jsonb_build_object('send', false);
    end if;

    actor_info := case
        when notif.actor_id is not null then mml_private.author_public_info(notif.actor_id)
        else jsonb_build_object('username', '', 'display_name', 'MyMovieList')
    end;
    actor_handle := coalesce(nullif(actor_info->>'username', ''), '');
    actor_name := coalesce(nullif(actor_info->>'display_name', ''), case when actor_handle <> '' then '@' || actor_handle else 'MyMovieList' end);

    if notif.kind = 'reply' then
        route_path := case when notif.target_tmdb_id is not null then '/catalog/movie/' || notif.target_tmdb_id::text else '/feed' end;
        title_tr := actor_name || ' gönderine yanıt verdi';
        title_en := actor_name || ' replied to your post';
        body_tr := case when notif.excerpt <> '' then notif.excerpt else 'Yeni bir yanıt bıraktı (spoiler olabilir).' end;
        body_en := case when notif.excerpt <> '' then notif.excerpt else 'Left a new reply (may contain spoilers).' end;
    elsif notif.kind = 'review' then
        route_path := case when notif.target_tmdb_id is not null then '/catalog/movie/' || notif.target_tmdb_id::text else '/feed' end;
        title_tr := actor_name || ' yeni bir film yorumu yazdı';
        title_en := actor_name || ' wrote a new film review';
        body_tr := case when notif.excerpt <> '' then notif.excerpt else 'Yeni yorumu okumak için dokun.' end;
        body_en := case when notif.excerpt <> '' then notif.excerpt else 'Tap to read the new review.' end;
    else
        route_path := '/feed';
        title_tr := actor_name || ' yeni bir paylaşım yaptı';
        title_en := actor_name || ' shared a new post';
        body_tr := case when notif.excerpt <> '' then notif.excerpt else 'Akışta yeni bir paylaşım var.' end;
        body_en := case when notif.excerpt <> '' then notif.excerpt else 'New post in the community feed.' end;
    end if;

    return jsonb_build_object(
        'send', true,
        'notification_id', notif.id,
        'kind', notif.kind,
        'channel', case when notif.kind = 'reply' then 'mml_replies' else 'mml_following' end,
        'route', route_path,
        'title_tr', title_tr,
        'body_tr', body_tr,
        'title_en', title_en,
        'body_en', body_en,
        'tokens', toks
    );
end;
$$;
revoke all on function public.mml_claim_push_notification(uuid) from public, anon, authenticated;
grant execute on function public.mml_claim_push_notification(uuid) to service_role;

create or replace function public.mml_delete_stale_push_tokens(p_tokens text[])
returns int language plpgsql security definer set search_path = '' as $$
declare
    deleted_cnt int := 0;
begin
    if p_tokens is null or cardinality(p_tokens) = 0 then
        return 0;
    end if;
    delete from mml_private.device_push_tokens where token = any(p_tokens);
    get diagnostics deleted_cnt = row_count;
    return deleted_cnt;
end;
$$;
revoke all on function public.mml_delete_stale_push_tokens(text[]) from public, anon, authenticated;
grant execute on function public.mml_delete_stale_push_tokens(text[]) to service_role;

notify pgrst, 'reload schema';
commit;
