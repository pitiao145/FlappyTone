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
import { buildSlides, THEME_CYCLE, type Slide, type SlideId } from "./slides.ts";
import { BobaShake, BossFight, Fireworks, GarbageTruck, LanternWish, RedEnvelope, type Act, type Register } from "./play.tsx";
import { LanternString, NightMarket, NightSky, PlaceTag, ScooterStage, Skyline, TaiwanSky, TempleWave, TouchengStage, TrainStage } from "./taiwan.tsx";
import { Bird, CastRow, HatchStage, PartyStage, PeekStage, SkyStage, TONE_BIRD, WeekHopper } from "./stage.tsx";
import { NoteReply, replyAllowed } from "./reply.tsx";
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
  /** The end's "Play now": closes the story and starts a run (inside the tap, for the mic). */
  onPlay?: () => void;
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
  // The bird rides the "now" line once it has drawn (SMIL: begins on mount, not at page load).
  const ride = useRef<SVGAnimateMotionElement>(null);
  useEffect(() => {
    const id = window.setTimeout(() => ride.current?.beginElement(), 1500);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <svg className="fl-shape" viewBox="0 0 300 180" aria-hidden="true">
      <path d={path(jane)} className="fl-shape-jane" pathLength={1} />
      <path d={path(then)} className="fl-shape-then" pathLength={1} />
      <path id="fl-now-line" d={path(now)} className="fl-shape-now" pathLength={1} />
      <image href="/Bird-hor-no-halo.png" width="70" height="70" x="-35" y="-35" className="fl-shape-rider">
        <animateMotion ref={ride} dur="2.4s" begin="indefinite" fill="freeze" rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="linear">
          <mpath href="#fl-now-line" />
        </animateMotion>
      </image>
    </svg>
  );
}

function Photo() {
  const [src, setSrc] = useState(PHOTO);
  return <img className="fl-photo" src={src} alt="Pierre" onError={() => setSrc(BIRD)} />;
}

export function FlappedStory({ stats, year, example = false, source, onClose, onSignUp, onPlay }: Props) {
  const slides = useMemo(() => buildSlides(stats, { example }), [stats, example]);
  const [index, setIndex] = useState(0);
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [guess, setGuess] = useState<Tone | null>(null);
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null);
  /** Interactive slides the player has played (bar runs, taps move on again). */
  const [done, setDone] = useState<Partial<Record<SlideId, true>>>({});
  const [wish, setWish] = useState<string | null>(null);
  /** "Write back to Pierre" is open on the note slide: the story holds still. */
  const [replying, setReplying] = useState(false);
  /** Only a signed-in (permanent) account may write back; never the example. */
  const [canReply, setCanReply] = useState(false);
  useEffect(() => {
    if (example) return;
    let live = true;
    void replyAllowed().then((ok) => {
      if (live) setCanReply(ok);
    });
    return () => {
      live = false;
    };
  }, [example]);
  const slide: Slide = slides[index];
  const waiting = slide.interactive && !done[slide.id];
  /** The on-screen moment's move, if any (play.tsx). */
  const actRef = useRef<Act | null>(null);
  const register = useCallback<Register>((act) => {
    actRef.current = act;
  }, []);
  const markDone = useCallback((id: SlideId) => setDone((d) => (d[id] ? d : { ...d, [id]: true })), []);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<SceneState>(newScene(performance.now()));
  /** The scene's clock: stops while paused, so the world freezes with the slide. */
  const clockRef = useRef(performance.now());
  const pausedRef = useRef(false);
  pausedRef.current = paused || replying;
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
    let last = performance.now();
    const draw = (now: number) => {
      if (!pausedRef.current) clockRef.current += Math.min(100, now - last);
      last = now;
      const w = frame.clientWidth;
      const h = frame.clientHeight;
      const ctx = w > 0 && h > 0 ? scaleForDpr(canvas, w, h) : null;
      if (ctx) drawScene(ctx, w, h, sceneRef.current, clockRef.current);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Each slide sets the scene: its theme wipes in from the tap.
  useEffect(() => {
    const st = sceneRef.current;
    const now = clockRef.current;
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
    st.showBird = cfg.showBird;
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
      if (pausedRef.current) return;
      const st = sceneRef.current;
      i = (i + 1) % THEME_CYCLE.length;
      st.from = st.theme;
      st.wipeAt = clockRef.current;
      st.wipeX = 0.26;
      st.wipeY = 0.65;
      st.theme = THEME_CYCLE[i];
    }, 2300);
    return () => window.clearInterval(id);
  }, [slide.id]);

  // The share card, rendered once when the end comes near.
  // After the lantern (its wish is on the card), or on reaching the end without one.
  const hasCard = !example && slides.some((x) => x.id === "share");
  const cardKey = !hasCard ? null : slide.id === "share" || done.lantern ? (wish ?? "") : null;
  useEffect(() => {
    if (cardKey === null) return;
    let live = true;
    void renderFlappedCard(stats, year, cardKey || null).then((blob) => {
      if (!live || !blob) return;
      setCard((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return { blob, url: URL.createObjectURL(blob) };
      });
    });
    return () => {
      live = false;
    };
  }, [cardKey, stats, year]);
  const cardRef = useRef(card);
  cardRef.current = card;
  useEffect(() => () => {
    if (cardRef.current) URL.revokeObjectURL(cardRef.current.url);
  }, []);

  const go = useCallback(
    (delta: number) => {
      setIndex((i) => {
        const next = Math.max(0, Math.min(slides.length - 1, i + delta));
        if (next !== i) pop(delta > 0 ? 1 : 0.8);
        return next;
      });
      setPaused(false);
      setReplying(false);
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
    st.band = [0.5, 1];
    st.startedAt = clockRef.current;
    st.bird = "success";
    st.birdAt = clockRef.current;
    st.showBird = true;
    playToneClip(stats.best.tone);
    markDone("guess");
    track({ type: "flapped_guess", correct: tone === stats.best.tone });
  };

  // Tap zones and hold-to-pause.
  const openReply = useCallback(() => {
    track({ type: "flapped_reply_open" });
    setReplying(true);
  }, []);
  const closeReply = useCallback(() => setReplying(false), []);

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, a, textarea, input, label")) return;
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
    const { x, y } = tapRef.current;
    if (slide.id === "intro") return go(x < 1 / 3 ? -1 : 1);
    if (x < 1 / 3) return go(-1);
    // A moment waiting for the player: the tap is a move. The end: taps set off fireworks.
    if (waiting || slide.ms === null) {
      actRef.current?.(x, y);
      return;
    }
    go(1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (replying) {
        if (e.key === "Escape") closeReply();
        return;
      }
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        if (!started) start();
        else if (waiting || slide.ms === null) actRef.current?.(0.6, 0.6);
        else go(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go, onClose, slide, waiting, started, replying]);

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
    setDone({});
    setWish(null);
    setIndex(0);
    setStarted(false);
  };

  const barMs = waiting ? null : slide.ms;
  const night =
    (slide.id === "time" && stats.timeOfDay?.period === "night") ||
    slide.id === "lantern" ||
    slide.id === "trash" ||
    slide.id === "share" ||
    slide.id === "miniEnd" ||
    slide.id === "exampleEnd";
  const place = placeFor(slide, stats);
  const chooseWish = (w: string) => {
    setWish(w);
    pop(1.2);
    track({ type: "flapped_wish", wish: stats.weakest && w === copy.lanternWishes(stats.weakest.tone)[0] ? "boss" : w });
  };
  const play = onPlay
    ? () => {
        track({ type: "flapped_play" });
        onPlay();
      }
    : undefined;

  return (
    <div className="flapped" role="dialog" aria-modal="true" aria-label={copy.title(year)}>
      <div
        ref={frameRef}
        className={`fl-frame fl-slide-${slide.id}${example ? " is-example" : ""}${paused || replying ? " is-paused" : ""}${night ? " is-night" : ""}`}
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
          {example && <div className="fl-example">{copy.example}</div>}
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
            {started && (
              <button
                type="button"
                className={`fl-icon-btn fl-pause${paused ? " is-on" : ""}`}
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? copy.resume : copy.pause}
                aria-pressed={paused}
              >
                {paused ? (
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4l10 6-10 6z" fill="currentColor" /></svg>
                ) : (
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 4h3.5v12H5zM11.5 4H15v12h-3.5z" fill="currentColor" /></svg>
                )}
              </button>
            )}
            <button type="button" className="fl-icon-btn" onClick={toggleMute} aria-label={muted ? "Sound on" : "Sound off"}>
              {muted ? "🔇" : "🔊"}
            </button>
            <button type="button" className="fl-icon-btn" onClick={onClose} aria-label={copy.close}>
              ×
            </button>
          </div>
        </div>

        {place && started && <PlaceTag key={`place-${index}`} text={place} />}

        <div className="fl-content" key={slide.id === "guess" ? `${index}-${guess ?? "q"}` : index}>
          {renderSlide(slide, stats, year, {
            guess,
            answer,
            started,
            start,
            card,
            share,
            save,
            replay,
            onClose,
            onSignUp: onSignUp
              ? () => {
                  track({ type: "flapped_signup" });
                  onSignUp();
                }
              : undefined,
            play,
            done: !!done[slide.id],
            markDone: () => markDone(slide.id),
            register,
            wish,
            chooseWish,
            openReply: !example && canReply ? openReply : null,
            player: example ? null : stats.name?.trim() || null,
          })}
        </div>
        {replying && canReply && !example && slide.id === "note" && <NoteReply onClose={closeReply} />}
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
  play?: () => void;
  /** This slide's moment is played. */
  done: boolean;
  markDone: () => void;
  register: Register;
  wish: string | null;
  chooseWish: (w: string) => void;
  /** Signed-in players only: opens "Write back to Pierre". */
  openReply: (() => void) | null;
  /** The signed-in player's display name, on their own story (never the example's). */
  player: string | null;
}

/** The "📍" sticker: the scene's real place, else the theme's. */
function placeFor(slide: Slide, s: FlappedStats): string | null {
  const p = copy.place;
  if (slide.id === "time" && s.timeOfDay) return p[s.timeOfDay.period];
  if (slide.id === "share" || slide.id === "miniEnd" || slide.id === "exampleEnd") return p.end;
  return p[slide.id] ?? p[slide.theme] ?? null;
}

function sceneFor(
  slide: Slide,
  s: FlappedStats,
  guess: Tone | null,
): Pick<SceneState, "mode" | "tones" | "speed" | "band" | "showBird"> {
  const all: Tone[] = [1, 2, 3, 4];
  const calm = { mode: "drift" as const, tones: [] as Tone[], speed: 90, band: [0.6, 1] as [number, number], showBird: false };
  switch (slide.id) {
    case "intro":
      return { mode: "fly", tones: all, speed: 150, band: [0.42, 1], showBird: true };
    case "gates":
      return { mode: "fly", tones: [4, 2, 1, 3], speed: 380, band: [0.5, 1], showBird: true };
    case "guess":
      return guess && s.best ? { mode: "corridor", tones: [s.best.tone], speed: 150, band: [0.5, 1], showBird: true } : calm;
    case "runs":
      return { ...calm, speed: 220 };
    default:
      return calm;
  }
}

function Kicker({ children }: { children: ReactNode }) {
  return <p className="fl-kicker">{children}</p>;
}

/** Hanzi for the steamer: a few Traditional characters a learner meets early. */
const STEAM_HANZI = ["媽", "好", "你", "謝", "學", "說", "愛", "茶", "山", "龍"];

function EndButtons({ c, primary }: { c: SlideCtx; primary: "share" | "play" }) {
  return (
    <div className="fl-cta">
      {c.play && (
        <button type="button" className={`fl-btn fl-btn--big ${primary === "play" ? "fl-btn--primary" : "fl-btn--gold"}`} onClick={c.play}>
          <span aria-hidden="true">▶</span> {copy.play}
        </button>
      )}
      {primary === "share" && (
        <button type="button" className="fl-btn fl-btn--big fl-btn--primary" onClick={c.share}>
          <span aria-hidden="true">↗</span> {copy.shareYear}
        </button>
      )}
    </div>
  );
}

/** The end: Taipei at night, 101 lit, fireworks on their own and where you tap. */
function EndSky({ register }: { register: Register }) {
  return (
    <>
      <NightSky>
        <Skyline lit />
      </NightSky>
      <div className="fl-stage fl-stage--fireworks" aria-hidden="true">
        <Fireworks register={register} />
      </div>
    </>
  );
}

function renderSlide(slide: Slide, s: FlappedStats, year: number, c: SlideCtx): ReactNode {
  switch (slide.id) {
    case "intro":
      return (
        <div className="fl-intro">
          <LanternString count={7} className="fl-intro-lanterns" />
          {c.player && <p className="fl-for">{copy.madeFor(c.player)}</p>}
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
          <CastRow delay={1400} />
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
        <>
          <div className="fl-stat">
            <Kicker>{copy.runsTitle}</Kicker>
            <p className="fl-big">
              <CountUp value={s.runs} />
            </p>
            <Rise text={copy.runsUnit(s.runs)} delay={300} className="fl-unit" />
            <Rise text={s.variant === "mini" ? copy.miniRunsLine : copy.runsLine(s.runs)} delay={1300} className="fl-line" />
          </div>
          <ScooterStage />
        </>
      );
    case "gates":
      return (
        <>
          <div className="fl-stat">
            <p className="fl-big fl-big--warp">
              <CountUp value={s.gates} ms={2600} />
            </p>
            <Rise text={copy.gatesUnit} delay={300} className="fl-unit" />
            <Rise text={copy.gatesLine(s.gates)} delay={1700} className="fl-line" />
          </div>
          <TrainStage />
        </>
      );
    case "words":
      return (
        <>
          <div className="fl-stat">
            <Kicker>{copy.wordsTitle}</Kicker>
            <p className="fl-big">
              <CountUp value={s.words} />
            </p>
            <Rise text={copy.wordsUnit(s.words)} delay={300} className="fl-unit" />
            <Rise text={copy.wordsLine} delay={1500} className="fl-line" />
          </div>
          <BobaShake hanzi={STEAM_HANZI} done={c.done} onDone={c.markDone} register={c.register} />
        </>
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
          <Rise text={copy.weekdayLine[w.index]} delay={900} className="fl-line" />
          <div className="fl-week-wrap" aria-hidden="true">
            <LanternString count={7} lit={(i) => w.counts[i] > 0} className={`fl-week-lanterns fl-fav-${w.index}`} />
            <WeekHopper fav={w.index} />
            <div className="fl-week">
              {w.counts.map((n, i) => (
                <span key={i} className={`fl-week-col${i === w.index ? " is-fav" : ""}`} style={{ "--land": `${Math.max(1, w.index) * 380 + 300}ms` } as CSSProperties}>
                  <span className="fl-week-bar" style={{ "--h": `${Math.max(6, (n / max) * 100)}%`, "--d": `${200 + i * 90}ms` } as CSSProperties} />
                  <span className="fl-week-day">{WEEKDAYS[i].slice(0, 3)}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      );
    }
    case "streak":
      return (
        <>
          <div className="fl-stat">
            <Kicker>{copy.streakTitle}</Kicker>
            <p className="fl-big">
              <CountUp value={s.streakBest} ms={900} />
            </p>
            <Rise text={copy.streakUnit(s.streakBest)} delay={300} className="fl-unit" />
            <Rise text={copy.streakLine(s.streakBest)} delay={1300} className="fl-line" />
          </div>
          <TempleWave days={s.streakBest} />
        </>
      );
    case "guess": {
      const best = s.best!;
      if (!c.guess) {
        return (
          <div className="fl-stat">
            <Rise text={copy.guessQuestion} className="fl-question" />
            <div className="fl-awning" aria-hidden="true">
              <span className="fl-awning-sign">{copy.guessStall}</span>
            </div>
            <div className="fl-guess">
              {([1, 2, 3, 4] as Tone[]).map((t, i) => (
                <button
                  key={t}
                  type="button"
                  className="fl-guess-btn"
                  style={{ "--d": `${600 + i * 120}ms`, "--tone": TONE_LINE_COLOR[t], "--i": i } as CSSProperties}
                  onClick={() => c.answer(t)}
                >
                  <span className="fl-sign">
                    <ToneChip tone={t} />
                  </span>
                  <Bird id={TONE_BIRD[t]} className="fl-guess-bird" />
                  <span className="fl-guess-name">{toneName(t)}</span>
                </button>
              ))}
            </div>
            <div className="fl-stage fl-stage--market" aria-hidden="true">
              <NightMarket />
            </div>
          </div>
        );
      }
      const res = c.guess === best.tone ? copy.guessRight(best.tone, best.pct) : copy.guessWrong(best.tone, best.pct);
      return (
        <div className="fl-stat fl-reveal">
          <div className="fl-reveal-head">
            <ToneChip tone={best.tone} big />
            <Bird id={TONE_BIRD[best.tone]} className="fl-reveal-bird" />
          </div>
          <Rise text={res.lead} className="fl-unit" />
          <p className="fl-big">
            <CountUp value={best.pct} ms={1000} />
            <span className="fl-pct">%</span>
          </p>
          <Rise text={res.line} delay={700} className="fl-line" />
          <div className="fl-burst" aria-hidden="true">
            {Array.from({ length: 18 }, (_, i) => (
              <span key={i} style={{ "--a": `${i * 20}deg`, "--tone": TONE_LINE_COLOR[best.tone] } as CSSProperties} />
            ))}
          </div>
        </div>
      );
    }
    case "boss": {
      const w = s.weakest!;
      return (
        <>
          <div className="fl-stat fl-boss">
            <Kicker>{copy.bossTitle}</Kicker>
            <p className="fl-big fl-big--word">
              <Rise text={copy.bossTone(w.tone)} delay={200} />
            </p>
            <Rise text={copy.bossLine(w.pct)} delay={900} className="fl-line" />
          </div>
          <BossFight tone={w.tone} pct={w.pct} done={c.done} onDone={c.markDone} register={c.register} />
        </>
      );
    }
    case "improved": {
      const im = s.improved!;
      return (
        <>
          <div className="fl-stat">
            <Kicker>{copy.improvedTitle}</Kicker>
            <p className="fl-big fl-big--word">
              <Rise text={copy.improvedTone(im.tone)} delay={200} />
            </p>
            {c.done && (
              <>
                <div className="fl-climb" aria-hidden="true">
                  <span className="fl-climb-from">{im.from}%</span>
                  <span className="fl-climb-arrow">→</span>
                  <span className="fl-climb-to">
                    <CountUp value={im.to} ms={1400} />%
                  </span>
                </div>
                <Rise text={copy.improvedLine(im.delta, im.sinceDay)} delay={500} className="fl-line" />
              </>
            )}
          </div>
          <RedEnvelope delta={im.delta} done={c.done} onDone={c.markDone} register={c.register} />
        </>
      );
    }
    case "time": {
      const t = s.timeOfDay!;
      return (
        <>
          <SkyStage period={t.period} scenery={<TaiwanSky period={t.period} />} />
          <div className="fl-stat fl-over-sky">
            <p className="fl-big fl-big--word">
              <Rise text={copy.timeOfDay[t.period]} delay={600} />
            </p>
            <Rise text={copy.timeLine(t.hour)} delay={1600} className="fl-line" />
            <span className="fl-sr">{hourLabel(t.hour)}</span>
          </div>
        </>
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
          <Rise text={copy.shapeLine(sh.closer)} delay={3200} className="fl-line" />
        </div>
      );
    }
    case "earlybird":
      return (
        <>
          <div className="fl-stat fl-earlybird">
            <span className="fl-badge" aria-hidden="true">
              EARLY
              <br />
              BIRD
            </span>
            <Rise text={copy.earlyBirdTitle} delay={2600} className="fl-unit" />
            <Rise text={copy.earlyBirdLine} delay={3400} className="fl-line" />
          </div>
          <HatchStage />
        </>
      );
    case "note":
      return (
        <>
          <div className="fl-note">
            <div className="fl-polaroid">
              <Photo />
            </div>
            <div className="fl-note-card">
              <Rise text={copy.noteHello} delay={400} className="fl-note-hello" />
              <Rise text={copy.noteBody} delay={1000} className="fl-note-body" />
              <Rise text={copy.noteAsk} delay={2600} className="fl-note-body" />
              <p className="fl-signoff">Pierre</p>
              {c.openReply && (
                <button type="button" className="fl-reply-open" onClick={c.openReply}>
                  {copy.replyOpen}
                </button>
              )}
            </div>
          </div>
          <TouchengStage />
          <PeekStage />
        </>
      );
    case "trash":
      return (
        <>
          <NightSky />
          <div className="fl-stat fl-lantern-text">
            <Rise text={copy.trashTitle} className="fl-unit" />
            <Rise text={copy.trashSub} delay={500} className="fl-line" />
          </div>
          <GarbageTruck bags={copy.trashBags} sign={copy.trashSign} done={c.done} onDone={c.markDone} register={c.register} />
        </>
      );
    case "lantern":
      return (
        <>
          <NightSky />
          <div className="fl-stat fl-lantern-text">
            <Rise text={copy.lanternTitle} className="fl-unit" />
            <Rise text={copy.lanternSub} delay={500} className="fl-line" />
          </div>
          <LanternWish
            wishes={copy.lanternWishes(s.weakest?.tone ?? null)}
            wish={c.wish}
            onWish={c.chooseWish}
            done={c.done}
            onDone={c.markDone}
            register={c.register}
          />
        </>
      );
    case "miniEnd":
      return (
        <>
          <EndSky register={c.register} />
          <div className="fl-stat">
            <Rise text={c.player ? copy.miniEndTitleNamed(c.player) : copy.miniEndTitle} className="fl-big fl-big--word" />
            <Rise text={copy.miniEndLine} delay={600} className="fl-line" />
            <EndButtons c={c} primary="play" />
            <div className="fl-actions fl-actions--quiet">
              <button type="button" className="fl-link" onClick={c.replay}>
                {copy.replay}
              </button>
              <button type="button" className="fl-link" onClick={c.onClose}>
                {copy.close}
              </button>
            </div>
          </div>
          <PartyStage confetti={false} />
        </>
      );
    case "exampleEnd":
      return (
        <>
          <EndSky register={c.register} />
          <div className="fl-stat">
            <Rise text={copy.exampleEndTitle} className="fl-big fl-big--word" />
            <Rise text={copy.exampleEndLine} delay={500} className="fl-line" />
            <div className="fl-cta">
              <button type="button" className="fl-btn fl-btn--big fl-btn--primary" onClick={c.onSignUp}>
                {copy.exampleEndCta}
              </button>
            </div>
            <div className="fl-actions fl-actions--quiet">
              <button type="button" className="fl-link" onClick={c.replay}>
                {copy.replay}
              </button>
            </div>
          </div>
          <PartyStage confetti={false} />
        </>
      );
    case "share":
      return (
        <>
          <EndSky register={c.register} />
          <div className="fl-share">
            <Rise text={c.player ? copy.endTitleNamed(c.player) : copy.endTitle} className="fl-unit fl-end-title" />
            <div className="fl-card-wrap">
              {c.card ? <img className="fl-card" src={c.card.url} alt="" /> : <span className="fl-card fl-card--loading" />}
            </div>
            <EndButtons c={c} primary="share" />
            <div className="fl-actions fl-actions--quiet">
              <button type="button" className="fl-link" onClick={c.save} disabled={!c.card}>
                {copy.save}
              </button>
              <button type="button" className="fl-link" onClick={c.replay}>
                {copy.replay}
              </button>
              <button type="button" className="fl-link" onClick={c.onClose}>
                {copy.close}
              </button>
            </div>
          </div>
        </>
      );
  }
}
