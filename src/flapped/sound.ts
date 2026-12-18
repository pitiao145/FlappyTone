/**
 * The story's sound (brief 64): our native speaker's clip as a stinger on a
 * reveal, and a soft pop on each slide change. Everything starts from a tap
 * (hard rule 4): `unlock()` runs inside the start tap. No mic, ever.
 * Every failure is silent.
 */
import type { Tone } from "../game/gates.ts";

/** One recorded word per tone: 媽 麻 馬 罵 (textbook clips, free tier). */
export const TONE_CLIP: Record<Tone, string> = { 1: "ma1b", 2: "ma2", 3: "ma3b", 4: "ma4b" };

type AudioModule = typeof import("../site/wordAudio.ts");
let audio: Promise<AudioModule> | null = null;
const loadAudio = () => (audio ??= import("../site/wordAudio.ts"));

let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(on: boolean): void {
  muted = on;
  if (on) void loadAudio().then((m) => m.stopWord(), () => undefined);
}

export function isMuted(): boolean {
  return muted;
}

/** Inside the start tap: unlocks the clip element and the pop's context (iOS). */
export function unlock(): void {
  void loadAudio().then((m) => m.unlockAudio(), () => undefined);
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== "running") void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** Fetches a tone's clip ahead, so the reveal plays on time. */
export function warmClip(tone: Tone): void {
  void loadAudio().then((m) => m.clipUrl(TONE_CLIP[tone]), () => undefined);
}

export function playToneClip(tone: Tone): void {
  if (muted) return;
  void loadAudio().then((m) => m.playWord(TONE_CLIP[tone]), () => undefined);
}

/** A short, soft rising pop. */
export function pop(pitch = 1): void {
  if (muted || !ctx || ctx.state !== "running") return;
  try {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420 * pitch, t);
    osc.frequency.exponentialRampToValueAtTime(820 * pitch, t + 0.09);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.08, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.18);
  } catch {
    // No sound is fine.
  }
}

export function stopAll(): void {
  void loadAudio().then((m) => m.stopWord(), () => undefined);
}
