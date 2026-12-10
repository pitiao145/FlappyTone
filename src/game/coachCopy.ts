/**
 * Every line the coach says (brief 59), in one file so it can go to Jane for
 * review as is. DRAFT: Jane reviews it before release.
 *
 * Drafted from the research cue table ("FlappyTone coach card" research note,
 * 3 Dec 2026). Plain teacher words, one physical cue, never "match the line".
 */

import type { Tone } from "./gates.ts";
import { toneName } from "../site/toneNames.ts";
import type { Direction, Habit, ZoneKey, ShapeMiss } from "./coach.ts";

type CueKey = `${Tone}:${ZoneKey}:${Direction}`;

/** The habit, short, for the headline: "Fourth tone: it ends too high". */
export const HABIT_SHORT: Partial<Record<CueKey, string>> = {
  "1:whole:low": "it sits too low",
  "1:whole:high": "it sits too high",
  "1:end:low": "it sags at the end",
  "1:end:high": "it creeps up at the end",
  "2:beginning:high": "it starts too high",
  "2:beginning:low": "it starts too low",
  "2:end:low": "it doesn't rise high enough",
  "2:end:high": "it overshoots at the end",
  "3:beginning:high": "it starts too high",
  "3:beginning:low": "it starts too low",
  "3:middle:high": "it doesn't go low enough",
  "3:middle:low": "it dips too far",
  "3:end:high": "the rise is too big",
  "3:end:low": "it doesn't come back up",
  "4:beginning:low": "it starts too low",
  "4:beginning:high": "it starts too high",
  "4:end:high": "it ends too high",
  "4:end:low": "it drops too far",
};

/** The fix, one teacher cue per tone × zone × direction. */
export const CUE: Partial<Record<CueKey, string>> = {
  "1:whole:low": "First tone is high: start and stay near the top of your voice.",
  "1:whole:high": "A little lower: high, but comfortable, like singing one easy note.",
  "1:end:low": "Hold it flat to the end, like singing one note.",
  "1:end:high": "Hold it flat to the end, like singing one note.",
  "2:beginning:high": "Start in the middle, then rise, like a surprised 'What?'",
  "2:beginning:low": "Start from the middle of your voice, not the bottom.",
  "2:end:low": "Keep going up to the top, like a surprised 'What?'",
  "2:end:high": "Rise, but stop at the top of your normal voice.",
  "3:beginning:high": "Start lower: third tone lives at the bottom of your voice.",
  "3:beginning:low": "Start a little higher, then sink.",
  "3:middle:high": "Third tone is low: drop to the bottom of your voice.",
  "3:middle:low": "Not quite so deep: low and relaxed is enough.",
  "3:end:high": "Think low, not up. The rise is optional.",
  "3:end:low": "Let it lift a little at the end (textbook style).",
  "4:beginning:low": "Start at the top, like an angry 'No!'",
  "4:beginning:high": "Start high, but at your normal top, no squeaking.",
  "4:end:high": "Let it drop all the way down, like a firm 'No!'",
  "4:end:low": "Drop, but stop at the bottom of your normal voice.",
};

/** After one practise try: the habit zone landed. */
export const TRY_GOOD = ["Yes, that's it!", "Good, again like that.", "Nice, that one landed."];

/** After one practise try: the habit zone still missed, by direction. */
export const TRY_AGAIN: Record<Direction, string> = {
  high: "Not yet: a bit lower there.",
  low: "Not yet: a bit higher there.",
};

const ZONE_WORD: Record<ZoneKey, string> = {
  beginning: "at the start",
  middle: "in the middle",
  end: "at the end",
  whole: "",
};

/** "Better, a bit lower at the end". */
export function tryLine(missed: { zone: ZoneKey; dir: Direction } | null, n: number, close = false): string {
  if (!missed) return TRY_GOOD[n % TRY_GOOD.length];
  if (close) return `So close: a touch ${missed.dir === "high" ? "lower" : "higher"} ${ZONE_WORD[missed.zone]}`.trim() + ".";
  return `${TRY_AGAIN[missed.dir].replace(" there.", "")} ${ZONE_WORD[missed.zone]}`.trim() + ".";
}

/**
 * Headline: "Fourth tone: it ends too high". Shorter than the brief's "Tone 4 is
 * holding you back: …" so it fits one line at 390px and the card stays no
 * taller than the old one (measured 10 Dec 2026).
 */
export function coachHeadline(tone: Tone, habit: Habit | null): string {
  const short = habit ? HABIT_SHORT[`${tone}:${habit.zone}:${habit.dir}`] : null;
  return short ? `${toneName(tone, true)}: ${short}` : `${toneName(tone, true)} is holding you back`;
}

/** The cue for a habit, or null (the card then falls back to `takeaway()`). */
export function coachCue(tone: Tone, habit: Habit | null): string | null {
  return habit ? (CUE[`${tone}:${habit.zone}:${habit.dir}`] ?? null) : null;
}

/** The pill drawn on the target line, over the zone to fix. Short: it sits on the canvas. */
export function zoneLabel(tone: Tone, habit: Habit): string {
  if (habit.zone === "whole") return habit.dir === "low" ? "↑ higher, and flat" : "↓ a bit lower";
  if (tone === 1) return habit.dir === "low" ? "↑ don't let it sag" : "↓ don't let it climb";
  const special: Partial<Record<CueKey, string>> = {
    "2:end:high": "↓ stop at the top",
    "2:end:low": "↑ rise all the way",
    "3:middle:high": "↓ go down here",
    "4:end:high": "↓ drop all the way",
    "4:beginning:low": "↑ start up here",
  };
  return special[`${tone}:${habit.zone}:${habit.dir}`] ?? (habit.dir === "high" ? "↓ lower here" : "↑ higher here");
}

/** "at the end", "in the middle"…, for sentences. */
export function zonePhrase(zone: ZoneKey): string {
  return zone === "whole" ? "the whole way" : ZONE_WORD[zone];
}

/** Chip names for the per-try read: Start · Middle · End. */
export const ZONE_NAME: Record<ZoneKey, string> = {
  beginning: "Start",
  middle: "Middle",
  end: "End",
  whole: "Height",
};

/** A try that is not this tone at all: the chip, and the one line to say. */
export function shapeChip(shape: ShapeMiss): string {
  return { wobbly: "Not level", flat: "Too flat", wrongWay: "Wrong way", notLow: "Not low enough" }[shape];
}

export function shapeLine(tone: Tone, shape: ShapeMiss): string {
  if (tone === 1) return "Keep it flat: hold one high note, no slide.";
  if (tone === 3) return "That sounded like a second tone. Go lower first, and only come back up a little.";
  if (tone === 2) {
    return shape === "wrongWay"
      ? "That went down. The second tone goes up, like a surprised 'What?'"
      : "That stayed too flat. Start in the middle and climb all the way to the top.";
  }
  return shape === "wrongWay"
    ? "That went up. The fourth tone falls, like a firm 'No!'"
    : "That stayed too flat. Start at the top and drop fast to the bottom.";
}

/** The chip name for a tone's landmark: a T3's middle is its dip, a T2's end its top. */
export function zoneName(tone: Tone, zone: ZoneKey): string {
  if (tone === 2 && zone === "end") return "Top";
  if (tone === 3 && zone === "middle") return "Dip";
  if (tone === 3 && zone === "end") return "Rise";
  if (tone === 4 && zone === "end") return "Bottom";
  return ZONE_NAME[zone];
}

/**
 * Why this fix, from the run: "In your last run, 3 of 4 second tone words went too
 * high at the end." Null when no habit (the cue alone then).
 */
export function habitWhy(tone: Tone, habit: Habit | null): string | null {
  if (!habit) return null;
  const how = habit.dir === "high" ? "too high" : "too low";
  return `In your last run, ${habit.gates} of ${habit.of} ${toneName(tone)} words went ${how} ${zonePhrase(habit.zone)}.`;
}

/** Where the "land here" marker goes, as a 0..1 span of the line. */
export function zoneSpan(zone: ZoneKey): [number, number] {
  return zone === "beginning" ? [0, 1 / 3] : zone === "middle" ? [1 / 3, 2 / 3] : zone === "end" ? [2 / 3, 1] : [0, 1];
}

/** Brief 60, Pro: the habit as a short label, "" when there is no line for it. */
export function habitShort(tone: Tone, habit: { zone: ZoneKey; dir: Direction }): string {
  return HABIT_SHORT[`${tone}:${habit.zone}:${habit.dir}`] ?? "";
}

/** Brief 60, Pro game over: one short line when this run fixed a habit. */
export function fixedLine(tone: Tone, habit: { zone: ZoneKey; dir: Direction }): string {
  const h = habitShort(tone, habit);
  return h ? `Fixed ✓ ${toneName(tone, true)}: "${h}" is gone` : `Fixed ✓ ${toneName(tone, true)}`;
}
