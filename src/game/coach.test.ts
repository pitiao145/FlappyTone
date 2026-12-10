import { describe, expect, it } from "vitest";
import sample from "../../fixtures/contours/jane-textbook-sample.json";
import type { ContourPoint } from "./contours.ts";
import type { Tone } from "./gates.ts";
import { coachRun, judgeAttempt, readTry, toneHabit, zoneDeltas, type CoachGate } from "./coach.ts";
import { referenceFor, referenceFromWord } from "./toneAccuracy.ts";
import fallback from "../data/wordsFallback.json";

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
  tone, style, deltas: zoneDeltas(u, referenceFor([tone], style), tone)!, toneAccuracy: 0.5, wordId: `w${n++}`,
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
    const textbook = zoneDeltas(u, referenceFor([3], "textbook"), 3)!;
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

  // Practise judges a try against the WORD's own line (the one on screen).
  type W = { hanzi: string; tone: Tone; syllables: number; polyline: [number, number][]; duration_s: number };
  const words = (fallback as unknown as { rows: W[] }).rows.filter((w) => w.syllables === 1 && w.tone >= 1 && w.tone <= 4);
  const lineOf = (w: W) => referenceFromWord({ tone: w.tone, polyline: w.polyline, durationS: w.duration_s });

  it("our speaker's takes read against OTHER words' lines (another clock, another word) mostly pass", () => {
    // Measured 10 Dec 2026: zone averages passed 84/71/41/62%; landmarks 89/94/80/86%.
    const floor: Record<Tone, number> = { 1: 0.85, 2: 0.9, 3: 0.75, 4: 0.8 };
    for (const tone of [1, 2, 3, 4] as Tone[]) {
      let n = 0;
      let clean = 0;
      for (const r of rows.filter((x) => x.tones[0] === tone)) {
        for (const w of words.filter((x) => x.tone === tone)) {
          const d = zoneDeltas(pointsOf(r), lineOf(w), tone);
          if (!d) continue;
          n++;
          if (judgeAttempt(d, tone).length === 0) clean++;
        }
      }
      expect(clean / n, `tone ${tone}`).toBeGreaterThan(floor[tone]);
    }
  });

  it("a T2 that rises EARLIER than the word's line, to the same top, is not 'too high'", () => {
    const ma = words.find((w) => w.hanzi === "麻")!; // rises late: 3.0 at 65%, 4.8 at 84%
    const early = through(2.2, 1.8, 3.2, 4.6, 5, 5); // up by 60%, then holds the top
    const d = zoneDeltas(early, lineOf(ma), 2)!;
    expect(judgeAttempt(d, 2)).toEqual([]);
  });

  it("clear learner mistakes are still caught, against a word's own line", () => {
    const first = (tone: Tone) => lineOf(words.find((w) => w.tone === tone)!);
    const verdict = (tone: Tone, u: ContourPoint[]) =>
      judgeAttempt(zoneDeltas(u, first(tone), tone)!, tone).map((v) => `${v.zone}:${v.dir}`);
    expect(verdict(1, through(3.8, 3.8))).toContain("whole:low");
    expect(verdict(2, through(2, 1.8, 2.8, 3.6))).toContain("end:low"); // stops rising at 3.6
    expect(verdict(2, through(4, 4, 4.4, 5))).toContain("beginning:high"); // starts at the top
    expect(verdict(3, through(3, 2.4, 2.4, 3))).toContain("middle:high"); // no real dip
    expect(verdict(4, through(5, 4, 3))).toContain("end:high"); // stops falling at 3
    expect(verdict(4, through(3.6, 2.6, 1.4))).toContain("beginning:low"); // starts mid
  });

  it("practise: a try is good only when it is the RIGHT tone (our speaker's takes, every tone × every tone)", () => {
    // Measured 10 Dec 2026, good-try rate: right tone 89/93/82/86%; wrong tone 0%, except T2↔T3 ~10%.
    for (const target of [1, 2, 3, 4] as Tone[]) {
      for (const said of [1, 2, 3, 4] as Tone[]) {
        let n = 0;
        let good = 0;
        for (const r of rows.filter((x) => x.tones[0] === said)) {
          for (const w of words.filter((x) => x.tone === target)) {
            const t = readTry(pointsOf(r), lineOf(w), target, "textbook", null);
            if (!t) continue;
            n++;
            if (t.good) good++;
          }
        }
        if (said === target) expect(good / n, `T${target} said right`).toBeGreaterThan(0.8);
        else expect(good / n, `T${target} practised, T${said} said`).toBeLessThan(0.15);
      }
    }
  });

  it("practise: a level first tone said for a second tone is never good, and says why", () => {
    const ma = words.find((w) => w.hanzi === "麻")!;
    const t = readTry(through(4.8, 4.9, 5, 5), lineOf(ma), 2, "textbook", { zone: "end", dir: "low", gates: 3, of: 4 })!;
    expect(t.good).toBe(false);
    expect(t.shape).toBe("flat");
  });

  it("practise: a red chip never comes with a good try", () => {
    const ma = words.find((w) => w.hanzi === "麻")!;
    // Right shape, right top, but starts at the top's height: the habit (end) is fine, the start is not.
    const t = readTry(through(3.9, 3.6, 4.4, 5, 5), lineOf(ma), 2, "textbook", { zone: "end", dir: "low", gates: 3, of: 4 })!;
    expect(t.verdicts.map((v) => `${v.zone}:${v.dir}`)).toContain("beginning:high");
    expect(t.good).toBe(false);
  });
});
