import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { track } from "../analytics/client.ts";
import { gateEvent, type RunEndReason } from "../analytics/session.ts";
import {
  cueDurationMsFor,
  isCueAudible,
  clipFallbackInfo,
  loadClip,
  playToneCue,
} from "../audio/reference.ts";
import { inventoryNow, inventorySpeaker, loadInventory, subscribeInventory } from "../audio/inventory.ts";
import { planPrefetchTiers, prefetchPool } from "../audio/prefetch.ts";
import { isChromeIOS, isIOS } from "../audio/platform.ts";
import { warmupWait } from "../audio/warmup.ts";
import { MicStatusBanner } from "./MicStatus.tsx";
import {
  acquireMicStream,
  getMicSession,
  ownsFrameSink,
  releaseMicStream,
  setFrameSink,
  stopMic,
} from "../audio/session.ts";
import { acquireWakeLock, releaseWakeLock } from "../audio/wakeLock.ts";
import { getTier, tierReady, useTier } from "../data/tier.ts";
import { levelFor, playerXp } from "../game/xp.ts";
import { postShapes } from "../data/shapes.ts";
import { postRunLog, rememberRunAccount } from "../data/runlog.ts";
import { buildRunLogEntry, runLogOutcome } from "../game/runTrend.ts";
import { createAwayWatch, type AwayWatch } from "../game/abandonWatch.ts";
import { resolvedPool, type Word } from "../game/words.ts";
import type { Proficiency } from "../game/tiers.ts";
import type { LevelChoice } from "../game/settings.ts";
import { speakerFMin, tuning } from "../game/tuning.ts";
import {
  learnRuler,
  loadRuler,
  rulerGrid,
  saveRuler,
  startRulerRun,
  stFromRef,
  type PlayerRulerRecord,
} from "../game/playerRuler.ts";
import { CALIBRATION_TONES, Run, type GateVoice, type RunMode, type RunSnapshot, type WordMix } from "../game/run.ts";
import {
  effectiveSpeechStyle,
  loadCorridorWidth,
  loadCueStyle,
  loadReduceMotion,
  loadShowPinyin,
  loadShowToneMarks,
  loadShowTranslation,
  type CalibrationSettings,
} from "../game/settings.ts";
import { sessionNoiseMeter, startingNoiseFloor } from "../game/sessionNoise.ts";
import { MicMeter, peakOf } from "../game/micMeter.ts";
import { MicCard } from "./MicChip.tsx";
import { DEFAULT_CONFIG, PitchTracker } from "../pitch/PitchTracker.ts";
import { scaleForDpr } from "../render/canvas.ts";
import { drawWorld, refreshMotionPreference, refreshThemePreference } from "../render/world.ts";
import { JumpingPip } from "./bird/index.ts";
import { PauseMenu } from "./PauseMenu.tsx";
import { GameHud, type OutcomeFlash } from "./GameHud.tsx";
import { runSignal } from "../analytics/runSignal.ts";
import type { Tone } from "../game/gates.ts";

/** The away watch of a host that does not handle abandonment (the Lab). */
const NO_AWAY_WATCH: AwayWatch = {
  setAway: () => {},
  pageGone: () => {},
  finish: () => {},
  abandoned: () => false,
};

/** HUD refresh rate. React never renders per frame — the rAF loop owns the canvas. */
const HUD_HZ = 4;
/** How long the "couldn't hear that" toast stays up. */
const TOAST_MS = 1200;
/**
 * The walkthrough's "listen" card holds the world this much longer after
 * "Continue" is tapped, before the demo actually plays — a beat so the demo
 * doesn't fire in the exact instant of the tap.
 */
const WALKTHROUGH_DEMO_DELAY_MS = 500;

/**
 * The tutorial's guided walkthrough, shown around gate 1 of every tutorial
 * run. `null` means no walkthrough card is showing — either it's not the
 * tutorial, or the player has stepped through it. See the run-owning
 * effect's `tick()` for how each step is detected.
 */
type WalkthroughStep = "intro" | "listen" | "menu" | null;

interface Props {
  mode: RunMode;
  settings: CalibrationSettings;
  canvasWidth: number;
  canvasHeight: number;
  onOver: (snapshot: RunSnapshot) => void;
  /** Called on a manual quit (pause menu) or the tab going away mid-run.
   * `snap` is the run's state at the moment of quitting, or null if no run
   * had started yet — the caller decides whether/how to record a partial
   * attempt; `onOver` is never called for this path. */
  onQuit: (snap: RunSnapshot | null) => void;
  /**
   * Called once when the run is ended as abandoned (brief 31): out of sight
   * for `ABANDON_AFTER_MS`, or the page closed mid-run. `run_end` and the run
   * log are already sent and the mic released (unless the Visualiser holds
   * it). `snap` is null when the run never started. The caller unmounts this.
   */
  onAbandon?: (snap: RunSnapshot | null) => void;
  /**
   * Brief 57: "Check my voice" on the pause menu's mic card. Ends the run
   * like a quit (`run_end` "quit"), then the host opens calibration. Called
   * inside the tap. Absent: the mic card has no way out, so no mic chip.
   */
  onCheckVoice?: (snap: RunSnapshot | null) => void;
  /** The word `mode: "single"` flies. Ignored otherwise. */
  singleWord?: Word;
  /** The fixed tone `mode: "drill"` flies every gate from. Ignored otherwise. */
  drillTone?: Tone;
  /** `mode: "pairs"` drill: exact combo, or null/undefined shuffles across every combo. Ignored otherwise. */
  pairCombo?: Tone[] | null;
  /** Classic `mode: "game"` word pool preference. Ignored otherwise. */
  wordMix?: WordMix;
  /**
   * The Settings-level proficiency (single-only vs. single-plus-two syllable)
   * and this play's
   * TOCFL level/Mix choice from the pre-game picker. Read by `resolvedPool`
   * for `"game"`/`"pairs"` modes only; `null`/undefined level defaults to
   * this tier's full allowed set (see `resolveLevels`).
   */
  proficiency?: Proficiency;
  levelChoice?: LevelChoice | null;
  /**
   * Set when this tutorial run is the calibration flight (GameApp routes to
   * it straight from the calibration screen). Flies only the grid-anchoring
   * tones (`CALIBRATION_TONES`) instead of the full teaching set — see the
   * run-owning effect's `tutorialTones`. Also skips the guided walkthrough
   * (see `WalkthroughStep`) and begins immediately: it's a range-measuring
   * flight, not a teaching moment the player chose, and its gesture already
   * happened on the calibration screen's "Let's go". GameApp offers a
   * separate way into a real, walkthrough-guided tutorial afterward.
   * Ignored outside tutorial mode.
   */
  autoStart?: boolean;
  /** This session's run count, this one included. Shown in the pause menu; ignored in the tutorial. */
  runNumber?: number;
  /**
   * True while GameApp is showing another nav tab over a still-alive run —
   * see `GameHandle`. A plain `display: none` on the existing root element
   * rather than an extra wrapper div, since App.css's desktop layout targets
   * `.frame > .game-screen` directly (`:has(.game-stage) > .game-screen`);
   * wrapping it would silently break that flex sizing.
   */
  hidden?: boolean;
}

/**
 * Imperative escape hatch for GameApp: when the player switches to another
 * nav tab (Visualiser, Progress, Profile, Settings) mid-run, GameApp keeps
 * this component mounted — just hidden — instead of unmounting it, so the
 * `Run` instance survives. `pause()` lets it do the same freeze a tab going
 * to the background already does (stop the rAF loop, suspend the
 * AudioContext) before it hides the canvas, rather than leaving a hidden run
 * ticking away and eating gates/hearts nobody can see.
 */
export interface GameHandle {
  pause: () => void;
}

export const Game = forwardRef<GameHandle, Props>(function Game({
  mode,
  settings,
  canvasWidth,
  canvasHeight,
  onOver,
  onQuit,
  onAbandon,
  onCheckVoice,
  singleWord,
  drillTone,
  pairCombo,
  wordMix,
  proficiency = "beginner",
  levelChoice = null,
  runNumber,
  autoStart = false,
  hidden,
}: Props, ref) {
  // "game", "drill", "learn" and "pairs" all fly full hearts/score/combo,
  // unlike "tutorial" and "single" — the HUD elements gated on this once read
  // `mode === "game"` alone, back when "game" was the only scored mode.
  const scored = mode === "game" || mode === "drill" || mode === "learn" || mode === "pairs";
  // Learn mode always takes playToneCue's synth branch (see the cue below), so
  // a clip fetched for it would never be heard. Every other mode cues a clip
  // when it has one.
  const cuesUseClips = mode !== "learn";
  const tier = useTier();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /**
   * Latest `canvasHeight`, read by the run-owning effect's tick loop without
   * being one of its dependencies — see the effect's own comment below for
   * why. Mobile browsers routinely fire a resize (their chrome bar showing
   * or hiding) purely from switching tabs and back, with no real layout
   * change the player asked for; height is otherwise harmless to rebuild on
   * since `Run` itself never reads it (see game/run.ts: positions are chao/
   * width-based, never height-based). Kept current on every render.
   */
  const canvasHeightRef = useRef(canvasHeight);
  canvasHeightRef.current = canvasHeight;
  const [hud, setHud] = useState<RunSnapshot | null>(null);
  const [paused, setPaused] = useState(false);
  /**
   * Whether the paused menu shows the game options.
   *
   * The options were only ever reachable by pausing, and the 7 Aug sessions
   * show nobody found them — every run reported the default speed, width and
   * cue. "Pause" does not promise settings, so the gear says it instead, and
   * a plain pause still offers a way in.
   */
  const [optionsOpen, setOptionsOpen] = useState(false);
  /**
   * Brief 57: the pause came from the mic chip, so the menu shows the mic
   * card. The mic stays live while it is open (the card's ring moves), but
   * the run hears nothing (`onFrame` skips `tickAudio` while not running).
   * The ref mirrors it for `pause()`, which must suspend the mic it left on.
   */
  const [micOpen, setMicOpen] = useState(false);
  const micOpenRef = useRef(false);
  /** The mic chip's reading: one mutable object for the life of this screen (hard rule 1). */
  const [mic] = useState(() => new MicMeter());
  // Read once on mount and then owned by React, so the pause menu's toggle
  // reaches the HUD without a re-run. Unlike speed and width, this changes no
  // geometry, so applying it mid-gate is safe.
  const [showTranslation, setShowTranslation] = useState(loadShowTranslation);
  const [showPinyin, setShowPinyin] = useState(loadShowPinyin);
  const [showToneMarks, setShowToneMarks] = useState(loadShowToneMarks);
  /**
   * The tutorial's guided walkthrough — see `WalkthroughStep`. Starts at
   * "intro" for every *deliberately started* tutorial run (also reset to
   * "intro" inside the run-owning effect on every fresh `Run`, so a
   * pause-menu Restart replays it too) and steps forward as the player
   * dismisses each card. The first card's button doubles as the user
   * gesture that starts the run — the iOS-safe place to resume the
   * AudioContext, same reason the old single intro card worked.
   *
   * Not shown when `autoStart` is set — that's the short range-measuring
   * flight GameApp routes straight into right after calibration, not a
   * teaching moment the player chose. It stays exactly what it was before
   * the walkthrough existed: a handful of gates flown immediately, no
   * cards. GameApp now offers a separate button, after that flight, into a
   * real (walkthrough-guided) tutorial for players who want one.
   */
  const [walkthroughStep, setWalkthroughStep] = useState<WalkthroughStep>(
    mode === "tutorial" && !autoStart ? "intro" : null,
  );
  /**
   * True while a mid-run walkthrough card ("listen", "menu" — not "intro",
   * the only pre-start step, which simply hasn't started the loop yet)
   * holds the world still. Checked at the top of every
   * `tickAudio`/`tickFrame` call site in the run-owning effect; never set
   * outside `mode === "tutorial"`.
   */
  const frozenRef = useRef(false);
  /**
   * The noise floor (linear RMS) the tracker uses this run: the saved floor
   * until the session's own room measurement lands, then that. Read only by
   * `reportRunEnd` for `run_end.noiseDb` (brief 51); null before the first frame.
   */
  const noiseFloorRef = useRef<number | null>(null);
  /**
   * `Run.tickFrame`/`tickAudio` take an absolute timestamp, and `Run` stamps
   * things like a cue's fire time (`cue.atMs`) with whatever it's handed —
   * so simply not calling them while frozen isn't enough on its own. The
   * very next call after unfreezing would still pass real wall-clock time,
   * and `nowMs - cue.atMs` would then include the entire real-time gap the
   * walkthrough card was up for, not just simulated ticks — which is what
   * made the "listen" card's own demo-hold window (`inCuePause`) read as
   * already elapsed the moment the world resumed, so the demo and the
   * corridor's arrival both happened at once instead of the demo holding
   * the world first. `frozenAccumMsRef` is the running total of real ms
   * spent frozen so far; every timestamp handed to `Run` is `real -
   * frozenAccumMsRef.current`, so `Run`'s own clock skips the frozen gap
   * entirely and stays continuous from its perspective.
   */
  const frozenAccumMsRef = useRef(0);
  /** Real timestamp (`performance.now()`-based) the current freeze began at. */
  const freezeStartedAtRef = useRef(0);
  /** Gate log entries already reported, so each gate is sent exactly once. */
  const reportedGatesRef = useRef(0);
  /** Set by the effect so the pause overlay's Resume can restart the loop. */
  const resumeRef = useRef<() => void>(() => {});
  /**
   * Set by the effect so the HUD's pause and settings buttons can stop it.
   * The argument is what the resulting menu opens on — the gear pauses and
   * shows the options, the pause button pauses and does not.
   */
  const pauseRef = useRef<(withOptions?: boolean, withMic?: boolean) => void>(() => {});
  /** The run in flight, so the pause menu can toggle the demo live. */
  const runRef = useRef<Run | null>(null);
  /** Set by the effect so the tutorial card's button can begin the run. */
  const startRef = useRef<() => void>(() => {});
  /**
   * True while the run is held on the warming screen, waiting for the first
   * gate's own clip (see `beginWhenWarm` in the run-owning effect). The very
   * first cue of a session used to land before its clip had fetched and
   * decoded, so it played the synthetic sweep — the one cue a player has no
   * prior recording to compare against.
   */
  const [warming, setWarming] = useState(false);
  /**
   * Generation counter for the warm-up wait, the same shape as GameApp's
   * `navRef`: an in-flight warm-up compares it after awaiting, so a player who
   * pauses, quits, or navigates away during the hold can never have the run
   * start behind them. Bumped on teardown and on pause.
   */
  const warmGenRef = useRef(0);
  /** Mirrors `warming` for the effect's own closures, which don't re-run. */
  const warmingRef = useRef(false);
  /**
   * Set only when a pause interrupted the warm-up hold itself, so resume knows
   * to re-enter it. Resuming an already-started run must go straight back to
   * `start()`: `beginWhenWarm` waits on `gates[0]`, which mid-run is the
   * current front gate and already decoded, so the wait would resolve at once
   * and the floor alone would put a loading screen in front of every unpause.
   */
  const pausedWarmingRef = useRef(false);

  useImperativeHandle(ref, () => ({
    pause: () => pauseRef.current(false),
  }), []);
  /**
   * The last resolved gate, pushed once when it resolves rather than polled.
   *
   * The HUD samples at HUD_HZ (4), which is fine for score and hearts but
   * would land a reaction up to 250ms after the thing it is reacting to. This
   * fires from the rAF loop instead — once per gate, so it is still an event,
   * not a per-frame render.
   */
  const [flash, setFlash] = useState<OutcomeFlash | null>(null);
  /**
   * Bumped by the pause menu's Restart, and listed in the run effect's own
   * dependency array below so a bump tears the current `Run` down and builds
   * a fresh one in place — same canvas element, no navigation, no reopening
   * the mic (which restart doesn't need: pausing only suspends the
   * AudioContext, see `pause()`/`restart()`).
   */
  const [runGen, setRunGen] = useState(0);
  /** This session's run count, shown in the pause menu. Bumped alongside `runGen`. */
  const [runIndex, setRunIndex] = useState(runNumber ?? 1);
  const onOverRef = useRef(onOver);
  const onAbandonRef = useRef(onAbandon);
  useEffect(() => {
    onOverRef.current = onOver;
    onAbandonRef.current = onAbandon;
  });
  /**
   * The current run's away watch (brief 31), set by the run-owning effect.
   * Told when the run goes out of sight and comes back; ends it as
   * abandoned if it stays away too long.
   */
  const awayRef = useRef<AwayWatch | null>(null);
  /** Latest `hidden`, for the effect's own visibility handler. */
  const hiddenRef = useRef(hidden ?? false);
  hiddenRef.current = hidden ?? false;

  // Retire the reaction on a timer rather than by comparing clocks during
  // render — render must stay pure, and the CSS animations own the timing
  // anyway. A new gate replaces `flash`, which restarts this.
  useEffect(() => {
    if (!flash) return;
    const id = setTimeout(() => setFlash(null), TOAST_MS);
    return () => clearTimeout(id);
  }, [flash]);

  /**
   * Reports gates that have resolved since the last call.
   *
   * Driven off the gate log's length rather than an event, because the log is
   * the only place a finished gate is recorded and it only ever grows. Called
   * from the HUD tick and again at every exit, so a run that ends between ticks
   * still reports its last gate.
   */
  const reportGates = useCallback((snap: RunSnapshot): void => {
    for (let i = reportedGatesRef.current; i < snap.gateLog.length; i++) {
      track(gateEvent(snap.gateLog[i], i));
    }
    reportedGatesRef.current = snap.gateLog.length;
  }, []);

  /**
   * Closes out a run. `track` sends `run_end` instantly rather than joining
   * PostHog's short batch window (see `posthog.ts`), since this is the single
   * most valuable event to not lose to the navigation that follows.
   */
  const reportRunEnd = useCallback(
    (snap: RunSnapshot, reason: RunEndReason, idleMs?: number): void => {
      reportGates(snap);
      track({
        type: "run_end",
        reason,
        ...(reason === "abandoned" ? { idle_ms: Math.round((idleMs ?? 0) / 100) * 100 } : {}),
        gates: snap.gateLog.length,
        score: snap.stats.score,
        bestMult: snap.stats.bestMultiplier,
        missedEarly: snap.missedUtterances,
        // Read at report time, not at run start: switching voice mid-run
        // replaces the pool through `setWords`, so the speaker the run
        // actually finished on is the honest answer.
        voice: inventorySpeaker(),
        speechStyle: runRef.current?.speechStyle,
        // Room loudness and the share of in-gate frames heard (brief 51,
        // option A). No pitch, no learned scale. `runSignal` never throws.
        ...runSignal(snap.gateLog, noiseFloorRef.current),
      });
      // Every account's run goes to the server once (brief 05; a no-op for a
      // guest). The log's outcome is the run's real end (`runLogOutcome`);
      // the analytics `reason` above is left as it was.
      const outcome = runLogOutcome(reason, mode, snap.stats.hearts);
      void postRunLog(buildRunLogEntry(snap.stats, mode, outcome, crypto.randomUUID(), snap.wordIds));
    },
    [reportGates, mode],
  );

  /**
   * The pause menu's two exits. Neither goes through `onOver`, so without this
   * a quit left no trace at all — and quitting is precisely the signal that
   * says the game got too hard or too boring.
   */
  const exitRun = useCallback(
    (go: (snap: RunSnapshot | null) => void) => () => {
      awayRef.current?.finish();
      const snap = runRef.current?.snapshot() ?? null;
      if (snap) reportRunEnd(snap, "quit");
      go(snap);
    },
    [reportRunEnd],
  );

  /**
   * Restarts the run in place — no navigation, so no reopening the mic
   * (pausing only suspends the `AudioContext`, and `runGen` in the effect's
   * dependency list below tears the old `Run` down and builds a fresh one on
   * the same canvas element).
   */
  const restart = useCallback(() => {
    awayRef.current?.finish();
    const snap = runRef.current?.snapshot();
    if (snap) reportRunEnd(snap, "restart");
    const audio = getMicSession()?.ctx;
    if (audio && audio.state === "suspended") void audio.resume();
    setPaused(false);
    setOptionsOpen(false);
    micOpenRef.current = false;
    setMicOpen(false);
    setHud(null);
    setFlash(null);
    setRunIndex((n) => n + 1);
    setRunGen((g) => g + 1);
  }, [reportRunEnd]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Game remounts per run, so this picks up the latest saved corridor
    // width — and the latest motion preference, which the renderer caches.
    refreshMotionPreference();
    refreshThemePreference({ tier: getTier(), level: levelFor(playerXp()).level });

    const corridor = loadCorridorWidth();
    // The tutorial is call-and-response by design — a player's general
    // preference for skipping demos in real runs shouldn't silently break
    // the one mode whose entire point is demonstrating the mechanic (it
    // would also skip the walkthrough's demo-timed steps below).
    const cueStyle = mode === "tutorial" ? "pause" : loadCueStyle();
    // Every fresh Run (mount, or a pause-menu Restart bumping runGen)
    // replays the walkthrough from the top.
    // NB: this effect's position ABOVE the prefetch effect is load-bearing —
    // React runs effects in declaration order, and the prefetch reads this
    // run's already-queued gates to put them ahead of its speculative tier.
    frozenRef.current = false;
    frozenAccumMsRef.current = 0;
    freezeStartedAtRef.current = 0;
    if (mode === "tutorial" && !autoStart) setWalkthroughStep("intro");
    // iOS forces cue playback to the earpiece while the mic is live; the host
    // releases the mic during each cue so it plays on the loud speaker, then
    // re-acquires it. Off everywhere else — no routing problem, no churn — and
    // off on Chrome/Firefox iOS, where the per-cue re-acquire toasts and
    // degrades the mic (isChromeIOS); those fall back to the earpiece route.
    const releaseMicForCue = isIOS() && !isChromeIOS();
    // Brief 44 (off in production): the grid is the player's one ruler and
    // learns a little after every heard gate. Mutable, outside React (hard
    // rule 1); the tracker moves to the new grid between gates.
    let ruler: PlayerRulerRecord | null = tuning().playerRulerV2
      ? startRulerRun(loadRuler(settings))
      : null;
    const onGateVoice = ruler
      ? (g: GateVoice) => {
          if (!ruler) return;
          // Frames are relative to the centre in force while the gate was flown.
          const mid = ruler.state.grid.midSt;
          ruler = learnRuler(ruler, {
            semitones: g.semitones.map((x) => x + mid),
            targetChao: g.targetChao,
            tone: g.tone,
            heard: g.heard,
            // Brief 50: a wall-hit third tone does not teach the bottom line,
            // and single-tone play (Tone Drill) does not move the middle.
            wallHit: g.wallHit,
            middleVote: mode !== "drill",
            bandLowSt: stFromRef(ruler, speakerFMin(settings.f0Center)),
            bandHighSt: stFromRef(ruler, DEFAULT_CONFIG.fMax),
          });
          saveRuler(ruler);
          const grid = rulerGrid(ruler);
          tracker?.setF0Center(grid.f0Center);
          tracker?.setRangeSemitones(grid.up, grid.down);
        }
      : undefined;
    const run = new Run({
      mode,
      onGateVoice,
      width: canvasWidth,
      corridor,
      cueStyle,
      // Queried at cue time — clips finish loading after the Run exists.
      cueDurationMsFor,
      // On iOS, releasing the mic while a cue plays reverts the output route
      // from the earpiece to the loud speaker (the routing fix). The Run only
      // needs the flag so its cue carries the leading route-cling delay; the
      // host below performs the actual release/re-acquire.
      releaseMicForCue,
      // Whatever the manifest fetch has produced by now, narrowed to the words
      // this tier's game may use. Empty is a valid run: it flies the tuning
      // defaults with synthetic cues.
      //
      // `min_tier` is the *game* gate — the same value the Worker enforces at
      // `/clip/:speaker/:id` — so the pool has to agree with it or a gated word flies
      // with a synthetic sweep instead of its recording. (The visualiser's
      // `wordsPerTone` is a separate, count-based practice limit; it must
      // never reach this pool, or a guest's 0-word cap would starve the game.)
      //
      // Read from the store (`getTier()`), not the `tier` this component holds
      // from `useTier()`: `tier` resolves asynchronously, and putting it in
      // this effect's dependency array would tear down and rebuild a live Run
      // the moment the answer landed. The store answers synchronously and, in
      // a session where the tier has already resolved once, correctly.
      //
      // On a cold load neither the store nor the inventory may be ready yet,
      // so the pool below can be wrong (guest's sampler, or empty). Rather
      // than fill gate 1 from it now and repair in place afterwards — which
      // cannot revisit a gate already drawn — the queue is left unfilled
      // (`deferFill`) and `beginWhenWarm` finalizes the real pool and primes
      // the queue itself, behind the same hold it already uses for the first
      // clip fetch.
      words: resolvedPool(inventoryNow() ?? [], getTier(), mode, proficiency, levelChoice),
      singleWord,
      drillTone,
      pairCombo,
      wordMix,
      // The calibration flight (autoStart) flies only the grid-anchoring tones;
      // a normal tutorial teaches all four.
      tutorialTones: autoStart ? CALIBRATION_TONES : undefined,
      // Fixed for the run, read synchronously like the tier above: a tier
      // that resolves later (guest → free) applies from the next run, never
      // by rebuilding this one. The Run itself forces textbook for
      // `tutorial` (calibration flight and guided tutorial).
      // A single-gate test (the Lab) flies the take the word was handed: `Run`
      // re-points `singleWord` at its own style, which drops a natural take
      // when the setting says textbook (no gate) and would swap a textbook
      // pick for its natural take when the setting says natural.
      speechStyle: singleWord
        ? (singleWord.clipStyle ?? "textbook")
        : effectiveSpeechStyle(getTier()),
      deferFill: true,
      // Pro only (spec B). Asked per gate from the synchronous store, for the
      // same reason `words` reads it: a late tier must not rebuild the Run.
      captureShapes: () => getTier() === "pro",
    });
    runRef.current = run;
    reportedGatesRef.current = 0;
    // The settings are stamped on the run rather than the session: a player who
    // widens the corridor mid-session would otherwise have their easier run
    // read against the harder one's settings.
    track({ type: "run_start", mode, corridor, cue: cueStyle });
    let tracker: PitchTracker | null = null;
    noiseFloorRef.current = null;
    mic.reset();
    // Dev only (hard rule 7): the screenshot harness forces the chip's
    // states (`mic` flow in src/dev/shots/shots.ts).
    if (import.meta.env.DEV) (globalThis as { __ftMicMeter?: MicMeter }).__ftMicMeter = mic;
    let rafId = 0;
    let running = true;
    let finished = false;
    /** True once the loop has begun (`start()`); a run never started sends no `run_end`. */
    let started = false;
    // The account this run belongs to, learned now so a run ended inside
    // `pagehide` can still reach the outbox (see `postRunLog`).
    rememberRunAccount();
    let lastT = performance.now();
    // The run decides when a cue fires (snapshot.cue); the host only plays
    // the audio, edge-triggered on the cued gate's stable xStart.
    let lastPlayedXStart = -Infinity;
    // Pending timers for the iOS release-during-cue dance (play after the route
    // cling, re-acquire after the clip). Cleared on teardown so a stale timer
    // never plays a cue or re-acquires the mic into a torn-down or restarted run.
    const cueTimers = new Set<number>();
    const laterCue = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        cueTimers.delete(id);
        fn();
      }, ms);
      cueTimers.add(id);
    };
    /** Resolve time of the gate the HUD has already reacted to. */
    let lastFlashedAtMs = -Infinity;
    // Walkthrough edge-detection (tutorial only) — mirrors lastPlayedXStart's
    // pattern: plain per-effect locals, read/updated once per frame from the
    // freshly-computed snapshot, so a transition is caught before the world
    // visibly moves past it (the polled `hud` state is too coarse for this).
    let prevHadCue = false;
    let prevGateLogLen = 0;

    // The mic is already open — Title opened it inside the click gesture.
    // Named (not passed inline) so `resumeRef` can re-install this exact
    // callback: GameApp keeps this component mounted-but-hidden while the
    // player visits another nav tab, and the Visualiser claims the shared
    // frame sink for itself while it's up front (see `src/audio/session.ts`
    // — there is only one sink slot for the whole app). Resuming here has to
    // reclaim it, the same way Visualiser's own `toggleMute` does.
    // Measures the room in the first quiet moments after the mic opens (the
    // warm-up hold in a run, before the first tap in the Visualiser) instead
    // of trusting the floor saved at calibration — src/pitch/noiseMeter.ts.
    const measureNoise = sessionNoiseMeter(settings.voiceRms);
    const onFrame = (frame: Float32Array, sampleRate: number) => {
      // Deaf while the game itself is talking — the cue would drive the dot.
      // The mic chip's ring drains to rest meanwhile.
      if (isCueAudible()) {
        mic.rest(performance.now());
        return;
      }
      if (!tracker) {
        const grid = ruler ? rulerGrid(ruler) : null;
        tracker = new PitchTracker({
          sampleRate,
          f0Center: grid ? grid.f0Center : settings.f0Center,
          fMin: speakerFMin(settings.f0Center),
          // The saved calibration floor, capped, until this session's own
          // measurement of the room lands (`measureNoise` below).
          noiseFloor: (noiseFloorRef.current = startingNoiseFloor(settings.noiseFloor, settings.voiceRms)),
          minVoicedRunMs: tuning().minVoicedRunMs,
          rangeSemitones: grid ? grid.up : settings.rangeSemitones,
          rangeDownSemitones: grid ? grid.down : settings.rangeDownSemitones,
        });
      }
      // Not while paused with the mic card open: the player is talking to
      // test the mic, and a room measurement then would take their voice.
      const measured = running ? measureNoise(frame, sampleRate) : null;
      if (measured !== null) {
        tracker.setNoiseFloor(measured);
        noiseFloorRef.current = measured;
      }
      const pitch = tracker.push(frame);
      // The mic chip (brief 57): how clearly the tracker reads this frame.
      mic.push({
        clarity: pitch.clarity,
        rms: pitch.rms,
        peak: peakOf(frame),
        noiseFloor: noiseFloorRef.current ?? startingNoiseFloor(settings.noiseFloor, settings.voiceRms),
        nowMs: performance.now(),
      });
      // Paused with the mic card open: the mic stays on for the card's ring,
      // but nothing reaches the run.
      if (!running) return;
      // A walkthrough card (steps B/C/D) holds the world still — no pitch
      // frame should reach Run while one is up. The frozen-time offset (see
      // frozenAccumMsRef's comment) keeps Run's own clock continuous.
      if (!frozenRef.current) {
        run.tickAudio(pitch, performance.now() - frozenAccumMsRef.current);
      }
    };
    setFrameSink(onFrame);

    const tick = (now: number) => {
      const dt = now - lastT;
      lastT = now;
      // The same virtual clock for Run and for drawing it: Run's reported
      // timestamps (trail points, cue.atMs, lastOutcome.atMs, ...) are all
      // stamped from whatever we pass tickFrame/tickAudio, so the renderer
      // has to age them against that same clock — not raw performance.now()
      // — or every age/sweep computation misreads the frozen gap as elapsed
      // time (see drawWorld's `now` param and frozenAccumMsRef's comment).
      const vnow = now - frozenAccumMsRef.current;
      // A walkthrough card (steps B/C/D) holds the world still — worldX,
      // gate sync, collision and the cue timer all stand genuinely still,
      // since Run's own `nowMs` only ever advances inside this call.
      if (!frozenRef.current) run.tickFrame(dt, vnow);
      const snap = run.snapshot();
      // Re-applies the backing-store scale every frame — cheap (scaleForDpr
      // only resizes when the density-scaled dimensions actually changed)
      // and picks up canvasHeightRef's latest value without this effect
      // needing canvasHeight as a dependency.
      const ctx2d = scaleForDpr(canvas, canvasWidth, canvasHeightRef.current);
      if (!ctx2d) return;
      drawWorld(ctx2d, canvasWidth, canvasHeightRef.current, snap, vnow);

      // Walkthrough step triggers — gate 1 only (gateLog.length gates B, and
      // D fires exactly once when it flips 0→1). Must run before the
      // cue-play block below: freezing here on the same frame `snap.cue`
      // first appears is what stops the demo from playing before "listen"
      // is dismissed.
      //
      // There used to be a third trigger here ("your-turn", firing when
      // cuePaused ended) that froze the world again right as the corridor
      // began its approach. It made the reaction window feel too short: the
      // approach distance (cueApproachMs, unchanged the whole time worldX is
      // frozen — by this freeze or Run's own inCuePause hold) is the same
      // runway every gate in the game gives a player to react, but a normal
      // player is already reacting to the demo throughout the hold and the
      // approach, not reading a card and tapping Continue first. Freezing a
      // second time here spent part of that fixed runway on the card instead
      // of on flying. Removing it lets the demo→hold→approach sequence run
      // uninterrupted once "listen" is dismissed — the existing, unrelated
      // `phase-banner your-turn` (below, driven by `banner`) still cues the
      // player non-blockingly, exactly as it does for every other gate.
      if (mode === "tutorial" && !autoStart) {
        if (
          !frozenRef.current &&
          snap.gateLog.length === 0 &&
          !prevHadCue &&
          snap.cue !== null
        ) {
          frozenRef.current = true;
          freezeStartedAtRef.current = now;
          setWalkthroughStep("listen");
        } else if (
          !frozenRef.current &&
          prevGateLogLen === 0 &&
          snap.gateLog.length === 1
        ) {
          frozenRef.current = true;
          freezeStartedAtRef.current = now;
          setWalkthroughStep("menu");
        }
        prevHadCue = snap.cue !== null;
        prevGateLogLen = snap.gateLog.length;
      }

      // One setState per resolved gate, not per frame — the rAF loop stays
      // the owner of the canvas, React just hears about outcomes.
      const resolved = snap.lastOutcome;
      // The run's own noisy flag, for the mic card's state line.
      mic.noisy = snap.noisy;
      if (resolved && resolved.atMs !== lastFlashedAtMs) {
        lastFlashedAtMs = resolved.atMs;
        // Repeated "couldn't hear that" turns the mic chip amber. Never a score.
        mic.gate(resolved.outcome);
        // Sync the numbers on the same beat. Otherwise the heart that just
        // broke is still counted by the polled HUD for up to 250ms, and the
        // score lands visibly after the gate that earned it.
        setHud(snap);
        setFlash({
          outcome: resolved.outcome,
          points: resolved.points,
          hint: resolved.hint,
          tone: resolved.tone,
          mismatchedAs: resolved.mismatchedAs,
          mismatchedConfidence: resolved.mismatchedConfidence,
          classifiedTone: resolved.classifiedTone,
          classifiedConfidence: resolved.classifiedConfidence,
          atMs: resolved.atMs,
        });
      }

      if (snap.cue && snap.cue.xStart > lastPlayedXStart && !frozenRef.current) {
        lastPlayedXStart = snap.cue.xStart;
        const cue = snap.cue;
        const playCue = () => {
          // Plays on the dedicated output-only context (reference.ts), not the
          // mic's — so the mic release for the loud-speaker route can't have
          // suspended it.
          const playedClip = playToneCue(
            cue.tone,
            settings.f0Center,
            settings.rangeSemitones,
            cue.word,
            settings.rangeDownSemitones,
            mode === "learn",
          );
          // Learn mode always takes the synth branch on purpose — only
          // Classic/Drill falling back to it is a real clip-load failure
          // worth tracking.
          if (!playedClip && mode !== "learn") {
            track({ type: "cue_fallback", tone: cue.tone, ...clipFallbackInfo(cue.word) });
          }
        };
        if (releaseMicForCue) {
          // iOS: stop the mic so the output route flips to the loud speaker,
          // wait out the route cling (cue.playDelayMs), play the clip, then
          // re-acquire the mic once the clip is done — all inside the frozen
          // "listen" window (see the routing spec). The mic frames captured
          // during the clip's audible tail are dropped by `isCueAudible()`.
          releaseMicStream();
          laterCue(() => {
            playCue();
            laterCue(() => void acquireMicStream(), cue.durationMs);
          }, cue.playDelayMs);
        } else {
          playCue();
        }
      }

      if (snap.over && !finished) {
        finished = true;
        running = false;
        awayRef.current?.finish();
        // The tutorial has no hearts — reaching the end of it is finishing.
        reportRunEnd(snap, mode === "tutorial" ? "finished" : "out_of_hearts");
        clearInterval(hudTimer);
        setFrameSink(null);
        stopMic();
        releaseWakeLock();
        onOverRef.current(snap);
        return;
      }
      if (running) rafId = requestAnimationFrame(tick);
    };

    let hudTimer = 0;
    const startHud = () => {
      hudTimer = setInterval(() => {
        const snap = run.snapshot();
        setHud(snap);
        // Fetch the audio for every gate still ahead of the bird. loadClip is
        // idempotent per id, so this is a no-op once a word is in flight; the
        // queue runs two gates ahead, which is seconds of warning. This is the
        // exact tier (audio/prefetch.ts) as the run advances — the mount-time
        // effect below seeds it for the gates that exist before the first tick,
        // which is what stops the first gate losing the race to the bulk pool.
        // Skipped entirely in learn mode, which cues synthetically by design
        // (see playToneCue's forceSynth above) and would never play the clip.
        if (cuesUseClips) for (const g of snap.gates) if (g.word) void loadClip(g.word);
        reportGates(snap);
      }, 1000 / HUD_HZ);
    };

    const start = () => {
      running = true;
      started = true;
      lastT = performance.now();
      rafId = requestAnimationFrame(tick);
      startHud();
      // Voice is the only input, so there's no touch to keep the OS from
      // dimming the screen — the browser silently drops this lock whenever
      // the tab goes hidden, hence re-requesting it here rather than once.
      void acquireWakeLock();
    };
    // One pause, two triggers: the player's button and the tab going away.
    // They must do the same thing — a run that keeps scrolling behind a menu,
    // or an AudioContext left running while the phone is in a pocket, are the
    // two bugs this shape exists to prevent.
    const pause = (withOptions = false, withMic = false) => {
      // Still set the menu's shape when already stopped: tapping the gear
      // while the tab-hidden pause is showing should open the options, not
      // silently do nothing.
      setOptionsOpen(withOptions);
      // The mic card (brief 57) keeps the mic live. Any later pause without
      // it (the tab going away, a nav tab) suspends the mic it left on.
      const micWasOpen = micOpenRef.current;
      micOpenRef.current = withMic;
      setMicOpen(withMic);
      // A pause (or a nav away, which calls this) during the warm-up hold has
      // to cancel it, or the run would start under whatever the player went
      // to look at once the clip landed. Resume re-enters `beginWhenWarm`.
      if (warmingRef.current) {
        warmGenRef.current += 1;
        warmingRef.current = false;
        pausedWarmingRef.current = true;
        setWarming(false);
        // The loop has not started, so there is no rAF or HUD timer to stop —
        // but the mic's AudioContext is already live (the caller opened it
        // inside its gesture), and this is also the `visibilitychange`
        // handler. Backgrounding the tab mid-hold must suspend it, same as
        // backgrounding a running one (PRD §10). Resume wakes it again.
        void getMicSession()?.ctx.suspend();
        setPaused(true);
        return;
      }
      if (!running) {
        if (micWasOpen && !withMic) void getMicSession()?.ctx.suspend();
        return;
      }
      running = false;
      cancelAnimationFrame(rafId);
      clearInterval(hudTimer);
      if (!withMic) void getMicSession()?.ctx.suspend();
      releaseWakeLock();
      setPaused(true);
    };
    pauseRef.current = pause;

    /**
     * Start the run — but not before the first gate's clip has landed.
     *
     * The gates are queued when the `Run` is constructed above, so the word
     * the first cue will play is known synchronously here, and
     * `audio/prefetch.ts` has already been told to fetch it first and alone.
     * All this does is decline to start the world until that fetch has
     * finished, floored and capped by `tuning().warmupMinMs`/`warmupMaxMs`.
     *
     * Deliberately NOT a gesture boundary: every caller (the Play button's
     * handler via the silent-mode gate's OK, the tutorial's Start) has
     * already opened the mic and resumed the AudioContext synchronously
     * inside its own click,
     * before anything here is awaited (hard rule 4).
     *
     * `learn` cues synthetically by design (`cuesUseClips`), so there is
     * nothing to wait for and the screen would be pure dead time.
     */
    const beginWhenWarm = (): void => {
      const gen = ++warmGenRef.current;
      warmingRef.current = true;
      setWarming(true);
      const t = tuning();
      // Finalize the word pool before gate 1 is ever drawn: wait for both the
      // catalog and the tier store's first resolution, bounded by the same
      // cap the clip fetch below uses, so a dead network can't trap the
      // player here either — falling through with whatever's on hand (the
      // guest default, or an empty inventory) is today's existing worst case.
      void warmupWait(() => Promise.all([loadInventory(), tierReady()]), {
        minMs: 0,
        maxMs: t.warmupMaxMs,
      }).then(async () => {
        if (gen !== warmGenRef.current) return; // paused, quit, or torn down
        // The wait above is CAPPED, and its outcome used to be discarded —
        // which is how a slow catalog fetch primed the queue from an empty
        // pool and built gates 1-2 from a bare tone (placeholder "ma", and a
        // synthetic cue with no clip to fetch; see audio/inventory.ts). The
        // bundled seed should make an empty pool unreachable now, so this is
        // the assertion of that rather than a second guess at the timing:
        // if there is still nothing to fly, spend the rest of the budget
        // waiting rather than spawning a gate that cannot be repaired
        // afterwards (setWords only reaches gates not yet spawned).
        let pool = resolvedPool(inventoryNow() ?? [], getTier(), mode, proficiency, levelChoice);
        if (pool.length === 0) {
          await warmupWait(() => loadInventory(), { minMs: 0, maxMs: t.warmupMaxMs });
          if (gen !== warmGenRef.current) return;
          pool = resolvedPool(inventoryNow() ?? [], getTier(), mode, proficiency, levelChoice);
        }
        run.setWords(pool);
        run.primeQueue();

        const lead = cuesUseClips ? (run.snapshot().gates[0]?.word ?? null) : null;
        if (!lead) {
          warmingRef.current = false;
          setWarming(false);
          start();
          return;
        }
        // Submit the lead's fetch before anything else below, so it claims
        // the queue's connection first — see prefetch.ts's own "lead gets
        // the road to itself" comment. `loadClip` is idempotent per word, so
        // the `warmupWait(() => loadClip(lead), ...)` call further down just
        // reuses this same in-flight load.
        void loadClip(lead);
        // The prefetch effect planned before the queue existed (deferFill), so
        // its exact tier was empty. Warm the queued gates past the lead here.
        for (const g of run.snapshot().gates.slice(1)) if (g.word) void loadClip(g.word);
        // `warmupWait` never rejects, and `loadClip` swallows its own failures —
        // the worst case here is that we start on the cap with a synthetic cue.
        void warmupWait(() => loadClip(lead), {
          minMs: t.warmupMinMs,
          maxMs: t.warmupMaxMs,
        }).then(() => {
          if (gen !== warmGenRef.current) return; // paused, quit, or torn down
          warmingRef.current = false;
          setWarming(false);
          start();
        });
      });
    };

    resumeRef.current = () => {
      const audio = getMicSession()?.ctx;
      // resume() is called from the overlay's click handler — iOS needs that.
      if (audio && audio.state === "suspended") void audio.resume();
      // Reclaims the frame sink in case another screen (Visualiser) took it
      // over while this run sat paused-and-hidden in the background — see
      // `onFrame`'s comment above. A no-op if nothing else claimed it.
      setFrameSink(onFrame);
      setPaused(false);
      micOpenRef.current = false;
      setMicOpen(false);
      if (finished) return;
      // Only a pause that interrupted the hold resumes back into it. An
      // ordinary mid-run pause goes straight back to the loop — see
      // `pausedWarmingRef`.
      if (pausedWarmingRef.current) {
        pausedWarmingRef.current = false;
        beginWhenWarm();
      } else {
        start();
      }
    };

    /**
     * Ends the run as abandoned (brief 31): out of sight too long, or the page
     * closing. Once only (`finished`, and the watch fires once). The mic is
     * stopped, never re-acquired — unless the Visualiser took over the frame
     * sink while this run sat hidden behind it, in which case the mic is its
     * to keep and to stop.
     */
    const abandon = (idleMs: number) => {
      if (finished) return;
      finished = true;
      running = false;
      cancelAnimationFrame(rafId);
      clearInterval(hudTimer);
      cueTimers.forEach((id) => clearTimeout(id));
      cueTimers.clear();
      warmGenRef.current += 1;
      warmingRef.current = false;
      const snap = started ? run.snapshot() : null;
      if (snap) reportRunEnd(snap, "abandoned", idleMs);
      if (ownsFrameSink(onFrame)) {
        setFrameSink(null);
        stopMic();
      }
      releaseWakeLock();
      onAbandonRef.current?.(snap);
    };
    // Only a host that handles the end (GameApp) gets it; the Lab's dev
    // flights keep today's pause-forever behaviour.
    const away = onAbandonRef.current ? createAwayWatch({ onAbandon: abandon }) : NO_AWAY_WATCH;
    awayRef.current = away;
    // A run that mounts hidden (never today, but cheap to be right about).
    away.setAway(hiddenRef.current || document.visibilityState === "hidden");

    const onVisibility = () => {
      if (document.visibilityState !== "hidden") {
        // Back in view; still away if GameApp is showing another tab over it.
        away.setAway(hiddenRef.current);
        return;
      }
      pause();
      away.setAway(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    // The page is closing (or entering the back/forward cache): end the run
    // now so it is logged. `run_end` goes by beacon, the run log is already
    // in the outbox before the first await (see `postRunLog`).
    const onPageHide = () => away.pageGone();
    window.addEventListener("pagehide", onPageHide);

    // The tutorial holds until the player taps Start; a game run begins now.
    startRef.current = () => {
      const audio = getMicSession()?.ctx;
      // Resumed synchronously, inside the caller's click — iOS grants this
      // nowhere else, and `beginWhenWarm` below awaits (hard rule 4).
      if (audio && audio.state === "suspended") void audio.resume();
      beginWhenWarm();
    };
    // A deliberately started tutorial holds behind its walkthrough's "intro"
    // card — see WalkthroughStep. Every other run starts now: its gesture
    // was the silent-mode gate's OK, which opened the mic and resumed the
    // AudioContext inside that tap (GameApp's `confirmSilentGate`). The
    // calibration flight (autoStart) starts immediately too: its gesture
    // already happened on the calibration screen's "Let's go".
    if (mode !== "tutorial" || autoStart) beginWhenWarm();

    return () => {
      running = false;
      away.finish();
      if (awayRef.current === away) awayRef.current = null;
      // Every way a run ends (game over, quit, restart, leaving) tears this
      // effect down, so this is the one POST per run. keepalive lets it
      // outlive a page navigation. Fire-and-forget; empty for non-Pro.
      void postShapes(run.drainShapes(), { keepalive: true });
      // Cancels an in-flight warm-up: a run torn down mid-hold must not start.
      warmGenRef.current += 1;
      warmingRef.current = false;
      cancelAnimationFrame(rafId);
      clearInterval(hudTimer);
      cueTimers.forEach((id) => clearTimeout(id));
      cueTimers.clear();
      // If we tore down mid-cue (restart, quit) the mic may be released, and
      // the session is a shared singleton the next run inherits — leaving it
      // streamless would make that run deaf. Restore it. A no-op when the run
      // ended via game-over (that path called stopMic, so there is no session)
      // or when the stream is already live.
      // Never for an abandoned run: its mic was stopped on purpose (brief 31).
      const micSession = getMicSession();
      if (micSession && !micSession.hasStream() && !away.abandoned()) {
        void acquireMicStream();
      }
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      releaseWakeLock();
      if (ownsFrameSink(onFrame)) setFrameSink(null);
      runRef.current = null;
    };
    // reportGates/reportRunEnd are stable (useCallback with no changing deps),
    // so listing them cannot rebuild the run mid-play. runGen is the one
    // dependency here that changes without anything else changing — see
    // `restart()` above. canvasHeight is deliberately absent — see
    // canvasHeightRef above; canvasWidth stays, since gate/corridor
    // positions genuinely are computed from it (game/run.ts).
  }, [
    mode,
    autoStart,
    settings,
    canvasWidth,
    singleWord,
    runGen,
    reportGates,
    reportRunEnd,
    // Stable for the life of the screen (a lazy useState), so it never rebuilds a run.
    mic,
  ]);

  /**
   * Seed the clip cache for this run, in priority order.
   *
   * The Run's own look-ahead (two gates, in the HUD timer above) is what
   * guarantees the *next* cue, but it only starts on the first HUD tick — by
   * which time an unordered bulk prefetch has already taken all four
   * connection slots, which is why the first gate of every run used to cue as
   * a synthetic sweep. So this runs the same two tiers in one ordered list
   * (`planPrefetch`): the gates already queued first, then a mode-scoped,
   * `prefetchWordsPerTone`-capped bet on what a later gate might pick. The HUD
   * tick takes the exact tier over from here as the queue advances.
   *
   * Deliberately its own effect rather than a line in the run-owning effect
   * above: `tier` resolves asynchronously, and adding it to that effect's
   * dependencies would tear down and rebuild a live Run the moment the tier
   * answer landed.
   *
   * Filtered by tier so a guest never prefetches a pro word the Worker would
   * 403 — a cached failure for a word they might legitimately get later.
   * Fire-and-forget by definition; nothing here can delay a run.
   */
  useEffect(() => {
    // Every mode that cues a clip gets the EXACT tier — `tutorial` (which is
    // also the calibration flight) and `single` included. They used to be
    // excluded by `scored`, which left them relying solely on the HUD tick at
    // HUD_HZ = 4: up to 250ms before the first fetch even starts, then the
    // full /token round trip, on a flight of at most four fixed gates that has
    // no reason to be cold. Widening the gate does NOT widen the speculative
    // tier — `planPrefetch` still returns [] for both modes, so calibration
    // can never acquire a catalog-wide pool.
    if (!cuesUseClips) return;
    // Cancels this effect's speculation when the run is torn down or the tier
    // resolves and re-plans. Only work that has NOT started is dropped, so an
    // in-flight clip still lands in the cache — what this prevents is a quit
    // run's 20-odd remaining bets spending the rate budget the next screen
    // needs (see audio/clipQueue.ts).
    const controller = new AbortController();
    const start = (all: Word[]): void => {
      // The Run is built (and its queue filled) by the run-owning effect
      // above, which React runs first on mount because it is DECLARED first —
      // that declaration order is load-bearing, and moving this effect above
      // it would put the speculative tier back in front of the first gate.
      // It is not left resting on that alone: a null here (an empty ref, or a
      // `deferFill` run whose queue hasn't been primed yet — see run.ts) plans
      // *nothing* rather than falling back to the pool, so the worst case is
      // the HUD tick's own look-ahead, never the bulk-first inversion. Treating
      // an empty gates array as `null` here (rather than as an empty exact
      // tier) matters: a run built with `deferFill` has no gates yet at the
      // moment this effect first runs, and computing `exactCount: 0` from that
      // would silently promote a speculative word into the "now" lane instead
      // of skipping the plan.
      const gates = runRef.current?.snapshot().gates ?? [];
      const queued = gates.length > 0 ? gates.map((g) => g.word) : null;
      const plan = planPrefetchTiers({
        mode,
        drillTone,
        pairCombo,
        wordMix,
        queued,
        // The run's own style, so the speculative tier warms the clips this
        // run can actually draw (and under the right cache key).
        pool: resolvedPool(all, tier, mode, proficiency, levelChoice, runRef.current?.speechStyle),
        perTone: tuning().prefetchWordsPerTone,
      });
      prefetchPool(plan.words, {
        exactCount: plan.exactCount,
        signal: controller.signal,
      });
    };
    const now = inventoryNow();
    if (now) start(now);
    else void loadInventory().then(start, () => undefined);
    return () => controller.abort();
  }, [cuesUseClips, mode, drillTone, pairCombo, wordMix, tier, runGen, proficiency, levelChoice]);

  /**
   * Re-narrow a live run's word pool once the tier answer lands.
   *
   * The Run is built from `getTier()`'s synchronous store read, which on the
   * very first run after a cold load is still the "guest" default. This pushes
   * the resolved pool into the existing Run through the same `setWords` seam a
   * late inventory fetch uses — gates already spawned keep the corridor they
   * were built with, and nothing is torn down. Deliberately *not* a dependency
   * of the run-owning effect above, which would rebuild the run instead.
   *
   * The pool can move either way. Cold-load resolution widens it (the store's
   * default is `"guest"`, the narrowest tier); a mid-run sign-out narrows it
   * (`onAuthStateChange` refreshes the tier, pro → guest). Both are safe for
   * the same reason: `setWords` only feeds `pickWord`, which is consulted for
   * a gate not yet spawned. A gate already on screen or in flight keeps the
   * word and corridor it was built with either way.
   */
  useEffect(() => {
    const run = runRef.current;
    if (!run) return;
    const now = inventoryNow();
    if (now) run.setWords(resolvedPool(now, tier, mode, proficiency, levelChoice));
    // The theme was picked from the same early "guest" read; re-pick it, or
    // an account's first run after a cold load draws Paper.
    refreshThemePreference({ tier, level: levelFor(playerXp()).level });
  }, [tier, runGen, mode, proficiency, levelChoice]);

  /**
   * The same repair, for the other thing that can move the pool under a live
   * run: the resolved speaker. Switching voice in Settings replaces the
   * catalog, and that has to reach a run that is still alive behind this
   * screen — through `setWords`, for exactly the reasons above, never by
   * rebuilding the Run.
   */
  useEffect(
    () =>
      subscribeInventory((words) => {
        runRef.current?.setWords(resolvedPool(words, getTier(), mode, proficiency, levelChoice));
      }),
    [mode, proficiency, levelChoice],
  );

  /**
   * GameApp showing another nav tab over this run counts as away (brief 31),
   * the same as the page being hidden. Coming back in time just disarms it;
   * the player resumes from the pause menu as before.
   */
  useEffect(() => {
    awayRef.current?.setAway(!!hidden || document.visibilityState === "hidden");
  }, [hidden, runGen]);

  return (
    <div className="screen game-screen" style={hidden ? { display: "none" } : undefined}>
      <div
        className="stage game-stage"
        style={{ width: canvasWidth, height: canvasHeight }}
      >
        <canvas ref={canvasRef} width={canvasWidth} height={canvasHeight} />

        <MicStatusBanner />

        <GameHud
          hud={hud}
          flash={flash}
          mode={mode}
          scored={scored}
          showTranslation={showTranslation}
          showPinyin={showPinyin}
          showToneMarks={showToneMarks}
          showPause={walkthroughStep === null && !paused && !warming}
          onPause={() => pauseRef.current(false)}
          mic={onCheckVoice ? mic : undefined}
          onMic={() => pauseRef.current(false, true)}
        />

        {/* The warm-up hold. Honest about what it is waiting for, and short:
            `tuning().warmupMinMs` on a warm cache, `warmupMaxMs` at worst.
            No button — there is nothing for the player to decide, and the
            run starts itself. See `beginWhenWarm`. */}
        {warming && (
          <div
            className={`overlay warming${loadReduceMotion() ? " warming--still" : ""}`}
          >
            <p>Getting the audio ready…</p>
            <div className="warming-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          </div>
        )}

        {/* The tutorial's guided walkthrough — four cards around gate 1,
            each pausing the world (not the pause menu) until dismissed.
            See WalkthroughStep and the run-owning effect's tick(). */}
        {walkthroughStep === "intro" && (
          <div className="overlay tutorial-card">
            <JumpingPip size={96} className="walkthrough-pip" />
            <h3>Meet Flappy</h3>
            <p>Hey, I'm Flappy! I'll help you get the hang of the Mandarin tones.</p>
            <p className="note">
              This run isn't scored, it's just for you to get a feel for it.
            </p>
            <button
              className="primary"
              onClick={() => {
                // Starts the run loop directly — this is the only pre-start
                // card. "listen" is not chained after it: it's shown later,
                // mid-run, the moment gate 1's demo cue actually fires (see
                // tick()'s Trigger B). Chaining it here duplicated the card
                // (once here, once for real) and left the real one's Continue
                // with nothing to do.
                setWalkthroughStep(null);
                startRef.current();
              }}
            >
              Continue
            </button>
          </div>
        )}

        {/* Covers both "listen" and "your turn" in one card, dismissed once
            — see the trigger comment above for why there's no second freeze
            partway through the demo/approach anymore: it was spending part
            of the gate's fixed reaction runway on reading a card instead of
            flying. The existing (unmodified) `phase-banner your-turn` cues
            the player once the approach actually starts, same as any gate. */}
        {walkthroughStep === "listen" && (
          <div className="overlay tutorial-card">
            <JumpingPip size={96} className="walkthrough-pip" />
            <h3>First, listen</h3>
            <p>
              Listen to the demo, then copy the tone. Your voice controls the bird's flight. Try not to touch the walls!
            </p>
            <button
              className="primary"
              onClick={() => {
                // The run is already ticking (that's how this card got
                // triggered) — unfreeze, on a short delay so the demo
                // doesn't fire in the same instant as the tap, which read as
                // instant/jarring rather than a deliberate beat. The elapsed
                // real time (card display + this delay) is accumulated right
                // when ticking actually resumes, not at click time — see
                // frozenAccumMsRef's comment.
                setWalkthroughStep(null);
                window.setTimeout(() => {
                  frozenAccumMsRef.current += performance.now() - freezeStartedAtRef.current;
                  frozenRef.current = false;
                }, WALKTHROUGH_DEMO_DELAY_MS);
              }}
            >
              Continue
            </button>
          </div>
        )}

        {walkthroughStep === "menu" && (
          <div className="overlay tutorial-card">
            <JumpingPip size={96} className="walkthrough-pip" />
            <h3>Nice!</h3>
            <p>
              You can always pause to check the menu or adjust settings.
              Take a look here. Good luck!
            </p>
            <button
              className="primary"
              onClick={() => {
                frozenAccumMsRef.current += performance.now() - freezeStartedAtRef.current;
                frozenRef.current = false;
                setWalkthroughStep(null);
                pauseRef.current(false);
              }}
            >
              Show me
            </button>
          </div>
        )}

        {/* The pause menu, merged with what used to be a second "Game
            options" screen behind a reveal button — see PauseMenu.tsx.
            Deliberately not dismissable by tapping the backdrop: there are
            controls under here now, and a mis-tap that drops you back into a
            moving corridor is worse than one more tap.

            `!hidden` matters: GameApp's onNavigate calls pause() (setting
            `paused` true) and switches `screen` away in the same handler,
            but nothing guarantees those two updates paint in the same
            frame — without this the overlay could flash visible for a
            frame while the tab switch is still landing. */}
        {paused && !hidden && (
          <div className="overlay pause-menu">
            <PauseMenu
              mode={mode}
              score={hud?.score ?? 0}
              runNumber={scored ? runIndex : null}
              stats={scored ? (hud?.stats ?? null) : null}
              settingsOpen={optionsOpen}
              onToggleSettings={() => setOptionsOpen((open) => !open)}
              onResume={() => resumeRef.current()}
              onRestart={restart}
              onQuit={exitRun(onQuit)}
              micCard={
                micOpen && onCheckVoice ? (
                  <MicCard meter={mic} screen="game" onCheckVoice={exitRun(onCheckVoice)} />
                ) : null
              }
              onCueStyle={(style) => runRef.current?.setCueStyle(style)}
              onShowTranslation={setShowTranslation}
              onShowPinyin={setShowPinyin}
              onShowToneMarks={setShowToneMarks}
            />
          </div>
        )}
      </div>
    </div>
  );
});
