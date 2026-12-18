/**
 * Reads what the Flapped story needs (brief 64): the account's own rows only,
 * through the owner-only RLS selects every stats table already has. No new
 * table, no server function.
 *
 * Never throws (the `src/data/` contract): any failed part reads as empty,
 * and the story skips the slides it would have filled.
 */
import type { Tone } from "../game/gates.ts";
import type { ShapeRow } from "../game/playerShape.ts";
import { averagedShapes } from "../game/toneAccuracy.ts";
import type { SpeechStyle } from "../game/words.ts";
import { flappedStats, type FlappedInput, type FlappedStats } from "../flapped/stats.ts";
import { fetchShapes } from "./shapes.ts";
import { accountUserId, COUNTED_MODES, COUNTED_OUTCOMES, fetchComeBackRows, fetchServerStats } from "./stats.ts";
import { getSupabase, warn } from "./supabase.ts";

/** Every counted run's time and per-tone numbers (Pro keeps them all; free keeps 5). */
async function fetchTimedRuns(): Promise<FlappedInput["runs"]> {
  try {
    const supabase = getSupabase();
    const userId = await accountUserId();
    if (!supabase || !userId) return [];
    const { data, error } = await supabase
      .from("run_log")
      .select("played_at, per_key")
      .eq("user_id", userId)
      .in("mode", [...COUNTED_MODES])
      .in("outcome", [...COUNTED_OUTCOMES])
      .order("played_at", { ascending: true })
      .limit(5000);
    if (error || !data) return [];
    return (data as { played_at: string; per_key: FlappedInput["runs"][number]["perKey"] | null }[]).map((r) => ({
      playedAt: r.played_at,
      perKey: r.per_key ?? {},
    }));
  } catch (err) {
    warn("flapped", "runs read failed", err);
    return [];
  }
}

const TONE_KEY = /^[1-4]$/;

/** The story's numbers for the signed-in account, or null when signed out or the main read failed. */
export async function loadFlappedStats(opts: { isPro: boolean; style: SpeechStyle }): Promise<FlappedStats | null> {
  // Dev only (hard rule 7): screenshot and preview seeds (`?flapped=pro|free|mini`).
  if (import.meta.env.DEV) {
    const seeded = (globalThis as { __ftFlappedInput?: FlappedInput }).__ftFlappedInput;
    if (seeded) return flappedStats(seeded);
  }
  try {
    const [stats, comeBack, runs, shapes] = await Promise.all([
      fetchServerStats(),
      fetchComeBackRows(),
      opts.isPro ? fetchTimedRuns() : Promise.resolve([]),
      opts.isPro ? fetchShapes() : Promise.resolve([] as ShapeRow[]),
    ]);
    if (!stats) return null;
    const avg = averagedShapes().tone[opts.style];
    return flappedStats({
      totalRuns: stats.totalRuns,
      totalGates: stats.totalGates,
      wordCount: stats.wordIds.length,
      streakBest: stats.streakBest,
      displayName: stats.displayName,
      isPro: opts.isPro,
      perTone: stats.perTarget
        .filter((t) => TONE_KEY.test(t.target))
        .map((t) => ({ tone: Number(t.target) as Tone, attempts: t.attempts, accSum: t.accSum })),
      days: (comeBack.days ?? []).map((d) => ({ day: d.day, count: Number(d.count) })),
      weeks: (comeBack.weeks ?? [])
        .filter((w) => TONE_KEY.test(String(w.tone)))
        .map((w) => ({ week: w.week, tone: Number(w.tone) as Tone, attempts: Number(w.attempts), accSum: Number(w.sum_accuracy) })),
      runs,
      shapes,
      janeLines: { 1: avg[1], 2: avg[2], 3: avg[3], 4: avg[4] },
    });
  } catch (err) {
    warn("flapped", "read failed", err);
    return null;
  }
}
