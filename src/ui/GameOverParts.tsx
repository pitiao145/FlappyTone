import type { ReactNode } from "react";
import { toneName } from "../site/toneNames.ts";
import {
  MIN_SCORED_GATES_FOR_TAKEAWAY,
  takeaway,
  type ToneBreakdownEntry,
} from "../game/scoring.ts";
import { ToneMarkIcon, TONE_SHORT_LABEL } from "./toneIcons.tsx";
import type { CoachResult } from "../game/coach.ts";
import { coachCue, coachHeadline } from "../game/coachCopy.ts";

/**
 * Parts of the game-over screen shared by the real `GameOver` and the
 * landing page's Try it now end screen (`landing/DemoGameOver.tsx`), so the
 * two show one run the same way. Pure: no storage, no server, no tracking.
 */

type Weakest = ToneBreakdownEntry & { pct: number };

/**
 * The weak tone the coach card is about — the same entry `takeaway()` names,
 * picked by the same eligibility rule, so the card's headline and its body
 * can never disagree. `null` means no tone had enough scored gates to judge,
 * and the card doesn't render at all.
 */
export function weakestTone(
  breakdown: ToneBreakdownEntry[],
  /**
   * Fewest scored gates a tone needs to be judged. The demo passes 1: its
   * five words fly most tones once, and the 2-gate floor then left only the
   * one tone flown twice, so it named a good tone instead of the worst.
   */
  minGates = MIN_SCORED_GATES_FOR_TAKEAWAY,
): Weakest | null {
  const eligible = breakdown.filter((b): b is Weakest => b.pct !== null && b.gates >= minGates);
  if (eligible.length === 0) return null;
  return eligible.reduce((min, b) => (b.pct < min.pct ? b : min));
}

/** The score card, with the bird breaking out of its corner. */
export function GameOverHeader({
  eyebrow,
  score,
  children,
  actions,
  footer,
}: {
  eyebrow: string;
  score: number;
  /** Full-width lines under the score row (brief 55: streak, weekly headline, daily goal). */
  footer?: ReactNode;
  /** Extra lines under the score (best, XP, challenge). */
  children?: ReactNode;
  /** Right of the score (share, play again on desktop). */
  actions?: ReactNode;
}) {
  return (
    <header className={footer ? "go-header has-footer" : "go-header"}>
      <img className="go-bird" src="/Bird-up-no-halo.png" alt="" aria-hidden="true" />
      <div className="go-header-score">
        <p className="go-eyebrow">{eyebrow}</p>
        <p className="go-score-line">
          <span className="go-score">{score.toLocaleString()}</span>
          <span className="go-score-unit">score</span>
        </p>
        {children}
      </div>
      {actions}
      {footer && <div className="go-header-footer">{footer}</div>}
    </header>
  );
}

/** The coach card: this run's weakest tone, in words. */
export function CoachCard({
  weakest,
  breakdown,
  children,
}: {
  weakest: Weakest;
  breakdown: ToneBreakdownEntry[];
  /** Actions under the advice (visualiser, fine-tune). */
  children?: ReactNode;
}) {
  return (
    <section className="go-card go-coach">
      <div className="go-coach-head">
        <span className="go-coach-mark">
          <ToneMarkIcon tone={weakest.tone} className="go-coach-icon" />
        </span>
        <span className="go-coach-eyebrow">Coach</span>
      </div>
      <h3 className="go-coach-title">
        Weak spot: {toneName(weakest.tone)} ({TONE_SHORT_LABEL[weakest.tone]})
      </h3>
      <p className="go-coach-body">{takeaway(breakdown)}</p>
      {children}
    </section>
  );
}

/** Brief 59: the three fits of card C, for Pierre to pick. */
export type CoachCardVariant = "steps" | "line" | "compact";

/**
 * Brief 59, game over direction C: the habit holding the player back and a
 * 3-step fix (hear it → practise 5 words → beat N%). Replaces `CoachCard` in
 * place, no taller than it. Falls back to `takeaway()` when no zone verdict
 * cleared the bar.
 */
export function CoachFixCard({
  coach,
  breakdown,
  variant = "line",
  onStart,
}: {
  coach: CoachResult & { tone: NonNullable<CoachResult["tone"]> };
  breakdown: ToneBreakdownEntry[];
  variant?: CoachCardVariant;
  onStart: () => void;
}) {
  const tone = coach.tone;
  const pct = coach.pct ?? 0;
  const target = Math.min(100, pct + 10);
  const words = Math.max(1, coach.words.length);
  const cue = coachCue(tone, coach.habit) ?? takeaway(breakdown);
  const before = coach.before && coach.before.tone === tone ? coach.before : null;
  const moved = coach.before ? coach.perTone[coach.before.tone - 1]?.pct : null;
  return (
    <section className={`go-card go-coach go-coach-c go-coach-${variant}`}>
      <div className="go-coach-head">
        <span className="go-coach-mark">
          <ToneMarkIcon tone={tone} className="go-coach-icon" />
        </span>
        <span className="go-coach-eyebrow">Coach · fix first</span>
        {coach.before && moved != null && (
          <span className="go-coach-delta">
            T{coach.before.tone}: {coach.before.pct}% → {moved}%
          </span>
        )}
      </div>
      <h3 className="go-coach-title">{coachHeadline(tone, coach.habit)}</h3>
      {variant !== "compact" && <p className="go-coach-body">{cue}</p>}
      {variant === "steps" && (
        <ol className="go-coach-steps">
          <li>Hear it</li>
          <li>Practise {words} {words === 1 ? "word" : "words"}</li>
          <li>Beat {before ? before.pct : pct}%</li>
        </ol>
      )}
      {variant === "line" && (
        <p className="go-coach-stepline">
          Hear it → practise {words} {words === 1 ? "word" : "words"} → beat {pct}%
        </p>
      )}
      <div className="go-coach-actions">
        <button type="button" className="go-btn-primary" onClick={onStart}>
          Start the fix
        </button>
        {variant === "compact" && (
          <span className="go-coach-stepline">
            {words} {words === 1 ? "word" : "words"} · beat {pct}% → {target}%
          </span>
        )}
      </div>
    </section>
  );
}
