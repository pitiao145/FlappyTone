import { SITE_HREF } from "./appLink.ts";
import { brand } from "../brand.ts";
import { ThemeGateLoop } from "./ThemeGateLoop.tsx";
import { UpdateBanner } from "./UpdateBanner.tsx";
import { StreakCard } from "./StreakCard.tsx";
import { HomeBell } from "./HomeBell.tsx";
import type { HomeNotice } from "./homeNotices.ts";
import { TonederBadge } from "./TonederBadge.tsx";

const PAD = { viewBox: "0 0 24 24", "aria-hidden": true, className: "pill-icon" } as const;
const IconPlay = () => (
  <svg {...PAD}><path d="M7 5l12 7-12 7V5z" fill="currentColor" /></svg>
);
const IconModes = () => (
  <svg {...PAD}>
    <rect x="4" y="4" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
  </svg>
);
const IconTutorial = () => (
  <svg {...PAD}>
    <path d="M4 5.5C7 4 10 4.3 12 6c2-1.7 5-2 8-.5V19c-3-1.5-6-1.2-8 .5-2-1.7-5-2-8-.5V5.5zM12 6v13.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
  </svg>
);

/** "drill", "learn" and "pairs" are only ever started from ModeSelect, never
 * from a button here — kept in this union anyway since GameApp's
 * startPlay/lastModeRef treat all six uniformly. */
export type PlayIntent = "game" | "tutorial" | "lab" | "drill" | "learn" | "pairs";

interface Props {
  calibrated: boolean;
  tutorialDone: boolean;
  /** An error raised elsewhere (e.g. a failed Retry, or a failed mic grant on the silent-mode gate). */
  error: string | null;
  /**
   * Routes the intent onward — GameApp's `startPlay` decides whether it needs
   * calibration or the silent-mode confirm gate before the mic ever opens.
   * No mic call happens here any more: opening the mic on this very tap used
   * to duck the phone's output volume for the rest of the session (iOS
   * switches audio-session category the instant `getUserMedia` grants), so
   * the mic now only opens from the silent-mode gate's own "OK" tap — see
   * GameApp's `requestMicAndThen`.
   */
  onStart: (intent: PlayIntent) => void;
  /** Opens the Modes picker. No mic needed — only starting a run there does. */
  onModes: () => void;
  /** Brief 59: TONEder moved off the nav, next to Modes. */
  onToneder?: () => void;
  /** Matches the size Game/Calibration will actually open at — see GameApp's computeCanvasSize. */
  canvasWidth: number;
  canvasHeight: number;
  /** Non-null when this session arrived via a `?c=<score>` share link — see docs/flappytone-SPEC-share.md. */
  challengeScore: number | null;
  /** Who set it (`?n=` on the share link); null falls back to "Someone". */
  challengeName?: string | null;
  /** Demo rounds this account just imported (brief 50); 0 hides the line. */
  demoSaved?: number;
  /** Opens the Progress tab, from the "saved" line. */
  onProgress?: () => void;
  /** Opens Settings at the streak-reminder toggle (from the bell). */
  onReminders?: () => void;
  /** A bell row was tapped. */
  onNotice?: (notice: HomeNotice) => void;
  /** Brief 64: the pinned "Your <year>, Flapped" card, while it is open. */
  flapped?: { year: number; open: () => void };
}

/**
 * The Play tab's standby screen: the game's own frame, at rest, with Play and
 * Tutorial overlaid. Static for now — no live mic, no idle bird — so the
 * canvas-styled backdrop is just the frame's usual look with nothing moving
 * on it yet. Replaces the old Title screen: reaching this tab *is* the
 * decision to come play, so there is one screen here instead of two.
 */
export function PlayHome({
  calibrated,
  tutorialDone,
  error: externalError,
  onStart,
  onModes,
  onToneder,
  canvasWidth,
  canvasHeight,
  challengeScore,
  challengeName,
  demoSaved = 0,
  onProgress,
  onReminders,
  onNotice,
  flapped,
}: Props) {
  const error = externalError;

  return (
    <div className="stage game-stage playhome-stage">
      <div
        className="playhome-canvas"
        style={{ width: canvasWidth, height: canvasHeight }}
      >
        {/* Mobile only (CSS): the game nav has no brand link on the bottom
            bar, so this is the way back out to the marketing site. */}
        <a className="playhome-home-link" href={SITE_HREF} aria-label="Back to FlappyTone.com">
          <img src="/favicon.svg" alt="" width={60} height={60} />
        </a>
        <div className="screen playhome-overlay">
          <HomeBell onReminders={onReminders} onOpen={(n) => onNotice?.(n)} />
          {/* The bird flying one gate per tone, a different theme each. */}
          <ThemeGateLoop />
          {challengeScore != null && (
            <p className="prompt challenge-score">
              <strong>{challengeName ?? "Someone"} scored {challengeScore.toLocaleString()}.</strong>
              <br />
              Practice your Mandarin tones and try to beat them!
            </p>
          )}
          {/* Brief 50: a new account's imported demo rounds, as the Play home's
              pinned notification card (once per account, GameApp). */}
          {demoSaved > 0 && (
            <UpdateBanner
              id="demo-rounds-saved"
              label={brand.demoSaved.label}
              title={brand.demoSaved.line(demoSaved)}
              actionLabel={onProgress ? brand.demoSaved.link : undefined}
              onAction={onProgress}
            />
          )}
          {flapped && (
            <UpdateBanner
              id={`flapped-${flapped.year}`}
              label="New"
              title={`Your ${flapped.year}, Flapped is here`}
              body="Your year in tones. Watch it again anytime until Jan 15."
              actionLabel="Watch"
              onAction={flapped.open}
              dismissible={false}
            />
          )}
          <h1>{brand.name}</h1>
          {tutorialDone && <p className="prompt">Nice, ready to play?</p>}
          {/* Brief 55: the streak, one line above Play. Calibrated players
              only. (Brief 57 dropped the "First run starts with a short
              calibration" note: new players pick a voice now, and
              calibration is reached from Settings or the mic chip.) */}
          {calibrated && <StreakCard />}
          <div className="menu playhome-menu pills">
            <button className="primary pill-play" onClick={() => onStart("game")}>
              <IconPlay />
              <span>Play</span>
            </button>
            {onToneder && <TonederBadge onClick={onToneder} />}
            <button className="pill-mode" onClick={onModes}>
              <IconModes />
              <span>Modes</span>
            </button>
            <button className="pill-mode" onClick={() => onStart("tutorial")}>
              <IconTutorial />
              <span>Tutorial</span>
            </button>
          </div>
          {error && <p className="error">{error}</p>}
        </div>
      </div>
    </div>
  );
}
