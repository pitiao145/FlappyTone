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

/** Points the line is compared at: 3 zones × 16. */
const POINTS = 48;

/**
 * Per-zone mean difference (player − reference), or null when the utterance
 * is too short to say anything.
 */
export function zoneDeltas(utterance: ContourPoint[], reference: number[] | null): ZoneDeltas | null {
  if (!reference || reference.length < 2 || utterance.length < 2) return null;
  const trimmed = trimOnset(utterance, tuning().toneClassifierOnsetTrimFraction);
  if (trimmed.length < 2) return null;
  const sample = resample(trimmed, POINTS);
  const target = resampleFixed(reference, POINTS);
  const third = POINTS / 3;
  const out = [0, 0, 0] as ZoneDeltas;
  for (let z = 0; z < 3; z++) {
    let s = 0;
    for (let i = z * third; i < (z + 1) * third; i++) s += sample[i] - target[i];
    out[z] = s / third;
  }
  return out;
}

/**
 * The zones each moving tone is judged on. The middle of a rise or a fall is
 * where the line moves fastest, so a small timing difference reads as a big
 * height miss there: Jane's own T4 takes are "middle too high" half the time
 * (fixture probe, 3 Dec 2026). T3's middle is its dip, so it is judged.
 */
const JUDGED: Record<Tone, Zone[]> = {
  1: ["beginning", "middle", "end"],
  2: ["beginning", "end"],
  3: ["beginning", "middle", "end"],
  4: ["beginning", "end"],
};

/** The zones a tone is judged on (T1: its level, as one). For the per-try chips. */
export function judgedZones(tone: Tone, style: SpeechStyle = "textbook"): ZoneKey[] {
  if (tone === 1) return ["whole", "end"];
  return JUDGED[tone].filter((z) => !(tone === 3 && style === "natural" && z === "end"));
}

const dirOf = (d: number, tol: number): Direction | null => (d > tol ? "high" : d < -tol ? "low" : null);

/**
 * Which zones of ONE attempt missed. Empty = all OK. Also used live by the
 * practise screen for each try.
 */
export function judgeAttempt(deltas: ZoneDeltas, tone: Tone, style: SpeechStyle = "textbook"): ZoneVerdict[] {
  const tol = tuning().coachZoneTolChao;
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
    const dir = dirOf(deltas[i], tol);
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

/** Practise: a try is "in the zone" when the habit zone is OK on it. */
export function tryLandsHabit(deltas: ZoneDeltas, tone: Tone, style: SpeechStyle, habit: Habit | null): boolean {
  const verdicts = judgeAttempt(deltas, tone, style);
  if (!habit) return verdicts.length === 0;
  return !verdicts.some((v) => v.zone === habit.zone);
}
