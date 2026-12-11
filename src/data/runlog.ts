/**
 * Posting an account's runs and reading its run log back (brief 05; spec C).
 * Writes go through `api/runlog.ts` (the table has no client write policy),
 * via the outbox so a run played offline still lands; reads are the
 * owner-only RLS select.
 *
 * Never throws (the `src/data/` contract): a failed POST stays in the outbox
 * for the next load, a failed read shows the empty state.
 */
import { getSupabase, warn } from "./supabase.ts";
import { localDay } from "../game/playerShape.ts";
import type { PerKeyStat, RunLogEntry } from "../game/runTrend.ts";
import { drainOutbox, enqueueRun, type OutboxItem, type PostResult } from "./runOutbox.ts";
import { accountUserId, ensureProfile, refreshServerStats } from "./stats.ts";

async function bearer(): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** The device's IANA time zone, or undefined (the server keeps the last one). */
export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Drop a run only when the server answered for it (2xx) or said it can never
 * succeed: 400 (bad body) or 403 (a guest session). Anything else (404 when
 * the API is missing or misrouted, 401, 429, 5xx, no network) keeps it in the
 * outbox for the next load, so a run is never lost to a passing failure.
 */
export function resultForStatus(status: number): PostResult {
  if (status >= 200 && status < 300) return "done";
  if (status === 400 || status === 403) return "done";
  return "retry";
}

async function postItem(item: OutboxItem): Promise<PostResult> {
  const token = await bearer();
  if (!token) return "retry";
  const res = await fetch("/api/runlog", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    // tz: the streak email's clock (brief 56). The device's zone now, not at play time.
    body: JSON.stringify({ day: item.day, run: item.run, tz: deviceTimeZone() }),
    keepalive: true,
  });
  if (!res.ok) warn("runlog", `POST failed: ${res.status}`);
  return resultForStatus(res.status);
}

let draining: Promise<number> | null = null;

/** Posts every waiting run of the signed-in account. Returns how many were sent. */
export function flushRunOutbox(): Promise<number> {
  if (draining) return draining;
  draining = (async () => {
    try {
      const userId = await accountUserId();
      if (!userId) return 0;
      await ensureProfile(userId);
      return await drainOutbox(userId, postItem);
    } catch (err) {
      warn("runlog", "outbox drain failed", err);
      return 0;
    } finally {
      draining = null;
    }
  })();
  return draining;
}

/**
 * The account a run in flight belongs to, learned when it started
 * (`rememberRunAccount`). Lets `postRunLog` put the run in the outbox
 * synchronously, before its first `await`: a run ended inside `pagehide`
 * (brief 31) may never get past that `await`, and the outbox is what posts
 * it on the next load. `undefined` = not known yet.
 */
let runAccount: string | null | undefined;

/** Learns which account (if any) the run now starting belongs to. Never throws. */
export function rememberRunAccount(): void {
  void accountUserId().then(
    (id) => {
      runAccount = id;
    },
    () => undefined,
  );
}

/**
 * Logs one run for an account (every tier; the server decides what it keeps
 * and counts). Fire-and-forget; a no-op for a guest, whose progress stays on
 * the device. Refreshes the local cache from the server once it landed.
 */
export async function postRunLog(run: RunLogEntry): Promise<void> {
  try {
    // Into the outbox now if the account is already known (see `runAccount`);
    // the rest of this function only sends it.
    const known = runAccount;
    if (known) enqueueRun({ userId: known, day: localDay(), run });
    const userId = known || (await accountUserId());
    if (!userId) return;
    if (!known) enqueueRun({ userId, day: localDay(), run });
    if ((await flushRunOutbox()) > 0) await refreshServerStats();
  } catch (err) {
    warn("runlog", "POST failed", err);
  }
}

/** Every run's day and per-key numbers, for the daily trend; empty on any failure. */
export async function fetchTrendRows(): Promise<{ day: string; per_key: Record<string, PerKeyStat> }[]> {
  // Dev only (hard rule 7): the landing media script's seeded rows (brief 63, src/dev/lp-media.ts).
  if (import.meta.env.DEV) {
    const seeded = (globalThis as { __ftShotsTrend?: { day: string; per_key: Record<string, PerKeyStat> }[] }).__ftShotsTrend;
    if (seeded) return seeded;
  }
  try {
    const supabase = getSupabase();
    if (!supabase) return [];
    const { data: session } = await supabase.auth.getSession();
    const userId = session.session?.user.id;
    if (!userId) return [];
    const { data, error } = await supabase
      .from("run_log")
      .select("day, per_key")
      .eq("user_id", userId)
      .order("played_at", { ascending: true });
    if (error || !data) return [];
    return data as unknown as { day: string; per_key: Record<string, PerKeyStat> }[];
  } catch (err) {
    warn("runlog", "trend read failed", err);
    return [];
  }
}
