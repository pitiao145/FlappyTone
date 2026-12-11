import { useEffect, useMemo, useRef, useState } from "react";
import type { CoachResult } from "../game/coach.ts";
import { coachCue, coachHeadline, habitShort, HABIT_SHORT } from "../game/coachCopy.ts";
import {
  fixNext,
  isPractised,
  loadLastCoach,
  loadPractised,
  toneTrends,
  type CoachHistoryEntry,
  type FixNext,
  type ToneTrend,
} from "../game/coachStore.ts";
import type { Habit } from "../game/coach.ts";
import type { Tone } from "../game/gates.ts";
import { fetchCoachHistory, uploadLocalCoachHistoryOnce, type CoachMemory } from "../data/coachRuns.ts";
import { useTier } from "../data/tier.ts";
import { track } from "../analytics/client.ts";
import { ToneMarkIcon } from "./toneIcons.tsx";
import { toneName } from "../site/toneNames.ts";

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
  const isPro = useTier() === "pro";
  return (
    <div className="screen profile-screen coach-screen">
      <p className="profile-hero-eyebrow">COACH</p>
      {isPro ? (
        <ProCoach last={coach} onStartFix={onStartFix} onPlay={onPlay} />
      ) : (
        <FreeCoach coach={coach} judged={judged} onStartFix={onStartFix} onPlay={onPlay} onPricing={onPricing} />
      )}
    </div>
  );
}

/** The free tab, exactly as brief 59 shipped it. */
function FreeCoach({
  coach,
  judged,
  onStartFix,
  onPlay,
  onPricing,
}: {
  coach: CoachResult | null;
  judged: CoachResult["perTone"];
  onStartFix: (coach: CoachResult) => void;
  onPlay: () => void;
  onPricing: () => void;
}) {
  const practised = useMemo(() => loadPractised(), []);
  return (
    <>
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
          {isPractised(practised, coach.tone, coach.habit, coach.atMs) ? (
            <PractisedCard tone={coach.tone} habit={coach.habit} onPlay={onPlay} />
          ) : (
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
          )}

          <section className="progress-card">
            <div className="progress-card-header">
              <h3>Last run, per tone</h3>
            </div>
            <ul className="coach-tone-list">
              {judged.map((t) => (
                <li key={t.tone}>
                  <ToneMarkIcon tone={t.tone} className="go-coach-icon" />
                  <strong>{toneName(t.tone, true)}</strong>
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
          <span>Fourth tone fall: 55% → 80%</span>
          <span>Third tone low: fixed ✓</span>
          <span>Second tone start: 3 weeks</span>
        </div>
        <button type="button" className="go-subtle-link" onClick={onPricing}>
          See Pro →
        </button>
      </section>
    </>
  );
}

/** Pro: one tone's trend (last runs' %) and its habit, still there or fixed. */
function TrendRow({ trend }: { trend: ToneTrend }) {
  const { tone, pcts, status } = trend;
  const first = pcts[0];
  const last = pcts[pcts.length - 1];
  const delta = pcts.length > 1 ? last - first : null;
  const habitText = (h: Parameters<typeof habitShort>[1]) => habitShort(tone, h);
  return (
    <li className="coach-trend">
      <ToneMarkIcon tone={tone} className="go-coach-icon" />
      <div className="coach-trend-main">
        <div className="coach-trend-top">
          <strong>{toneName(tone, true)}</strong>
          <span className="coach-trend-pcts" title={pcts.map((p) => `${p}%`).join(" → ")}>
            {pcts.length > 1 ? `${first}% → ${last}%` : `${last}%`}
          </span>
          {delta !== null && delta !== 0 && (
            <span className={delta > 0 ? "coach-trend-delta up" : "coach-trend-delta down"}>
              {delta > 0 ? "+" : ""}
              {delta}
            </span>
          )}
        </div>
        <span className={`coach-trend-status ${status.kind}`}>
          {status.kind === "still"
            ? `Still: ${habitText(status.habit)} (${status.runs} of last ${status.of} runs)`
            : status.kind === "fixed"
              ? `Fixed ✓ It used to: ${habitText(status.habit)}`
              : "No habit, nice"}
        </span>
      </div>
    </li>
  );
}

/**
 * Pro (brief 60): the coach that remembers every run, on every device. Reads
 * the server memory (last ~60 runs); on failure, this device's history.
 */
function ProCoach({
  last,
  onStartFix,
  onPlay,
}: {
  last: CoachResult | null;
  onStartFix: (coach: CoachResult) => void;
  onPlay: () => void;
}) {
  const [memory, setMemory] = useState<CoachMemory | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      await uploadLocalCoachHistoryOnce();
      const m = await fetchCoachHistory();
      if (live) setMemory(m);
    })();
    return () => {
      live = false;
    };
  }, []);
  // Runs from before any memory existed: the last run alone is a start.
  const runs: CoachHistoryEntry[] = useMemo(() => {
    const h = memory?.runs ?? [];
    return h.length > 0 ? h : last ? [{ atMs: last.atMs, perTone: last.perTone }] : [];
  }, [memory, last]);
  const trends = useMemo(() => toneTrends(runs), [runs]);
  const next = useMemo(() => fixNext(runs), [runs]);
  const practised = useMemo(() => loadPractised(), []);
  const viewedRef = useRef(false);
  useEffect(() => {
    if (!memory || viewedRef.current) return;
    viewedRef.current = true;
    track({ type: "coach_pro_viewed", tones: trends.length, runs: runs.length });
  }, [memory, trends.length, runs.length]);

  if (!memory) return <p className="note coach-based-on">Loading your coach…</p>;
  if (trends.length === 0) {
    return (
      <section className="progress-card coach-empty">
        <h3>Your coach is ready</h3>
        <p className="note">Play one run. Your coach remembers every run from there, on every device.</p>
        <button type="button" className="primary" onClick={onPlay}>
          Play a run
        </button>
      </section>
    );
  }
  return (
    <>
      <p className="note coach-based-on">
        Based on your last {runs.length} {runs.length === 1 ? "run" : "runs"}
        {memory.source === "local" ? " on this device" : ""}
      </p>
      {next ? (
        isPractised(practised, next.tone, next.habit, runs[runs.length - 1]?.atMs ?? 0) ? (
          <PractisedCard tone={next.tone} habit={next.habit} onPlay={onPlay} />
        ) : (
          <FixNextCard next={next} last={last} onStartFix={onStartFix} />
        )
      ) : (
        <section className="go-card go-coach coach-fix">
          <div className="go-coach-head">
            <span className="go-coach-eyebrow">Fix next</span>
          </div>
          <h3 className="go-coach-title">No habit left to fix. Nice.</h3>
          <p className="go-coach-body">Keep flying: your coach watches every run.</p>
        </section>
      )}
      <section className="progress-card coach-pro-memory">
        <div className="progress-card-header">
          <h3>Your habits over time</h3>
          <span className="badge">PRO</span>
        </div>
        <ul className="coach-trend-list">
          {trends.map((t) => (
            <TrendRow key={t.tone} trend={t} />
          ))}
        </ul>
      </section>
    </>
  );
}

/**
 * Every word of this fix was practised since the last run: no "Start the fix"
 * again. A run checks whether it held; if the habit is still there, the fix
 * comes back after that run.
 */
function PractisedCard({ tone, habit, onPlay }: { tone: Tone; habit: Habit | null; onPlay: () => void }) {
  return (
    <section className="go-card go-coach coach-fix coach-practised">
      <div className="go-coach-head">
        <ToneMarkIcon tone={tone} className="go-coach-icon" />
        <span className="go-coach-eyebrow">Practise done ✓</span>
      </div>
      <h3 className="go-coach-title">{coachHeadline(tone, habit)}</h3>
      <p className="go-coach-body">You practised every word. Now fly a run: your coach checks if the fix holds.</p>
      <button type="button" className="go-btn-primary" onClick={onPlay}>
        Play a run
      </button>
    </section>
  );
}

/** Pro: the most persistent habit, with "Start the fix" into the practise flow. */
function FixNextCard({
  next,
  last,
  onStartFix,
}: {
  next: FixNext;
  last: CoachResult | null;
  onStartFix: (coach: CoachResult) => void;
}) {
  // Words come from the last run when it flew this tone's fix; else the
  // practise flow opens without a word list.
  const words = last?.tone === next.tone ? last.words : [];
  const plan: CoachResult = {
    atMs: last?.atMs ?? 0,
    tone: next.tone,
    pct: last?.perTone[next.tone - 1]?.pct ?? null,
    habit: next.habit,
    words,
    perTone: last?.perTone ?? [],
    why: `Your coach saw this in ${next.runs} of your last ${next.of} ${next.of === 1 ? "run" : "runs"} with the ${toneName(next.tone)}.`,
  };
  const cue = coachCue(next.tone, next.habit);
  return (
    <section className="go-card go-coach coach-fix">
      <div className="go-coach-head">
        <ToneMarkIcon tone={next.tone} className="go-coach-icon" />
        <span className="go-coach-eyebrow">Fix next</span>
      </div>
      <h3 className="go-coach-title">{coachHeadline(next.tone, next.habit)}</h3>
      {cue && <p className="go-coach-body">{cue}</p>}
      {words.length > 0 && (
        <div className="coach-practise-words">
          {words.map((w) => (
            <span key={w.wordId} className="coach-word">
              <span className="coach-word-hanzi">{w.hanzi}</span>
              <span className="coach-word-pinyin">{w.pinyin}</span>
            </span>
          ))}
        </div>
      )}
      <button type="button" className="go-btn-primary" onClick={() => onStartFix(plan)}>
        Start the fix
      </button>
    </section>
  );
}
