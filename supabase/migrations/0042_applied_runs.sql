-- 0042_applied_runs — a run is added to an account once, however late its
-- retry (brief 65).
--
-- Bug: the idempotency key was run_log's (user_id, run_id), but a free
-- account's run_log keeps only 5 rows. A run the outbox resent after its row
-- was trimmed looked new and was added again. Also, api/runlog.ts looked the
-- run up and claimed its counted_runs slot in two steps, so two posts of one
-- run could take two slots.
--
-- Now applied_runs holds the key, and apply_run() decides, claims the slot
-- and adds the run in one transaction.
--
-- Apply BEFORE deploying the api/runlog.ts that calls apply_run().
-- record_run() stays, with the same arguments, for the API deployed until
-- then; it goes through apply_run() too, so both share one key.
-- No backfill of counters: past duplicates cannot be told apart.
--
-- Rollback (after rolling api/runlog.ts back):
--   re-create record_run() from 0030_server_stats.sql (create or replace);
--   drop function public.apply_run(uuid, uuid, date, text, integer, integer, text, real, jsonb, text[], boolean, boolean, integer, integer);
--   drop table public.applied_runs;

create table public.applied_runs (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  run_id     uuid not null,
  applied_at timestamptz not null default now(),
  primary key (user_id, run_id)
);

alter table public.applied_runs enable row level security;
-- No policy: nobody but the service role reads or writes it.
revoke all on public.applied_runs from public, anon, authenticated;
grant all on public.applied_runs to service_role;

comment on table public.applied_runs is
  'Brief 65: the runs already added to an account, so a retry adds nothing. An account''s rows older than 14 days go on its next run. Service role only, via apply_run().';

-- Runs already logged stay known to a retry that arrives after this migration.
insert into public.applied_runs (user_id, run_id, applied_at)
select user_id, run_id, played_at from public.run_log
where run_id is not null and played_at > now() - interval '14 days'
on conflict do nothing;

-- Adds one run to the account. Returns:
--   'applied'   — new, added
--   'duplicate' — already added; nothing changed
--   'limit'     — no counted_runs slot left that day; nothing changed, and
--                 the run is not marked, so a later retry can still land
-- p_limit: counted runs a day (null = take no slot). The rest as record_run (0030).
create function public.apply_run(
  p_user uuid, p_run uuid, p_day date, p_mode text, p_score integer, p_gates integer,
  p_outcome text, p_tone_acc real, p_per_key jsonb, p_words text[],
  p_stats boolean, p_streak boolean, p_ring integer, p_limit integer)
returns text language plpgsql security invoker set search_path = '' as $$
declare prev date; cur integer;
begin
  -- Lock the profile first: two runs of one player posted at once must not
  -- both read the same streak_last_day.
  select streak_last_day, streak_current into prev, cur
    from public.profiles where id = p_user for update;
  if not found then raise exception 'no profile for %', p_user; end if;

  -- The one step that decides whether the run is new.
  insert into public.applied_runs (user_id, run_id) values (p_user, p_run)
  on conflict do nothing;
  if not found then return 'duplicate'; end if;

  if p_stats and p_limit is not null and not public.claim_counted_run(p_user, p_day, p_limit) then
    delete from public.applied_runs where user_id = p_user and run_id = p_run;
    return 'limit';
  end if;

  -- The API takes a run at most 7 days old, so no retry can come after 14.
  delete from public.applied_runs
    where user_id = p_user and applied_at < now() - interval '14 days';

  insert into public.run_log (user_id, run_id, day, mode, score, gates, outcome, tone_acc, per_key)
  values (p_user, p_run, p_day, p_mode, p_score, p_gates, p_outcome, p_tone_acc, coalesce(p_per_key, '{}'));

  if p_stats then
    update public.profiles set
      total_runs   = total_runs + 1,
      total_gates  = total_gates + p_gates,
      best_score   = greatest(best_score, p_score),
      words_played = public.merge_words(words_played, p_words),
      synced_at    = now()
    where id = p_user;
    perform public.add_tone_accuracy(p_user, p_per_key);
  end if;

  if p_streak then
    -- prev null: first counted day. Same day: unchanged. Next day: +1.
    -- A gap: restart at 1. An older day than the last one (a late outbox
    -- post): changes nothing, the streak never moves backwards.
    if prev is null or p_day - prev > 1 then cur := 1;
    elsif p_day - prev = 1 then cur := cur + 1;
    end if;
    update public.profiles set
      streak_current  = cur,
      streak_best     = greatest(streak_best, cur),
      streak_last_day = greatest(coalesce(prev, p_day), p_day)
    where id = p_user;
  end if;

  if p_ring is not null then
    delete from public.run_log where user_id = p_user and id not in
      (select id from public.run_log where user_id = p_user order by played_at desc, id desc limit p_ring);
  end if;
  return 'applied';
end $$;

-- 0009's lesson: revoke from PUBLIC, not only the named roles.
revoke execute on function public.apply_run(uuid, uuid, date, text, integer, integer, text, real, jsonb, text[], boolean, boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.apply_run(uuid, uuid, date, text, integer, integer, text, real, jsonb, text[], boolean, boolean, integer, integer) to service_role;

-- Same signature, so 0030's revokes and grants still hold. Its caller claims
-- the slot itself, hence no limit here.
create or replace function public.record_run(
  p_user uuid, p_run uuid, p_day date, p_mode text, p_score integer, p_gates integer,
  p_outcome text, p_tone_acc real, p_per_key jsonb, p_words text[],
  p_stats boolean, p_streak boolean, p_ring integer)
returns boolean language sql security invoker set search_path = '' as $$
  select public.apply_run(p_user, p_run, p_day, p_mode, p_score, p_gates, p_outcome,
    p_tone_acc, p_per_key, p_words, p_stats, p_streak, p_ring, null) = 'applied'
$$;

comment on function public.record_run(uuid, uuid, date, text, integer, integer, text, real, jsonb, text[], boolean, boolean, integer) is
  'Deprecated by apply_run() (0042). Kept for the api/runlog.ts deployed before it.';
comment on table public.run_log is
  'One row per run (brief 05): every mode for Pro (never trimmed); a free account keeps its latest 5 counted runs. Not the idempotency key (applied_runs is). Voice-derived accuracy numbers, not audio. Sole writer: api/runlog.ts via apply_run().';
