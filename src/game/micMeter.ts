/**
 * The mic chip's reading (brief 57): how clearly the game hears the player,
 * in the game and in the Visualiser. Pure: each frame's pitch clarity and
 * loudness in, a level and a state out. No Web Audio here (the caller reads
 * the frames), and nothing here touches scoring: an unclear signal stays
 * neutral (hard rule 8); this only tells the player it is the mic, not them.
 *
 * The ring is clarity, not loudness (Pierre, 28 Nov 2026). A loudness ring
 * against the room filled up with a soft voice in a quiet room, and loudness
 * misses what a far mic really does: the room's echo blurs the pitch, so the
 * tracker's clarity falls under its 0.7 threshold while the volume looks
 * fine. Close, clean speech reads 0.95-0.99 (`fixtures/captures/jane_*`).
 *
 * Mutable, and read by the chip's own rAF loop, never through React state
 * per frame (hard rule 1).
 */
import { DEFAULT_VOICING } from "../pitch/math.ts";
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

/** A frame's pitch clarity as 0..1 on the ring: empty at `micClarityEmpty`, full at `micClarityFull`. */
export function clarityLevel(clarity: number): number {
  const { micClarityEmpty: lo, micClarityFull: hi } = tuning();
  if (!(hi > lo)) return clarity >= hi ? 1 : 0;
  return Math.max(0, Math.min(1, (clarity - lo) / (hi - lo)));
}

/**
 * Loud enough to judge: the tracker's own loudness gate (`rmsMult` x the
 * room). A quieter frame is silence or room noise, and its clarity says
 * nothing about the voice.
 */
export function isSpeaking(rms: number, noiseFloor: number): boolean {
  return noiseFloor > 0 && rms >= noiseFloor * DEFAULT_VOICING.rmsMult;
}

/** One frame, as the mic chip reads it. */
export interface MicFrame {
  /** The pitch tracker's clarity for this frame (0..1). */
  clarity: number;
  /** Loudness (RMS, full scale 1) of the audio the clarity came from. */
  rms: number;
  /** Loudest sample in the frame, for clipping. */
  peak: number;
  /** The room's noise floor the tracker uses now. */
  noiseFloor: number;
  nowMs: number;
}

/**
 * Per frame. While speaking, a short average (about 0.1 s at ~43 frames/s),
 * so a consonant's dip does not flicker the ring. In a pause it drains slowly
 * (about half a second), so words read as one swell.
 */
const SPEAKING_K = 0.2;
const PAUSE_K = 0.06;

export class MicMeter {
  /** Smoothed 0..1, what the ring draws: how clearly the voice reads. */
  level = 0;
  /** "Couldn't hear that" gates in a row; any heard gate resets it. */
  unheardStreak = 0;
  /** Set by the game from the run's own noisy flag (PRD §10). */
  noisy = false;
  private clips: number[] = [];

  /** One mic frame the tracker has read. */
  push(f: MicFrame): void {
    const speaking = isSpeaking(f.rms, f.noiseFloor);
    const target = speaking ? clarityLevel(f.clarity) : 0;
    this.level += (target - this.level) * (speaking ? SPEAKING_K : PAUSE_K);
    if (f.peak >= tuning().micClipPeak) this.clips.push(f.nowMs);
    this.dropOldClips(f.nowMs);
  }

  /** The game's own cue is playing: nothing to read, the ring drains to rest. */
  rest(nowMs: number): void {
    this.level += (0 - this.level) * PAUSE_K;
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
