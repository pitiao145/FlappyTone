import { afterEach, describe, expect, it } from "vitest";
import { chipLabel, levelOf, MicMeter, peakOf } from "./micMeter.ts";
import { resetTuning, setTuning, tuning } from "./tuning.ts";

afterEach(() => resetTuning());

describe("levelOf", () => {
  it("is 0 at or under the room, full at micRingFullDb over it", () => {
    expect(levelOf(0.001, 0.001)).toBe(0);
    expect(levelOf(0.0005, 0.001)).toBe(0);
    const full = 0.001 * 10 ** (tuning().micRingFullDb / 20);
    expect(levelOf(full, 0.001)).toBeCloseTo(1, 5);
    expect(levelOf(full * 4, 0.001)).toBe(1);
  });

  it("puts a far mic low: 9 dB over the room is under a third", () => {
    expect(levelOf(0.001 * 10 ** (9 / 20), 0.001)).toBeLessThan(1 / 3);
  });

  it("reads nothing from a missing floor or silence", () => {
    expect(levelOf(0.1, 0)).toBe(0);
    expect(levelOf(0, 0.001)).toBe(0);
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
    for (let i = 0; i < micClipFrames - 1; i++) m.push(0.3, 1, 0.001, i * 20);
    expect(m.state(100)).toBe("ok");
    m.push(0.3, 1, 0.001, 100);
    expect(m.state(100)).toBe("loud");
    expect(m.state(100 + micClipWindowMs + 1)).toBe("ok");
  });

  it("does not count clipping while the game's own cue plays", () => {
    const m = new MicMeter();
    for (let i = 0; i < 10; i++) m.push(0.3, 1, 0.001, i * 20, true);
    expect(m.state(200)).toBe("ok");
  });

  it("ranks loud over quiet over noisy", () => {
    const m = new MicMeter();
    m.noisy = true;
    expect(m.state(0)).toBe("noisy");
    m.gate("unheard");
    m.gate("unheard");
    expect(m.state(0)).toBe("quiet");
    for (let i = 0; i < tuning().micClipFrames; i++) m.push(0.3, 1, 0.001, i);
    expect(m.state(10)).toBe("loud");
  });

  it("resets clean for a new run", () => {
    const m = new MicMeter();
    m.gate("unheard");
    m.gate("unheard");
    m.noisy = true;
    m.push(0.5, 0.2, 0.001, 0);
    m.reset();
    expect(m.state(0)).toBe("ok");
    expect(m.level).toBe(0);
  });
});

describe("MicMeter level", () => {
  it("rises fast and falls slower", () => {
    const m = new MicMeter();
    m.push(0.5, 0.2, 0.001, 0);
    const up = m.level;
    expect(up).toBeGreaterThan(0.4);
    m.push(0, 0, 0.001, 20);
    expect(up - m.level).toBeLessThan(up * 0.2);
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
