/**
 * The Flapped share card (brief 64, round 3): a fixed 1080×1920 PNG on an
 * offscreen canvas, never a DOM screenshot (same rule as
 * `src/share/renderCard.ts`). Taipei on New Year's Eve: fireworks, 101 lit,
 * the year's numbers on Pingxi sky lanterns, the player's 2027 wish on the
 * big one, their best tone's flight drawn across the sky, the cast on the
 * rooftops.
 *
 * Never throws: a failed render resolves null and the story shows no card.
 */
import { corridorChaoAt, shapeForTone, type Tone } from "../game/gates.ts";
import { toneName } from "../site/toneNames.ts";
import { TONE_PATHS } from "../ui/toneIcons.tsx";
import { copy } from "./copy.ts";
import type { FlappedStats } from "./stats.ts";

const W = 1080;
const H = 1920;
// Literal hex: canvas can't read CSS custom properties (src/ui/tokens.css).
const SURFACE = "#f7f1e3";
const INK = "#241d15";
const RED = "#c8412e";
const DEEP_RED = "#7f2416";
const YELLOW = "#ffd35a";
const DISPLAY = "Fraunces";
const BODY = "Hanken Grotesk";
const HAN = `"PingFang TC", "Noto Sans TC", "Heiti TC", sans-serif`;

const BIRDS = ["/Bird-hor-no-halo.png", "/lp/birds/boba.webp", "/lp/birds/ji_pai.webp", "/lp/birds/lu_rou_fan.webp", "/lp/birds/xiao_long_bao.webp"];

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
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

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Deterministic 0..1 noise, so every card of the same stats looks the same. */
function rand(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function sky(ctx: CanvasRenderingContext2D) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#0d1430");
  g.addColorStop(0.5, "#1e2a58");
  g.addColorStop(0.78, "#4a3a72");
  g.addColorStop(0.92, "#b35f63");
  g.addColorStop(1, "#e08a5c");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 110; i++) {
    ctx.globalAlpha = 0.3 + rand(i) * 0.7;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(rand(i + 500) * W, rand(i + 900) * H * 0.75, 1 + rand(i + 50) * 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function firework(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, seed: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = color;
  ctx.shadowBlur = 24;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = "round";
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + seed;
    const len = r * (0.75 + rand(seed * 10 + i) * 0.3);
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.25, Math.sin(a) * r * 0.25);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(Math.cos(a) * (len + 14), Math.sin(a) * (len + 14), 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function taipei101(ctx: CanvasRenderingContext2D, cx: number, top: number, scale: number) {
  ctx.save();
  ctx.translate(cx - 50 * scale, top);
  ctx.scale(scale, scale);
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  const body = "#2f3a63";
  ctx.shadowColor = "rgba(255, 211, 90, 0.45)";
  ctx.shadowBlur = 30;
  const shape = (pts: number[]) => {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
    ctx.fillStyle = body;
    ctx.fill();
    ctx.stroke();
  };
  ctx.beginPath();
  ctx.moveTo(50, 0);
  ctx.lineTo(50, 44);
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.lineWidth = 3;
  shape([40, 44, 60, 44, 60, 74, 40, 74]);
  for (let i = 0; i < 8; i++) {
    const y = 74 + i * 32;
    shape([24, y, 76, y, 68, y + 32, 32, y + 32]);
  }
  shape([30, 330, 70, 330, 80, 420, 20, 420]);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = YELLOW;
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const y = 74 + i * 32;
    ctx.beginPath();
    ctx.moveTo(33, y + 12);
    ctx.lineTo(67, y + 12);
    ctx.moveTo(35, y + 22);
    ctx.lineTo(65, y + 22);
    ctx.stroke();
  }
  ctx.fillStyle = "#ff5a4a";
  ctx.beginPath();
  ctx.arc(50, 3, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function skyline(ctx: CanvasRenderingContext2D) {
  const base = H;
  const blocks: [number, number, number][] = [
    [-10, 230, 150],
    [130, 180, 110],
    [230, 290, 140],
    [360, 200, 120],
    [470, 250, 110],
    [570, 170, 120],
    [690, 220, 110],
    [990, 230, 100],
  ];
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  for (const [x, h, w] of blocks) {
    ctx.fillStyle = "#1a2142";
    ctx.fillRect(x, base - h, w, h);
    ctx.strokeRect(x, base - h, w, h + 10);
    for (let r = 0; r < Math.floor(h / 44); r++) {
      for (let c = 0; c < 2; c++) {
        ctx.globalAlpha = rand(x + r * 3 + c) > 0.35 ? 0.9 : 0.25;
        ctx.fillStyle = YELLOW;
        ctx.fillRect(x + 18 + c * (w / 2 - 6), base - h + 22 + r * 44, w / 2 - 30, 16);
      }
    }
    ctx.globalAlpha = 1;
  }
}

/** A paper sky lantern, glowing, slightly tilted, with lines of text on it. */
function lantern(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  tilt: number,
  lines: { text: string; font: string; color: string; gap: number }[],
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  const tw = w / 2;
  const bw = (w * 0.74) / 2;
  const top = -h / 2;
  const bot = h / 2;
  // Glow.
  ctx.shadowColor = "rgba(255, 170, 60, 0.85)";
  ctx.shadowBlur = 70;
  const g = ctx.createLinearGradient(0, top, 0, bot);
  g.addColorStop(0, "#fff6d8");
  g.addColorStop(0.55, "#ffd27e");
  g.addColorStop(1, "#f08a3c");
  ctx.beginPath();
  ctx.moveTo(-tw, top + 18);
  ctx.quadraticCurveTo(-tw, top, -tw + 18, top);
  ctx.lineTo(tw - 18, top);
  ctx.quadraticCurveTo(tw, top, tw, top + 18);
  ctx.lineTo(bw, bot);
  ctx.lineTo(-bw, bot);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // Ribs.
  ctx.globalAlpha = 0.18;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-tw * 0.4, top);
  ctx.lineTo(-bw * 0.4, bot);
  ctx.moveTo(tw * 0.4, top);
  ctx.lineTo(bw * 0.4, bot);
  ctx.stroke();
  ctx.globalAlpha = 1;
  // Rim and flame.
  ctx.fillStyle = DEEP_RED;
  ctx.fillRect(-bw, bot - 14, bw * 2, 14);
  ctx.strokeRect(-bw, bot - 14, bw * 2, 14);
  ctx.shadowColor = "#ffb347";
  ctx.shadowBlur = 30;
  ctx.fillStyle = "#fff0a8";
  ctx.beginPath();
  ctx.ellipse(0, bot + 14, 14, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  // Text.
  ctx.textAlign = "center";
  const total = lines.reduce((t, l) => t + l.gap, 0);
  let y = -total / 2 + 6;
  for (const l of lines) {
    y += l.gap;
    ctx.font = l.font;
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, 0, y - l.gap * 0.22);
  }
  ctx.restore();
}

/** Greedy word wrap to `max` px in the current font. */
function wrap(ctx: CanvasRenderingContext2D, text: string, font: string, max: number): string[] {
  ctx.font = font;
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

export async function renderFlappedCard(s: FlappedStats, year: number, wish: string | null = null): Promise<Blob | null> {
  try {
    await fontsReady();
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const birds = await Promise.all(BIRDS.map(loadImg));
    const tone: Tone = s.best?.tone ?? 2;

    sky(ctx);
    firework(ctx, 170, 560, 120, YELLOW, 1);
    firework(ctx, 930, 470, 140, "#ff6b5a", 2);
    firework(ctx, 120, 1250, 95, "#5ad1b0", 3);
    firework(ctx, 980, 1330, 90, "#ff9fd0", 4);
    firework(ctx, 95, 215, 58, "#8ec5ff", 5);

    // Title.
    ctx.textAlign = "center";
    ctx.fillStyle = YELLOW;
    ctx.font = `700 38px "${BODY}"`;
    ctx.fillText(((s.name ? `${s.name}'s` : "My") + " year in tones").toUpperCase(), W / 2, 150);
    ctx.fillStyle = SURFACE;
    ctx.font = `600 124px "${DISPLAY}"`;
    ctx.fillText(`Your ${year},`, W / 2, 285);
    ctx.fillStyle = YELLOW;
    ctx.shadowColor = "rgba(255, 211, 90, 0.6)";
    ctx.shadowBlur = 30;
    ctx.fillText("Flapped", W / 2, 410);
    ctx.shadowBlur = 0;

    // A red seal (飛, "fly").
    ctx.save();
    ctx.translate(915, 392);
    ctx.rotate(-0.14);
    panel(ctx, -58, -58, 116, 116, 18, RED);
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#ffe0c2";
    ctx.strokeRect(-46, -46, 92, 92);
    ctx.fillStyle = "#ffe9cf";
    ctx.font = `900 74px ${HAN}`;
    ctx.textBaseline = "middle";
    ctx.fillText("飛", 0, 4);
    ctx.textBaseline = "alphabetic";
    ctx.restore();

    // The numbers, on sky lanterns.
    const num = (v: number) => v.toLocaleString("en-US");
    const stat = (big: string, small: string) => [
      { text: big, font: `600 ${big.length >= 5 ? 62 : big.length === 4 ? 74 : 84}px "${DISPLAY}"`, color: DEEP_RED, gap: 84 },
      { text: small, font: `700 32px "${BODY}"`, color: DEEP_RED, gap: 44 },
    ];
    lantern(ctx, 200, 690, 250, 300, -0.09, stat(num(s.runs), s.runs === 1 ? "flight" : "flights"));
    lantern(ctx, 880, 720, 250, 300, 0.08, stat(num(s.gates), "gates cleared"));
    lantern(ctx, 190, 1080, 230, 280, 0.06, stat(num(s.words), s.words === 1 ? "word" : "words"));
    lantern(ctx, 890, 1110, 230, 280, -0.07, stat(String(s.streakBest), "day streak"));

    // The big one: the wish (or the year ahead).
    const wishFont = `700 44px "${BODY}"`;
    const wishLines = wrap(ctx, wish ?? "Even more tones", wishFont, 250);
    lantern(ctx, 540, 880, 360, 450, 0.02, [
      { text: "MY 2027 WISH", font: `700 30px "${BODY}"`, color: RED, gap: 40 },
      ...wishLines.map((t) => ({ text: t, font: wishFont, color: INK, gap: 56 })),
      { text: "天燈", font: `900 46px ${HAN}`, color: RED, gap: 74 },
    ]);

    // The best tone, flown across the sky.
    const shape = shapeForTone(tone);
    const yAt = (p: number) => 1600 - ((corridorChaoAt(shape, p) - 1) / 4) * 170;
    ctx.save();
    ctx.shadowColor = YELLOW;
    ctx.shadowBlur = 26;
    ctx.strokeStyle = YELLOW;
    ctx.lineWidth = 12;
    ctx.lineCap = "round";
    ctx.setLineDash([2, 26]);
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const p = i / 60;
      const x = 90 + p * 520;
      if (i) ctx.lineTo(x, yAt(p));
      else ctx.moveTo(x, yAt(p));
    }
    ctx.stroke();
    ctx.restore();
    if (birds[0]) ctx.drawImage(birds[0], 540, yAt(1) - 118, 236, 236);

    // Best-tone pill.
    if (s.best) {
      const w = 640;
      const x = (W - w) / 2;
      const y = 1268;
      panel(ctx, x + 6, y + 6, w, 96, 48, INK);
      panel(ctx, x, y, w, 96, 48, SURFACE);
      ctx.lineWidth = 5;
      ctx.strokeStyle = INK;
      ctx.beginPath();
      ctx.roundRect(x, y, w, 96, 48);
      ctx.stroke();
      ctx.save();
      ctx.translate(x + 30, y + 10);
      ctx.scale(0.62, 0.62);
      ctx.fillStyle = RED;
      ctx.fill(new Path2D(TONE_PATHS[tone]));
      ctx.restore();
      ctx.fillStyle = INK;
      ctx.font = `700 42px "${BODY}"`;
      ctx.textAlign = "left";
      ctx.fillText(`Best: ${toneName(tone)} · ${s.best.pct}%`, x + 132, y + 63);
      ctx.textAlign = "center";
    }

    // Taipei.
    taipei101(ctx, 905, 1372, 1.32);
    skyline(ctx);
    // The cast on the rooftops.
    const roofs: [number, number, number][] = [
      [20, H - 230, 1],
      [140, H - 180, 3],
      [262, H - 290, 2],
      [380, H - 200, 4],
    ];
    for (const [x, y, b] of roofs) {
      const img = birds[b];
      if (img) ctx.drawImage(img, x, y - 106, 110, 110);
    }

    // Footer.
    panel(ctx, (W - 780) / 2 + 6, H - 136, 780, 90, 45, INK);
    panel(ctx, (W - 780) / 2, H - 142, 780, 90, 45, YELLOW);
    ctx.lineWidth = 5;
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.roundRect((W - 780) / 2, H - 142, 780, 90, 45);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = `700 38px "${BODY}"`;
    ctx.fillText(copy.cardFooter, W / 2, H - 84);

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
