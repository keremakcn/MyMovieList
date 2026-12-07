-- Apply after 001-013.
-- Optional freeform profile bio (up to 160 characters; omitted from public DTOs when empty).
-- Backward-compatible with existing clients.
begin;

alter table mml_private.profiles
    add column if not exists bio text not null default '';

do $$
begin
    if not exists (
        select 1 from pg_catalog.pg_constraint
        where conname = 'mml_profile_bio_check'
          and conrelid = 'mml_private.profiles'::regclass
    ) then
        alter table mml_private.profiles
            add constraint mml_profile_bio_check
            check (char_length(bio) <= 160 and not (bio ~ '[[:cntrl:]]'));
    end if;
end;
$$;

create or replace function mml_private.clean_bio(p_raw text)
returns text language sql immutable security invoker set search_path = '' as $$
    with cleaned as (
        select left(
            btrim(
                regexp_replace(
                    regexp_replace(coalesce(p_raw, ''), E'[\\x00-\\x1F\\x7F]+', ' ', 'g'),
                    '\s+', ' ', 'g'
                )
            ),
            160
        ) as val
    )
    select case
        when val = '' then ''
        when val ~* '(https?://|www\.|t\.me/|discord\.gg/|wa\.me/|bit\.ly/|tinyurl\.com/|\m[a-z0-9-]{2,}\.(com|net|org|xyz|ru|click|shop|vip|gg|io|me|tv|co)(/|\M))'
            then ''
        else val
    end
    from cleaned;
$$;
revoke all on function mml_private.clean_bio(text) from public, anon, authenticated;

create or replace function mml_private.resolve_bio(p_meta jsonb, p_profile_bio text)
returns text language sql immutable security invoker set search_path = '' as $$
    select case
        when jsonb_typeof(p_meta->'mml_profile') = 'object'
             and (p_meta->'mml_profile') ? 'bio'
            then mml_private.clean_bio(p_meta->'mml_profile'->>'bio')
        else mml_private.clean_bio(p_profile_bio)
    end;
$$;
revoke all on function mml_private.resolve_bio(jsonb, text) from public, anon, authenticated;

-- 1. Upgraded showcase writer accepting optional bio (alongside country_code, people, studios, shelves)
create or replace function public.mml_write_showcase(
    p_operation_id uuid, p_expected_revision bigint, p_action text, p_payload jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    current_profile mml_private.profiles%rowtype;
    request_hash text;
    ids bigint[];
    s_ids bigint[];
    norm_shelves jsonb := '[]'::jsonb;
    shelf_item jsonb;
    shelf_name text;
    shelf_film_ids bigint[];
    has_country boolean := false;
    next_country text := '';
    has_bio boolean := false;
    next_bio text := '';
    raw_bio text := '';
    has_show_people boolean := false;
    has_show_studios boolean := false;
    has_studio_ids boolean := false;
    has_show_shelves boolean := false;
    has_shared_shelves boolean := false;
    required text[] := array['display_name','avatar_id','tmdb_ids','show_ratings','show_stats'];
    allowed text[] := array[
        'display_name','avatar_id','country_code','bio','tmdb_ids','show_ratings','show_stats',
        'show_people','show_studios','studio_ids','show_shelves','shared_shelves'
    ];
begin
    if owner_id is null then
        raise exception using errcode='42501', message='Sign in before changing sharing.';
    end if;
    if p_operation_id is null or p_expected_revision is null or p_expected_revision<0
       or p_action is null or p_action not in ('publish','update','unpublish')
       or p_payload is null or jsonb_typeof(p_payload)<>'object'
       or octet_length(p_payload::text)>16384 then
        raise exception using errcode='22023', message='Invalid showcase operation.';
    end if;
    if p_action='unpublish' then
        if p_payload<>'{}'::jsonb then
            raise exception using errcode='22023', message='Invalid privacy operation.';
        end if;
    else
        has_country := p_payload ? 'country_code';
        has_bio := p_payload ? 'bio';
        has_show_people := p_payload ? 'show_people';
        has_show_studios := p_payload ? 'show_studios';
        has_studio_ids := p_payload ? 'studio_ids';
        has_show_shelves := p_payload ? 'show_shelves';
        has_shared_shelves := p_payload ? 'shared_shelves';
        if not (p_payload ?& required) or exists (
            select 1 from jsonb_object_keys(p_payload) k(name) where not k.name=any(allowed)
        ) or jsonb_typeof(p_payload->'display_name')<>'string'
          or char_length(p_payload->>'display_name')>40
          or (p_payload->>'display_name') ~ '[[:cntrl:]]'
          or jsonb_typeof(p_payload->'avatar_id')<>'string'
          or p_payload->>'avatar_id' not in ('cat-luna','cat-cocoa','cat-sunshine','cat-sage',
            'cat-coral','cat-cloud','cat-midnight','cat-peach','cat-sky','cat-mocha',
            'cat-lilac','cat-mint','cat-cherry','cat-gold','cat-ocean','cat-silver')
          or (has_country and jsonb_typeof(p_payload->'country_code')<>'string')
          or (has_bio and jsonb_typeof(p_payload->'bio')<>'string')
          or jsonb_typeof(p_payload->'tmdb_ids')<>'array'
          or jsonb_typeof(p_payload->'show_ratings')<>'boolean'
          or jsonb_typeof(p_payload->'show_stats')<>'boolean'
          or (has_show_people and jsonb_typeof(p_payload->'show_people')<>'boolean')
          or (has_show_studios and jsonb_typeof(p_payload->'show_studios')<>'boolean')
          or (has_studio_ids and jsonb_typeof(p_payload->'studio_ids')<>'array')
          or (has_show_shelves and jsonb_typeof(p_payload->'show_shelves')<>'boolean')
          or (has_shared_shelves and jsonb_typeof(p_payload->'shared_shelves')<>'array') then
            raise exception using errcode='22023', message='Invalid showcase fields.';
        end if;
        if has_country then
            next_country := btrim(coalesce(p_payload->>'country_code', ''));
            if next_country <> '' then
                next_country := upper(next_country);
                if not next_country ~ '^[A-Z]{2}$' then
                    raise exception using errcode='22023', message='Invalid country code.';
                end if;
            end if;
        end if;
        if has_bio then
            raw_bio := btrim(
                regexp_replace(
                    regexp_replace(coalesce(p_payload->>'bio', ''), E'[\\x00-\\x1F\\x7F]+', ' ', 'g'),
                    '\s+', ' ', 'g'
                )
            );
            if char_length(raw_bio) > 160 then
                raise exception using errcode='22023', message='Bio can be up to 160 characters.';
            end if;
            if raw_bio <> '' and raw_bio ~* '(https?://|www\.|t\.me/|discord\.gg/|wa\.me/|bit\.ly/|tinyurl\.com/|\m[a-z0-9-]{2,}\.(com|net|org|xyz|ru|click|shop|vip|gg|io|me|tv|co)(/|\M))' then
                raise exception using errcode='22023', message='External links are not allowed in bio.';
            end if;
            next_bio := raw_bio;
        end if;
        if jsonb_array_length(p_payload->'tmdb_ids')>6 or exists (
            select 1 from jsonb_array_elements(p_payload->'tmdb_ids') v(value)
            where jsonb_typeof(v.value)<>'number' or not v.value::text ~ '^[1-9][0-9]{0,9}$'
        ) then
            raise exception using errcode='22023', message='Choose up to six catalog films.';
        end if;
        select coalesce(array_agg(v.value::text::bigint order by v.ordinality),'{}'::bigint[])
            into ids from jsonb_array_elements(p_payload->'tmdb_ids') with ordinality v(value,ordinality);
        if cardinality(ids)<>(select count(distinct id) from unnest(ids) id)
          or exists (select 1 from unnest(ids) id where not exists (
            select 1 from public.mml_library l where l.user_id=owner_id and l.record_key='tmdb:'||id::text
          )) then
            raise exception using errcode='22023', message='Choose films from your own synced library.';
        end if;
        if has_studio_ids then
            if jsonb_array_length(p_payload->'studio_ids')>6 or exists (
                select 1 from jsonb_array_elements(p_payload->'studio_ids') v(value)
                where jsonb_typeof(v.value)<>'number' or not v.value::text ~ '^[1-9][0-9]{0,9}$'
            ) then
                raise exception using errcode='22023', message='Choose up to six catalog studios.';
            end if;
            select coalesce(array_agg(v.value::text::bigint order by v.ordinality),'{}'::bigint[])
                into s_ids from jsonb_array_elements(p_payload->'studio_ids') with ordinality v(value,ordinality);
            if cardinality(s_ids)<>(select count(distinct id) from unnest(s_ids) id) then
                raise exception using errcode='22023', message='Choose up to six unique catalog studios.';
            end if;
        end if;
        if has_shared_shelves then
            if jsonb_array_length(p_payload->'shared_shelves')>5 then
                raise exception using errcode='22023', message='Choose up to five shelves.';
            end if;
            for shelf_item in select value from jsonb_array_elements(p_payload->'shared_shelves') loop
                if jsonb_typeof(shelf_item)<>'object'
                   or not (shelf_item ?& array['name','tmdb_ids'])
                   or exists (
                       select 1 from jsonb_object_keys(shelf_item) k(name)
                       where k.name not in ('name','tmdb_ids')
                   )
                   or jsonb_typeof(shelf_item->'name')<>'string'
                   or jsonb_typeof(shelf_item->'tmdb_ids')<>'array' then
                    raise exception using errcode='22023', message='Invalid shared shelf.';
                end if;
                shelf_name := btrim(regexp_replace(shelf_item->>'name', '\s+', ' ', 'g'));
                if char_length(shelf_name) < 1 or char_length(shelf_name) > 40
                   or shelf_name ~ '[[:cntrl:]]'
                   or not mml_private.name_allowed(shelf_name) then
                    raise exception using errcode='22023', message='Choose a valid shelf name.';
                end if;
                if jsonb_array_length(shelf_item->'tmdb_ids') > 24 or exists (
                    select 1 from jsonb_array_elements(shelf_item->'tmdb_ids') v(value)
                    where jsonb_typeof(v.value)<>'number' or not v.value::text ~ '^[1-9][0-9]{0,9}$'
                ) then
                    raise exception using errcode='22023', message='Each shared shelf supports up to 24 catalog films.';
                end if;
                select coalesce(array_agg(v.value::text::bigint order by v.ordinality),'{}'::bigint[])
                    into shelf_film_ids
                    from jsonb_array_elements(shelf_item->'tmdb_ids') with ordinality v(value,ordinality);
                if cardinality(shelf_film_ids)<>(select count(distinct id) from unnest(shelf_film_ids) id)
                   or exists (select 1 from unnest(shelf_film_ids) id where not exists (
                       select 1 from public.mml_library l where l.user_id=owner_id and l.record_key='tmdb:'||id::text
                   )) then
                    raise exception using errcode='22023', message='Choose shelf films from your own synced library.';
                end if;
                norm_shelves := norm_shelves || jsonb_build_array(
                    jsonb_build_object('name', shelf_name, 'tmdb_ids', to_jsonb(shelf_film_ids))
                );
            end loop;
        end if;
    end if;
    request_hash := encode(sha256(convert_to(jsonb_build_object('action',p_action,
        'expected',p_expected_revision,'payload',p_payload)::text,'UTF8')),'hex');
    insert into mml_private.profiles(user_id) values (owner_id) on conflict (user_id) do nothing;
    select * into current_profile from mml_private.profiles p where p.user_id=owner_id for update;
    if current_profile.last_operation=p_operation_id then
        if current_profile.last_hash<>request_hash then
            raise exception using errcode='22023', message='Operation ID was reused.';
        end if;
        return jsonb_build_object('status','applied','settings',mml_private.profile_settings(owner_id));
    end if;
    if p_action<>'unpublish' and (current_profile.revision<>p_expected_revision
        or (p_action='update' and not current_profile.is_public)) then
        return jsonb_build_object('status','conflict','settings',mml_private.profile_settings(owner_id));
    end if;
    update mml_private.profiles p set
        is_public=case when p_action='publish' then true when p_action='unpublish' then false else p.is_public end,
        display_name=case when p_action='unpublish' then p.display_name else p_payload->>'display_name' end,
        avatar_id=case when p_action='unpublish' then p.avatar_id else p_payload->>'avatar_id' end,
        country_code=case when p_action='unpublish' or not has_country then p.country_code else next_country end,
        bio=case when p_action='unpublish' or not has_bio then p.bio else next_bio end,
        tmdb_ids=case when p_action='unpublish' then p.tmdb_ids else ids end,
        show_ratings=case when p_action='unpublish' then p.show_ratings else (p_payload->>'show_ratings')::boolean end,
        show_stats=case when p_action='unpublish' then p.show_stats else (p_payload->>'show_stats')::boolean end,
        show_people=case when p_action='unpublish' or not has_show_people then p.show_people else (p_payload->>'show_people')::boolean end,
        show_studios=case when p_action='unpublish' or not has_show_studios then p.show_studios else (p_payload->>'show_studios')::boolean end,
        studio_ids=case when p_action='unpublish' or not has_studio_ids then p.studio_ids else s_ids end,
        show_shelves=case when p_action='unpublish' or not has_show_shelves then p.show_shelves else (p_payload->>'show_shelves')::boolean end,
        shared_shelves=case when p_action='unpublish' or not has_shared_shelves then p.shared_shelves else norm_shelves end,
        revision=p.revision+1, last_operation=p_operation_id, last_hash=request_hash, updated_at=clock_timestamp()
        where p.user_id=owner_id;
    return jsonb_build_object('status','applied','settings',mml_private.profile_settings(owner_id));
end;
$$;
revoke all on function public.mml_write_showcase(uuid,bigint,text,jsonb) from public, anon, authenticated;
grant execute on function public.mml_write_showcase(uuid,bigint,text,jsonb) to authenticated;

-- 2. Upgraded public profile projection (includes country_code and bio when set)
create or replace function public.mml_public_profile(p_share_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    profile mml_private.profiles%rowtype;
    resolved_country text := '';
    resolved_bio text := '';
    films jsonb;
    counts jsonb;
    favorite_actors jsonb;
    favorite_directors jsonb;
    top_studios jsonb;
    projected_shelves jsonb := '[]'::jsonb;
    shelf_row jsonb;
    shelf_name text;
    shelf_films jsonb;
    result jsonb;
begin
    select * into profile from mml_private.profiles p
        where p.share_id=p_share_id and p.is_public and mml_private.name_allowed(p.display_name)
        and not exists (select 1 from mml_private.usernames u
            where u.user_id=p.user_id and not mml_private.name_allowed(u.username));
    if not found then return jsonb_build_object('found',false); end if;

    select
        mml_private.resolve_country_code(au.raw_user_meta_data, profile.country_code),
        mml_private.resolve_bio(au.raw_user_meta_data, profile.bio)
    into resolved_country, resolved_bio
    from auth.users au
    where au.id = profile.user_id;
    resolved_country := coalesce(resolved_country, mml_private.clean_country_code(profile.country_code));
    resolved_bio := coalesce(resolved_bio, mml_private.clean_bio(profile.bio));

    select coalesce(jsonb_agg(jsonb_build_object('tmdb_id',pick.id) ||
        case when profile.show_ratings and l.data->'rating'<>'null'::jsonb
             then jsonb_build_object('rating',l.data->'rating') else '{}'::jsonb end
        order by pick.ordinality),'[]'::jsonb) into films
    from unnest(profile.tmdb_ids) with ordinality pick(id,ordinality)
    join public.mml_library l on l.user_id=profile.user_id and l.record_key='tmdb:'||pick.id::text
    where l.data->'deleted_at'='null'::jsonb;

    result := jsonb_build_object('found',true,'share_id',profile.share_id,
        'display_name',profile.display_name,'avatar_id',profile.avatar_id,'films',films);
    if resolved_country <> '' then
        result := result || jsonb_build_object('country_code', resolved_country);
    end if;
    if resolved_bio <> '' then
        result := result || jsonb_build_object('bio', resolved_bio);
    end if;

    if profile.show_stats then
        select jsonb_build_object('total',count(*),
            'watched',count(*) filter (where l.data->>'status'='Watched'),
            'favorites',count(*) filter (where l.data->'favorite'='true'::jsonb),
            'watchlist',count(*) filter (where l.data->>'status'='Watchlist')) into counts
            from public.mml_library l where l.user_id=profile.user_id and l.data->'deleted_at'='null'::jsonb;
        result := result || jsonb_build_object('counts',counts);
    end if;
    if profile.show_people then
        select jsonb_agg(r.person_id order by r.edited_at desc, r.person_id asc) into favorite_actors
        from (
            select f.person_id, f.edited_at
            from mml_private.person_favorites f
            where f.user_id=profile.user_id and f.role='actor' and f.favorite
            order by f.edited_at desc, f.person_id asc
            limit 6
        ) r;
        if favorite_actors is not null and jsonb_array_length(favorite_actors) > 0 then
            result := result || jsonb_build_object('favorite_actors',favorite_actors);
        end if;
        select jsonb_agg(r.person_id order by r.edited_at desc, r.person_id asc) into favorite_directors
        from (
            select f.person_id, f.edited_at
            from mml_private.person_favorites f
            where f.user_id=profile.user_id and f.role='director' and f.favorite
            order by f.edited_at desc, f.person_id asc
            limit 6
        ) r;
        if favorite_directors is not null and jsonb_array_length(favorite_directors) > 0 then
            result := result || jsonb_build_object('favorite_directors',favorite_directors);
        end if;
    end if;
    if profile.show_studios and coalesce(array_length(profile.studio_ids, 1), 0) > 0 then
        select jsonb_agg(pick.id order by pick.ord) into top_studios
        from (
            select id, min(ordinality) as ord
            from unnest(profile.studio_ids) with ordinality as u(id, ordinality)
            where id between 1 and 9999999999
            group by id
            order by min(ordinality)
            limit 6
        ) pick;
        if top_studios is not null and jsonb_array_length(top_studios) > 0 then
            result := result || jsonb_build_object('top_studios',top_studios);
        end if;
    end if;
    if profile.show_shelves and jsonb_typeof(profile.shared_shelves) = 'array'
       and jsonb_array_length(profile.shared_shelves) > 0 then
        for shelf_row in select value from jsonb_array_elements(profile.shared_shelves) loop
            shelf_name := coalesce(shelf_row->>'name', '');
            if char_length(shelf_name) between 1 and 40
               and not (shelf_name ~ '[[:cntrl:]]')
               and mml_private.name_allowed(shelf_name)
               and jsonb_typeof(shelf_row->'tmdb_ids') = 'array' then
                select coalesce(jsonb_agg(jsonb_build_object('tmdb_id',pick.id) ||
                    case when profile.show_ratings and l.data->'rating'<>'null'::jsonb
                         then jsonb_build_object('rating',l.data->'rating') else '{}'::jsonb end
                    order by pick.ordinality),'[]'::jsonb) into shelf_films
                from (
                    select v.value::text::bigint as id, v.ordinality
                    from jsonb_array_elements(shelf_row->'tmdb_ids') with ordinality v(value, ordinality)
                    where jsonb_typeof(v.value) = 'number' and v.value::text ~ '^[1-9][0-9]{0,9}$'
                    limit 24
                ) pick
                join public.mml_library l on l.user_id=profile.user_id and l.record_key='tmdb:'||pick.id::text
                where l.data->'deleted_at'='null'::jsonb;
                if shelf_films is not null and jsonb_array_length(shelf_films) > 0 then
                    projected_shelves := projected_shelves || jsonb_build_array(
                        jsonb_build_object('name', shelf_name, 'films', shelf_films)
                    );
                end if;
            end if;
        end loop;
        if jsonb_array_length(projected_shelves) > 0 then
            result := result || jsonb_build_object('shelves', projected_shelves);
        end if;
    end if;
    return result;
end;
$$;
revoke all on function public.mml_public_profile(uuid) from public, anon, authenticated;
grant execute on function public.mml_public_profile(uuid) to anon, authenticated;

notify pgrst,'reload schema';
commit;
