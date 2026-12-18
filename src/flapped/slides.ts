/**
 * Which slides a player's Flapped story has, in which theme, and when the
 * story is open (brief 64). Pure.
 */
import type { ThemeId } from "../game/themes.ts";
import type { FlappedStats } from "./stats.ts";

export type SlideId =
  | "intro"
  | "runs"
  | "gates"
  | "words"
  | "weekday"
  | "streak"
  | "guess"
  | "boss"
  | "improved"
  | "time"
  | "shape"
  | "earlybird"
  | "note"
  | "trash"
  | "lantern"
  | "miniEnd"
  | "exampleEnd"
  | "share";

export interface Slide {
  id: SlideId;
  theme: ThemeId;
  /**
   * Auto-advance after this long; null = waits for a tap (the intro, the end).
   * On an interactive slide the bar starts only once the player has done the thing.
   */
  ms: number | null;
  /** The player does something here (answer, tap, open, release) before it moves on. */
  interactive: boolean;
}

/** Slides that wait for the player to play. */
const INTERACTIVE: ReadonlySet<SlideId> = new Set(["words", "guess", "boss", "improved", "trash", "lantern"]);

/** Slide backdrops cycle through every theme, locked ones too (Pierre, 18 Dec). */
export const THEME_CYCLE: readonly ThemeId[] = ["pixel-flappy", "taroko", "alishan", "tea-terraces", "classic"];

/** Long enough to read and to watch the scene play out (Pierre, 18 Dec: "a bit longer"). */
const MS: Partial<Record<SlideId, number>> = {
  runs: 7500,
  gates: 7500,
  words: 7000,
  weekday: 8500,
  streak: 8000,
  boss: 6500,
  improved: 7000,
  time: 8500,
  shape: 10000,
  earlybird: 9500,
  note: 16000,
  // Interactive: how long after the player has played.
  guess: 8000,
  trash: 6000,
  lantern: 7000,
};

export function buildSlides(s: FlappedStats, opts: { example?: boolean } = {}): Slide[] {
  const ids: SlideId[] = ["intro", "runs"];
  if (s.variant === "mini") {
    // Few runs, few numbers: still the fun bits that need no stats (Pierre, 18 Dec).
    if (!opts.example) ids.push("note");
    ids.push("trash", "lantern", opts.example ? "exampleEnd" : "miniEnd");
  } else {
    if (s.gates > 0) ids.push("gates");
    if (s.words > 0) ids.push("words");
    if (s.weekday) ids.push("weekday");
    if (s.streakBest > 0) ids.push("streak");
    if (s.best && s.tones.length >= 2) ids.push("guess");
    if (s.weakest) ids.push("boss");
    if (s.improved) ids.push("improved");
    if (s.isPro && s.timeOfDay) ids.push("time");
    if (s.isPro && s.shape) ids.push("shape");
    if (s.isPro && !opts.example) ids.push("earlybird");
    if (!opts.example) ids.push("note");
    ids.push("trash", "lantern");
    ids.push(opts.example ? "exampleEnd" : "share");
  }
  return ids.map((id, i) => ({
    id,
    theme: id === "intro" ? "pixel-flappy" : THEME_CYCLE[(i - 1) % THEME_CYCLE.length],
    ms: MS[id] ?? null,
    interactive: INTERACTIVE.has(id),
  }));
}

/**
 * Which recap year is open on `now`, or null: Dec 18 of year Y to Jan 15 of
 * Y+1, local time. Pierre opened 2026's on its launch day, 18 Dec.
 */
/** The December day the recap opens. */
export const FLAPPED_OPENS_DEC = 18;

export function flappedYear(now: Date = new Date()): number | null {
  const m = now.getMonth();
  const d = now.getDate();
  if (m === 11 && d >= FLAPPED_OPENS_DEC) return now.getFullYear();
  if (m === 0 && d <= 15) return now.getFullYear() - 1;
  return null;
}

/**
 * The year to show, for this page: the real window, or (to test with a real
 * account before it opens) any day on the dev server and on Vercel preview
 * deploys (`*.vercel.app`). Production on flappytone.com keeps the window.
 */
export function flappedOpenYear(now: Date = new Date(), host = "", dev = false): number | null {
  const real = flappedYear(now);
  if (real !== null) return real;
  if (!dev && !host.endsWith(".vercel.app")) return null;
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

/** The arrival params that open the story: `?flapped`, and `?wrapped` for links already out. */
export function hasFlappedParam(search: string): boolean {
  const q = new URLSearchParams(search);
  return q.has("flapped") || q.has("wrapped");
}

/** The example story for a signed-out visitor: labelled "Example" on every slide. */
export const EXAMPLE_STATS: FlappedStats = {
  variant: "full",
  isPro: false,
  name: null,
  runs: 86,
  gates: 1240,
  words: 112,
  streakBest: 9,
  weekday: { index: 6, counts: [9, 11, 8, 12, 10, 14, 22] },
  tones: [
    { tone: 1, pct: 81 },
    { tone: 2, pct: 74 },
    { tone: 3, pct: 58 },
    { tone: 4, pct: 77 },
  ],
  best: { tone: 1, pct: 81 },
  weakest: { tone: 3, pct: 58 },
  improved: { tone: 3, from: 44, to: 58, delta: 14, sinceDay: "2026-10-01" },
  timeOfDay: null,
  shape: null,
};
