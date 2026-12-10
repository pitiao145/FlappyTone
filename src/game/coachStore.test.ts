import { describe, expect, it } from "vitest";
import type { CoachToneLine, Habit } from "./coach.ts";
import type { Tone } from "./gates.ts";
import { toneTrends, type CoachHistoryEntry } from "./coachStore.ts";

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
