/**
 * The Pro coach's memory on the server (brief 60). Writes go through
 * `api/coach.ts` (the table has no client write policy); reads are the
 * owner-only RLS select. Guests and free accounts send nothing.
 *
 * Never throws (the `src/data/` contract): a failed POST loses that run on
 * the server only (it stays in the local history), a failed read falls back
 * to the local history.
 */
import { getSupabase, warn } from "./supabase.ts";
import { getTier } from "./tier.ts";
import type { CoachResult } from "../game/coach.ts";
import { loadCoachHistory, rowsToHistory, type CoachHistoryEntry, type CoachRunRow } from "../game/coachStore.ts";

/** Runs the Coach tab reads. */
const READ_RUNS = 60;
/** One row per judged tone, so up to 4 rows a run. */
const READ_ROWS = READ_RUNS * 4;
const UPLOADED_KEY = "flappytone.coach.uploaded";
/** Mirrors api/coach.ts: backfill window and batch size. */
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const BACKFILL_MS = 400 * DAY_MS;
const MAX_UPLOAD = 30;

type Run = Pick<CoachHistoryEntry, "atMs" | "perTone">;

async function token(): Promise<{ token: string; userId: string } | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const s = data.session;
  if (!s?.access_token || s.user.is_anonymous) return null;
  return { token: s.access_token, userId: s.user.id };
}

async function post(runs: Run[], backfill: boolean, auth: { token: string }): Promise<boolean> {
  const res = await fetch("/api/coach", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${auth.token}` },
    body: JSON.stringify({
      backfill,
      runs: runs.map((r) => ({
        atMs: Math.round(r.atMs),
        perTone: r.perTone.map((t) => ({
          tone: t.tone,
          pct: t.pct === null ? null : Math.round(t.pct),
          gates: t.gates,
          habit: t.habit,
        })),
      })),
    }),
    keepalive: !backfill,
  });
  if (!res.ok) warn("coach", `POST failed: ${res.status}`);
  return res.ok;
}

/** A finished run's coach read, to the server. Pro only, fire-and-forget. */
export async function postCoachRun(r: CoachResult): Promise<void> {
  if (getTier() !== "pro" || !r.perTone.some((t) => t.pct !== null)) return;
  try {
    const auth = await token();
    if (auth) await post([r], false, auth);
  } catch (err) {
    warn("coach", "POST failed", err);
  }
}

/**
 * Pro: posts this device's local history once per account, so a player's
 * past before brief 60 isn't lost. The flag is set only after the server
 * accepted it; the server ignores duplicates, so a retry is harmless.
 */
/**
 * The local runs the server will accept in one backfill: judged, inside its
 * time window (with an hour's margin), one per millisecond, the newest
 * `MAX_UPLOAD`. The server rejects the whole batch on one bad run, so a run it
 * would refuse is dropped here rather than blocking the upload forever.
 */
export function uploadableRuns(history: CoachHistoryEntry[], now = Date.now()): CoachHistoryEntry[] {
  const seen = new Set<number>();
  const out: CoachHistoryEntry[] = [];
  for (const h of history) {
    const at = Math.round(h.atMs);
    if (!Number.isFinite(at) || at < now - BACKFILL_MS + HOUR_MS || at > now + DAY_MS - HOUR_MS) continue;
    if (seen.has(at) || !h.perTone.some((t) => t.pct !== null)) continue;
    seen.add(at);
    out.push(h);
  }
  return out.slice(-MAX_UPLOAD);
}

export async function uploadLocalCoachHistoryOnce(): Promise<void> {
  if (getTier() !== "pro") return;
  try {
    const auth = await token();
    if (!auth) return;
    const key = `${UPLOADED_KEY}.${auth.userId}`;
    if (localStorage.getItem(key)) return;
    const runs = uploadableRuns(loadCoachHistory());
    if (runs.length > 0 && !(await post(runs, true, auth))) return;
    localStorage.setItem(key, "1");
  } catch (err) {
    warn("coach", "upload failed", err);
  }
}

export interface CoachMemory {
  runs: CoachHistoryEntry[];
  source: "server" | "local";
}

/** The last ~60 runs, newest last. Local history on any failure. */
export async function fetchCoachHistory(): Promise<CoachMemory> {
  const local = (): CoachMemory => ({ runs: loadCoachHistory(), source: "local" });
  // Dev only (hard rule 7): screenshot seeding, rows or "error".
  if (import.meta.env.DEV) {
    const seeded = (globalThis as { __ftShotsCoachRows?: CoachRunRow[] | "error" }).__ftShotsCoachRows;
    if (seeded === "error") return local();
    if (seeded) return { runs: rowsToHistory(seeded), source: "server" };
  }
  try {
    const supabase = getSupabase();
    if (!supabase) return local();
    const { data: session } = await supabase.auth.getSession();
    const userId = session.session?.user.id;
    if (!userId) return local();
    const { data, error } = await supabase
      .from("coach_runs")
      .select("run_at, tone, pct, gates, habit_zone, habit_dir, habit_gates, habit_of")
      .eq("user_id", userId)
      .order("run_at", { ascending: false })
      .limit(READ_ROWS);
    if (error || !data) return local();
    const all = rowsToHistory(data);
    // A full page may cut the oldest run's rows (1–4 per run): drop that run.
    const runs = (data.length >= READ_ROWS ? all.slice(1) : all).slice(-READ_RUNS);
    // Nothing on the server yet (upload pending or failed): the device's own.
    return runs.length > 0 ? { runs, source: "server" } : local();
  } catch (err) {
    warn("coach", "read failed", err);
    return local();
  }
}
