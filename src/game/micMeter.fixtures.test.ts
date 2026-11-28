/**
 * The mic chip's clarity ring on real close-mic captures (Jane, direct mic):
 * a clean voice near the mic must fill most of the ring, at any volume. No
 * far-mic capture exists yet, so the "blurred" side is only covered by the
 * unit tests (micMeter.test.ts); record one to cover it here.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeWav } from "../dev/wav.ts";
import { PitchTracker } from "../pitch/PitchTracker.ts";
import { MicMeter, peakOf } from "./micMeter.ts";

const FRAME = 2048, HOP = 1024;

/** The ring's highest reading over a capture, with the room floor measured from its quietest tenth. */
function ringPeak(file: string, gain = 1): number {
  const { samples: raw, sampleRate } = decodeWav(readFileSync(`fixtures/captures/${file}`));
  const samples = raw.map((x) => x * gain);
  const rms: number[] = [];
  for (let s = 0; s + FRAME <= samples.length; s += HOP) {
    let sum = 0;
    for (let i = s; i < s + FRAME; i++) sum += samples[i] * samples[i];
    rms.push(Math.sqrt(sum / FRAME));
  }
  const floor = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * 0.1)];
  const tr = new PitchTracker({ sampleRate, f0Center: 200, noiseFloor: floor });
  const m = new MicMeter();
  let best = 0;
  for (let s = 0; s + FRAME <= samples.length; s += HOP) {
    const f = samples.subarray(s, s + FRAME);
    const p = tr.push(f);
    m.push({ clarity: p.clarity, rms: p.rms, peak: peakOf(f), noiseFloor: floor, nowMs: (s / sampleRate) * 1000 });
    best = Math.max(best, m.level);
  }
  return best;
}

describe("clarity ring on Jane's close-mic captures", () => {
  for (const file of ["jane_ma1.wav", "jane_ma2.wav", "jane_ma3.wav", "jane_ba1.wav", "jane_chang2.wav"]) {
    it(`${file}: a clean voice near the mic fills most of the ring`, () => {
      expect(ringPeak(file)).toBeGreaterThan(0.8);
    });
  }

  it("reads the same at a tenth of the volume (it measures clarity, not loudness)", () => {
    expect(Math.abs(ringPeak("jane_ma1.wav", 0.1) - ringPeak("jane_ma1.wav"))).toBeLessThan(0.05);
  });
});
