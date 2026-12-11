import { useState } from "react";
import { brand } from "../../brand.ts";

/**
 * Landing → "How it works": the coach loop (brief 63). Play → the coach spots
 * the tone → practise with instant feedback → play again. Static screens, no
 * mic code.
 *
 * Three layouts for Pierre to pick from in review (`variant`); the losers get
 * deleted once he chooses.
 * - `steps`: four numbered cards in a row, a loop-back arrow after the last.
 * - `stepper`: one big screen, the four steps as tabs beside it.
 * - `zigzag`: one row per step, screen and text alternating sides.
 */

const COPY = brand.landing.coachLoop;
type Step = (typeof COPY.steps)[number];
export type CoachLoopVariant = "steps" | "stepper" | "zigzag";

function Shot({ step, eager }: { step: Step; eager?: boolean }) {
  return (
    <img
      className="cl-shot"
      src={step.img}
      width={step.w}
      height={step.h}
      alt={step.alt}
      loading={eager ? undefined : "lazy"}
    />
  );
}

function Head() {
  return (
    <div className="sky-head cl-head">
      <h2>{COPY.title}</h2>
      <p>{COPY.lede}</p>
    </div>
  );
}

function Steps() {
  return (
    <ol className="cl-steps">
      {COPY.steps.map((s, i) => (
        <li key={s.title} className="cl-card">
          <span className="cl-num" aria-hidden="true">{i + 1}</span>
          <h3>{s.title}</h3>
          <p>{s.body}</p>
          <div className="cl-frame">
            <Shot step={s} />
          </div>
        </li>
      ))}
      <li className="cl-again" aria-label="Then play again">
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path d="M38 14 A16 16 0 1 0 40 30" />
          <path d="M32 12 L39 14 L37 6" />
        </svg>
        <span>Again</span>
      </li>
    </ol>
  );
}

function Stepper() {
  const [at, setAt] = useState(0);
  const step = COPY.steps[at];
  return (
    <div className="cl-stepper">
      <div className="cl-tabs" role="tablist" aria-label="The coach loop">
        {COPY.steps.map((s, i) => (
          <button
            key={s.title}
            role="tab"
            id={`cl-tab-${i}`}
            aria-selected={i === at}
            aria-controls="cl-panel"
            className="cl-tab"
            onClick={() => setAt(i)}
          >
            <span className="cl-num" aria-hidden="true">{i + 1}</span>
            <span>
              <b>{s.title}</b>
              <span className="cl-tab-body">{s.body}</span>
            </span>
          </button>
        ))}
      </div>
      <div id="cl-panel" role="tabpanel" aria-labelledby={`cl-tab-${at}`} className="cl-frame cl-frame-big">
        <Shot step={step} eager />
      </div>
    </div>
  );
}

function Zigzag() {
  return (
    <ol className="cl-zigzag">
      {COPY.steps.map((s, i) => (
        <li key={s.title} className="cl-row">
          <div className="cl-row-text">
            <span className="cl-num" aria-hidden="true">{i + 1}</span>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
            {i === COPY.steps.length - 1 && <p className="cl-back">↺ Back to 1, one tone better.</p>}
          </div>
          <div className="cl-frame">
            <Shot step={s} />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function CoachLoop({ variant = "steps" }: { variant?: CoachLoopVariant }) {
  return (
    <section id="how-it-works" className={`sky-section cl cl--${variant}`}>
      <Head />
      {variant === "steps" ? <Steps /> : variant === "stepper" ? <Stepper /> : <Zigzag />}
    </section>
  );
}
