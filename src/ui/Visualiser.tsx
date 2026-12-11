import { useEffect, useMemo, useRef, useState } from "react";
import { toneName } from "../site/toneNames.ts";
import { track } from "../analytics/client.ts";
import type { VisualiserTab } from "../analytics/session.ts";
import { inventoryNow, loadInventory, subscribeInventory } from "../audio/inventory.ts";
import { MicError } from "../audio/mic.ts";
import {
  ensurePlaybackCtx,
  isCueAudible,
  loadClip,
  playToneCue,
} from "../audio/reference.ts";
import { isChromeIOS, isIOS } from "../audio/platform.ts";
import {
  acquireMicStream,
  ensureMic,
  getMicSession,
  MicCancelled,
  releaseMicStream,
  setFrameSink,
  stopMic,
} from "../audio/session.ts";
import { acquireWakeLock, releaseWakeLock } from "../audio/wakeLock.ts";
import { VisualiserCore } from "../game/visualiserCore.ts";
import type { Tone } from "../game/gates.ts";
import {
  effectiveSpeechStyle,
  loadCorridorWidth,
  loadShowVisBand,
  saveShowVisBand,
  type CalibrationSettings,
} from "../game/settings.ts";
import { type ToneClassification } from "../game/toneClassifier.ts";
import { classifyToneV2 } from "../game/toneClassifierV2.ts";
import { spokenTones } from "../game/sandhi.ts";
import { tierLimits, type Tier, type TocflLevel } from "../game/tiers.ts";
import { tuning } from "../game/tuning.ts";
import { referenceFromWord, toneAccuracyDetail } from "../game/toneAccuracy.ts";
import { judgedZones, readTry } from "../game/coach.ts";
import { savePractised } from "../game/coachStore.ts";
import { tryLine, zoneLabel, zoneSpan, shapeChip, shapeLine } from "../game/coachCopy.ts";
import {
  CoachPractisePanel,
  EMPTY_PRACTISE,
  TRIES_TO_DONE,
  type CoachPlan,
  type PractiseState,
} from "./CoachPractise.tsx";
import type { SpeechStyle, Word } from "../game/words.ts";
import {
  availableToneCombos,
  toneComboKey,
  wordsOfCombo,
  wordsOfTone,
} from "../game/words.ts";
import { sessionNoiseFor, startingNoiseFloor } from "../game/sessionNoise.ts";
import { MicMeter, peakOf } from "../game/micMeter.ts";
import { MicCard, MicChip } from "./MicChip.tsx";
import { makeVisualiserSink } from "../game/visualiserSink.ts";
import { logFrameGap } from "../dev/frameGaps.ts";
import { stretchPairsOn } from "../dev/stretchPairs.ts";
import { scaleForDpr } from "../render/canvas.ts";
import { drawVisualiser } from "../render/visualiser.ts";
import { readAttempt, readContourSyllables, type FreeAttempt } from "../game/freeAttempts.ts";
import { AttemptThumbs, MobileAttemptThumb } from "./AttemptThumbs.tsx";
import { micErrorCopy } from "./micErrors.ts";
import type { ArrivalTarget } from "./toolEntry.ts";
import { playsInTool } from "./toolPlayable.ts";
import { SPEECH_STYLE_LABEL } from "./speechStyleLabel.ts";
import {
  visualiserComboCount,
  levelToAdd,
  type PracticeTarget,
  visualiserListWords,
  visualiserPairWords,
  visualiserToneCount,
} from "../game/poolCounts.ts";
import {
  ChevronIcon,
  MicrophoneIcon,
  MicrophoneSlashIcon,
  TargetBandIcon,
  ToneMarkIcon,
  TonesGridIcon,
  TONE_SHORT_LABEL,
  type ToneOrNeutral,
  SpeakerSlashIcon,
} from "./toneIcons.tsx";

/**
 * How much time the panel spans. Long enough for a citation syllable and a
 * breath. Exported for the dev Lab's tone-pair exploration
 * (`src/dev/TonePairs.tsx`), which reuses `drawVisualiser` directly to render
 * a tone-pair fixture on identical axes for comparison.
 */
export const SPAN_MS = 1600;
/** Free-mode attempts kept as thumbnails. */
const MAX_FREE_ATTEMPTS = 3;
/** Coach practise words when the plan brings none (Pro "fix next" on an unflown tone). */
const COACH_FALLBACK_WORDS = 3;

/** How long the "wrong tone" toast stays up — matches .mismatch-toast's own fade (App.css). */
const WRONG_TOAST_MS = 1200;

const TONES: Tone[] = [1, 2, 3, 4];

/**
 * How long a tapped word waits for its clip before it plays the synthetic
 * sweep instead. Long enough for a cold fetch (~1.4s), short enough that a
 * dead network still answers the tap.
 */
const CLIP_WAIT_MS = 2500;

/** Brief 52: how long a tool arrival sees its word before it plays once. */
const ARRIVAL_CUE_DELAY_MS = 2000;

interface WordStats {
  attempts: number;
  sumAccuracy: number;
}

/** Colour tier for the accuracy readout — the same 85%/60% cut points the game's own perfect/good/ok outcomes use. */
function accuracyTier(value: number): "good" | "ok" | "bad" {
  return value >= 0.85 ? "good" : value >= 0.6 ? "ok" : "bad";
}

/**
 * Colour tier for the standalone recognizer's readout.
 *
 * `recognized` never looks at the practice target (see `recognizedReadout`'s
 * own comment) — it answers "what did this shape resemble", full stop. But
 * when the player *has* picked a tone to practice, the readout is the
 * fastest way to see whether what they just said actually was that tone, so
 * it has to read as right/wrong against that target rather than as a
 * confidence gauge: practicing Tone 2 and producing a confident Tone 1
 * should show red, not green, no matter how clearly it read as a T1.
 * Confidence-based tiering only applies in free play, where there is no
 * target to be right or wrong against.
 */
function recognizedTier(
  target: Tone | null,
  recognized: ToneClassification,
): "good" | "ok" | "bad" {
  if (recognized.tone === "none") return "bad";
  if (target !== null) return recognized.tone === target ? "good" : "bad";
  return accuracyTier(recognized.confidence);
}

/**
 * The level a tier's picker should land on: TOCFL 1 when that tier has it,
 * else its lowest allowed level, else `null` for a tier with no level choice
 * at all (guest). Written as "prefer 1, else the lowest" rather than hardcoding
 * 1 so a future tier whose access starts higher still gets a sane default
 * instead of a level it cannot open.
 */
function defaultLevels(levels: TocflLevel[] | null): TocflLevel[] {
  if (levels === null || levels.length === 0) return [];
  return [levels.includes(1) ? 1 : [...levels].sort((a, b) => a - b)[0]];
}

/**
 * Brief 53: the public tool page (/tools/tone-visualizer) mounts this same
 * screen. It shows what a free account sees (the free tier's lists, read,
 * never changed), but only the first word on screen plays its sound; any
 * other word selects and draws its shape, and a note links to signup.
 */
export interface ToolMode {
  /** The locked-sound note's link: signup, or the app for a signed-in browser. */
  cta: { href: string; label: string; onClick?: () => void };
  /** A finished attempt, on the target on screen ("3", "3-3", "free"). */
  onAttempt?: (targetId: string) => void;
  /** A tap on a word whose sound is locked here. */
  onLockedSound?: () => void;
  /** The tone or pair on screen changed ("3", "3-3"); null for the Free tab. */
  onTarget?: (id: string | null) => void;
}

/** "3", "3-3" or "free": the target on screen, as the tool names it. */
function targetKey(tone: Tone | null, combo: Tone[] | null): string {
  return combo !== null ? combo.join("-") : tone !== null ? String(tone) : "free";
}

interface Props {
  settings: CalibrationSettings;
  /** The account's tier (GameApp's `useTier()`). Tool mode reads the free tier instead. */
  tier: Tier;
  /** Brief 53: the public tool page's limited mode. Absent in the app. */
  tool?: ToolMode;
  canvasWidth: number;
  canvasHeight: number;
  /** Called when a guest taps a locked tone row/pill or a locked word chip. */
  onLocked?: (feature: string) => void;
  /**
   * Brief 52: the tone or pair the tone visualizer tool's signup link asked
   * for. Picked once, as soon as the tier is known; its example word is
   * selected too when the player's list holds it.
   */
  arrival?: ArrivalTarget | null;
  /** Called once `arrival` has been picked, so the host can forget it. */
  onArrivalUsed?: () => void;
  /** The one game link a tool arrival gets, after its first attempt. */
  onFlyIt?: () => void;
  /** Brief 57: "Check my voice" on the mic sheet, into calibration. Absent: no mic chip. */
  onCheckVoice?: () => void;
  /** Brief 59: the coach's practise plan. Absent: the plain visualiser, as before. */
  coachPlan?: CoachPlan | null;
  /** Brief 59, dev shots only: the practise state to open on. */
  coachInitial?: PractiseState | null;
  /** Brief 59: "Play a tone-N drill" at the end of practise. */
  onCoachDrill?: (tone: CoachPlan["tone"]) => void;
  /** Brief 59: leave practise, stay in the plain visualiser. */
  onCoachExit?: () => void;
  /** Brief 59: what opened this visit (`visualiser_session.source`). */
  source?: "coach" | "nav" | "gameover";
}

/**
 * The tone visualiser: the game's screen with the game taken out.
 *
 * No gates, no scrolling, no score — just the Chao grid, the target shape, and
 * your own contour drawn on a stationary time axis so the two can be compared.
 * It exists because the game asks you to produce a tone *and* hit a moving
 * corridor at the same time, and when that fails there is no way to tell which
 * half went wrong. Here there is only one half.
 */
export function Visualiser({
  settings,
  tier: accountTier,
  tool,
  canvasWidth,
  canvasHeight,
  onLocked,
  arrival = null,
  onArrivalUsed,
  onFlyIt,
  onCheckVoice,
  coachPlan = null,
  coachInitial = null,
  onCoachDrill,
  onCoachExit,
  source,
}: Props) {
  /** Brief 57: the mic chip's reading, fed from the frame sink. Mutable, read by the chip's rAF (hard rule 1). */
  const [mic] = useState(() => new MicMeter());
  const [micSheet, setMicSheet] = useState(false);
  // Tool mode shows the free tier's lists whatever the browser holds: the
  // page never reads the account (brief 53).
  const tier: Tier = tool ? "free" : accountTier;
  const limits = tierLimits()[tier];
  const toolRef = useRef(tool);
  useEffect(() => {
    toolRef.current = tool;
  });
  /** Tool mode: a locked word was tapped, so the note stands out. */
  const [soundLocked, setSoundLocked] = useState(false);
  // The recording style the visualiser plays, draws and scores in (spec
  // decision 9). A guest is always textbook. Words with no natural take drop
  // out of the rail, as they do from a natural run's pool.
  //
  // The toggle on this screen overrides it for this visit only: it is never
  // written to settings, so leaving the visualiser restores the saved choice.
  // A guest cannot switch (always Standard), same as in Settings.
  const [styleOverride, setStyleOverride] = useState<SpeechStyle | null>(null);
  const speechStyle: SpeechStyle =
    tier === "guest" ? "textbook" : (styleOverride ?? effectiveSpeechStyle(tier));
  const speechStyleRef = useRef(speechStyle);
  speechStyleRef.current = speechStyle;
  /** The style before this visit's toggle — `visualiser_session.startStyle`. */
  const baseStyleRef = useRef<SpeechStyle>(speechStyle);
  baseStyleRef.current = tier === "guest" ? "textbook" : effectiveSpeechStyle(tier);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  /**
   * Measured size of the `.stage` box, which CSS now stretches to fill
   * whatever room the frame actually has (mobile: full height between the
   * nav and the bottom bar; desktop: capped at 420px wide, same as before).
   * Falls back to the `canvasWidth`/`canvasHeight` props until the first
   * observation lands, so first paint isn't 0x0.
   */
  const [measured, setMeasured] = useState<{ w: number; h: number } | null>(null);
  const canvasW = measured?.w ?? canvasWidth;
  const canvasH = measured?.h ?? canvasHeight;
  const [tone, setTone] = useState<Tone | null>(null);
  /**
   * The tone pair being practised, e.g. [3, 2]. Exclusive with `tone`: picking
   * one clears the other.
   */
  const [combo, setCombo] = useState<Tone[] | null>(null);
  const [words, setWords] = useState<Word[]>(() => inventoryNow() ?? []);
  const [selectedWord, setSelectedWord] = useState<Word | null>(null);
  /** Brief 59: progress through the coach's practise words. */
  const [practise, setPractise] = useState<PractiseState>(coachInitial ?? EMPTY_PRACTISE);
  const practiseRef = useRef(practise);
  practiseRef.current = practise;
  const coachPlanRef = useRef(coachPlan);
  coachPlanRef.current = coachPlan;
  const [paused, setPaused] = useState(false);
  /** Mobile only — the collapsed tone-mark icon opens this to pick a tone. */
  const [tonePopoverOpen, setTonePopoverOpen] = useState(false);
  const [popoverTab, setPopoverTab] = useState<VisualiserTab>("free");
  const freeRef = useRef(true);
  freeRef.current = popoverTab === "free";
  /**
   * Desktop only: once a tone or pair is picked, its tab's grid folds away so
   * the word list below gets the room. Tapping the tab again unfolds it. (The
   * mobile popover closes on a pick instead, so it always opens unfolded.)
   */
  const [pickerFolded, setPickerFolded] = useState(false);
  /**
   * The visualiser only ever practices single-syllable words, so it reads
   * `beginner`'s access — a guest's is always `null` (no picker; the
   * existing `wordsPerTone: 0` cap already empties the practice list, this
   * just avoids offering a choice that changes nothing for guest).
   *
   * Defaults to a real level (TOCFL 1) for any tier that HAS a level choice,
   * rather than to `null`. `null` means "no list scoping", which resolves to
   * every level the tier allows at once — a reasonable neutral state, but not
   * a useful landing state for a practice screen: the player arrives with the
   * whole catalog shuffled together and nothing indicating the lists exist.
   * Several lists can be selected at once; their words are unioned. An empty
   * selection (every row toggled off) falls back to every level the tier
   * allows, the old `null` state.
   */
  /**
   * A tapped tone or pair with no words in the selected lists: shows a hint
   * and a one-tap "Add TOCFL N" instead of an empty word rail.
   */
  const [emptyTarget, setEmptyTarget] = useState<PracticeTarget | null>(null);
  const [selectedLevels, setSelectedLevels] = useState<TocflLevel[]>(
    () => defaultLevels(tierLimits()[tier].beginner.levels),
  );
  /**
   * Whether the default above has been applied for a tier whose levels were
   * actually known.
   *
   * `tier` resolves asynchronously and the store's default is `"guest"`, whose
   * `levels` is `null` — so on a cold load the initializer above legitimately
   * answers `null` and the real answer arrives a moment later. This applies it
   * once, when levels first exist, and never again, so a player who
   * deliberately cleared the selection does not have it re-imposed on the next
   * render or a later tier refresh.
   */
  const leveledRef = useRef(false);
  useEffect(() => {
    if (leveledRef.current) return;
    const levels = limits.beginner.levels;
    if (levels === null) return;
    leveledRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- default levels, set once (guarded by leveledRef)
    setSelectedLevels(defaultLevels(levels));
  }, [limits.beginner.levels]);
  /**
   * Mirrors `wordStatsRef` into React state so the accuracy readout — now a
   * real DOM element, not canvas-drawn — can render it. Only set once per
   * finished attempt (inside the tick loop below), never per frame.
   */
  const [accuracyDisplay, setAccuracyDisplay] = useState<{
    value: number;
    attempts: number;
  } | null>(null);
  /** Read by the rAF loop, which must not re-run when the tone changes. */
  const toneRef = useRef<Tone | null>(null);
  toneRef.current = tone;
  const comboRef = useRef<Tone[] | null>(null);
  useEffect(() => {
    comboRef.current = combo;
  }, [combo]);
  const wordRef = useRef<Word | null>(null);
  wordRef.current = selectedWord;
  /** The per-frame core shared with the public tone checker. */
  const coreRef = useRef<VisualiserCore | null>(null);
  /**
   * The target band (brief 47), on unless the player hid it. A ref for the
   * tick loop (toggling must not re-run the frame effect), state for the button.
   */
  const [showBand, setShowBand] = useState(loadShowVisBand);
  const showBandRef = useRef(showBand);
  const toggleBand = () => {
    const next = !showBandRef.current;
    showBandRef.current = next;
    setShowBand(next);
    saveShowVisBand(next);
  };
  /** Keys the room measurement when no mic session object exists (tests, odd paths). */
  const noiseOwnerRef = useRef<object>({});
  /** Free tab's last few attempts, shown as thumbnails on desktop. */
  const [freeAttempts, setFreeAttempts] = useState<FreeAttempt[]>([]);
  /** Which thumbnail drives the Tone card; a new attempt selects itself. */
  const [selectedAttemptId, setSelectedAttemptId] = useState<number | null>(null);
  const nextAttemptIdRef = useRef(1);
  /** Tone-pairs mode: the latest attempt read one syllable at a time. */
  const [pairSyllables, setPairSyllables] = useState<FreeAttempt["syllables"] | null>(null);
  const resumeRef = useRef<() => void>(() => {});
  /** Pending timers for the iOS loud-cue dance, cleared on unmount. */
  const cueTimersRef = useRef<Set<number>>(new Set());
  /** Combined accuracy for the current word — reset on word change or Clear. */
  const wordStatsRef = useRef<WordStats>({ attempts: 0, sumAccuracy: 0 });
  /**
   * The standalone recognizer's read of the last finished attempt —
   * deliberately independent of `word`/`tone`: it runs off the same
   * `finished()` array the accuracy scoring does, but never looks at what
   * the "target" was. See `classifyTone` in `src/game/toneClassifier.ts`.
   */
  const [recognized, setRecognized] = useState<ToneClassification | null>(null);
  /**
   * Session-summary accounting for the gameplay-tier `visualiser_session`
   * event, flushed on unmount (see the mount/unmount effect below). Refs, not
   * state — nothing here should trigger a re-render.
   */
  const sessionStartRef = useRef<number | null>(null);
  const sessionAttemptsRef = useRef(0);
  const sessionTonesRef = useRef<Set<Tone>>(new Set());
  const sessionWordSelectedRef = useRef(false);
  const sessionTabsRef = useRef<Set<VisualiserTab>>(new Set());
  const sessionCombosRef = useRef<Set<string>>(new Set());
  const sessionPairAttemptsRef = useRef(0);
  const sessionWordTapsRef = useRef(0);
  const sessionStyleTogglesRef = useRef(0);
  const sessionLevelsChangedRef = useRef(false);
  /** Mirrors `selectedLevels` for the unmount flush. */
  const sessionLevelsRef = useRef<number[]>([]);
  sessionLevelsRef.current = selectedLevels;
  /** Brief 52: the tool's tone or pair this visit opened on (`visualiser_session.arrivalTarget`). */
  const arrivalIdRef = useRef<string | null>(null);
  /** Its example word's hanzi, selected once it shows in the list. */
  const arrivalWordRef = useRef<string | null>(null);
  /** The arrival's one autoplay of its word, cleared on unmount. */
  const arrivalCueTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (arrivalCueTimerRef.current !== null) clearTimeout(arrivalCueTimerRef.current);
    },
    [],
  );
  /** A tool arrival made its first attempt: the game link shows. */
  const [arrivalTried, setArrivalTried] = useState(false);
  const noteAttempt = () => {
    if (arrivalIdRef.current !== null) setArrivalTried(true);
    toolRef.current?.onAttempt?.(targetKey(toneRef.current, comboRef.current));
  };
  const sourceRef = useRef(source);
  useEffect(() => {
    sessionStartRef.current = performance.now();
    return () => {
      // The tool page reports its own `tool_used` / `tool_summary` instead.
      if (toolRef.current) return;
      const started = sessionStartRef.current ?? performance.now();
      track({
        type: "visualiser_session",
        toneCount: sessionTonesRef.current.size,
        wordSelected: sessionWordSelectedRef.current,
        durationMs: Math.round(performance.now() - started),
        attempts: sessionAttemptsRef.current,
        speechStyle: speechStyleRef.current,
        startStyle: baseStyleRef.current,
        tabsUsed: [...sessionTabsRef.current],
        pairCombos: sessionCombosRef.current.size,
        pairAttempts: sessionPairAttemptsRef.current,
        wordTaps: sessionWordTapsRef.current,
        styleToggles: sessionStyleTogglesRef.current,
        levels: sessionLevelsRef.current,
        levelsChanged: sessionLevelsChangedRef.current,
        ...(arrivalIdRef.current !== null ? { arrivalTarget: arrivalIdRef.current } : {}),
        ...(sourceRef.current ? { source: sourceRef.current } : {}),
      });
    };
  }, []);
  /**
   * Bumped on every wrong-tone attempt — used as the recognized-tone card's
   * `key`, so React remounts it and its CSS shake animation restarts, the
   * same brief jolt the game gives the bird on a wall collision (see
   * `SHAKE_MS`/`SHAKE_PX` in `render/world.ts`).
   */
  const [shakeSeq, setShakeSeq] = useState(0);
  /**
   * Set (to a fresh value, not just `true`) on every wrong attempt and
   * cleared after `WRONG_TOAST_MS` — the "wrong tone" toast's own mount
   * key, so two wrong attempts in a row each get their own fade-in rather
   * than the second being a no-op update to an already-true boolean.
   * Mirrors Game.tsx's `flash`/`TOAST_MS` pattern.
   */
  const [wrongToast, setWrongToast] = useState<number | null>(null);
  useEffect(() => {
    if (wrongToast === null) return;
    const id = setTimeout(() => setWrongToast(null), WRONG_TOAST_MS);
    return () => clearTimeout(id);
  }, [wrongToast]);
  /**
   * A real cut, not a soft ignore-the-frames mute: muting calls `stopMic()`,
   * which tears down the `MediaStream`/`AudioContext` and turns off the
   * OS-level mic indicator — the point, for a noisy-room toggle. Unmuting
   * calls `ensureMic()` again from this same click, which is its own gesture
   * (iOS Safari's requirement), so no separate "enable mic" flow is needed.
   */
  const [muted, setMuted] = useState(false);
  const [muteBusy, setMuteBusy] = useState(false);
  const [muteError, setMuteError] = useState<string | null>(null);
  /**
   * The main effect's own frame-sink callback, so `toggleMute` can
   * re-install it after `ensureMic()` reopens a session — `stopMic()` clears
   * the sink at the session-module level (see `src/audio/session.ts`), and
   * that must not restart the whole effect (it would drop the trail/recorder
   * and reset the wake lock/rAF loop for no reason).
   */
  const frameSinkRef = useRef<((frame: Float32Array, sampleRate: number) => void) | null>(null);

  const toggleMute = async () => {
    if (muteBusy) return;
    if (!muted) {
      stopMic();
      setMuted(true);
      return;
    }
    setMuteBusy(true);
    setMuteError(null);
    try {
      void ensurePlaybackCtx(); // resume cue-playback ctx in-gesture (reference.ts)
      await ensureMic("app-visualiser");
      setFrameSink(frameSinkRef.current);
      setMuted(false);
    } catch (err) {
      if (!(err instanceof MicCancelled)) {
        setMuteError(micErrorCopy(err instanceof MicError ? err.kind : "unknown"));
      }
    } finally {
      setMuteBusy(false);
    }
  };

  /**
   * Clears both the trail and the running accuracy. Used whenever the word
   * actually changes: leaving the old word's trail in `recorder` would leave
   * its already-finished attempts in the core, which the tick
   * loop would then score against the *new* word's shape the moment
   * core forgets which attempt it last reported.
   */
  const resetAttempts = () => {
    coreRef.current?.clear();
    setFreeAttempts([]);
    setSelectedAttemptId(null);
    setPairSyllables(null);
    wordStatsRef.current = { attempts: 0, sumAccuracy: 0 };
    setAccuracyDisplay(null);
    setRecognized(null);
  };

  /**
   * Follow the live inventory, rather than fetching once if it happens to be
   * empty.
   *
   * `inventoryNow()` is now seeded synchronously from the bundled fallback
   * (see `audio/inventory.ts`), so it is never empty — and the old
   * `if (words.length > 0) return` guard would therefore have stopped this
   * screen from ever picking up the live catalog. Subscribing is the shape
   * `Settings.tsx` already uses, and it also means a mid-session voice switch
   * reaches the word rail.
   */
  useEffect(() => {
    const off = subscribeInventory(setWords);
    void loadInventory();
    return off;
  }, []);

  /**
   * The active TOCFL level narrows the practice pool BEFORE the per-tone
   * count cap — a separate gate from `wordsPerTone` (below), same
   * relationship `min_tier`/`wordsPerTone` already have: this decides which
   * words are even in play, the count decides how many of them. Guest's
   * `beginner.levels` is always `null` (no list scoping — its `wordsPerTone:
   * 0` already empties the list regardless), so this is a no-op for guest.
   */
  // Memoized, not recomputed inline: this array is the preload effect's
  // dependency, and a fresh identity every render made that effect re-run on
  // every render — harmless only because `loadClip` dedupes, and actively
  // wrong once the effect owns an AbortController it would tear down each time.
  /** Brief 59: the practise plan's words, resolved from the catalog, in plan order. */
  const coachWords = useMemo(() => {
    if (!coachPlan) return [];
    const style = speechStyle;
    const pick = (id: string) =>
      words.find((w) => w.id === id && (w.clipStyle ?? "textbook") === style) ?? words.find((w) => w.id === id);
    const planned = coachPlan.wordIds.map(pick).filter((w): w is Word => !!w && w.syllables === 1);
    if (planned.length > 0) return planned;
    // No words from a run (Pro "fix next" on a tone the last run did not fly):
    // the first catalog words of that tone, so practise never opens empty.
    const seen = new Set<string>();
    const fallback: Word[] = [];
    for (const w of words) {
      if (w.syllables !== 1 || w.tone !== coachPlan.tone || seen.has(w.id)) continue;
      if ((w.clipStyle ?? "textbook") !== style && words.some((o) => o.id === w.id && (o.clipStyle ?? "textbook") === style)) continue;
      seen.add(w.id);
      fallback.push(w);
      if (fallback.length >= COACH_FALLBACK_WORDS) break;
    }
    return fallback;
  }, [coachPlan, words, speechStyle]);
  const coachWordsRef = useRef(coachWords);
  coachWordsRef.current = coachWords;
  /**
   * Open on the plan once: the "By tone" tab on the coach's tone (so the
   * target line is drawn) and its first word selected. No sound: the player
   * taps "Hear" (a gesture). The coach's words are the player's own run's, so
   * this skips the tone lock the picker applies.
   */
  const coachPickedRef = useRef(false);
  useEffect(() => {
    if (coachPickedRef.current || !coachPlan || coachWords.length === 0) return;
    coachPickedRef.current = true;
    /* eslint-disable react-hooks/set-state-in-effect */
    setPopoverTab("tone");
    setTone(coachPlan.tone);
    setCombo(null);
    setSelectedWord(coachWords[0]);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [coachPlan, coachWords]);
  /** Brief 59: the coach panel; rendered twice (mobile above the canvas, desktop in the side panel). */
  const coachPanel = (className: string) =>
    coachPlan ? (
      <CoachPractisePanel
        className={className}
        plan={coachPlan}
        words={coachWords}
        state={practise}
        onPick={pickCoachWord}
        onHear={() => {
          const w = coachWords[practise.index];
          if (w) playWord(w);
        }}
        onDrill={() => onCoachDrill?.(coachPlan.tone)}
        onExit={() => onCoachExit?.()}
      />
    ) : null;
  const pickCoachWord = (i: number) => {
    const w = coachWords[i];
    if (!w) return;
    setPractise((prev) => ({ ...prev, index: i, line: null, last: null, landed: null }));
    playWord(w);
  };
  /** Brief 59: the zone to fix, drawn bold on the target line (read by the rAF draw). */
  const coachZoneRef = useRef<{ from: number; to: number; label: string } | null>(null);
  coachZoneRef.current =
    coachPlan?.habit && selectedWord?.tone === coachPlan.tone && selectedWord.syllables === 1
      ? (() => {
          const [from, to] = zoneSpan(coachPlan.habit.zone);
          return { from, to, label: zoneLabel(coachPlan.tone, coachPlan.habit) };
        })()
      : null;

  const listWords = useMemo(
    () => visualiserListWords(words, tier, selectedLevels, speechStyle),
    [words, tier, selectedLevels, speechStyle],
  );

  /**
   * Two-syllable words for the "Tone pairs" tab. Scoped by the same TOCFL selection as the tone list;
   * capped per combo by
   * `pairWordsPerCombo`, the same cap the pairs run mode uses.
   */
  const pairWords = useMemo(
    () => visualiserPairWords(words, tier, selectedLevels, speechStyle),
    [words, tier, selectedLevels, speechStyle],
  );
  const combos = useMemo(() => availableToneCombos(pairWords), [pairWords]);
  const pairsUnlocked = limits.pairWordsPerCombo > 0;

  /**
   * Warm the selected tone's clips so a tap plays instantly.
   *
   * Still the WHOLE tone list, deliberately — on-demand fetching would put a
   * ~200ms (warm) to ~1.4s (cold) wait in front of a tap, which is the one
   * thing this screen cannot have. What changed is the rate and the
   * cancellation, not the coverage: these go in at `"soon"`, so
   * `audio/clipQueue.ts` trickles them instead of firing one request per word
   * at once, and the `AbortController` drops the previous tone's outstanding
   * warm-up when the player switches tabs. Rapidly tabbing through all four
   * tones used to queue 120+ requests in a few seconds and trip the Worker's
   * rate limit; now each switch cancels the last.
   *
   * A tap still jumps the queue — `playWord` calls `loadClip` at the default
   * `"now"` priority.
   */
  useEffect(() => {
    if (tone === null && combo === null) return;
    const controller = new AbortController();
    const pool =
      combo !== null
        ? wordsOfCombo(pairWords, combo, limits.pairWordsPerCombo)
        : wordsOfTone(listWords, tone!, limits.wordsPerTone);
    for (const w of pool) {
      void loadClip(w, { priority: "soon", signal: controller.signal });
    }
    return () => controller.abort();
  }, [tone, combo, listWords, pairWords, limits.wordsPerTone, limits.pairWordsPerCombo]);

  /**
   * The practice list is limited by COUNT, not by `min_tier`.
   *
   * The two gates mean different things: `min_tier` is game access (enforced
   * at the clip route and in the run's pool — see `Game.tsx`), while
   * `TIER_LIMITS[tier].wordsPerTone` is how deep this tier may practise per
   * tone here. Filtering by both would tangle them; the count alone is what
   * keeps a guest's practice list empty (`wordsPerTone: 0`) and a free
   * account's at five, in `position` order.
   */
  const wordsForTone =
    combo !== null
      ? wordsOfCombo(pairWords, combo, limits.pairWordsPerCombo)
      : tone === null
        ? []
        : wordsOfTone(listWords, tone, limits.wordsPerTone);
  /** The rest of that tone's (or pair's) inventory, shown as locked chips for free players. */
  const lockedWordsForTone =
    combo !== null
      ? wordsOfCombo(pairWords, combo).slice(wordsForTone.length)
      : tone === null
        ? []
        : wordsOfTone(listWords, tone).slice(wordsForTone.length);
  /**
   * Whether a word plays its sound: always in the app; on the tool page only
   * the first word of the list on screen (brief 53).
   */
  const soundPlays = (w: Word) => !tool || playsInTool(w, wordsForTone);
  /** Something is picked — a tone or a pair — so the word rail has content. */
  const filtering = tone !== null || combo !== null;

  // CSS (App.css) now stretches `.stage` to fill the real space it has —
  // full height on mobile, the 420px-capped column on desktop — instead of
  // the canvas being fixed at a 9:16 constant. Measure that box directly so
  // the drawing space always matches what's actually on screen.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      if (w <= 0 || h <= 0) return;
      setMeasured((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas ? scaleForDpr(canvas, canvasW, canvasH) : null;
    if (!canvas || !ctx) return;

    const core = new VisualiserCore(SPAN_MS);
    coreRef.current = core;
    // The band is as wide as a run's first gate on the player's width setting.
    const corridor = loadCorridorWidth();
    const stretchPairs = import.meta.env.DEV ? stretchPairsOn() : false;
    // The player's tone lines this session (spec B, Pro only), sent in one
    // batch when the session ends or the tab is hidden — whichever is first.
    let rafId = 0;
    let running = true;

    // The mic is already open — the caller opened it inside a click gesture.
    // Stored in a ref (not just handed to setFrameSink) so `toggleMute` can
    // re-install this exact callback after unmuting reopens the session,
    // without re-running this whole effect.
    // Measures the room in the first quiet moments after the mic opens (the
    // warm-up hold in a run, before the first tap in the Visualiser) instead
    // of trusting the floor saved at calibration — src/pitch/noiseMeter.ts.
    // One measurement per mic session (brief 47): this effect re-runs on every
    // canvas size change, and a resize or rotation must not measure again.
    const noise = sessionNoiseFor(getMicSession() ?? noiseOwnerRef.current, settings.voiceRms);
    /** The frame's loudest sample, for the mic chip's clipping check; set just before the sink reads it. */
    let lastPeak = 0;
    const onFrame = makeVisualiserSink({
      settings,
      noise,
      // Deaf while the example plays — otherwise the game's own voice is drawn
      // as the player's contour.
      muted: isCueAudible,
      onPitch: (chao, voiced, rms, clarity) => {
        core.push(chao, voiced, performance.now(), rms);
        // Brief 57: the mic chip reads how clearly the tracker hears this frame.
        mic.push({
          clarity,
          rms,
          peak: lastPeak,
          noiseFloor: noise.floor ?? startingNoiseFloor(settings.noiseFloor, settings.voiceRms),
          nowMs: performance.now(),
        });
      },
    });
    const feedMic = (frame: Float32Array) => {
      // The sink drops frames while the example plays; the ring drains meanwhile.
      if (isCueAudible()) mic.rest(performance.now());
      lastPeak = peakOf(frame);
    };
    const sink = import.meta.env.DEV
      ? (frame: Float32Array, sampleRate: number) => {
          logFrameGap(performance.now(), sampleRate);
          feedMic(frame);
          onFrame(frame, sampleRate);
        }
      : (frame: Float32Array, sampleRate: number) => {
          feedMic(frame);
          onFrame(frame, sampleRate);
        };
    frameSinkRef.current = sink;
    setFrameSink(sink);

    const tick = (now: number) => {
      const word = wordRef.current;
      const free = freeRef.current;
      const frame = core.step(now, { syllables: word?.syllables ?? 1, free });
      const { live, finished } = frame;
      // Event-driven, not per-frame: only runs when an attempt just ended.
      for (const pts of frame.freeAttempts) {
        const attempt = readAttempt(nextAttemptIdRef.current++, pts);
        if (attempt === null) continue;
        setFreeAttempts((prev) => [...prev, attempt].slice(-MAX_FREE_ATTEMPTS));
        setSelectedAttemptId(attempt.id);
        noteAttempt();
      }

      // Score the attempt that finished since the last frame (`frame.attempt`
      // is set once per attempt). Free mode reads its own attempts instead.
      const latest = free ? null : frame.attempt;
      if (latest) noteAttempt();
      if (word && latest) {
        // Tone accuracy — the same timing-free measure the game logs per gate,
        // but judged against THIS word's own recorded contour (the line on
        // screen), not the tone's average. `latest` is already one utterance
        // (the recorder merges short gaps), time-zeroed.
        const accuracy =
          toneAccuracyDetail(latest.points, spokenTones(word), referenceFromWord(word), word.clipStyle ?? "textbook")?.accuracy ?? null;
        if (word.syllables > 1) sessionPairAttemptsRef.current += 1;
        // Brief 59: the coach's line for this try (event-driven, once per attempt).
        const plan = coachPlanRef.current;
        if (plan && word.syllables === 1 && word.tone === plan.tone) {
          const style = word.clipStyle ?? "textbook";
          const read = readTry(latest.points, referenceFromWord(word), word.tone, style, plan.habit);
          if (read) {
            // Good = the right tone AND every judged part OK: never "good" with a red chip.
            const landed = read.good;
            const last = judgedZones(word.tone, style).map((zone) => ({
              zone,
              miss: read.verdicts.find((v) => v.zone === zone)?.dir ?? null,
            }));
            const prev = practiseRef.current;
            const before = prev.hits[word.id] ?? 0;
            const hits = before + (landed ? 1 : 0);
            const tries = (prev.tries[word.id] ?? 0) + 1;
            const justDone = landed && before < TRIES_TO_DONE && hits >= TRIES_TO_DONE;
            if (justDone) track({ type: "coach_word_done", tone: plan.tone, tries });
            const nextHits = { ...prev.hits, [word.id]: hits };
            // Every word done: the Coach tab stops offering this fix until the next run.
            if (justDone && coachWordsRef.current.every((w) => (nextHits[w.id] ?? 0) >= TRIES_TO_DONE)) {
              savePractised(plan.tone, plan.habit);
            }
            // A finished word moves on to the next one still to do (selected, not played).
            const list = coachWordsRef.current;
            const nextIndex = justDone
              ? list.findIndex((w) => (nextHits[w.id] ?? 0) < TRIES_TO_DONE)
              : -1;
            const next: PractiseState = {
              ...prev,
              hits: nextHits,
              tries: { ...prev.tries, [word.id]: tries },
              line: justDone
                ? nextIndex >= 0
                  ? `${word.hanzi} done! Next: ${list[nextIndex].hanzi}.`
                  : `${word.hanzi} done!`
                : read.shape
                  ? shapeLine(word.tone, read.shape)
                  : tryLine(read.main, tries, read.close),
              last,
              shape: read.shape ? shapeChip(read.shape) : null,
              landed,
              index: nextIndex >= 0 ? nextIndex : prev.index,
            };
            practiseRef.current = next;
            setPractise(next);
            if (nextIndex >= 0) {
              resetAttempts();
              setSelectedWord(list[nextIndex]);
            }
          }
        }
        if (accuracy !== null) {
          const stats = wordStatsRef.current;
          const next = {
            attempts: stats.attempts + 1,
            sumAccuracy: stats.sumAccuracy + accuracy,
          };
          wordStatsRef.current = next;
          // Event-driven, not per-frame: this branch only runs once per
          // completed utterance, when `finished()` grows a new entry.
          setAccuracyDisplay({ value: next.sumAccuracy / next.attempts, attempts: next.attempts });
        }
      }

      // Tone pairs: read each syllable of the attempt on its own, the same
      // way Free mode does (`readAttempt`) — the classifier only ever sees
      // one syllable, never the two-syllable contour it misreads.
      if (latest && (word?.syllables ?? 1) > 1) {
        setPairSyllables(readContourSyllables(latest, word?.syllables, word ? { tones: spokenTones(word), style: word.clipStyle ?? "textbook" } : undefined));
      }

      // Standalone recognition — runs off the same `finished()` array as the
      // accuracy scoring above, but deliberately never reads `word`/`tone`:
      // it answers "what did this shape resemble", not "how well did it hit
      // a target". See `classifyTone`.
      // Single-syllable only: the classifier misreads a two-syllable contour
      // (same rule as the pairs run mode), so a pair word gets no read.
      if (latest && (word?.syllables ?? 1) === 1) {
        const result = classifyToneV2(latest, word?.clipStyle ?? "textbook");
        sessionAttemptsRef.current += 1;
        // Dev only: keep every attempt for offline classifier tests. In the
        // console: copy(JSON.stringify(window.__toneLog)).
        if (import.meta.env.DEV) {
          const w = window as unknown as { __toneLog?: unknown[] };
          (w.__toneLog ??= []).push({
            target: toneRef.current,
            word: wordRef.current?.id ?? null,
            points: latest.points.map((p) => [Math.round(p.tMs), Math.round(p.chao * 1000) / 1000]),
            read: result,
          });
        }
        setRecognized(result);
        // Bumps a remount key (see recognizedReadout) rather than a plain
        // boolean — the card has to shake again for a second wrong attempt
        // in a row, and a boolean that's already true wouldn't re-trigger
        // the CSS animation on an unchanged value.
        if (result && recognizedTier(toneRef.current, result) === "bad") {
          setShakeSeq((n) => n + 1);
          setWrongToast(now);
        }
      }

      drawVisualiser(ctx, canvasW, canvasH, {
        // A pair has no generic per-tone shape to fall back on: draw its
        // target only once a word is picked (then `word`'s own line is used).
        tone: word ? word.tone : toneRef.current,
        word,
        live,
        finished,
        spanMs: SPAN_MS,
        chao: frame.chao,
        voiced: frame.dotVoiced,
        scroll: frame.scroll,
        corridor,
        band: showBandRef.current,
        // Dev only (brief 47 step 4): pairs drawn stretched to the target's length.
        stretchToTarget: import.meta.env.DEV && (word?.syllables ?? 1) > 1 && stretchPairs,
        coachZone: coachZoneRef.current,
      });
      if (running) rafId = requestAnimationFrame(tick);
    };

    const start = () => {
      running = true;
      rafId = requestAnimationFrame(tick);
      // No touch input drives this screen either — same rationale as Game.tsx.
      void acquireWakeLock();
    };
    resumeRef.current = () => {
      const audio = getMicSession()?.ctx;
      // resume() from the overlay's click handler — iOS requires the gesture.
      if (audio && audio.state === "suspended") void audio.resume();
      setPaused(false);
      start();
    };

    const onVisibility = () => {
      if (document.visibilityState !== "hidden") return;
      running = false;
      cancelAnimationFrame(rafId);
      void getMicSession()?.ctx.suspend();
      releaseWakeLock();
      setPaused(true);
    };
    document.addEventListener("visibilitychange", onVisibility);

    start();

    return () => {
      running = false;
      cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", onVisibility);
      releaseWakeLock();
      setFrameSink(null);
      frameSinkRef.current = null;
    };
  }, [settings, canvasW, canvasH, mic]);

  // Clean up the loud-cue dance on unmount: drop pending timers, and if we left
  // mid-cue with the mic released, restore the shared stream so the next screen
  // isn't deaf (same guard as Game.tsx).
  useEffect(() => {
    const timers = cueTimersRef.current;
    return () => {
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
      const s = getMicSession();
      if (s && !s.hasStream()) void acquireMicStream();
    };
  }, []);

  const chooseTone = (t: Tone | null) => {
    if (t !== null && !limits.visualiserPerTone) {
      showLocked("visualiser-tone-practice");
      return;
    }
    if (t !== null) sessionTonesRef.current.add(t);
    setPickerFolded(t !== null);
    setEmptyTarget(null);
    setTone(t);
    setCombo(null);
    setSelectedWord(null);
    resetAttempts();
    setTonePopoverOpen(false);
  };

  /** The Free tab: no target, no word — say anything and see its shape. */
  const chooseFree = () => {
    setPopoverTab("free");
    sessionTabsRef.current.add("free");
    if (tone === null && combo === null) return;
    setTone(null);
    setCombo(null);
    setSelectedWord(null);
    resetAttempts();
  };

  const chooseCombo = (c: Tone[]) => {
    if (!pairsUnlocked) {
      showLocked("visualiser-tone-pairs");
      return;
    }
    sessionCombosRef.current.add(toneComboKey(c));
    setEmptyTarget(null);
    setPickerFolded(true);
    setCombo(c);
    setTone(null);
    setSelectedWord(null);
    resetAttempts();
    setTonePopoverOpen(false);
  };

  /**
   * Hand a locked tap to the host's upsell.
   *
   * Closes the tone/word-list popover first: on mobile these rows live inside
   * it, and leaving it open would put the upsell modal up behind a sheet the
   * player then has to dismiss separately. `chooseTone` already closes it for
   * the same reason.
   */
  const showLocked = (feature: string) => {
    setTonePopoverOpen(false);
    if (tool) {
      // The tool page has no upsell modal: the note under the board says it.
      setSoundLocked(true);
      tool.onLockedSound?.();
      return;
    }
    onLocked?.(feature);
  };

  /** Bumped on every word tap, so a slow clip load cannot play over a newer tap. */
  const tapSeqRef = useRef(0);

  const playWord = (word: Word) => {
    // A tap on the already-selected word is a replay, not a new attempt at a
    // new word — the trail and the running accuracy must survive it.
    if (selectedWord?.id !== word.id) resetAttempts();
    sessionWordSelectedRef.current = true;
    sessionWordTapsRef.current += 1;
    setSelectedWord(word);
    // Tool mode: the shape draws, the sound stays locked (brief 53).
    if (!soundPlays(word)) {
      setSoundLocked(true);
      tool?.onLockedSound?.();
      return;
    }
    // Resume the output context inside the tap: the play below may run after
    // an await, and iOS only allows a resume from a gesture.
    void ensurePlaybackCtx();
    cueWord(word);
  };

  /**
   * Loads the word's clip (or waits CLIP_WAIT_MS) and plays it. A newer call
   * supersedes this one. The caller owns the gesture: a tap, or the
   * arrival's autoplay, whose context the "Tap to start" tap already resumed.
   */
  const cueWord = (word: Word) => {
    const seq = ++tapSeqRef.current;
    // Jumps the warm-up queue: the tapped word is needed now, whatever the
    // background trickle is currently working through. Wait for it (up to
    // CLIP_WAIT_MS) so a word the warm-up has not reached yet plays its real
    // clip, not the synthetic sweep. A clip that is already loaded resolves
    // at once.
    const ready = Promise.race([
      loadClip(word).catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, CLIP_WAIT_MS)),
    ]);
    void ready.then(() => {
      // A newer tap supersedes this one.
      if (seq === tapSeqRef.current) startCue(word);
    });
  };

  const startCue = (word: Word) => {
    const play = () =>
      // Plays on the dedicated output-only context (reference.ts).
      playToneCue(
        word.tone,
        settings.f0Center,
        settings.rangeSemitones,
        word,
        settings.rangeDownSemitones,
      );
    if (isIOS() && !isChromeIOS()) {
      // Loud-speaker dance (Safari/PWA), same as the game: release the mic so
      // output routes to the speaker, wait out the route cling, play, then
      // re-acquire. The visualiser ignores mic frames while the cue is audible
      // (isCueAudible), so releasing costs nothing here. Chrome/Firefox iOS
      // take the plain branch (legacy path — quieter but stable).
      const timers = cueTimersRef.current;
      // A new tap supersedes any dance still pending from a previous one — clear
      // its timers so two cues can't overlap and a stale re-acquire can't clear
      // cueReleaseActive while this cue is still playing.
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
      releaseMicStream();
      const t1 = window.setTimeout(() => {
        timers.delete(t1);
        play();
        const t2 = window.setTimeout(() => {
          timers.delete(t2);
          void acquireMicStream();
        }, word.clipS * 1000);
        timers.add(t2);
      }, tuning().cueReleaseMs);
      timers.add(t1);
    } else {
      play();
    }
  };

  /**
   * Shared by the mobile top bar and the desktop panel — a real cut/reopen
   * (see `toggleMute` above), so a permission failure on unmute gets its own
   * small inline error rather than failing silently.
   */
  const muteButton = (
    <div className="vis-mute-group">
      <button
        className={muted ? "vis-mute muted" : "vis-mute"}
        onClick={() => void toggleMute()}
        disabled={muteBusy}
        aria-pressed={muted}
        aria-label={muted ? "Unmute microphone" : "Mute microphone"}
      >
        {muted ? (
          <MicrophoneSlashIcon className="vis-mute-icon" />
        ) : (
          <MicrophoneIcon className="vis-mute-icon" />
        )}
      </button>
      {muteError && <p className="error vis-mute-error">{muteError}</p>}
    </div>
  );

  /**
   * Shows or hides the target band; the choice is saved. Next to mute in both
   * layouts. Brief 50 (test 11): a visible label, "Target zone on/off", since
   * the icon alone said nothing to a first-time user.
   */
  const bandButton = (
    <button
      className={showBand ? "vis-band on" : "vis-band"}
      onClick={toggleBand}
      aria-pressed={showBand}
      title={showBand ? "Hide the target zone" : "Show the target zone"}
    >
      <TargetBandIcon className="vis-mute-icon" />
      <span className="vis-band-label">Target zone</span>
      <span className="vis-band-state">{showBand ? "on" : "off"}</span>
    </button>
  );
  // Brief 57: the mic chip, next to mute. Not on the public tool page (no
  // way into calibration there), and not while muted (nothing to show).
  const micChip =
    onCheckVoice && !tool && !muted ? (
      <MicChip meter={mic} screen="visualiser" icon="wave" onOpen={() => setMicSheet(true)} />
    ) : null;
  const toolButtons = (
    <div className="vis-tools">
      {muteButton}
      {micChip}
      {bandButton}
    </div>
  );

  /** Shared by the mobile top bar and the desktop panel — same readout, two layouts. */
  const accuracyReadout = (
    <div className="vis-accuracy">
      <span className="vis-accuracy-label">tone accuracy</span>
      {accuracyDisplay ? (
        <>
          <strong className={`vis-accuracy-value tier-${accuracyTier(accuracyDisplay.value)}`}>
            {Math.round(accuracyDisplay.value * 100)}%
          </strong>
          <span className="vis-accuracy-tries">
            {accuracyDisplay.attempts === 1 ? "1 try" : `${accuracyDisplay.attempts} tries`}
          </span>
        </>
      ) : (
        <span className="vis-accuracy-value vis-accuracy-empty">–</span>
      )}
    </div>
  );

  /**
   * The standalone recognizer's readout, always shown next to accuracy now
   * (was Lab-only behind `showRecognizedTone`). What tone it reports is
   * deliberately independent of the practice target — see `classifyTone` —
   * but its colour is not: see `recognizedTier`.
   */
  const selectedAttempt = freeAttempts.find((a) => a.id === selectedAttemptId) ?? null;
  const pairMode = popoverTab !== "free" && (selectedWord?.syllables ?? 1) > 1;
  const syllableReads = popoverTab === "free" ? selectedAttempt?.syllables ?? null : pairMode ? pairSyllables : null;
  /**
   * Tone pairs: a read with a different number of syllables than the word
   * (one tone when the voice never stopped between them) is not shown — a
   * single tone means nothing when practising a pair.
   */
  const pairMisread =
    pairMode && pairSyllables !== null && pairSyllables.length !== (selectedWord?.syllables ?? 2);
  /**
   * Free and Tone-pairs mode's Tone card: one read per syllable, e.g.
   * "T4 · T1". "?" is a syllable too short to judge — never a wrong tone.
   * Not coloured against the target: a per-syllable read is new and has not
   * been checked against real pair recordings yet (hard rule 8).
   */
  const syllableToneReadout = (
    <div className="vis-accuracy">
      <span className="vis-accuracy-label">Tone</span>
      {pairMisread ? (
        <>
          <span className="vis-accuracy-value vis-accuracy-empty">–</span>
          <span className="vis-accuracy-tries">couldn't detect both tones</span>
        </>
      ) : syllableReads ? (
        // Brief 54: one column per syllable, the tone over its confidence,
        // so three syllables fit half a phone without wrapping word by word.
        <span className="vis-syllables">
          {syllableReads.map((r, i) => (
            <span key={i} className="vis-syllable">
              <strong className="vis-accuracy-value">
                {r === null ? "?" : r.tone === "none" ? "none" : toneName(r.tone).replace(" tone", "")}
              </strong>
              <span className="vis-accuracy-tries">{r === null ? "–" : `${Math.round(r.confidence * 100)}%`}</span>
            </span>
          ))}
        </span>
      ) : (
        <span className="vis-accuracy-value vis-accuracy-empty">–</span>
      )}
    </div>
  );

  const recognizedReadout = popoverTab === "free" || pairMode ? syllableToneReadout : (
    <div
      key={shakeSeq}
      className={recognized ? `vis-accuracy tier-${recognizedTier(tone, recognized)}` : "vis-accuracy"}
    >
      <span className="vis-accuracy-label">Tone</span>
      {recognized ? (
        <>
          <strong
            className={`vis-accuracy-value tier-${recognizedTier(tone, recognized)}`}
          >
            {recognized.tone === "none" ? "none" : toneName(recognized.tone).replace(" tone", "")}
          </strong>
          <span className="vis-accuracy-tries">
            {Math.round(recognized.confidence * 100)}%
          </span>
        </>
      ) : (
        <span className="vis-accuracy-value vis-accuracy-empty">–</span>
      )}
      {/* Always in the tree (not conditionally rendered) so this row's space
          is permanently reserved on desktop, where it renders inline inside
          the card — a min-height guess at "how tall with the toast" kept
          being wrong and the card visibly resized anyway. `visibility`
          rather than `display` so an invisible copy still occupies layout;
          `key` still forces a remount so the fade replays on every wrong
          attempt, including two in a row. */}
      <span
        key={wrongToast ?? "idle"}
        className={wrongToast !== null ? "vis-wrong-toast is-shown" : "vis-wrong-toast"}
      >
        wrong tone
      </span>
    </div>
  );

  const wordChip = (w: Word) => (
    <button
      key={w.id}
      className={`choice-option word-chip${selectedWord?.id === w.id ? " active" : ""}${
        soundPlays(w) ? "" : " is-sound-locked"
      }`}
      onClick={() => playWord(w)}
      aria-label={soundPlays(w) ? undefined : `${w.hanzi} ${w.pinyin}, sound locked`}
    >
      <span className="word-chip-hanzi">{w.hanzi}</span>
      <span className="word-chip-pinyin">{w.pinyin}</span>
      {!soundPlays(w) && <SpeakerSlashIcon className="word-chip-mute" />}
    </button>
  );

  /** Ghost chip standing in for a word behind the free word-count limit. */
  const lockedWordChip = (w: Word) => (
    <button
      key={w.id}
      className="choice-option word-chip is-locked"
      onClick={() => showLocked("visualiser-word-list")}
      aria-label={`${w.hanzi}, locked, Pro`}
    >
      <span className="word-chip-hanzi">{w.hanzi}</span>
      <span className="word-chip-lock">🔒</span>
    </button>
  );

  /** Tab strip — shared by mobile popover and desktop panel. */
  const tonePickerFree = (
    <p className="vis-free-desc">
      Say anything and see the shape of your voice. There is no target line and no word to copy.
    </p>
  );

  /** One sentence under the tabs, saying what the open tab is for. */
  /** Levels actually in play: none selected means every level the tier allows. */
  const levelsInPlay: TocflLevel[] =
    selectedLevels.length > 0 ? selectedLevels : [...(limits.beginner.levels ?? [])];
  const allLevelsOn =
    limits.beginner.levels !== null &&
    limits.beginner.levels.every((n) => levelsInPlay.includes(n));
  /** "TOCFL 1 · 2" — the lists in play, beside the Practice heading. */
  const listsChipLabel =
    levelsInPlay.length === 0 ? null : `TOCFL ${[...levelsInPlay].sort((a, b) => a - b).join(" · ")}`;

  const PRACTICE_DESC: Record<typeof popoverTab, string> = {
    free: "Practice freely, by single tone, or by tone pair.",
    tone: "Pick a tone, then tap a word to hear it and say it back.",
    pairs: "Pick a two-syllable combination. Rows are the first tone, columns the second.",
  };

  const practiceHead = (
    <div className="vis-practice-head">
      <div className="vis-practice-title">
        <span className="vis-setting-label">Practice</span>
        {listsChipLabel && <span className="vis-lists-chip">{listsChipLabel}</span>}
      </div>
      <p className="vis-setting-desc">
        {pickerFolded && popoverTab !== "free"
          ? `Tap ${popoverTab === "pairs" ? "Tone pairs" : "By tone"} to pick another.`
          : PRACTICE_DESC[popoverTab]}
      </p>
    </div>
  );

  const tonePickerTabs = (
    <div className="tone-popover-tabs">
      {/* Free is a mode of its own, open to every tier; picking its tab is
          picking it. By tone and Tone pairs are gated per tier, shown with a
          lock where the tier cannot use them. */}
      <button
        className={popoverTab === "free" ? "tone-popover-tab active" : "tone-popover-tab"}
        onClick={chooseFree}
      >
        Free
      </button>
      <button
        className={popoverTab === "tone" ? "tone-popover-tab active" : "tone-popover-tab"}
        onClick={() => {
          setPopoverTab("tone");
          sessionTabsRef.current.add("tone");
          setPickerFolded(false);
        }}
      >
        By tone{!limits.visualiserPerTone && " 🔒"}
        {tone !== null && (
          <ToneMarkIcon tone={tone} className="tone-mark-icon vis-tab-pick" />
        )}
      </button>
      {combos.length > 0 && (
        <button
          className={popoverTab === "pairs" ? "tone-popover-tab active" : "tone-popover-tab"}
          onClick={() => {
            setPopoverTab("pairs");
            sessionTabsRef.current.add("pairs");
            setPickerFolded(false);
          }}
        >
          Tone pairs{!pairsUnlocked && " 🔒"}
          {combo?.map((t, i) => (
            <ToneMarkIcon key={i} tone={t as ToneOrNeutral} className="tone-mark-icon vis-tab-pick" />
          ))}
        </button>
      )}
    </div>
  );

  const LEVEL_LABEL: Record<TocflLevel, string> = { 1: "TOCFL 1", 2: "TOCFL 2", 3: "TOCFL 3" };

  const selectedListsLabel =
    selectedLevels.length === 0 ? "All levels" : selectedLevels.map((n) => LEVEL_LABEL[n]).join(", ");

  /**
   * Word lists — a setting above the tone/pair tabs, not a tab of its own, so
   * the active lists are always in view. Several can be on at once; none on
   * means every level the tier allows.
   */
  const wordListSetting = (
    <div className="vis-setting">
      <div className="vis-setting-head">
        <span className="vis-setting-label">Word lists</span>
        {limits.beginner.levels !== null && (
          <span className="vis-setting-value">{selectedListsLabel}</span>
        )}
      </div>
      <p className="vis-setting-desc">Choose which lists your practice words come from. You can pick more than one.</p>
      <div className="vis-setting-chips">
        {limits.beginner.levels === null ? (
          // Guest: locked, and leads to the same upsell as a locked level.
          <button
            type="button"
            className="vis-setting-chip is-locked"
            onClick={() => showLocked("visualiser-word-list")}
            aria-label="TOCFL levels, locked, sign up free"
          >
            TOCFL levels 🔒
          </button>
        ) : (
          <>
          {/* Shortcut: every level this tier allows. */}
          <button
            type="button"
            className={`vis-setting-chip${allLevelsOn && !tool ? " active" : ""}${tool ? " is-locked" : ""}`}
            onClick={() => {
              if (tool) {
                showLocked("visualiser-word-list");
                return;
              }
              sessionLevelsChangedRef.current = true;
              setSelectedLevels([...limits.beginner.levels!].sort((a, b) => a - b));
            }}
            aria-pressed={tool ? undefined : allLevelsOn}
            aria-label={tool ? "All levels, locked, sign up free" : undefined}
          >
            {allLevelsOn && !tool && <span className="vis-chip-check" aria-hidden="true">✓</span>}
            All levels{tool && " 🔒"}
          </button>
          {([1, 2, 3] as const).map((n) => {
            // Tool mode: every level shows, only TOCFL 1 is open (brief 53).
            const unlocked = tool ? n === 1 : limits.beginner.levels!.includes(n);
            const on = selectedLevels.includes(n);
            return (
              <button
                key={n}
                type="button"
                // Not `disabled` when locked: the tap must reach the upsell.
                className={`vis-setting-chip${on ? " active" : ""}${unlocked ? "" : " is-locked"}`}
                onClick={() => {
                  if (!unlocked) {
                    showLocked("visualiser-word-list");
                    return;
                  }
                  // Tool mode keeps TOCFL 1 on: it is the only list there.
                  if (tool) return;
                  sessionLevelsChangedRef.current = true;
                  setSelectedLevels((cur) =>
                    cur.includes(n) ? cur.filter((l) => l !== n) : [...cur, n].sort((a, b) => a - b),
                  );
                }}
                aria-pressed={unlocked ? on : undefined}
                aria-label={
                  unlocked ? LEVEL_LABEL[n] : `${LEVEL_LABEL[n]}, locked, ${tool ? "sign up free" : "Pro"}`
                }
              >
                {on && <span className="vis-chip-check" aria-hidden="true">✓</span>}
                {LEVEL_LABEL[n]}
                {!unlocked && " 🔒"}
              </button>
            );
          })}
          </>
        )}
      </div>
    </div>
  );

  /** Word count; 0 shows greyed (the item stays tappable — see `emptyHint`). */
  const countBadge = (n: number | null) => (
    <span className={n === null ? "count-badge is-zero" : "count-badge"}>{n ?? 0}</span>
  );

  const toneEmpty = (t: Tone) =>
    limits.visualiserPerTone && visualiserToneCount(listWords, tier, t) === null;
  const comboEmpty = (c: Tone[]) => pairsUnlocked && visualiserComboCount(pairWords, tier, c) === null;
  const pickTone = (t: Tone) => (toneEmpty(t) ? setEmptyTarget({ tone: t }) : chooseTone(t));
  const pickCombo = (c: Tone[]) => (comboEmpty(c) ? setEmptyTarget({ combo: c }) : chooseCombo(c));

  // Brief 53: tell the tool page which tone or pair is on screen (its CTAs carry it).
  useEffect(() => {
    toolRef.current?.onTarget?.(tone === null && combo === null ? null : targetKey(tone, combo));
  }, [tone, combo]);

  // Brief 52: open on the tool's tone or pair. Waits for the real tier (it
  // starts as "guest" until the account is read): a guest's lock would turn
  // the pick into an upsell. Once only; a bad id never gets here (the host
  // passes null and the Visualiser opens on its home).
  useEffect(() => {
    if (arrival === null || arrivalIdRef.current !== null || tier === "guest") return;
    arrivalIdRef.current = arrival.id;
    arrivalWordRef.current = arrival.hanzi;
    const tab: VisualiserTab = "tone" in arrival ? "tone" : "pairs";
    sessionTabsRef.current.add(tab);
    // A one-shot arrival pick (guarded by arrivalIdRef), the same calls a tap makes.
    /* eslint-disable react-hooks/set-state-in-effect */
    setPopoverTab(tab);
    if ("tone" in arrival) pickTone(arrival.tone);
    else pickCombo(arrival.combo);
    /* eslint-enable react-hooks/set-state-in-effect */
    onArrivalUsed?.();
    // The pick helpers are re-created each render; the guard keeps this once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival, tier]);

  // ...and select its example word, once, if the list holds it (a free list
  // may not: then the player picks one of its own words). Keyed on the
  // pick and the rail's ids (`wordsForTone` is a new array every render).
  // Tried on the first rail after the pick only: a word that shows up later
  // (a level or style change) must not be selected without a tap.
  const railKey = `${tone}|${combo?.join("-") ?? ""}|${wordsForTone.map((w) => w.id).join(",")}`;
  useEffect(() => {
    const hanzi = arrivalWordRef.current;
    if (hanzi === null || (tone === null && combo === null)) return;
    arrivalWordRef.current = null;
    // The tool's example word, else the list's first: the player must see
    // which word to say (a free list rarely holds the single-tone examples).
    // The tool page opens on the first word: the one that plays there.
    const w = (tool ? undefined : wordsForTone.find((x) => x.hanzi === hanzi)) ?? wordsForTone[0];
    if (!w) return;
    setSelectedWord(w);
    // Then play it once, so they hear the word before they say it.
    arrivalCueTimerRef.current = window.setTimeout(() => {
      arrivalCueTimerRef.current = null;
      if (wordRef.current?.id === w.id) cueWord(w);
    }, ARRIVAL_CUE_DELAY_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- railKey stands for wordsForTone
  }, [railKey]);

  /** "4–1", "3–neutral" — the pair as its tiles show it. */
  const comboLabel = (c: Tone[]) => `${c.map((t) => ((t as number) === 0 ? "neutral" : toneName(t).replace(" tone", ""))).join(" + ")} tone`;

  /**
   * Under an empty tone or pair: why it is empty, and one tap to add the
   * lowest list that has words for it. A level outside the tier leads to the
   * usual upsell; the tier rules themselves do not change.
   */
  const emptyHintFor = (kind: "tone" | "combo") => {
    const target = emptyTarget;
    if (target === null || ("tone" in target) !== (kind === "tone")) return null;
    const label = "tone" in target ? toneName(target.tone, true) : comboLabel(target.combo);
    const found = levelToAdd(words, tier, selectedLevels, speechStyle, target);
    // Tool mode: only TOCFL 1 is open, so another list is locked there.
    const add = found && tool ? { ...found, unlocked: false } : found;
    return (
      <div className="vis-empty-hint" role="status">
        <p>
          No {label} words in {listsChipLabel ?? "your lists"}.
          {add === null && " None in the other lists either, yet."}
        </p>
        {add !== null && (
          <div className="vis-setting-chips">
          <button
            type="button"
            className={`vis-setting-chip${add.unlocked ? "" : " is-locked"}`}
            onClick={() => {
              if (!add.unlocked) {
                showLocked("visualiser-word-list");
                return;
              }
              sessionLevelsChangedRef.current = true;
              setSelectedLevels([...levelsInPlay, add.level].sort((a, b) => a - b));
              if ("tone" in target) chooseTone(target.tone);
              else chooseCombo(target.combo);
            }}
          >
            Add {LEVEL_LABEL[add.level]}
            {!add.unlocked && " 🔒"}
          </button>
          </div>
        )}
      </div>
    );
  };

  /** Mobile popover — stacked rows with labels. */
  const tonePickerToneList = (
    <div className="tone-popover-list">
      {TONES.map((t) => (
        <button
          key={t}
          className={
            tone === t
              ? "tone-popover-row active"
              : !limits.visualiserPerTone
                ? "tone-popover-row is-locked"
                : "tone-popover-row"
          }
          onClick={() => pickTone(t)}
        >
          <span className="tone-popover-row-icon">
            <ToneMarkIcon tone={t} className="tone-mark-icon" />
          </span>
          {toneName(t, true)} · {TONE_SHORT_LABEL[t]}
          {limits.visualiserPerTone && countBadge(visualiserToneCount(listWords, tier, t))}
          {!limits.visualiserPerTone && <span className="pro-badge">🔒 Pro</span>}
        </button>
      ))}
      {emptyHintFor("tone")}
    </div>
  );

  /** Desktop panel — one horizontal row of round pills. */
  const tonePickerTonePills = (
    <div className="tone-rail-pills">
      {TONES.map((t) => (
        <button
          key={t}
          className={
            tone === t
              ? "choice-option tone-pill active"
              : !limits.visualiserPerTone
                ? "choice-option tone-pill is-locked"
                : "choice-option tone-pill"
          }
          onClick={() => pickTone(t)}
          aria-label={`${toneName(t, true)}, ${TONE_SHORT_LABEL[t]}${!limits.visualiserPerTone ? ", locked, Pro" : ""}`}
        >
          <ToneMarkIcon tone={t} className="tone-mark-icon" />
          {limits.visualiserPerTone && countBadge(visualiserToneCount(listWords, tier, t))}
          {!limits.visualiserPerTone && <span className="tone-pill-lock">🔒</span>}
        </button>
      ))}
      {emptyHintFor("tone")}
    </div>
  );

  /**
   * Which recording style the clips, lines and scores use — set in Settings,
   * read through `effectiveSpeechStyle` (a guest is always Standard).
   */
  const chooseSpeechStyle = (style: SpeechStyle) => {
    if (tier === "guest") {
      showLocked("visualiser-speech-style");
      return;
    }
    if (style === speechStyle) return;
    sessionStyleTogglesRef.current += 1;
    setStyleOverride(style);
    // The selected word's clip and line belong to the old style.
    setSelectedWord(null);
    resetAttempts();
  };

  /** Speech style for this visit only — never written to Settings. */
  const speechStyleSetting = (
    <div className="vis-setting">
      <div className="vis-setting-head">
        <span className="vis-setting-label">Speech</span>
      </div>
      <p className="vis-setting-desc">
        Standard is slow and clear. Spoken is a bit faster, at everyday speed. This only changes the visualiser.
      </p>
      <div className="vis-setting-chips" role="radiogroup" aria-label="Speech style">
        {(["textbook", "natural"] as const).map((style) => (
          <button
            key={style}
            type="button"
            role="radio"
            aria-checked={speechStyle === style}
            className={`vis-setting-chip${speechStyle === style ? " active" : ""}${
              tier === "guest" && style === "natural" ? " is-locked" : ""
            }`}
            onClick={() => chooseSpeechStyle(style)}
          >
            {SPEECH_STYLE_LABEL[style]}
            {tier === "guest" && style === "natural" && " 🔒"}
          </button>
        ))}
      </div>
    </div>
  );

  /**
   * Same icons as Modes → Tone pairs, laid out as a fixed 4×5 table: the row
   * is the first syllable's tone (1–4), the column the second's (1–4, then
   * neutral). Every combo keeps the same place whatever the inventory holds,
   * so a pair is found by position; a combo with no word is an empty cell.
   */
  const comboByKey = new Map(combos.map((c) => [toneComboKey(c), c]));
  const tonePickerPairs = (
    <div className="vis-pair-grid">
      {TONES.flatMap((first) =>
        ([1, 2, 3, 4, 0] as const).map((second) => {
          const key = `${first}-${second}`;
          // Every one of the 20 combos is a tile, with or without words in
          // the selected lists (an empty one shows 0 and explains why).
          const c = comboByKey.get(key) ?? ([first, second] as Tone[]);
          const active = combo !== null && toneComboKey(combo) === key;
          return (
            <button
              key={key}
              type="button"
              className={`choice-option vis-pair-tile${active ? " active" : ""}${pairsUnlocked ? "" : " is-locked"}`}
              onClick={() => pickCombo(c)}
              aria-label={`${toneName(first, true)} then ${second === 0 ? "neutral tone" : toneName(second)}${pairsUnlocked ? "" : ", locked"}`}
            >
              {c.map((t, n) => (
                <ToneMarkIcon key={n} tone={t as ToneOrNeutral} className="tone-mark-icon" />
              ))}
              {pairsUnlocked && countBadge(visualiserComboCount(pairWords, tier, c))}
              {!pairsUnlocked && <span className="tone-pill-lock">🔒</span>}
            </button>
          );
        }),
      )}
      {emptyHintFor("combo")}
    </div>
  );

  const pickerSettings = (
    <div className="vis-settings">
      {wordListSetting}
      {speechStyleSetting}
    </div>
  );

  const mobileTonePickerPanel = (
    <>
      {pickerSettings}
      {practiceHead}
      {tonePickerTabs}
      {popoverTab === "free"
        ? tonePickerFree
        : popoverTab === "pairs" && combos.length > 0
          ? tonePickerPairs
          : tonePickerToneList}
    </>
  );

  const desktopTonePickerPanel = (
    <>
      {pickerSettings}
      {practiceHead}
      {tonePickerTabs}
      {popoverTab === "free"
        ? tonePickerFree
        : pickerFolded
          ? null
          : popoverTab === "pairs" && combos.length > 0
            ? tonePickerPairs
            : tonePickerTonePills}
    </>
  );

  return (
    // `stage game-stage` are the same two classes Game/PlayHome's own sized
    // element carries (see Game.tsx/PlayHome.tsx) — `stage` is what the base
    // `.frame, .stage { margin-inline: auto }` rule centers, and `game-stage`
    // is what makes `.frame:has(.game-stage) { max-width: none }` apply here
    // too. With the inline width/height below matching exactly what
    // PlayHome gets (see GameApp.tsx), the `.frame` this renders into ends
    // up centered and sized exactly like Play's, with no
    // Visualiser-specific margin/padding rules of its own.
    <div
      className="screen visualiser-screen stage game-stage"
      style={{ width: canvasWidth, height: canvasHeight }}
    >
      {/* Mobile and desktop are genuinely different layouts here, not just a
          CSS reflow of the same controls — mobile centers the accuracy/tone
          cards above a full-width canvas, with a horizontal word rail under
          it; desktop has room for everything laid out in a side column.
          Both markups always render; App.css's `min-width: 720px` query is
          what picks one. */}
      <div className="visualiser-body">
        <div className="vis-top-bar">
          {toolButtons}
          <div className="vis-readouts">
            {accuracyReadout}
            {recognizedReadout}
          </div>
          <button onClick={resetAttempts}>Clear</button>
        </div>

        {coachPanel("coach-practise-mobile")}

        <div className="vis-canvas-column">
          <div className="stage" ref={stageRef}>
            <canvas ref={canvasRef} width={canvasW} height={canvasH} />

            {/* Mobile only (App.css hides it on desktop, where the panel's
                strip shows the same attempts). */}
            {popoverTab === "free" && freeAttempts.length > 0 && (
              <MobileAttemptThumb
                attempts={freeAttempts}
                selectedId={selectedAttemptId}
                onSelect={setSelectedAttemptId}
              />
            )}

            {/* Brief 52: a tool arrival meets the game only after its first try. */}
            {arrivalTried && onFlyIt && (
              <button type="button" className="vis-fly-link" onClick={onFlyIt}>
                Now fly it: your voice steers the bird
              </button>
            )}

            {paused && (
              <div className="overlay" onClick={() => resumeRef.current()}>
                <p>paused, tap to continue</p>
              </div>
            )}

            {/* Brief 57: the mic card as a sheet over the canvas. Nothing to
                pause here; the mic keeps listening so the ring stays live. */}
            {micSheet && onCheckVoice && (
              <div className="mic-sheet" role="dialog" aria-modal="true" aria-label="Your mic">
                <button type="button" className="mic-sheet-backdrop" aria-label="Close" onClick={() => setMicSheet(false)} />
                <div className="mic-sheet-body">
                  <MicCard
                    meter={mic}
                    screen="visualiser"
                    onCheckVoice={() => {
                      setMicSheet(false);
                      onCheckVoice();
                    }}
                  />
                  <button type="button" className="mic-sheet-close" onClick={() => setMicSheet(false)}>
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="vis-canvas-clear">
            {toolButtons}
            <button onClick={resetAttempts}>Clear</button>
          </div>

          {tool && (
            <div className={soundLocked ? "vis-tool-note is-on" : "vis-tool-note"} role="status">
              <SpeakerSlashIcon className="vis-tool-note-icon" />
              <span className="vis-tool-note-text">Only the first word of each tone and pair plays here.</span>
              <a className="vis-tool-note-btn" href={tool.cta.href} onClick={tool.cta.onClick}>
                {tool.cta.label}
              </a>
            </div>
          )}
        </div>

        {/* ---------------------------------------------------- mobile */}
        {/* Under the canvas, not beside it: filter on the left, words
            scrolling sideways so the grid can use the full width. */}
        <div className={`${filtering ? "vis-side-panel" : "vis-side-panel is-free"}${coachPlan ? " is-coach" : ""}`}>
          <div className="vis-filter-group">
            <button
              className="vis-filter-btn"
              onClick={() => setTonePopoverOpen((v) => !v)}
              aria-label="Filter words"
              aria-expanded={tonePopoverOpen}
            >
              {combo !== null ? (
                combo.map((t, i) => (
                  <ToneMarkIcon key={i} tone={t as ToneOrNeutral} className="tone-mark-icon" />
                ))
              ) : tone === null ? (
                <TonesGridIcon className="vis-filter-icon" />
              ) : (
                <ToneMarkIcon tone={tone} className="tone-mark-icon" />
              )}
              <ChevronIcon open={tonePopoverOpen} className="vis-filter-chevron" />
            </button>
          </div>

          <div className="word-rail-wrap">
            {filtering ? (
              <div className="word-rail">
                {wordsForTone.map(wordChip)}
                {lockedWordsForTone.map(lockedWordChip)}
              </div>
            ) : (
              <p className="vis-free-hint">Select the tones you want to practice</p>
            )}
          </div>
        </div>

        {/* --------------------------------------------------- desktop */}
        <div className="visualiser-panel">
          <div className="vis-readouts">
            {accuracyReadout}
            {recognizedReadout}
          </div>

          {popoverTab === "free" && freeAttempts.length > 0 && (
            <AttemptThumbs
              attempts={freeAttempts}
              selectedId={selectedAttemptId}
              onSelect={setSelectedAttemptId}
            />
          )}

          {coachPanel("coach-practise-desktop")}

          {!coachPlan && <div className="vis-tone-picker">{desktopTonePickerPanel}</div>}

          {!coachPlan && filtering && (
            <div className="word-strip">
              {wordsForTone.map(wordChip)}
              {lockedWordsForTone.map(lockedWordChip)}
            </div>
          )}
        </div>

        {tonePopoverOpen && (
          <div className="tone-popover-backdrop" onClick={() => setTonePopoverOpen(false)}>
            <div className="tone-popover" onClick={(e) => e.stopPropagation()}>
              {mobileTonePickerPanel}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
