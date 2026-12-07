-- Twitter-style Community Feed: optional film attachment (free-form cinema posts & questions),
-- Turkish-aware #hashtag extraction + GIN indexing, verified GIPHY CDN gif_url links (zero file storage),
-- and smart-window Community Trends RPC (top #topics + top discussed films).
-- Apply after 011_community_reviews.sql.
begin;

-- 1. Schema extensions on mml_private.movie_reviews (idempotent, preserves all existing reviews)

alter table mml_private.movie_reviews
    alter column tmdb_id drop not null;

alter table mml_private.movie_reviews
    drop constraint if exists mml_reviews_kind_tmdb_check;
alter table mml_private.movie_reviews
    add constraint mml_reviews_kind_tmdb_check
    check (kind = 'feed' or tmdb_id is not null);

drop index if exists mml_private.mml_reviews_unique_feed_day_idx;
create unique index if not exists mml_reviews_unique_feed_day_idx
    on mml_private.movie_reviews (user_id, tmdb_id, shared_day)
    where kind = 'feed' and tmdb_id is not null and shared_day is not null;

alter table mml_private.movie_reviews
    add column if not exists tags text[] not null default '{}';

alter table mml_private.movie_reviews
    drop constraint if exists mml_reviews_tags_limit_check;
alter table mml_private.movie_reviews
    add constraint mml_reviews_tags_limit_check
    check (cardinality(tags) <= 4);

alter table mml_private.movie_reviews
    add column if not exists gif_url text;

alter table mml_private.movie_reviews
    drop constraint if exists mml_reviews_gif_url_check;
alter table mml_private.movie_reviews
    add constraint mml_reviews_gif_url_check
    check (
        gif_url is null
        or (
            char_length(gif_url) <= 320
            and gif_url ~ '^https://media[0-9]?\.giphy\.com/media/[A-Za-z0-9_./-]+\.(gif|webp)(\?[A-Za-z0-9_=&%.+-]+)?$'
        )
    );

create index if not exists mml_reviews_tags_gin_idx
    on mml_private.movie_reviews using gin (tags)
    where (kind = 'feed' or share_to_feed) and status = 'visible';

create index if not exists mml_reviews_trends_movie_idx
    on mml_private.movie_reviews (created_at desc, tmdb_id)
    where status = 'visible' and tmdb_id is not null;

-- 2. Internal helpers: Turkish-aware #hashtag normalization & strict GIPHY URL validation

create or replace function mml_private.normalize_feed_tag(p_raw text)
returns text language sql immutable security invoker set search_path = '' as $$
    select lower(
        translate(
            regexp_replace(btrim(coalesce(p_raw, '')), '^#+', ''),
            'İIŞĞÇÖÜ',
            'iışğçöü'
        )
    );
$$;
revoke all on function mml_private.normalize_feed_tag(text) from public, anon, authenticated;

create or replace function mml_private.extract_feed_tags(p_text text)
returns text[] language plpgsql immutable security invoker set search_path = '' as $$
declare
    m text[];
    norm text;
    result text[] := '{}';
begin
    if p_text is null or strpos(p_text, '#') = 0 then
        return result;
    end if;
    for m in
        select regexp_matches(
            p_text,
            '(^|[^[:alnum:]_])#([[:alpha:]çğıöşüÇĞİÖŞÜ][[:alnum:]_çğıöşüÇĞİÖŞÜ]{1,29})',
            'g'
        )
    loop
        norm := mml_private.normalize_feed_tag(m[2]);
        if char_length(norm) between 2 and 30
           and not (norm = any(result))
           and mml_private.review_text_allowed(norm, 32) = '' then
            result := array_append(result, norm);
            exit when cardinality(result) >= 4;
        end if;
    end loop;
    return result;
end;
$$;
revoke all on function mml_private.extract_feed_tags(text) from public, anon, authenticated;

create or replace function mml_private.validate_gif_url(p_url text)
returns text language plpgsql immutable security invoker set search_path = '' as $$
declare
    cleaned text := btrim(coalesce(p_url, ''));
begin
    if cleaned = '' then
        return null;
    end if;
    if char_length(cleaned) > 320
       or cleaned !~ '^https://media[0-9]?\.giphy\.com/media/[A-Za-z0-9_./-]+\.(gif|webp)(\?[A-Za-z0-9_=&%.+-]+)?$' then
        raise exception using errcode='22023', message='invalid_gif';
    end if;
    return cleaned;
end;
$$;
revoke all on function mml_private.validate_gif_url(text) from public, anon, authenticated;

-- Backfill tags on any existing feed rows cleanly
update mml_private.movie_reviews
set tags = mml_private.extract_feed_tags(body)
where (kind = 'feed' or share_to_feed) and cardinality(tags) = 0 and strpos(body, '#') > 0;

-- 3. Upgraded Feed Read RPC (supports optional #tag filter, movie filter, and returns tags + gif_url)

drop function if exists public.mml_review_feed(text, jsonb);
drop function if exists public.mml_review_feed(text, jsonb, text, bigint);

create or replace function public.mml_review_feed(
    p_query text default '',
    p_cursor jsonb default null,
    p_tag text default '',
    p_tmdb_id bigint default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    viewer uuid := auth.uid();
    raw_query text := btrim(coalesce(p_query, ''));
    search text := lower(translate(raw_query, 'İIŞĞÇÖÜ', 'iışğçöü'));
    tag_filter text := mml_private.normalize_feed_tag(p_tag);
    cur_ts timestamptz := null;
    cur_id uuid := null;
    cap int := 16;
    items jsonb;
    last_item jsonb;
    next_page jsonb := null;
    ugc_ok boolean := false;
    has_handle boolean := false;
begin
    if char_length(raw_query) > 60 or raw_query ~ '[[:cntrl:]]' then
        raise exception using errcode='22023', message='Invalid feed search.';
    end if;
    if tag_filter <> '' and (char_length(tag_filter) < 2 or char_length(tag_filter) > 30 or tag_filter !~ '^[[:alpha:]çğıöşü][[:alnum:]_çğıöşü]{1,29}$') then
        raise exception using errcode='22023', message='Invalid feed tag.';
    end if;
    if p_tmdb_id is not null and (p_tmdb_id < 1 or p_tmdb_id > 9999999999) then
        raise exception using errcode='22023', message='Invalid movie ID.';
    end if;
    if tag_filter = '' and left(raw_query, 1) = '#' then
        tag_filter := mml_private.normalize_feed_tag(raw_query);
        if tag_filter ~ '^[[:alpha:]çğıöşü][[:alnum:]_çğıöşü]{1,29}$' then
            search := '';
        else
            tag_filter := '';
        end if;
    end if;
    if p_cursor is not null then
        if jsonb_typeof(p_cursor) <> 'object'
           or jsonb_typeof(p_cursor->'shared_at') is distinct from 'string'
           or jsonb_typeof(p_cursor->'id') is distinct from 'string' then
            raise exception using errcode='22023', message='Invalid feed cursor.';
        end if;
        cur_ts := (p_cursor->>'shared_at')::timestamptz;
        cur_id := (p_cursor->>'id')::uuid;
    end if;

    if viewer is not null then
        select exists(select 1 from mml_private.usernames u where u.user_id = viewer) into has_handle;
        select coalesce((select cu.ugc_accepted_at is not null from mml_private.community_users cu where cu.user_id = viewer), false) into ugc_ok;
    end if;

    select coalesce(jsonb_agg(row_json order by shared_at desc, id desc), '[]'::jsonb)
    into items
    from (
        select
            r.shared_at,
            r.id,
            (
                mml_private.author_public_info(r.user_id) ||
                jsonb_build_object(
                    'id', r.id,
                    'tmdb_id', r.tmdb_id,
                    'kind', r.kind,
                    'body', r.body,
                    'tags', coalesce(to_jsonb(r.tags), '[]'::jsonb),
                    'gif_url', r.gif_url,
                    'is_spoiler', r.is_spoiler,
                    'rating', r.rating,
                    'share_to_feed', true,
                    'shared_at', r.shared_at,
                    'like_count', r.like_count,
                    'liked_by_me', case when viewer is null then false else exists(
                        select 1 from mml_private.review_likes l where l.review_id = r.id and l.user_id = viewer
                    ) end,
                    'reply_count', r.reply_count,
                    'is_mine', (viewer is not null and r.user_id = viewer),
                    'created_at', r.created_at,
                    'updated_at', r.updated_at,
                    'replies', coalesce((
                        select jsonb_agg(
                            mml_private.author_public_info(rp.user_id) ||
                            jsonb_build_object(
                                'id', rp.id,
                                'review_id', rp.review_id,
                                'origin', rp.origin,
                                'body', rp.body,
                                'is_spoiler', rp.is_spoiler,
                                'is_mine', (viewer is not null and rp.user_id = viewer),
                                'can_delete', (
                                    viewer is not null and (
                                        rp.user_id = viewer
                                        or (rp.origin = 'feed' and r.user_id = viewer)
                                    )
                                ),
                                'created_at', rp.created_at
                            )
                            order by rp.created_at asc, rp.id asc
                        )
                        from (
                            select rp2.*
                            from mml_private.review_replies rp2
                            join mml_private.usernames ru on ru.user_id = rp2.user_id
                            where rp2.review_id = r.id
                              and rp2.status = 'visible'
                              and (viewer is null or not exists(
                                  select 1 from mml_private.user_blocks b
                                  where b.blocker_id = viewer and b.blocked_user_id = rp2.user_id
                              ))
                              and (viewer is null or not exists(
                                  select 1 from mml_private.review_reports rep
                                  where rep.target_type = 'reply' and rep.target_id = rp2.id and rep.reporter_id = viewer
                              ))
                            order by rp2.created_at asc, rp2.id asc
                            limit 12
                        ) rp
                    ), '[]'::jsonb)
                )
            ) as row_json
        from mml_private.movie_reviews r
        join mml_private.usernames u on u.user_id = r.user_id
        left join mml_private.profiles p on p.user_id = r.user_id
        where (r.kind = 'feed' or r.share_to_feed)
          and r.shared_at is not null
          and r.status = 'visible'
          and (tag_filter = '' or r.tags @> array[tag_filter])
          and (p_tmdb_id is null or r.tmdb_id = p_tmdb_id)
          and (
              search = ''
              or strpos(lower(u.username), search) > 0
              or strpos(lower(translate(coalesce(p.display_name, ''), 'İIŞĞÇÖÜ', 'iışğçöü')), search) > 0
              or strpos(lower(translate(r.body, 'İIŞĞÇÖÜ', 'iışğçöü')), search) > 0
              or r.tags @> array[mml_private.normalize_feed_tag(search)]
          )
          and (viewer is null or not exists(
              select 1 from mml_private.user_blocks b
              where b.blocker_id = viewer and b.blocked_user_id = r.user_id
          ))
          and (viewer is null or not exists(
              select 1 from mml_private.review_reports rep
              where rep.target_type = 'review' and rep.target_id = r.id and rep.reporter_id = viewer
          ))
          and (cur_ts is null or (r.shared_at, r.id) < (cur_ts, cur_id))
        order by r.shared_at desc, r.id desc
        limit cap + 1
    ) sub;

    if jsonb_array_length(items) > cap then
        items := (select coalesce(jsonb_agg(v.val order by v.ord), '[]'::jsonb)
                  from jsonb_array_elements(items) with ordinality v(val, ord) where v.ord <= cap);
        last_item := items -> (cap - 1);
        next_page := jsonb_build_object('shared_at', last_item->>'shared_at', 'id', last_item->>'id');
    end if;

    return jsonb_build_object(
        'rows', items,
        'active_tag', nullif(tag_filter, ''),
        'active_tmdb_id', p_tmdb_id,
        'ugc_accepted', ugc_ok,
        'has_username', has_handle,
        'next_cursor', next_page
    );
end;
$$;
revoke all on function public.mml_review_feed(text, jsonb, text, bigint) from public, anon, authenticated;
grant execute on function public.mml_review_feed(text, jsonb, text, bigint) to anon, authenticated;

-- 4. Upgraded Feed-only Post RPC (optional film attachment, #tags extraction, verified GIPHY gif_url)

drop function if exists public.mml_create_feed_post(bigint, text, boolean, int, boolean);
drop function if exists public.mml_create_feed_post(bigint, text, boolean, int, boolean, text);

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

    err_code := mml_private.review_text_allowed(p_body, 600);
    if err_code <> '' then
        raise exception using errcode='22023', message=err_code;
    end if;
    cleaned := mml_private.clean_review_body(p_body);
    post_tags := mml_private.extract_feed_tags(cleaned);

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

-- 5. Community Trends RPC (top 5 #tags + top 5 discussed movies with smart 7d -> 30d -> all-time fallback)

create or replace function public.mml_feed_trends()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    viewer uuid := auth.uid();
    tag_items jsonb := '[]'::jsonb;
    movie_items jsonb := '[]'::jsonb;
    win_days int := 7;
    try_days int;
begin
    -- Top #topics from visible feed posts (7d -> 30d -> all time)
    foreach try_days in array array[7, 30, 0] loop
        select coalesce(jsonb_agg(jsonb_build_object('tag', tag, 'count', cnt, 'post_count', cnt) order by cnt desc, last_at desc, tag asc), '[]'::jsonb)
        into tag_items
        from (
            select t.tag, count(*)::int as cnt, max(r.shared_at) as last_at
            from mml_private.movie_reviews r
            cross join lateral unnest(r.tags) as t(tag)
            where (r.kind = 'feed' or r.share_to_feed)
              and r.status = 'visible'
              and r.shared_at is not null
              and (try_days = 0 or r.shared_at >= now() - make_interval(days => try_days))
              and (viewer is null or not exists(
                  select 1 from mml_private.user_blocks b
                  where b.blocker_id = viewer and b.blocked_user_id = r.user_id
              ))
            group by t.tag
            order by cnt desc, last_at desc, t.tag asc
            limit 5
        ) s;
        exit when jsonb_array_length(tag_items) >= 3 or try_days = 0;
    end loop;

    -- Top discussed movies across Feed posts + Movie Detail reviews (counts only; detail reviews never leak into Feed)
    foreach try_days in array array[7, 30, 0] loop
        win_days := try_days;
        select coalesce(jsonb_agg(
            jsonb_build_object(
                'tmdb_id', tmdb_id,
                'post_count', cnt,
                'feed_count', feed_cnt,
                'review_count', rev_cnt
            )
            order by cnt desc, last_at desc, tmdb_id asc
        ), '[]'::jsonb)
        into movie_items
        from (
            select
                r.tmdb_id,
                count(*)::int as cnt,
                count(*) filter (where r.kind = 'feed' or r.share_to_feed)::int as feed_cnt,
                count(*) filter (where r.kind = 'review')::int as rev_cnt,
                max(coalesce(r.shared_at, r.created_at)) as last_at
            from mml_private.movie_reviews r
            where r.status = 'visible'
              and r.tmdb_id is not null
              and (try_days = 0 or coalesce(r.shared_at, r.created_at) >= now() - make_interval(days => try_days))
              and (viewer is null or not exists(
                  select 1 from mml_private.user_blocks b
                  where b.blocker_id = viewer and b.blocked_user_id = r.user_id
              ))
            group by r.tmdb_id
            order by cnt desc, last_at desc, r.tmdb_id asc
            limit 5
        ) m;
        exit when jsonb_array_length(movie_items) >= 3 or try_days = 0;
    end loop;

    return jsonb_build_object(
        'tags', tag_items,
        'movies', movie_items,
        'window_days', win_days
    );
end;
$$;
revoke all on function public.mml_feed_trends() from public, anon, authenticated;
grant execute on function public.mml_feed_trends() to anon, authenticated;

commit;
