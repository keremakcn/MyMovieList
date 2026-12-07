-- Full Notification Coverage (Post Likes, Thread Reply / @Mention Replies, Follow Push, DM Reactions)
-- + Instagram-style DM Emoji Reactions (double-tap ❤️ / long-press reaction bar)
-- + Granular per-event notification preferences (in-app & Android phone push).
-- Apply after 001–019. Zero extra webhooks needed — plugs directly into existing user_notifications webhook.
begin;

-- 1. Granular notification preference columns on mml_private.notification_prefs

alter table mml_private.notification_prefs
    add column if not exists like_in_app boolean not null default true,
    add column if not exists like_push boolean not null default true,
    add column if not exists follow_push boolean not null default true,
    add column if not exists thread_reply_in_app boolean not null default true,
    add column if not exists thread_reply_push boolean not null default true,
    add column if not exists dm_reaction_push boolean not null default true;

-- Extend user_notifications.kind check constraint for likes, thread replies, and DM reactions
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
    check (kind in ('reply', 'thread_reply', 'like', 'post', 'review', 'follow', 'dm', 'dm_reaction'));

-- 2. Instagram-style DM Emoji Reactions table (1 reaction per user per message, ~40 bytes/row)

create table if not exists mml_private.dm_message_reactions (
    message_id uuid not null references mml_private.dm_messages(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    emoji text not null check (emoji in ('❤️', '😂', '😮', '😢', '🔥', '👏', '🎬')),
    created_at timestamptz not null default now(),
    primary key (message_id, user_id)
);
alter table mml_private.dm_message_reactions enable row level security;
revoke all on mml_private.dm_message_reactions from public, anon, authenticated;

create index if not exists mml_dm_reactions_message_idx
    on mml_private.dm_message_reactions (message_id, created_at asc);

-- Helper: compact aggregated reactions JSON array for a DM message
create or replace function mml_private.dm_reactions_for_message(p_message_id uuid, p_viewer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'emoji', r.emoji,
                'count', r.cnt,
                'mine', r.has_mine
            )
            order by r.first_at asc
        ),
        '[]'::jsonb
    )
    from (
        select
            emoji,
            count(*)::int as cnt,
            bool_or(user_id = p_viewer) as has_mine,
            min(created_at) as first_at
        from mml_private.dm_message_reactions
        where message_id = p_message_id
        group by emoji
    ) r;
$$;
revoke all on function mml_private.dm_reactions_for_message(uuid, uuid) from public, anon, authenticated;

-- 3. Trigger: Post / Review Like notifications (24h per-post+actor debounce)

create or replace function mml_private.trg_notify_on_like()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    rev mml_private.movie_reviews%rowtype;
    pref_in_app boolean := true;
    pref_push boolean := true;
    safe_excerpt text;
begin
    select * into rev from mml_private.movie_reviews where id = new.review_id;
    if not found or rev.status <> 'visible' or rev.user_id = new.user_id then
        return new;
    end if;
    if mml_private.is_blocked_pair(rev.user_id, new.user_id) then
        return new;
    end if;

    select coalesce(np.like_in_app, true), coalesce(np.like_push, true)
    into pref_in_app, pref_push
    from mml_private.notification_prefs np
    where np.user_id = rev.user_id;
    if not found then
        pref_in_app := true;
        pref_push := true;
    end if;
    if not pref_in_app and not pref_push then
        return new;
    end if;

    -- Debounce repeated like/unlike toggles within 24 hours
    if exists(
        select 1 from mml_private.user_notifications n
        where n.recipient_id = rev.user_id
          and n.actor_id = new.user_id
          and n.kind = 'like'
          and n.target_review_id = rev.id
          and n.created_at > now() - interval '24 hours'
    ) then
        return new;
    end if;

    safe_excerpt := case
        when rev.is_spoiler then ''
        else left(regexp_replace(coalesce(rev.body, ''), '\s+', ' ', 'g'), 120)
    end;

    insert into mml_private.user_notifications(
        recipient_id, actor_id, kind, target_review_id, target_tmdb_id, excerpt, send_push
    ) values (
        rev.user_id, new.user_id, 'like', rev.id, rev.tmdb_id, safe_excerpt, pref_push
    );
    return new;
end;
$$;
revoke all on function mml_private.trg_notify_on_like() from public, anon, authenticated;

drop trigger if exists mml_trg_notify_on_like on mml_private.review_likes;
create trigger mml_trg_notify_on_like
    after insert on mml_private.review_likes
    for each row execute function mml_private.trg_notify_on_like();

-- 4. Upgraded Trigger: Reply notifies post author + prior thread participants + @mentioned users

create or replace function mml_private.trg_notify_on_reply()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    parent_rev mml_private.movie_reviews%rowtype;
    pref_reply_push boolean := true;
    pref_reply_in_app boolean := true;
    safe_excerpt text;
    rec record;
    t_in_app boolean;
    t_push boolean;
begin
    if new.status <> 'visible' then
        return new;
    end if;
    select * into parent_rev from mml_private.movie_reviews where id = new.review_id;
    if not found then
        return new;
    end if;

    safe_excerpt := case
        when new.is_spoiler then ''
        else left(regexp_replace(coalesce(new.body, ''), '\s+', ' ', 'g'), 140)
    end;

    -- A) Notify parent post / review author
    if parent_rev.user_id <> new.user_id and not mml_private.is_blocked_pair(parent_rev.user_id, new.user_id) then
        select coalesce(np.reply_push, true), coalesce(np.reply_in_app, true)
        into pref_reply_push, pref_reply_in_app
        from mml_private.notification_prefs np
        where np.user_id = parent_rev.user_id;
        if not found then
            pref_reply_push := true;
            pref_reply_in_app := true;
        end if;
        if pref_reply_in_app or pref_reply_push then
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
        end if;
    end if;

    -- B) Notify prior participants in this reply thread + any @mentioned users
    for rec in (
        select distinct uid
        from (
            select r.user_id as uid
            from mml_private.review_replies r
            where r.review_id = parent_rev.id
              and r.status = 'visible'
              and r.created_at > now() - interval '30 days'
            union
            select u.user_id as uid
            from regexp_matches(lower(coalesce(new.body, '')), '@([a-z][a-z0-9_]{2,23})', 'g') as m(arr)
            join mml_private.usernames u on u.username = m.arr[1]
        ) candidates
        where uid is not null
          and uid <> new.user_id
          and uid <> parent_rev.user_id
          and not mml_private.is_blocked_pair(uid, new.user_id)
        limit 40
    ) loop
        select coalesce(np.thread_reply_in_app, true), coalesce(np.thread_reply_push, true)
        into t_in_app, t_push
        from mml_private.notification_prefs np
        where np.user_id = rec.uid;
        if not found then
            t_in_app := true;
            t_push := true;
        end if;
        if t_in_app or t_push then
            insert into mml_private.user_notifications(
                recipient_id, actor_id, kind, target_review_id, target_reply_id, target_tmdb_id, excerpt, send_push
            ) values (
                rec.uid,
                new.user_id,
                'thread_reply',
                parent_rev.id,
                new.id,
                parent_rev.tmdb_id,
                safe_excerpt,
                t_push
            );
        end if;
    end loop;

    return new;
end;
$$;
revoke all on function mml_private.trg_notify_on_reply() from public, anon, authenticated;

-- 5. Upgraded Trigger: New follower honors both follow_in_app and follow_push

create or replace function mml_private.trg_notify_on_follow()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    pref_in_app boolean := true;
    pref_push boolean := true;
begin
    if new.follower_id = new.followed_id then
        return new;
    end if;
    if mml_private.is_blocked_pair(new.follower_id, new.followed_id) then
        return new;
    end if;
    select coalesce(np.follow_in_app, true), coalesce(np.follow_push, true)
    into pref_in_app, pref_push
    from mml_private.notification_prefs np
    where np.user_id = new.followed_id;
    if not found then
        pref_in_app := true;
        pref_push := true;
    end if;
    if not pref_in_app and not pref_push then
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
        new.followed_id, new.follower_id, 'follow', '', pref_push
    );
    return new;
end;
$$;
revoke all on function mml_private.trg_notify_on_follow() from public, anon, authenticated;

-- 6. DM Reaction Toggle RPC & Upgraded mml_dm_get_messages (returns reactions + live reactions map)

create or replace function public.mml_dm_toggle_reaction(
    p_message_id uuid,
    p_emoji text default '❤️'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    clean_emoji text := btrim(coalesce(p_emoji, ''));
    msg_row mml_private.dm_messages%rowtype;
    thr mml_private.dm_threads%rowtype;
    other_user uuid;
    existing_emoji text;
    my_next text := '';
    rec_push boolean := true;
    preview_txt text;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if p_message_id is null then
        raise exception using errcode='22023', message='invalid_fields';
    end if;
    if clean_emoji <> '' and clean_emoji not in ('❤️', '😂', '😮', '😢', '🔥', '👏', '🎬') then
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
    other_user := case when thr.user_a = owner_id then thr.user_b else thr.user_a end;
    if mml_private.is_blocked_pair(owner_id, other_user) then
        raise exception using errcode='42501', message='blocked_user';
    end if;

    select r.emoji into existing_emoji
    from mml_private.dm_message_reactions r
    where r.message_id = msg_row.id and r.user_id = owner_id;

    if clean_emoji = '' or existing_emoji = clean_emoji then
        delete from mml_private.dm_message_reactions
        where message_id = msg_row.id and user_id = owner_id;
        my_next := '';
    else
        insert into mml_private.dm_message_reactions(message_id, user_id, emoji, created_at)
        values (msg_row.id, owner_id, clean_emoji, now())
        on conflict (message_id, user_id) do update
            set emoji = excluded.emoji,
                created_at = now();
        my_next := clean_emoji;

        -- Notify message sender when reacting to their DM (10s debounce prevents toggle spam)
        if msg_row.sender_id <> owner_id then
            select coalesce(np.dm_reaction_push, true) into rec_push
            from mml_private.notification_prefs np
            where np.user_id = msg_row.sender_id;
            if not found then
                rec_push := true;
            end if;
            if not exists(
                select 1 from mml_private.user_notifications n
                where n.recipient_id = msg_row.sender_id
                  and n.actor_id = owner_id
                  and n.kind = 'dm_reaction'
                  and n.created_at > now() - interval '10 seconds'
            ) then
                preview_txt := case
                    when btrim(msg_row.body) <> '' then left(clean_emoji || ' · ' || regexp_replace(msg_row.body, '\s+', ' ', 'g'), 140)
                    when msg_row.movie_title <> '' then left(clean_emoji || ' · 🎬 ' || msg_row.movie_title, 140)
                    else clean_emoji
                end;
                insert into mml_private.user_notifications(
                    recipient_id, actor_id, kind, target_tmdb_id, excerpt, send_push
                ) values (
                    msg_row.sender_id, owner_id, 'dm_reaction', msg_row.movie_tmdb_id, preview_txt, rec_push
                );
            end if;
        end if;
    end if;

    return jsonb_build_object(
        'message_id', msg_row.id,
        'my_reaction', my_next,
        'reactions', mml_private.dm_reactions_for_message(msg_row.id, owner_id)
    );
end;
$$;
revoke all on function public.mml_dm_toggle_reaction(uuid, text) from public, anon, authenticated;
grant execute on function public.mml_dm_toggle_reaction(uuid, text) to authenticated;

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
    react_map jsonb := '{}'::jsonb;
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
                        'reactions', mml_private.dm_reactions_for_message(m.id, owner_id),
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
                        'reactions', mml_private.dm_reactions_for_message(m.id, owner_id),
                        'created_at', m.created_at
                    ) as row_json
                from mml_private.dm_messages m
                where m.thread_id = thr.id
                  and (hidden_cut is null or m.created_at > hidden_cut)
                order by m.created_at desc, m.id desc
                limit cap
            ) sub;
        end if;

        -- Lightweight map of active reactions on recent messages so 4s polling stays in sync
        select coalesce(jsonb_object_agg(mid::text, rx), '{}'::jsonb)
        into react_map
        from (
            select m.id as mid, mml_private.dm_reactions_for_message(m.id, owner_id) as rx
            from mml_private.dm_messages m
            where m.thread_id = thr.id
              and (hidden_cut is null or m.created_at > hidden_cut)
              and exists(select 1 from mml_private.dm_message_reactions r where r.message_id = m.id)
            order by m.created_at desc
            limit 60
        ) sub_r;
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
        'messages', msgs,
        'reactions_map', react_map
    );
end;
$$;
revoke all on function public.mml_dm_get_messages(text, timestamptz, int) from public, anon, authenticated;
grant execute on function public.mml_dm_get_messages(text, timestamptz, int) to authenticated;

-- 7. Upgraded Notification Preferences RPCs & Push Claim RPC

drop function if exists public.mml_update_notification_prefs(boolean, boolean, boolean);
create or replace function public.mml_update_notification_prefs(
    p_reply_push boolean default null,
    p_reply_in_app boolean default null,
    p_follow_in_app boolean default null,
    p_follow_push boolean default null,
    p_like_in_app boolean default null,
    p_like_push boolean default null,
    p_thread_reply_in_app boolean default null,
    p_thread_reply_push boolean default null,
    p_dm_push boolean default null,
    p_dm_reaction_push boolean default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    cur mml_private.notification_prefs%rowtype;
    v_reply_push boolean;
    v_reply_in_app boolean;
    v_follow_in_app boolean;
    v_follow_push boolean;
    v_like_in_app boolean;
    v_like_push boolean;
    v_thread_in_app boolean;
    v_thread_push boolean;
    v_dm_push boolean;
    v_dm_react_push boolean;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;

    select * into cur from mml_private.notification_prefs where user_id = owner_id;

    v_reply_push := coalesce(p_reply_push, cur.reply_push, true);
    v_reply_in_app := coalesce(p_reply_in_app, cur.reply_in_app, true);
    v_follow_in_app := coalesce(p_follow_in_app, cur.follow_in_app, true);
    v_follow_push := coalesce(p_follow_push, cur.follow_push, true);
    v_like_in_app := coalesce(p_like_in_app, cur.like_in_app, true);
    v_like_push := coalesce(p_like_push, cur.like_push, true);
    v_thread_in_app := coalesce(p_thread_reply_in_app, cur.thread_reply_in_app, true);
    v_thread_push := coalesce(p_thread_reply_push, cur.thread_reply_push, true);
    v_dm_push := coalesce(p_dm_push, cur.dm_push, true);
    v_dm_react_push := coalesce(p_dm_reaction_push, cur.dm_reaction_push, true);

    insert into mml_private.notification_prefs(
        user_id, reply_push, reply_in_app, follow_in_app, follow_push,
        like_in_app, like_push, thread_reply_in_app, thread_reply_push,
        dm_push, dm_reaction_push, updated_at
    ) values (
        owner_id, v_reply_push, v_reply_in_app, v_follow_in_app, v_follow_push,
        v_like_in_app, v_like_push, v_thread_in_app, v_thread_push,
        v_dm_push, v_dm_react_push, now()
    )
    on conflict (user_id) do update
        set reply_push = excluded.reply_push,
            reply_in_app = excluded.reply_in_app,
            follow_in_app = excluded.follow_in_app,
            follow_push = excluded.follow_push,
            like_in_app = excluded.like_in_app,
            like_push = excluded.like_push,
            thread_reply_in_app = excluded.thread_reply_in_app,
            thread_reply_push = excluded.thread_reply_push,
            dm_push = excluded.dm_push,
            dm_reaction_push = excluded.dm_reaction_push,
            updated_at = now();

    return jsonb_build_object(
        'reply_push', v_reply_push,
        'reply_in_app', v_reply_in_app,
        'follow_in_app', v_follow_in_app,
        'follow_push', v_follow_push,
        'like_in_app', v_like_in_app,
        'like_push', v_like_push,
        'thread_reply_in_app', v_thread_in_app,
        'thread_reply_push', v_thread_push,
        'dm_policy', coalesce(cur.dm_policy, 'mutual'),
        'dm_push', v_dm_push,
        'dm_reaction_push', v_dm_react_push
    );
end;
$$;
revoke all on function public.mml_update_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mml_update_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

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
            'follow_push', coalesce(pref_row.follow_push, true),
            'like_in_app', coalesce(pref_row.like_in_app, true),
            'like_push', coalesce(pref_row.like_push, true),
            'thread_reply_in_app', coalesce(pref_row.thread_reply_in_app, true),
            'thread_reply_push', coalesce(pref_row.thread_reply_push, true),
            'dm_policy', coalesce(pref_row.dm_policy, 'mutual'),
            'dm_push', coalesce(pref_row.dm_push, true),
            'dm_reaction_push', coalesce(pref_row.dm_reaction_push, true)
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
    elsif notif.kind = 'dm_reaction' then
        channel_id := 'mml_messages';
        route_path := case when actor_handle <> '' then '/messages/' || actor_handle else '/messages' end;
        title_tr := actor_name || ' mesajına tepki bıraktı';
        title_en := actor_name || ' reacted to your message';
        body_tr := case when notif.excerpt <> '' then notif.excerpt else '❤️' end;
        body_en := case when notif.excerpt <> '' then notif.excerpt else '❤️' end;
    elsif notif.kind = 'reply' then
        channel_id := 'mml_replies';
        route_path := case when notif.target_tmdb_id is not null then '/catalog/movie/' || notif.target_tmdb_id::text else '/feed' end;
        title_tr := actor_name || ' gönderine yanıt verdi';
        title_en := actor_name || ' replied to your post';
        body_tr := case when notif.excerpt <> '' then notif.excerpt else 'Yeni bir yanıt bıraktı (spoiler olabilir).' end;
        body_en := case when notif.excerpt <> '' then notif.excerpt else 'Left a new reply (may contain spoilers).' end;
    elsif notif.kind = 'thread_reply' then
        channel_id := 'mml_replies';
        route_path := case when notif.target_tmdb_id is not null then '/catalog/movie/' || notif.target_tmdb_id::text else '/feed' end;
        title_tr := actor_name || ' katıldığın sohbete yanıt verdi';
        title_en := actor_name || ' replied in a thread you joined';
        body_tr := case when notif.excerpt <> '' then notif.excerpt else 'Yeni bir yanıt bıraktı (spoiler olabilir).' end;
        body_en := case when notif.excerpt <> '' then notif.excerpt else 'Left a new reply (may contain spoilers).' end;
    elsif notif.kind = 'like' then
        channel_id := 'mml_following';
        route_path := case when notif.target_tmdb_id is not null then '/catalog/movie/' || notif.target_tmdb_id::text else '/feed' end;
        title_tr := actor_name || ' gönderini beğendi ❤️';
        title_en := actor_name || ' liked your post ❤️';
        body_tr := case when notif.excerpt <> '' then notif.excerpt else 'Paylaşımın beğenildi.' end;
        body_en := case when notif.excerpt <> '' then notif.excerpt else 'Liked your post.' end;
    elsif notif.kind = 'follow' then
        channel_id := 'mml_following';
        route_path := case when actor_handle <> '' then '/profiles/u/' || actor_handle else '/account?view=follows&tab=followers' end;
        title_tr := actor_name || ' seni takip etmeye başladı';
        title_en := actor_name || ' started following you';
        body_tr := 'Profilini görmek için dokun.';
        body_en := 'Tap to view their profile.';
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
