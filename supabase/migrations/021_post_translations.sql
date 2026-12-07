-- Global Permanent Post / Review / Reply Translation Cache.
-- Apply after 001–020 in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Safe to rerun; transactional; private table accessible ONLY via service_role RPCs
-- called by the Cloudflare Worker (zero direct anon/authenticated access).
begin;

create table if not exists mml_private.post_translations (
    content_hash text not null check (content_hash ~ '^[a-f0-9]{64}$'),
    target_lang text not null check (target_lang in ('en', 'tr', 'es', 'de', 'pt', 'fr', 'it', 'sv')),
    translated_text text not null check (char_length(translated_text) between 1 and 4000),
    detected_lang text check (detected_lang is null or detected_lang ~ '^[a-z]{2,5}$'),
    provider text not null check (char_length(provider) between 1 and 32),
    hit_count integer not null default 1,
    created_at timestamptz not null default now(),
    last_used_at timestamptz not null default now(),
    primary key (content_hash, target_lang)
);

alter table mml_private.post_translations enable row level security;
revoke all on mml_private.post_translations from public, anon, authenticated;

create index if not exists mml_post_translations_used_idx
    on mml_private.post_translations (last_used_at desc);

create or replace function public.mml_get_post_translation(
    p_content_hash text,
    p_target_lang text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    rec mml_private.post_translations%rowtype;
begin
    if p_content_hash is null or p_content_hash !~ '^[a-f0-9]{64}$'
       or p_target_lang is null or p_target_lang not in ('en', 'tr', 'es', 'de', 'pt', 'fr', 'it', 'sv') then
        return jsonb_build_object('hit', false);
    end if;

    select * into rec
    from mml_private.post_translations
    where content_hash = p_content_hash
      and target_lang = p_target_lang;

    if not found then
        return jsonb_build_object('hit', false);
    end if;

    update mml_private.post_translations
    set hit_count = hit_count + 1,
        last_used_at = now()
    where content_hash = p_content_hash
      and target_lang = p_target_lang;

    return jsonb_build_object(
        'hit', true,
        'translated', rec.translated_text,
        'detected_lang', rec.detected_lang,
        'provider', rec.provider,
        'hit_count', rec.hit_count + 1
    );
end;
$$;

revoke all on function public.mml_get_post_translation(text, text) from public, anon, authenticated;
grant execute on function public.mml_get_post_translation(text, text) to service_role;

create or replace function public.mml_put_post_translation(
    p_content_hash text,
    p_target_lang text,
    p_translated_text text,
    p_detected_lang text default null,
    p_provider text default 'gemini'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    clean_lang text := nullif(lower(trim(coalesce(p_detected_lang, ''))), '');
    clean_provider text := left(coalesce(nullif(trim(p_provider), ''), 'gemini'), 32);
begin
    if p_content_hash is null or p_content_hash !~ '^[a-f0-9]{64}$'
       or p_target_lang is null or p_target_lang not in ('en', 'tr', 'es', 'de', 'pt', 'fr', 'it', 'sv')
       or p_translated_text is null or char_length(trim(p_translated_text)) < 1
       or char_length(p_translated_text) > 4000 then
        return jsonb_build_object('saved', false);
    end if;

    if clean_lang is not null and clean_lang !~ '^[a-z]{2,5}$' then
        clean_lang := null;
    end if;

    insert into mml_private.post_translations (
        content_hash, target_lang, translated_text, detected_lang, provider, hit_count, created_at, last_used_at
    )
    values (
        p_content_hash, p_target_lang, p_translated_text, clean_lang, clean_provider, 1, now(), now()
    )
    on conflict (content_hash, target_lang) do update
    set translated_text = excluded.translated_text,
        detected_lang = coalesce(excluded.detected_lang, mml_private.post_translations.detected_lang),
        provider = excluded.provider,
        last_used_at = now();

    return jsonb_build_object('saved', true);
end;
$$;

revoke all on function public.mml_put_post_translation(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.mml_put_post_translation(text, text, text, text, text) to service_role;

commit;
