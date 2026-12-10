/**
 * The free coach's memory (brief 59): the last run's coach result, in this
 * browser only. No server. The Pro coach that remembers every run is brief 60.
 */

import type { Tone } from "./gates.ts";
import type { GateLogEntry } from "./run.ts";
import { coachRun, type CoachGate, type CoachResult, type CoachToneLine, type Habit } from "./coach.ts";
import type { ToneBreakdownEntry } from "./scoring.ts";
import type { SpeechStyle } from "./words.ts";

const KEY = "flappytone.coach.last";
/** The "before" the next game over compares against, set by "Start the fix". */
const FIX_KEY = "flappytone.coach.fix";
/** Pro preview (brief 59 → 60): every run's per-tone read, newest last, this browser only. */
const HISTORY_KEY = "flappytone.coach.history";
const HISTORY_MAX = 30;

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

/** One run in the Pro coach's memory. */
export interface CoachHistoryEntry {
  atMs: number;
  perTone: CoachToneLine[];
}

export function loadCoachHistory(): CoachHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const v = raw ? (JSON.parse(raw) as CoachHistoryEntry[]) : [];
    return Array.isArray(v) ? v.filter((e) => e && Array.isArray(e.perTone)) : [];
  } catch {
    return [];
  }
}

/** Adds a run to the memory (all tiers keep it, so a new Pro sees their past). */
export function appendCoachHistory(r: CoachResult): void {
  if (!r.perTone.some((t) => t.pct !== null)) return;
  try {
    const next = [...loadCoachHistory(), { atMs: r.atMs, perTone: r.perTone }].slice(-HISTORY_MAX);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

export type HabitStatus =
  /** The last run still shows it. */
  | { kind: "still"; habit: Habit; runs: number; of: number }
  /** Seen before, gone for the last `FIXED_AFTER` runs of this tone. */
  | { kind: "fixed"; habit: Habit }
  | { kind: "none" };

export interface ToneTrend {
  tone: Tone;
  /** This tone's % per run it was judged in, oldest first (last 6). */
  pcts: number[];
  status: HabitStatus;
}

/** Runs without the habit before it counts as fixed. */
const FIXED_AFTER = 3;
const sameHabit = (a: Habit | null, b: Habit | null) => !!a && !!b && a.zone === b.zone && a.dir === b.dir;

/**
 * Pro: each tone over the remembered runs — its % trend and whether its
 * habit is still there or fixed. Pure, for tests.
 */
export function toneTrends(history: CoachHistoryEntry[]): ToneTrend[] {
  return ([1, 2, 3, 4] as Tone[]).flatMap((tone) => {
    const lines = history.map((h) => h.perTone[tone - 1]).filter((l): l is CoachToneLine => !!l && l.pct !== null);
    if (lines.length === 0) return [];
    const pcts = lines.slice(-6).map((l) => Math.round(l.pct ?? 0));
    const last = lines[lines.length - 1];
    let status: HabitStatus = { kind: "none" };
    if (last.habit) {
      const recent = lines.slice(-5);
      status = { kind: "still", habit: last.habit, runs: recent.filter((l) => sameHabit(l.habit, last.habit)).length, of: recent.length };
    } else {
      const lastSeen = [...lines].reverse().findIndex((l) => l.habit);
      if (lastSeen >= FIXED_AFTER) {
        status = { kind: "fixed", habit: lines[lines.length - 1 - lastSeen].habit! };
      }
    }
    return [{ tone, pcts, status }];
  });
}

/** "Fix next" (Pro): the habit most persistent over the last runs. */
export interface FixNext {
  tone: Tone;
  habit: Habit;
  /** Runs (of the last `of` that judged this tone) that showed it. */
  runs: number;
  of: number;
}

/** How many recent runs "fix next" weighs. */
const FIX_NEXT_RUNS = 10;

/**
 * Pro: the tone + habit to fix next, from the whole remembered history (last
 * 10 runs), not just the last run. Score = runs that showed it × the mean
 * miss on those runs (100 − that tone's %), so a habit seen 4 times beats a
 * one-off, even a bad one-off. A habit already fixed (gone 3 runs) is skipped.
 * Null when no habit was ever seen.
 */
export function fixNext(history: CoachHistoryEntry[]): FixNext | null {
  const recent = history.slice(-FIX_NEXT_RUNS);
  const fixed = new Set(
    toneTrends(recent)
      .filter((t) => t.status.kind === "fixed")
      .map((t) => t.tone),
  );
  let best: (FixNext & { score: number; lastIdx: number }) | null = null;
  for (const tone of [1, 2, 3, 4] as Tone[]) {
    if (fixed.has(tone)) continue;
    const lines = recent
      .map((h, i) => ({ l: h.perTone[tone - 1], i }))
      .filter((x): x is { l: CoachToneLine; i: number } => !!x.l && x.l.pct !== null);
    const tally = new Map<string, { habit: Habit; runs: number; miss: number; lastIdx: number }>();
    for (const { l, i } of lines) {
      if (!l.habit) continue;
      const key = `${l.habit.zone}:${l.habit.dir}`;
      const t = tally.get(key) ?? { habit: l.habit, runs: 0, miss: 0, lastIdx: -1 };
      t.runs += 1;
      t.miss += 100 - (l.pct ?? 0);
      t.lastIdx = i;
      t.habit = l.habit;
      tally.set(key, t);
    }
    for (const t of tally.values()) {
      const score = t.runs * (t.miss / t.runs);
      if (!best || score > best.score || (score === best.score && t.lastIdx > best.lastIdx)) {
        best = { tone, habit: t.habit, runs: t.runs, of: lines.length, score, lastIdx: t.lastIdx };
      }
    }
  }
  return best ? { tone: best.tone, habit: best.habit, runs: best.runs, of: best.of } : null;
}

/**
 * Pro game over: the habit this run just fixed (it is "fixed" now and was not
 * before this run), or null. `before` is the history without this run.
 */
export function habitJustFixed(before: CoachHistoryEntry[], run: CoachHistoryEntry): { tone: Tone; habit: Habit } | null {
  const was = new Map(toneTrends(before).map((t) => [t.tone, t.status.kind]));
  for (const t of toneTrends([...before, run])) {
    if (t.status.kind === "fixed" && was.get(t.tone) !== "fixed" && run.perTone[t.tone - 1]?.pct != null) {
      return { tone: t.tone, habit: t.status.habit };
    }
  }
  return null;
}

/** One `coach_runs` row as the client reads it. */
export interface CoachRunRow {
  run_at: string;
  tone: number;
  pct: number;
  gates: number;
  habit_zone: string | null;
  habit_dir: string | null;
  habit_gates: number | null;
  habit_of: number | null;
}

/** Server rows (any order) → the history `toneTrends` reads, oldest first. */
export function rowsToHistory(rows: CoachRunRow[]): CoachHistoryEntry[] {
  const byRun = new Map<number, CoachHistoryEntry>();
  for (const r of rows) {
    const atMs = Date.parse(r.run_at);
    if (!Number.isFinite(atMs) || r.tone < 1 || r.tone > 4) continue;
    const tone = r.tone as Tone;
    const entry =
      byRun.get(atMs) ??
      ({
        atMs,
        perTone: ([1, 2, 3, 4] as Tone[]).map((t): CoachToneLine => ({ tone: t, pct: null, gates: 0, habit: null })),
      } satisfies CoachHistoryEntry);
    entry.perTone[tone - 1] = {
      tone,
      pct: r.pct,
      gates: r.gates,
      habit:
        r.habit_zone && r.habit_dir
          ? { zone: r.habit_zone as Habit["zone"], dir: r.habit_dir as Habit["dir"], gates: r.habit_gates ?? 0, of: r.habit_of ?? 0 }
          : null,
    };
    byRun.set(atMs, entry);
  }
  return [...byRun.values()].sort((a, b) => a.atMs - b.atMs);
}

/** Every word of a fix practised: hides "Start the fix" until the next run. */
const PRACTISED_KEY = "flappytone.coach.practised";

export interface CoachPractised {
  tone: Tone;
  zone: Habit["zone"] | null;
  dir: Habit["dir"] | null;
  atMs: number;
}

export function savePractised(tone: Tone, habit: Habit | null, atMs = Date.now()): void {
  try {
    const p: CoachPractised = { tone, zone: habit?.zone ?? null, dir: habit?.dir ?? null, atMs };
    localStorage.setItem(PRACTISED_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export function loadPractised(): CoachPractised | null {
  try {
    const raw = localStorage.getItem(PRACTISED_KEY);
    return raw ? (JSON.parse(raw) as CoachPractised) : null;
  } catch {
    return null;
  }
}

/**
 * This fix (tone + habit) was fully practised after the last run: the card
 * says "fly a run to check it" instead of offering the same fix again. A new
 * run (newer than the mark) brings the fix back if the habit is still there.
 */
export function isPractised(
  p: CoachPractised | null,
  tone: Tone,
  habit: Pick<Habit, "zone" | "dir"> | null,
  lastRunAtMs: number,
): boolean {
  return (
    !!p &&
    p.tone === tone &&
    p.zone === (habit?.zone ?? null) &&
    p.dir === (habit?.dir ?? null) &&
    p.atMs > lastRunAtMs
  );
}
