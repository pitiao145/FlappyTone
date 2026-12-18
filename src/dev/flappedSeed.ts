/**
 * Dev only (hard rule 7): seeded Flapped players for previews and
 * screenshots, `/app?flapped=pro|free|mini`. Imported behind
 * `import.meta.env.DEV` at the usage site, so it never reaches `dist/`.
 */
import type { Tone } from "../game/gates.ts";
import type { ShapeRow } from "../game/playerShape.ts";
import { averagedShapes } from "../game/toneAccuracy.ts";
import type { FlappedInput } from "../flapped/stats.ts";

function days(from: string, n: number, perDay: (i: number) => number): { day: string; count: number }[] {
  const start = Date.parse(`${from}T12:00:00Z`);
  return Array.from({ length: n }, (_, i) => ({
    day: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
    count: perDay(i),
  })).filter((d) => d.count > 0);
}

export function flappedSeed(kind: string): FlappedInput {
  const jane = averagedShapes().tone.textbook;
  const janeLines = { 1: jane[1], 2: jane[2], 3: jane[3], 4: jane[4] };
  const base: FlappedInput = {
    totalRuns: 2,
    totalGates: 14,
    wordCount: 9,
    streakBest: 1,
    displayName: "Wobbly Heron",
    isPro: false,
    perTone: [],
    days: [],
    weeks: [],
    runs: [],
    shapes: [],
    janeLines,
  };
  if (kind === "mini") return base;

  const free: FlappedInput = {
    ...base,
    totalRuns: 64,
    totalGates: 912,
    wordCount: 87,
    streakBest: 6,
    perTone: [
      { tone: 1, attempts: 240, accSum: 199 },
      { tone: 2, attempts: 210, accSum: 160 },
      { tone: 3, attempts: 190, accSum: 112 },
      { tone: 4, attempts: 230, accSum: 175 },
    ],
    days: days("2026-10-16", 60, (i) => [1, 0, 2, 0, 1, 3, 4][i % 7]),
    weeks: (["2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"] as const).flatMap((week, i) =>
      ([1, 2, 3, 4] as Tone[]).map((tone) => ({ week, tone, attempts: 20, accSum: 20 * (0.5 + i * 0.05 + (tone === 3 ? i * 0.03 : 0)) })),
    ),
  };
  if (kind !== "pro") return free;

  const runs: FlappedInput["runs"] = Array.from({ length: 120 }, (_, i) => {
    const d = new Date(2026, 8, 29 + Math.floor(i / 1.5), i % 3 === 0 ? 8 : 22, 10);
    const p = i / 119;
    return {
      playedAt: d.toISOString(),
      perKey: {
        "1": { gates: 3, accSum: 3 * (0.7 + p * 0.12) },
        "2": { gates: 3, accSum: 3 * (0.6 + p * 0.14) },
        "3": { gates: 3, accSum: 3 * (0.38 + p * 0.27) },
        "4": { gates: 3, accSum: 3 * (0.66 + p * 0.1) },
      },
    };
  });
  const shapes: ShapeRow[] = [];
  for (let i = 0; i < 70; i += 2) {
    const day = new Date(Date.UTC(2026, 8, 29 + i)).toISOString().slice(0, 10);
    const off = 0.9 * (1 - i / 70);
    const line = jane[3].map((v, k) => v + off * Math.sin((k / 60) * Math.PI));
    shapes.push({ key: "3", day, sum: line.map((v) => v * 6), count: 6 });
  }
  return { ...free, isPro: true, totalRuns: 120, totalGates: 1680, wordCount: 141, streakBest: 12, runs, shapes };
}
