/**
 * The free coach's memory (brief 59): the last run's coach result, in this
 * browser only. No server. The Pro coach that remembers every run is brief 60.
 */

import type { Tone } from "./gates.ts";
import type { GateLogEntry } from "./run.ts";
import { coachRun, type CoachGate, type CoachResult } from "./coach.ts";
import type { ToneBreakdownEntry } from "./scoring.ts";
import type { SpeechStyle } from "./words.ts";

const KEY = "flappytone.coach.last";
/** The "before" the next game over compares against, set by "Start the fix". */
const FIX_KEY = "flappytone.coach.fix";

export function loadLastCoach(): CoachResult | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as CoachResult;
    if (!v || !Array.isArray(v.perTone)) return null;
    // Results saved before rounding existed: round them on load too.
    const r = (n: number | null | undefined) => (n == null ? null : Math.round(n));
    return {
      ...v,
      pct: r(v.pct),
      perTone: v.perTone.map((t) => ({ ...t, pct: r(t.pct) })),
      before: v.before ? { ...v.before, pct: Math.round(v.before.pct) } : v.before,
    };
  } catch {
    return null;
  }
}

export function saveLastCoach(r: CoachResult): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    /* storage full / private mode: the coach just forgets */
  }
}

export interface CoachFix {
  tone: Tone;
  pct: number;
}

export function loadFix(): CoachFix | null {
  try {
    const raw = localStorage.getItem(FIX_KEY);
    return raw ? (JSON.parse(raw) as CoachFix) : null;
  } catch {
    return null;
  }
}

export function saveFix(f: CoachFix | null): void {
  try {
    if (f) localStorage.setItem(FIX_KEY, JSON.stringify(f));
    else localStorage.removeItem(FIX_KEY);
  } catch {
    /* ignore */
  }
}

/** The coach's view of a run's gate log. */
export function coachGatesOf(log: GateLogEntry[], style: SpeechStyle): CoachGate[] {
  const out: CoachGate[] = [];
  for (const g of log) {
    if (!g.coach || g.tones.length !== 1) continue;
    out.push({
      tone: g.tone,
      style: g.speechStyle ?? style,
      deltas: g.coach.deltas,
      toneAccuracy: g.toneAccuracy,
      wordId: g.coach.wordId ?? undefined,
      hanzi: g.coach.hanzi,
      pinyin: g.coach.pinyin,
    });
  }
  return out;
}

/**
 * The coach result for a finished run. `weak` is `weakestTone(breakdown)`.
 * A pending fix ("Start the fix" on an earlier run) becomes `before` when this
 * run flew that tone, then is cleared.
 */
export function coachForRun(
  log: GateLogEntry[],
  breakdown: ToneBreakdownEntry[],
  weak: { tone: Tone; pct: number } | null,
): CoachResult {
  const pctByTone: Partial<Record<Tone, number | null>> = {};
  // Whole percents only: the coach is not that precise.
  for (const b of breakdown) pctByTone[b.tone] = b.pct === null ? null : Math.round(b.pct);
  const result = coachRun(
    coachGatesOf(log, "textbook"),
    weak ? { tone: weak.tone, pct: Math.round(weak.pct) } : null,
    pctByTone,
  );
  const fix = loadFix();
  if (fix && pctByTone[fix.tone] != null) {
    result.before = { tone: fix.tone, pct: Math.round(fix.pct) };
    saveFix(null);
  }
  return result;
}
