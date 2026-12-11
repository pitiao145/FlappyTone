import { describe, expect, it } from "vitest";
import type { CoachToneLine, Habit } from "./coach.ts";
import type { Tone } from "./gates.ts";
import { fixNext, habitJustFixed, isPractised, toneTrends, type CoachHistoryEntry } from "./coachStore.ts";

describe("isPractised (fix fully practised since the last run)", () => {
  const habit = { zone: "end" as const, dir: "high" as const };
  const p = { tone: 4 as Tone, zone: "end" as const, dir: "high" as const, atMs: 200 };
  it("hides the same fix until the next run", () => {
    expect(isPractised(p, 4, habit, 100)).toBe(true);
  });
  it("a newer run brings the fix back", () => {
    expect(isPractised(p, 4, habit, 300)).toBe(false);
  });
  it("a different tone or habit is not practised", () => {
    expect(isPractised(p, 2, habit, 100)).toBe(false);
    expect(isPractised(p, 4, { zone: "beginning", dir: "high" }, 100)).toBe(false);
    expect(isPractised(null, 4, habit, 100)).toBe(false);
  });
});

const end: Habit = { zone: "end", dir: "high", gates: 3, of: 4 };
/** One run: tone 4 at `pct` with or without the habit; other tones unjudged. */
const run = (pct: number, habit: Habit | null): CoachHistoryEntry => ({
  atMs: 0,
  perTone: ([1, 2, 3, 4] as Tone[]).map(
    (tone): CoachToneLine => (tone === 4 ? { tone, pct, gates: 4, habit } : { tone, pct: null, gates: 0, habit: null }),
  ),
});

describe("toneTrends (Pro coach memory)", () => {
  it("a habit in the last run is 'still', counted over the last runs", () => {
    const [t] = toneTrends([run(50, end), run(55, null), run(58.4, end)]);
    expect(t.tone).toBe(4);
    expect(t.pcts).toEqual([50, 55, 58]);
    expect(t.status).toEqual({ kind: "still", habit: end, runs: 2, of: 3 });
  });

  it("gone for 3 runs → fixed", () => {
    const [t] = toneTrends([run(50, end), run(60, null), run(65, null), run(71, null)]);
    expect(t.status).toEqual({ kind: "fixed", habit: end });
  });

  it("gone for only 2 runs → not fixed yet, and unjudged tones are left out", () => {
    const trends = toneTrends([run(50, end), run(60, null), run(65, null)]);
    expect(trends).toHaveLength(1);
    expect(trends[0].status).toEqual({ kind: "none" });
  });
});

describe("fixNext (Pro: from the whole history)", () => {
  const start: Habit = { zone: "beginning", dir: "low", gates: 2, of: 2 };
  /** One run: tone 2 and tone 4 lines. */
  const run2 = (t2: [number, Habit | null], t4: [number, Habit | null]): CoachHistoryEntry => ({
    atMs: 0,
    perTone: [
      { tone: 1, pct: null, gates: 0, habit: null },
      { tone: 2, pct: t2[0], gates: 3, habit: t2[1] },
      { tone: 3, pct: null, gates: 0, habit: null },
      { tone: 4, pct: t4[0], gates: 3, habit: t4[1] },
    ],
  });

  it("a persistent habit beats a worse one-off in the last run", () => {
    const h = [
      run2([60, start], [90, null]),
      run2([62, start], [88, null]),
      run2([65, start], [92, null]),
      run2([80, null], [30, end]), // the last run's weakest is tone 4, once
    ];
    expect(fixNext(h)).toEqual({ tone: 2, habit: start, runs: 3, of: 4 });
  });

  it("works with 1 run", () => {
    expect(fixNext([run(55, end)])).toEqual({ tone: 4, habit: end, runs: 1, of: 1 });
    expect(fixNext([run(90, null)])).toBeNull();
  });

  it("skips a habit already fixed (gone 3 runs)", () => {
    expect(fixNext([run(50, end), run(70, null), run(75, null), run(80, null)])).toBeNull();
  });
});

describe("habitJustFixed (Pro game over)", () => {
  it("fires on the 3rd clean run, not before and not after", () => {
    const h = [run(50, end), run(60, null), run(65, null)];
    expect(habitJustFixed(h.slice(0, 2), h[2])).toBeNull();
    expect(habitJustFixed(h, run(70, null))).toEqual({ tone: 4, habit: end });
    expect(habitJustFixed([...h, run(70, null)], run(72, null))).toBeNull();
  });
});
