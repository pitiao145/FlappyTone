/**
 * The mic chip's reading (brief 57): how well the mic hears the player, in
 * the game and in the Visualiser. Pure: frames' loudness in, a level and a
 * state out. No Web Audio here (the caller reads the frames), and nothing
 * here touches scoring: an unclear signal stays neutral (hard rule 8); this
 * only tells the player it is the mic, not them.
 *
 * Mutable, and read by the chip's own rAF loop, never through React state
 * per frame (hard rule 1).
 */
import { tuning } from "./tuning.ts";

/** What the chip and the mic card say. Priority: loud, then quiet, then noisy. */
export type MicState = "ok" | "quiet" | "loud" | "noisy";

/** Loudest absolute sample in a frame (full scale 1). */
export function peakOf(frame: Float32Array): number {
  let p = 0;
  for (let i = 0; i < frame.length; i++) {
    const a = Math.abs(frame[i]);
    if (a > p) p = a;
  }
  return p;
}

/**
 * Voice over the room as 0..1, on the tuner's scale (`voiceBars`: about one
 * bar per 6 dB over the noise floor, 5 bars full), but continuous so the ring
 * moves smoothly.
 */
export function levelOf(rms: number, noiseFloor: number): number {
  if (!(rms > 0) || !(noiseFloor > 0)) return 0;
  const db = 20 * Math.log10(rms / noiseFloor);
  return Math.max(0, Math.min(1, db / tuning().micRingFullDb));
}

/** Per frame: rises fast with the voice, falls slower, so a word reads as one swell. */
const ATTACK = 0.5;
const RELEASE = 0.12;

export class MicMeter {
  /** Smoothed 0..1, what the ring draws. */
  level = 0;
  /** "Couldn't hear that" gates in a row; any heard gate resets it. */
  unheardStreak = 0;
  /** Set by the game from the run's own noisy flag (PRD §10). */
  noisy = false;
  private clips: number[] = [];

  /** One mic frame. `mute` (the game's own cue is playing) lets the ring fall to rest. */
  push(rms: number, peak: number, noiseFloor: number, nowMs: number, mute = false): void {
    const target = mute ? 0 : levelOf(rms, noiseFloor);
    const k = target > this.level ? ATTACK : RELEASE;
    this.level += (target - this.level) * k;
    if (!mute && peak >= tuning().micClipPeak) this.clips.push(nowMs);
    this.dropOldClips(nowMs);
  }

  /** One resolved gate. Only "unheard" counts; a heard gate, right or wrong, resets it. */
  gate(outcome: string): void {
    this.unheardStreak = outcome === "unheard" ? this.unheardStreak + 1 : 0;
  }

  state(nowMs: number): MicState {
    const t = tuning();
    this.dropOldClips(nowMs);
    if (this.clips.length >= t.micClipFrames) return "loud";
    if (this.unheardStreak >= t.micUnheardStreak) return "quiet";
    if (this.noisy) return "noisy";
    return "ok";
  }

  /** A fresh run starts clean. */
  reset(): void {
    this.level = 0;
    this.unheardStreak = 0;
    this.noisy = false;
    this.clips = [];
  }

  private dropOldClips(nowMs: number): void {
    const from = nowMs - tuning().micClipWindowMs;
    let i = 0;
    while (i < this.clips.length && this.clips[i] < from) i++;
    if (i > 0) this.clips.splice(0, i);
  }
}

/** The chip shows a label (and turns amber) only for these two. */
export function chipLabel(state: MicState): string | null {
  return state === "quiet" ? "Mic too quiet? Tap" : state === "loud" ? "Mic too loud? Tap" : null;
}
