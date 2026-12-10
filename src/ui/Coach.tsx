import { useMemo } from "react";
import type { CoachResult } from "../game/coach.ts";
import { coachCue, coachHeadline, HABIT_SHORT } from "../game/coachCopy.ts";
import { loadLastCoach } from "../game/coachStore.ts";
import { ToneMarkIcon } from "./toneIcons.tsx";

interface Props {
  /** Into practise with the last run's plan. */
  onStartFix: (coach: CoachResult) => void;
  /** No run yet: go play one. */
  onPlay: () => void;
  /** The Pro teaser's link. */
  onPricing: () => void;
}

/**
 * The Coach tab, free (brief 59): "based on your last run". Reads the last
 * run's coach result from this browser only. The coach that remembers every
 * run is Pro (brief 60); here it is only a teaser.
 */
export function Coach({ onStartFix, onPlay, onPricing }: Props) {
  const coach = useMemo(() => loadLastCoach(), []);
  const judged = coach?.perTone.filter((t) => t.pct !== null) ?? [];
  return (
    <div className="screen profile-screen coach-screen">
      <p className="profile-hero-eyebrow">COACH</p>
      {!coach || coach.tone === null ? (
        <section className="progress-card coach-empty">
          <h3>Your coach is ready</h3>
          <p className="note">Play one run. Your coach will show the one thing to fix first, and the words to practise.</p>
          <button type="button" className="primary" onClick={onPlay}>
            Play a run
          </button>
        </section>
      ) : (
        <>
          <p className="note coach-based-on">Based on your last run</p>
          <section className="go-card go-coach coach-fix">
            <div className="go-coach-head">
              <ToneMarkIcon tone={coach.tone} className="go-coach-icon" />
              <span className="go-coach-eyebrow">Fix first</span>
            </div>
            <h3 className="go-coach-title">{coachHeadline(coach.tone, coach.habit)}</h3>
            {coachCue(coach.tone, coach.habit) && <p className="go-coach-body">{coachCue(coach.tone, coach.habit)}</p>}
            {coach.words.length > 0 && (
              <div className="coach-practise-words">
                {coach.words.map((w) => (
                  <span key={w.wordId} className="coach-word">
                    <span className="coach-word-hanzi">{w.hanzi}</span>
                    <span className="coach-word-pinyin">{w.pinyin}</span>
                  </span>
                ))}
              </div>
            )}
            <button type="button" className="go-btn-primary" onClick={() => onStartFix(coach)}>
              Start the fix
            </button>
          </section>

          <section className="progress-card">
            <div className="progress-card-header">
              <h3>Last run, per tone</h3>
            </div>
            <ul className="coach-tone-list">
              {judged.map((t) => (
                <li key={t.tone}>
                  <ToneMarkIcon tone={t.tone} className="go-coach-icon" />
                  <strong>Tone {t.tone}</strong>
                  <span className="coach-tone-pct">{Math.round(t.pct ?? 0)}%</span>
                  <span className="note">
                    {t.habit ? HABIT_SHORT[`${t.tone}:${t.habit.zone}:${t.habit.dir}`] : t.gates < 2 ? "not enough gates" : "no habit, nice"}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <section className="progress-card coach-pro">
        <div className="progress-card-header">
          <h3>Your coach forgets after each run</h3>
          <span className="badge">PRO</span>
        </div>
        <p className="note">With Pro, it remembers every run and tracks your habits over weeks.</p>
        <div className="coach-pro-blur" aria-hidden="true">
          <span>T4 fall: 55% → 80%</span>
          <span>T3 low: fixed ✓</span>
          <span>T2 start: 3 weeks</span>
        </div>
        <button type="button" className="go-subtle-link" onClick={onPricing}>
          See Pro →
        </button>
      </section>
    </div>
  );
}
