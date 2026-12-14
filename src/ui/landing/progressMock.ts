/**
 * Example data for the landing page's Progress demos (`ProgressDemos.tsx`):
 * one made-up Pro player, about 8 weeks in, third tone weakest, everything
 * climbing. Deterministic (no Math.random), so every visitor sees the same
 * page. Same shape as the `npm run lp-media` seed (src/dev/lp-media.ts).
 */
import type { Tone } from "../../game/gates.ts";
import type { ShapeRow } from "../../game/playerShape.ts";
import { averagedShapes } from "../../game/toneAccuracy.ts";
import type { SpeechStyle } from "../../game/words.ts";

export const DEMO_TONES: Tone[] = [1, 2, 3, 4];
export const DEMO_PAIRS = ["3-2", "2-4", "1-4"];

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function daysFromToday(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
}
/** The Monday `weeks` weeks from this one (negative = earlier). */
function monday(weeks: number): string {
  const d = new Date();
  return isoDay(daysFromToday(-((d.getDay() + 6) % 7) + 7 * weeks));
}

/**
 * Weekly tone-shape rows: Jane's average plus a habit (too flat, a little off
 * at the end) that shrinks week by week, so every "compare with" reads as
 * progress.
 */
export function demoShapeRows(style: SpeechStyle): ShapeRow[] {
  const avg = averagedShapes();
  const jane = (key: string): number[] | undefined =>
    key.includes("-") ? avg.pair[style][key] : avg.tone[style][Number(key) as Tone];
  const habit: [number, number][] = [[-8, 1], [-4, 0.75], [-2, 0.55], [-1, 0.4], [0, 0.15]];
  const rows: ShapeRow[] = [];
  for (const key of [...DEMO_TONES.map(String), ...DEMO_PAIRS]) {
    const line = jane(key);
    if (!line) continue;
    for (const [w, k] of habit) {
      const shape = line.map((v, i) => v + k * (0.35 * (3 - v) + 0.25 * Math.sin((i / (line.length - 1)) * Math.PI * 1.5)));
      rows.push({ key, day: monday(w), sum: shape.map((v) => v * 8), count: 8 });
    }
  }
  return rows;
}

export type DemoPeriod = "last5" | "last50" | "all";
export const DEMO_PERIOD_LABEL: Record<DemoPeriod, string> = { last5: "Last 5 runs", last50: "Last 50 runs", all: "All time" };
export const DEMO_PERIOD_NOTE: Record<DemoPeriod, string> = {
  last5: "Tone accuracy over your last 5 runs.",
  last50: "Tone accuracy over your last 50 runs.",
  all: "Tone accuracy over every run you've played.",
};

/** Accuracy % per tone and pair, per period: recent runs are the best, all time the lowest. */
export const DEMO_ACCURACY: Record<DemoPeriod, { tones: Record<Tone, number>; pairs: Record<string, number> }> = {
  last5: { tones: { 1: 93, 2: 84, 3: 71, 4: 90 }, pairs: { "3-2": 66, "2-4": 79, "1-4": 85 } },
  last50: { tones: { 1: 89, 2: 79, 3: 66, 4: 85 }, pairs: { "3-2": 61, "2-4": 74, "1-4": 81 } },
  all: { tones: { 1: 86, 2: 74, 3: 62, 4: 81 }, pairs: { "3-2": 58, "2-4": 70, "1-4": 77 } },
};

/** 26 days of daily accuracy per tone or pair, climbing with a little day-to-day noise. */
export function demoTrend(): { labels: string[]; series: Record<string, number[]> } {
  const n = 26;
  const labels = Array.from({ length: n }, (_, i) =>
    daysFromToday(i - n + 1).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
  );
  const range: Record<string, [number, number]> = {
    1: [66, 93], 2: [55, 84], 3: [41, 72], 4: [60, 90], "3-2": [35, 66], "2-4": [48, 79], "1-4": [55, 85],
  };
  const series: Record<string, number[]> = {};
  for (const [k, [a, b]] of Object.entries(range)) {
    series[k] = Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      return Math.round(Math.min(98, a + (b - a) * t + 4 * Math.sin(i * 1.7 + k.length * 2 + Number(k[0]))));
    });
  }
  return { labels, series };
}
