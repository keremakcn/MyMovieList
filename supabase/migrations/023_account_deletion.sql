-- MyMovieList: Self-Service Account Deletion (Instant Freeze + 30-Day Grace Period + Automatic Purge)
-- Supports Google Play / KVKK / GDPR in-app & web account deletion without external third-party tickets.
-- Safe to run repeatedly (idempotent).

begin;

-- 1. Extend community visibility statuses to support reversible 'frozen' state during 30-day grace period
alter table mml_private.movie_reviews
    drop constraint if exists movie_reviews_status_check;
alter table mml_private.movie_reviews
    add constraint movie_reviews_status_check
    check (status in ('visible', 'auto_hidden', 'removed', 'frozen'));

alter table mml_private.review_replies
    drop constraint if exists review_replies_status_check;
alter table mml_private.review_replies
    add constraint review_replies_status_check
    check (status in ('visible', 'auto_hidden', 'removed', 'frozen'));

-- 2. Scheduled deletion queue (cascades automatically when auth.users row is permanently deleted)
create table if not exists mml_private.account_deletions (
    user_id uuid primary key references auth.users(id) on delete cascade,
    requested_at timestamptz not null default now(),
    scheduled_for timestamptz not null,
    was_public boolean not null default false,
    reason text not null default '' check (char_length(reason) <= 200)
);

create index if not exists mml_account_deletions_due_idx
    on mml_private.account_deletions (scheduled_for asc);

alter table mml_private.account_deletions enable row level security;
revoke all on table mml_private.account_deletions from public, anon, authenticated;

-- 3. Authenticated RPC: check whether current account is scheduled for deletion
create or replace function public.mml_account_deletion_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    owner_id uuid := auth.uid();
    rec record;
    rem int;
begin
    if owner_id is null then
        raise exception using errcode='28000', message='sign_in_required';
    end if;
    select requested_at, scheduled_for
      into rec
      from mml_private.account_deletions
     where user_id = owner_id;
    if not found then
        return jsonb_build_object(
            'scheduled', false,
            'requested_at', null,
            'scheduled_for', null,
            'days_remaining', 0
        );
    end if;
    rem := greatest(0, ceil(extract(epoch from (rec.scheduled_for - now())) / 86400.0)::int);
    return jsonb_build_object(
        'scheduled', true,
        'requested_at', rec.requested_at,
        'scheduled_for', rec.scheduled_for,
        'days_remaining', rem
    );
end;
$$;
revoke all on function public.mml_account_deletion_status() from public, anon, authenticated;
grant execute on function public.mml_account_deletion_status() to authenticated;

-- 4. Authenticated RPC: immediately freeze account & schedule permanent deletion in 30 days
create or replace function public.mml_request_account_deletion(p_reason text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    owner_id uuid := auth.uid();
    clean_reason text := left(btrim(regexp_replace(coalesce(p_reason, ''), E'[\\x00-\\x1f\\x7f]+', ' ', 'g')), 200);
    now_ts timestamptz := now();
    due_ts timestamptz := now_ts + interval '30 days';
    prev_public boolean := false;
    existing record;
begin
    if owner_id is null then
        raise exception using errcode='28000', message='sign_in_required';
    end if;

    select requested_at, scheduled_for
      into existing
      from mml_private.account_deletions
     where user_id = owner_id;

    if found then
        return jsonb_build_object(
            'scheduled', true,
            'requested_at', existing.requested_at,
            'scheduled_for', existing.scheduled_for,
            'days_remaining', greatest(0, ceil(extract(epoch from (existing.scheduled_for - now_ts)) / 86400.0)::int)
        );
    end if;

    select coalesce(p.is_public, false)
      into prev_public
      from mml_private.profiles p
     where p.user_id = owner_id;

    insert into mml_private.account_deletions (user_id, requested_at, scheduled_for, was_public, reason)
    values (owner_id, now_ts, due_ts, coalesce(prev_public, false), clean_reason)
    on conflict (user_id) do nothing;

    -- Immediately hide public showcase / social listing
    update mml_private.profiles
       set is_public = false,
           revision = revision + 1,
           updated_at = now_ts
     where user_id = owner_id
       and is_public = true;

    -- Immediately freeze visible community reviews, feed posts, and replies
    update mml_private.movie_reviews
       set status = 'frozen'
     where user_id = owner_id
       and status = 'visible';

    update mml_private.review_replies
       set status = 'frozen'
     where user_id = owner_id
       and status = 'visible';

    -- Immediately remove push tokens so frozen accounts receive zero notifications
    delete from mml_private.device_push_tokens
     where user_id = owner_id;

    return jsonb_build_object(
        'scheduled', true,
        'requested_at', now_ts,
        'scheduled_for', due_ts,
        'days_remaining', 30
    );
end;
$$;
revoke all on function public.mml_request_account_deletion(text) from public, anon, authenticated;
grant execute on function public.mml_request_account_deletion(text) to authenticated;

-- 5. Authenticated RPC: cancel pending deletion within 30 days & unfreeze account
create or replace function public.mml_cancel_account_deletion()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    owner_id uuid := auth.uid();
    rec record;
begin
    if owner_id is null then
        raise exception using errcode='28000', message='sign_in_required';
    end if;

    delete from mml_private.account_deletions
     where user_id = owner_id
    returning was_public into rec;

    if not found then
        return jsonb_build_object('scheduled', false, 'restored', false);
    end if;

    -- Restore community reviews, feed posts, and replies frozen by the request
    update mml_private.movie_reviews
       set status = 'visible'
     where user_id = owner_id
       and status = 'frozen';

    update mml_private.review_replies
       set status = 'visible'
     where user_id = owner_id
       and status = 'frozen';

    if rec.was_public then
        update mml_private.profiles
           set is_public = true,
               revision = revision + 1,
               updated_at = now()
         where user_id = owner_id;
    end if;

    return jsonb_build_object('scheduled', false, 'restored', true);
end;
$$;
revoke all on function public.mml_cancel_account_deletion() from public, anon, authenticated;
grant execute on function public.mml_cancel_account_deletion() to authenticated;

-- 6. Service-role RPC for Cloudflare Worker daily Cron: list accounts past 30-day grace period
create or replace function public.mml_due_account_deletions(p_limit int default 50)
returns jsonb
language sql
security definer
set search_path = ''
as $$
    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'user_id', d.user_id,
                'scheduled_for', d.scheduled_for
            )
            order by d.scheduled_for asc
        ),
        '[]'::jsonb
    )
    from (
        select user_id, scheduled_for
          from mml_private.account_deletions
         where scheduled_for <= now()
         order by scheduled_for asc
         limit greatest(1, least(coalesce(p_limit, 50), 200))
    ) d;
$$;
revoke all on function public.mml_due_account_deletions(int) from public, anon, authenticated;
grant execute on function public.mml_due_account_deletions(int) to service_role;

commit;
