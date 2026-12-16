import { useEffect, useMemo, useRef, useState } from "react";
import { levelFor, playerXpFrom, runXp } from "../game/xp.ts";
import { streakStatus } from "../game/streak.ts";
import {
  DAILY_GOAL_RUNS,
  DAILY_GOAL_XP,
  loadComeBack,
  capFirst,
  TONE_NAME,
  weeklyHeadline,
  type CountedRunResult,
} from "../game/comeBack.ts";
import type { Tone } from "../game/gates.ts";
import { SamplePlayerToneEvolution } from "./PlayerToneEvolution.tsx";
import { ToneCompare } from "./ToneCompare.tsx";
import { PRO_PRICE } from "./plan.ts";
import { useSessionVersion } from "../data/sessionVersion.ts";
import { THEMES } from "../game/themes.ts";
import { toneBreakdown, type RunStats } from "../game/scoring.ts";
import { loadRunHistory } from "../game/runHistory.ts";
import { loadDailyRuns } from "../game/dailyLimit.ts";
import { hasShownFeedbackToday, markFeedbackShown } from "../game/runFeedback.ts";
import type { RunMode } from "../game/run.ts";
import { hasToneAccuracy, ToneAccuracyBreakdown } from "./ToneAccuracyBreakdown.tsx";
import { track } from "../analytics/client.ts";
import {
  displayName,
  getBoard,
  hasJoined,
  joinBoard,
  myUserId,
  submitScore,
  type Board,
} from "../data/leaderboard.ts";
import { JoinBoardModal } from "./JoinBoardModal.tsx";
import { HighScoreModal } from "./HighScoreModal.tsx";
import { Leaderboard } from "./Leaderboard.tsx";
import { useTier } from "../data/tier.ts";
import type { AnalyticsEvent } from "../analytics/session.ts";
import { saveSettings, type CalibrationSettings } from "../game/settings.ts";
import type { RangeHalves } from "../pitch/calibration.ts";
import { CoachCard, CoachFixCard, GameOverHeader, weakestTone, type CoachCardVariant } from "./GameOverParts.tsx";
import type { CoachResult } from "../game/coach.ts";
import { ShareIcon } from "./icons.tsx";
import { renderShareCard } from "../share/renderCard.ts";
import { downloadShareCard, shareRunResult } from "../share/share.ts";
import { loadShareName, saveShareName } from "../share/shareName.ts";
import { ShareNameModal } from "./ShareNameModal.tsx";
import { ReminderAsk } from "./ReminderAsk.tsx";
import { NewsletterAsk } from "./NewsletterAsk.tsx";

type RunFeedbackSentiment = Extract<AnalyticsEvent, { type: "run_feedback" }>["sentiment"];

interface Props {
  stats: RunStats;
  /** True while the mic is reopening — stops a second Retry racing the first. */
  busy: boolean;
  onRetry: () => void;
  /** Into the visualiser — the "practise a tone with no timing pressure" shortcut. */
  onVisualiser: () => void;
  settings: CalibrationSettings | null;
  /**
   * What to offer, already decided by `App.tsx` from the windowed,
   * multi-run average — see `recalibration.ts`. `null` means don't show the
   * card at all, whether because the window isn't full yet or because the
   * average was within threshold.
   */
  suggestion: RangeHalves | null;
  /** True for the first offer (after the first game) — friendlier "personalised" copy. */
  suggestionIsFirst?: boolean;
  onRecalibrate: (s: CalibrationSettings) => void;
  /** The RunMode of the run that just ended — carried on the `run_feedback` event. */
  mode: RunMode;
  /** The target this run was chasing, if it arrived via a `?c=<score>` challenge link. */
  challengeScore: number | null;
  /** Who set `challengeScore`, from the link's `?n=` — null for an older or nameless link. */
  challengeName?: string | null;
  /** Navigates to the full (week/month/all-time) leaderboard on the Progress screen. */
  onViewFullLeaderboard: () => void;
  /** Brief 55: today's counted runs after this one; null for modes that don't count. */
  dailyGoal?: CountedRunResult | null;
  /** Opens the EarlyBird modal (the tone-compare teaser's CTA). */
  onEarlyBird?: (feature: string) => void;
  /** Opens Progress at the tone accuracy card (the weekly line's CTA). */
  onToneStats?: () => void;
  /** Brief 59: this run's coach read. Absent: the old coach card. */
  coach?: CoachResult | null;
  /** Brief 59: "Start the fix" → the coach's practise in the visualiser. */
  onStartFix?: () => void;
  /** Brief 59: which fit of card C (Pierre picks one). */
  coachVariant?: CoachCardVariant;
}

export function GameOver({
  stats,
  busy,
  onRetry,
  onVisualiser,
  settings,
  suggestion,
  suggestionIsFirst = false,
  onRecalibrate,
  mode,
  challengeScore,
  challengeName,
  onViewFullLeaderboard,
  dailyGoal = null,
  onEarlyBird,
  onToneStats,
  coach = null,
  onStartFix,
  coachVariant = "line",
}: Props) {
  const breakdown = toneBreakdown(stats);
  const tier = useTier();
  const [dismissed, setDismissed] = useState(false);
  const [applied, setApplied] = useState(false);
  // Read once on mount. GameApp's onRunOver has already called recordRun()
  // synchronously before routing here, so bestScore includes this run — a new
  // record shows as score === bestScore.
  // Re-read when the account's server stats land (`version` ticks): on a new
  // device the cache only holds this run until then, so XP/level would read
  // as level 1.
  const version = useSessionVersion();
  const history = useMemo(() => loadRunHistory(), [version]);
  const isNewBest = stats.score > 0 && stats.score >= history.bestScore;

  /**
   * XP this run earned, and whether it crossed a level. Only the modes
   * `recordRun` counts (game, drill, pairs) earn XP, so only they show it.
   * `history` already includes this run, so "before" is total − this run.
   */
  const xpGain = useMemo(() => {
    if (mode !== "game" && mode !== "drill" && mode !== "pairs") return null;
    // The daily-goal bonus lands on the run that completes it (brief 55).
    const bonus = dailyGoal?.goalJustCompleted ? DAILY_GOAL_XP : 0;
    const gained = runXp(stats) + bonus;
    let heard = 0;
    let acc = 0;
    for (const t of [...Object.values(stats.perTone), ...Object.values(stats.perCombo ?? {})]) {
      heard += t.gates;
      acc += t.accSum;
    }
    const after = levelFor(playerXpFrom(history));
    const before = levelFor(Math.max(0, after.xp - gained));
    const unlocked =
      tier === "guest"
        ? []
        : THEMES.filter(
            (t) =>
              !t.hidden &&
              "level" in t.unlock &&
              (t.unlock.kind !== "pro" || tier === "pro") &&
              t.unlock.level > before.level &&
              t.unlock.level <= after.level,
          );
    return {
      gained,
      heard,
      accPct: heard > 0 ? Math.round((acc / heard) * 100) : null,
      after,
      levelUp: after.level > before.level,
      unlocked,
    };
  }, [mode, stats, history, tier, dailyGoal]);

  // ---- Brief 55: streak + weekly headline line, and the free compare teaser.
  const counted = mode === "game" || mode === "drill" || mode === "pairs";
  const streak = useMemo(() => streakStatus(), [version]);
  const headline = useMemo(() => (counted ? weeklyHeadline(loadComeBack()) : null), [counted, version]);
  useEffect(() => {
    if (headline && headline.kind !== "threshold") {
      track({ type: "weekly_insight_shown", tone: headline.tone, delta: headline.delta, surface: "gameover" });
    }
    // Once per end screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** The free teaser's tone: the weakest over the player's lifetime totals, with its real number. */
  const teaser = useMemo(() => {
    if (tier !== "free" || !counted || history.totalRuns < 3) return null;
    let pick: { tone: Tone; pct: number } | null = null;
    for (const t of [1, 2, 3, 4] as Tone[]) {
      const s = history.lifetimePerTone[t];
      if (!s || s.attempts < 3) continue;
      const pct = Math.round((Math.min(s.accSum, s.attempts) / s.attempts) * 100);
      if (!pick || pct < pick.pct) pick = { tone: t, pct };
    }
    return pick;
  }, [tier, counted, history]);
  const [compareOpen, setCompareOpen] = useState(false);

  /** The coach card's weak tone (`weakestTone`); null hides the card. */
  const weakest = useMemo(() => weakestTone(breakdown), [breakdown]);
  // Brief 59: one `coach_shown` per game over.
  const coachShownRef = useRef(false);
  useEffect(() => {
    if (coachShownRef.current || !coach?.tone || !onStartFix) return;
    coachShownRef.current = true;
    track({
      type: "coach_shown",
      tone: coach.tone,
      zone: coach.habit?.zone ?? "none",
      dir: coach.habit?.dir ?? "none",
    });
    // Brief 60, Pro: this run fixed a habit.
    if (coach.fixed) track({ type: "coach_habit_fixed", tone: coach.fixed.tone, zone: coach.fixed.habit.zone });
  }, [coach, onStartFix]);

  /**
   * Read once on mount, same rationale as `history` above: GameApp's
   * onRunOver has already run before routing here, so `loadDailyRuns().count`
   * reflects this run — `dailyLimit.ts` increments at run *start*, not end.
   * No mutual suppression with the recal-suggestion card below: both can
   * show at once, deliberately (see docs/flappytone-SPEC-run-feedback.md).
   */
  const feedbackEligible = useMemo(
    () => loadDailyRuns().count >= 3 && !hasShownFeedbackToday(),
    [],
  );
  /**
   * The weekly board.
   *
   * A player already on the board gets every scored run sent up silently —
   * `api/score.ts` keeps only their best, so a worse run costs nothing. A
   * player who hasn't joined is *offered* the board, and only on a personal
   * best: it is the moment the offer means something, and it keeps the modal
   * from reappearing after every run the way an unconditional prompt would.
   * Because a first scored run is always a personal best, nobody misses the
   * offer entirely, and a later best brings it back for anyone who declined.
   *
   * None of this can break the end screen — every call below resolves rather
   * than throwing, and the screen renders identically if they all fail.
   */
  const [joinOffer, setJoinOffer] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  /**
   * A snapshot of this week's board, used for the two rank lines the slot
   * shows: the joined player's "#N of M", and the projected "would put you at
   * #R" on the CTA and in the join modal. Purely decorative — every use is
   * conditional on it being non-null, so a failed fetch simply drops the
   * line rather than changing what the slot does.
   */
  const [board, setBoard] = useState<Board | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  // Dev builds only: why the last submission didn't land. A player is never
  // shown this — a failed score costs them nothing and there is nothing they
  // could do about it — but without it on screen, a misconfigured local server
  // looks exactly like a working one.
  const [boardError, setBoardError] = useState<string | null>(null);
  const boardName = useMemo(() => displayName(), []);
  const boardEligible = mode === "game" && stats.score > 0;
  /**
   * The celebration modal folds the join offer into itself, so a new best
   * shows ONE modal, not two: this replaces the old "open JoinBoardModal
   * directly on a new best" path. Tapping its join CTA closes this and opens
   * JoinBoardModal, reusing the existing acceptJoin flow.
   */
  const [celebrateOpen, setCelebrateOpen] = useState(isNewBest && boardEligible);

  useEffect(() => {
    if (!boardEligible) return;
    let live = true;
    void (async () => {
      // `src/data/` promises never to throw, and this catch is the belt to
      // that module's braces. The promise is only as good as every line
      // inside it — a broken import or a logger that fails takes the whole
      // function down with it, and an unhandled rejection here would be an
      // error on the end screen of a run the player just finished. The
      // leaderboard is never worth that.
      try {
        // `/app` always has an account (brief 24), so every player may join.
        const alreadyJoined = await hasJoined();
        if (!live) return;
        setJoined(alreadyJoined);
        if (alreadyJoined) {
          const result = await submitScore(stats.score);
          if (!live) return;
          track({ type: "score_submitted", score: stats.score, is_best: isNewBest, ok: result.ok });
          if (!result.ok) setBoardError(result.reason);
        } else if (isNewBest) {
          // The celebration modal (celebrateOpen, opened on mount) carries
          // this offer now — no separate JoinBoardModal pops up alongside it.
          track({ type: "join_board_shown", score: stats.score });
        }
        // Fetched last so a joined player's freshly-submitted score is
        // already in the numbers we read back. Its own try/catch: losing the
        // board costs a rank line, never the screen.
        try {
          const [b, id] = await Promise.all([getBoard(), myUserId()]);
          if (!live) return;
          setBoard(b);
          setUserId(id);
        } catch {
          /* No rank lines this run. Nothing else depends on it. */
        }
      } catch (err) {
        if (live) setBoardError(String(err));
      }
    })();
    return () => {
      live = false;
    };
  }, [boardEligible, stats.score, isNewBest]);

  /** "Posting N would land you around #R of M" — omitted entirely without a board. */
  const projected = useMemo(() => {
    if (!board) return null;
    return {
      points: stats.score,
      rank: board.rows.filter((r) => r.score > stats.score).length + 1,
      // +1: they aren't on the board yet, and joining makes them a player on it.
      total: board.total + 1,
    };
  }, [board, stats.score]);

  /** How far off the top 5 a joined player is, or null when it isn't knowable. */
  const topFiveGap = useMemo(() => {
    if (!board || board.myRank == null || board.myRank <= 5 || userId == null) return null;
    const fifth = board.rows[4];
    const mine = board.rows.find((r) => r.userId === userId);
    if (fifth == null || mine == null) return null;
    const gap = fifth.score - mine.score;
    return gap > 0 ? gap : null;
  }, [board, userId]);

  const acceptJoin = async () => {
    setJoining(true);
    // Same belt as the effect above: whatever happens, the modal closes and
    // the end screen stays intact.
    try {
      const didJoin = await joinBoard();
      const result = didJoin
        ? await submitScore(stats.score)
        : ({ ok: false, reason: "could not create the profile row" } as const);
      track({ type: "join_board_submitted", accepted: true, joined: didJoin, ok: result.ok });
      if (didJoin) {
        setJoined(true);
        track({ type: "score_submitted", score: stats.score, is_best: isNewBest, ok: result.ok });
        if (result.ok) {
          // The `board` snapshot is from before this join — refetch so
          // `go-rank-row`'s "#N of M" shows the real rank, not a stale one.
          try {
            const b = await getBoard();
            setBoard(b);
          } catch {
            /* Keep the stale snapshot. Not worth failing the join over. */
          }
        }
      }
      if (!result.ok) setBoardError(result.reason);
    } catch (err) {
      setBoardError(String(err));
    }
    setJoining(false);
    setJoinOffer(false);
  };

  const declineJoin = () => {
    track({ type: "join_board_submitted", accepted: false, joined: false, ok: false });
    setJoinOffer(false);
  };

  const [feedbackDismissed, setFeedbackDismissed] = useState(false);
  const [feedbackSentiment, setFeedbackSentiment] = useState<RunFeedbackSentiment | null>(null);

  const FEEDBACK_THANKS_MS = 1500;
  useEffect(() => {
    if (feedbackSentiment === null) return;
    const id = setTimeout(() => setFeedbackDismissed(true), FEEDBACK_THANKS_MS);
    return () => clearTimeout(id);
  }, [feedbackSentiment]);

  const chooseFeedback = (sentiment: RunFeedbackSentiment) => {
    track({ type: "run_feedback", sentiment, mode });
    markFeedbackShown();
    setFeedbackSentiment(sentiment);
  };

  const dismissFeedback = () => {
    // No track() — dismissing without answering fires nothing, per spec.
    markFeedbackShown();
    setFeedbackDismissed(true);
  };

  const applySuggestion = () => {
    if (!settings || !suggestion) return;
    const next: CalibrationSettings = {
      ...settings,
      rangeSemitones: suggestion.up,
      rangeDownSemitones: suggestion.down,
    };
    saveSettings(next);
    onRecalibrate(next);
    setApplied(true);
    track({ type: "recal_resolved", outcome: "accepted" });
  };

  const dismissSuggestion = () => {
    setDismissed(true);
    track({ type: "recal_resolved", outcome: "dismissed" });
  };

  const [shareBusy, setShareBusy] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [namingShare, setNamingShare] = useState(false);

  // Fired when Share is tapped (before the name step, the card or the share
  // sheet) — a cancelled share still counts as intent, per the spec.
  const startShare = () => {
    if (shareBusy) return;
    track({ type: "share_clicked", mode, score: stats.score, is_best: isNewBest });
    setNamingShare(true);
  };

  // Share is two steps: the name prompt (startShare), then this.
  const onShare = async (name: string) => {
    if (shareBusy) return;
    saveShareName(name);
    setNamingShare(false);
    setShareBusy(true);
    setShareCopied(false);
    try {
      const blob = await renderShareCard(stats, history, name);
      const outcome = await shareRunResult(stats, blob, name);
      if (outcome === "copied") {
        setShareCopied(true);
        if (!navigator.share) downloadShareCard(blob, stats.score);
      }
    } finally {
      setShareBusy(false);
    }
  };

  const recalOffering = Boolean(suggestion && !dismissed && !applied);

  /* Brief 57: the "Fine-tune calibration" shortcut that hung off the coach
     card is gone. It opened the old calibration; the mic chip's card now
     leads into calibration from the run itself. */

  const playAgainButton = (
    <button type="button" className="go-btn-primary" disabled={busy} onClick={onRetry}>
      {busy ? "Starting…" : "Play again"}
    </button>
  );
  const shareButton = (
    <button
      type="button"
      className="gameover-share"
      disabled={shareBusy}
      onClick={startShare}
    >
      <ShareIcon />
      {shareBusy ? "Sharing…" : "Share"}
    </button>
  );

  return (
    <div className="screen gameover-screen">
      {namingShare && (
        <ShareNameModal
          initialName={loadShareName()}
          onConfirm={(name) => void onShare(name)}
          onDismiss={() => setNamingShare(false)}
        />
      )}
      {compareOpen && teaser && (
        <div className="tone-compare-sheet" role="dialog" aria-modal="true" aria-label="Tone evolution example">
          <div className="tone-compare-sheet-card">
            <div className="tone-compare-sheet-head">
              <h3>Your tones, week by week</h3>
              <button type="button" className="tone-compare-close" aria-label="Close" onClick={() => setCompareOpen(false)}>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <ToneCompare mode="mock" initialTone={teaser.tone} />
            <button
              type="button"
              className="go-btn-primary tone-compare-sheet-cta"
              onClick={() => {
                setCompareOpen(false);
                onEarlyBird?.("tone_compare_teaser");
              }}
            >
              Get yours: EarlyBird {PRO_PRICE}
            </button>
          </div>
        </div>
      )}
      {/* ---- 1. header / score card, with the Pip breaking out of its corner */}
      <GameOverHeader
        eyebrow={isNewBest ? "New personal best" : "Run over"}
        footer={
          counted ? (
            <>
              {streak.state === "done_today" && (
                <p className="go-announce">
                  <span className="go-announce-flame" aria-hidden>🔥</span>
                  <span>
                    <strong>{streak.current}-day streak!</strong> Come back tomorrow to keep it.
                  </span>
                </p>
              )}
              {dailyGoal && (
                <div
                  className={`go-goal${dailyGoal.runsToday >= DAILY_GOAL_RUNS ? " is-done" : ""}`}
                  role="progressbar"
                  aria-label="Daily goal"
                  aria-valuemin={0}
                  aria-valuemax={DAILY_GOAL_RUNS}
                  aria-valuenow={Math.min(dailyGoal.runsToday, DAILY_GOAL_RUNS)}
                >
                  <span className="go-goal-label">Daily goal</span>
                  <span className="go-goal-bar" aria-hidden>
                    {Array.from({ length: DAILY_GOAL_RUNS }, (_, i) => (
                      <i key={i} className={i < dailyGoal.runsToday ? "is-on" : ""} />
                    ))}
                  </span>
                  <span className="go-goal-count">
                    {dailyGoal.goalJustCompleted
                      ? `✓ +${DAILY_GOAL_XP} XP`
                      : dailyGoal.runsToday >= DAILY_GOAL_RUNS
                        ? "✓ done"
                        : `${dailyGoal.runsToday}/${DAILY_GOAL_RUNS} runs`}
                  </span>
                </div>
              )}
              {headline && (
                <button type="button" className="go-insight" onClick={() => onToneStats?.()}>
                  <span className="go-insight-text">
                    {headline.kind === "threshold" ? headline.text : `📈 ${capFirst(headline.text)}`}
                  </span>
                  <span className="go-insight-cta">Tone stats →</span>
                </button>
              )}
            </>
          ) : null
        }
        score={stats.score}
        actions={
          /* Share always lives here (right of the score). Play again joins it
             on desktop; on mobile Play again stays in the sticky footer. */
          <div className="go-header-actions">
            <div className="go-share-cluster">
              {shareCopied && <p className="note go-share-copied">Copied to clipboard!</p>}
              {shareButton}
            </div>
            {playAgainButton}
          </div>
        }
      >
        <p className="go-best">
          Best {history.bestScore.toLocaleString()} · ×{stats.bestMultiplier}
        </p>
        {challengeScore != null && (
          <p className="go-challenge">
            {stats.score >= challengeScore
              ? `You beat it! 🎉 (target ${challengeScore.toLocaleString()})`
              : `So close — ${challengeScore.toLocaleString()}${challengeName ? ` (${challengeName})` : ""} to beat.`}
          </p>
        )}
      </GameOverHeader>

      {xpGain && (
        <section className={`go-xp${xpGain.levelUp ? " is-level-up" : ""}`} aria-live="polite">
          <span className="go-xp-gain">+{xpGain.gained.toLocaleString()} XP</span>
          <span className="go-xp-level">
            {xpGain.levelUp ? `Level up! Level ${xpGain.after.level}` : `Level ${xpGain.after.level}`}
          </span>
          <span className="go-xp-bar" aria-hidden="true">
            <span
              className="go-xp-bar-fill"
              style={{ width: `${(xpGain.after.intoLevel / xpGain.after.levelSpan) * 100}%` }}
            />
          </span>
          <span className="go-xp-sub">
            {xpGain.heard > 0
              ? `From ${xpGain.heard} heard ${xpGain.heard === 1 ? "gate" : "gates"} at ${xpGain.accPct}% tone accuracy. `
              : "No gate was heard, so no XP this run. "}
            {dailyGoal?.goalJustCompleted && `+${DAILY_GOAL_XP} for the daily goal. `}
            {xpGain.unlocked.length > 0
              ? `New theme unlocked: ${xpGain.unlocked.map((t) => t.label).join(", ")}`
              : `${xpGain.after.toNext.toLocaleString()} XP to level ${xpGain.after.level + 1}${tier === "guest" ? " · sign up to keep it" : ""}`}
          </span>
        </section>
      )}

      {/* Brief 56: the streak-email ask, once per account (accounts only). */}
      {counted && tier !== "guest" && <ReminderAsk />}
      {/* The newsletter ask: on a later run, never next to the reminder ask. */}
      {counted && tier !== "guest" && <NewsletterAsk />}

      <div className="go-grid">
        {/* ---- 3. coach card */}
        <div className="go-col">
          {weakest && coach?.tone && onStartFix ? (
            <CoachFixCard
              coach={{ ...coach, tone: coach.tone }}
              breakdown={breakdown}
              variant={coachVariant}
              onStart={onStartFix}
            />
          ) : weakest && (
            <CoachCard weakest={weakest} breakdown={breakdown}>
              <button type="button" className="go-btn-primary" onClick={onVisualiser}>
                Practise in visualiser →
              </button>
            </CoachCard>
          )}
        </div>

        {/* ---- 4. tone accuracy — what was played only, tones then pairs */}
        {hasToneAccuracy(stats) && (
          <div className="go-col">
            <section className="go-card go-tones">
              <ToneAccuracyBreakdown
                stats={stats}
                weakTone={weakest?.tone ?? null}
                tileClassName="go-tone-tile"
              />
            </section>
            {teaser && (
              <button
                type="button"
                className="go-card go-compare-teaser"
                onClick={() => setCompareOpen(true)}
              >
                <p className="go-compare-teaser-title">
                  See your {TONE_NAME[teaser.tone]} evolution · <span>{teaser.pct}% now</span>
                </p>
                <div className="go-compare-teaser-chart" aria-hidden>
                  <div className="go-compare-teaser-blur">
                    <SamplePlayerToneEvolution />
                  </div>
                  <span className="go-compare-teaser-cta">🔒 See it week by week</span>
                </div>
              </button>
            )}
          </div>
        )}

        {/* ---- 5/6/7. leaderboard slot, recalibration, feedback */}
        <div className="go-col">
          {boardEligible && joined && (
            <section className="go-card go-rank-row">
              <span className="go-rank-num">
                <strong>#{board?.myRank ?? "–"}</strong>
                {board != null && <small>of {board.total}</small>}
              </span>
              <span className="go-rank-copy">
                <strong>You&rsquo;re on the weekly board</strong>
                {topFiveGap != null && (
                  <small>{topFiveGap.toLocaleString()} to reach the top 5</small>
                )}
              </span>
              <button
                type="button"
                className="go-rank-view"
                onClick={() => setLeaderboardOpen(true)}
              >
                View →
              </button>
            </section>
          )}

          {boardEligible && !joined && isNewBest && (
            <section className="go-card go-board-cta">
              <h3 className="go-board-cta-title">
                🏆 Post your score
              </h3>
              <p className="go-board-cta-body">
                {projected
                  ? `${stats.score.toLocaleString()} would put you at #${projected.rank} this week.`
                  : "Share your best score on this week's public board."}
              </p>
              <button
                type="button"
                className="go-btn-gold"
                onClick={() => setJoinOffer(true)}
              >
                Add to leaderboard
              </button>
            </section>
          )}

          {boardEligible && !joined && !isNewBest && (
            <button
              type="button"
              className="go-subtle-link go-board-link"
              onClick={() => setLeaderboardOpen(true)}
            >
              View leaderboard →
            </button>
          )}

          {/* Gated here rather than inside a component so Rollup drops it
              (CLAUDE.md rule 7). Players never see a failed submission. */}
          {import.meta.env.DEV && boardError && (
            <p className="error">Leaderboard (dev only): {boardError}</p>
          )}

          {applied && (
            <section className="go-card go-recal go-recal-applied">
              <p>Calibration updated. The new range applies from your next run.</p>
            </section>
          )}
          {recalOffering && (
            <section className="go-card go-recal">
              <p className="go-recal-copy">
                {suggestionIsFirst
                  ? "We personalised your grid even further. Want to update your calibration?"
                  : "Your range in this run looked different from your calibration. Update it?"}
              </p>
              <div className="go-recal-actions">
                <button type="button" className="go-btn-primary" onClick={applySuggestion}>
                  Update
                </button>
                <button type="button" className="go-btn-ghost" onClick={dismissSuggestion}>
                  Not now
                </button>
              </div>
            </section>
          )}

          {feedbackEligible && !feedbackDismissed && (
            <section className="go-card go-feedback">
              <button
                type="button"
                className="feedback-close"
                aria-label="Dismiss"
                onClick={dismissFeedback}
              >
                ✕
              </button>
              {feedbackSentiment === null ? (
                <>
                  <p className="go-feedback-q">How&rsquo;s it feeling?</p>
                  <div className="go-feedback-chips">
                    <button
                      type="button"
                      className="go-chip"
                      onClick={() => chooseFeedback("great")}
                    >
                      🎯 Felt great
                    </button>
                    <button
                      type="button"
                      className="go-chip"
                      onClick={() => chooseFeedback("calib_off")}
                    >
                      🎙️ Calibration off
                    </button>
                    <button
                      type="button"
                      className="go-chip"
                      onClick={() => chooseFeedback("too_easy")}
                    >
                      😴 Too easy
                    </button>
                    <button
                      type="button"
                      className="go-chip"
                      onClick={() => chooseFeedback("too_hard")}
                    >
                      💥 Too hard
                    </button>
                  </div>
                  <p className="feedback-mailto">
                    <a href="mailto:pierre@pierrebuilds.dev">
                      Anything else you'd like to add or any suggestions? Feel free to email me →
                    </a>
                  </p>
                </>
              ) : (
                <p className="go-feedback-q">thanks!</p>
              )}
            </section>
          )}
        </div>
      </div>

      {/* ---- 8. primary actions. Sticky, not fixed: the mobile GameNav is an
          in-flow flex item below .app-main, so a fixed footer would sit on top
          of it. The scroll container is .frame (App.css, max-width 719px). */}
      <div className="go-footer">
        {playAgainButton}
      </div>

      {joinOffer && (
        <JoinBoardModal
          name={boardName}
          busy={joining}
          projected={projected}
          onJoin={() => void acceptJoin()}
          onDismiss={declineJoin}
        />
      )}

      {celebrateOpen && (
        <HighScoreModal
          score={stats.score}
          rank={projected?.rank ?? board?.myRank ?? null}
          total={projected?.total ?? board?.total ?? null}
          joined={joined}
          shareBusy={shareBusy}
          onClose={() => setCelebrateOpen(false)}
          onViewLeaderboard={() => {
            setCelebrateOpen(false);
            setLeaderboardOpen(true);
          }}
          onShare={() => {
            setCelebrateOpen(false);
            startShare();
          }}
          onJoin={() => {
            setCelebrateOpen(false);
            setJoinOffer(true);
          }}
        />
      )}

      {leaderboardOpen && (
        <Leaderboard
          onClose={() => setLeaderboardOpen(false)}
          projectedScore={joined ? undefined : stats.score}
          onViewFull={onViewFullLeaderboard}
        />
      )}
    </div>
  );
}
