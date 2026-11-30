/**
 * The mic card's copy (brief 57, agreed with Pierre 28 Nov 2026). Tips depend
 * on the device: a phone is held, a desktop mic sits where it sits.
 */
import type { MicState } from "../game/micMeter.ts";

export type MicDevice = "phone" | "desktop";

export const MIC_CARD_TITLE = "Your mic";
export const MIC_CARD_FOOTER = "Changed mic or room? Check your voice again.";
export const MIC_CARD_BUTTON = "Check my voice";

/**
 * The mic pill (brief 57b/57c): the mic in use, by the browser's name. With
 * more than one mic it opens the picker.
 */
export function micPillLabel(label: string, canPick: boolean): string {
  return canPick ? `Microphone: ${label}. Change mic` : `Microphone: ${label}`;
}

export const MIC_PICK_TITLE = "Choose a mic";
export const MIC_SWITCHING = "Switching mic…";
export const MIC_SWITCH_FAILED = "Couldn't use that mic. Back on your default mic.";

/**
 * Desktop, when the browser shows only one mic: where to change it. A phone
 * has one mic, and with more than one the pill does the job.
 */
export const MIC_SWITCH_TIP_DESKTOP =
  "To use another mic, change it in your system sound settings or the browser's site settings.";

export const MIC_STATE_LINE: Record<MicState, string> = {
  ok: "The game hears you well.",
  quiet: "Your mic hears you quietly.",
  loud: "Your voice is too loud for the mic.",
  noisy: "It's noisy around you.",
};

export function micTips(state: MicState, device: MicDevice): string[] {
  if (state === "ok") return [];
  if (state === "loud") return ["Move a bit away from the mic."];
  return device === "phone"
    ? ["Hold the phone closer to your mouth.", "Don't cover the mic with your hand."]
    : ["Move closer to your mic.", "A headset mic works best. Webcam mics are often too far away."];
}

/** A touch-first device reads as a phone (tablets too: also held in the hand). */
export function micDevice(): MicDevice {
  try {
    return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? "phone" : "desktop";
  } catch {
    return "desktop";
  }
}
