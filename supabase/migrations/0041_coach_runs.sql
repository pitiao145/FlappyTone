-- 0041_coach_runs — the Pro coach's memory (brief 60): one row per counted
-- run × single tone the coach judged, derived numbers only (no audio, no
-- contour). The Coach tab reads the last ~60 runs for per-tone trends, habits
-- "still / fixed" and "fix next".
--
-- Writes are server-only (hard rule 11): api/coach.ts checks the session, a
-- permanent account and entitlements.has_access, bounds every value, then
-- inserts with the service role. The table has no client write policy.
-- (run_at, tone) is unique per user so the one-time upload of a device's
-- local history can be retried without duplicating rows.

create table public.coach_runs (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  run_at      timestamptz not null,
  tone        smallint not null check (tone between 1 and 4),
  pct         smallint not null check (pct between 0 and 100),
  gates       smallint not null check (gates between 0 and 500),
  habit_zone  text check (habit_zone in ('beginning', 'middle', 'end', 'whole')),
  habit_dir   text check (habit_dir in ('high', 'low')),
  habit_gates smallint check (habit_gates between 0 and 500),
  habit_of    smallint check (habit_of between 0 and 500),
  created_at  timestamptz not null default now(),
  primary key (user_id, run_at, tone),
  -- A habit is all four fields or none.
  check (
    (habit_zone is null and habit_dir is null and habit_gates is null and habit_of is null)
    or (habit_zone is not null and habit_dir is not null and habit_gates is not null and habit_of is not null
        and habit_gates <= habit_of)
  )
);

-- The read is "this user's newest runs": (user_id, run_at) leads the primary
-- key, so the brief's index is the primary key's own; no second index needed.

alter table public.coach_runs enable row level security;

-- Owner-only read, permanent accounts only (same guard as 0025 / 0026).
create policy coach_runs_read on public.coach_runs
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

-- Supabase's default privileges hand ALL on a new public table to anon and
-- authenticated (0023). Revoke, then grant back only the read.
revoke all on public.coach_runs from anon, authenticated;
grant select on public.coach_runs to authenticated;
grant all on public.coach_runs to service_role;

comment on table public.coach_runs is
  'Pro coach memory (brief 60): per run × judged single tone, tone accuracy % and the coach''s habit (zone/dir, gates of). Derived numbers, not audio. Sole writer: api/coach.ts.';
