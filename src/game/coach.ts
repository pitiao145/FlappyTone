/**
 * The coach's zone engine (brief 59). Pure: no React, no Web Audio.
 *
 * Reads a heard utterance against its reference and says, in coarse terms,
 * where it went wrong: the beginning, middle or end of the tone was too high,
 * too low, or OK. It never changes score, tone accuracy or the classifier: it
 * only reads the same trimmed, resampled line `toneAccuracyDetail` uses.
 *
 * - T1 is one level: judged as a whole ("too low" / "too high"), else on its
 *   end ("drifts at the end").
 * - T3 natural (low, no rise) never judges the end, so a missing rise is never
 *   flagged in natural style. Textbook T3 judges dip and rise.
 * - A run's verdict for a tone needs ≥2 scored gates and ≥ half of them
 *   agreeing (the same floor as `MIN_SCORED_GATES_FOR_TAKEAWAY`).
 */

import type { ContourPoint } from "./contours.ts";
import type { Tone } from "./gates.ts";
import { MIN_SCORED_GATES_FOR_TAKEAWAY } from "./scoring.ts";
import { resample, resampleFixed, trimOnset } from "./toneClassifier.ts";
import { tuning } from "./tuning.ts";
import type { SpeechStyle } from "./words.ts";

export type Zone = "beginning" | "middle" | "end";
/** T1 is judged as one level: "whole" = the whole line. */
export type ZoneKey = Zone | "whole";
export type Direction = "high" | "low";
export const ZONES: Zone[] = ["beginning", "middle", "end"];

/** Mean player − mean reference per zone, in chao. */
export type ZoneDeltas = [number, number, number];

export interface ZoneVerdict {
  zone: ZoneKey;
  dir: Direction;
  /** How far off, chao (absolute). */
  miss: number;
}

/** Points the line is compared at. */
const POINTS = 48;

/** The value at quantile `q` (0..1) of `v[from..to)` (fractions of the line). */
function quantile(v: number[], from: number, to: number, q: number): number {
  const part = v.slice(Math.floor(from * v.length), Math.max(Math.floor(from * v.length) + 1, Math.ceil(to * v.length)));
  const sorted = [...part].sort((a, b) => a - b);
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
const median = (v: number[], from: number, to: number) => quantile(v, from, to, 0.5);

/**
 * Per-zone difference (player − reference) in chao, or null when the
 * utterance is too short to say anything.
 *
 * Moving tones are read at their landmarks, not as zone averages: a T2's top,
 * a T4's peak and floor, a T3's dip. Those heights do not depend on WHEN the
 * player gets there, so rising a little earlier than the word's own line (the
 * learner's clock is never the speaker's) is not "too high". Each landmark is
 * a quantile over a wide window, so one tracker spike cannot set it.
 * Measured 10 Dec 2026: zone averages flagged 29% / 59% / 38% of our native
 * speaker's own T2 / T3 / T4 takes read against other words' lines.
 *
 * - T1: the median height of each third (a level line has no timing).
 * - T2: beginning = its low point (first 70%), end = its top (last 40%).
 * - T3: beginning = its start (first 20%), middle = its dip, end = its top
 *   after the dip (last 30%; textbook only).
 * - T4: beginning = its peak (first 50%), end = its floor (last 50%).
 */
export function zoneDeltas(utterance: ContourPoint[], reference: number[] | null, tone: Tone): ZoneDeltas | null {
  if (!reference || reference.length < 2 || utterance.length < 2) return null;
  const trimmed = trimOnset(utterance, tuning().toneClassifierOnsetTrimFraction);
  if (trimmed.length < 2) return null;
  const s = resample(trimmed, POINTS);
  const g = resampleFixed(reference, POINTS);
  const diff = (f: (v: number[]) => number) => f(s) - f(g);
  switch (tone) {
    case 1:
      return [diff((v) => median(v, 0, 1 / 3)), diff((v) => median(v, 1 / 3, 2 / 3)), diff((v) => median(v, 2 / 3, 1))];
    case 2:
      return [diff((v) => quantile(v, 0, 0.7, 0.1)), 0, diff((v) => quantile(v, 0.6, 1, 0.9))];
    case 3:
      return [
        diff((v) => median(v, 0, 0.2)),
        diff((v) => quantile(v, 0, 1, 0.08)),
        diff((v) => quantile(v, 0.7, 1, 0.9)),
      ];
    case 4:
      return [diff((v) => quantile(v, 0, 0.5, 0.9)), 0, diff((v) => quantile(v, 0.5, 1, 0.1))];
  }
}

/**
 * The landmarks each moving tone is judged on. T2 and T4 have no middle
 * landmark (the middle of a rise or fall is all timing). T3's start is left
 * out: our speaker's own starts vary ±1 chao word to word, and the dip is
 * what makes a third tone.
 */
const JUDGED: Record<Tone, Zone[]> = {
  1: ["beginning", "middle", "end"],
  2: ["beginning", "end"],
  3: ["middle", "end"],
  4: ["beginning", "end"],
};

/**
 * Which side of a landmark gets the wide tolerance. From our speaker's own
 * takes read against other words' lines (p5..p95, probe of 10 Dec 2026):
 * a T2's low point varies −0.3..+0.9 (tight below: a dip as deep as a third
 * tone's is not a T2), a T3's dip −0.5..+0.4 (going lower is never a T3
 * mistake), its rise and a T4's floor about ±1. Everything else is tight.
 */
const WIDE_SIDES: Partial<Record<Tone, Partial<Record<Zone, Direction[]>>>> = {
  2: { beginning: ["high"] },
  3: { middle: ["low"], end: ["high", "low"] },
  4: { end: ["high", "low"] },
};

/** The zones a tone is judged on (T1: its level, as one). For the per-try chips. */
export function judgedZones(tone: Tone, style: SpeechStyle = "textbook"): ZoneKey[] {
  if (tone === 1) return ["whole", "end"];
  return JUDGED[tone].filter((z) => !(tone === 3 && style === "natural" && z === "end"));
}

/** How far a zone may sit from the reference before it is "too high/low", chao. */
export function zoneTol(tone: Tone, zone: ZoneKey, dir: Direction): number {
  if (tone === 1) return tuning().coachLevelTolChao;
  const wide = zone !== "whole" && WIDE_SIDES[tone]?.[zone]?.includes(dir);
  return wide ? tuning().coachWideTolChao : tuning().coachZoneTolChao;
}

const dirOf = (d: number, tol: number): Direction | null => (d > tol ? "high" : d < -tol ? "low" : null);

/**
 * Which zones of ONE attempt missed. Empty = all OK. Also used live by the
 * practise screen for each try.
 */
export function judgeAttempt(deltas: ZoneDeltas, tone: Tone, style: SpeechStyle = "textbook"): ZoneVerdict[] {
  if (tone === 1) {
    const tol = tuning().coachLevelTolChao;
    const mean = (deltas[0] + deltas[1] + deltas[2]) / 3;
    const whole = dirOf(mean, tol);
    if (whole) return [{ zone: "whole", dir: whole, miss: Math.abs(mean) }];
    const end = dirOf(deltas[2] - mean, tol);
    return end ? [{ zone: "end", dir: end, miss: Math.abs(deltas[2] - mean) }] : [];
  }
  const out: ZoneVerdict[] = [];
  ZONES.forEach((zone, i) => {
    if (!JUDGED[tone].includes(zone)) return;
    // Natural T3 is low and falling: the rise is not part of it.
    if (tone === 3 && style === "natural" && zone === "end") return;
    const dir = dirOf(deltas[i], zoneTol(tone, zone, deltas[i] > 0 ? "high" : "low"));
    if (dir) out.push({ zone, dir, miss: Math.abs(deltas[i]) });
  });
  return out;
}

/** One heard single-syllable gate, as the coach sees it. */
export interface CoachGate {
  tone: Tone;
  style: SpeechStyle;
  deltas: ZoneDeltas;
  toneAccuracy: number | null;
  wordId?: string;
  hanzi?: string;
  pinyin?: string;
}

export interface Habit {
  zone: ZoneKey;
  dir: Direction;
  /** Gates that showed it / gates judged. */
  gates: number;
  of: number;
}

/**
 * A tone's habit this run: the zone+direction most gates agree on, weighted by
 * how big the miss is. Null when <2 scored gates or no zone gets ≥ half.
 */
export function toneHabit(gates: CoachGate[]): Habit | null {
  if (gates.length < MIN_SCORED_GATES_FOR_TAKEAWAY) return null;
  const tally = new Map<string, { zone: ZoneKey; dir: Direction; count: number; miss: number }>();
  for (const g of gates) {
    for (const v of judgeAttempt(g.deltas, g.tone, g.style)) {
      const key = `${v.zone}:${v.dir}`;
      const t = tally.get(key) ?? { zone: v.zone, dir: v.dir, count: 0, miss: 0 };
      t.count += 1;
      t.miss += v.miss;
      tally.set(key, t);
    }
  }
  let best: { zone: ZoneKey; dir: Direction; count: number; miss: number } | null = null;
  for (const t of tally.values()) {
    if (t.count < MIN_SCORED_GATES_FOR_TAKEAWAY || t.count * 2 < gates.length) continue;
    // most gates × biggest miss
    if (!best || t.count * (t.miss / t.count) > best.count * (best.miss / best.count)) best = t;
  }
  return best ? { zone: best.zone, dir: best.dir, gates: best.count, of: gates.length } : null;
}

export interface CoachWord {
  wordId: string;
  hanzi: string;
  pinyin: string;
}

export interface CoachToneLine {
  tone: Tone;
  /** Tone accuracy this run, 0..100, or null when not judged. */
  pct: number | null;
  gates: number;
  habit: Habit | null;
}

/** The coach's read of one run. Stored locally for the free Coach tab. */
export interface CoachResult {
  atMs: number;
  /** The fix-first tone (the run's weakest), or null when no tone was judged. */
  tone: Tone | null;
  pct: number | null;
  habit: Habit | null;
  /** Up to 5 words of that tone from this run, worst first. */
  words: CoachWord[];
  perTone: CoachToneLine[];
  /** Set by the practise flow: the tone's % before the fix, shown on the next game over. */
  before?: { tone: Tone; pct: number } | null;
  /** Brief 60, Pro: a habit this run just fixed (gone 3 runs), for one line on the game over card. */
  fixed?: { tone: Tone; habit: Habit } | null;
  /** Brief 60, Pro "fix next": the practise panel's "why" line (the habit comes from many runs, not the last). */
  why?: string | null;
}

const MAX_WORDS = 5;

/**
 * The coach's read of a run. `weak` is the run's weakest tone
 * (`weakestTone`), so the card and the tone tiles never disagree.
 */
export function coachRun(
  gates: CoachGate[],
  weak: { tone: Tone; pct: number } | null,
  pctByTone: Partial<Record<Tone, number | null>> = {},
  atMs = Date.now(),
): CoachResult {
  const byTone = (t: Tone) => gates.filter((g) => g.tone === t);
  const perTone: CoachToneLine[] = ([1, 2, 3, 4] as Tone[]).map((tone) => ({
    tone,
    pct: pctByTone[tone] ?? null,
    gates: byTone(tone).length,
    habit: toneHabit(byTone(tone)),
  }));
  if (!weak) return { atMs, tone: null, pct: null, habit: null, words: [], perTone };
  const habit = perTone[weak.tone - 1].habit;
  const seen = new Set<string>();
  const words: CoachWord[] = [];
  const ranked = [...byTone(weak.tone)].sort((a, b) => missOn(b, habit) - missOn(a, habit));
  for (const g of ranked) {
    if (!g.wordId || seen.has(g.wordId)) continue;
    seen.add(g.wordId);
    words.push({ wordId: g.wordId, hanzi: g.hanzi ?? "", pinyin: g.pinyin ?? "" });
    if (words.length >= MAX_WORDS) break;
  }
  return { atMs, tone: weak.tone, pct: weak.pct, habit, words, perTone };
}

/** How badly a gate shows the habit (or, without one, how low it scored). */
function missOn(g: CoachGate, habit: Habit | null): number {
  if (!habit) return 1 - (g.toneAccuracy ?? 1);
  const v = judgeAttempt(g.deltas, g.tone, g.style).find((x) => x.zone === habit.zone && x.dir === habit.dir);
  return v ? 10 + v.miss : 1 - (g.toneAccuracy ?? 1);
}

/**
 * A try's movement, the thing that makes it THIS tone, in chao:
 * T1 how much it wobbles once settled (should be small); T2 how far it climbs
 * from its low point to its end; T3 how deep it dips below its start; T4 how
 * far it falls from its peak to its end. Null when too short.
 */
export function toneMovement(points: number[], tone: Tone): number {
  switch (tone) {
    case 1:
      return quantile(points, 0.25, 1, 0.9) - quantile(points, 0.25, 1, 0.1);
    case 2:
      return median(points, 0.8, 1) - quantile(points, 0, 0.7, 0.1);
    case 3:
      return median(points, 0, 0.2) - quantile(points, 0, 1, 0.08);
    case 4:
      return quantile(points, 0, 0.5, 0.9) - median(points, 0.8, 1);
  }
}

/** Why a try is not this tone at all. */
export type ShapeMiss = "wobbly" | "flat" | "wrongWay" | "notLow";

/**
 * Is the try this tone's shape at all? A T2 has to climb, a T4 to fall, a T3
 * to dip, a T1 to stay level. Checked before any landmark: a level first tone
 * said for a second tone can sit near the T2's top and still be wrong.
 */
export function shapeMiss(utterance: ContourPoint[], reference: number[] | null, tone: Tone): ShapeMiss | null {
  if (!reference || reference.length < 2 || utterance.length < 2) return null;
  const trimmed = trimOnset(utterance, tuning().toneClassifierOnsetTrimFraction);
  if (trimmed.length < 2) return null;
  const s = resample(trimmed, POINTS);
  const g = resampleFixed(reference, POINTS);
  const move = toneMovement(s, tone);
  const t = tuning();
  if (tone === 1) return move > t.coachT1WobbleChao ? "wobbly" : null;
  // A third tone is low more than it is a dip (our speaker often starts it
  // low already), so no movement rule. What tells it from a second tone: a
  // T2 said for it has its dip AND its rise both a bit high, each within its
  // own tolerance. Their sum past `coachT3HighSumChao` is "not low": 77% of
  // our speaker's T2s, 7% of her T3s (probe of 10 Dec 2026).
  if (tone === 3) {
    const dip = quantile(s, 0, 1, 0.08) - quantile(g, 0, 1, 0.08);
    const rise = quantile(s, 0.7, 1, 0.9) - quantile(g, 0.7, 1, 0.9);
    return Math.max(0, dip) + Math.max(0, rise) > t.coachT3HighSumChao ? "notLow" : null;
  }
  if (move < 0) return "wrongWay";
  const need = Math.max(t.coachMinMoveChao, t.coachMinMoveFraction * toneMovement(g, tone));
  return move < need ? "flat" : null;
}

/** One practise try, read in full. */
export interface TryRead {
  /** Right tone, and every judged landmark within tolerance. */
  good: boolean;
  shape: ShapeMiss | null;
  verdicts: ZoneVerdict[];
  /** The one thing to say: the habit's miss first, else the biggest. Null when good or when the shape is the problem. */
  main: ZoneVerdict | null;
  /** `main` is only just past its tolerance. */
  close: boolean;
}

/** A miss this close past the tolerance (chao) is "so close", not "not yet". */
export const CLOSE_CHAO = 0.3;

/**
 * Practise: a try is good only when it is this tone's shape AND no judged
 * landmark is off. Never "good" with a red chip showing.
 */
export function readTry(
  utterance: ContourPoint[],
  reference: number[] | null,
  tone: Tone,
  style: SpeechStyle,
  habit: Habit | null,
): TryRead | null {
  const deltas = zoneDeltas(utterance, reference, tone);
  if (!deltas) return null;
  const shape = shapeMiss(utterance, reference, tone);
  const verdicts = judgeAttempt(deltas, tone, style);
  const past = (v: ZoneVerdict) => v.miss - zoneTol(tone, v.zone, v.dir);
  const byMiss = [...verdicts].sort((a, b) => past(b) - past(a));
  const main = shape ? null : (verdicts.find((v) => v.zone === habit?.zone && v.dir === habit?.dir) ?? byMiss[0] ?? null);
  return {
    good: !shape && verdicts.length === 0,
    shape,
    verdicts,
    main,
    close: !!main && verdicts.length === 1 && past(main) < CLOSE_CHAO,
  };
}
