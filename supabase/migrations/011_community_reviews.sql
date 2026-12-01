-- Community movie reviews, Social Feed sharing, 1-level replies, likes,
-- Google Play UGC-compliant reporting (auto-spoiler at 3 spoiler reports,
-- auto-hide at 3 abuse reports), user blocking, and admin moderation queue.
-- Apply after 001–010. Private library notes remain strictly untouched.
begin;

-- 1. Tables (all locked inside mml_private; exposed only via validated RPCs)

create table if not exists mml_private.community_users (
    user_id uuid primary key references auth.users(id) on delete cascade,
    ugc_accepted_at timestamptz,
    comment_banned_until timestamptz,
    ban_reason text not null default '',
    updated_at timestamptz not null default now()
);
alter table mml_private.community_users enable row level security;
revoke all on mml_private.community_users from public, anon, authenticated;

create table if not exists mml_private.movie_reviews (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    tmdb_id bigint not null check (tmdb_id between 1 and 9999999999),
    kind text not null default 'review' check (kind in ('review', 'feed')),
    body text not null check (char_length(body) between 2 and 1000),
    is_spoiler boolean not null default false,
    rating smallint check (rating is null or rating between 1 and 10),
    share_to_feed boolean not null default false,
    shared_at timestamptz,
    shared_day date,
    like_count int not null default 0 check (like_count >= 0),
    reply_count int not null default 0 check (reply_count >= 0),
    spoiler_report_count int not null default 0 check (spoiler_report_count >= 0),
    abuse_report_count int not null default 0 check (abuse_report_count >= 0),
    status text not null default 'visible' check (status in ('visible', 'auto_hidden', 'removed')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
alter table mml_private.movie_reviews add column if not exists kind text not null default 'review' check (kind in ('review', 'feed'));
alter table mml_private.movie_reviews drop constraint if exists movie_reviews_user_id_tmdb_id_key;
alter table mml_private.movie_reviews enable row level security;
revoke all on mml_private.movie_reviews from public, anon, authenticated;

create unique index if not exists mml_reviews_unique_detail_idx
    on mml_private.movie_reviews (user_id, tmdb_id)
    where kind = 'review';

create unique index if not exists mml_reviews_unique_feed_day_idx
    on mml_private.movie_reviews (user_id, tmdb_id, shared_day)
    where kind = 'feed' and shared_day is not null;

create index if not exists mml_reviews_movie_visible_idx
    on mml_private.movie_reviews (tmdb_id, created_at desc, id desc)
    where kind = 'review' and status = 'visible';

create index if not exists mml_reviews_feed_visible_idx
    on mml_private.movie_reviews (shared_at desc, id desc)
    where (kind = 'feed' or share_to_feed) and status = 'visible' and shared_at is not null;

create index if not exists mml_reviews_user_day_idx
    on mml_private.movie_reviews (user_id, shared_day)
    where (kind = 'feed' or share_to_feed) and shared_day is not null;

create index if not exists mml_reviews_user_created_idx
    on mml_private.movie_reviews (user_id, created_at desc);

create table if not exists mml_private.review_replies (
    id uuid primary key default gen_random_uuid(),
    review_id uuid not null references mml_private.movie_reviews(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    origin text not null default 'detail' check (origin in ('detail', 'feed')),
    body text not null check (char_length(body) between 2 and 500),
    is_spoiler boolean not null default false,
    spoiler_report_count int not null default 0 check (spoiler_report_count >= 0),
    abuse_report_count int not null default 0 check (abuse_report_count >= 0),
    status text not null default 'visible' check (status in ('visible', 'auto_hidden', 'removed')),
    created_at timestamptz not null default now()
);
alter table mml_private.review_replies enable row level security;
revoke all on mml_private.review_replies from public, anon, authenticated;

create index if not exists mml_replies_review_visible_idx
    on mml_private.review_replies (review_id, created_at asc, id asc)
    where status = 'visible';

create index if not exists mml_replies_user_created_idx
    on mml_private.review_replies (user_id, created_at desc);

create table if not exists mml_private.review_likes (
    review_id uuid not null references mml_private.movie_reviews(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (review_id, user_id)
);
alter table mml_private.review_likes enable row level security;
revoke all on mml_private.review_likes from public, anon, authenticated;

create table if not exists mml_private.review_reports (
    id uuid primary key default gen_random_uuid(),
    target_type text not null check (target_type in ('review', 'reply')),
    target_id uuid not null,
    reporter_id uuid not null references auth.users(id) on delete cascade,
    reason text not null check (reason in ('unmarked_spoiler', 'hate_speech', 'profanity', 'spam', 'other')),
    details text not null default '' check (char_length(details) <= 300),
    created_at timestamptz not null default now(),
    unique (target_type, target_id, reporter_id)
);
alter table mml_private.review_reports enable row level security;
revoke all on mml_private.review_reports from public, anon, authenticated;

create index if not exists mml_reports_target_idx
    on mml_private.review_reports (target_type, target_id);

create table if not exists mml_private.user_blocks (
    blocker_id uuid not null references auth.users(id) on delete cascade,
    blocked_user_id uuid not null references auth.users(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (blocker_id, blocked_user_id),
    constraint mml_block_not_self check (blocker_id <> blocked_user_id)
);
alter table mml_private.user_blocks enable row level security;
revoke all on mml_private.user_blocks from public, anon, authenticated;

create index if not exists mml_blocks_blocked_idx
    on mml_private.user_blocks (blocked_user_id);

-- 2. Internal helpers (narrow red-line moderation + safe author projection)

create or replace function mml_private.review_text_allowed(p_text text, p_max_len int default 1000)
returns text language plpgsql immutable security invoker set search_path = '' as $$
declare
    cleaned text;
    base text;
    variant text;
    token_str text;
    tok text;
    compact text;
    collapsed text;
    spaced_buf text;
    roots text[] := array[
        'nigger','faggot','hitler','heilhitler','siegheil','whitepower',
        'yahudilereolum','ermenilereolum','kurtlereolum','turklereolum',
        'killyourself','kendinioldur','intiharet','tecavuz','pedofil','pedophile',
        'orospucocug','orospucocu','ananisik','baciniisik','bacinisik','gotveren',
        'motherfucker','cocksucker'
    ];
    blocked_tokens text[] := array[
        'nazi','nazis','nazism','nigga','niggas','kike','chink','spic','wetback',
        'kys','rape','rapist','cunt','cunts','pkk','isid','daesh','isis',
        'orospu','oc','amcik','yarrak','yarak','sikeyim','sikerim','sikim','amk','aq'
    ];
    r text;
    c_root text;
begin
    if p_text is null then
        return 'empty_review';
    end if;
    cleaned := regexp_replace(p_text, E'[\\x01-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f]', '', 'g');
    cleaned := btrim(regexp_replace(replace(replace(cleaned, E'\r\n', E'\n'), E'\r', E'\n'), E'\n{3,}', E'\n\n', 'g'));
    if char_length(cleaned) < 2 then
        return 'empty_review';
    end if;
    if char_length(cleaned) > p_max_len then
        return 'too_long';
    end if;
    if cleaned ~* '(https?://|www\.|t\.me/|discord\.gg/|wa\.me/|bit\.ly/|tinyurl\.com/|(^|[^a-z0-9])[a-z0-9-]{2,}\.(com|net|org|xyz|ru|click|shop|vip|gg|io|me|tv|co)(/|$|[^a-z0-9]))' then
        return 'links_not_allowed';
    end if;
    if cleaned ~ '(.)\1{11,}' then
        return 'spam_not_allowed';
    end if;

    base := lower(translate(cleaned, 'İIıŞşĞğÇçÖöÜü', 'iiissggccoouu'));
    foreach variant in array array[base, translate(base, '0134578@$', 'oieastbas')] loop
        token_str := btrim(regexp_replace(variant, '[^a-z0-9]+', ' ', 'g'));
        if token_str <> '' then
            spaced_buf := '';
            foreach tok in array string_to_array(token_str, ' ') loop
                if tok = any(blocked_tokens) or regexp_replace(tok, '(.)\1+', '\1', 'g') = any(blocked_tokens) then
                    return 'moderation_blocked';
                end if;
                if char_length(tok) = 1 and tok ~ '^[a-z]$' then
                    spaced_buf := spaced_buf || tok;
                else
                    if char_length(spaced_buf) >= 2 then
                        if spaced_buf = any(blocked_tokens) or regexp_replace(spaced_buf, '(.)\1+', '\1', 'g') = any(blocked_tokens) then
                            return 'moderation_blocked';
                        end if;
                    end if;
                    spaced_buf := '';
                end if;
            end loop;
            if char_length(spaced_buf) >= 2 then
                if spaced_buf = any(blocked_tokens) or regexp_replace(spaced_buf, '(.)\1+', '\1', 'g') = any(blocked_tokens) then
                    return 'moderation_blocked';
                end if;
            end if;
        end if;
        compact := regexp_replace(variant, '[^a-z]+', '', 'g');
        collapsed := regexp_replace(compact, '(.)\1+', '\1', 'g');
        foreach r in array roots loop
            c_root := regexp_replace(r, '(.)\1+', '\1', 'g');
            if strpos(compact, r) > 0 or (char_length(c_root) >= 6 and strpos(collapsed, c_root) > 0) then
                return 'moderation_blocked';
            end if;
        end loop;
    end loop;
    return '';
end;
$$;
revoke all on function mml_private.review_text_allowed(text, int) from public, anon, authenticated;

create or replace function mml_private.clean_review_body(p_text text)
returns text language sql immutable security invoker set search_path = '' as $$
    select btrim(
        regexp_replace(
            replace(replace(
                regexp_replace(coalesce(p_text, ''), E'[\\x01-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f]', '', 'g'),
                E'\r\n', E'\n'), E'\r', E'\n'),
            E'\n{3,}', E'\n\n', 'g')
    );
$$;
revoke all on function mml_private.clean_review_body(text) from public, anon, authenticated;

-- Never exposes email or private fields; falls back to auth metadata if user has no public showcase yet.
create or replace function mml_private.author_public_info(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
    select coalesce((
        select jsonb_build_object(
            'username', u.username,
            'display_name', coalesce(
                nullif(btrim(p.display_name), ''),
                nullif(btrim(au.raw_user_meta_data->'mml_profile'->>'display_name'), ''),
                u.username
            ),
            'avatar_id', case
                when p.avatar_id in ('cat-luna','cat-cocoa','cat-sunshine','cat-sage','cat-coral','cat-cloud','cat-midnight','cat-peach','cat-sky','cat-mocha','cat-lilac','cat-mint','cat-cherry','cat-gold','cat-ocean','cat-silver')
                    then p.avatar_id
                when (au.raw_user_meta_data->'mml_profile'->>'avatar_id') in ('cat-luna','cat-cocoa','cat-sunshine','cat-sage','cat-coral','cat-cloud','cat-midnight','cat-peach','cat-sky','cat-mocha','cat-lilac','cat-mint','cat-cherry','cat-gold','cat-ocean','cat-silver')
                    then au.raw_user_meta_data->'mml_profile'->>'avatar_id'
                else 'cat-luna'
            end
        )
        from mml_private.usernames u
        left join mml_private.profiles p on p.user_id = u.user_id
        left join auth.users au on au.id = u.user_id
        where u.user_id = p_user
    ), jsonb_build_object('username', '', 'display_name', '', 'avatar_id', 'cat-luna'));
$$;
revoke all on function mml_private.author_public_info(uuid) from public, anon, authenticated;

-- 3. Public & Authenticated RPCs

create or replace function public.mml_community_protocol()
returns jsonb language sql immutable security definer set search_path = '' as $$
    select jsonb_build_object('service', 'mymovielist-community', 'protocol', 1);
$$;
revoke all on function public.mml_community_protocol() from public, anon, authenticated;
grant execute on function public.mml_community_protocol() to anon, authenticated;

create or replace function public.mml_movie_reviews(
    p_tmdb_id bigint, p_cursor jsonb default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    viewer uuid := auth.uid();
    cur_ts timestamptz := null;
    cur_id uuid := null;
    cap int := 20;
    items jsonb;
    mine jsonb := null;
    last_item jsonb;
    next_page jsonb := null;
    ugc_ok boolean := false;
    has_handle boolean := false;
begin
    if p_tmdb_id is null or p_tmdb_id < 1 or p_tmdb_id > 9999999999 then
        raise exception using errcode='22023', message='Invalid movie ID.';
    end if;
    if p_cursor is not null then
        if jsonb_typeof(p_cursor) <> 'object'
           or jsonb_typeof(p_cursor->'created_at') is distinct from 'string'
           or jsonb_typeof(p_cursor->'id') is distinct from 'string' then
            raise exception using errcode='22023', message='Invalid review cursor.';
        end if;
        cur_ts := (p_cursor->>'created_at')::timestamptz;
        cur_id := (p_cursor->>'id')::uuid;
    end if;

    if viewer is not null then
        select exists(select 1 from mml_private.usernames u where u.user_id = viewer) into has_handle;
        select coalesce((select cu.ugc_accepted_at is not null from mml_private.community_users cu where cu.user_id = viewer), false) into ugc_ok;
        select jsonb_build_object(
            'id', r.id,
            'tmdb_id', r.tmdb_id,
            'body', r.body,
            'is_spoiler', r.is_spoiler,
            'rating', r.rating,
            'share_to_feed', r.share_to_feed,
            'like_count', r.like_count,
            'reply_count', r.reply_count,
            'status', r.status,
            'created_at', r.created_at,
            'updated_at', r.updated_at
        ) into mine
        from mml_private.movie_reviews r
        where r.user_id = viewer and r.tmdb_id = p_tmdb_id and r.kind = 'review' and r.status <> 'removed';
    end if;

    select coalesce(jsonb_agg(row_json order by created_at desc, id desc), '[]'::jsonb)
    into items
    from (
        select
            r.created_at,
            r.id,
            (
                mml_private.author_public_info(r.user_id) ||
                jsonb_build_object(
                    'id', r.id,
                    'tmdb_id', r.tmdb_id,
                    'kind', r.kind,
                    'body', r.body,
                    'is_spoiler', r.is_spoiler,
                    'rating', r.rating,
                    'share_to_feed', r.share_to_feed,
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
                                -- Exact rule: feed replies can also be removed by parent post author;
                                -- detail replies can ONLY be deleted by the reply author.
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
                            limit 30
                        ) rp
                    ), '[]'::jsonb)
                )
            ) as row_json
        from mml_private.movie_reviews r
        join mml_private.usernames u on u.user_id = r.user_id
        where r.tmdb_id = p_tmdb_id
          and r.kind = 'review'
          and r.status = 'visible'
          and (viewer is null or not exists(
              select 1 from mml_private.user_blocks b
              where b.blocker_id = viewer and b.blocked_user_id = r.user_id
          ))
          and (viewer is null or not exists(
              select 1 from mml_private.review_reports rep
              where rep.target_type = 'review' and rep.target_id = r.id and rep.reporter_id = viewer
          ))
          and (cur_ts is null or (r.created_at, r.id) < (cur_ts, cur_id))
        order by r.created_at desc, r.id desc
        limit cap + 1
    ) sub;

    if jsonb_array_length(items) > cap then
        items := (select coalesce(jsonb_agg(v.val order by v.ord), '[]'::jsonb)
                  from jsonb_array_elements(items) with ordinality v(val, ord) where v.ord <= cap);
        last_item := items -> (cap - 1);
        next_page := jsonb_build_object('created_at', last_item->>'created_at', 'id', last_item->>'id');
    end if;

    return jsonb_build_object(
        'reviews', items,
        'my_review', mine,
        'ugc_accepted', ugc_ok,
        'has_username', has_handle,
        'next_cursor', next_page
    );
end;
$$;
revoke all on function public.mml_movie_reviews(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.mml_movie_reviews(bigint, jsonb) to anon, authenticated;

create or replace function public.mml_review_feed(
    p_query text default '', p_cursor jsonb default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    viewer uuid := auth.uid();
    search text := lower(btrim(coalesce(p_query, '')));
    cur_ts timestamptz := null;
    cur_id uuid := null;
    cap int := 16;
    items jsonb;
    last_item jsonb;
    next_page jsonb := null;
    ugc_ok boolean := false;
    has_handle boolean := false;
begin
    if char_length(search) > 60 or search ~ '[[:cntrl:]]' then
        raise exception using errcode='22023', message='Invalid feed search.';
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
          and (search = '' or strpos(lower(u.username), search) > 0
               or strpos(lower(coalesce(p.display_name, '')), search) > 0
               or strpos(lower(r.body), search) > 0)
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
        'ugc_accepted', ugc_ok,
        'has_username', has_handle,
        'next_cursor', next_page
    );
end;
$$;
revoke all on function public.mml_review_feed(text, jsonb) from public, anon, authenticated;
grant execute on function public.mml_review_feed(text, jsonb) to anon, authenticated;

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

    err_code := mml_private.review_text_allowed(p_body, 1000);
    if err_code <> '' then
        raise exception using errcode='22023', message=err_code;
    end if;
    cleaned := mml_private.clean_review_body(p_body);

    select * into existing from mml_private.movie_reviews where user_id = owner_id and tmdb_id = p_tmdb_id and kind = 'review' for update;
    has_existing := found;
    if has_existing and existing.status = 'removed' then
        raise exception using errcode='42501', message='review_removed';
    end if;

    -- Rate limits: max 3 writes/minute across reviews+replies; max 20 new reviews/UTC day.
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

    -- Feed sharing rules:
    -- * Same film can be shared to feed at most once (editing keeps original shared_at, never re-bumps).
    -- * Different films can be shared on the same day up to a gentle anti-spam cap of 5/day.
    if coalesce(p_share_to_feed, false) then
        if has_existing and existing.shared_at is not null then
            next_shared_at := existing.shared_at;
            next_shared_day := existing.shared_day;
        else
            select count(*) into daily_shares
            from mml_private.movie_reviews
            where user_id = owner_id and (kind = 'feed' or share_to_feed) and shared_day = today_utc;
            if daily_shares >= 5 then
                raise exception using errcode='54000', message='daily_feed_limit';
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
            -- Preserve auto-enforced spoiler flag if 3+ users already flagged it as spoiler.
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

-- Dedicated Feed-only post RPC: appears ONLY in Akış (Social Feed), NEVER on the movie detail page.
create or replace function public.mml_create_feed_post(
    p_tmdb_id bigint,
    p_body text,
    p_is_spoiler boolean default false,
    p_rating int default null,
    p_accept_ugc boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    handle text;
    cu mml_private.community_users%rowtype;
    err_code text;
    cleaned text;
    today_utc date := (now() at time zone 'UTC')::date;
    recent_writes int;
    daily_shares int;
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

    err_code := mml_private.review_text_allowed(p_body, 1000);
    if err_code <> '' then
        raise exception using errcode='22023', message=err_code;
    end if;
    cleaned := mml_private.clean_review_body(p_body);

    select (
        (select count(*) from mml_private.movie_reviews where user_id = owner_id and updated_at > now() - interval '1 minute')
        + (select count(*) from mml_private.review_replies where user_id = owner_id and created_at > now() - interval '1 minute')
    ) into recent_writes;
    if recent_writes >= 4 then
        raise exception using errcode='54000', message='temporarily_limited';
    end if;

    if exists(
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
        user_id, tmdb_id, kind, body, is_spoiler, rating, share_to_feed, shared_at, shared_day
    ) values (
        owner_id, p_tmdb_id, 'feed', cleaned, coalesce(p_is_spoiler, false), p_rating,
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
revoke all on function public.mml_create_feed_post(bigint, text, boolean, int, boolean) from public, anon, authenticated;
grant execute on function public.mml_create_feed_post(bigint, text, boolean, int, boolean) to authenticated;

create or replace function public.mml_delete_movie_review(p_review_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    deleted_count int;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if p_review_id is null then
        raise exception using errcode='22023', message='invalid_request';
    end if;
    delete from mml_private.movie_reviews where id = p_review_id and user_id = owner_id;
    get diagnostics deleted_count = row_count;
    if deleted_count = 0 then
        raise exception using errcode='42501', message='not_found';
    end if;
    return jsonb_build_object('deleted', true, 'id', p_review_id);
end;
$$;
revoke all on function public.mml_delete_movie_review(uuid) from public, anon, authenticated;
grant execute on function public.mml_delete_movie_review(uuid) to authenticated;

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

    err_code := mml_private.review_text_allowed(p_body, 500);
    if err_code <> '' then
        raise exception using errcode='22023', message=err_code;
    end if;
    cleaned := mml_private.clean_review_body(p_body);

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

create or replace function public.mml_delete_review_reply(p_reply_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    rep mml_private.review_replies%rowtype;
    parent_owner uuid;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if p_reply_id is null then
        raise exception using errcode='22023', message='invalid_request';
    end if;
    select * into rep from mml_private.review_replies where id = p_reply_id for update;
    if not found then
        raise exception using errcode='22023', message='not_found';
    end if;
    select r.user_id into parent_owner from mml_private.movie_reviews r where r.id = rep.review_id;

    -- Exact rule: reply author can always delete; parent review author can ONLY
    -- delete replies made on the Social Feed (origin = 'feed'), NOT detail-page replies.
    if rep.user_id <> owner_id and not (rep.origin = 'feed' and parent_owner = owner_id) then
        raise exception using errcode='42501', message='forbidden';
    end if;

    delete from mml_private.review_replies where id = p_reply_id;
    update mml_private.movie_reviews
    set reply_count = (select count(*) from mml_private.review_replies where review_id = rep.review_id and status = 'visible')
    where id = rep.review_id;

    return jsonb_build_object('deleted', true, 'id', p_reply_id, 'review_id', rep.review_id);
end;
$$;
revoke all on function public.mml_delete_review_reply(uuid) from public, anon, authenticated;
grant execute on function public.mml_delete_review_reply(uuid) to authenticated;

create or replace function public.mml_toggle_review_like(p_review_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    existed boolean;
    next_count int;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if p_review_id is null then
        raise exception using errcode='22023', message='invalid_request';
    end if;
    if not exists(select 1 from mml_private.movie_reviews where id = p_review_id and status = 'visible') then
        raise exception using errcode='22023', message='not_found';
    end if;

    delete from mml_private.review_likes where review_id = p_review_id and user_id = owner_id;
    existed := found;
    if not existed then
        insert into mml_private.review_likes(review_id, user_id) values (p_review_id, owner_id) on conflict do nothing;
    end if;

    update mml_private.movie_reviews
    set like_count = (select count(*) from mml_private.review_likes where review_id = p_review_id)
    where id = p_review_id
    returning like_count into next_count;

    return jsonb_build_object('liked', not existed, 'like_count', coalesce(next_count, 0));
end;
$$;
revoke all on function public.mml_toggle_review_like(uuid) from public, anon, authenticated;
grant execute on function public.mml_toggle_review_like(uuid) to authenticated;

create or replace function public.mml_report_community_content(
    p_target_type text,
    p_target_id uuid,
    p_reason text,
    p_details text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    reporter uuid := auth.uid();
    clean_details text;
    sp_count int := 0;
    ab_count int := 0;
    did_spoiler boolean := false;
    did_hide boolean := false;
    parent_review uuid := null;
begin
    if reporter is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if p_target_type not in ('review', 'reply') or p_target_id is null
       or p_reason not in ('unmarked_spoiler', 'hate_speech', 'profanity', 'spam', 'other') then
        raise exception using errcode='22023', message='invalid_request';
    end if;
    clean_details := left(mml_private.clean_review_body(coalesce(p_details, '')), 300);

    if p_target_type = 'review' then
        if not exists(select 1 from mml_private.movie_reviews where id = p_target_id and status <> 'removed') then
            raise exception using errcode='22023', message='not_found';
        end if;
        if exists(select 1 from mml_private.movie_reviews where id = p_target_id and user_id = reporter) then
            raise exception using errcode='22023', message='cannot_report_own';
        end if;
    else
        select review_id into parent_review from mml_private.review_replies where id = p_target_id and status <> 'removed';
        if parent_review is null then
            raise exception using errcode='22023', message='not_found';
        end if;
        if exists(select 1 from mml_private.review_replies where id = p_target_id and user_id = reporter) then
            raise exception using errcode='22023', message='cannot_report_own';
        end if;
    end if;

    insert into mml_private.review_reports(target_type, target_id, reporter_id, reason, details)
    values (p_target_type, p_target_id, reporter, p_reason, clean_details)
    on conflict (target_type, target_id, reporter_id) do update
        set reason = excluded.reason, details = excluded.details;

    select
        count(*) filter (where reason = 'unmarked_spoiler'),
        count(*) filter (where reason in ('hate_speech', 'profanity', 'spam', 'other'))
    into sp_count, ab_count
    from mml_private.review_reports
    where target_type = p_target_type and target_id = p_target_id;

    did_spoiler := sp_count >= 3;
    did_hide := ab_count >= 3;

    if p_target_type = 'review' then
        update mml_private.movie_reviews set
            spoiler_report_count = sp_count,
            abuse_report_count = ab_count,
            is_spoiler = is_spoiler or did_spoiler,
            status = case when did_hide and status = 'visible' then 'auto_hidden' else status end
        where id = p_target_id;
    else
        update mml_private.review_replies set
            spoiler_report_count = sp_count,
            abuse_report_count = ab_count,
            is_spoiler = is_spoiler or did_spoiler,
            status = case when did_hide and status = 'visible' then 'auto_hidden' else status end
        where id = p_target_id;
        if did_hide and parent_review is not null then
            update mml_private.movie_reviews
            set reply_count = (select count(*) from mml_private.review_replies where review_id = parent_review and status = 'visible')
            where id = parent_review;
        end if;
    end if;

    return jsonb_build_object(
        'reported', true,
        'auto_spoiler', did_spoiler,
        'auto_hidden', did_hide
    );
end;
$$;
revoke all on function public.mml_report_community_content(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.mml_report_community_content(text, uuid, text, text) to authenticated;

create or replace function public.mml_set_user_block(
    p_username text, p_blocked boolean default true
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    handle text := lower(btrim(coalesce(p_username, '')) collate "C");
    target_user uuid;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    if not handle collate "C" ~ '^[a-z][a-z0-9_]{2,23}$' then
        raise exception using errcode='22023', message='invalid_username';
    end if;
    select u.user_id into target_user from mml_private.usernames u where u.username = handle;
    if target_user is null then
        raise exception using errcode='22023', message='not_found';
    end if;
    if target_user = owner_id then
        raise exception using errcode='22023', message='cannot_block_self';
    end if;

    if coalesce(p_blocked, true) then
        insert into mml_private.user_blocks(blocker_id, blocked_user_id)
        values (owner_id, target_user) on conflict do nothing;
    else
        delete from mml_private.user_blocks
        where blocker_id = owner_id and blocked_user_id = target_user;
    end if;

    return jsonb_build_object('username', handle, 'blocked', coalesce(p_blocked, true));
end;
$$;
revoke all on function public.mml_set_user_block(text, boolean) from public, anon, authenticated;
grant execute on function public.mml_set_user_block(text, boolean) to authenticated;

create or replace function public.mml_list_blocked_users()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
begin
    if owner_id is null then
        raise exception using errcode='42501', message='sign_in_required';
    end if;
    return jsonb_build_object(
        'blocked', coalesce((
            select jsonb_agg(
                mml_private.author_public_info(b.blocked_user_id) ||
                jsonb_build_object('blocked_at', b.created_at)
                order by b.created_at desc
            )
            from mml_private.user_blocks b
            join mml_private.usernames u on u.user_id = b.blocked_user_id
            where b.blocker_id = owner_id
        ), '[]'::jsonb)
    );
end;
$$;
revoke all on function public.mml_list_blocked_users() from public, anon, authenticated;
grant execute on function public.mml_list_blocked_users() to authenticated;

-- 4. Admin Moderation Queue & Helper Functions (Supabase Dashboard / service_role only)

create or replace view mml_private.moderation_queue as
select
    'review'::text as target_type,
    r.id as target_id,
    r.tmdb_id,
    u.username,
    r.body,
    r.is_spoiler,
    r.status,
    r.spoiler_report_count,
    r.abuse_report_count,
    r.created_at
from mml_private.movie_reviews r
join mml_private.usernames u on u.user_id = r.user_id
where r.status = 'auto_hidden' or r.abuse_report_count > 0 or r.spoiler_report_count > 0
union all
select
    'reply'::text as target_type,
    rp.id as target_id,
    r.tmdb_id,
    u.username,
    rp.body,
    rp.is_spoiler,
    rp.status,
    rp.spoiler_report_count,
    rp.abuse_report_count,
    rp.created_at
from mml_private.review_replies rp
join mml_private.movie_reviews r on r.id = rp.review_id
join mml_private.usernames u on u.user_id = rp.user_id
where rp.status = 'auto_hidden' or rp.abuse_report_count > 0 or rp.spoiler_report_count > 0
order by abuse_report_count desc, spoiler_report_count desc, created_at desc;
revoke all on mml_private.moderation_queue from public, anon, authenticated;

create or replace function mml_private.admin_moderate_content(
    p_target_type text, p_target_id uuid, p_action text
) returns void language plpgsql security definer set search_path = '' as $$
declare
    parent_review uuid;
begin
    if p_target_type not in ('review', 'reply') or p_action not in ('approve', 'spoiler', 'remove') then
        raise exception 'Invalid moderation action.';
    end if;
    if p_target_type = 'review' then
        update mml_private.movie_reviews set
            status = case when p_action = 'remove' then 'removed' else 'visible' end,
            is_spoiler = case when p_action = 'spoiler' then true else is_spoiler end,
            abuse_report_count = case when p_action = 'approve' then 0 else abuse_report_count end
        where id = p_target_id;
    else
        update mml_private.review_replies set
            status = case when p_action = 'remove' then 'removed' else 'visible' end,
            is_spoiler = case when p_action = 'spoiler' then true else is_spoiler end,
            abuse_report_count = case when p_action = 'approve' then 0 else abuse_report_count end
        where id = p_target_id
        returning review_id into parent_review;
        if parent_review is not null then
            update mml_private.movie_reviews
            set reply_count = (select count(*) from mml_private.review_replies where review_id = parent_review and status = 'visible')
            where id = parent_review;
        end if;
    end if;
end;
$$;
revoke all on function mml_private.admin_moderate_content(text, uuid, text) from public, anon, authenticated;

create or replace function mml_private.admin_set_comment_ban(
    p_username text, p_hours int default 168, p_reason text default ''
) returns void language plpgsql security definer set search_path = '' as $$
declare
    target_user uuid;
begin
    select u.user_id into target_user from mml_private.usernames u where u.username = lower(btrim(p_username));
    if target_user is null then
        raise exception 'User not found.';
    end if;
    insert into mml_private.community_users(user_id, comment_banned_until, ban_reason, updated_at)
    values (
        target_user,
        case when p_hours <= 0 then null else now() + make_interval(hours => p_hours) end,
        coalesce(p_reason, ''),
        now()
    )
    on conflict (user_id) do update set
        comment_banned_until = excluded.comment_banned_until,
        ban_reason = excluded.ban_reason,
        updated_at = now();
end;
$$;
revoke all on function mml_private.admin_set_comment_ban(text, int, text) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
