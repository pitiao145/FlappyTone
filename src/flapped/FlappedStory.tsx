/**
 * "Your 2026, Flapped" (brief 64): the tap-through year recap. Full screen on
 * a phone, a phone-shaped frame on desktop.
 *
 * Tap right = next, tap left = back, hold = pause, arrows/Escape on a
 * keyboard. The backdrop is the game's own world (`scene.ts`), drawn in a rAF
 * loop from a mutable object (hard rule 1); React only renders on a slide
 * change. Progress bars are CSS animations, so a running slide costs no
 * React work at all.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { track } from "../analytics/client.ts";
import type { Tone } from "../game/gates.ts";
import { scaleForDpr } from "../render/canvas.ts";
import { toneName } from "../site/toneNames.ts";
import { TONE_LINE_COLOR } from "../ui/toneColors.ts";
import { ToneMarkIcon } from "../ui/toneIcons.tsx";
import { copy, hourLabel, WEEKDAYS } from "./copy.ts";
import { drawScene, newScene, type SceneState } from "./scene.ts";
import { downloadFlapped, renderFlappedCard, shareFlapped } from "./shareCard.ts";
import { buildSlides, THEME_CYCLE, type Slide } from "./slides.ts";
import { pop, playToneClip, setMuted, stopAll, unlock, warmClip } from "./sound.ts";
import type { FlappedStats } from "./stats.ts";
import "./flapped.css";

export type FlappedSource = "bell" | "banner" | "progress" | "link" | "example";

interface Props {
  stats: FlappedStats;
  year: number;
  /** A signed-out visitor's example story: badge on every slide, sign-up at the end. */
  example?: boolean;
  source: FlappedSource;
  onClose: () => void;
  /** Example only: "Make mine". */
  onSignUp?: () => void;
}

const HOLD_MS = 220;
const PHOTO = "/pierre-note.jpg";
const BIRD = "/Bird-hor-no-halo.png";

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number that counts up once, written straight to the DOM (no per-frame React). */
function CountUp({ value, ms = 1400 }: { value: number; ms?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reducedMotion()) {
      el.textContent = value.toLocaleString("en-US");
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - p, 4);
      el.textContent = Math.round(value * e).toLocaleString("en-US");
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <span ref={ref} className="fl-count">0</span>;
}

/** Kinetic line: each word rises in, staggered from `delay` (ms). */
function Rise({ text, delay = 0, className = "" }: { text: string; delay?: number; className?: string }) {
  return (
    <span className={`fl-rise ${className}`}>
      {text.split(" ").map((w, i) => (
        <span key={i} className="fl-word" style={{ "--d": `${delay + i * 70}ms` } as CSSProperties}>
          {w}&nbsp;
        </span>
      ))}
    </span>
  );
}

function ToneChip({ tone, big = false }: { tone: Tone; big?: boolean }) {
  return (
    <span className={`fl-tone-chip${big ? " fl-tone-chip--big" : ""}`} style={{ "--tone": TONE_LINE_COLOR[tone] } as CSSProperties}>
      <ToneMarkIcon tone={tone} />
    </span>
  );
}

/** The SVG voice lines for the Pro shape slide: then, now, our native speaker. */
function ShapeLines({ then, now, jane }: { then: number[]; now: number[]; jane: number[] }) {
  const path = (line: number[]) =>
    line.map((c, i) => `${i ? "L" : "M"}${(i / (line.length - 1)) * 300},${10 + ((5 - c) / 4) * 160}`).join(" ");
  return (
    <svg className="fl-shape" viewBox="0 0 300 180" aria-hidden="true">
      <path d={path(jane)} className="fl-shape-jane" pathLength={1} />
      <path d={path(then)} className="fl-shape-then" pathLength={1} />
      <path d={path(now)} className="fl-shape-now" pathLength={1} />
    </svg>
  );
}

function Photo() {
  const [src, setSrc] = useState(PHOTO);
  return <img className="fl-photo" src={src} alt="Pierre" onError={() => setSrc(BIRD)} />;
}

export function FlappedStory({ stats, year, example = false, source, onClose, onSignUp }: Props) {
  const slides = useMemo(() => buildSlides(stats, { example }), [stats, example]);
  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [guess, setGuess] = useState<Tone | null>(null);
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null);
  const slide: Slide = slides[index];

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneState>(newScene(performance.now()));
  const holdRef = useRef<{ timer: number; held: boolean } | null>(null);
  const seenRef = useRef(new Set<number>());
  const finishedRef = useRef(false);
  const tapRef = useRef({ x: 0.5, y: 0.5 });

  // Opened.
  useEffect(() => {
    track({ type: "flapped_opened", variant: stats.variant, example, source, pro: stats.isPro });
    return () => stopAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The backdrop's frame loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    const frame = frameRef.current;
    if (!canvas || !frame) return;
    sceneRef.current.still = reducedMotion();
    let raf = 0;
    const draw = (now: number) => {
      const w = frame.clientWidth;
      const h = frame.clientHeight;
      const ctx = w > 0 && h > 0 ? scaleForDpr(canvas, w, h) : null;
      if (ctx) drawScene(ctx, w, h, sceneRef.current, now);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Each slide sets the scene: its theme wipes in from the tap.
  useEffect(() => {
    const st = sceneRef.current;
    const now = performance.now();
    if (st.theme !== slide.theme) {
      st.from = st.theme;
      st.wipeAt = now;
      st.wipeX = tapRef.current.x;
      st.wipeY = tapRef.current.y;
      st.theme = slide.theme;
    }
    st.startedAt = now;
    st.bird = "flying";
    const cfg = sceneFor(slide, stats, guess);
    st.mode = cfg.mode;
    st.tones = cfg.tones;
    st.speed = cfg.speed;
    st.band = cfg.band;
    if (!seenRef.current.has(index)) {
      seenRef.current.add(index);
      track({ type: "flapped_slide", slide: slide.id, index });
    }
    if (slide.id === "guess" && stats.best) warmClip(stats.best.tone);
    if (slide.id === "boss" && stats.weakest) playToneClip(stats.weakest.tone);
    if (slide.id === "improved" && stats.improved) playToneClip(stats.improved.tone);
    if ((slide.id === "share" || slide.id === "miniEnd" || slide.id === "exampleEnd") && !finishedRef.current) {
      finishedRef.current = true;
      track({ type: "flapped_finished", variant: stats.variant, example });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // The intro flies through every theme, one per gate.
  useEffect(() => {
    if (slide.id !== "intro" || reducedMotion()) return;
    let i = 0;
    const id = window.setInterval(() => {
      const st = sceneRef.current;
      i = (i + 1) % THEME_CYCLE.length;
      st.from = st.theme;
      st.wipeAt = performance.now();
      st.wipeX = 0.26;
      st.wipeY = 0.65;
      st.theme = THEME_CYCLE[i];
    }, 2300);
    return () => window.clearInterval(id);
  }, [slide.id]);

  // The share card, rendered once when the end comes near.
  useEffect(() => {
    if (example || card || index < slides.length - 3) return;
    let live = true;
    void renderFlappedCard(stats, year).then((blob) => {
      if (live && blob) setCard({ blob, url: URL.createObjectURL(blob) });
    });
    return () => {
      live = false;
    };
  }, [index, slides.length, example, card, stats, year]);
  useEffect(() => () => {
    if (card) URL.revokeObjectURL(card.url);
  }, [card]);

  const go = useCallback(
    (delta: number) => {
      setIndex((i) => {
        const next = Math.max(0, Math.min(slides.length - 1, i + delta));
        if (next !== i) pop(delta > 0 ? 1 : 0.8);
        return next;
      });
      setPaused(false);
    },
    [slides.length],
  );

  const start = () => {
    unlock();
    setStarted(true);
    go(1);
  };

  const answer = (tone: Tone) => {
    if (guess || !stats.best) return;
    setGuess(tone);
    const st = sceneRef.current;
    st.mode = "corridor";
    st.tones = [stats.best.tone];
    st.startedAt = performance.now();
    st.bird = "success";
    st.birdAt = performance.now();
    playToneClip(stats.best.tone);
    track({ type: "flapped_guess", correct: tone === stats.best.tone });
  };

  // Tap zones and hold-to-pause.
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    const r = frameRef.current?.getBoundingClientRect();
    if (r) tapRef.current = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    const hold = { timer: 0, held: false };
    hold.timer = window.setTimeout(() => {
      hold.held = true;
      setPaused(true);
    }, HOLD_MS);
    holdRef.current = hold;
  };
  const onPointerUp = () => {
    const hold = holdRef.current;
    holdRef.current = null;
    if (!hold) return;
    window.clearTimeout(hold.timer);
    if (hold.held) {
      setPaused(false);
      return;
    }
    if (slide.id === "intro" && !started) return start();
    // The question waits for an answer; the end waits for a button.
    if (slide.ms === null && slide.id !== "guess") {
      if (tapRef.current.x < 1 / 3) go(-1);
      return;
    }
    if (slide.id === "guess" && !guess && tapRef.current.x >= 1 / 3) return;
    go(tapRef.current.x < 1 / 3 ? -1 : 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        if (!started) start();
        else if (slide.ms !== null || (slide.id === "guess" && guess)) go(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go, onClose, slide, guess, started]);

  const toggleMute = () => {
    setMuted(!muted);
    setMutedState(!muted);
  };

  const share = async () => {
    const outcome = await shareFlapped(card?.blob ?? null, year);
    track({ type: "flapped_shared", outcome });
  };
  const save = () => {
    if (!card) return;
    downloadFlapped(card.blob, year);
    track({ type: "flapped_shared", outcome: "downloaded" });
  };
  const replay = () => {
    setGuess(null);
    setIndex(0);
    setStarted(false);
  };

  // A guess slide counts as an answered auto slide once answered.
  const barMs = slide.id === "guess" && guess ? 5200 : slide.ms;

  return (
    <div className="flapped" role="dialog" aria-modal="true" aria-label={copy.title(year)}>
      <div
        ref={frameRef}
        className={`fl-frame fl-slide-${slide.id}${paused ? " is-paused" : ""}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          if (holdRef.current) window.clearTimeout(holdRef.current.timer);
          holdRef.current = null;
          setPaused(false);
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas ref={canvasRef} className="fl-canvas" aria-hidden="true" />
        <div className="fl-veil" />

        <div className="fl-top">
          <div className="fl-bars">
            {slides.map((s, i) => (
              <span key={s.id} className="fl-bar">
                <span
                  key={i === index ? `${index}-${barMs}` : i}
                  className={`fl-bar-fill${i < index ? " is-done" : i === index ? " is-on" : ""}`}
                  style={i === index && barMs ? ({ "--ms": `${barMs}ms` } as CSSProperties) : undefined}
                  onAnimationEnd={i === index && barMs ? () => go(1) : undefined}
                />
              </span>
            ))}
          </div>
          <div className="fl-controls">
            {example && <span className="fl-example">{copy.example}</span>}
            <button type="button" className="fl-icon-btn" onClick={toggleMute} aria-label={muted ? "Sound on" : "Sound off"}>
              {muted ? "🔇" : "🔊"}
            </button>
            <button type="button" className="fl-icon-btn" onClick={onClose} aria-label={copy.close}>
              ×
            </button>
          </div>
        </div>

        <div className="fl-content" key={`${index}-${guess ?? "q"}`}>
          {renderSlide(slide, stats, year, { guess, answer, started, start, card, share, save, replay, onClose, onSignUp })}
        </div>
      </div>
    </div>
  );
}

interface SlideCtx {
  guess: Tone | null;
  answer: (t: Tone) => void;
  started: boolean;
  start: () => void;
  card: { blob: Blob; url: string } | null;
  share: () => void;
  save: () => void;
  replay: () => void;
  onClose: () => void;
  onSignUp?: () => void;
}

function sceneFor(slide: Slide, s: FlappedStats, guess: Tone | null): Pick<SceneState, "mode" | "tones" | "speed" | "band"> {
  const all: Tone[] = [1, 2, 3, 4];
  switch (slide.id) {
    case "intro":
      return { mode: "fly", tones: all, speed: 150, band: [0.42, 1] };
    case "runs":
      return { mode: "fly", tones: all, speed: 170, band: [0.5, 1] };
    case "gates":
      return { mode: "fly", tones: [4, 2, 1, 3], speed: 330, band: [0.5, 1] };
    case "guess":
      return guess && s.best
        ? { mode: "corridor", tones: [s.best.tone], speed: 150, band: [0.55, 1] }
        : { mode: "drift", tones: [], speed: 120, band: [0.62, 1] };
    case "boss":
      return { mode: "corridor", tones: s.weakest ? [s.weakest.tone] : [], speed: 150, band: [0.52, 1] };
    case "improved":
      return { mode: "corridor", tones: s.improved ? [s.improved.tone] : [], speed: 150, band: [0.52, 1] };
    case "share":
    case "miniEnd":
    case "exampleEnd":
      return { mode: "fly", tones: all, speed: 160, band: [0.6, 1] };
    case "note":
    case "shape":
      return { mode: "drift", tones: [], speed: 110, band: [0.62, 1] };
    default:
      return { mode: "fly", tones: [2, 4, 1, 3], speed: 115, band: [0.46, 1] };
  }
}

function Kicker({ children }: { children: ReactNode }) {
  return <p className="fl-kicker">{children}</p>;
}

function renderSlide(slide: Slide, s: FlappedStats, year: number, c: SlideCtx): ReactNode {
  switch (slide.id) {
    case "intro":
      return (
        <div className="fl-intro">
          <h1 className="fl-title">
            {copy.title(year)
              .split(" ")
              .map((word, w, words) => {
                const before = words.slice(0, w).join(" ").length + (w > 0 ? 1 : 0);
                return (
                  <span key={w} className={`fl-title-word${w === words.length - 1 ? " is-last" : ""}`}>
                    {word.split("").map((ch, i) => (
                      <span key={i} className="fl-letter" style={{ "--d": `${120 + (before + i) * 45}ms` } as CSSProperties}>
                        {ch}
                      </span>
                    ))}
                  </span>
                );
              })}
          </h1>
          <Rise text={copy.subtitle} delay={1100} className="fl-sub" />
          {!c.started && (
            <>
              <button type="button" className="fl-start" onClick={c.start}>
                {copy.start}
              </button>
              <p className="fl-hint">{copy.sound}</p>
            </>
          )}
        </div>
      );
    case "runs":
      return (
        <div className="fl-stat">
          <Kicker>{copy.runsTitle}</Kicker>
          <p className="fl-big">
            <CountUp value={s.runs} />
          </p>
          <Rise text={copy.runsUnit(s.runs)} delay={300} className="fl-unit" />
          <Rise text={s.variant === "mini" ? copy.miniRunsLine : copy.runsLine(s.runs)} delay={1300} className="fl-line" />
        </div>
      );
    case "gates":
      return (
        <div className="fl-stat">
          <p className="fl-big">
            <CountUp value={s.gates} ms={1800} />
          </p>
          <Rise text={copy.gatesUnit} delay={300} className="fl-unit" />
          <Rise text={copy.gatesLine(s.gates)} delay={1700} className="fl-line" />
        </div>
      );
    case "words":
      return (
        <div className="fl-stat">
          <Kicker>{copy.wordsTitle}</Kicker>
          <p className="fl-big">
            <CountUp value={s.words} />
          </p>
          <Rise text={copy.wordsUnit(s.words)} delay={300} className="fl-unit" />
          <div className="fl-hanzi" aria-hidden="true">
            {["媽", "好", "你", "謝", "學", "說", "愛", "龍", "茶", "山"].map((h, i) => (
              <span key={h} style={{ "--d": `${600 + i * 110}ms`, "--x": `${(i * 37) % 90}%` } as CSSProperties}>
                {h}
              </span>
            ))}
          </div>
          <Rise text={copy.wordsLine} delay={1500} className="fl-line" />
        </div>
      );
    case "weekday": {
      const w = s.weekday!;
      const max = Math.max(...w.counts, 1);
      return (
        <div className="fl-stat">
          <Kicker>{copy.weekdayTitle}</Kicker>
          <p className="fl-big fl-big--word">
            <Rise text={WEEKDAYS[w.index]} delay={200} />
          </p>
          <div className="fl-week" aria-hidden="true">
            {w.counts.map((n, i) => (
              <span key={i} className={`fl-week-col${i === w.index ? " is-fav" : ""}`}>
                <span className="fl-week-bar" style={{ "--h": `${Math.max(6, (n / max) * 100)}%`, "--d": `${500 + i * 90}ms` } as CSSProperties} />
                <span className="fl-week-day">{WEEKDAYS[i][0]}</span>
              </span>
            ))}
          </div>
          <Rise text={copy.weekdayLine[w.index]} delay={1500} className="fl-line" />
        </div>
      );
    }
    case "streak":
      return (
        <div className="fl-stat">
          <Kicker>{copy.streakTitle}</Kicker>
          <p className="fl-big">
            <CountUp value={s.streakBest} ms={900} />
          </p>
          <Rise text={copy.streakUnit(s.streakBest)} delay={300} className="fl-unit" />
          <div className="fl-flames" aria-hidden="true">
            {Array.from({ length: Math.min(s.streakBest, 14) }, (_, i) => (
              <span key={i} style={{ "--d": `${500 + i * 80}ms` } as CSSProperties}>
                🔥
              </span>
            ))}
          </div>
          <Rise text={copy.streakLine(s.streakBest)} delay={1500} className="fl-line" />
        </div>
      );
    case "guess": {
      const best = s.best!;
      if (!c.guess) {
        return (
          <div className="fl-stat">
            <Rise text={copy.guessQuestion} className="fl-question" />
            <div className="fl-guess">
              {([1, 2, 3, 4] as Tone[]).map((t, i) => (
                <button
                  key={t}
                  type="button"
                  className="fl-guess-btn"
                  style={{ "--d": `${600 + i * 90}ms`, "--tone": TONE_LINE_COLOR[t] } as CSSProperties}
                  onClick={() => c.answer(t)}
                >
                  <ToneChip tone={t} />
                  <span>{toneName(t)}</span>
                </button>
              ))}
            </div>
          </div>
        );
      }
      const res = c.guess === best.tone ? copy.guessRight(best.tone, best.pct) : copy.guessWrong(best.tone, best.pct);
      return (
        <div className="fl-stat fl-reveal">
          <ToneChip tone={best.tone} big />
          <Rise text={res.lead} className="fl-unit" />
          <p className="fl-big">
            <CountUp value={best.pct} ms={1000} />
            <span className="fl-pct">%</span>
          </p>
          <Rise text={res.line} delay={700} className="fl-line" />
          <div className="fl-burst" aria-hidden="true">
            {Array.from({ length: 14 }, (_, i) => (
              <span key={i} style={{ "--a": `${i * (360 / 14)}deg`, "--tone": TONE_LINE_COLOR[best.tone] } as CSSProperties} />
            ))}
          </div>
        </div>
      );
    }
    case "boss": {
      const w = s.weakest!;
      return (
        <div className="fl-stat fl-boss">
          <Kicker>{copy.bossTitle}</Kicker>
          <p className="fl-big fl-big--word">
            <Rise text={copy.bossTone(w.tone)} delay={200} />
          </p>
          <div className="fl-hp" aria-hidden="true">
            <span className="fl-hp-label">BOSS</span>
            <span className="fl-hp-track">
              <span className="fl-hp-fill" style={{ "--p": `${100 - w.pct}%` } as CSSProperties} />
            </span>
          </div>
          <Rise text={copy.bossLine(w.pct)} delay={1200} className="fl-line" />
        </div>
      );
    }
    case "improved": {
      const im = s.improved!;
      return (
        <div className="fl-stat">
          <Kicker>{copy.improvedTitle}</Kicker>
          <p className="fl-big fl-big--word">
            <Rise text={copy.improvedTone(im.tone)} delay={200} />
          </p>
          <div className="fl-climb" aria-hidden="true">
            <span className="fl-climb-from" style={{ "--p": `${im.from}%` } as CSSProperties}>
              {im.from}%
            </span>
            <span className="fl-climb-arrow">→</span>
            <span className="fl-climb-to" style={{ "--p": `${im.to}%` } as CSSProperties}>
              <CountUp value={im.to} ms={1600} />%
            </span>
          </div>
          <Rise text={copy.improvedLine(im.delta, im.sinceDay)} delay={1500} className="fl-line" />
        </div>
      );
    }
    case "time": {
      const t = s.timeOfDay!;
      return (
        <div className="fl-stat">
          <div className="fl-sky" aria-hidden="true">
            <span className={`fl-sun${t.period === "night" ? " is-moon" : ""}`} style={{ "--a": `${(((t.hour - 6 + 24) % 12) / 12) * 180 - 90}deg` } as CSSProperties} />
          </div>
          <p className="fl-big fl-big--word">
            <Rise text={copy.timeOfDay[t.period]} delay={300} />
          </p>
          <Rise text={copy.timeLine(t.hour)} delay={1400} className="fl-line" />
          <span className="fl-sr">{hourLabel(t.hour)}</span>
        </div>
      );
    }
    case "shape": {
      const sh = s.shape!;
      return (
        <div className="fl-stat">
          <Rise text={copy.shapeTitle(sh.tone, sh.sinceDay)} className="fl-unit" />
          <ShapeLines then={sh.then} now={sh.now} jane={sh.jane} />
          <p className="fl-legend">
            <span className="is-then">{copy.shapeLegend.then}</span>
            <span className="is-now">{copy.shapeLegend.now}</span>
            <span className="is-jane">{copy.shapeLegend.jane}</span>
          </p>
          <Rise text={copy.shapeLine(sh.closer)} delay={2200} className="fl-line" />
        </div>
      );
    }
    case "earlybird":
      return (
        <div className="fl-stat fl-earlybird">
          <span className="fl-badge" aria-hidden="true">
            EARLY
            <br />
            BIRD
          </span>
          <Rise text={copy.earlyBirdTitle} delay={500} className="fl-unit" />
          <Rise text={copy.earlyBirdLine} delay={1400} className="fl-line" />
        </div>
      );
    case "note":
      return (
        <div className="fl-note">
          <div className="fl-polaroid">
            <Photo />
          </div>
          <div className="fl-note-card">
            <Rise text={copy.noteHello} delay={400} className="fl-note-hello" />
            <Rise text={copy.noteBody} delay={1000} className="fl-note-body" />
            <Rise text={copy.noteAsk} delay={2600} className="fl-note-body" />
            <p className="fl-sign">Pierre</p>
          </div>
        </div>
      );
    case "miniEnd":
      return (
        <div className="fl-stat">
          <Rise text={copy.miniEndTitle} className="fl-big fl-big--word" />
          <Rise text={copy.miniEndLine} delay={600} className="fl-line" />
          <div className="fl-actions">
            <button type="button" className="fl-btn fl-btn--primary" onClick={c.onClose}>
              {copy.close}
            </button>
            <button type="button" className="fl-btn" onClick={c.replay}>
              {copy.replay}
            </button>
          </div>
        </div>
      );
    case "exampleEnd":
      return (
        <div className="fl-stat">
          <Rise text={copy.exampleEndTitle} className="fl-big fl-big--word" />
          <Rise text={copy.exampleEndLine} delay={500} className="fl-line" />
          <div className="fl-actions">
            <button type="button" className="fl-btn fl-btn--primary" onClick={c.onSignUp}>
              {copy.exampleEndCta}
            </button>
            <button type="button" className="fl-btn" onClick={c.replay}>
              {copy.replay}
            </button>
          </div>
        </div>
      );
    case "share":
      return (
        <div className="fl-share">
          <Rise text={copy.shareTitle(year)} className="fl-unit" />
          <div className="fl-card-wrap">{c.card ? <img className="fl-card" src={c.card.url} alt="" /> : <span className="fl-card fl-card--loading" />}</div>
          <div className="fl-actions">
            <button type="button" className="fl-btn fl-btn--primary" onClick={c.share}>
              {copy.share}
            </button>
            <button type="button" className="fl-btn" onClick={c.save} disabled={!c.card}>
              {copy.save}
            </button>
          </div>
          <div className="fl-actions fl-actions--quiet">
            <button type="button" className="fl-link" onClick={c.replay}>
              {copy.replay}
            </button>
            <button type="button" className="fl-link" onClick={c.onClose}>
              {copy.close}
            </button>
          </div>
        </div>
      );
  }
}
