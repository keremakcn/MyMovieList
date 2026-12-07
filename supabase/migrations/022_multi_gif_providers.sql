-- MyMovieList: Multi-Provider Cascading GIF Support (GIPHY + KLIPY)
-- Extends the strict verified CDN gif_url constraint and validator to allow both
-- GIPHY (media*.giphy.com/media/...) and KLIPY (static.klipy.com/...) official CDN links.
-- Zero file storage; strictly rejects arbitrary external image hosts.
-- Safe to run repeatedly (idempotent).

begin;

alter table mml_private.movie_reviews
    drop constraint if exists mml_reviews_gif_url_check;

alter table mml_private.movie_reviews
    add constraint mml_reviews_gif_url_check
    check (
        gif_url is null
        or (
            char_length(gif_url) <= 360
            and gif_url ~ '^https://(media[0-9]?\.giphy\.com/media|static\.klipy\.com)/[A-Za-z0-9_./-]+\.(gif|webp)(\?[A-Za-z0-9_=&%.+-]+)?$'
        )
    );

create or replace function mml_private.validate_gif_url(p_url text)
returns text language plpgsql immutable security invoker set search_path = '' as $$
declare
    cleaned text := btrim(coalesce(p_url, ''));
begin
    if cleaned = '' then
        return null;
    end if;
    if char_length(cleaned) > 360
       or cleaned !~ '^https://(media[0-9]?\.giphy\.com/media|static\.klipy\.com)/[A-Za-z0-9_./-]+\.(gif|webp)(\?[A-Za-z0-9_=&%.+-]+)?$' then
        raise exception using errcode='22023', message='invalid_gif';
    end if;
    return cleaned;
end;
$$;

revoke all on function mml_private.validate_gif_url(text) from public, anon, authenticated;

commit;
