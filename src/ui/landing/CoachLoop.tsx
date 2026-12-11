import { useEffect, useRef, useState } from "react";
import { brand } from "../../brand.ts";

/**
 * Landing → "How it works": the coach loop (brief 63). Play → the coach spots
 * the tone → practise with instant feedback → play again. The four steps are
 * tabs beside one big screen; while the section is on screen they step through
 * on their own, in a loop. Static screens, no mic code.
 *
 * Autoplay stops for good once the visitor picks a tab, pauses while the
 * pointer or focus is inside, and never runs under reduced motion.
 */

const COPY = brand.landing.coachLoop;
/** How long each step stays up. Also the tab's progress-bar duration (sky.css). */
const STEP_MS = 4000;

export function CoachLoop() {
  const [at, setAt] = useState(0);
  const [auto, setAuto] = useState(true);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    // Reduced motion: never counts as on screen, so autoplay never starts.
    const reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting && !reduced), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // inView starts false, so the prerender and first paint never show the timer.
  const running = auto && inView && !paused;
  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => setAt((i) => (i + 1) % COPY.steps.length), STEP_MS);
    return () => window.clearTimeout(id);
  }, [running, at]);

  const pick = (i: number) => {
    setAuto(false);
    setAt(i);
  };

  return (
    <section
      id="how-it-works"
      ref={ref}
      className="sky-section cl"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="sky-head cl-head">
        <h2>{COPY.title}</h2>
        <p>{COPY.lede}</p>
      </div>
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
              onClick={() => pick(i)}
            >
              <span className="cl-num" aria-hidden="true">{i + 1}</span>
              <span>
                <b>{s.title}</b>
                <span className="cl-tab-body">{s.body}</span>
              </span>
              {/* Restarts per step (key), fills over STEP_MS while autoplay runs. */}
              {i === at && auto && inView && (
                <span key={at} className={`cl-bar${running ? "" : " cl-bar-paused"}`} aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
        <div id="cl-panel" role="tabpanel" aria-labelledby={`cl-tab-${at}`} className="cl-frame cl-frame-big">
          {COPY.steps.map((s, i) => (
            <img
              key={s.img}
              className={`cl-shot${i === at ? " is-on" : ""}`}
              src={s.img}
              width={s.w}
              height={s.h}
              alt={i === at ? s.alt : ""}
              aria-hidden={i === at ? undefined : true}
              loading={i === 0 ? undefined : "lazy"}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
