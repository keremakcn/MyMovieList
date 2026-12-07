-- Strengthen new username claims with popular platform standards:
-- 3-24 ASCII chars, starts with a-z, ends with a-z0-9 (no trailing _),
-- no consecutive underscores (__), expanded reserved route/impersonation list,
-- and profanity/hate-speech policy check. Existing handles remain intact.

create or replace function public.mml_claim_username(p_username text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    owner_id uuid := auth.uid();
    chosen text := lower(btrim(p_username) collate "C");
    current_name text;
begin
    if owner_id is null then
        raise exception using errcode='42501', message='Sign in before choosing a username.';
    end if;
    if chosen is null
       or char_length(chosen) < 3
       or char_length(chosen) > 24
       or not chosen collate "C" ~ '^[a-z][a-z0-9_]{1,22}[a-z0-9]$'
       or position('__' in chosen) > 0
       or chosen in (
            'admin','administrator','api','auth','support','root','system',
            'myshelf','mymovielist','myserieslist','mygamelist','account','settings',
            'login','logout','register','signup','signin','profile','profiles','help',
            'about','official','null','undefined','feed','social','discover','explore',
            'stats','library','movies','movie','film','films','search','terms','privacy',
            'mod','moderator','staff','team','owner','founder','verify','verified',
            'security','status','guest','anonymous','deleted','unknown','home','index',
            'app','web','mobile','android','ios','desktop','download','static','assets',
            'public','private','user','users','recommendations','people','taste',
            'reviews','review','shelves','shelf'
       ) then
        raise exception using errcode='22023', message='Choose a valid username.';
    end if;
    if not mml_private.name_allowed(chosen) then
        raise exception using errcode='22023', message='This name is not allowed.';
    end if;
    insert into mml_private.usernames(user_id,username) values(owner_id,chosen)
        on conflict do nothing;
    select u.username into current_name from mml_private.usernames u where u.user_id=owner_id;
    return jsonb_build_object(
        'status',
        case
            when current_name = chosen then 'claimed'
            when current_name is not null then 'locked'
            else 'taken'
        end,
        'username', current_name
    );
end;
$$;

revoke all on function public.mml_claim_username(text) from public, anon, authenticated;
grant execute on function public.mml_claim_username(text) to authenticated;
