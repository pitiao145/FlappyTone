import { afterEach, describe, expect, it } from "vitest";
import { chipLabel, clarityLevel, isSpeaking, MicMeter, peakOf, type MicFrame } from "./micMeter.ts";
import { resetTuning, setTuning, tuning } from "./tuning.ts";

afterEach(() => resetTuning());

const FLOOR = 0.001;
/** A frame the tracker read: loud enough to judge unless `rms` says otherwise. */
const frame = (over: Partial<MicFrame> = {}): MicFrame => ({
  clarity: 0.97,
  rms: 0.05,
  peak: 0.3,
  noiseFloor: FLOOR,
  nowMs: 0,
  ...over,
});

describe("clarityLevel", () => {
  it("is empty at micClarityEmpty and full at micClarityFull", () => {
    const { micClarityEmpty, micClarityFull } = tuning();
    expect(clarityLevel(micClarityEmpty)).toBe(0);
    expect(clarityLevel(micClarityEmpty - 0.2)).toBe(0);
    expect(clarityLevel(micClarityFull)).toBe(1);
    expect(clarityLevel(1)).toBe(1);
  });

  it("puts the tracker's own threshold (0.7) under half the ring", () => {
    expect(clarityLevel(0.7)).toBeLessThan(0.5);
    expect(clarityLevel(0.7)).toBeGreaterThan(0.3);
  });
});

describe("isSpeaking", () => {
  it("uses the tracker's loudness gate over the room", () => {
    expect(isSpeaking(FLOOR * 2, FLOOR)).toBe(false);
    expect(isSpeaking(FLOOR * 4, FLOOR)).toBe(true);
    expect(isSpeaking(0.1, 0)).toBe(false);
  });
});

describe("MicMeter level", () => {
  it("fills with clean speech, whatever its volume", () => {
    const soft = new MicMeter();
    const loud = new MicMeter();
    for (let i = 0; i < 40; i++) {
      soft.push(frame({ rms: FLOOR * 5, nowMs: i * 23 }));
      loud.push(frame({ rms: 0.2, nowMs: i * 23 }));
    }
    expect(soft.level).toBeGreaterThan(0.9);
    expect(loud.level).toBeCloseTo(soft.level, 5);
  });

  it("stays low when the pitch is blurred (a far mic in an echoing room)", () => {
    const m = new MicMeter();
    for (let i = 0; i < 40; i++) m.push(frame({ clarity: 0.62, nowMs: i * 23 }));
    expect(m.level).toBeLessThan(0.3);
  });

  it("ignores the clarity of room noise under the loudness gate", () => {
    const m = new MicMeter();
    for (let i = 0; i < 40; i++) m.push(frame({ clarity: 0.99, rms: FLOOR, nowMs: i * 23 }));
    expect(m.level).toBe(0);
  });

  it("does not drop to zero on one consonant, and drains slowly in a pause", () => {
    const m = new MicMeter();
    for (let i = 0; i < 40; i++) m.push(frame({ nowMs: i * 23 }));
    const full = m.level;
    m.push(frame({ clarity: 0 }));
    expect(m.level).toBeGreaterThan(full * 0.7);
    const before = m.level;
    m.push(frame({ rms: 0 }));
    expect(m.level).toBeGreaterThan(before * 0.9);
  });

  it("drains to rest while the game's cue plays", () => {
    const m = new MicMeter();
    for (let i = 0; i < 40; i++) m.push(frame({ nowMs: i * 23 }));
    for (let i = 0; i < 100; i++) m.rest(1000 + i * 23);
    expect(m.level).toBeLessThan(0.01);
  });
});

describe("peakOf", () => {
  it("finds the loudest sample either side of zero", () => {
    expect(peakOf(new Float32Array([0.1, -0.7, 0.3]))).toBeCloseTo(0.7);
  });
});

describe("MicMeter state", () => {
  it("turns quiet after micUnheardStreak unheard gates, and a heard gate resets it", () => {
    const m = new MicMeter();
    m.gate("unheard");
    expect(m.state(0)).toBe("ok");
    m.gate("unheard");
    expect(m.state(0)).toBe("quiet");
    m.gate("collision"); // heard, even if wrong: the mic is fine
    expect(m.state(0)).toBe("ok");
  });

  it("follows the Lab's streak setting", () => {
    setTuning({ micUnheardStreak: 3 });
    const m = new MicMeter();
    m.gate("unheard");
    m.gate("unheard");
    expect(m.state(0)).toBe("ok");
    m.gate("unheard");
    expect(m.state(0)).toBe("quiet");
  });

  it("reads loud after micClipFrames clipped frames, and lets go after the window", () => {
    const m = new MicMeter();
    const { micClipFrames, micClipWindowMs } = tuning();
    for (let i = 0; i < micClipFrames - 1; i++) m.push(frame({ peak: 1, nowMs: i * 20 }));
    expect(m.state(100)).toBe("ok");
    m.push(frame({ peak: 1, nowMs: 100 }));
    expect(m.state(100)).toBe("loud");
    expect(m.state(100 + micClipWindowMs + 1)).toBe("ok");
  });

  it("ranks loud over quiet over noisy", () => {
    const m = new MicMeter();
    m.noisy = true;
    expect(m.state(0)).toBe("noisy");
    m.gate("unheard");
    m.gate("unheard");
    expect(m.state(0)).toBe("quiet");
    for (let i = 0; i < tuning().micClipFrames; i++) m.push(frame({ peak: 1, nowMs: i }));
    expect(m.state(10)).toBe("loud");
  });

  it("resets clean for a new run", () => {
    const m = new MicMeter();
    m.gate("unheard");
    m.gate("unheard");
    m.noisy = true;
    m.push(frame());
    m.reset();
    expect(m.state(0)).toBe("ok");
    expect(m.level).toBe(0);
  });
});

describe("chipLabel", () => {
  it("labels only quiet and loud", () => {
    expect(chipLabel("quiet")).toBe("Mic too quiet? Tap");
    expect(chipLabel("loud")).toBe("Mic too loud? Tap");
    expect(chipLabel("ok")).toBeNull();
    expect(chipLabel("noisy")).toBeNull();
  });
});
