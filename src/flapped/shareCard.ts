/**
 * The Flapped share card (brief 64): a fixed 1080×1920 PNG on an offscreen
 * canvas, never a DOM screenshot (same rule as `src/share/renderCard.ts`).
 * The player's best tone flown through its corridor, in a game theme, under
 * their year's numbers.
 *
 * Never throws: a failed render resolves null and the story shows no card.
 */
import { REST_CHAO } from "../game/dynamics.ts";
import { corridorChaoAt, shapeForTone, toleranceChao, type Tone } from "../game/gates.ts";
import type { ThemeId } from "../game/themes.ts";
import { tuning } from "../game/tuning.ts";
import { drawPip } from "../render/scene.ts";
import { THEME_RENDERERS } from "../render/themeRenderers.ts";
import { drawGate } from "../render/world.ts";
import { toneName } from "../site/toneNames.ts";
import { TONE_PATHS } from "../ui/toneIcons.tsx";
import { copy } from "./copy.ts";
import type { FlappedStats } from "./stats.ts";

const W = 1080;
const H = 1920;
// Literal hex: canvas can't read CSS custom properties (src/ui/tokens.css).
const SURFACE = "#f7f1e3";
const INK = "#241d15";
const INK_SOFT = "#857a65";
const ACCENT = "#1c7a63";
const GOLD = "#c98a3c";
const DISPLAY = "Fraunces";
const BODY = "Hanken Grotesk";

const THEME_FOR_TONE: Record<Tone, ThemeId> = { 1: "pixel-flappy", 2: "taroko", 3: "alishan", 4: "tea-terraces" };

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function sticker(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  panel(ctx, x + 14, y + 14, w, h, 36, INK);
  panel(ctx, x, y, w, h, 36, SURFACE);
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

async function fontsReady(): Promise<void> {
  try {
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load(`600 1px "${DISPLAY}"`),
      document.fonts.load(`500 1px "${BODY}"`),
      document.fonts.load(`700 1px "${BODY}"`),
    ]);
  } catch {
    // System fonts are fine.
  }
}

export async function renderFlappedCard(s: FlappedStats, year: number): Promise<Blob | null> {
  try {
    await fontsReady();
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const tone: Tone = s.best?.tone ?? 2;
    const theme = THEME_FOR_TONE[tone];
    const renderer = THEME_RENDERERS[theme];

    // The world, the best tone's corridor and the bird mid-flight.
    renderer.drawBackdrop(ctx, W, H, renderer.showcaseWorldX?.(W, W * 0.8) ?? 0);
    const top = 1080;
    const bh = H - top;
    const shape = shapeForTone(tone);
    ctx.save();
    ctx.translate(0, top);
    const x0 = 90;
    const x1 = W - 90;
    drawGate(ctx, W, bh, { tone, tones: [tone], word: null, shape, x0, x1, tolChao: toleranceChao(tone, tuning().baseToleranceH), xStart: x0 }, true, theme);
    ctx.restore();
    // Full size, like the backdrop (Pixel Flappy's ground shares its cache).
    renderer.drawForeground?.(ctx, W, H, 0);
    ctx.save();
    ctx.translate(0, top);
    const p = 0.55;
    drawPip(ctx, bh, s.best ? corridorChaoAt(shape, p) : REST_CHAO, x0 + p * (x1 - x0), 0, "flying", true, 0, Infinity, true, W);
    ctx.restore();

    // Title sticker.
    sticker(ctx, 70, 90, W - 140, 300);
    ctx.textAlign = "center";
    ctx.fillStyle = ACCENT;
    ctx.font = `700 40px "${BODY}"`;
    ctx.fillText((s.name ? `${s.name}'s` : "MY").toUpperCase() + " YEAR IN TONES", W / 2, 175);
    ctx.fillStyle = INK;
    ctx.font = `600 88px "${DISPLAY}"`;
    ctx.fillText(copy.shareTitle(year), W / 2, 310);

    // Numbers: a 2×2 grid of stickers.
    const cells: [string, string][] = [
      [s.runs.toLocaleString("en-US"), s.runs === 1 ? "flight" : "flights"],
      [s.gates.toLocaleString("en-US"), "gates cleared"],
      [s.words.toLocaleString("en-US"), s.words === 1 ? "word" : "words"],
      [String(s.streakBest), "day streak"],
    ];
    const cw = (W - 140 - 40) / 2;
    const ch = 220;
    cells.forEach(([big, small], i) => {
      const x = 70 + (i % 2) * (cw + 40);
      const y = 450 + Math.floor(i / 2) * (ch + 40);
      sticker(ctx, x, y, cw, ch);
      ctx.fillStyle = INK;
      ctx.font = `600 96px "${DISPLAY}"`;
      ctx.fillText(big, x + cw / 2, y + 120);
      ctx.fillStyle = INK_SOFT;
      ctx.font = `600 36px "${BODY}"`;
      ctx.fillText(small, x + cw / 2, y + 180);
    });

    // Best tone pill.
    if (s.best) {
      const y = 960;
      const w = 760;
      sticker(ctx, (W - w) / 2, y, w, 120);
      ctx.save();
      ctx.translate((W - w) / 2 + 40, y + 12);
      ctx.scale(0.8, 0.8);
      ctx.fillStyle = GOLD;
      ctx.fill(new Path2D(TONE_PATHS[tone]));
      ctx.restore();
      ctx.fillStyle = INK;
      ctx.font = `700 46px "${BODY}"`;
      ctx.textAlign = "left";
      ctx.fillText(`Best: ${toneName(tone)} · ${s.best.pct}%`, (W - w) / 2 + 150, y + 76);
      ctx.textAlign = "center";
    }

    // Footer.
    panel(ctx, (W - 760) / 2, H - 150, 760, 90, 45, INK);
    ctx.fillStyle = SURFACE;
    ctx.font = `600 38px "${BODY}"`;
    ctx.fillText(copy.cardFooter, W / 2, H - 92);

    return await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
  } catch {
    return null;
  }
}

/** The link a shared card carries: a signed-out friend lands on the example story. */
export const FLAPPED_LINK = "https://flappytone.com/app?flapped&ref=flapped&openExternalBrowser=1";

export type FlappedShareOutcome = "shared" | "shared_no_image" | "copied" | "cancelled" | "failed";

/** Share sheet with the image, else link only, else the clipboard. Never throws. */
export async function shareFlapped(blob: Blob | null, year: number): Promise<FlappedShareOutcome> {
  const text = copy.shareText(year);
  try {
    if (blob) {
      const file = new File([blob], `flappytone-${year}-flapped.png`, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: "FlappyTone", text: `${text}\n${FLAPPED_LINK}`, files: [file] });
        return "shared";
      }
    }
    if (navigator.share) {
      await navigator.share({ title: "FlappyTone", text, url: FLAPPED_LINK });
      return "shared_no_image";
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${FLAPPED_LINK}`);
    return "copied";
  } catch {
    return "failed";
  }
}

export function downloadFlapped(blob: Blob, year: number): void {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `flappytone-${year}-flapped.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // Nothing to save.
  }
}
