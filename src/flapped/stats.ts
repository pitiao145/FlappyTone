/**
 * "Your 2026, Flapped" (brief 64): the year-recap numbers, from what the
 * server already holds for an account. Pure: no React, no network, no clock
 * except where a test passes one in. `src/data/flapped.ts` reads the rows,
 * this turns them into the story's numbers.
 *
 * Only real data, never invented: a stat whose rows are missing or too thin
 * is null, and the story skips that slide.
 */
import type { Tone } from "../game/gates.ts";
import { averageInPeriod, MIN_ATTEMPTS_TO_SHOW, type ShapeRow } from "../game/playerShape.ts";
import { closerPct, shapeDistance } from "../game/toneCompare.ts";

export const TONES: readonly Tone[] = [1, 2, 3, 4];

/** Under this many counted runs a player gets the short story. */
export const MINI_UNDER_RUNS = 3;
/** Heard gates a tone needs before it can be "best" or a "boss fight". */
export const MIN_TONE_ATTEMPTS = 5;
/** Heard gates each side (early, late) needs before "most improved" counts it. */
export const MIN_IMPROVE_SIDE = 5;
/** A rise under this many points is noise, not "most improved". */
export const MIN_IMPROVE_POINTS = 2;
/** Runs with a timestamp needed before "time of day" means anything. */
export const MIN_TIMED_RUNS = 5;

export interface FlappedInput {
  totalRuns: number;
  totalGates: number;
  wordCount: number;
  streakBest: number;
  displayName: string | null;
  isPro: boolean;
  /** Lifetime tone accuracy per single tone (`tone_accuracy_stats` "1".."4"). */
  perTone: { tone: Tone; attempts: number; accSum: number }[];
  /** Counted runs per local day (`counted_runs`). */
  days: { day: string; count: number }[];
  /** Per-week tone accuracy (`weekly_tone_accuracy`), every tier. */
  weeks: { week: string; tone: Tone; attempts: number; accSum: number }[];
  /** Pro: every counted run, any order (`run_log`). Empty for free accounts. */
  runs: { playedAt: string; perKey: Record<string, { gates: number; accSum: number }> }[];
  /** Pro: stored tone shapes (`player_tone_shapes`). */
  shapes: ShapeRow[];
  /** Jane's average line per tone (61 points), for the shape slide. */
  janeLines: Partial<Record<Tone, number[]>>;
}

export interface TonePct {
  tone: Tone;
  /** 0..100, rounded. */
  pct: number;
}

export type DayPeriod = "morning" | "afternoon" | "evening" | "night";

export interface FlappedStats {
  variant: "full" | "mini";
  isPro: boolean;
  name: string | null;
  runs: number;
  gates: number;
  words: number;
  streakBest: number;
  /** Favourite weekday, 0 = Monday … 6 = Sunday, with the runs per weekday. */
  weekday: { index: number; counts: number[] } | null;
  /** Every tone with enough heard gates, 1..4 order. */
  tones: TonePct[];
  best: TonePct | null;
  /** The weakest tone, only when it is not also the best. */
  weakest: TonePct | null;
  improved: { tone: Tone; from: number; to: number; delta: number; sinceDay: string } | null;
  timeOfDay: { hour: number; period: DayPeriod } | null;
  shape: { tone: Tone; sinceDay: string; then: number[]; now: number[]; jane: number[]; closer: number | null } | null;
}

const pct = (accSum: number, attempts: number) => Math.round((accSum / attempts) * 100);

/** Favourite weekday from runs per local day. Null with no days. */
export function favouriteWeekday(days: FlappedInput["days"]): FlappedStats["weekday"] {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  let any = false;
  for (const { day, count } of days) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (!m || !(count > 0)) continue;
    const js = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay();
    counts[(js + 6) % 7] += count;
    any = true;
  }
  if (!any) return null;
  let index = 0;
  for (let i = 1; i < 7; i++) if (counts[i] > counts[index]) index = i;
  return { index, counts };
}

export function tonePcts(perTone: FlappedInput["perTone"]): TonePct[] {
  return TONES.flatMap((tone) => {
    const t = perTone.find((p) => p.tone === tone);
    return t && t.attempts >= MIN_TONE_ATTEMPTS ? [{ tone, pct: pct(t.accSum, t.attempts) }] : [];
  });
}

/** One time-ordered slice of a tone's accuracy: a run (Pro) or a week. */
interface Bucket {
  at: string;
  attempts: number;
  accSum: number;
}

function bucketsFor(input: FlappedInput, tone: Tone): Bucket[] {
  const fromRuns = input.runs
    .map((r) => ({ at: r.playedAt, attempts: r.perKey[String(tone)]?.gates ?? 0, accSum: r.perKey[String(tone)]?.accSum ?? 0 }))
    .filter((b) => b.attempts > 0);
  const fromWeeks = input.weeks
    .filter((w) => w.tone === tone && w.attempts > 0)
    .map((w) => ({ at: w.week, attempts: w.attempts, accSum: w.accSum }));
  // Pro runs go back further (Sep) than the weekly table (late Nov).
  const buckets = fromRuns.length > 0 ? fromRuns : fromWeeks;
  return buckets.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/**
 * Early vs late accuracy for one tone: the first ~30% of its heard gates
 * against the last ~30%, never sharing a bucket. Null when either side is thin.
 */
export function earlyLate(buckets: Bucket[]): { from: number; to: number; sinceDay: string } | null {
  const total = buckets.reduce((s, b) => s + b.attempts, 0);
  if (buckets.length < 2 || total < MIN_IMPROVE_SIDE * 2) return null;
  const side = Math.max(MIN_IMPROVE_SIDE, total * 0.3);
  let i = 0;
  let eA = 0;
  let eS = 0;
  while (i < buckets.length && eA < side) {
    eA += buckets[i].attempts;
    eS += buckets[i].accSum;
    i++;
  }
  let j = buckets.length - 1;
  let lA = 0;
  let lS = 0;
  while (j >= i && lA < side) {
    lA += buckets[j].attempts;
    lS += buckets[j].accSum;
    j--;
  }
  if (eA < MIN_IMPROVE_SIDE || lA < MIN_IMPROVE_SIDE) return null;
  return { from: pct(eS, eA), to: pct(lS, lA), sinceDay: buckets[0].at.slice(0, 10) };
}

export function mostImproved(input: FlappedInput): FlappedStats["improved"] {
  let best: FlappedStats["improved"] = null;
  for (const tone of TONES) {
    const el = earlyLate(bucketsFor(input, tone));
    if (!el) continue;
    const delta = el.to - el.from;
    if (delta >= MIN_IMPROVE_POINTS && (!best || delta > best.delta)) best = { tone, ...el, delta };
  }
  return best;
}

export function periodOf(hour: number): DayPeriod {
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

/** The hour most runs started in, on this device's clock. */
export function timeOfDay(runs: FlappedInput["runs"]): FlappedStats["timeOfDay"] {
  const hours = new Array<number>(24).fill(0);
  let n = 0;
  for (const r of runs) {
    const d = new Date(r.playedAt);
    if (Number.isNaN(d.getTime())) continue;
    hours[d.getHours()]++;
    n++;
  }
  if (n < MIN_TIMED_RUNS) return null;
  let hour = 0;
  for (let h = 1; h < 24; h++) if (hours[h] > hours[hour]) hour = h;
  return { hour, period: periodOf(hour) };
}

const DAY_MS = 86_400_000;
const dayNum = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
const dayStr = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

/**
 * The tone's voice line from its first stretch of play against its latest,
 * over Jane's. Prefers `preferTone` (the most improved one), else the tone
 * with the most shape data. Needs at least two weeks of rows.
 */
export function shapeThenNow(
  rows: ShapeRow[],
  janeLines: FlappedInput["janeLines"],
  preferTone: Tone | null,
): FlappedStats["shape"] {
  const order = [...TONES].sort((a, b) => {
    if (a === preferTone) return -1;
    if (b === preferTone) return 1;
    const count = (t: Tone) => rows.filter((r) => r.key === String(t)).reduce((s, r) => s + r.count, 0);
    return count(b) - count(a);
  });
  for (const tone of order) {
    const jane = janeLines[tone];
    const mine = rows.filter((r) => r.key === String(tone) && /^\d{4}-\d{2}-\d{2}$/.test(r.day));
    if (!jane || mine.length < 2) continue;
    const days = mine.map((r) => dayNum(r.day)).sort((a, b) => a - b);
    const first = days[0];
    const last = days[days.length - 1];
    const span = last - first;
    if (span < 14) continue;
    const edge = Math.max(7, Math.round(span * 0.3));
    const then = averageInPeriod(mine, String(tone), dayStr(first), dayStr(first + edge - 1));
    const now = averageInPeriod(mine, String(tone), dayStr(last - edge + 1), dayStr(last));
    if (!then || !now || then.count < MIN_ATTEMPTS_TO_SHOW || now.count < MIN_ATTEMPTS_TO_SHOW) continue;
    const closer = closerPct(shapeDistance(now.line, jane), shapeDistance(then.line, jane));
    return { tone, sinceDay: dayStr(first), then: then.line, now: now.line, jane, closer };
  }
  return null;
}

export function flappedStats(input: FlappedInput): FlappedStats {
  const tones = tonePcts(input.perTone);
  const best = tones.length ? tones.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
  const low = tones.length ? tones.reduce((a, b) => (b.pct < a.pct ? b : a)) : null;
  const weakest = low && best && low.tone !== best.tone && low.pct < best.pct ? low : null;
  const improved = mostImproved(input);
  return {
    variant: input.totalRuns < MINI_UNDER_RUNS ? "mini" : "full",
    isPro: input.isPro,
    name: input.displayName,
    runs: input.totalRuns,
    gates: input.totalGates,
    words: input.wordCount,
    streakBest: input.streakBest,
    weekday: favouriteWeekday(input.days),
    tones,
    best,
    weakest,
    improved,
    timeOfDay: input.isPro ? timeOfDay(input.runs) : null,
    shape: input.isPro ? shapeThenNow(input.shapes, input.janeLines, improved?.tone ?? null) : null,
  };
}
