/**
 * Sole writer of `coach_runs` (brief 60): the Pro coach's memory, one row per
 * run × judged single tone, derived numbers only.
 *
 * Its own function rather than folded into `api/runlog.ts`: runlog counts
 * every account's runs (free and Pro, server-decided XP and limits), while
 * this is Pro only, carries different data, and takes a batch for the
 * one-time upload of a device's local history. Keeping them apart keeps
 * runlog's checks untouched (the shapes.ts pattern).
 *
 * Same shape as `api/shapes.ts`: service-role key, JWT-verified `user_id`,
 * Pro read from `entitlements` (never trusted from the client), every value
 * bounded here.
 *
 * Time: a live run must be within 24h of server time. The one-time upload
 * (`backfill: true`) may carry older runs, up to `BACKFILL_DAYS`, never the
 * future beyond 24h.
 */
import { createClient } from "@supabase/supabase-js";
import { json } from "./_json.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const BACKFILL_DAYS = 400;
/** The local history keeps 30 runs; a live post is 1. */
const MAX_RUNS = 30;
const MAX_GATES = 500;
const ZONES = new Set(["beginning", "middle", "end", "whole"]);
const DIRS = new Set(["high", "low"]);

export interface CoachRow {
  run_at: string;
  tone: number;
  pct: number;
  gates: number;
  habit_zone: string | null;
  habit_dir: string | null;
  habit_gates: number | null;
  habit_of: number | null;
}

const int = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

/**
 * The rows for a body's `runs` (each `{atMs, perTone: [{tone, pct, gates,
 * habit}]}`, pct null = not judged, skipped), or null when any part is wrong.
 */
export function parseRuns(raw: unknown, backfill: boolean, now = Date.now()): CoachRow[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > (backfill ? MAX_RUNS : 1)) return null;
  const rows: CoachRow[] = [];
  const seenRun = new Set<number>();
  for (const run of raw) {
    if (!run || typeof run !== "object") return null;
    const { atMs, perTone } = run as Record<string, unknown>;
    if (typeof atMs !== "number" || !Number.isFinite(atMs) || seenRun.has(atMs)) return null;
    if (atMs > now + DAY_MS) return null;
    if (atMs < now - (backfill ? BACKFILL_DAYS * DAY_MS : DAY_MS)) return null;
    seenRun.add(atMs);
    if (!Array.isArray(perTone) || perTone.length > 4) return null;
    const seenTone = new Set<number>();
    for (const line of perTone) {
      if (!line || typeof line !== "object") return null;
      const { tone, pct, gates, habit } = line as Record<string, unknown>;
      if (!int(tone, 1, 4) || seenTone.has(tone)) return null;
      seenTone.add(tone);
      if (pct === null) continue;
      if (!int(pct, 0, 100) || !int(gates, 0, MAX_GATES)) return null;
      let h: Pick<CoachRow, "habit_zone" | "habit_dir" | "habit_gates" | "habit_of"> = {
        habit_zone: null,
        habit_dir: null,
        habit_gates: null,
        habit_of: null,
      };
      if (habit != null) {
        if (typeof habit !== "object") return null;
        const { zone, dir, gates: hg, of } = habit as Record<string, unknown>;
        if (typeof zone !== "string" || !ZONES.has(zone) || typeof dir !== "string" || !DIRS.has(dir)) return null;
        if (!int(of, 1, MAX_GATES) || !int(hg, 1, of)) return null;
        h = { habit_zone: zone, habit_dir: dir, habit_gates: hg, habit_of: of };
      }
      rows.push({ run_at: new Date(atMs).toISOString(), tone, pct, gates, ...h });
    }
  }
  return rows;
}

export async function POST(request: Request): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[coach] Missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY env vars");
    return json(503, { error: "Coach memory is temporarily unavailable." });
  }

  const match = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "");
  if (!match) return json(401, { error: "Missing or malformed Authorization header." });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "Invalid request body." });
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const rows = parseRuns(b.runs, b.backfill === true);
  if (!rows) return json(400, { error: "runs are invalid." });

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const { data: userData, error: userError } = await supabase.auth.getUser(match[1]);
  const user = userData?.user;
  if (userError || !user) return json(401, { error: "Invalid or expired session." });
  if (user.is_anonymous) return json(403, { error: "Guests have no coach memory." });

  const { data: ent } = await supabase
    .from("entitlements")
    .select("has_access")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!ent?.has_access) return json(403, { error: "Coach memory is a Pro feature." });

  if (rows.length === 0) return json(200, { ok: true, rows: 0 });
  const { error } = await supabase
    .from("coach_runs")
    .upsert(
      rows.map((r) => ({ ...r, user_id: user.id })),
      { onConflict: "user_id,run_at,tone", ignoreDuplicates: true },
    );
  if (error) {
    console.error("[coach] insert failed", error);
    return json(502, { error: "Could not record the coach run." });
  }
  return json(200, { ok: true, rows: rows.length });
}
