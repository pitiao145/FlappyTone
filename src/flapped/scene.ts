/**
 * The Flapped story's living backdrop (brief 64): the game's own theme
 * renderers, gates and bird, drawn one frame at a time from a mutable scene
 * object (hard rule 1: React never re-renders per frame). Pure drawing: no
 * Run, no mic, no audio.
 *
 * A slide change wipes the new theme in as a circle growing from where the
 * player tapped.
 */
import { REST_CHAO } from "../game/dynamics.ts";
import { corridorChaoAt, shapeForTone, toleranceChao, type Tone } from "../game/gates.ts";
import type { ThemeId } from "../game/themes.ts";
import { tuning } from "../game/tuning.ts";
import { chaoToY, drawPip } from "../render/scene.ts";
import { THEME_RENDERERS } from "../render/themeRenderers.ts";
import { drawGate } from "../render/world.ts";

export type SceneMode =
  /** A stream of gates, the bird flying a perfect line. */
  | "fly"
  /** One tone's corridor across the band, flown on a loop. */
  | "corridor"
  /** Just the world scrolling by, the bird gliding. */
  | "drift";

export interface SceneState {
  theme: ThemeId;
  /** The theme being wiped away, while a wipe runs. */
  from: ThemeId | null;
  wipeAt: number;
  /** Wipe origin, 0..1 of the canvas. */
  wipeX: number;
  wipeY: number;
  mode: SceneMode;
  /** Gate tones for "fly" (cycled), or the one tone for "corridor". */
  tones: Tone[];
  /** World speed, px/s at a 400px-tall band. */
  speed: number;
  /** The vertical band the gates and bird live in, 0..1 of the canvas. */
  band: [number, number];
  /** Mode start, ms (performance.now), so a slide's motion starts at its beginning. */
  startedAt: number;
  /** Bird state: "success" pops a green ring (the reveal). */
  bird: "flying" | "success";
  birdAt: number;
  /** Reduced motion: one still frame per slide. */
  still: boolean;
  /** False when the slide's own cast (stage.tsx) is the star. */
  showBird: boolean;
}

export const WIPE_MS = 650;
const REST_S = 0.9;

export function newScene(now: number): SceneState {
  return {
    theme: "pixel-flappy",
    from: null,
    wipeAt: 0,
    wipeX: 0.5,
    wipeY: 0.5,
    mode: "fly",
    tones: [1, 2, 3, 4],
    speed: 150,
    band: [0.3, 1],
    startedAt: now,
    bird: "flying",
    birdAt: 0,
    still: false,
    showBird: true,
  };
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Backdrop + gates + foreground of one theme. Returns the bird's chao and x for this frame. */
function drawLayer(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  st: SceneState,
  theme: ThemeId,
  t: number,
): { chao: number; x: number } {
  const renderer = THEME_RENDERERS[theme];
  const top = st.band[0] * H;
  const bh = (st.band[1] - st.band[0]) * H;
  const scale = bh / 400;
  const speed = st.speed * scale;
  const worldX = t * speed;
  renderer.drawBackdrop(ctx, W, H, st.still ? (renderer.showcaseWorldX?.(W, W * 0.75) ?? 0) : worldX * 0.6);

  ctx.save();
  ctx.translate(0, top);
  let chao = REST_CHAO + Math.sin(t * 2.2) * 0.35;
  let x = W * 0.26;
  const tol = (tone: Tone) => toleranceChao(tone, tuning().baseToleranceH);

  if (st.mode === "fly" && st.tones.length > 0) {
    const segs = st.tones.map((tone) => {
      const shape = shapeForTone(tone);
      return { tone, shape, gateS: shape.durationS };
    });
    const segS = (i: number) => REST_S + segs[i].gateS;
    const loopS = segs.reduce((s, _, i) => s + segS(i), 0);
    let s = st.still ? REST_S + segs[0].gateS * 0.5 : t % loopS;
    let i = 0;
    while (s >= segS(i)) s -= segS(i++);
    const seg = segs[i];
    // This gate and the next, so the world never looks empty.
    for (const k of [0, 1]) {
      const g = segs[(i + k) % segs.length];
      const lead = k === 0 ? 0 : seg.gateS + REST_S;
      const x0 = x + (REST_S - s + lead) * speed;
      const x1 = x0 + g.gateS * speed;
      drawGate(ctx, W, bh, { tone: g.tone, tones: [g.tone], word: null, shape: g.shape, x0, x1, tolChao: tol(g.tone), xStart: x0 + worldX }, k === 0, theme);
    }
    const inGate = s >= REST_S;
    chao = inGate
      ? corridorChaoAt(seg.shape, (s - REST_S) / seg.gateS)
      : s > REST_S * 0.4
        ? corridorChaoAt(seg.shape, 0)
        : REST_CHAO;
  } else if (st.mode === "corridor" && st.tones.length > 0) {
    const tone = st.tones[0];
    const shape = shapeForTone(tone);
    const x0 = W * 0.08;
    const x1 = W * 0.92;
    drawGate(ctx, W, bh, { tone, tones: [tone], word: null, shape, x0, x1, tolChao: tol(tone), xStart: x0 }, true, theme);
    const cycle = 2.6;
    const p = st.still ? 0.6 : (t % cycle) / cycle;
    const e = p < 0.85 ? p / 0.85 : 1;
    x = x0 + e * (x1 - x0);
    chao = corridorChaoAt(shape, e);
  }
  ctx.restore();
  // Full canvas size, like the backdrop: Pixel Flappy's ground shares the
  // backdrop's one-entry cache, which another size would rebuild every frame.
  renderer.drawForeground?.(ctx, W, H, worldX);
  return { chao, x };
}

/** The bird's eased height, carried across frames. */
let birdChao = REST_CHAO;
let lastNow = 0;

export function drawScene(ctx: CanvasRenderingContext2D, W: number, H: number, st: SceneState, now: number): void {
  const t = Math.max(0, (now - st.startedAt) / 1000);
  const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  const wipeP = st.from ? (now - st.wipeAt) / WIPE_MS : 1;
  let bird: { chao: number; x: number };
  if (st.from && wipeP < 1) {
    drawLayer(ctx, W, H, st, st.from, t);
    ctx.save();
    const cx = st.wipeX * W;
    const cy = st.wipeY * H;
    const far = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, easeOut(Math.max(0, wipeP)) * far), 0, Math.PI * 2);
    ctx.clip();
    bird = drawLayer(ctx, W, H, st, st.theme, t);
    ctx.restore();
  } else {
    if (st.from) st.from = null;
    bird = drawLayer(ctx, W, H, st, st.theme, t);
  }
  const top = st.band[0] * H;
  const bh = (st.band[1] - st.band[0]) * H;
  birdChao = st.still || st.mode === "corridor" ? bird.chao : birdChao + (bird.chao - birdChao) * Math.min(1, dt * 12);
  if (!st.showBird) return;
  // A touch bigger than in a run: this is a poster, not a level.
  const BIRD_SCALE = 1.35;
  const by = top + chaoToY(birdChao, bh);
  ctx.save();
  ctx.translate(bird.x, by);
  ctx.scale(BIRD_SCALE, BIRD_SCALE);
  ctx.translate(-bird.x, -by + top);
  drawPip(ctx, bh, birdChao, bird.x, 0, st.bird, true, now, now - st.birdAt, true, W);
  ctx.restore();
}
