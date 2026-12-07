-- Direct Messages (Text + Emoji + Optional Film Card Recommendation — zero file/GIF uploads, $0 storage).
-- Default privacy: mutual followers only; configurable per user (everyone / mutual / off).
-- Integrates seamlessly with existing user_blocks, community_users bans, and the user_notifications FCM push webhook.
-- Apply after 001–018.
begin;

-- 1. Extend notification preferences with DM privacy & Android DM push toggle

alter table mml_private.notification_prefs
    add column if not exists dm_policy text not null default 'mutual'
        check (dm_policy in ('everyone', 'mutual', 'off')),
    add column if not exists dm_push boolean not null default true;

-- Allow kind = 'dm' inside user_notifications so existing FCM Database Webhook dispatches DM pushes with zero extra setup
do $$
declare
    c_name text;
begin
    for c_name in
        select conname
        from pg_constraint
        where conrelid = 'mml_private.user_notifications'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%kind%'
    loop
        execute format('alter table mml_private.user_notifications drop constraint %I', c_name);
    end loop;
end $$;

alter table mml_private.user_notifications
    add constraint mml_user_notifications_kind_check
    check (kind in ('reply', 'post', 'review', 'follow', 'dm'));

-- 2. Direct Message tables (strictly locked in mml_private; accessed only via validated RPCs)

create table if not exists mml_private.dm_threads (
    id uuid primary key default gen_random_uuid(),
    user_a uuid not null references auth.users(id) on delete cascade,
    user_b uuid not null references auth.users(id) on delete cascade,
    last_message_id uuid,
    last_message_at timestamptz not null default now(),
    last_sender_id uuid references auth.users(id) on delete set null,
    last_excerpt text not null default '' check (char_length(last_excerpt) <= 140),
    last_movie_tmdb_id bigint,
    user_a_last_read_at timestamptz not null default '1970-01-01T00:00:00Z'::timestamptz,
    user_b_last_read_at timestamptz not null default '1970-01-01T00:00:00Z'::timestamptz,
    user_a_hidden_before timestamptz,
    user_b_hidden_before timestamptz,
    created_at timestamptz not null default now(),
    constraint mml_dm_threads_ordered check (user_a < user_b),
    unique (user_a, user_b)
);
alter table mml_private.dm_threads enable row level security;
revoke all on mml_private.dm_threads from public, anon, authenticated;

create index if not exists mml_dm_threads_a_last_idx
    on mml_private.dm_threads (user_a, last_message_at desc);

create index if not exists mml_dm_threads_b_last_idx
    on mml_private.dm_threads (user_b, last_message_at desc);

create table if not exists mml_private.dm_messages (
    id uuid primary key default gen_random_uuid(),
    thread_id uuid not null references mml_private.dm_threads(id) on delete cascade,
    sender_id uuid not null references auth.users(id) on delete cascade,
    body text not null default '' check (char_length(body) <= 1000),
    movie_tmdb_id bigint check (movie_tmdb_id is null or movie_tmdb_id between 1 and 9999999999),
    movie_title text not null default '' check (char_length(movie_title) <= 180),
    movie_year int check (movie_year is null or movie_year between 1870 and 2100),
    movie_poster_path text not null default '' check (char_length(movie_poster_path) <= 180),
    created_at timestamptz not null default now(),
    constraint mml_dm_messages_nonempty check (char_length(btrim(body)) > 0 or movie_tmdb_id is not null)
);
alter table mml_private.dm_messages enable row level security;
revoke all on mml_private.dm_messages from public, anon, authenticated;

create index if not exists mml_dm_messages_thread_created_idx
    on mml_private.dm_messages (thread_id, created_at desc, id desc);

create index if not exists mml_dm_messages_sender_created_idx
    on mml_private.dm_messages (sender_id, created_at desc);

create table if not exists mml_private.dm_reports (
    id uuid primary key default gen_random_uuid(),
    message_id uuid not null references mml_private.dm_messages(id) on delete cascade,
    reporter_id uuid not null references auth.users(id) on delete cascade,
    reported_user_id uuid not null references auth.users(id) on delete cascade,
    reason text not null check (reason in ('harassment', 'hate_speech', 'spam', 'inappropriate', 'other')),
    details text not null default '' check (char_length(details) <= 300),
    created_at timestamptz not null default now(),
    unique (message_id, reporter_id)
);
alter table mml_private.dm_reports enable row level security;
revoke all on mml_private.dm_reports from public, anon, authenticated;

-- 3. Internal helpers & block hygiene trigger

create or replace function mml_private.trg_block_hides_dm()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    ua uuid := least(new.blocker_id, new.blocked_user_id);
    ub uuid := greatest(new.blocker_id, new.blocked_user_id);
begin
    update mml_private.dm_threads
    set user_a_hidden_before = case when user_a = new.blocker_id then now() else user_a_hidden_before end,
        user_b_hidden_before = case when user_b = new.blocker_id then now() else user_b_hidden_before end,
        user_a_last_read_at = case when user_a = new.blocker_id then now() else user_a_last_read_at end,
        user_b_last_read_at = case when user_b = new.blocker_id then now() else user_b_last_read_at end
    where user_a = ua and user_b = ub;
    return new;
end;
$$;
revoke all on function mml_private.trg_block_hides_dm() from public, anon, authenticated;

drop trigger if exists mml_trg_block_hides_dm on mml_private.user_blocks;
create trigger mml_trg_block_hides_dm
    after insert on mml_private.user_blocks
    for each row execute function mml_private.trg_block_hides_dm();

create or replace function mml_private.dm_policy_check(p_sender uuid, p_recipient uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    rec_policy text := 'mutual';
    is_mutual boolean := false;
    sender_banned boolean := false;
begin
    if p_sender is null or p_recipient is null then
        return jsonb_build_object('allowed', false, 'reason', 'sign_in_required', 'mutual', false, 'recipient_policy', 'mutual');
    end if;
    if p_sender = p_recipient then
        return jsonb_build_object('allowed', false, 'reason', 'cannot_dm_self', 'mutual', false, 'recipient_policy', 'mutual');
    end if;
    if mml_private.is_blocked_pair(p_sender, p_recipient) then
        return jsonb_build_object('allowed', false, 'reason', 'blocked_user', 'mutual', false, 'recipient_policy', 'off');
    end if;

    select exists(
        select 1 from mml_private.community_users cu
        where cu.user_id = p_sender and cu.comment_banned_until is not null and cu.comment_banned_until > now()
    ) into sender_banned;
    if sender_banned then
        return jsonb_build_object('allowed', false, 'reason', 'comment_banned', 'mutual', false, 'recipient_policy', 'mutual');
    end if;

    select coalesce(np.dm_policy, 'mutual')
    into rec_policy
    from mml_private.notification_prefs np
    where np.user_id = p_recipient;
    if not found then
        rec_policy := 'mutual';
    end if;

    select (
        exists(select 1 from mml_private.user_follows f1 where f1.follower_id = p_sender and f1.followed_id = p_recipient)
        and
        exists(select 1 from mml_private.user_follows f2 where f2.follower_id = p_recipient and f2.followed_id = p_sender)
    ) into is_mutual;

    if rec_policy = 'off' then
        return jsonb_build_object('allowed', false, 'reason', 'dm_closed', 'mutual', is_mutual, 'recipient_policy', rec_policy);
    end if;
    if rec_policy = 'mutual' and not is_mutual then
        return jsonb_build_object('allowed', false, 'reason', 'dm_mutual_required', 'mutual', false, 'recipient_policy', rec_policy);
    end if;

    return jsonb_build_object('allowed', true, 'reason', '', 'mutual', is_mutual, 'recipient_policy', rec_policy);
end;
$$;
revoke all on function mml_private.dm_policy_check(uuid, uuid) from public, anon, authenticated;

create or replace function mml_private.dm_unread_count_for(p_owner uuid)
returns int language sql stable security definer set search_path = '' as $$
    select count(*)::int
    from mml_private.dm_threads t
    where (
        (t.user_a = p_owner
            and t.last_sender_id is not null
            and t.last_sender_id <> p_owner
            and t.last_message_at > t.user_a_last_read_at
            and (t.user_a_hidden_before is null or t.last_message_at > t.user_a_hidden_before)
            and not mml_private.is_blocked_pair(p_owner, t.user_b))
        or
        (t.user_b = p_owner
            and t.last_sender_id is not null
            and t.last_sender_id <> p_owner
            and t.last_message_at > t.user_b_last_read_at
            and (t.user_b_hidden_before is null or t.last_message_at > t.user_b_hidden_before)
            and not mml_private.is_blocked_pair(p_owner, t.user_a))
    );
$$;
revoke all on function mml_private.dm_unread_count_for(uuid) from public, anon, authenticated;

-- 4. Public DM RPCs (authenticated only)

create or replace function public.mml_dm_unread_count()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    pref_policy text := 'mutual';
    pref_push boolean := true;
begin
    if owner_id is null then
        return jsonb_build_object('unread_count', 0, 'dm_policy', 'mutual', 'dm_push', true);
    end if;
    select coalesce(np.dm_policy, 'mutual'), coalesce(np.dm_push, true)
    into pref_policy, pref_push
    from mml_private.notification_prefs np
    where np.user_id = owner_id;
    if not found then
        pref_policy := 'mutual';
        pref_push := true;
    end if;
    return jsonb_build_object(
        'unread_count', mml_private.dm_unread_count_for(owner_id),
        'dm_policy', pref_policy,
        'dm_push', pref_push
    );
end;
$$;
revoke all on function public.mml_dm_unread_count() from public, anon, authenticated;
grant execute on function public.mml_dm_unread_count() to authenticated;

create or replace function public.mml_dm_can_message(p_username text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    handle text := lower(btrim(coalesce(p_username, '')) collate "C");
    target_user uuid;
    chk jsonb;
    peer_info jsonb;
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

    chk := mml_private.dm_policy_check(owner_id, target_user);
    peer_info := mml_private.author_public_info(target_user);

    return jsonb_build_object(
        'allowed', coalesce((chk->>'allowed')::boolean, false),
        'reason', coalesce(chk->>'reason', ''),
        'mutual', coalesce((chk->>'mutual')::boolean, false),
        'recipient_policy', coalesce(chk->>'recipient_policy', 'mutual'),
        'peer', peer_info
    );
end;
$$;
revoke all on function public.mml_dm_can_message(text) from public, anon, authenticated;
grant execute on function public.mml_dm_can_message(text) to authenticated;

create or replace function public.mml_dm_list_threads(p_limit int default 40)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    cap int := greatest(1, least(coalesce(p_limit, 40), 60));
    pref_policy text := 'mutual';
    pref_push boolean := true;
    items jsonb := '[]'::jsonb;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;

    select coalesce(np.dm_policy, 'mutual'), coalesce(np.dm_push, true)
    into pref_policy, pref_push
    from mml_private.notification_prefs np
    where np.user_id = owner_id;
    if not found then
        pref_policy := 'mutual';
        pref_push := true;
    end if;

    select coalesce(jsonb_agg(row_json order by last_message_at desc, id desc), '[]'::jsonb)
    into items
    from (
        select
            t.id,
            t.last_message_at,
            jsonb_build_object(
                'id', t.id,
                'peer', mml_private.author_public_info(case when t.user_a = owner_id then t.user_b else t.user_a end),
                'last_excerpt', t.last_excerpt,
                'last_movie_tmdb_id', t.last_movie_tmdb_id,
                'last_sender_is_me', (t.last_sender_id = owner_id),
                'last_message_at', t.last_message_at,
                'unread', (
                    t.last_sender_id is not null
                    and t.last_sender_id <> owner_id
                    and t.last_message_at > (case when t.user_a = owner_id then t.user_a_last_read_at else t.user_b_last_read_at end)
                )
            ) as row_json
        from mml_private.dm_threads t
        where (t.user_a = owner_id or t.user_b = owner_id)
          and t.last_message_id is not null
          and not mml_private.is_blocked_pair(owner_id, case when t.user_a = owner_id then t.user_b else t.user_a end)
          and (
              (t.user_a = owner_id and (t.user_a_hidden_before is null or t.last_message_at > t.user_a_hidden_before))
              or
              (t.user_b = owner_id and (t.user_b_hidden_before is null or t.last_message_at > t.user_b_hidden_before))
          )
        order by t.last_message_at desc, t.id desc
        limit cap
    ) sub;

    return jsonb_build_object(
        'unread_count', mml_private.dm_unread_count_for(owner_id),
        'dm_policy', pref_policy,
        'dm_push', pref_push,
        'threads', items
    );
end;
$$;
revoke all on function public.mml_dm_list_threads(int) from public, anon, authenticated;
grant execute on function public.mml_dm_list_threads(int) to authenticated;

create or replace function public.mml_dm_get_messages(
    p_username text,
    p_after timestamptz default null,
    p_limit int default 50
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    handle text := lower(btrim(coalesce(p_username, '')) collate "C");
    target_user uuid;
    ua uuid;
    ub uuid;
    thr mml_private.dm_threads%rowtype;
    hidden_cut timestamptz;
    peer_read_at timestamptz;
    cap int := greatest(1, least(coalesce(p_limit, 50), 80));
    chk jsonb;
    peer_info jsonb;
    msgs jsonb := '[]'::jsonb;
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
        raise exception using errcode='22023', message='cannot_dm_self';
    end if;
    if mml_private.is_blocked_pair(owner_id, target_user) then
        raise exception using errcode='42501', message='blocked_user';
    end if;

    ua := least(owner_id, target_user);
    ub := greatest(owner_id, target_user);
    chk := mml_private.dm_policy_check(owner_id, target_user);
    peer_info := mml_private.author_public_info(target_user);

    select * into thr from mml_private.dm_threads where user_a = ua and user_b = ub;

    if found then
        if owner_id = thr.user_a then
            hidden_cut := thr.user_a_hidden_before;
            peer_read_at := thr.user_b_last_read_at;
            update mml_private.dm_threads set user_a_last_read_at = now() where id = thr.id;
        else
            hidden_cut := thr.user_b_hidden_before;
            peer_read_at := thr.user_a_last_read_at;
            update mml_private.dm_threads set user_b_last_read_at = now() where id = thr.id;
        end if;

        if p_after is not null then
            select coalesce(jsonb_agg(row_json order by created_at asc, id asc), '[]'::jsonb)
            into msgs
            from (
                select
                    m.created_at,
                    m.id,
                    jsonb_build_object(
                        'id', m.id,
                        'is_mine', (m.sender_id = owner_id),
                        'body', m.body,
                        'movie_tmdb_id', m.movie_tmdb_id,
                        'movie_title', m.movie_title,
                        'movie_year', m.movie_year,
                        'movie_poster_path', m.movie_poster_path,
                        'created_at', m.created_at
                    ) as row_json
                from mml_private.dm_messages m
                where m.thread_id = thr.id
                  and m.created_at > p_after
                  and (hidden_cut is null or m.created_at > hidden_cut)
                order by m.created_at asc, m.id asc
                limit cap
            ) sub;
        else
            select coalesce(jsonb_agg(row_json order by created_at asc, id asc), '[]'::jsonb)
            into msgs
            from (
                select
                    m.created_at,
                    m.id,
                    jsonb_build_object(
                        'id', m.id,
                        'is_mine', (m.sender_id = owner_id),
                        'body', m.body,
                        'movie_tmdb_id', m.movie_tmdb_id,
                        'movie_title', m.movie_title,
                        'movie_year', m.movie_year,
                        'movie_poster_path', m.movie_poster_path,
                        'created_at', m.created_at
                    ) as row_json
                from mml_private.dm_messages m
                where m.thread_id = thr.id
                  and (hidden_cut is null or m.created_at > hidden_cut)
                order by m.created_at desc, m.id desc
                limit cap
            ) sub;
        end if;
    end if;

    return jsonb_build_object(
        'thread_id', thr.id,
        'peer', peer_info,
        'can_send', coalesce((chk->>'allowed')::boolean, false),
        'reason', coalesce(chk->>'reason', ''),
        'mutual', coalesce((chk->>'mutual')::boolean, false),
        'recipient_policy', coalesce(chk->>'recipient_policy', 'mutual'),
        'peer_last_read_at', peer_read_at,
        'unread_count', mml_private.dm_unread_count_for(owner_id),
        'messages', msgs
    );
end;
$$;
revoke all on function public.mml_dm_get_messages(text, timestamptz, int) from public, anon, authenticated;
grant execute on function public.mml_dm_get_messages(text, timestamptz, int) to authenticated;

create or replace function public.mml_dm_send_message(
    p_username text,
    p_body text default '',
    p_movie_tmdb_id bigint default null,
    p_movie_title text default '',
    p_movie_year int default null,
    p_movie_poster_path text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    sender_handle text;
    handle text := lower(btrim(coalesce(p_username, '')) collate "C");
    target_user uuid;
    chk jsonb;
    clean_body text;
    clean_title text;
    clean_poster text;
    clean_year int;
    recent_cnt int := 0;
    ua uuid;
    ub uuid;
    tid uuid;
    msg_row mml_private.dm_messages%rowtype;
    excerpt_txt text;
    rec_dm_push boolean := true;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;

    select u.username into sender_handle from mml_private.usernames u where u.user_id = owner_id;
    if sender_handle is null then
        raise exception using errcode='22023', message='choose_username';
    end if;

    if handle = '' or not (handle collate "C" ~ '^[a-z][a-z0-9_]{2,23}$') then
        raise exception using errcode='22023', message='invalid_username';
    end if;
    select u.user_id into target_user from mml_private.usernames u where u.username = handle;
    if target_user is null then
        raise exception using errcode='22023', message='not_found';
    end if;

    chk := mml_private.dm_policy_check(owner_id, target_user);
    if not coalesce((chk->>'allowed')::boolean, false) then
        raise exception using errcode='42501', message=coalesce(nullif(chk->>'reason', ''), 'forbidden');
    end if;

    -- Anti-spam rate limit: max 15 messages per 60 seconds per sender
    select count(*)::int into recent_cnt
    from mml_private.dm_messages
    where sender_id = owner_id and created_at > now() - interval '60 seconds';
    if recent_cnt >= 15 then
        raise exception using errcode='42501', message='temporarily_limited';
    end if;

    clean_body := btrim(regexp_replace(coalesce(p_body, ''), E'[\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f]', '', 'g'));
    if char_length(clean_body) > 1000 then
        raise exception using errcode='22023', message='too_long';
    end if;

    if p_movie_tmdb_id is not null then
        if p_movie_tmdb_id < 1 or p_movie_tmdb_id > 9999999999 then
            raise exception using errcode='22023', message='invalid_fields';
        end if;
        clean_title := left(btrim(regexp_replace(coalesce(p_movie_title, ''), E'[\\x00-\\x1f\\x7f]', '', 'g')), 180);
        clean_year := case when p_movie_year between 1870 and 2100 then p_movie_year else null end;
        clean_poster := btrim(coalesce(p_movie_poster_path, ''));
        if clean_poster <> '' and not (clean_poster ~ '^/[A-Za-z0-9_.-]{4,140}\.(jpg|jpeg|png|webp)$') then
            clean_poster := '';
        end if;
    else
        clean_title := '';
        clean_year := null;
        clean_poster := '';
    end if;

    if clean_body = '' and p_movie_tmdb_id is null then
        raise exception using errcode='22023', message='empty_message';
    end if;

    ua := least(owner_id, target_user);
    ub := greatest(owner_id, target_user);

    insert into mml_private.dm_threads(user_a, user_b, user_a_last_read_at, user_b_last_read_at)
    values (
        ua,
        ub,
        case when owner_id = ua then now() else '1970-01-01T00:00:00Z'::timestamptz end,
        case when owner_id = ub then now() else '1970-01-01T00:00:00Z'::timestamptz end
    )
    on conflict (user_a, user_b) do update set user_a = mml_private.dm_threads.user_a
    returning id into tid;

    insert into mml_private.dm_messages(
        thread_id, sender_id, body, movie_tmdb_id, movie_title, movie_year, movie_poster_path
    )
    values (
        tid, owner_id, clean_body, p_movie_tmdb_id, clean_title, clean_year, clean_poster
    )
    returning * into msg_row;

    excerpt_txt := case
        when clean_body <> '' then left(regexp_replace(clean_body, E'\\s+', ' ', 'g'), 140)
        when clean_title <> '' then left('🎬 ' || clean_title, 140)
        else '🎬'
    end;

    update mml_private.dm_threads
    set last_message_id = msg_row.id,
        last_message_at = msg_row.created_at,
        last_sender_id = owner_id,
        last_excerpt = excerpt_txt,
        last_movie_tmdb_id = p_movie_tmdb_id,
        user_a_last_read_at = case when user_a = owner_id then msg_row.created_at else user_a_last_read_at end,
        user_b_last_read_at = case when user_b = owner_id then msg_row.created_at else user_b_last_read_at end
    where id = tid;

    -- Keep $0 database footprint bounded: prune 90d+ messages and keep latest 500 per thread
    delete from mml_private.dm_messages
    where thread_id = tid
      and (
          created_at < now() - interval '90 days'
          or id in (
              select id from mml_private.dm_messages
              where thread_id = tid
              order by created_at desc, id desc
              offset 500
          )
      );

    -- Emit push notification row for existing FCM webhook (kind='dm', kept separate from Bell counter)
    select coalesce(np.dm_push, true) into rec_dm_push
    from mml_private.notification_prefs np
    where np.user_id = target_user;
    if not found then
        rec_dm_push := true;
    end if;

    if rec_dm_push then
        insert into mml_private.user_notifications(
            recipient_id, actor_id, kind, target_tmdb_id, excerpt, send_push
        )
        values (
            target_user, owner_id, 'dm', p_movie_tmdb_id, left(excerpt_txt, 140), true
        );
    end if;

    return jsonb_build_object(
        'thread_id', tid,
        'message', jsonb_build_object(
            'id', msg_row.id,
            'is_mine', true,
            'body', msg_row.body,
            'movie_tmdb_id', msg_row.movie_tmdb_id,
            'movie_title', msg_row.movie_title,
            'movie_year', msg_row.movie_year,
            'movie_poster_path', msg_row.movie_poster_path,
            'created_at', msg_row.created_at
        )
    );
end;
$$;
revoke all on function public.mml_dm_send_message(text, text, bigint, text, int, text) from public, anon, authenticated;
grant execute on function public.mml_dm_send_message(text, text, bigint, text, int, text) to authenticated;

create or replace function public.mml_dm_mark_read(p_username text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    handle text := lower(btrim(coalesce(p_username, '')) collate "C");
    target_user uuid;
    ua uuid;
    ub uuid;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if handle = '' or not (handle collate "C" ~ '^[a-z][a-z0-9_]{2,23}$') then
        raise exception using errcode='22023', message='invalid_username';
    end if;
    select u.user_id into target_user from mml_private.usernames u where u.username = handle;
    if target_user is not null and target_user <> owner_id then
        ua := least(owner_id, target_user);
        ub := greatest(owner_id, target_user);
        update mml_private.dm_threads
        set user_a_last_read_at = case when user_a = owner_id then now() else user_a_last_read_at end,
            user_b_last_read_at = case when user_b = owner_id then now() else user_b_last_read_at end
        where user_a = ua and user_b = ub;
    end if;
    return jsonb_build_object('ok', true, 'unread_count', mml_private.dm_unread_count_for(owner_id));
end;
$$;
revoke all on function public.mml_dm_mark_read(text) from public, anon, authenticated;
grant execute on function public.mml_dm_mark_read(text) to authenticated;

create or replace function public.mml_dm_hide_thread(p_username text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    handle text := lower(btrim(coalesce(p_username, '')) collate "C");
    target_user uuid;
    ua uuid;
    ub uuid;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if handle = '' or not (handle collate "C" ~ '^[a-z][a-z0-9_]{2,23}$') then
        raise exception using errcode='22023', message='invalid_username';
    end if;
    select u.user_id into target_user from mml_private.usernames u where u.username = handle;
    if target_user is not null and target_user <> owner_id then
        ua := least(owner_id, target_user);
        ub := greatest(owner_id, target_user);
        update mml_private.dm_threads
        set user_a_hidden_before = case when user_a = owner_id then now() else user_a_hidden_before end,
            user_b_hidden_before = case when user_b = owner_id then now() else user_b_hidden_before end,
            user_a_last_read_at = case when user_a = owner_id then now() else user_a_last_read_at end,
            user_b_last_read_at = case when user_b = owner_id then now() else user_b_last_read_at end
        where user_a = ua and user_b = ub;
    end if;
    return jsonb_build_object('hidden', true, 'unread_count', mml_private.dm_unread_count_for(owner_id));
end;
$$;
revoke all on function public.mml_dm_hide_thread(text) from public, anon, authenticated;
grant execute on function public.mml_dm_hide_thread(text) to authenticated;

create or replace function public.mml_dm_report_message(
    p_message_id uuid,
    p_reason text,
    p_details text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    clean_reason text := lower(btrim(coalesce(p_reason, '')));
    clean_details text := left(btrim(regexp_replace(coalesce(p_details, ''), E'[\\x00-\\x1f\\x7f]', '', 'g')), 300);
    msg_row mml_private.dm_messages%rowtype;
    thr mml_private.dm_threads%rowtype;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if p_message_id is null or clean_reason not in ('harassment', 'hate_speech', 'spam', 'inappropriate', 'other') then
        raise exception using errcode='22023', message='invalid_fields';
    end if;

    select * into msg_row from mml_private.dm_messages where id = p_message_id;
    if not found then
        raise exception using errcode='22023', message='not_found';
    end if;
    select * into thr from mml_private.dm_threads where id = msg_row.thread_id;
    if not found or (thr.user_a <> owner_id and thr.user_b <> owner_id) then
        raise exception using errcode='42501', message='forbidden';
    end if;
    if msg_row.sender_id = owner_id then
        raise exception using errcode='22023', message='cannot_report_own';
    end if;

    insert into mml_private.dm_reports(message_id, reporter_id, reported_user_id, reason, details)
    values (msg_row.id, owner_id, msg_row.sender_id, clean_reason, clean_details)
    on conflict (message_id, reporter_id) do update
        set reason = excluded.reason,
            details = excluded.details;

    return jsonb_build_object('reported', true);
end;
$$;
revoke all on function public.mml_dm_report_message(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mml_dm_report_message(uuid, text, text) to authenticated;

create or replace function public.mml_dm_update_settings(
    p_dm_policy text default null,
    p_dm_push boolean default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    cur_policy text := 'mutual';
    cur_push boolean := true;
    next_policy text;
    next_push boolean;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;

    select coalesce(np.dm_policy, 'mutual'), coalesce(np.dm_push, true)
    into cur_policy, cur_push
    from mml_private.notification_prefs np
    where np.user_id = owner_id;

    next_policy := case
        when p_dm_policy is null then cur_policy
        when lower(btrim(p_dm_policy)) in ('everyone', 'mutual', 'off') then lower(btrim(p_dm_policy))
        else null
    end;
    if next_policy is null then
        raise exception using errcode='22023', message='invalid_fields';
    end if;
    next_push := coalesce(p_dm_push, cur_push);

    insert into mml_private.notification_prefs(user_id, dm_policy, dm_push, updated_at)
    values (owner_id, next_policy, next_push, now())
    on conflict (user_id) do update
        set dm_policy = excluded.dm_policy,
            dm_push = excluded.dm_push,
            updated_at = now();

    return jsonb_build_object('dm_policy', next_policy, 'dm_push', next_push);
end;
$$;
revoke all on function public.mml_dm_update_settings(text, boolean) from public, anon, authenticated;
grant execute on function public.mml_dm_update_settings(text, boolean) to authenticated;

-- 5. Keep Bell notifications separate from DM badge & add DM support to existing FCM push claim RPC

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
    where n.recipient_id = owner_id
      and n.kind <> 'dm'
      and n.read_at is null;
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

    delete from mml_private.user_notifications
    where recipient_id = owner_id and created_at < now() - interval '60 days';

    select count(*)::int into unread_cnt
    from mml_private.user_notifications
    where recipient_id = owner_id
      and kind <> 'dm'
      and read_at is null;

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
          and n.kind <> 'dm'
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
            'follow_in_app', coalesce(pref_row.follow_in_app, true),
            'dm_policy', coalesce(pref_row.dm_policy, 'mutual'),
            'dm_push', coalesce(pref_row.dm_push, true)
        ),
        'items', items
    );
end;
$$;
revoke all on function public.mml_list_notifications(int, boolean) from public, anon, authenticated;
grant execute on function public.mml_list_notifications(int, boolean) to authenticated;

create or replace function public.mml_claim_push_notification(p_notification_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    notif mml_private.user_notifications%rowtype;
    actor_info jsonb;
    actor_name text;
    actor_handle text;
    toks jsonb;
    route_path text;
    channel_id text;
    title_tr text;
    body_tr text;
    title_en text;
    body_en text;
begin
    if p_notification_id is null then
        return jsonb_build_object('send', false);
    end if;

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

    if notif.kind = 'dm' then
        channel_id := 'mml_messages';
        route_path := case when actor_handle <> '' then '/messages/' || actor_handle else '/messages' end;
        title_tr := actor_name || ' sana mesaj gönderdi';
        title_en := actor_name || ' sent you a message';
        body_tr := case when notif.excerpt <> '' then notif.excerpt else 'Sana bir film önerdi 🎬' end;
        body_en := case when notif.excerpt <> '' then notif.excerpt else 'Recommended you a film 🎬' end;
    elsif notif.kind = 'reply' then
        channel_id := 'mml_replies';
        route_path := case when notif.target_tmdb_id is not null then '/catalog/movie/' || notif.target_tmdb_id::text else '/feed' end;
        title_tr := actor_name || ' gönderine yanıt verdi';
        title_en := actor_name || ' replied to your post';
        body_tr := case when notif.excerpt <> '' then notif.excerpt else 'Yeni bir yanıt bıraktı (spoiler olabilir).' end;
        body_en := case when notif.excerpt <> '' then notif.excerpt else 'Left a new reply (may contain spoilers).' end;
    elsif notif.kind = 'review' then
        channel_id := 'mml_following';
        route_path := case when notif.target_tmdb_id is not null then '/catalog/movie/' || notif.target_tmdb_id::text else '/feed' end;
        title_tr := actor_name || ' yeni bir film yorumu yazdı';
        title_en := actor_name || ' wrote a new film review';
        body_tr := case when notif.excerpt <> '' then notif.excerpt else 'Yeni yorumu okumak için dokun.' end;
        body_en := case when notif.excerpt <> '' then notif.excerpt else 'Tap to read the new review.' end;
    else
        channel_id := 'mml_following';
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
        'channel', channel_id,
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

notify pgrst, 'reload schema';
commit;
