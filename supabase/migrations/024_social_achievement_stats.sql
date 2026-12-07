-- Authenticated Social Achievements stats RPC (read-only personal aggregate for the signed-in user).
-- Never exposes private library notes or other users' private data.
-- Apply after 001-023.
begin;

create or replace function public.mml_get_social_badge_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    uid uuid := auth.uid();
    v_posts int := 0;
    v_likes_total int := 0;
    v_best_post_likes int := 0;
    v_spoiler_posts int := 0;
    v_replied_posts int := 0;
    v_following int := 0;
    v_followers int := 0;
    v_dm_films int := 0;
    v_is_public boolean := false;
    v_showcase_films int := 0;
    v_shared_shelves int := 0;
begin
    if uid is null then
        raise exception using errcode = '42501', message = 'Sign in required.';
    end if;

    select
        count(*)::int,
        coalesce(sum(r.like_count), 0)::int,
        coalesce(max(r.like_count), 0)::int,
        count(*) filter (where r.is_spoiler)::int
    into v_posts, v_likes_total, v_best_post_likes, v_spoiler_posts
    from mml_private.movie_reviews r
    where r.user_id = uid
      and r.status = 'visible';

    select count(distinct rr.review_id)::int
    into v_replied_posts
    from mml_private.review_replies rr
    where rr.user_id = uid
      and rr.status = 'visible';

    select count(*)::int
    into v_following
    from mml_private.user_follows f
    where f.follower_id = uid;

    select count(*)::int
    into v_followers
    from mml_private.user_follows f
    where f.followed_id = uid;

    select count(distinct dm.movie_tmdb_id)::int
    into v_dm_films
    from mml_private.dm_messages dm
    where dm.sender_id = uid
      and dm.movie_tmdb_id is not null;

    select
        coalesce(p.is_public, false),
        case when coalesce(p.is_public, false) then coalesce(cardinality(p.tmdb_ids), 0) else 0 end,
        case when coalesce(p.is_public, false) and coalesce(p.show_shelves, false)
             then coalesce(jsonb_array_length(p.shared_shelves), 0)
             else 0 end
    into v_is_public, v_showcase_films, v_shared_shelves
    from mml_private.profiles p
    where p.user_id = uid;

    return jsonb_build_object(
        'posts_count', coalesce(v_posts, 0),
        'likes_received_total', coalesce(v_likes_total, 0),
        'best_single_post_likes', coalesce(v_best_post_likes, 0),
        'spoiler_posts_count', coalesce(v_spoiler_posts, 0),
        'distinct_replied_posts', coalesce(v_replied_posts, 0),
        'following_count', coalesce(v_following, 0),
        'followers_count', coalesce(v_followers, 0),
        'dm_film_cards_sent', coalesce(v_dm_films, 0),
        'is_public_showcase', coalesce(v_is_public, false),
        'showcase_films_count', coalesce(v_showcase_films, 0),
        'shared_shelves_count', coalesce(v_shared_shelves, 0)
    );
end;
$$;

revoke all on function public.mml_get_social_badge_stats() from public, anon, authenticated;
grant execute on function public.mml_get_social_badge_stats() to authenticated;

commit;
