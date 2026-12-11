import type { Tone } from "../game/gates.ts";
import type { Direction, Habit, ZoneKey } from "../game/coach.ts";
import { coachCue, coachHeadline, habitWhy, zoneName } from "../game/coachCopy.ts";
import type { Word } from "../game/words.ts";
import { ToneMarkIcon } from "./toneIcons.tsx";
import { toneName } from "../site/toneNames.ts";

/** Brief 59: what "Start the fix" hands the visualiser. */
export interface CoachPlan {
  tone: Tone;
  habit: Habit | null;
  wordIds: string[];
  /** Brief 60: a "why" line other than the last run's (Pro "fix next"). */
  why?: string | null;
}

/** Good tries a word needs before it is done. */
export const TRIES_TO_DONE = 3;

/** One zone of the last try, for the chips: OK, or which way it missed. */
export interface ZoneRead {
  zone: ZoneKey;
  miss: Direction | null;
}

export interface PractiseState {
  /** Index into the plan's resolved words. */
  index: number;
  /** Good tries per word id. */
  hits: Record<string, number>;
  /** All tries per word id. */
  tries: Record<string, number>;
  /** The coach's line after the last try. */
  line: string | null;
  /** The last try, zone by zone. */
  last: ZoneRead[] | null;
  /** The last try was not this tone's shape at all (flat, wrong way...): its chip. */
  shape?: string | null;
  /** Whether the last try was good: the right tone, every judged part OK. */
  landed: boolean | null;
}

export const EMPTY_PRACTISE: PractiseState = { index: 0, hits: {}, tries: {}, line: null, last: null, landed: null };

/**
 * The coach's practise panel over the visualiser (brief 59). Says why this
 * fix, what to listen for, and after each try which part of the line was
 * right or wrong. A word is done after 3 good tries; then a drill.
 */
export function CoachPractisePanel({
  plan,
  words,
  state,
  onPick,
  onHear,
  onDrill,
  onExit,
  className = "",
}: {
  plan: CoachPlan;
  words: Word[];
  state: PractiseState;
  onPick: (i: number) => void;
  onHear: () => void;
  onDrill: () => void;
  onExit: () => void;
  className?: string;
}) {
  const doneCount = words.filter((w) => (state.hits[w.id] ?? 0) >= TRIES_TO_DONE).length;
  const allDone = words.length > 0 && doneCount === words.length;
  const current = words[state.index];
  const hits = current ? Math.min(TRIES_TO_DONE, state.hits[current.id] ?? 0) : 0;
  const tried = current ? (state.tries[current.id] ?? 0) > 0 : false;
  const why = plan.why !== undefined ? plan.why : habitWhy(plan.tone, plan.habit);
  const cue = coachCue(plan.tone, plan.habit);
  return (
    <section className={`coach-practise ${className}`} aria-label="Coach practise">
      <div className="coach-practise-head">
        <ToneMarkIcon tone={plan.tone} className="go-coach-icon" />
        <span className="go-coach-eyebrow">Coach · practise</span>
        <span className="coach-practise-count">
          {doneCount}/{words.length} words
        </span>
        <button type="button" className="coach-practise-exit" onClick={onExit} aria-label="Leave practise">
          ×
        </button>
      </div>

      <h3 className="coach-practise-title">{coachHeadline(plan.tone, plan.habit)}</h3>
      {why && <p className="coach-practise-why">{why}</p>}
      {cue && <p className="coach-practise-cue">{cue}</p>}

      <div className="coach-practise-words" role="list">
        {words.map((w, i) => {
          const h = Math.min(TRIES_TO_DONE, state.hits[w.id] ?? 0);
          const done = h >= TRIES_TO_DONE;
          return (
            <button
              key={w.id}
              type="button"
              role="listitem"
              className={`coach-word${i === state.index ? " active" : ""}${done ? " done" : ""}`}
              onClick={() => onPick(i)}
              aria-label={`${w.hanzi} ${w.pinyin}, ${h} of ${TRIES_TO_DONE} good tries`}
            >
              <span className="coach-word-hanzi">{w.hanzi}</span>
              <span className="coach-word-meta">
                <span className="coach-word-pinyin">{w.pinyin}</span>{" "}
                <span className="coach-word-score">{done ? "✓" : `${h}/${TRIES_TO_DONE}`}</span>
              </span>
            </button>
          );
        })}
      </div>

      {allDone ? (
        <div className="coach-practise-done">
          <p>
            <strong>All {words.length} words done.</strong> Now try it at game speed.
          </p>
          <button type="button" className="go-btn-primary" onClick={onDrill}>
            Play a {toneName(plan.tone)} drill
          </button>
        </div>
      ) : current ? (
        <div className="coach-practise-now">
          <div className="coach-practise-step">
            <button type="button" className="coach-hear" onClick={onHear}>
              ▶ Hear {current.hanzi}
            </button>
            <span>then say it. Watch the bold part of the line.</span>
          </div>
          {tried && state.last ? (
            <div className={`coach-try${state.landed ? " good" : ""}`} aria-live="polite">
              <div className="coach-try-zones">
                {state.shape && <span className="coach-zone-chip miss">{state.shape} ✗</span>}
                {state.last.map((z) => (
                  <span key={z.zone} className={`coach-zone-chip${z.miss ? " miss" : " ok"}`}>
                    {zoneName(plan.tone, z.zone)} {z.miss ? (z.miss === "high" ? "too high ↓" : "too low ↑") : "✓"}
                  </span>
                ))}
              </div>
              <p className="coach-try-line">{state.line}</p>
            </div>
          ) : (
            <p className="coach-practise-how">
              Say it right {TRIES_TO_DONE} times and the word is done.
            </p>
          )}
          <p className="coach-progress">
            <span className="coach-progress-bar" aria-hidden="true">
              <span style={{ width: `${(hits / TRIES_TO_DONE) * 100}%` }} />
            </span>
            {hits}/{TRIES_TO_DONE} good tries on {current.hanzi}
          </p>
        </div>
      ) : (
        <p className="coach-practise-how">Loading your words…</p>
      )}
    </section>
  );
}
