-- 0038_streak_reminders — the opt-in streak email (brief 56).
--
-- 1. profiles.time_zone: the player's IANA time zone ("Asia/Taipei"), sent by
--    the client with each run and written by api/runlog.ts. The reminder
--    needs it to know when it is 19:00 for the player, and what "yesterday"
--    is in their calendar (streak_last_day is the client's local date).
-- 2. reminder_prefs: one row per account that answered the opt-in ask.
--    A row with email_opt_in = false is a "Not now" (or an unsubscribe), so
--    the ask never shows again on its own. Separate from
--    profiles.marketing_consent, which stays newsletter-only (Kit).
--    Owner can read their own row; every write goes through api/remind.ts
--    with the service role (hard rule 11: no client write policy).
-- 3. reminder_candidates(): the service-role read the hourly send uses:
--    opted-in, not paused accounts with their email, time zone, streak and
--    the local days they had counted runs in the last 3 UTC days, and
--    whether they played on the day of the last reminder (the ignored rule).
--
-- The hourly pg_cron job is in 0039 (it needs pg_cron + pg_net and a Vault
-- secret), so this schema can land on its own.
--
-- Rollback:
--   drop function public.reminder_candidates();
--   drop table public.reminder_prefs;
--   alter table public.profiles drop column time_zone;

alter table public.profiles
  add column time_zone text check (time_zone is null or (length(time_zone) between 1 and 64));

comment on column public.profiles.time_zone is
  'Brief 56: IANA time zone of the player''s last run. Sole writer: api/runlog.ts. Used by api/remind.ts.';

create table public.reminder_prefs (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  email_opt_in   boolean not null default false,
  opt_in_at      timestamptz,
  opt_in_source  text check (opt_in_source is null or opt_in_source in ('first_run', 'settings')),
  opt_out_at     timestamptz,
  remind_hour    smallint not null default 19 check (remind_hour between 0 and 23),
  ignored_count  smallint not null default 0 check (ignored_count >= 0),
  last_sent_at   timestamptz,
  last_sent_day  date,
  paused_at      timestamptz,
  unsub_token    uuid not null unique default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

alter table public.reminder_prefs enable row level security;

create policy reminder_prefs_read on public.reminder_prefs
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

revoke all on public.reminder_prefs from anon, authenticated;
grant select on public.reminder_prefs to authenticated;
grant all on public.reminder_prefs to service_role;

comment on table public.reminder_prefs is
  'Brief 56: streak-reminder email opt-in + send log, one row per account that answered the ask. Sole writer: api/remind.ts (service role). Never Kit.';

-- Opted-in, not-paused accounts, for api/remind.ts's hourly send.
create function public.reminder_candidates()
returns table (
  user_id         uuid,
  email           text,
  time_zone       text,
  streak_current  integer,
  streak_last_day date,
  remind_hour     smallint,
  ignored_count   smallint,
  last_sent_day   date,
  unsub_token     uuid,
  run_days        date[],
  played_last_sent boolean
)
language sql stable security definer set search_path = '' as $$
  select r.user_id, u.email::text, p.time_zone, p.streak_current, p.streak_last_day,
         r.remind_hour, r.ignored_count, r.last_sent_day, r.unsub_token,
         coalesce((select array_agg(c.day order by c.day)
                     from public.counted_runs c
                    where c.user_id = r.user_id
                      and c.day >= (now() at time zone 'utc')::date - 3
                      and c.count > 0), '{}'::date[]),
         r.last_sent_day is not null and exists (
           select 1 from public.counted_runs c
            where c.user_id = r.user_id and c.day = r.last_sent_day and c.count > 0)
    from public.reminder_prefs r
    join public.profiles p on p.id = r.user_id
    join auth.users u on u.id = r.user_id
   where r.email_opt_in
     and r.paused_at is null
     and u.email is not null
     and coalesce(u.is_anonymous, false) = false
$$;

revoke execute on function public.reminder_candidates() from public, anon, authenticated;
grant execute on function public.reminder_candidates() to service_role;
