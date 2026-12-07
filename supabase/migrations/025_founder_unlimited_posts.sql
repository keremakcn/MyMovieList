-- Founder unlimited community post / review / reply character limits.
-- Normal users remain strictly capped at 600 (feed), 1000 (movie review), and 500 (reply).
-- Accounts flagged with mml_private.community_users.is_founder = true (SQL-editor / service_role only)
-- get a 20,000-char ceiling for feed posts & movie reviews and 10,000-char ceiling for replies,
-- plus exemption from anti-spam rate/daily post throttles.
-- Apply after 001–024.
begin;

-- 1. Add tamper-proof founder flag on mml_private.community_users (already RLS-locked & revoked from clients)

alter table mml_private.community_users
    add column if not exists is_founder boolean not null default false;

-- 2. Raise table-level body safety ceilings (normal-user limits remain strictly enforced in RPCs below)

do $$
declare
    c_name text;
begin
    for c_name in
        select conname
        from pg_constraint
        where conrelid = 'mml_private.movie_reviews'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%body%'
    loop
        execute format('alter table mml_private.movie_reviews drop constraint %I', c_name);
    end loop;
end $$;

alter table mml_private.movie_reviews
    add constraint mml_movie_reviews_body_len_check
    check (char_length(body) between 2 and 20000);

do $$
declare
    c_name text;
begin
    for c_name in
        select conname
        from pg_constraint
        where conrelid = 'mml_private.review_replies'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%body%'
    loop
        execute format('alter table mml_private.review_replies drop constraint %I', c_name);
    end loop;
end $$;

alter table mml_private.review_replies
    add constraint mml_review_replies_body_len_check
    check (char_length(body) between 2 and 10000);

-- 3. Internal founder helper + SQL-editor-only founder assignment helpers

create or replace function mml_private.is_founder_user(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select coalesce((select cu.is_founder from mml_private.community_users cu where cu.user_id = p_uid), false);
$$;
revoke all on function mml_private.is_founder_user(uuid) from public, anon, authenticated;

create or replace function mml_private.set_founder_by_username(
    p_username text,
    p_is_founder boolean default true
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    clean_handle text := lower(btrim(regexp_replace(coalesce(p_username, ''), '^@+', '')));
    target_uid uuid;
begin
    select u.user_id into target_uid
    from mml_private.usernames u
    where lower(u.username) = clean_handle;

    if target_uid is null then
        raise exception using errcode='22023', message='username_not_found';
    end if;

    insert into mml_private.community_users(user_id, is_founder, updated_at)
    values (target_uid, coalesce(p_is_founder, true), now())
    on conflict (user_id) do update
        set is_founder = excluded.is_founder,
            updated_at = now();

    return jsonb_build_object(
        'user_id', target_uid,
        'username', clean_handle,
        'is_founder', coalesce(p_is_founder, true)
    );
end;
$$;
revoke all on function mml_private.set_founder_by_username(text, boolean) from public, anon, authenticated;

create or replace function mml_private.set_founder_by_email(
    p_email text,
    p_is_founder boolean default true
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    clean_email text := lower(btrim(coalesce(p_email, '')));
    target_uid uuid;
begin
    select u.id into target_uid
    from auth.users u
    where lower(u.email) = clean_email
    limit 1;

    if target_uid is null then
        raise exception using errcode='22023', message='email_not_found';
    end if;

    insert into mml_private.community_users(user_id, is_founder, updated_at)
    values (target_uid, coalesce(p_is_founder, true), now())
    on conflict (user_id) do update
        set is_founder = excluded.is_founder,
            updated_at = now();

    return jsonb_build_object(
        'user_id', target_uid,
        'email', clean_email,
        'is_founder', coalesce(p_is_founder, true)
    );
end;
$$;
revoke all on function mml_private.set_founder_by_email(text, boolean) from public, anon, authenticated;

-- 4. Authenticated capability RPC so clients/Worker know the signed-in user's server-verified limits

create or replace function public.mml_my_community_limits()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    uid uuid := auth.uid();
    is_f boolean := false;
begin
    if uid is not null then
        is_f := mml_private.is_founder_user(uid);
    end if;
    return jsonb_build_object(
        'is_founder', is_f,
        'feed_max_length', case when is_f then 20000 else 600 end,
        'review_max_length', case when is_f then 20000 else 1000 end,
        'reply_max_length', case when is_f then 10000 else 500 end
    );
end;
$$;
revoke all on function public.mml_my_community_limits() from public, anon, authenticated;
grant execute on function public.mml_my_community_limits() to authenticated;

-- 5. Update mml_upsert_movie_review to respect founder limits

create or replace function public.mml_upsert_movie_review(
    p_tmdb_id bigint,
    p_body text,
    p_is_spoiler boolean default false,
    p_rating int default null,
    p_share_to_feed boolean default false,
    p_accept_ugc boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    handle text;
    cu mml_private.community_users%rowtype;
    is_founder boolean := false;
    max_len int := 1000;
    err_code text;
    cleaned text;
    existing mml_private.movie_reviews%rowtype;
    has_existing boolean := false;
    today_utc date := (now() at time zone 'UTC')::date;
    recent_writes int;
    daily_reviews int;
    daily_shares int;
    next_shared_at timestamptz;
    next_shared_day date;
    saved mml_private.movie_reviews%rowtype;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if p_tmdb_id is null or p_tmdb_id < 1 or p_tmdb_id > 9999999999 then
        raise exception using errcode='22023', message='invalid_request';
    end if;
    if p_rating is not null and (p_rating < 1 or p_rating > 10) then
        raise exception using errcode='22023', message='invalid_fields';
    end if;

    select u.username into handle from mml_private.usernames u where u.user_id = owner_id;
    if handle is null then
        raise exception using errcode='22023', message='choose_username';
    end if;

    insert into mml_private.community_users(user_id) values (owner_id) on conflict (user_id) do nothing;
    select * into cu from mml_private.community_users where user_id = owner_id for update;
    if cu.comment_banned_until is not null and cu.comment_banned_until > now() then
        raise exception using errcode='42501', message='comment_banned';
    end if;
    if cu.ugc_accepted_at is null then
        if coalesce(p_accept_ugc, false) is not true then
            raise exception using errcode='22023', message='ugc_consent_required';
        end if;
        update mml_private.community_users set ugc_accepted_at = now(), updated_at = now() where user_id = owner_id;
    end if;

    is_founder := coalesce(cu.is_founder, false);
    max_len := case when is_founder then 20000 else 1000 end;

    err_code := mml_private.review_text_allowed(p_body, max_len);
    if err_code <> '' then
        raise exception using errcode='22023', message=err_code;
    end if;
    cleaned := mml_private.clean_review_body(p_body);

    select * into existing from mml_private.movie_reviews where user_id = owner_id and tmdb_id = p_tmdb_id and kind = 'review' for update;
    has_existing := found;
    if has_existing and existing.status = 'removed' then
        raise exception using errcode='42501', message='review_removed';
    end if;

    if not is_founder then
        select (
            (select count(*) from mml_private.movie_reviews where user_id = owner_id and updated_at > now() - interval '1 minute')
            + (select count(*) from mml_private.review_replies where user_id = owner_id and created_at > now() - interval '1 minute')
        ) into recent_writes;
        if recent_writes >= 4 then
            raise exception using errcode='54000', message='temporarily_limited';
        end if;

        if not has_existing then
            select count(*) into daily_reviews
            from mml_private.movie_reviews
            where user_id = owner_id and kind = 'review' and (created_at at time zone 'UTC')::date = today_utc;
            if daily_reviews >= 20 then
                raise exception using errcode='54000', message='daily_review_limit';
            end if;
        end if;
    end if;

    if coalesce(p_share_to_feed, false) then
        if has_existing and existing.shared_at is not null then
            next_shared_at := existing.shared_at;
            next_shared_day := existing.shared_day;
        else
            if not is_founder then
                select count(*) into daily_shares
                from mml_private.movie_reviews
                where user_id = owner_id and (kind = 'feed' or share_to_feed) and shared_day = today_utc;
                if daily_shares >= 5 then
                    raise exception using errcode='54000', message='daily_feed_limit';
                end if;
            end if;
            next_shared_at := now();
            next_shared_day := today_utc;
        end if;
    else
        next_shared_at := case when has_existing then existing.shared_at else null end;
        next_shared_day := case when has_existing then existing.shared_day else null end;
    end if;

    if has_existing then
        update mml_private.movie_reviews set
            body = cleaned,
            is_spoiler = coalesce(p_is_spoiler, false) or (existing.spoiler_report_count >= 3),
            rating = p_rating,
            share_to_feed = coalesce(p_share_to_feed, false),
            shared_at = next_shared_at,
            shared_day = next_shared_day,
            updated_at = now()
        where id = existing.id
        returning * into saved;
    else
        insert into mml_private.movie_reviews(
            user_id, tmdb_id, kind, body, is_spoiler, rating, share_to_feed, shared_at, shared_day
        ) values (
            owner_id, p_tmdb_id, 'review', cleaned, coalesce(p_is_spoiler, false), p_rating,
            coalesce(p_share_to_feed, false), next_shared_at, next_shared_day
        ) returning * into saved;
    end if;

    if saved.id is null then
        raise exception using errcode='54000', message='invalid_request';
    end if;

    return mml_private.author_public_info(owner_id) || jsonb_build_object(
        'id', saved.id,
        'tmdb_id', saved.tmdb_id,
        'kind', saved.kind,
        'body', saved.body,
        'is_spoiler', saved.is_spoiler,
        'rating', saved.rating,
        'share_to_feed', saved.share_to_feed,
        'shared_at', saved.shared_at,
        'like_count', saved.like_count,
        'liked_by_me', exists(select 1 from mml_private.review_likes l where l.review_id = saved.id and l.user_id = owner_id),
        'reply_count', saved.reply_count,
        'is_mine', true,
        'created_at', saved.created_at,
        'updated_at', saved.updated_at
    );
end;
$$;
revoke all on function public.mml_upsert_movie_review(bigint, text, boolean, int, boolean, boolean) from public, anon, authenticated;
grant execute on function public.mml_upsert_movie_review(bigint, text, boolean, int, boolean, boolean) to authenticated;

-- 6. Update mml_create_feed_post to respect founder limits (preserves tags, GIF, optional film)

create or replace function public.mml_create_feed_post(
    p_tmdb_id bigint default null,
    p_body text default '',
    p_is_spoiler boolean default false,
    p_rating int default null,
    p_accept_ugc boolean default false,
    p_gif_url text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    handle text;
    cu mml_private.community_users%rowtype;
    is_founder boolean := false;
    max_len int := 600;
    err_code text;
    cleaned text;
    clean_gif text;
    post_tags text[];
    eff_rating int := null;
    today_utc date := (now() at time zone 'UTC')::date;
    recent_writes int;
    daily_shares int;
    saved mml_private.movie_reviews%rowtype;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if p_tmdb_id is not null and (p_tmdb_id < 1 or p_tmdb_id > 9999999999) then
        raise exception using errcode='22023', message='invalid_request';
    end if;
    if p_rating is not null then
        if p_tmdb_id is null then
            eff_rating := null;
        elsif p_rating < 1 or p_rating > 10 then
            raise exception using errcode='22023', message='invalid_fields';
        else
            eff_rating := p_rating;
        end if;
    end if;

    clean_gif := mml_private.validate_gif_url(p_gif_url);

    select u.username into handle from mml_private.usernames u where u.user_id = owner_id;
    if handle is null then
        raise exception using errcode='22023', message='choose_username';
    end if;

    insert into mml_private.community_users(user_id) values (owner_id) on conflict (user_id) do nothing;
    select * into cu from mml_private.community_users where user_id = owner_id for update;
    if cu.comment_banned_until is not null and cu.comment_banned_until > now() then
        raise exception using errcode='42501', message='comment_banned';
    end if;
    if cu.ugc_accepted_at is null then
        if coalesce(p_accept_ugc, false) is not true then
            raise exception using errcode='22023', message='ugc_consent_required';
        end if;
        update mml_private.community_users set ugc_accepted_at = now(), updated_at = now() where user_id = owner_id;
    end if;

    is_founder := coalesce(cu.is_founder, false);
    max_len := case when is_founder then 20000 else 600 end;

    err_code := mml_private.review_text_allowed(p_body, max_len);
    if err_code <> '' then
        raise exception using errcode='22023', message=err_code;
    end if;
    cleaned := mml_private.clean_review_body(p_body);
    post_tags := mml_private.extract_feed_tags(cleaned);

    if not is_founder then
        select (
            (select count(*) from mml_private.movie_reviews where user_id = owner_id and updated_at > now() - interval '1 minute')
            + (select count(*) from mml_private.review_replies where user_id = owner_id and created_at > now() - interval '1 minute')
        ) into recent_writes;
        if recent_writes >= 4 then
            raise exception using errcode='54000', message='temporarily_limited';
        end if;

        if p_tmdb_id is not null and exists(
            select 1 from mml_private.movie_reviews
            where user_id = owner_id and tmdb_id = p_tmdb_id and kind = 'feed' and shared_day = today_utc
        ) then
            raise exception using errcode='54000', message='daily_same_film_feed';
        end if;

        select count(*) into daily_shares
        from mml_private.movie_reviews
        where user_id = owner_id and (kind = 'feed' or share_to_feed) and shared_day = today_utc;
        if daily_shares >= 5 then
            raise exception using errcode='54000', message='daily_feed_limit';
        end if;
    end if;

    insert into mml_private.movie_reviews(
        user_id, tmdb_id, kind, body, tags, gif_url, is_spoiler, rating, share_to_feed, shared_at, shared_day
    ) values (
        owner_id, p_tmdb_id, 'feed', cleaned, post_tags, clean_gif, coalesce(p_is_spoiler, false), eff_rating,
        true, now(), today_utc
    ) returning * into saved;

    if saved.id is null then
        raise exception using errcode='54000', message='invalid_request';
    end if;

    return mml_private.author_public_info(owner_id) || jsonb_build_object(
        'id', saved.id,
        'tmdb_id', saved.tmdb_id,
        'kind', saved.kind,
        'body', saved.body,
        'tags', coalesce(to_jsonb(saved.tags), '[]'::jsonb),
        'gif_url', saved.gif_url,
        'is_spoiler', saved.is_spoiler,
        'rating', saved.rating,
        'share_to_feed', true,
        'shared_at', saved.shared_at,
        'like_count', saved.like_count,
        'liked_by_me', false,
        'reply_count', saved.reply_count,
        'is_mine', true,
        'created_at', saved.created_at,
        'updated_at', saved.updated_at
    );
end;
$$;
revoke all on function public.mml_create_feed_post(bigint, text, boolean, int, boolean, text) from public, anon, authenticated;
grant execute on function public.mml_create_feed_post(bigint, text, boolean, int, boolean, text) to authenticated;

-- 7. Update mml_create_review_reply to respect founder limits

create or replace function public.mml_create_review_reply(
    p_review_id uuid,
    p_body text,
    p_is_spoiler boolean default false,
    p_origin text default 'detail',
    p_accept_ugc boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    handle text;
    cu mml_private.community_users%rowtype;
    is_founder boolean := false;
    max_len int := 500;
    parent_rev mml_private.movie_reviews%rowtype;
    err_code text;
    cleaned text;
    recent_writes int;
    daily_replies int;
    today_utc date := (now() at time zone 'UTC')::date;
    saved mml_private.review_replies%rowtype;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if p_review_id is null or p_origin is null or p_origin not in ('detail', 'feed') then
        raise exception using errcode='22023', message='invalid_request';
    end if;

    select u.username into handle from mml_private.usernames u where u.user_id = owner_id;
    if handle is null then
        raise exception using errcode='22023', message='choose_username';
    end if;

    insert into mml_private.community_users(user_id) values (owner_id) on conflict (user_id) do nothing;
    select * into cu from mml_private.community_users where user_id = owner_id for update;
    if cu.comment_banned_until is not null and cu.comment_banned_until > now() then
        raise exception using errcode='42501', message='comment_banned';
    end if;
    if cu.ugc_accepted_at is null then
        if coalesce(p_accept_ugc, false) is not true then
            raise exception using errcode='22023', message='ugc_consent_required';
        end if;
        update mml_private.community_users set ugc_accepted_at = now(), updated_at = now() where user_id = owner_id;
    end if;

    select * into parent_rev from mml_private.movie_reviews where id = p_review_id and status = 'visible' for update;
    if not found then
        raise exception using errcode='22023', message='not_found';
    end if;
    if p_origin = 'feed' and not parent_rev.share_to_feed then
        raise exception using errcode='22023', message='invalid_request';
    end if;
    if exists(
        select 1 from mml_private.user_blocks b
        where (b.blocker_id = owner_id and b.blocked_user_id = parent_rev.user_id)
           or (b.blocker_id = parent_rev.user_id and b.blocked_user_id = owner_id)
    ) then
        raise exception using errcode='42501', message='blocked_user';
    end if;

    is_founder := coalesce(cu.is_founder, false);
    max_len := case when is_founder then 10000 else 500 end;

    err_code := mml_private.review_text_allowed(p_body, max_len);
    if err_code <> '' then
        raise exception using errcode='22023', message=err_code;
    end if;
    cleaned := mml_private.clean_review_body(p_body);

    if not is_founder then
        select (
            (select count(*) from mml_private.movie_reviews where user_id = owner_id and updated_at > now() - interval '1 minute')
            + (select count(*) from mml_private.review_replies where user_id = owner_id and created_at > now() - interval '1 minute')
        ) into recent_writes;
        if recent_writes >= 4 then
            raise exception using errcode='54000', message='temporarily_limited';
        end if;

        select count(*) into daily_replies
        from mml_private.review_replies
        where user_id = owner_id and (created_at at time zone 'UTC')::date = today_utc;
        if daily_replies >= 30 then
            raise exception using errcode='54000', message='daily_reply_limit';
        end if;
    end if;

    insert into mml_private.review_replies(review_id, user_id, origin, body, is_spoiler)
    values (p_review_id, owner_id, p_origin, cleaned, coalesce(p_is_spoiler, false))
    returning * into saved;

    update mml_private.movie_reviews
    set reply_count = (select count(*) from mml_private.review_replies where review_id = p_review_id and status = 'visible')
    where id = p_review_id;

    return mml_private.author_public_info(owner_id) || jsonb_build_object(
        'id', saved.id,
        'review_id', saved.review_id,
        'origin', saved.origin,
        'body', saved.body,
        'is_spoiler', saved.is_spoiler,
        'is_mine', true,
        'can_delete', true,
        'created_at', saved.created_at
    );
end;
$$;
revoke all on function public.mml_create_review_reply(uuid, text, boolean, text, boolean) from public, anon, authenticated;
grant execute on function public.mml_create_review_reply(uuid, text, boolean, text, boolean) to authenticated;

commit;

-- After applying this migration, grant founder privileges in Supabase SQL Editor with ONE of:
--   select mml_private.set_founder_by_username('your_username');
--   select mml_private.set_founder_by_email('your@email.com');
