-- Apply after 001-014. Private custom shelves (up to 5) and manual 3D shelf order
-- synced across the owner's signed-in devices via portable movie record_keys.
-- Existing films, person favorites, public showcases and reviews are unchanged.
begin;

create table if not exists mml_private.user_shelves (
    user_id uuid primary key references auth.users(id) on delete cascade,
    shelves jsonb not null default '[]'::jsonb
        check (jsonb_typeof(shelves) = 'array' and jsonb_array_length(shelves) <= 5),
    shelf_order jsonb not null default '[]'::jsonb
        check (jsonb_typeof(shelf_order) = 'array' and jsonb_array_length(shelf_order) <= 500),
    edited_at timestamptz not null default '1970-01-01T00:00:00Z'::timestamptz,
    revision bigint not null default 0 check (revision >= 0)
);

alter table mml_private.user_shelves enable row level security;
revoke all on mml_private.user_shelves from public, anon, authenticated;

create or replace function public.mml_pull_private_shelves()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    current_row mml_private.user_shelves%rowtype;
begin
    if owner_id is null then
        raise exception using errcode = '42501', message = 'Sign in before reading shelves.';
    end if;
    select * into current_row
        from mml_private.user_shelves s
        where s.user_id = owner_id;
    if not found then
        return jsonb_build_object(
            'protocol', 1,
            'shelves', '[]'::jsonb,
            'shelf_order', '[]'::jsonb,
            'edited_at', null,
            'revision', 0
        );
    end if;
    return jsonb_build_object(
        'protocol', 1,
        'shelves', current_row.shelves,
        'shelf_order', current_row.shelf_order,
        'edited_at', current_row.edited_at,
        'revision', current_row.revision
    );
end;
$$;
revoke all on function public.mml_pull_private_shelves() from public, anon, authenticated;
grant execute on function public.mml_pull_private_shelves() to authenticated;

create or replace function public.mml_write_private_shelves(
    p_shelves jsonb,
    p_shelf_order jsonb,
    p_edited_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    current_row mml_private.user_shelves%rowtype;
    norm_shelves jsonb := '[]'::jsonb;
    norm_order text[];
    shelf_item jsonb;
    shelf_name text;
    shelf_keys text[];
    key_pattern constant text := '^(tmdb:[1-9][0-9]{0,9}|custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$';
begin
    if owner_id is null then
        raise exception using errcode = '42501', message = 'Sign in before saving shelves.';
    end if;
    if p_shelves is null or jsonb_typeof(p_shelves) <> 'array'
       or jsonb_array_length(p_shelves) > 5
       or octet_length(p_shelves::text) > 131072
       or p_shelf_order is null or jsonb_typeof(p_shelf_order) <> 'array'
       or jsonb_array_length(p_shelf_order) > 500
       or octet_length(p_shelf_order::text) > 32768
       or p_edited_at is null or not isfinite(p_edited_at)
       or p_edited_at < '1970-01-01T00:00:00Z'::timestamptz
       or p_edited_at > clock_timestamp() + interval '5 minutes' then
        raise exception using errcode = '22023', message = 'Invalid shelves payload.';
    end if;

    for shelf_item in select value from jsonb_array_elements(p_shelves) loop
        if jsonb_typeof(shelf_item) <> 'object'
           or not (shelf_item ?& array['name', 'record_keys'])
           or exists (
               select 1 from jsonb_object_keys(shelf_item) k(name)
               where k.name not in ('name', 'record_keys')
           )
           or jsonb_typeof(shelf_item->'name') <> 'string'
           or jsonb_typeof(shelf_item->'record_keys') <> 'array'
           or jsonb_array_length(shelf_item->'record_keys') > 500 then
            raise exception using errcode = '22023', message = 'Invalid shelf item.';
        end if;
        shelf_name := btrim(regexp_replace(shelf_item->>'name', '\s+', ' ', 'g'));
        if char_length(shelf_name) < 1 or char_length(shelf_name) > 40
           or shelf_name ~ '[[:cntrl:]]' then
            raise exception using errcode = '22023', message = 'Invalid shelf name.';
        end if;
        if exists (
            select 1 from jsonb_array_elements(shelf_item->'record_keys') v(val)
            where jsonb_typeof(v.val) <> 'string'
               or not ((v.val #>> '{}') ~ key_pattern)
        ) then
            raise exception using errcode = '22023', message = 'Invalid shelf movie key.';
        end if;
        select coalesce(array_agg(d.k order by d.ord), '{}'::text[])
            into shelf_keys
            from (
                select v.val as k, min(v.ordinality) as ord
                from jsonb_array_elements_text(shelf_item->'record_keys') with ordinality v(val, ordinality)
                group by v.val
            ) d;
        norm_shelves := norm_shelves || jsonb_build_array(
            jsonb_build_object('name', shelf_name, 'record_keys', to_jsonb(shelf_keys))
        );
    end loop;

    if exists (
        select 1 from jsonb_array_elements(p_shelf_order) v(val)
        where jsonb_typeof(v.val) <> 'string'
           or not ((v.val #>> '{}') ~ key_pattern)
    ) then
        raise exception using errcode = '22023', message = 'Invalid shelf order key.';
    end if;
    select coalesce(array_agg(d.k order by d.ord), '{}'::text[])
        into norm_order
        from (
            select v.val as k, min(v.ordinality) as ord
            from jsonb_array_elements_text(p_shelf_order) with ordinality v(val, ordinality)
            group by v.val
        ) d;

    insert into mml_private.user_shelves(user_id)
        values (owner_id)
        on conflict (user_id) do nothing;
    select * into current_row
        from mml_private.user_shelves s
        where s.user_id = owner_id
        for update;

    if current_row.revision = 0 or p_edited_at > current_row.edited_at then
        update mml_private.user_shelves s set
            shelves = norm_shelves,
            shelf_order = to_jsonb(norm_order),
            edited_at = p_edited_at,
            revision = s.revision + 1
        where s.user_id = owner_id
        returning * into current_row;
        return jsonb_build_object(
            'status', 'applied',
            'protocol', 1,
            'shelves', current_row.shelves,
            'shelf_order', current_row.shelf_order,
            'edited_at', current_row.edited_at,
            'revision', current_row.revision
        );
    end if;

    return jsonb_build_object(
        'status', 'stale',
        'protocol', 1,
        'shelves', current_row.shelves,
        'shelf_order', current_row.shelf_order,
        'edited_at', current_row.edited_at,
        'revision', current_row.revision
    );
end;
$$;
revoke all on function public.mml_write_private_shelves(jsonb, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.mml_write_private_shelves(jsonb, jsonb, timestamptz) to authenticated;

create or replace function public.mml_private_shelves_protocol()
returns jsonb language sql stable set search_path = '' as $$
    select jsonb_build_object('service', 'mymovielist-private-shelves', 'protocol', 1);
$$;
revoke all on function public.mml_private_shelves_protocol() from public, anon, authenticated;
grant execute on function public.mml_private_shelves_protocol() to anon, authenticated;

notify pgrst, 'reload schema';
commit;
