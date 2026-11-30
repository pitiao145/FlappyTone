import { cleanMicLabel, type LiveMic } from "./micDevices.ts";
import { isChromeIOS } from "./platform.ts";

export type MicErrorKind =
  | "permission-denied"
  | "no-microphone"
  | "no-audioworklet"
  | "in-use"
  | "unknown";

/** The exception name behind a failure, a closed set (analytics `error_name`). */
export type MicErrorName =
  | "NotAllowedError"
  | "SecurityError"
  | "NotFoundError"
  | "NotReadableError"
  | "OverconstrainedError"
  | "AbortError"
  | "TypeError"
  | "other";

const KNOWN_NAMES = new Set<string>([
  "NotAllowedError",
  "SecurityError",
  "NotFoundError",
  "NotReadableError",
  "OverconstrainedError",
  "AbortError",
  "TypeError",
]);

/**
 * Which step of opening the mic failed (analytics `stage`): the audio engine
 * (`context`), the capture worklet (`worklet`) or the mic itself (`gum`).
 */
export type MicStage = "context" | "worklet" | "gum";

/**
 * What a `NotAllowedError` says about the refusal (analytics `denial`), from
 * the browser's message, never the raw text. Chrome: "Permission dismissed"
 * (prompt closed), "Permission denied" / "… by user" (blocked, or the 7-day
 * block after repeated dismissals), "Permission denied by system" (the OS
 * blocks the browser). Safari's messages carry no such detail: `other`.
 * `none` for every failure that is not a `NotAllowedError`.
 */
export type MicDenial = "dismissed" | "denied" | "system" | "other" | "none";

export class MicError extends Error {
  kind: MicErrorKind;
  errorName: MicErrorName;
  stage: MicStage;
  denial: MicDenial;

  constructor(
    kind: MicErrorKind,
    message: string,
    errorName: MicErrorName = "other",
    stage: MicStage = "gum",
    denial: MicDenial = "none",
  ) {
    super(message);
    this.name = "MicError";
    this.kind = kind;
    this.errorName = errorName;
    this.stage = stage;
    this.denial = denial;
  }
}

/** The closed `MicErrorName` for any thrown value. Pure. */
export function micErrorName(err: unknown): MicErrorName {
  if (err instanceof MicError) return err.errorName;
  const name = (err as { name?: unknown } | null)?.name;
  return typeof name === "string" && KNOWN_NAMES.has(name) ? (name as MicErrorName) : "other";
}

/** The closed `MicDenial` for any thrown value. Pure. */
export function micDenial(err: unknown): MicDenial {
  if (err instanceof MicError) return err.denial;
  if (micErrorName(err) !== "NotAllowedError") return "none";
  const message = (err as { message?: unknown } | null)?.message;
  if (typeof message !== "string") return "other";
  if (/dismissed/i.test(message)) return "dismissed";
  if (/by system/i.test(message)) return "system";
  if (/^permission denied/i.test(message.trim())) return "denied";
  return "other";
}

/**
 * Maps whatever a mic-opening step threw to a `MicError`. Pure, for tests.
 * `NotReadableError` is the mic held by another app (a call, a recorder).
 */
export function toMicError(err: unknown, stage: MicStage = "gum"): MicError {
  if (err instanceof MicError) return err;
  const name = micErrorName(err);
  const denial = micDenial(err);
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return new MicError("permission-denied", "Microphone access was denied.", name, stage, denial);
    case "NotFoundError":
    case "OverconstrainedError":
      return new MicError("no-microphone", "No microphone was found.", name, stage, denial);
    case "NotReadableError":
      return new MicError("in-use", "The microphone is in use by another app.", name, stage, denial);
    default:
      return new MicError("unknown", String(err), name, stage, denial);
  }
}

export interface MicSession {
  sampleRate: number;
  /**
   * The capture AudioContext. Exposed so the host can suspend it when the tab
   * is backgrounded (PRD §10) and so reference cues can be played through the
   * same, already-gesture-resumed context.
   *
   * The context and its capture worklet node outlive any individual mic
   * MediaStream: `releaseStream`/`acquireStream` add and remove only the
   * `getUserMedia` stream and its source node against this persistent context.
   * That split is what lets a reference cue play on the loud speaker — see
   * `docs/flappytone-SPEC-ios-audio-routing.md`. On iOS the audio route is
   * process-wide and forced to the earpiece (`play-and-record`) whenever *any*
   * live mic track exists; releasing the stream reverts it to the speaker
   * without tearing down the context.
   */
  ctx: AudioContext;
  /** True while a live mic MediaStream is connected to the worklet. */
  hasStream: () => boolean;
  /**
   * Stops the mic MediaStream (its tracks) and disconnects its source node,
   * keeping the context and worklet alive. On iOS this reverts the output
   * route to the built-in speaker. Idempotent; safe to call when already
   * released.
   */
  releaseStream: () => void;
  /**
   * Re-acquires the mic MediaStream and connects it to the persistent worklet.
   * Idempotent — resolves immediately if a stream is already live. Throws
   * `MicError` on failure, same mapping as the initial open. The re-acquire
   * during a run happens outside a user gesture; iOS allows it because the
   * permission was already granted for this document.
   */
  acquireStream: () => Promise<void>;
  /**
   * The name the browser gives the mic in use ("MacBook Pro Microphone"), or
   * null with no live stream or an empty label. Shown in the mic card only:
   * never sent to analytics or stored, it can identify a device.
   */
  trackLabel: () => string | null;
  /** The live track's device, group and name, for the picker's tick. Null with no stream. */
  liveMic: () => LiveMic | null;
  /**
   * Swaps to the mic `deviceId` (brief 57c): sets it as the chosen mic, lets
   * go of this stream and opens that one. **Call it synchronously from the
   * tap**: it reaches `getUserMedia` before its first `await`. Throws
   * `MicError` when no mic at all could be opened; a chosen mic that is gone
   * falls back to the browser's default (see `requestStream`).
   */
  switchTo: (deviceId: string) => Promise<void>;
  /** Fully tears down: releases the stream, then closes the context. */
  stop: () => void;
}

/**
 * The label of `stream`'s first live audio track, or null when there is no
 * stream, no live track, or the label is empty (some browsers give none
 * before permission). Pure.
 */
export function liveTrackLabel(stream: MediaStream | null): string | null {
  const t = liveTrack(stream);
  const label = t ? cleanMicLabel(t.label) : "";
  return label === "" ? null : label;
}

function liveTrack(stream: MediaStream | null): MediaStreamTrack | undefined {
  return stream?.getAudioTracks().find((tr) => tr.readyState === "live");
}

/** The live track as the picker needs it, or null. Pure. */
export function liveMicOf(stream: MediaStream | null): LiveMic | null {
  const t = liveTrack(stream);
  if (!t) return null;
  let settings: MediaTrackSettings = {};
  try {
    settings = t.getSettings?.() ?? {};
  } catch {
    // An old WebKit without getSettings: the name still matches.
  }
  return { deviceId: settings.deviceId, groupId: settings.groupId, label: t.label };
}

/**
 * The mic the player picked in this page load (brief 57c), or null for the
 * browser's default. Kept in memory only: never stored, never sent. Every
 * stream request uses it, so a cue's re-acquire and a recovery stay on it.
 */
let chosenMicId: string | null = null;

export function getChosenMic(): string | null {
  return chosenMicId;
}

export function setChosenMic(deviceId: string | null): void {
  chosenMicId = deviceId;
}

const FRAME_SIZE = 2048;
const HOP_SIZE = 1024;

// AudioWorkletProcessor that accumulates render quanta and posts
// FRAME_SIZE-sample frames every HOP_SIZE samples. Registered via a Blob URL
// so the whole audio layer ships as one module.
const WORKLET_SOURCE = `
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(${FRAME_SIZE});
    this.filled = 0;
  }
  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;
    let i = 0;
    while (i < input.length) {
      const n = Math.min(input.length - i, ${FRAME_SIZE} - this.filled);
      this.buffer.set(input.subarray(i, i + n), this.filled);
      this.filled += n;
      i += n;
      if (this.filled === ${FRAME_SIZE}) {
        this.port.postMessage(this.buffer.slice(0));
        this.buffer.copyWithin(0, ${HOP_SIZE});
        this.filled = ${FRAME_SIZE} - ${HOP_SIZE};
      }
    }
    return true;
  }
}
registerProcessor("capture-processor", CaptureProcessor);
`;

/** The mic stream, with all voice processing off. Throws `MicError`. */
async function requestStream(): Promise<MediaStream> {
  const chosen = chosenMicId;
  const ask = (deviceId: string | null) =>
    navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        // `exact`: iOS gives AirPods only for their exact ID (an `ideal`
        // falls back to the iPhone's own mic without a word).
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      },
    });
  try {
    // Called synchronously up to here, so a caller inside a tap keeps the tap.
    return await ask(chosen);
  } catch (err) {
    // The chosen mic is gone (unplugged), or Safari gave it a new ID: go
    // back to the default mic rather than leave the player deaf. A refused
    // permission is not retried.
    const name = micErrorName(err);
    if (chosen && (name === "OverconstrainedError" || name === "NotFoundError")) {
      if (chosenMicId === chosen) chosenMicId = null;
      try {
        return await ask(null);
      } catch (err2) {
        throw toMicError(err2, "gum");
      }
    }
    throw toMicError(err, "gum");
  }
}

/**
 * Must be called from a user gesture handler (iOS Safari requires a gesture
 * for both getUserMedia and AudioContext.resume), and synchronously: it asks
 * for the mic before its first `await`.
 */
export async function startMic(
  onFrame: (frame: Float32Array, sampleRate: number) => void,
  /**
   * Fired when the capture is lost mid-session — the mic track ends or mutes
   * (an OS interruption: a call, Siri, another app grabbing the mic), or the
   * AudioContext goes `interrupted` (iOS). The stream is not automatically
   * re-acquired here; the coordinator in session.ts decides how to recover.
   * iOS frequently never fires the matching `unmute`, so recovery must be
   * proactive, not a wait — see docs/flappytone-SPEC-ios-audio-routing.md.
   */
  onLost?: () => void,
): Promise<MicSession> {
  if (typeof AudioWorkletNode === "undefined") {
    throw new MicError(
      "no-audioworklet",
      "This browser doesn't support AudioWorklet.",
    );
  }

  // Ask for the mic FIRST, before any `await`. WebKit reads the tap only at
  // the moment getUserMedia is called, and an `await` ends the tap. A request
  // without a tap reuses an earlier denial in this page load (no new prompt,
  // "denied until reload"), and on iPhone it loses an earlier grant once the
  // mic has been idle for over a minute. See
  // docs/reports/mic-permission-research-2026-11-04.md.
  const firstStream = requestStream();
  // Read after the context is ready; until then a rejection is not unhandled.
  firstStream.catch(() => {});
  const discardFirstStream = (): void => {
    void firstStream.then(
      (s) => s.getTracks().forEach((t) => t.stop()),
      () => {},
    );
  };

  // The context and worklet are created once and persist for the whole
  // session; only the MediaStream + its source node come and go (see
  // MicSession's doc comment). resume() is called in the same tap, right
  // after the mic request, which is what iOS requires for it.
  let ctx: AudioContext;
  try {
    ctx = new AudioContext();
  } catch (err) {
    discardFirstStream();
    throw toMicError(err, "context");
  }

  let stage: MicStage = "context";
  let node: AudioWorkletNode;
  try {
    const resumed = ctx.resume();
    const workletUrl = URL.createObjectURL(
      new Blob([WORKLET_SOURCE], { type: "application/javascript" }),
    );
    const loaded = ctx.audioWorklet
      .addModule(workletUrl)
      .finally(() => URL.revokeObjectURL(workletUrl));
    loaded.catch(() => {});
    await resumed;
    stage = "worklet";
    await loaded;
    node = new AudioWorkletNode(ctx, "capture-processor", {
      numberOfInputs: 1,
      numberOfOutputs: 0,
    });
  } catch (err) {
    // A failure before the mic step must not leak the context or the mic.
    discardFirstStream();
    void ctx.close();
    throw toMicError(err, stage);
  }
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    onFrame(e.data, ctx.sampleRate);
  };

  let stream: MediaStream | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  // The acquire in flight, if any — so overlapping acquire triggers (a cue
  // re-acquire and a visibility-driven recovery landing together) share one
  // getUserMedia instead of opening two live streams (the iOS muted-track /
  // NotReadableError landmine).
  let acquiring: Promise<void> | null = null;
  // The epoch `acquiring` was started for, so a later caller can tell whether
  // the in-flight acquire is still valid or has been superseded by a release.
  let acquiringEpoch = -1;
  // Bumped by every release. An acquire that was in flight when a release
  // happened is stale: it must discard the stream it just got rather than
  // connect it, or a release-then-acquire race (e.g. a run torn down mid-cue
  // while its getUserMedia is still resolving) leaves a live mic behind.
  let streamEpoch = 0;

  // Coalesce loss signals: a track ending often also flips the context, and we
  // want one recovery attempt, not three. Reset on each fresh acquire.
  let lostFired = false;
  const fireLost = (): void => {
    if (lostFired) return;
    lostFired = true;
    onLost?.();
  };

  // iOS can flip the context to `interrupted` transiently while the mic track
  // stays live. Just try to resume it — never tear the stream down, which would
  // cut capture mid-utterance. A *real* loss (a call, Siri, the device
  // reclaimed) comes through the track's own `ended`/`mute` listeners below.
  // Not wired on the Chrome/Firefox-iOS legacy path (production had no such
  // handler); there the browser handles its own single context.
  if (!isChromeIOS()) {
    ctx.onstatechange = () => {
      if (ctx.state === "interrupted") void ctx.resume();
    };
  }

  const releaseStream = (): void => {
    streamEpoch += 1;
    source?.disconnect();
    source = null;
    // Detach the loss listeners and suppress `fireLost` before stopping, so a
    // deliberate release (a cue, or recovery teardown) does not read its own
    // `ended` as an OS interruption. Re-armed by the next acquireStream.
    lostFired = true;
    if (stream) {
      for (const t of stream.getAudioTracks()) {
        t.removeEventListener("ended", fireLost);
        t.removeEventListener("mute", fireLost);
        t.stop();
      }
    }
    stream = null;
  };

  /** Connects a fresh stream to the worklet, unless it went stale meanwhile. */
  const attachStream = (s: MediaStream, epoch: number): void => {
    // A release happened (or another acquire won) while we awaited: this
    // stream is stale — stop it rather than connect a mic nobody expects.
    if (epoch !== streamEpoch || source) {
      s.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = s;
    source = ctx.createMediaStreamSource(stream);
    source.connect(node);
    // A fresh stream can be lost again; re-arm and watch this stream's track.
    // `mute` fires on an OS interruption; `ended` when the device is reclaimed.
    // Skipped on the Chrome/Firefox-iOS legacy path — those run production's
    // no-recovery behaviour, where a transient mute must not tear the mic down
    // mid-utterance (see reference.ts's getPlaybackCtx).
    lostFired = false;
    if (!isChromeIOS()) {
      for (const t of stream.getAudioTracks()) {
        t.addEventListener("ended", fireLost);
        t.addEventListener("mute", fireLost);
      }
    }
  };

  const acquireStream = (): Promise<void> => {
    // Idempotent: a live source means the stream is already connected.
    if (source) return Promise.resolve();
    // Share an acquire already in flight rather than starting a second
    // getUserMedia — never hold two live streams at once (see the spec). But
    // only within the same epoch: a release since it started makes the in-flight
    // acquire stale (it will discard its own stream), so chain a fresh acquire
    // after it settles rather than handing back a promise that resolves to no
    // stream.
    if (acquiring) {
      if (acquiringEpoch === streamEpoch) return acquiring;
      return acquiring.then(acquireStream, acquireStream);
    }

    const epoch = streamEpoch;
    acquiringEpoch = epoch;
    const p = (async () => {
      attachStream(await requestStream(), epoch);
    })();

    const wrapped = p.finally(() => {
      if (acquiring === wrapped) acquiring = null;
    });
    acquiring = wrapped;
    return acquiring;
  };

  try {
    // The first stream, already requested inside the gesture above. A failure
    // here must not leak the context we just opened, or the mic.
    attachStream(await firstStream, streamEpoch);
  } catch (err) {
    node.port.onmessage = null;
    discardFirstStream();
    void ctx.close();
    throw toMicError(err, "gum");
  }

  return {
    sampleRate: ctx.sampleRate,
    ctx,
    hasStream: () => source !== null,
    trackLabel: () => liveTrackLabel(stream),
    liveMic: () => liveMicOf(stream),
    switchTo: (deviceId) => {
      chosenMicId = deviceId;
      // Never two live streams (the iOS muted-track issue): this one goes
      // first. `releaseStream` marks it deliberate, so it is not read as a loss.
      releaseStream();
      return acquireStream();
    },
    releaseStream,
    acquireStream,
    stop: () => {
      node.port.onmessage = null;
      ctx.onstatechange = null;
      releaseStream();
      void ctx.close();
    },
  };
}
