/**
 * One microphone session for the whole app, with a swappable frame sink.
 *
 * Why a singleton: iOS Safari only grants `getUserMedia` / `AudioContext.resume`
 * inside a user gesture, so the mic must be opened in the click handler that
 * navigates to a screen — not in that screen's mount effect, which runs outside
 * the gesture. The screen then claims the already-open session by installing
 * its own frame sink.
 */
import { track } from "../analytics/client.ts";
import type { MicSurface } from "../analytics/session.ts";
import { recordMicFailure } from "../lib/micFailure.ts";
import { queryMicPermission } from "../lib/micPermission.ts";
import { MicError, getChosenMic, micDenial, micErrorName, setChosenMic, startMic, type MicSession } from "./mic.ts";
import { micOptions, type MicOption } from "./micDevices.ts";

export type FrameSink = (frame: Float32Array, sampleRate: number) => void;

let session: MicSession | null = null;
let sink: FrameSink | null = null;
let starting: Promise<MicSession> | null = null;
/** The generation `starting` belongs to; -1 when nothing is in flight. */
let startingGen = -1;
/**
 * Bumped by `stopMic`. A `startMic` that resolves after a stop belongs to a
 * superseded generation and must close its own stream rather than becoming the
 * current session — otherwise the mic and its AudioContext leak, live, forever.
 */
let generation = 0;
/** Mic requests made in this page load, for the `mic` event's `attempt`. */
let attempts = 0;

/** Rounds a duration to 100 ms, the resolution every mic event uses. */
const round100 = (ms: number): number => Math.round(ms / 100) * 100;

/**
 * The request still waiting for an answer, for `mic_unanswered`: set when a
 * request starts, cleared when it settles. Read once, on `pagehide`.
 */
let unanswered: { surface: MicSurface; t0: number; attempt: number } | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    const u = unanswered;
    if (!u) return;
    unanswered = null;
    track({ type: "mic_unanswered", surface: u.surface, ms: round100(performance.now() - u.t0), attempt: u.attempt });
  });
}

/**
 * Opens the mic if it isn't already open. **Must be called synchronously from
 * a user-gesture handler.** Throws `MicError` on failure.
 *
 * Rejects with `MicCancelled` if `stopMic()` was called while it was in flight.
 */
export function ensureMic(surface: MicSurface = "app"): Promise<MicSession> {
  if (session) return Promise.resolve(session);
  // Only share an in-flight start from the *current* generation. A start that
  // `stopMic` already doomed is going to reject with MicCancelled, and handing
  // it to a fresh caller would make their click silently do nothing.
  if (starting && startingGen === generation) return starting;

  const gen = generation;
  // The `mic` event's context. The permission read starts before
  // `startMic` (so before `getUserMedia`) but is not awaited: nothing may sit
  // between the tap and the AudioContext's resume (hard rule 4).
  const t0 = performance.now();
  const attempt = ++attempts;
  const permBefore = queryMicPermission();
  const pendingAsk = { surface, t0, attempt };
  unanswered = pendingAsk;
  const report = (outcome: { ok: true } | { ok: false; err: unknown }) => {
    const ms = round100(performance.now() - t0);
    void permBefore.then((perm_before) => {
      const ctx = { surface, perm_before, ms, attempt };
      if (outcome.ok) track({ type: "mic", ok: true, ...ctx });
      else
        track({
          type: "mic",
          ok: false,
          reason: outcome.err instanceof MicError ? outcome.err.kind : "unknown",
          error_name: micErrorName(outcome.err),
          stage: outcome.err instanceof MicError ? outcome.err.stage : "gum",
          denial: micDenial(outcome.err),
          ...ctx,
        });
    });
  };
  const clearIfCurrent = () => {
    // Settled either way: the prompt is no longer open.
    if (unanswered === pendingAsk) unanswered = null;
    if (startingGen === gen) {
      starting = null;
      startingGen = -1;
    }
  };
  const pending = startMic(
    (frame, sampleRate) => sink?.(frame, sampleRate),
    // Loss (OS interruption / interrupted context) routes into the recovery
    // coordinator below, not straight into a re-acquire, so status and
    // debouncing live in one place.
    () => onMicLost(),
  ).then(
    (s) => {
      clearIfCurrent();
      if (gen !== generation) {
        s.stop();
        throw new MicCancelled();
      }
      session = s;
      recordMicFailure(null);
      setMicStatus("live");
      // The single choke point for mic outcome — four UI call sites route
      // through here, and a denied mic is the most common reason a tester
      // never reaches a gate at all.
      report({ ok: true });
      return s;
    },
    (err: unknown) => {
      clearIfCurrent();
      // MicCancelled is the player navigating away, not a failure. Counting it
      // as one would invent a permission problem out of an ordinary back tap.
      if (!(err instanceof MicCancelled)) {
        // For the help panel's copy (brief 32), before the caller shows it.
        recordMicFailure({
          errorName: micErrorName(err),
          denial: micDenial(err),
          ms: performance.now() - t0,
        });
        report({ ok: false, err });
      }
      throw err;
    },
  );
  starting = pending;
  startingGen = gen;
  return pending;
}

/** Thrown by `ensureMic` when the caller navigated away before it resolved. */
export class MicCancelled extends Error {
  constructor() {
    super("Microphone start was cancelled.");
    this.name = "MicCancelled";
  }
}

export function getMicSession(): MicSession | null {
  return session;
}

/**
 * The name of the mic in use, for the mic card's "Using:" line, or null with
 * no session or no label. Never sent to analytics or stored (it can identify
 * a device).
 */
export function getMicLabel(): string | null {
  return session?.trackLabel() ?? null;
}

/**
 * The mics the player can pick from (brief 57c), the one in use ticked. Read
 * fresh each call (Safari can change IDs). Empty with no open session: before
 * permission the browser gives no names. Never throws, never tracked.
 */
export async function listMics(): Promise<MicOption[]> {
  const s = session;
  if (!s || typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return micOptions(devices, s.liveMic());
  } catch {
    return [];
  }
}

/**
 * Plugging a mic in or out. Returns an unsubscribe function. Safari fires it
 * only once the page has called `enumerateDevices`, which `listMics` does.
 */
export function onMicDevicesChange(cb: () => void): () => void {
  const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  if (!md?.addEventListener) return () => {};
  md.addEventListener("devicechange", cb);
  return () => md.removeEventListener("devicechange", cb);
}

/**
 * Switches to the mic `deviceId`. **Call it synchronously from the tap**, so
 * `getUserMedia` sees the gesture (hard rule 4). Resolves true when the
 * picked mic is now live. On a failure it goes back to the default mic and
 * resolves false; when no mic opens at all the status goes "lost" and the
 * usual recovery takes over. Never throws.
 *
 * Mid-cue (the game let go of the mic on purpose) it only records the choice:
 * the cue's own re-acquire opens it, so the iOS route does not flip back to
 * the earpiece while the cue plays.
 */
export async function switchMic(deviceId: string): Promise<boolean> {
  const s = session;
  if (!s) return false;
  if (cueReleaseActive) {
    setChosenMic(deviceId);
    return true;
  }
  try {
    await s.switchTo(deviceId);
    // `requestStream` clears the choice when it fell back to the default mic.
    return getChosenMic() === deviceId && s.hasStream();
  } catch {
    setChosenMic(null);
    try {
      await s.acquireStream();
    } catch {
      setMicStatus("lost");
      void recoverMic();
    }
    return false;
  }
}

/**
 * True while the mic is *deliberately* released for a cue. The recovery
 * coordinator reads `!hasStream()` to spot a dead mic, but a cue release makes
 * that true by design — this flag tells the two apart, so a visibility change
 * mid-cue can't trigger a "recovery" that re-acquires the mic while the cue is
 * still audible (which on iOS flips the route straight back to the earpiece).
 */
let cueReleaseActive = false;

/** When the mic was last let go for a cue, or found lost, for `idle_ms`. */
let idleSince = 0;

/** `mic_reacquire` failures sent in this page load; capped so a deaf run can't flood. */
let reacquireFailures = 0;
const MAX_REACQUIRE_FAILURE_EVENTS = 5;

function reportReacquireFailure(phase: "cue" | "recovery", err: unknown): void {
  if (reacquireFailures >= MAX_REACQUIRE_FAILURE_EVENTS) return;
  reacquireFailures += 1;
  track({
    type: "mic_reacquire",
    ok: false,
    phase,
    idle_ms: round100(performance.now() - idleSince),
    reason: err instanceof MicError ? err.kind : "unknown",
    error_name: micErrorName(err),
    denial: micDenial(err),
  });
}

/**
 * Releases the current session's mic stream (keeping its context alive) so iOS
 * reverts the output route to the loud speaker for a reference cue. No-op if no
 * session is open. See `docs/flappytone-SPEC-ios-audio-routing.md`.
 */
export function releaseMicStream(): void {
  cueReleaseActive = true;
  idleSince = performance.now();
  session?.releaseStream();
}

/**
 * Re-acquires the current session's mic stream after a cue (or after an OS
 * interruption killed it). Resolves silently if there is no session or the
 * stream is already live; swallows failures so a re-acquire can never throw
 * into the run loop — a caller that needs the outcome checks
 * `getMicSession()?.hasStream()`.
 */
export async function acquireMicStream(): Promise<void> {
  const s = session;
  if (!s) {
    cueReleaseActive = false;
    return;
  }
  try {
    await s.acquireStream();
  } catch (err) {
    if (!(err instanceof MicError)) throw err;
    reportReacquireFailure("cue", err);
    // A re-acquire that fails (e.g. the OS still holds the mic after a cue)
    // leaves the game deaf. Mark it lost so the UI shows it and the
    // visibility/gesture retry (Fix B) can recover.
    setMicStatus("lost");
  } finally {
    // The cue release is resolved either way — the coordinator may treat a
    // still-missing stream as a real loss again from here.
    cueReleaseActive = false;
  }
}

/** Installs (or clears) the consumer of analysis frames. */
export function setFrameSink(fn: FrameSink | null): void {
  sink = fn;
}

/**
 * True when `fn` is the frame consumer now, or there is none. A run left
 * hidden behind the Visualiser must not stop the mic or clear the sink the
 * Visualiser is using (brief 31).
 */
export function ownsFrameSink(fn: FrameSink): boolean {
  return sink === null || sink === fn;
}

export function stopMic(): void {
  generation += 1;
  sink = null;
  cueReleaseActive = false;
  session?.stop();
  session = null;
  setMicStatus("idle");
}

// --------------------------------------------------------- mic health / recovery
//
// Fix B of docs/flappytone-SPEC-ios-audio-routing.md. An OS interruption (a
// call, Siri, another app) can leave the mic track dead or the AudioContext
// `interrupted`, and on iOS the matching `unmute` frequently never fires — so
// recovery is proactive: stop the dead stream and re-acquire, rather than
// waiting. The UI subscribes to the status so a deaf mic is never invisible;
// per hard rule 8 the game reads neutral, not failed, while the mic is down.

/**
 * "idle": no session. "live": capturing. "lost": interrupted and not yet
 * recovered (the UI should tell the player). "recovering": a re-acquire is in
 * flight.
 */
export type MicStatus = "idle" | "live" | "lost" | "recovering";

let micStatus: MicStatus = "idle";
const statusListeners = new Set<(s: MicStatus) => void>();

function setMicStatus(next: MicStatus): void {
  if (next === micStatus) return;
  micStatus = next;
  for (const cb of statusListeners) cb(next);
}

export function getMicStatus(): MicStatus {
  return micStatus;
}

// Dev only (hard rule 7): brief 54's screenshot harness shows the mic-status
// banner without a real interruption.
if (import.meta.env.DEV) {
  (globalThis as { __ftMicStatus?: (s: MicStatus) => void }).__ftMicStatus = setMicStatus;
}

/** Subscribe to mic-status changes. Returns an unsubscribe function. */
export function subscribeMicStatus(cb: (s: MicStatus) => void): () => void {
  statusListeners.add(cb);
  return () => statusListeners.delete(cb);
}

let recovering = false;

function onMicLost(): void {
  // Ignore a loss reported after the session was already torn down.
  if (!session) return;
  idleSince = performance.now();
  setMicStatus("lost");
  void recoverMic();
}

/**
 * Proactively re-acquires a lost mic: drop the dead stream, get a fresh one,
 * and resume the context. Never throws. Guarded against re-entry. A failure
 * leaves status "lost" so the UI can prompt and a later visibility/gesture can
 * retry. When the context stays `interrupted` even after `resume()` (a reported
 * iOS dead-end), the session is rebuilt from scratch on the next `ensureMic`.
 */
export async function recoverMic(): Promise<void> {
  const s = session;
  // Never recover mid-cue: the missing stream is deliberate, and re-acquiring
  // now would flip the route back to the earpiece while the cue plays.
  if (!s || recovering || cueReleaseActive) return;
  recovering = true;
  setMicStatus("recovering");
  try {
    s.releaseStream();
    await s.acquireStream();
    if (s.ctx.state === "suspended" || s.ctx.state === "interrupted") {
      try {
        await s.ctx.resume();
      } catch {
        // resume can reject on iOS without a gesture; the visibility/gesture
        // retry below covers it.
      }
    }
    const live = s.hasStream() && s.ctx.state === "running";
    if (live) {
      track({ type: "mic_reacquire", ok: true, phase: "recovery", idle_ms: round100(performance.now() - idleSince) });
    }
    setMicStatus(live ? "live" : "lost");
  } catch (err) {
    reportReacquireFailure("recovery", err);
    setMicStatus("lost");
  } finally {
    recovering = false;
  }
}

// Returning to the foreground is the most reliable moment to retry: it fires on
// iOS, and it often coincides with the interruption clearing. Retry only when
// something is actually wrong, so a normal resume costs nothing.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (!session || cueReleaseActive) return;
    // A context left `interrupted`/`suspended` by the background (with the
    // stream still live) just needs resuming — not a stream teardown.
    if (session.ctx.state !== "running") void session.ctx.resume();
    if (micStatus === "lost" || !session.hasStream()) void recoverMic();
  });
}
