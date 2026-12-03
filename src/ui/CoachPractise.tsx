import type { Tone } from "../game/gates.ts";
import type { Habit } from "../game/coach.ts";
import { coachCue, coachHeadline, zoneSpan } from "../game/coachCopy.ts";
import type { Word } from "../game/words.ts";
import { ToneMarkIcon } from "./toneIcons.tsx";

/** Brief 59: what "Start the fix" hands the visualiser. */
export interface CoachPlan {
  tone: Tone;
  habit: Habit | null;
  wordIds: string[];
}

/** Tries in the zone a word needs before it is done. */
export const TRIES_TO_DONE = 3;

export interface PractiseState {
  /** Index into the plan's resolved words. */
  index: number;
  /** In-zone tries per word id. */
  hits: Record<string, number>;
  /** All tries per word id. */
  tries: Record<string, number>;
  /** The coach's line after the last try. */
  line: string | null;
}

/**
 * The coach's panel over the visualiser (brief 59): the word list, progress on
 * the current word, the last try's line, and the drill at the end. The
 * visualiser itself stays as it is; this only sits on top.
 */
export function CoachPractisePanel({
  plan,
  words,
  state,
  onPick,
  onDrill,
  onExit,
}: {
  plan: CoachPlan;
  words: Word[];
  state: PractiseState;
  onPick: (i: number) => void;
  onDrill: () => void;
  onExit: () => void;
}) {
  const allDone = words.length > 0 && words.every((w) => (state.hits[w.id] ?? 0) >= TRIES_TO_DONE);
  const current = words[state.index];
  const hits = current ? Math.min(TRIES_TO_DONE, state.hits[current.id] ?? 0) : 0;
  return (
    <section className="coach-practise" aria-label="Coach practise">
      <div className="coach-practise-head">
        <ToneMarkIcon tone={plan.tone} className="go-coach-icon" />
        <span className="go-coach-eyebrow">Coach · practise</span>
        <button type="button" className="coach-practise-exit" onClick={onExit} aria-label="Leave practise">
          ×
        </button>
      </div>
      <p className="coach-practise-title">{coachHeadline(plan.tone, plan.habit)}</p>
      {coachCue(plan.tone, plan.habit) && <p className="coach-practise-cue">{coachCue(plan.tone, plan.habit)}</p>}
      <div className="coach-practise-words">
        {words.map((w, i) => {
          const done = (state.hits[w.id] ?? 0) >= TRIES_TO_DONE;
          return (
            <button
              key={w.id}
              type="button"
              className={`coach-word${i === state.index ? " active" : ""}${done ? " done" : ""}`}
              onClick={() => onPick(i)}
            >
              <span className="coach-word-hanzi">{w.hanzi}</span>
              <span className="coach-word-pinyin">{done ? "✓" : w.pinyin}</span>
            </button>
          );
        })}
      </div>
      {allDone ? (
        <button type="button" className="go-btn-primary coach-practise-drill" onClick={onDrill}>
          Play a tone-{plan.tone} drill
        </button>
      ) : (
        <p className="coach-practise-progress">
          <span className="coach-dots" aria-label={`${hits} of ${TRIES_TO_DONE} in the zone`}>
            {Array.from({ length: TRIES_TO_DONE }, (_, i) => (
              <span key={i} className={i < hits ? "coach-dot on" : "coach-dot"} />
            ))}
          </span>
          <span>{state.line ?? "Tap the word to hear it, then say it."}</span>
        </p>
      )}
    </section>
  );
}

/** The "land here" band over the canvas: the zone the player keeps missing. */
export function LandHere({ habit }: { habit: Habit | null }) {
  if (!habit) return null;
  const [a, b] = zoneSpan(habit.zone);
  return (
    <div className="coach-land" style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }} aria-hidden="true">
      <span className="coach-land-label">land here</span>
    </div>
  );
}
