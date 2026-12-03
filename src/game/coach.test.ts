import { describe, expect, it } from "vitest";
import sample from "../../fixtures/contours/jane-textbook-sample.json";
import type { ContourPoint } from "./contours.ts";
import type { Tone } from "./gates.ts";
import { coachRun, judgeAttempt, toneHabit, zoneDeltas, type CoachGate } from "./coach.ts";
import { referenceFor } from "./toneAccuracy.ts";

interface Row { id: string; tones: number[]; durationS: number; contour: [number, number][] }
const rows = (sample as unknown as { rows: Row[] }).rows.filter((r) => r.tones.length === 1);
const pointsOf = (r: Row): ContourPoint[] => r.contour.map(([t, chao]) => ({ tMs: t * r.durationS * 1000, chao }));

/** A synthetic utterance through the given chao values, 400ms long. */
const through = (...v: number[]): ContourPoint[] =>
  Array.from({ length: 41 }, (_, k) => {
    const p = (k / 40) * (v.length - 1);
    const i = Math.min(v.length - 2, Math.floor(p));
    return { tMs: k * 10, chao: v[i] + (v[i + 1] - v[i]) * (p - i) };
  });
let n = 0;
const gate = (tone: Tone, u: ContourPoint[], style: "textbook" | "natural" = "textbook"): CoachGate => ({
  tone, style, deltas: zoneDeltas(u, referenceFor([tone], style))!, toneAccuracy: 0.5, wordId: `w${n++}`,
});

describe("coach zone engine", () => {
  it("Jane's own takes: no tone gets a habit, and almost every zone is OK", () => {
    let zones = 0;
    let flagged = 0;
    for (const tone of [1, 2, 3, 4] as Tone[]) {
      const gates = rows.filter((r) => r.tones[0] === tone).map((r) => gate(tone, pointsOf(r)));
      expect(gates.length).toBeGreaterThan(3);
      expect(toneHabit(gates)).toBeNull();
      for (const g of gates) {
        zones += 3;
        flagged += judgeAttempt(g.deltas, tone).length;
      }
    }
    expect(flagged / zones).toBeLessThan(0.1);
  });

  it("a T4 that stops at 2.5 → end too high", () => {
    const g = gate(4, through(5, 3.8, 2.5));
    expect(judgeAttempt(g.deltas, 4).find((x) => x.zone === "end")?.dir).toBe("high");
    expect(toneHabit([g, gate(4, through(5, 3.8, 2.5))])).toMatchObject({ zone: "end", dir: "high" });
  });

  it("a T3 that dips only to 2 → middle too high (textbook)", () => {
    const v = judgeAttempt(gate(3, through(2.4, 2, 2, 3.4)).deltas, 3);
    expect(v.find((x) => x.zone === "middle")?.dir).toBe("high");
  });

  it("a natural-style T3 with no rise → not flagged", () => {
    const u = through(2, 1.2, 1, 1);
    // Even against the textbook line (which rises), natural style never judges the end.
    const textbook = zoneDeltas(u, referenceFor([3], "textbook"))!;
    expect(judgeAttempt(textbook, 3, "natural").some((x) => x.zone === "end")).toBe(false);
    expect(judgeAttempt(gate(3, u, "natural").deltas, 3, "natural")).toEqual([]);
  });

  it("a T1 at 4.0 → too low", () => {
    expect(judgeAttempt(gate(1, through(4, 4)).deltas, 1)).toEqual([
      expect.objectContaining({ zone: "whole", dir: "low" }),
    ]);
  });

  it("a single noisy gate → no verdict", () => {
    const g = gate(4, through(5, 1, 4, 1));
    expect(toneHabit([g])).toBeNull();
    expect(coachRun([g], { tone: 4, pct: 40 }).habit).toBeNull();
  });

  it("coachRun picks the weak tone's habit and its words, worst first, max 5", () => {
    const gates = Array.from({ length: 7 }, (_, i) => ({
      ...gate(4, through(5, 3.8, 2 + i * 0.1)),
      wordId: `x${i}`,
    }));
    const r = coachRun(gates, { tone: 4, pct: 58 });
    expect(r.habit).toMatchObject({ zone: "end", dir: "high" });
    expect(r.words).toHaveLength(5);
    expect(r.words[0].wordId).toBe("x6");
  });
});
