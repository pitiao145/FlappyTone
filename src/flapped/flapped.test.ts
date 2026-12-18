import { describe, expect, it } from "vitest";
import type { ShapeRow } from "../game/playerShape.ts";
import { copy, hourLabel, monthName } from "./copy.ts";
import { buildSlides, EXAMPLE_STATS, flappedOpenYear, flappedYear, hasFlappedParam } from "./slides.ts";
import {
  earlyLate,
  favouriteWeekday,
  flappedStats,
  periodOf,
  shapeThenNow,
  timeOfDay,
  type FlappedInput,
} from "./stats.ts";

const empty: FlappedInput = {
  totalRuns: 0,
  totalGates: 0,
  wordCount: 0,
  streakBest: 0,
  displayName: null,
  isPro: false,
  perTone: [],
  days: [],
  weeks: [],
  runs: [],
  shapes: [],
  janeLines: {},
};

describe("flappedStats", () => {
  it("an empty account is a mini story with nothing invented", () => {
    const s = flappedStats(empty);
    expect(s.variant).toBe("mini");
    expect(s.best).toBeNull();
    expect(s.weakest).toBeNull();
    expect(s.improved).toBeNull();
    expect(s.weekday).toBeNull();
    expect(buildSlides(s).map((x) => x.id)).toEqual(["intro", "runs", "note", "trash", "lantern", "miniEnd"]);
  });

  it("a free account: best, weakest, improved from weekly rows; no Pro stats", () => {
    const s = flappedStats({
      ...empty,
      totalRuns: 40,
      totalGates: 300,
      wordCount: 50,
      streakBest: 4,
      perTone: [
        { tone: 1, attempts: 40, accSum: 32 },
        { tone: 2, attempts: 30, accSum: 21 },
        { tone: 3, attempts: 20, accSum: 10 },
        { tone: 4, attempts: 3, accSum: 3 }, // too few to count
      ],
      days: [
        { day: "2026-12-12", count: 5 }, // Saturday
        { day: "2026-12-13", count: 2 },
        { day: "2026-12-19", count: 4 }, // Saturday
      ],
      weeks: [
        { week: "2026-11-23", tone: 3, attempts: 10, accSum: 4 },
        { week: "2026-11-30", tone: 3, attempts: 4, accSum: 2 },
        { week: "2026-12-07", tone: 3, attempts: 10, accSum: 7 },
      ],
      runs: [{ playedAt: "2026-12-01T10:00:00Z", perKey: {} }], // ignored: not Pro
    });
    expect(s.variant).toBe("full");
    expect(s.tones.map((t) => t.tone)).toEqual([1, 2, 3]);
    expect(s.best).toEqual({ tone: 1, pct: 80 });
    expect(s.weakest).toEqual({ tone: 3, pct: 50 });
    expect(s.improved).toEqual({ tone: 3, from: 40, to: 70, delta: 30, sinceDay: "2026-11-23" });
    expect(s.weekday?.index).toBe(5);
    expect(s.timeOfDay).toBeNull();
    expect(s.shape).toBeNull();
    const ids = buildSlides(s).map((x) => x.id);
    expect(ids).toEqual(["intro", "runs", "gates", "words", "weekday", "streak", "guess", "boss", "improved", "note", "trash", "lantern", "share"]);
  });

  it("one tone with data: no guess, no boss fight", () => {
    const s = flappedStats({ ...empty, totalRuns: 5, perTone: [{ tone: 2, attempts: 10, accSum: 7 }] });
    expect(s.best?.tone).toBe(2);
    expect(s.weakest).toBeNull();
    expect(buildSlides(s).map((x) => x.id)).not.toContain("guess");
  });

  it("Pro: runs drive improvement and time of day, plus the EarlyBird slide", () => {
    const runs = Array.from({ length: 10 }, (_, i) => ({
      playedAt: new Date(2026, 9, 1 + i, 23, 15).toISOString(),
      perKey: { "4": { gates: 3, accSum: i < 5 ? 1.5 : 2.7 } },
    }));
    const s = flappedStats({ ...empty, isPro: true, totalRuns: 10, runs });
    expect(s.improved?.tone).toBe(4);
    expect(s.improved?.from).toBe(50);
    expect(s.improved?.to).toBe(90);
    expect(s.timeOfDay).toEqual({ hour: 23, period: "night" });
    expect(buildSlides(s).map((x) => x.id)).toContain("earlybird");
  });
});

describe("parts", () => {
  it("weekday: Monday is 0", () => {
    expect(favouriteWeekday([{ day: "2026-12-14", count: 1 }])?.index).toBe(0);
    expect(favouriteWeekday([{ day: "nope", count: 3 }])).toBeNull();
  });

  it("early vs late never share a bucket", () => {
    expect(earlyLate([{ at: "a", attempts: 50, accSum: 25 }])).toBeNull();
    expect(
      earlyLate([
        { at: "a", attempts: 6, accSum: 3 },
        { at: "b", attempts: 6, accSum: 6 },
      ]),
    ).toEqual({ from: 50, to: 100, sinceDay: "a" });
  });

  it("periods and hours", () => {
    expect(periodOf(5)).toBe("morning");
    expect(periodOf(16)).toBe("afternoon");
    expect(periodOf(21)).toBe("evening");
    expect(periodOf(2)).toBe("night");
    expect(timeOfDay([])).toBeNull();
    expect(hourLabel(0)).toBe("midnight");
    expect(hourLabel(23)).toBe("11pm");
    expect(hourLabel(9)).toBe("9am");
  });

  it("shape then vs now needs two weeks and enough attempts", () => {
    const flat = (v: number) => new Array(61).fill(v);
    const row = (day: string, v: number): ShapeRow => ({ key: "3", day, sum: flat(v * 6), count: 6 });
    const jane = flat(1);
    const rows = [row("2026-10-01", 3), row("2026-10-02", 3), row("2026-11-20", 2), row("2026-11-21", 2)];
    const s = shapeThenNow(rows, { 3: jane }, null);
    expect(s?.tone).toBe(3);
    expect(s?.closer).toBe(50);
    expect(shapeThenNow([row("2026-10-01", 3), row("2026-10-05", 2)], { 3: jane }, null)).toBeNull();
  });

  it("the window: Dec 18 to Jan 15", () => {
    expect(flappedYear(new Date(2026, 11, 17))).toBeNull();
    expect(flappedYear(new Date(2026, 11, 18))).toBe(2026);
    expect(flappedYear(new Date(2027, 0, 15))).toBe(2026);
    expect(flappedYear(new Date(2027, 0, 16))).toBeNull();
  });

  it("arrival params", () => {
    expect(hasFlappedParam("?flapped")).toBe(true);
    expect(hasFlappedParam("?ref=x&wrapped=1")).toBe(true);
    expect(hasFlappedParam("?c=10")).toBe(false);
  });

  it("the example story never thanks or signs off as if it were the visitor's", () => {
    const ids = buildSlides(EXAMPLE_STATS, { example: true }).map((x) => x.id);
    expect(ids).not.toContain("note");
    expect(ids).not.toContain("share");
    expect(ids.at(-1)).toBe("exampleEnd");
  });

  it("copy uses ordinal tone names", () => {
    expect(copy.bossTone(3)).toBe("the third tone.");
    expect(copy.guessWrong(1, 80).line).toBe("It was your first tone: 80%.");
    expect(monthName("2026-09-28")).toBe("September");
    expect(JSON.stringify(copy)).not.toMatch(/Tone \d|T\d\b|Wrapped/);
  });
});

describe("flappedOpenYear", () => {
  it("keeps the window on flappytone.com", () => {
    expect(flappedOpenYear(new Date(2026, 11, 17), "flappytone.com")).toBeNull();
    expect(flappedOpenYear(new Date(2026, 11, 18), "flappytone.com")).toBe(2026);
    expect(flappedOpenYear(new Date(2026, 11, 27), "flappytone.com")).toBe(2026);
  });
  it("opens any day on dev and on Vercel previews", () => {
    expect(flappedOpenYear(new Date(2026, 11, 10), "localhost", true)).toBe(2026);
    expect(flappedOpenYear(new Date(2026, 11, 10), "flappytone-git-x.vercel.app")).toBe(2026);
    expect(flappedOpenYear(new Date(2027, 1, 3), "flappytone-git-x.vercel.app")).toBe(2027);
  });
});

describe("Write back to Pierre: signed-in accounts only", () => {
  it("the example story has no note slide, so no reply", () => {
    const ids = buildSlides(EXAMPLE_STATS, { example: true }).map((x) => x.id);
    expect(ids).toContain("trash");
    expect(ids).not.toContain("note");
  });
  it("replyAllowed is false with no session", async () => {
    const { replyAllowed } = await import("./reply.tsx");
    expect(await replyAllowed()).toBe(false);
  });
});
