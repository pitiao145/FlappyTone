import { tuning } from "../game/tuning.ts";
import { loadRuler, saveRuler, seedRuler, withHalves, withLearnedScale } from "../game/playerRuler.ts";
import { loadVoiceStart, quickStartSettings, saveVoiceStart, type VoicePreset } from "../game/voiceStart.ts";
import { saveRoom, type RoomVerdict } from "../game/tuner.ts";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { track, trackFirstSeoTouch, trackSpeechStyle } from "../analytics/client";
import { seoSource } from "../site/pageAnalytics.ts";
import { detectInAppBrowser } from "../lib/inAppBrowser";
import { InAppBrowserPrompt } from "../ui/InAppBrowserPrompt";
import { getTier, useTier } from "../data/tier.ts";
import { postCoachRun, uploadLocalCoachHistoryOnce } from "../data/coachRuns.ts";
import type { MicSurface, TrackedScreen } from "../analytics/session.ts";
import { adoptInventory, inventorySpeaker, loadInventory } from "../audio/inventory";
import { getPlayTicket, invalidatePlayTicket } from "../audio/clipToken";
import { MicError, type MicErrorKind } from "../audio/mic";
import { isIOS } from "../audio/platform";
import { ensurePlaybackCtx } from "../audio/reference";
import { ensureMic, getMicSession, MicCancelled, stopMic } from "../audio/session";
import { incrementDailyRuns, loadDailyRuns, refreshServerDailyRuns } from "../game/dailyLimit.ts";
import { getAccount, syncAccount } from "../data/account.ts";
import { dismissDemoNotice, importDemoRuns, pendingDemoNotice } from "../data/demoImport.ts";
import { noteAccount } from "../data/accountScope.ts";
import { loadRoster } from "../data/speakers.ts";
import { fetchCatalog } from "../data/words.ts";
import { resolveSpeaker } from "../game/voice.ts";
import { AUTH_TOAST_TEXT, subscribeAuthToast, type AuthToastKind } from "../data/authToast.ts";
import { getSupabase } from "../data/supabase.ts";
import { usePurchaseReturn } from "../data/purchaseReturn.ts";
import { noteReminderClick } from "../data/reminders.ts";
import {
  averageRangeHalves,
  COOLDOWN_TRACKING_WINDOW,
  INITIAL_TRACKING_WINDOW,
  recalibrationSuggestion,
  recordTrackedRun,
} from "../game/recalibration.ts";
import type { RunSnapshot } from "../game/run";
import { recordRun } from "../game/runHistory.ts";
import { recordPlay } from "../game/streak.ts";
import { recordCountedRun, type CountedRunResult } from "../game/comeBack.ts";
import {
  effectiveSpeechStyle,
  loadLastLevel,
  loadProficiency,
  loadRecalTracking,
  loadSettings,
  resetRecalTracking,
  loadWordMix,
  saveLastLevel,
  saveProficiency,
  saveRecalTracking,
  saveSettings,
  type CalibrationSettings,
  type LevelChoice,
} from "../game/settings";
import type { Proficiency } from "../game/tiers.ts";
import type { RangeHalves } from "../pitch/calibration.ts";
import type { RunStats } from "../game/scoring";
import { BrowserHint } from "../ui/BrowserHint";
import { Calibration } from "../ui/Calibration";
import { VoiceChoice } from "../ui/VoiceChoice.tsx";
import { VoiceTuner } from "../ui/VoiceTuner.tsx";
import { Game, type GameHandle } from "../ui/Game";
import { GameOver } from "../ui/GameOver";
import { EarlyBirdModal, type EarlyBirdSurface } from "../ui/EarlyBirdModal.tsx";
import { FeedbackWidget } from "../ui/FeedbackWidget.tsx";
import { HowTo } from "../ui/HowTo";
import { Loading } from "../ui/Loading";
import { LevelSelect } from "../ui/LevelSelect.tsx";
import { ModeSelect } from "../ui/ModeSelect.tsx";
import { UpdatePage } from "../ui/UpdatePage.tsx";
import type { HomeNotice } from "../ui/homeNotices.ts";
import { PlayHome, type PlayIntent } from "../ui/PlayHome";
import { arrivalTarget, type ArrivalTarget } from "../ui/toolEntry.ts";
import { PierreNote, PREVIEW_TARGETED } from "../ui/PierreNote.tsx";
import { armNote, checkNote, takeNoteCheck, type NoteCopy } from "../data/note.ts";
import type { Tone } from "../game/gates.ts";
import { Profile } from "../ui/Profile.tsx";
import { Coach } from "../ui/Coach.tsx";
import type { CoachPlan, PractiseState } from "../ui/CoachPractise.tsx";
import { weakestTone, type CoachCardVariant } from "../ui/GameOverParts.tsx";
import type { CoachResult } from "../game/coach.ts";
import { appendCoachHistory, coachForRun, habitJustFixed, loadCoachHistory, saveFix, saveLastCoach } from "../game/coachStore.ts";
import { toneBreakdown } from "../game/scoring.ts";
import { Progress } from "../ui/Progress.tsx";
import { ResetPassword } from "../ui/ResetPassword.tsx";
import { Settings } from "../ui/Settings";
import { SilentModeGate } from "../ui/SilentModeGate.tsx";
import { TutorialDone } from "../ui/TutorialDone.tsx";
import { Visualiser } from "../ui/Visualiser";
import { micErrorCopy } from "../ui/micErrors";
import { parseChallengeName } from "../share/shareName.ts";
import { GameNav, type NavTab } from "./GameNav.tsx";
import { TonederScreen } from "./TonederScreen.tsx";
import { flappedOpenYear, hasFlappedParam } from "../flapped/slides.ts";
import type { FlappedSource } from "../flapped/FlappedStory.tsx";
import { parsePairKey } from "../toneder/cta.ts";
import "../App.css";


export type Screen =
  | "play"
  | "modes"
  | "howto"
  | "calibrate"
  | "finetune"
  | "voiceChoice"
  | "tuner"
  | "levelSelect"
  | "silentGate"
  | "tutorial"
  | "seeding"
  | "tutorialdone"
  | "game"
  | "drill"
  | "learn"
  | "pairs"
  | "gameover"
  | "settings"
  | "visualiser"
  | "progress"
  | "profile"
  | "coach"
  | "resetPassword"
  | "toneder"
  | "update"
  | "lab"
  | "devlogin";

/** What Play/Tutorial (from the Play tab or Settings) route through. */
type StartIntent = PlayIntent | "visualiser";

/**
 * Screens that show the Feedback tab. An allow-list, not a deny-list, so a new
 * screen stays tab-free until someone decides otherwise. Deliberately absent:
 * every live run (game/tutorial/drill/learn/pairs), the visualiser, and the
 * calibration flow — all mic-live, where the tab would compete with the
 * player's voice for attention. `gameover` is in on purpose: it is where a
 * player notices something went wrong.
 */
const FEEDBACK_SCREENS: ReadonlySet<Screen> = new Set<Screen>([
  "play",
  "modes",
  "levelSelect",
  "howto",
  "tutorialdone",
  "gameover",
  "settings",
  "progress",
  "profile",
  "toneder",
  "update",
]);

/**
 * Brief 54: screens that take the whole phone. The bottom nav is hidden on
 * them (mobile only; the desktop sidebar stays): the calibration flow and
 * every live run, where a stray tap on a tab would leave mid-flow. A paused
 * run is left from its own pause menu.
 */
const FOCUS_SCREENS: ReadonlySet<Screen> = new Set<Screen>([
  "tuner",
  "calibrate",
  "finetune",
  "seeding",
  "game",
  "tutorial",
  "drill",
  "learn",
  "pairs",
]);

/** iOS (any browser, installed or not): the phone shell skips the home-bar
 * padding there (App.css, `.is-ios`; DECISIONS.md "No home-bar padding on iOS"). */
const IS_IOS = isIOS();

/** Screens on which the run's canvas is showing (Game's `hidden` is false). */
const RUN_SCREENS: ReadonlySet<Screen> = new Set<Screen>(["game", "tutorial", "drill", "learn", "pairs"]);

/** Which nav item should read as active for a given screen. */
function navTabFor(screen: Screen): NavTab {
  switch (screen) {
    case "visualiser":
      return "visualiser";
    case "progress":
      return "progress";
    case "coach":
      return "coach";
    // Brief 59: Settings lives in Profile, TONEder in Play.
    case "profile":
    case "howto":
    case "settings":
    case "resetPassword":
      return "profile";
    case "toneder":
      return "play";
    default:
      return "play";
  }
}

/**
 * The dev Lab is a separate instance of the game for tuning, and it must not
 * reach a player. Loading it lazily behind `import.meta.env.DEV` means Rollup
 * drops the whole subtree — Lab, tuning UI, Capture — from a
 * production build rather than merely hiding the button.
 */
const Lab = import.meta.env.DEV
  ? lazy(() => import("../dev/Lab.tsx").then((m) => ({ default: m.Lab })))
  : null;

/**
 * The magic-link login is Phase 2 groundwork, not a shipped feature — players
 * are anonymous today. Gated the same way as the Lab, and for the same reason:
 * a login that is merely hidden is still a login that shipped.
 */
/** Brief 64: the year recap, its own chunk, loaded on open. */
const FlappedHost = lazy(() => import("../flapped/FlappedHost.tsx"));

const DevLogin = import.meta.env.DEV
  ? lazy(() => import("../dev/DevLogin.tsx").then((m) => ({ default: m.DevLogin })))
  : null;

/**
 * What the landing page asked for on its way here, if anything.
 *
 * Only ever a *hint* for the initial tab, never an instruction to start:
 * `ensureMic()` needs a user gesture (iOS Safari grants `getUserMedia` inside
 * the click and nowhere else), and a gesture on the previous page does not
 * survive the navigation. `visualiser` is the only intent that needs special
 * handling for that reason — it opens onto the Visualiser tab, and the
 * player's first tap there is the gesture (see `visualiserMicReady` below).
 * `leaderboard`/`pairs`/`pricing` all land on a screen that only reads data —
 * Progress, Modes, Profile — never opens the mic on arrival, so they can be
 * honoured directly with no calibration handoff at all.
 */
function initialIntent(): "visualiser" | "leaderboard" | "pairs" | "pricing" | null {
  try {
    const intent = new URLSearchParams(window.location.search).get("intent");
    if (intent === "visualiser" || intent === "leaderboard" || intent === "pairs" || intent === "pricing") {
      return intent;
    }
  } catch {
    /* no window (tests) */
  }
  return null;
}

/**
 * Brief 52: the tone or pair a `?intent=visualiser&tone=<id>` link (the tone
 * visualizer tool's signup CTAs) asked the Visualiser to open on. Null for
 * a missing or unknown id: the Visualiser opens on its home.
 */
function initialArrival(): ArrivalTarget | null {
  try {
    return arrivalTarget(window.location.search);
  } catch {
    /* no window (tests) */
    return null;
  }
}

/** Whether this load is the return trip from Lemon Squeezy checkout. */
function isPurchaseReturn(): boolean {
  try {
    return new URLSearchParams(window.location.search).get("purchased") === "1";
  } catch {
    /* no window (tests) */
    return false;
  }
}

/**
 * The score a `?c=<score>` share link is challenging the player to beat —
 * see docs/flappytone-SPEC-share.md "Part 3". Read once on mount, then
 * stripped from the URL (see the `landed` effect below) so a refresh mid-
 * session doesn't re-trigger the banner.
 */
export const CHALLENGE_SCORE_MAX = 1_000_000;

/** Pure parsing/clamping, split out from `challengeScore()` so it's testable without a `window`. */
export function parseChallengeScore(search: string): number | null {
  const raw = new URLSearchParams(search).get("c");
  if (raw === null) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
  if (n <= 0 || n > CHALLENGE_SCORE_MAX) return null;
  return n;
}

function challengeName(): string | null {
  try {
    return parseChallengeName(window.location.search);
  } catch {
    /* no window (tests) */
  }
  return null;
}

function challengeScore(): number | null {
  try {
    return parseChallengeScore(window.location.search);
  } catch {
    /* no window (tests) */
  }
  return null;
}

/**
 * Canvas resolution — computed live from the real viewport, not a fixed
 * constant, on both mobile and desktop. `window.innerHeight` (not CSS
 * `100svh`) is what makes this correct: it already excludes browser chrome
 * and updates on `resize` as that chrome shows/hides, whereas the CSS-only
 * formula this replaced used a static, worst-case reserve and came out
 * narrower than the device on ordinary mobile browser tabs (Safari/Chrome's
 * toolbars ate more of `100svh` than the reserve assumed), leaving side
 * gutters that only disappeared once installed as a chromeless PWA.
 *
 * Both mobile and desktop just take the whole viewport minus the nav —
 * width and height are independent, no aspect ratio is preserved or
 * enforced either way. Mobile's nav is a bottom bar (MOBILE_NAV_RESERVE
 * comes off height); desktop's is a sidebar (STAGE_MARGIN_DESKTOP is a
 * bottom breathing margin, width is capped at CANVAS_W_DESKTOP instead).
 *
 * Both rendering and Run's world math (`this.width` in run.ts) key off
 * these, so this is what actually makes the canvas fill the screen, not
 * just the CSS box it sits in — see `difficultyFor` in run.ts, which scales
 * `scrollSpeed` by `width / CANVAS_W_REF` so a differently-sized canvas
 * doesn't change cue timing (gates would otherwise reach the bird later
 * relative to their reference audio, since only the world scrolls faster in
 * step with the canvas).
 */
const CANVAS_W_REF = 420;
const CANVAS_W_DESKTOP = 900;
/** Keep in sync with --nav-mobile-h in tokens.css. */
const MOBILE_NAV_RESERVE = 72;
/** Keep in sync with --stage-margin-desktop in tokens.css. */
const STAGE_MARGIN_DESKTOP = 28;
/** Keep in sync with .game-screen's desktop padding-top in App.css. */
const GAME_TOP_PADDING_DESKTOP = 24;

function computeCanvasSize(mainEl?: HTMLElement | null) {
  if (typeof window === "undefined") {
    return {
      w: CANVAS_W_REF,
      h: Math.round((CANVAS_W_REF * 16) / 9),
      desktop: false,
    };
  }
  if (window.matchMedia("(min-width: 720px)").matches) {
    return {
      w: CANVAS_W_DESKTOP,
      h: Math.round(window.innerHeight - STAGE_MARGIN_DESKTOP),
      desktop: true,
    };
  }
  // Prefer the laid-out `.app-main` — on mobile it's the flex region above
  // the in-flow nav (--nav-mobile-pct), so measuring it matches the stage.
  // Fallback still subtracts MOBILE_NAV_RESERVE before first layout.
  // Content box, not clientWidth/Height alone: those include padding, and a
  // padded `.app-main` (the home-bar reserve) made the stage that much taller
  // than its room, clipping the bottom of the run (toasts cut in half).
  if (mainEl && mainEl.clientWidth > 0 && mainEl.clientHeight > 0) {
    const cs = getComputedStyle(mainEl);
    const px = (v: string) => parseFloat(v) || 0;
    return {
      w: mainEl.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight),
      h: mainEl.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom),
      desktop: false,
    };
  }
  return {
    w: window.innerWidth,
    h: Math.round(window.innerHeight - MOBILE_NAV_RESERVE),
    desktop: false,
  };
}

/**
 * Tracks the viewport (breakpoint, width, height) computeCanvasSize needs.
 * On mobile, observes `.app-main` so the stage matches the fixed shell
 * rather than overshooting into a page scroll.
 */
function useCanvasSize(mainRef: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState(computeCanvasSize);
  useEffect(() => {
    const onChange = () => setSize(computeCanvasSize(mainRef.current));
    onChange();
    const el = mainRef.current;
    const ro = el ? new ResizeObserver(onChange) : null;
    if (el && ro) ro.observe(el);
    const mq = window.matchMedia("(min-width: 720px)");
    mq.addEventListener("change", onChange);
    window.addEventListener("resize", onChange);
    window.visualViewport?.addEventListener("resize", onChange);
    return () => {
      ro?.disconnect();
      mq.removeEventListener("change", onChange);
      window.removeEventListener("resize", onChange);
      window.visualViewport?.removeEventListener("resize", onChange);
    };
  }, [mainRef]);
  return size;
}

/**
 * The game — the whole of what `/app` serves.
 *
 * There is no landing page in here. The marketing site is a separate entry
 * (`/`, `src/LandingApp.tsx`), which is why this file no longer decides
 * between the two on load: reaching this URL at all *is* the decision.
 */
export default function GameApp({ recovery = false }: { recovery?: boolean }) {
  const tier = useTier();
  // Every later event carries the player's effective speech style, so charts
  // can split by it even for players who never open Settings.
  useEffect(() => {
    trackSpeechStyle(effectiveSpeechStyle(tier));
  }, [tier]);
  // Brief 60: a Pro player's local coach history goes to the server once.
  useEffect(() => {
    if (tier === "pro") void uploadLocalCoachHistoryOnce();
  }, [tier]);
  // The note-from-Pierre card: the Play home asks the server whether this
  // player has a note (api/note.ts): a targeted note Pierre wrote for this
  // account, or the generic one. It asks once when a signed-in player first
  // reaches it in this page load (brief 38), and after each finished run or
  // TONEder round.
  // Dev only: `/app?note` shows the generic card at once, `/app?note=targeted`
  // the targeted one with brief 36's copy; both write nothing (hard rule 7).
  const noteParam = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("note") : null;
  const notePreview = import.meta.env.DEV && noteParam !== null;
  const [noteOpen, setNoteOpen] = useState(notePreview);
  const [noteCopy, setNoteCopy] = useState<NoteCopy | undefined>(
    import.meta.env.DEV && noteParam === "targeted" ? PREVIEW_TARGETED : undefined,
  );
  const closeNote = useCallback(() => setNoteOpen(false), []);
  // Brief 64, "Your <year>, Flapped": open Dec 26 to Jan 15. Dev and Vercel
  // previews open it any day (real account); dev also has seeded players via
  // `?flapped=pro|free|mini` (hard rule 7).
  const flappedYearNow = flappedOpenYear(new Date(), window.location.hostname, import.meta.env.DEV);
  const [flapped, setFlapped] = useState<FlappedSource | null>(null);
  const closeFlapped = useCallback(() => setFlapped(null), []);
  // The Play-home card and the Progress card follow that year; the bell keeps the real window.
  const openFlapped = useMemo(
    () => (flappedYearNow === null ? null : (source: FlappedSource) => setFlapped(source)),
    [],
  );
  useEffect(() => {
    const search = window.location.search;
    if (!hasFlappedParam(search)) return;
    const q = new URLSearchParams(search);
    const seed = q.get("flapped");
    q.delete("flapped");
    q.delete("wrapped");
    const rest = q.toString();
    history.replaceState(null, "", rest ? `?${rest}` : window.location.pathname);
    if (flappedYearNow === null) return;
    if (import.meta.env.DEV && seed) {
      void import("../dev/flappedSeed.ts").then((m) => {
        (globalThis as { __ftFlappedInput?: unknown }).__ftFlappedInput = m.flappedSeed(seed);
        setFlapped("link");
      });
      return;
    }
    setFlapped("link");
    // Once, on mount: the arrival link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const mainRef = useRef<HTMLDivElement>(null);
  const { w: CANVAS_W, h: CANVAS_H, desktop } = useCanvasSize(mainRef);
  // A run's own top breathing room on desktop (App.css's .game-screen
  // padding-top) — trimmed off the stage's own height budget rather than
  // added on top of it, so the frame still ends at the same bottom margin.
  // PlayHome uses this too, matched to Game's height rather than the raw
  // CANVAS_H, even though it has no padding-top of its own to budget for.
  // Calibration keeps the full CANVAS_H.
  const GAME_CANVAS_H = desktop ? CANVAS_H - GAME_TOP_PADDING_DESKTOP : CANVAS_H;

  const [settings, setSettings] = useState<CalibrationSettings | null>(() =>
    loadSettings(),
  );
  // Honoured even when uncalibrated: `<Visualiser>` itself still needs
  // settings to mount (see its required prop), but the tap-gate/calibrate
  // path below (`visualiserMicReady`, `openVisualiser`) gets an uncalibrated
  // first-time arrival there anyway instead of stranding it on Play — a
  // share link has to work on a session that has never opened the mic yet.
  // `leaderboard`/`pairs`/`pricing` need no such handoff (see `initialIntent`'s
  // doc comment) — they just pick a different initial screen.
  const [updateNotice, setUpdateNotice] = useState<HomeNotice | null>(null);
  const [settingsFocus, setSettingsFocus] = useState<"speechStyle" | "theme" | "reminders" | null>(null);
  const [screen, setScreen] = useState<Screen>(() => {
    // A reset-password link: AuthGate caught PASSWORD_RECOVERY before this mounted.
    if (recovery) return "resetPassword";
    switch (initialIntent()) {
      case "visualiser":
        return "visualiser";
      case "leaderboard":
        return "progress";
      case "pairs":
        return "modes";
      case "pricing":
        return "profile";
      default:
        return "play";
    }
  });
  /**
   * Brief 50: the Visualiser draws on the learned scale (new foundation),
   * read from storage when it opens; it never teaches it. Keyed on the screen,
   * so a scale a run just learned shows on the next visit.
   */
  const visualiserSettings = useMemo(
    () => (screen === "visualiser" && settings && tuning().playerRulerV2 ? withLearnedScale(settings) : null),
    [screen, settings],
  );
  // Fires on every screen change (sent when "Usage analytics" is on).
  // "lab"/"devlogin" are dev-only and excluded from TrackedScreen, so they
  // are skipped here rather than widening that type for two screens that
  // never reach a production build (CLAUDE.md hard rule 7).
  useEffect(() => {
    if (screen === "lab" || screen === "devlogin") return;
    track({ type: "screen_viewed", screen: screen as TrackedScreen });
  }, [screen]);
  // Any tier: the server decides (a targeted note may go to Pro; the generic
  // one is free-only and re-checks activity and show rules). No "still on
  // Play" guard: a targeted note is used up the moment the server answers, so
  // the answer is always kept; the card renders only on Play (see below), so
  // a player who left Play meanwhile sees it when they come back.
  // A paid player is asked once per page load (targeted notes only).
  // The open check waits for a signed-in tier: `tier` starts as "guest" and
  // only becomes free/pro once `refreshTier()` has read the restored session,
  // and this effect re-runs on that change, so a too-early Play home keeps the
  // check pending instead of losing it. Guests are never asked on open (the
  // server refuses anonymous sessions anyway). `settings !== null` keeps it
  // off an uncalibrated device: there Play leads into the mic, calibration
  // and tutorial first-run flow, and the check waits for a later Play home.
  // The dev previews skip it, so they never claim a real note or swap copy.
  const noteOpenReady = tier !== "guest" && settings !== null && !notePreview;
  useEffect(() => {
    if (screen !== "play" || !takeNoteCheck(tier === "pro", noteOpenReady)) return;
    void checkNote().then(({ show, note }) => {
      if (!show) return;
      setNoteCopy(note);
      setNoteOpen(true);
    });
  }, [screen, tier, noteOpenReady]);
  /**
   * Whether the mic session backing the Visualiser screen is actually open.
   * Landing here via `onNavigate("visualiser")` (a real click) only ever
   * flips `screen` to "visualiser" *after* `ensureMic()` resolves, so this
   * starts true for that path. Landing here via `?intent=visualiser` from
   * the landing page (see `initialIntent`) sets `screen` straight to
   * "visualiser" with no click behind it at all — `ensureMic()` was never
   * called, so without this flag `<Visualiser>` mounted believing the mic
   * was already open (its own comment says so) and just sat deaf until the
   * player happened to hit the mute button twice. This starts false in that
   * case so a tap gate renders instead, and that tap is the real gesture —
   * whether or not `settings` exists yet: the tap gate below covers both
   * "mic not open" and "not calibrated" with the same `openVisualiser` call.
   */
  /**
   * Brief 52: the tool's tone or pair, read once on mount (before the URL is
   * stripped) and kept until the Visualiser has opened on it, so it survives
   * the tap gate and a first-time calibration on the way.
   */
  const [arrival, setArrival] = useState<ArrivalTarget | null>(() => initialArrival());
  const [visualiserMicReady, setVisualiserMicReady] = useState(
    () => initialIntent() !== "visualiser" || getMicSession() !== null,
  );
  const [stats, setStats] = useState<RunStats | null>(null);
  /** Brief 55: the daily-goal count after the run on the end screen; null for uncounted modes. */
  const [dailyGoal, setDailyGoal] = useState<CountedRunResult | null>(null);
  /**
   * The target score a `?c=<score>` share link asked this session to beat.
   * Captured once on mount (read before the URL is stripped, see the
   * `landed` effect) and left as plain state — unlike `pendingRef`'s
   * visualiser intent, nothing here has to be "consumed" on the way through
   * calibration/tutorial, it just needs to survive, which state already
   * does since none of those screens unmount GameApp.
   */
  const [challengeScoreState] = useState<number | null>(() => challengeScore());
  /** Who set that score (`?n=`), so the banner reads "Pierre scored" rather than "Someone". */
  const [challengeNameState] = useState<string | null>(() => challengeName());
  /**
   * What GameOver should offer, if anything — decided here, once the
   * tracking window for this run fills. Not the raw measurement: see
   * `recalibration.ts` for why judging a single run's measured range was
   * replaced with judging the average of a multi-run window.
   */
  const [recalSuggestion, setRecalSuggestion] = useState<RangeHalves | null>(
    null,
  );
  /** True when the shown offer is the first one (post-calibration, after 1 game). */
  const [recalFirst, setRecalFirst] = useState(false);
  const [tutorialDone, setTutorialDone] = useState(false);
  // Which success copy the tutorialdone screen shows: the standalone tutorial
  // ends on "Good job", the calibration-flow tutorial on "Your grid is ready"
  // and leads into the guided tutorial, "calibrationVisualiser" is the same
  // moment reached via `?intent=visualiser`/a manual Visualiser tap and skips
  // straight there instead (see `onRunOver`'s calibratingRef branch).
  const [doneVariant, setDoneVariant] = useState<
    "tutorial" | "calibration" | "calibrationVisualiser" | "calibrationChallenge"
  >("tutorial");
  const [error, setError] = useState<string | null>(null);
  const [earlyBird, setEarlyBird] = useState<{
    surface: EarlyBirdSurface;
    feature: string;
  } | null>(null);
  /**
   * Opens the EarlyBird modal. Purely a state-setter — every call site tracks
   * its own specifically-named PostHog event before calling this, so each CTA
   * across Progress/Profile/the daily-limit gate is distinguishable in
   * PostHog by event name alone, not just by the `surface`/`feature` this
   * still carries (that pair only survives to tag the modal's own
   * `earlybird_pay_click`, once the player gets that far).
   */
  const openEarlyBird = useCallback((surface: EarlyBirdSurface, feature: string) => {
    setEarlyBird({ surface, feature });
  }, []);
  /**
   * `?purchased=1` means the player is back from Lemon Squeezy checkout.
   * The webhook that grants access may not have landed yet, so this only
   * ever resolves to "confirmed" or "still syncing" — never "failed" (see
   * `purchaseReturn.ts`). Read once on mount; the strip effect below removes
   * the param so a reload doesn't re-show the banner.
   */
  // Brief 56: opened from the streak email's link (?src=remind).
  useEffect(() => noteReminderClick(), []);
  const [purchaseReturnActive] = useState(() => isPurchaseReturn());
  const purchaseReturnState = usePurchaseReturn(purchaseReturnActive);
  const [purchaseReturnDismissed, setPurchaseReturnDismissed] = useState(false);
  useEffect(() => {
    if (!purchaseReturnActive) return;
    try {
      const params = new URLSearchParams(window.location.search);
      params.delete("purchased");
      const next = params.toString();
      history.replaceState(null, "", next ? `?${next}` : window.location.pathname);
    } catch {
      /* no window (tests) */
    }
  }, [purchaseReturnActive]);
  // Auto-dismiss the banner 5s after it reaches a terminal state — never
  // while still "checking", or it could vanish mid-poll and look like the
  // purchase silently failed.
  useEffect(() => {
    if (purchaseReturnState !== "confirmed" && purchaseReturnState !== "pending") return;
    const timer = setTimeout(() => setPurchaseReturnDismissed(true), 5000);
    return () => clearTimeout(timer);
  }, [purchaseReturnState]);
  /**
   * "Signed in."/"Signed out." — fired from `AccountCard` via `authToast.ts`,
   * shown here at the shell level so it survives whichever tab triggered it.
   * Same auto-dismiss rule as the purchase banner; a second toast while one
   * is up replaces it and restarts the 5s clock (no queue).
   */
  const [authToast, setAuthToast] = useState<AuthToastKind | null>(null);
  /**
   * Brief 50: how many demo rounds this account imported, for Play home's
   * one-time "saved" line (0 = none). Shown on the next Play home, then
   * gone for good once the player leaves it.
   */
  const [demoSaved, setDemoSaved] = useState(0);
  const demoSavedShownRef = useRef(false);
  useEffect(() => {
    if (demoSaved <= 0) return;
    if (screen === "play") {
      demoSavedShownRef.current = true;
      dismissDemoNotice();
    } else if (demoSavedShownRef.current) {
      setDemoSaved(0);
    }
  }, [screen, demoSaved]);
  useEffect(() => subscribeAuthToast(setAuthToast), []);
  useEffect(() => {
    if (!authToast) return;
    const timer = setTimeout(() => setAuthToast(null), 5000);
    return () => clearTimeout(timer);
  }, [authToast]);
  /**
   * A reset-password link opens with `detectSessionInUrl` and Supabase fires
   * `PASSWORD_RECOVERY` on the client, not a URL param — the only reliable
   * hook for "this load is a recovery link, not an ordinary return visit."
   * Subscribed once at the shell level so it can route from any screen.
   */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const supabase = getSupabase();
    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setScreen("resetPassword");
      // A ticket carries the tier it was minted for, so any event that could
      // mean a tier change (signup, sign-out, a session refresh) must drop it
      // — otherwise the player keeps their old entitlements until it expires
      // on its own, up to half an hour later. Deliberately unconditional
      // rather than filtered to a specific event list: invalidation is cheap
      // (it only clears a cache, it never fetches) and a stray extra drop on
      // an unrelated event like INITIAL_SESSION costs one `/token` call the
      // next time a clip is needed, not a refetch storm — concurrent callers
      // still share one in-flight mint.
      invalidatePlayTicket();
    });
    return () => sub.subscription.unsubscribe();
  }, []);
  /**
   * True once the day's 5 free "game" runs (see `incrementDailyRuns` in
   * `onRunOver` below) are used up. Tutorial and the visualiser are never
   * gated — only a fresh or retried "game" run checks this, right before it
   * would otherwise start.
   */
  const dailyLimitReached = useCallback(() => {
    const daily = loadDailyRuns();
    return daily.count >= daily.limit;
  }, []);
  /** Where to go once calibration finishes, when Play/Tutorial routed through it. */
  const pendingRef = useRef<StartIntent | null>(null);
  /**
   * Set by GameOver's "view full leaderboard" link, read once when Progress
   * mounts. Also seeded true by `?intent=leaderboard` — the initial `screen`
   * state above already lands on "progress" for that intent, this is what
   * gets it scrolled straight to the board section rather than the top.
   */
  const progressLeaderboardRef = useRef(initialIntent() === "leaderboard");
  /** Brief 55: the end screen's weekly line opens Progress at tone accuracy. */
  const progressAccuracyRef = useRef(false);
  /**
   * True while the tutorial that immediately follows a calibration is running:
   * its measured range seeds the grid (calibration itself only sites the centre
   * and leaves a provisional ±5 board — the sweeps are gone). A tutorial replayed
   * from Settings has this false and never touches the saved range.
   */
  const calibratingRef = useRef(false);
  /**
   * Render-readable twin of `calibratingRef`, so the calibration tutorial can be
   * told to auto-start (skip its intro card) without reading a ref during render.
   * Kept in lockstep with the ref at every set site.
   */
  const [autoStartTutorial, setAutoStartTutorial] = useState(false);
  /** The mode of the run that just ended — drives Retry. */
  const lastModeRef = useRef<"game" | "tutorial" | "drill" | "learn" | "pairs">("game");
  /** The tone a "drill" run is pinned to. Set by ModeSelect, read by <Game>. */
  const drillToneRef = useRef<Tone | null>(null);
  /** The combo a "pairs" run is pinned to, or null to shuffle. Set by ModeSelect, read by <Game>. */
  const pairComboRef = useRef<Tone[] | null>(null);
  /**
   * The "game" intent `startPlay` is routing through `levelSelect` for, or
   * null once resolved. Kept separate from `pendingRef` (the calibration
   * gate's own "where next") since both gates can fire in the same call —
   * calibration first, then this one — and each needs its own memory of
   * "what was I about to start".
   */
  const pendingLevelIntentRef = useRef<StartIntent | null>(null);
  /** This play's chosen TOCFL level/Mix, from `LevelSelect`. Read by <Game>. */
  const levelChoiceRef = useRef<LevelChoice | null>(null);
  const gameRef = useRef<GameHandle>(null);
  /**
   * True from the moment a "game"/"tutorial" run actually starts until it
   * genuinely ends (finished, out of hearts, or quit from the pause menu) —
   * not the same thing as `screen === "game"`. `<Game>` now renders (hidden
   * via CSS, not unmounted) for as long as this is true, so switching to
   * another nav tab mid-run keeps its `Run` instance alive instead of
   * destroying it: the run-owning effect in Game.tsx only tears down on
   * unmount, and a nav tab used to force exactly that by making `screen`
   * stop matching "game"/"tutorial". `onNavigate` pauses (never stops) the
   * mic and calls `gameRef.current?.pause()` before navigating away while
   * this is true, so the hidden run freezes rather than playing on unseen.
   */
  const [gameAlive, setGameAlive] = useState(false);
  /**
   * This session's "game" run count — shown in the pause menu ("run N").
   * Bumped on every fresh visit to a game run (Play, Retry); an in-game
   * Restart bumps its own local copy instead, since it never reaches here.
   */
  const gameRunNumberRef = useRef(0);

  /**
   * Bumped on every deliberate navigation. An in-flight `ensureMic` compares
   * it after awaiting, so a Retry that resolves *after* the player pressed
   * Home can never drop them into a run they left.
   */
  const navRef = useRef(0);
  /**
   * What to do once the silent-mode gate's mic grant succeeds — set by
   * `requestMicAndThen`, consumed and cleared by `confirmSilentGate`.
   */
  const micGateResumeRef = useRef<(() => void | Promise<void>) | null>(null);
  /** Who the gate's mic request is for, for the `mic` event's `surface`. */
  const micGateSurfaceRef = useRef<MicSurface>("app");
  /** Whether the gate's "OK" button is mid-`ensureMic()`. */
  const [silentGateBusy, setSilentGateBusy] = useState(false);
  /**
   * The last mic failure the gate can help with in place (blocked, or the mic
   * held by another app). The player stays on the gate with "Try again".
   */
  const [micFailure, setMicFailure] = useState<MicErrorKind | null>(null);

  const goHome = useCallback(() => {
    navRef.current += 1;
    stopMic();
    setGameAlive(false);
    // Whatever `openVisualiser`/`startPlay` was routing toward calibration
    // for is abandoned the moment we land on Play — otherwise a cancelled
    // calibration or a quit mid-tutorial leaves a stale intent for some
    // later, unrelated onboarding to pick up and misroute on.
    pendingRef.current = null;
    setScreen("play");
  }, []);

  /**
   * Routes any mic-needing destination through the silent-mode gate first
   * instead of opening the mic on the spot. `resume` is whatever the caller
   * used to do right after `ensureMic()` resolved — see `SilentModeGate.tsx`'s
   * own doc comment for why the mic can no longer open on the player's very
   * first tap (it ducks iOS output volume in a way the gate's own warning
   * would then be too late to fix).
   */
  const requestMicAndThen = useCallback((resume: () => void | Promise<void>, surface: MicSurface = "app") => {
    micGateResumeRef.current = resume;
    micGateSurfaceRef.current = surface;
    setError(null);
    setMicFailure(null);
    setScreen("silentGate");
  }, []);

  /**
   * `SilentModeGate`'s "OK" button — the one place `ensureMic()` is called
   * from now. `gen` mirrors `retry`'s old staleness guard: if the player
   * leaves (`goHome`, which bumps `navRef`) while this is mid-flight, the
   * stale resolution is dropped rather than dropping the player into a
   * screen they already left.
   */
  const confirmSilentGate = useCallback(async () => {
    setSilentGateBusy(true);
    const gen = ++navRef.current;
    try {
      void ensurePlaybackCtx(); // resume cue-playback ctx in-gesture (reference.ts)
      // A mic already open (the tutorial before a first scored run) may have
      // a suspended context, and `ensureMic` returns it as it is. Resume it
      // here, inside this tap: since brief 35 removed the first-run notice,
      // this OK is the last gesture before the run starts (hard rule 4).
      const open = getMicSession()?.ctx;
      if (open && open.state !== "running") void open.resume();
      await ensureMic(micGateSurfaceRef.current);
      if (gen !== navRef.current) return;
      const resume = micGateResumeRef.current;
      micGateResumeRef.current = null;
      await resume?.();
    } catch (err) {
      if (gen !== navRef.current) return;
      if (err instanceof MicCancelled) {
        goHome();
        return;
      }
      const kind = err instanceof MicError ? err.kind : "unknown";
      setError(micErrorCopy(kind));
      // Blocked or busy: stay on the gate, which shows how to fix it and a
      // "Try again" that asks again inside its own tap.
      if (kind === "permission-denied" || kind === "in-use") {
        setMicFailure(kind);
        return;
      }
      goHome();
    } finally {
      setSilentGateBusy(false);
    }
  }, [goHome]);

  /**
   * The pause menu's "quit" exit from a "game" run. Recorded (with a
   * "quit" outcome) so it shows up in run history — unlike a
   * finished/out_of_hearts run, it deliberately does NOT call
   * `incrementDailyRuns()`: quitting shouldn't cost the player one of
   * their 5 daily free runs. Tutorial quits are neither recorded nor
   * counted, same as `onRunOver`. Drill runs are recorded the same way
   * ("game" or "drill" — real, scored practice); Learn quits are neither
   * recorded nor counted, same as tutorial.
   */
  const onRunQuit = useCallback((snap: RunSnapshot | null) => {
    if (
      snap &&
      (lastModeRef.current === "game" ||
        lastModeRef.current === "drill" ||
        lastModeRef.current === "pairs")
    ) {
      recordRun(snap, "quit");
      recordCountedRun(snap.stats);
    }
    goHome();
  }, [goHome]);

  /**
   * The hidden or backgrounded run was ended as abandoned (brief 31): `Game`
   * has sent `run_end` and the run log and released the mic. Record it
   * locally like a quit, drop the run, and leave the player where they are —
   * on Progress, Settings, etc. Only a player still on the run's own screen
   * (the page was hidden over it) lands on Play home, never on a frozen
   * canvas. The mic is not stopped here: if the Visualiser is in front, it
   * owns the mic now.
   */
  const onRunAbandon = useCallback((snap: RunSnapshot | null) => {
    if (
      snap &&
      (lastModeRef.current === "game" ||
        lastModeRef.current === "drill" ||
        lastModeRef.current === "pairs")
    ) {
      recordRun(snap, "quit");
      recordCountedRun(snap.stats);
    }
    navRef.current += 1;
    setGameAlive(false);
    setScreen((s) => {
      if (s !== "game" && s !== "tutorial" && s !== "drill" && s !== "learn" && s !== "pairs") return s;
      pendingRef.current = null;
      return "play";
    });
  }, []);

  /**
   * No mic call here any more — see `SilentModeGate.tsx`. `opts.drillTone` is
   * only meaningful (and required) for `intent === "drill"`; `opts.pairCombo`
   * only for `intent === "pairs"` — both set by ModeSelect before this fires.
   */
  /** Brief 50: which tuner view Settings opened ("full" calibration or "adjust" one part). */
  const [tunerStart, setTunerStart] = useState<"full" | "adjust">("full");
  /**
   * Brief 57: where calibration's Done and Cancel lead. Settings opens it by
   * default; the mic card's "Check my voice" opens it from a run (back to
   * Play) or from the Visualiser (back there).
   */
  const tunerReturnRef = useRef<"settings" | "play" | "visualiser">("settings");

  /**
   * "Check my voice" (brief 57): the full calibration, room first. Called
   * inside the card's tap, so the cue-playback context resumes in-gesture
   * (the 媽 / 馬 examples) and the mic, already open, stays open.
   */
  const openTunerFrom = useCallback((from: "play" | "visualiser") => {
    void ensurePlaybackCtx();
    const audio = getMicSession()?.ctx;
    if (audio && audio.state === "suspended") void audio.resume();
    pendingRef.current = null;
    tunerReturnRef.current = from;
    setTunerStart("full");
    setScreen(tuning().playerRulerV2 ? "tuner" : "calibrate");
  }, []);

  /** The run ends like a quit (recorded and counted the same), then calibration. */
  const onRunCheckVoice = useCallback((snap: RunSnapshot | null) => {
    if (
      snap &&
      (lastModeRef.current === "game" ||
        lastModeRef.current === "drill" ||
        lastModeRef.current === "pairs")
    ) {
      recordRun(snap, "quit");
      recordCountedRun(snap.stats);
    }
    navRef.current += 1;
    setGameAlive(false);
    openTunerFrom("play");
  }, [openTunerFrom]);

  const leaveTuner = useCallback(() => {
    const to = tunerReturnRef.current;
    tunerReturnRef.current = "settings";
    if (to === "play") goHome();
    else setScreen(to);
  }, [goHome]);
  /** The options of the start that the voice choice interrupted (Drill tone, Pairs combo). */
  const pendingOptsRef = useRef<{ drillTone?: Tone; pairCombo?: Tone[] | null } | undefined>(undefined);

  /**
   * Brief 50 quick start: settings from a voice preset, saved on this device,
   * and a fresh learned scale that starts fast. Returns the new settings.
   */
  const applyQuickStart = useCallback((p: VoicePreset): CalibrationSettings => {
    const s = quickStartSettings(p);
    saveSettings(s);
    saveRuler(seedRuler(s));
    setSettings(s);
    return s;
  }, []);

  /**
   * The settings to fly on: the saved ones, else (new foundation on) a quick
   * start from a voice the landing demo already chose on this device. Null
   * when the player must still choose (or calibrate, on the old foundation).
   */
  const settingsOrQuickStart = useCallback((): CalibrationSettings | null => {
    if (settings) return settings;
    if (!tuning().playerRulerV2) return null;
    const saved = loadVoiceStart();
    return saved ? applyQuickStart(saved) : null;
  }, [settings, applyQuickStart]);
  /** Dev shots (brief 59) call this from an effect set up earlier. */
  const settingsOrQuickStartRef = useRef(settingsOrQuickStart);
  settingsOrQuickStartRef.current = settingsOrQuickStart;

  const startPlay = useCallback(
    (intent: StartIntent, opts?: { drillTone?: Tone; pairCombo?: Tone[] | null }) => {
      // Drill and Pairs are real, scored practice like Classic, so they're
      // gated the same way; Learn isn't (see the plan: it doesn't cost a
      // daily run).
      if (
        (intent === "game" || intent === "drill" || intent === "pairs") &&
        dailyLimitReached()
      ) {
        track({ type: "daily_limit_reached", trigger: "start" });
        openEarlyBird("daily-limit", "daily-limit");
        return;
      }
      setTutorialDone(false);
      setError(null);
      // A user-initiated start (incl. a Settings tutorial replay) never seeds
      // the grid; only the tutorial routed to from onCalibrated does.
      calibratingRef.current = false;
      setAutoStartTutorial(false);
      if (intent === "lab") {
        // Dev tooling — the Lab supplies its own fallback calibration.
        setScreen("lab");
        return;
      }
      if (intent !== "visualiser") lastModeRef.current = intent;
      drillToneRef.current = opts?.drillTone ?? null;
      pairComboRef.current = opts?.pairCombo ?? null;
      if (intent === "game" || intent === "drill" || intent === "learn" || intent === "pairs") {
        gameRunNumberRef.current += 1;
      }
      // Playing without calibration would map the player's voice through a
      // stranger's f0 centre. Calibrate first, then continue to the run —
      // and calibration needs the mic too, so it goes through the gate.
      if (!settingsOrQuickStart()) {
        pendingRef.current = intent;
        // Brief 50: on the new foundation a new player picks a voice once
        // (one tap) instead of calibrating; calibration lives in Settings.
        if (tuning().playerRulerV2) {
          pendingOptsRef.current = opts;
          setScreen("voiceChoice");
          return;
        }
        requestMicAndThen(() => setScreen("calibrate"));
        return;
      }
      // "game" alone routes through the TOCFL/proficiency picker first — Drill
      // and Pairs already have their own tone/combo sub-pickers in
      // ModeSelect, and Learn/Tutorial aren't level-scoped. Re-shown every
      // play (unlike calibration's once-only gate): proficiency is
      // remembered, but the level is a fresh choice each time, per Pierre's
      // brainstorm. The silent-mode gate sits *after* this picker for "game"
      // (see `onLevelChosen`) — right before the run actually starts.
      if (intent === "game") {
        pendingLevelIntentRef.current = intent;
        setScreen("levelSelect");
        return;
      }
      requestMicAndThen(() => {
        setGameAlive(true);
        setScreen(intent);
      });
    },
    [settingsOrQuickStart, dailyLimitReached, openEarlyBird, requestMicAndThen],
  );

  /** The voice choice's tap: save it, start from the preset, and carry on to what the player asked for. */
  const onVoiceChosen = useCallback(
    (p: VoicePreset) => {
      saveVoiceStart(p);
      applyQuickStart(p);
      track({ type: "setting_changed", key: "voice_start", value: p });
      const intent = pendingRef.current;
      const opts = pendingOptsRef.current;
      pendingRef.current = null;
      pendingOptsRef.current = undefined;
      if (intent === "visualiser") {
        requestMicAndThen(async () => {
          const audio = getMicSession()?.ctx;
          if (audio && audio.state === "suspended") await audio.resume();
          setVisualiserMicReady(true);
          setScreen("visualiser");
        }, "app-visualiser");
        return;
      }
      if (!intent) {
        setScreen("play");
        return;
      }
      // Undo startPlay's own bookkeeping for the interrupted start; it runs again now.
      if (intent === "game" || intent === "drill" || intent === "learn" || intent === "pairs") {
        gameRunNumberRef.current -= 1;
      }
      startPlay(intent, opts);
    },
    [applyQuickStart, requestMicAndThen, startPlay],
  );

  /**
   * `LevelSelect`'s confirm: saves the (possibly changed) proficiency to
   * Settings, remembers this level choice for next time (per proficiency —
   * see `saveLastLevel`), stashes the choice for `<Game>` to read, and — for
   * "game" this is the point right before the run itself, so the silent-mode
   * gate (and the mic it opens) sits here rather than earlier on PlayHome's tap.
   */
  const onLevelChosen = useCallback((proficiency: Proficiency, level: LevelChoice | null) => {
    saveProficiency(proficiency);
    if (level !== null) saveLastLevel(proficiency, level);
    levelChoiceRef.current = level;
    const intent = pendingLevelIntentRef.current;
    pendingLevelIntentRef.current = null;
    if (!intent) {
      setScreen("play");
      return;
    }
    requestMicAndThen(() => {
      setGameAlive(true);
      setScreen(intent);
    });
  }, [requestMicAndThen]);

  /**
   * TutorialDone's buttons, across all variants that lead into another run
   * rather than back to Play. The calibration-flight screen's "Let's try it
   * out" (`intent: "game"`) goes straight into a real classic-mode run;
   * its "Tutorial first" (`intent: "tutorial"`) takes the guided teaching
   * tutorial first. The plain "tutorial" variant's "Let's play" — reached
   * both from that guided tutorial and from a standalone tutorial run
   * (Settings replay, ModeSelect) — also goes straight into a game rather
   * than landing on the Play home screen. No mic call here any more —
   * `startPlay` routes through the silent-mode gate itself for both intents
   * (via `requestMicAndThen`, or via `onLevelChosen` for "game").
   */
  const startFromTutorialDone = useCallback(
    (intent: "game" | "tutorial") => {
      startPlay(intent);
    },
    [startPlay],
  );

  const onCalibrated = useCallback((s: CalibrationSettings) => {
    setSettings(s);
    track({ type: "calib_done" });
    // Calibration now only sites the centre and leaves a provisional ±5 board;
    // the grid's real range is measured by the tutorial that follows (up ← the
    // T1 gates, down ← the T3 gates). Route into it. `onRunOver`'s tutorial
    // branch seeds the grid from those tones, then lands on the Play screen —
    // where the player's next tap is a fresh gesture to open the mic for a real
    // run (hard rule 4: never reopen the mic without one). The pending intent
    // is dropped for that reason for "game"/"drill"/"learn"; the player
    // re-taps Play. "visualiser" is the one exception — the measuring flight
    // below still needs to run (it's what actually produces the grid), but
    // `onRunOver`'s calibratingRef branch reads this pending value once that
    // flight ends and skips the guided teaching tutorial in favour of
    // `finishCalibrationForVisualiser`, landing on the Visualiser instead.
    if (pendingRef.current !== "visualiser") pendingRef.current = null;
    calibratingRef.current = true;
    setAutoStartTutorial(true);
    lastModeRef.current = "tutorial";
    setGameAlive(true);
    setScreen("tutorial");
  }, []);

  /** Brief 59: this run's coach read (game over card C). */
  const [coachResult, setCoachResult] = useState<CoachResult | null>(null);
  /** Brief 59: the practise plan the visualiser opens with; null = plain visualiser. */
  const [coachPlan, setCoachPlan] = useState<CoachPlan | null>(null);
  /** Brief 59, dev shots only: a practise state to open on. */
  const [coachInitial, setCoachInitial] = useState<PractiseState | null>(null);
  /** Brief 59: the visualiser visit's source, for `visualiser_session.source`. */
  const visualiserSourceRef = useRef<"coach" | "nav" | "gameover">("nav");

  const onRunOver = useCallback((snap: RunSnapshot) => {
    // Game.tsx has already stopped the mic.
    setGameAlive(false);
    if (lastModeRef.current === "tutorial") {
      setTutorialDone(true);
      if (calibratingRef.current) {
        calibratingRef.current = false;
        setAutoStartTutorial(false);
        // Seed the grid from the tones just flown: up from the T1 gates, down
        // from the T3 gates (run.ts `measuredRange`). A null range (the player
        // stayed silent through the run) keeps the provisional ±5 board — the
        // in-game backstop corrects it over real runs.
        // Brief 44 (off in production): a flight that heard too little first
        // or third tone starts from the standard halves, not the ±5 board.
        const ruler = tuning().playerRulerV2;
        const halves =
          snap.measuredRange ??
          (ruler ? { up: tuning().gridUpSemitones, down: tuning().gridDownSemitones } : null);
        const seeded =
          halves && settings
            ? {
                ...settings,
                rangeSemitones: halves.up,
                rangeDownSemitones: halves.down,
              }
            : settings;
        if (seeded) {
          saveSettings(seeded);
          setSettings(seeded);
          // The flight's own gates are already in the ruler's pools (Game.tsx);
          // its halves are set from the measured tones, as before.
          if (ruler && halves) saveRuler(withHalves(loadRuler(seeded), halves.up, halves.down));
        }
        // A brief loading beat so the last gate doesn't snap straight to the
        // Play screen (which read as broken). The seeding is instant; the pause
        // is for legibility. An effect advances "seeding" → "tutorialdone".
        // `pendingRef` still says "visualiser" here if that's what routed an
        // uncalibrated player through this whole flow (see `openVisualiser`/
        // `onCalibrated`) — skip the guided teaching tutorial in that case,
        // it's specific to the scored game, not the visualiser. A cold
        // challenge-link arrival (`challengeScoreState`) gets its own
        // variant for the same reason "visualiser" does — it's still headed
        // into a real run, just with challenge-aware copy (TutorialDone).
        setDoneVariant(
          pendingRef.current === "visualiser"
            ? "calibrationVisualiser"
            : challengeScoreState != null
              ? "calibrationChallenge"
              : "calibration",
        );
        setScreen("seeding");
        return;
      }
      setDoneVariant("tutorial");
      setScreen("tutorialdone");
      return;
    }
    setStats(snap.stats);
    // Brief 59: the coach reads the run (local only, no server for free).
    {
      const breakdown = toneBreakdown(snap.stats);
      const weak = weakestTone(breakdown);
      const coach = coachForRun(snap.gateLog, breakdown, weak ? { tone: weak.tone, pct: weak.pct } : null);
      // The coach's memory (local history, Pro server rows) holds counted runs
      // only, like stats: Learn is recognition practice, not a voice record.
      const counted =
        lastModeRef.current === "game" || lastModeRef.current === "drill" || lastModeRef.current === "pairs";
      // Brief 60, Pro: did this run fix a habit (gone 3 runs)? Read before appending.
      if (counted && getTier() === "pro") coach.fixed = habitJustFixed(loadCoachHistory(), coach);
      setCoachResult(coach);
      if (coach.tone !== null) saveLastCoach(coach);
      if (counted) {
        appendCoachHistory(coach);
        void postCoachRun(coach);
      }
    }
    if (challengeScoreState != null) {
      track({
        type: "challenge_resolved",
        target: challengeScoreState,
        score: snap.stats.score,
        beaten: snap.stats.score >= challengeScoreState,
      });
    }
    // Drill and Pairs are real, scored practice — count the same as Classic.
    // Learn is deliberately excluded from all three (history, daily limit,
    // streak): it's unscored-pressure recognition practice, not a run the
    // Progress tab's per-tone accuracy or the free-tier counter should read
    // as real pronunciation performance.
    setDailyGoal(null);
    if (
      lastModeRef.current === "game" ||
      lastModeRef.current === "drill" ||
      lastModeRef.current === "pairs"
    ) {
      recordRun(snap, snap.stats.hearts <= 0 ? "out_of_hearts" : "finished");
      // Brief 55: the daily goal (3 counted runs today = bonus XP, once).
      // Local cache only; the server's counted_runs replaces it on refresh.
      const goal = recordCountedRun(snap.stats);
      setDailyGoal(goal);
      if (goal.goalJustCompleted) track({ type: "daily_goal_completed", runs_today: goal.runsToday });
      // The next Play home may ask the server for the note-from-Pierre card.
      armNote();
      // Only a completed run (finished or out of hearts) counts against the
      // free tier — a quit shouldn't cost the player one of their 5 daily
      // runs. See `onRunQuit` below, which deliberately does not call this.
      incrementDailyRuns();
      // Same trigger advances the local daily streak (quits don't count).
      recordPlay();
      // An account's run reaches the server from `Game.tsx`'s `reportRunEnd`
      // (once, through the outbox); the two writes above are only the local
      // cache until the server's numbers replace it (brief 05).
    }

    // Windowed recalibration check — see recalibration.ts. Only a completed,
    // non-tutorial run reaches here, so tutorial runs never pollute the
    // window (the early return above already routed those away).
    const tracking = recordTrackedRun(loadRecalTracking(), snap.measuredRange);
    if (tuning().playerRulerV2) {
      // Brief 44: the grid learns in play, so the windowed "recalibrate?"
      // offer would fight it. Off while the player ruler is on.
      setRecalSuggestion(null);
    } else if (tracking.samples.length >= tracking.windowSize) {
      // The first offer is the one closed off the initial window (1 game after
      // calibration); every later window is a cooldown. Drives friendlier copy.
      const isFirst = tracking.windowSize === INITIAL_TRACKING_WINDOW;
      const avg = averageRangeHalves(tracking.samples);
      const suggestion =
        avg && settings ? recalibrationSuggestion(settings, avg) : null;
      setRecalSuggestion(suggestion);
      setRecalFirst(isFirst);
      if (suggestion) track({ type: "recal_offered" });
      saveRecalTracking({ windowSize: COOLDOWN_TRACKING_WINDOW, samples: [] });
    } else {
      setRecalSuggestion(null);
      saveRecalTracking(tracking);
    }

    setScreen("gameover");
  }, [settings, challengeScoreState]);

  const retry = useCallback(() => {
    if (
      (lastModeRef.current === "game" ||
        lastModeRef.current === "drill" ||
        lastModeRef.current === "pairs") &&
      dailyLimitReached()
    ) {
      track({ type: "daily_limit_reached", trigger: "retry" });
      openEarlyBird("daily-limit", "daily-limit");
      return;
    }
    requestMicAndThen(() => {
      if (
        lastModeRef.current === "game" ||
        lastModeRef.current === "drill" ||
        lastModeRef.current === "learn" ||
        lastModeRef.current === "pairs"
      ) {
        gameRunNumberRef.current += 1;
      }
      // drillToneRef/pairComboRef are untouched — a Drill/Pairs retry flies
      // the same tone/combo.
      setGameAlive(true);
      setScreen(lastModeRef.current);
    });
  }, [dailyLimitReached, openEarlyBird, requestMicAndThen]);

  // The post-calibration loading beat: hold the "personalising your grid"
  // screen briefly, then land on the tutorial success screen. Cleared if the
  // screen changes first.
  useEffect(() => {
    if (screen !== "seeding") return;
    const t = setTimeout(() => setScreen("tutorialdone"), 2800);
    return () => clearTimeout(t);
  }, [screen]);

  /**
   * `landed` is recorded here rather than on a click because the interesting
   * case is the tester who arrives and does nothing: without it, they are
   * indistinguishable from someone who never opened the game. It means "the
   * game opened": past the login gate, so a signed-out visitor sends
   * `auth_screen_viewed` instead, and `landed` after signing up. A visit to
   * the marketing page is a `$pageview` on the other entry.
   */
  useEffect(() => {
    // The client itself is started in `src/app/main.tsx`, before the login gate.
    // Read `ref` before it's stripped below — `landed` is the only place
    // share-driven traffic is visible at all (see AnalyticsEvent's own
    // comment: PostHog's own URL/referrer fields are stripped from every
    // gameplay event by before_send's allowlist).
    let isShareRef = false;
    try {
      isShareRef = new URLSearchParams(window.location.search).get("ref") === "share";
    } catch {
      /* no window (tests) */
    }
    // `?src=` — the route-table page whose CTA sent the player here (see
    // `appLink.ts`). Validated against the table, recorded once as a
    // first-touch person property and on `landed`, then stripped below.
    // Like `?intent=`, it never starts anything.
    const seo = seoSource(typeof window === "undefined" ? "" : window.location.search);
    if (seo) trackFirstSeoTouch(seo.path, seo.angle);
    // The tone test's funnel CTA: which pair it said the player confuses.
    // The game can't start filtered to it yet, so this is attribution only.
    if (seo?.path === "/tools/tone-test") {
      const weak = parsePairKey(new URLSearchParams(window.location.search).get("weak"));
      track({ type: "app_open", source: "tone-test", weak_pair: weak ?? "none" });
    }
    track({
      type: "landed",
      ...(isShareRef ? { ref: "share" as const } : {}),
      ...(seo ? { seoPage: seo.path, seoAngle: seo.angle } : {}),
    });
    // In-app browsers: once per /app load, nothing for a normal browser.
    // The `in_app_browser` super property itself is set at PostHog start.
    try {
      const inApp = detectInAppBrowser(navigator.userAgent);
      if (inApp.app !== "none") {
        track({ type: "inapp_prompt", app: inApp.app, platform: inApp.platform, action: "detected" });
      }
    } catch {
      /* no navigator (tests) */
    }
    if (challengeScoreState != null) {
      track({ type: "challenge_landed", target: challengeScoreState });
    }
    // Strip `c`/`n`/`ref`/`src`/`openExternalBrowser` (already captured above — the
    // last is only ever read by LINE's own WebView, see share.ts's
    // challengeUrl) so a refresh mid-session doesn't re-trigger the "beat X"
    // banner or double-count `landed`'s ref.
    try {
      const params = new URLSearchParams(window.location.search);
      if (
        params.has("c") ||
        params.has("n") ||
        params.has("ref") ||
        params.has("src") ||
        params.has("word") ||
        params.has("weak") ||
        params.has("tone") ||
        params.has("cta") ||
        params.has("openExternalBrowser")
      ) {
        params.delete("src");
        params.delete("word");
        params.delete("tone");
        params.delete("cta");
        params.delete("weak");
        params.delete("c");
        params.delete("n");
        params.delete("ref");
        params.delete("openExternalBrowser");
        const next = params.toString();
        history.replaceState(null, "", next ? `?${next}` : window.location.pathname);
      }
    } catch {
      /* no window (tests) */
    }
    const saved = loadSettings();
    // The clip inventory, started here so it has landed by the time a run is
    // constructed — the Run needs its words synchronously, at the moment the
    // first gates spawn. A failure resolves to an empty inventory and the game
    // falls back to the tuning defaults; nothing here can block a run.
    void loadInventory();
    // ...and, in parallel, resolve the stored voice preference to a speaker.
    // Deliberately *not* awaited before the fetch above: with a one-voice
    // roster the answer is always the default, so making every cold start wait
    // on a roster round trip would cost the first gate its clip to change
    // nothing. When it does resolve to another voice, that catalog replaces
    // this one through `adoptInventory`, which anything already holding a run
    // picks up through `Run.setWords`.
    void loadRoster().then((roster) => {
      const id = resolveSpeaker(roster, saved?.voice ?? null)?.id;
      if (!id || id === inventorySpeaker()) return;
      void fetchCatalog({ speaker: id }).then((words) => adoptInventory(id, words));
    });
    // The play ticket the clips Worker wants, minted alongside the inventory so
    // the first gate's clip fetch does not also pay for a /token round trip.
    // A plain fetch — it touches no AudioContext, so it is safe outside a user
    // gesture (hard rule 4) — and it never throws: no ticket just means the
    // cues are synthetic.
    void getPlayTicket();
    // Fire-and-forget, signed-in-only, never blocking render: refresh the
    // cached server run count so a returning player's daily count is right
    // before their first run, post any run still in the outbox, and replace
    // the local stats cache with the server's (`syncAccount`, brief 05).
    void getAccount().then((account) => {
      // Brief 34: which account this browser holds now. A different one from
      // last time runs the account-change steps before anything reads them.
      noteAccount(account.status === "permanent" ? account.userId : null);
      if (account.status !== "permanent") return;
      // Brief 50: a new account's parked demo rounds go into the run outbox
      // first, so the `syncAccount()` below posts them and reads them back.
      const imported = importDemoRuns(account);
      if (imported > 0) track({ type: "demo_runs_imported", count: imported });
      setDemoSaved(pendingDemoNotice(account.userId));
      void refreshServerDailyRuns();
      void syncAccount();
    });
  }, []);

  /**
   * Nav-tab clicks.
   *
   * Mid-run (`gameAlive`), every tab — including Play itself — has to leave
   * the hidden `<Game>` in a state it can come back to: `gameRef.current
   * .pause()` freezes its loop and suspends (never stops) the mic, so the
   * `Run` and its score/hearts/gates survive underneath whatever screen the
   * player looks at next. Tapping Play again goes straight back to the
   * paused run (`lastModeRef.current`, "game" or "tutorial") instead of
   * `PlayHome` — there's a run to resume, not a new one to start.
   *
   * Visualiser is the one tab that needs a live mic feed of its own — this
   * click is its gesture (iOS Safari grants `getUserMedia`/`resume()` only
   * inside one), whether or not the player has calibrated yet: uncalibrated
   * routes through the calibration gate first, calibrated goes straight
   * there. `ensureMic()` is a no-op if a session is already open (including
   * one just suspended by pausing a live game), so this is safe to call
   * every time; the explicit `resume()` after it is what actually wakes a
   * suspended context back up; Visualiser has no such call of its own since
   * it never expected to inherit an already-suspended session.
   *
   * Every other tab has no business holding the mic open when there is no
   * run to protect — it releases one if a session exists, rather than
   * leaving it (and its OS-level indicator) running in the background while
   * browsing Settings/Profile/Progress. Screens that need it later for their
   * own reasons (Play's buttons, Settings' recalibrate/tutorial links) open
   * a fresh one themselves, inside their own click handler.
   */
  /**
   * Routes through the silent-mode gate, then opens (or reuses) the mic
   * session and lands on the Visualiser screen — shared by the nav bar's own
   * click and the intent-arrival tap gate below, so there is exactly one
   * place that knows how to get there. On a failed grant, `confirmSilentGate`
   * calls `goHome()`, which already clears `pendingRef`.
   */
  const openVisualiser = useCallback(() => {
    // Every caller is a tap (nav, the arrival tap gate, TutorialDone): unlock
    // cue playback here too, so a tool arrival's word can play itself once
    // the Visualiser opens (brief 52; iOS resumes only inside a gesture).
    void ensurePlaybackCtx();
    if (gameAlive) gameRef.current?.pause();
    const s = settingsOrQuickStart();
    if (!s) pendingRef.current = "visualiser";
    if (!s && tuning().playerRulerV2) {
      // Brief 50: the voice choice first; its tap continues to the Visualiser.
      setScreen("voiceChoice");
      return;
    }
    requestMicAndThen(async () => {
      const audio = getMicSession()?.ctx;
      if (audio && audio.state === "suspended") await audio.resume();
      setVisualiserMicReady(true);
      setScreen(s ? "visualiser" : "calibrate");
    }, "app-visualiser");
  }, [settingsOrQuickStart, gameAlive, requestMicAndThen]);

  /**
   * `TutorialDone`'s "calibrationVisualiser" variant — a `?intent=visualiser`
   * arrival or a manual Visualiser tap that needed calibration first (see
   * `openVisualiser`/`onCalibrated`/`onRunOver`'s calibratingRef branch)
   * lands here once the grid is measured, skipping the guided teaching
   * tutorial entirely: that tutorial is specific to the scored game, not the
   * visualiser. This tap is the fresh gesture `openVisualiser` needs to
   * reopen the mic; settings are already set by now, so it lands straight on
   * the Visualiser screen rather than looping back through `calibrate`.
   */
  const finishCalibrationForVisualiser = useCallback(() => {
    pendingRef.current = null;
    openVisualiser();
  }, [openVisualiser]);

  // Dev only (hard rule 7): brief 54's screenshot harness (src/dev/shots/)
  // reaches the game-over screen without flying a whole run.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __ftShots?: unknown };
    w.__ftShots = {
      gameOver: (s: RunStats, goal?: CountedRunResult, coach?: CoachResult) => {
        setGameAlive(false);
        setStats(s);
        setCoachResult(coach ?? null);
        setDailyGoal(goal ?? null);
        setScreen("gameover");
      },
      // Brief 59: the coach's practise screen without a mic (headless shots).
      practise: (plan: CoachPlan, state?: PractiseState) => {
        setGameAlive(false);
        setSettings((s) => s ?? settingsOrQuickStartRef.current());
        setCoachPlan(plan);
        setCoachInitial(state ?? null);
        setVisualiserMicReady(true);
        setScreen("visualiser");
      },
    };
    return () => {
      delete w.__ftShots;
    };
  }, []);

  const onNavigate = useCallback(
    (tab: NavTab) => {
      if (tab === "visualiser") {
        // The nav opens the plain visualiser, never a stale practise plan.
        setCoachPlan(null);
        visualiserSourceRef.current = "nav";
        openVisualiser();
        return;
      }
      if (gameAlive) {
        gameRef.current?.pause();
        setScreen(tab === "play" ? lastModeRef.current : tab);
        return;
      }
      stopMic();
      setScreen(tab);
    },
    [gameAlive, openVisualiser],
  );

  /**
   * Brief 59: "Start the fix" (game over card C or the Coach tab) → the
   * visualiser's practise flow. Remembers the tone's % so the next game over
   * shows before → after. Called inside the tap (the visualiser needs a gesture).
   */
  const startFix = useCallback(
    (coach: CoachResult, from: "gameover" | "coach_tab") => {
      if (coach.tone === null) return;
      // No % for this tone (Pro "fix next" on a tone the last run did not fly): no "before".
      saveFix(coach.pct == null ? null : { tone: coach.tone, pct: Math.round(coach.pct) });
      setCoachPlan({ tone: coach.tone, habit: coach.habit, wordIds: coach.words.map((w) => w.wordId), why: coach.why });
      visualiserSourceRef.current = "coach";
      track({ type: "coach_practise_started", tone: coach.tone, from, words: coach.words.length });
      openVisualiser();
    },
    [openVisualiser],
  );

  /** Brief 59, dev only: `?coachCard=steps|line|compact` picks the card C fit for screenshots. */
  const coachVariant: CoachCardVariant | undefined = import.meta.env.DEV
    ? ((new URLSearchParams(window.location.search).get("coachCard") as CoachCardVariant | null) ?? undefined)
    : undefined;

  return (
    <div
      className={`app app-game${IS_IOS ? " is-ios" : ""}${FOCUS_SCREENS.has(screen) ? " is-focus" : ""}`}
    >
      <GameNav active={navTabFor(screen)} onNavigate={onNavigate} />
      <div className="app-main" ref={mainRef}>
        <div className="frame">
          {screen === "play" && <BrowserHint />}
          {screen === "play" && <InAppBrowserPrompt />}
          {screen === "play" && (
            <PlayHome
              calibrated={settings !== null}
              tutorialDone={tutorialDone}
              error={error}
              onStart={startPlay}
              onModes={() => setScreen("modes")}
              onToneder={() => setScreen("toneder")}
              canvasWidth={CANVAS_W}
              canvasHeight={GAME_CANVAS_H}
              challengeScore={challengeScoreState}
              challengeName={challengeNameState}
              demoSaved={demoSaved}
              onProgress={() => setScreen("progress")}
              flapped={openFlapped && flappedYearNow !== null ? { year: flappedYearNow, open: () => openFlapped("banner") } : undefined}
              onNotice={(n) => {
                if (n.action === "flapped") {
                  openFlapped?.("bell");
                } else if (n.action === "update" && n.update) {
                  setUpdateNotice(n);
                  setScreen("update");
                } else {
                  startPlay("game");
                }
              }}
              onReminders={tier === "guest" ? undefined : () => {
                setSettingsFocus("reminders");
                onNavigate("settings");
              }}
            />
          )}

          {screen === "modes" && (
            <ModeSelect
              error={error}
              onStart={startPlay}
              onBack={() => setScreen("play")}
              canvasWidth={CANVAS_W}
              canvasHeight={GAME_CANVAS_H}
            />
          )}

        {screen === "levelSelect" && (
          <LevelSelect
            initialProficiency={loadProficiency()}
            initialLevel={loadLastLevel(loadProficiency())}
            onConfirm={onLevelChosen}
            onBack={() => {
              pendingLevelIntentRef.current = null;
              setScreen("play");
            }}
          />
        )}

        {screen === "silentGate" && (
          <SilentModeGate
            busy={silentGateBusy}
            error={error}
            micFailure={micFailure}
            onConfirm={() => void confirmSilentGate()}
            onBack={() => {
              setError(null);
              goHome();
            }}
            canvasWidth={CANVAS_W}
            canvasHeight={GAME_CANVAS_H}
          />
        )}

        {screen === "seeding" && (
          <Loading label="We're personalising your grid for you…" />
        )}

        {screen === "tutorialdone" && (
          <TutorialDone
            variant={doneVariant}
            onDone={
              doneVariant === "calibrationVisualiser"
                ? finishCalibrationForVisualiser
                : () => startFromTutorialDone("game")
            }
            onSecondary={
              doneVariant === "calibration"
                ? () => startFromTutorialDone("tutorial")
                : undefined
            }
            canvasWidth={CANVAS_W}
            canvasHeight={GAME_CANVAS_H}
            challengeScore={challengeScoreState}
            challengeName={challengeNameState}
          />
        )}

        {screen === "update" && updateNotice?.update && (
          <UpdatePage title={updateNotice.title} update={updateNotice.update} onBack={() => setScreen("play")} />
        )}

        {screen === "howto" && <HowTo onBack={() => setScreen("settings")} />}

        {screen === "progress" && (
          <Progress
            onEarlyBird={(feature) => openEarlyBird("progress", feature)}
            leaderboardIntentRef={progressLeaderboardRef}
            accuracyIntentRef={progressAccuracyRef}
            flapped={openFlapped && flappedYearNow !== null ? { year: flappedYearNow, open: () => openFlapped("progress") } : undefined}
          />
        )}

        {screen === "coach" && (
          <Coach
            onStartFix={(c) => startFix(c, "coach_tab")}
            onPlay={() => startPlay("game")}
            onPricing={() => openEarlyBird("profile", "coach_pro")}
          />
        )}

        {screen === "profile" && (
          <Profile
            onSettings={() => setScreen("settings")}
            onEarlyBird={(feature) => openEarlyBird("profile", feature)}
            onSignedOut={() => setScreen("play")}
          />
        )}


        {screen === "settings" && (
          <Settings
            settings={settings}
            onRecalibrate={() => {
              pendingRef.current = null;
              tunerReturnRef.current = "settings";
              setTunerStart("full");
              setScreen(tuning().playerRulerV2 ? "tuner" : "calibrate");
            }}
            onAdjust={() => {
              pendingRef.current = null;
              tunerReturnRef.current = "settings";
              setTunerStart("adjust");
              setScreen("tuner");
            }}
            onFineTune={() => setScreen("finetune")}
            onForget={() => setSettings(null)}
            onTutorial={() => startPlay("tutorial")}
            onHowTo={() => setScreen("howto")}
            onSignedOut={() => setScreen("play")}
            focus={settingsFocus}
            onDevLab={import.meta.env.DEV ? () => startPlay("lab") : undefined}
            onDevLogin={import.meta.env.DEV ? () => setScreen("devlogin") : undefined}
          />
        )}

        {screen === "toneder" && (
          <TonederScreen
            onUpgrade={(from) => openEarlyBird("toneder", from === "cap" ? "toneder-cap" : "toneder-spoken")}
            onPlay={() => onNavigate("play")}
          />
        )}

        {screen === "resetPassword" && (
          <ResetPassword onDone={() => setScreen("play")} />
        )}

        {screen === "visualiser" && settings && visualiserMicReady && (
          // Same dimensions PlayHome gets (CANVAS_W x GAME_CANVAS_H) so the
          // .frame this renders into is pixel-identical to Play's — no
          // separate constants, no separate CSS formula. See the
          // `.visualiser-screen.game-stage` rule in App.css.
          <Visualiser
            settings={visualiserSettings ?? settings}
            tier={tier}
            canvasWidth={CANVAS_W}
            canvasHeight={GAME_CANVAS_H}
            onLocked={(feature) => openEarlyBird("visualiser", feature)}
            arrival={arrival}
            onArrivalUsed={() => setArrival(null)}
            onFlyIt={() => onNavigate("play")}
            onCheckVoice={() => openTunerFrom("visualiser")}
            key={coachPlan ? `coach-${coachPlan.tone}` : "plain"}
            coachPlan={coachPlan}
            coachInitial={import.meta.env.DEV ? coachInitial : null}
            source={visualiserSourceRef.current}
            onCoachExit={() => setCoachPlan(null)}
            onCoachDrill={(tone) => {
              track({ type: "coach_fix_drill_started", tone });
              setCoachPlan(null);
              startPlay("drill", { drillTone: tone });
            }}
          />
        )}

        {screen === "visualiser" && !(settings && visualiserMicReady) && (
          // Reached via `?intent=visualiser` from the landing page, which
          // arrives here with no click behind it (hard rule 4) — `<Visualiser>`
          // itself assumes the mic is already open, so it can't be mounted
          // yet, and it requires `settings` regardless. This tap is the real
          // gesture; it hands off to the same `openVisualiser()` the nav bar
          // uses, which routes an uncalibrated player through `calibrate`
          // first rather than requiring settings to already exist here — the
          // extra line below only shows for that uncalibrated case, since a
          // returning calibrated player just needs the mic re-opened.
          <div
            className="screen stage game-stage"
            style={{ width: CANVAS_W, height: GAME_CANVAS_H }}
          >
            <div className="overlay" onClick={openVisualiser}>
              {!settings && (
                <p>Before you can use the visualiser, we need to personalize the grid to your voice.</p>
              )}
              <p>Tap to start</p>
            </div>
          </div>
        )}

        {screen === "lab" && Lab && (
          <Suspense fallback={<p className="note">loading lab…</p>}>
            <Lab onBack={goHome} />
          </Suspense>
        )}

        {screen === "devlogin" && DevLogin && (
          <Suspense fallback={<p className="note">loading login…</p>}>
            <DevLogin onBack={goHome} />
          </Suspense>
        )}

        {screen === "voiceChoice" && (
          <VoiceChoice
            onChoose={onVoiceChosen}
            onBack={() => {
              pendingRef.current = null;
              pendingOptsRef.current = undefined;
              setScreen("play");
            }}
          />
        )}

        {/* Brief 50: calibration as a tuner, from Settings (and, brief 57,
            the mic card's "Check my voice"). A new calibration (full or one
            part) re-seeds the learned scale. Done and Cancel go back to
            where it was opened from (`leaveTuner`). */}
        {screen === "tuner" && (
          <VoiceTuner
            settings={settings}
            start={tunerStart}
            onDone={(s: CalibrationSettings, room: RoomVerdict | null) => {
              saveSettings(s);
              saveRuler(seedRuler(s));
              resetRecalTracking();
              if (room) saveRoom({ verdict: room, atMs: Date.now() });
              setSettings(s);
              leaveTuner();
            }}
            onCancel={leaveTuner}
          />
        )}

        {screen === "calibrate" && (
          <Calibration
            canvasWidth={CANVAS_W}
            canvasHeight={CANVAS_H}
            onDone={onCalibrated}
            onSaved={setSettings}
            onCancel={goHome}
          />
        )}

        {/* Settings → Fine-tune: the live preview and the sensitivity slider,
            seeded from what is already saved. Not part of the first run. */}
        {screen === "finetune" && settings && (
          <Calibration
            canvasWidth={CANVAS_W}
            canvasHeight={CANVAS_H}
            startAt="preview"
            existing={settings}
            onDone={(s) => {
              setSettings(s);
              setScreen("settings");
            }}
            onSaved={setSettings}
            onCancel={() => setScreen("settings")}
          />
        )}

        {/* Deliberately not inside the screen === "x" chain above: this has
            to stay mounted, just hidden, whenever a run is alive so that
            switching to another nav tab (or the mobile-resize dance a tab
            switch also triggers) never tears the Run down — see gameAlive's
            own comment and onNavigate. `hidden` (a plain `display: none` on
            Game's own root, not a wrapper — see its prop comment) rather
            than removing it, and it owns no key: the only way `gameAlive`
            goes false-then-true again is a genuinely new run (see
            startPlay/retry/onCalibrated), which already unmounts and
            remounts this by leaving and re-entering the tree. */}
        {gameAlive && settings && (
          <Game
            ref={gameRef}
            hidden={!RUN_SCREENS.has(screen)}
            mode={lastModeRef.current}
            drillTone={drillToneRef.current ?? undefined}
            pairCombo={pairComboRef.current}
            wordMix={lastModeRef.current === "game" ? loadWordMix() : undefined}
            proficiency={loadProficiency()}
            levelChoice={levelChoiceRef.current}
            autoStart={autoStartTutorial}
            settings={settings}
            canvasWidth={CANVAS_W}
            canvasHeight={GAME_CANVAS_H}
            onOver={onRunOver}
            onQuit={onRunQuit}
            onCheckVoice={onRunCheckVoice}
            onAbandon={onRunAbandon}
            runNumber={gameRunNumberRef.current}
          />
        )}

        {screen === "gameover" && stats && (
          <GameOver
            stats={stats}
            busy={false}
            onRetry={retry}
            onVisualiser={() => {
              setCoachPlan(null);
              visualiserSourceRef.current = "gameover";
              openVisualiser();
            }}
            coach={coachResult}
            onStartFix={coachResult?.tone ? () => startFix(coachResult, "gameover") : undefined}
            coachVariant={coachVariant}
            settings={settings}
            suggestion={recalSuggestion}
            suggestionIsFirst={recalFirst}
            onRecalibrate={setSettings}
            mode={lastModeRef.current}
            challengeScore={challengeScoreState}
            challengeName={challengeNameState}
            onViewFullLeaderboard={() => {
              progressLeaderboardRef.current = true;
              setScreen("progress");
            }}
            dailyGoal={dailyGoal}
            onToneStats={() => {
              progressAccuracyRef.current = true;
              setScreen("progress");
            }}
            onEarlyBird={(feature) => openEarlyBird("progress", feature)}
          />
        )}
        </div>
      </div>
      {purchaseReturnActive && !purchaseReturnDismissed && (
        <div
          className={`app-toast${purchaseReturnState === "confirmed" ? " app-toast-positive" : ""}`}
          role="status"
        >
          {purchaseReturnState === "checking" && "Confirming your purchase…"}
          {purchaseReturnState === "pending" &&
            "Your purchase is confirmed and still syncing. EarlyBird access will appear here shortly."}
          {purchaseReturnState === "confirmed" && "You're EarlyBird! Access unlocked, go practice those tones!"}
        </div>
      )}

      {authToast && (
        <div className="app-toast app-toast-positive" role="status">
          {AUTH_TOAST_TEXT[authToast]}
        </div>
      )}

      {FEEDBACK_SCREENS.has(screen) && !flapped && <FeedbackWidget screen={screen} />}

      {noteOpen && screen === "play" && <PierreNote onDone={closeNote} note={noteCopy} tier={tier} preview={notePreview} />}

      {flapped && flappedYearNow !== null && (
        <Suspense fallback={null}>
          <FlappedHost
            year={flappedYearNow}
            isPro={tier === "pro"}
            style={effectiveSpeechStyle(tier)}
            source={flapped}
            onClose={closeFlapped}
            onPlay={() => {
              // Inside the tap: the run's mic and audio need this gesture (hard rule 4).
              setFlapped(null);
              startPlay("game");
            }}
          />
        </Suspense>
      )}

      {earlyBird && (
        <EarlyBirdModal
          surface={earlyBird.surface}
          feature={earlyBird.feature}
          onClose={() => setEarlyBird(null)}
        />
      )}
    </div>
  );
}
