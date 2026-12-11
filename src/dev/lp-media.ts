/**
 * Brief 63: films the landing page's app clips and screenshots from the
 * current UI, so they never go stale again.
 *
 *   npm run lp-media                     # everything
 *   npm run lp-media -- --only visualiser,evolution,run,stills
 *
 * Same harness as `npm run shots` (src/dev/shots/shots.ts): Vite in-process,
 * the dev-only `shots.html` (GameApp without the login gate) in headless
 * Chromium, a fake mic that loops Jane's captures, seeded demo data (a Pro
 * player, a few weeks of tone shapes and daily accuracy). Nothing here is a
 * real player. Clips are recorded with Playwright's screen recorder, trimmed
 * and encoded with ffmpeg.
 *
 * Out: `lp-media-out/` (gitignored): `visualiser.mp4`, `evolution.mp4`,
 * `run.mp4`, `progress-accuracy.png`, `progress-trend.png`. Copy them into
 * `public/` with `npm run update-demo` (visualiser) or by hand (see
 * ARCHITECTURE.md, "Landing page demo clips"). Dev only (hard rule 7).
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { chromium, type Page } from "playwright";
import { createServer } from "vite";
import { AVERAGED_PAIR_SHAPE, AVERAGED_TONE_SHAPE } from "../game/toneAverages.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */

const root = resolve(dirname(new URL(import.meta.url).pathname), "../..");
const args = process.argv.slice(2);
const onlyArg = args.indexOf("--only");
const only = onlyArg >= 0 ? args[onlyArg + 1].split(",") : null;
const out = join(root, "lp-media-out");
mkdirSync(out, { recursive: true });

/** Phone frame: 390×844 CSS px at 2×, recorded at 2× so text stays sharp. */
const W = 390;
const H = 844;
const DPR = 2;

function captures(): string {
  const local = join(root, "fixtures/captures");
  if (existsSync(join(local, "jane_ma3.wav"))) return local;
  // A worktree: fixtures/captures is gitignored, so read the main checkout's.
  const common = execFileSync("git", ["rev-parse", "--git-common-dir"], { cwd: root, encoding: "utf8" }).trim();
  return join(resolve(root, common), "..", "fixtures/captures");
}

/** One mic loop: the given takes with a gap after each, 16 kHz mono (what the fake device wants). */
function micWav(name: string, takes: string[], gapS: number): string {
  const dir = captures();
  const file = join(out, `mic-${name}.wav`);
  const inputs = takes.flatMap((t) => ["-i", join(dir, t)]);
  const pads = takes.map((_, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=mono,apad=pad_dur=${gapS}[a${i}]`).join(";");
  const cat = takes.map((_, i) => `[a${i}]`).join("") + `concat=n=${takes.length}:v=0:a=1[o]`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", `${pads};${cat}`, "-map", "[o]", file]);
  return file;
}

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const monday = (weeks: number) => {
  const d = new Date();
  return day(-((d.getDay() + 6) % 7) + 7 * weeks);
};

/** A calibrated Pro player with ~6 weeks of play: third tone weakest, everything climbing. */
function seed(): Record<string, string> {
  const lt = (attempts: number, acc: number) => ({ attempts, unheard: 0, accSum: attempts * acc, best: 1 });
  const history = {
    totalRuns: 64, bestScore: 3120, totalGates: 1400, wordIds: [], lastRuns: [], statsVersion: 2,
    lifetimePerTone: { 1: lt(320, 0.86), 2: lt(300, 0.74), 3: lt(310, 0.62), 4: lt(330, 0.81) },
    lifetimePerCombo: { "3-2": lt(40, 0.58), "1-4": lt(36, 0.77), "2-4": lt(30, 0.7) },
  };
  return {
    "toneflap.settings.v3": JSON.stringify({ f0Center: 205, noiseFloor: 0.0008, rangeSemitones: 5.5, rangeDownSemitones: 5, voiceRms: 0.05 }),
    "flappytone.devtier": "pro",
    "toneflap.history.v1": JSON.stringify(history),
  };
}

/** Seeded server rows: weekly tone shapes (closer to Jane's each week) and daily accuracy. */
function serverRows() {
  // The player's line = Jane's textbook average plus a habit that shrinks week
  // by week: too flat (squashed toward the middle) and a little off at the end.
  const jane = (key: string): number[] =>
    key.includes("-") ? AVERAGED_PAIR_SHAPE.textbook[key] : AVERAGED_TONE_SHAPE.textbook[Number(key) as 1 | 2 | 3 | 4];
  const shapeLine = (key: string, k: number) =>
    jane(key).map((v, i) => {
      const x = i / 60;
      return v + k * (0.35 * (3 - v) + 0.25 * Math.sin(x * Math.PI * 1.5));
    });
  const row = (key: string, d: string, k: number) => ({ key, day: d, sum: shapeLine(key, k).map((v) => v * 8), count: 8 });
  const shapes = ["1", "2", "3", "4", "3-2", "2-4", "1-4"].filter((k) => jane(k)).flatMap((key) => [
    row(key, monday(-8), 1), row(key, monday(-4), 0.75), row(key, monday(-2), 0.55), row(key, monday(-1), 0.4), row(key, monday(0), 0.15),
  ]);
  // 26 days of play, each tone climbing with a little day-to-day noise.
  const base: Record<string, [number, number]> = { 1: [0.66, 0.93], 2: [0.55, 0.84], 3: [0.41, 0.72], 4: [0.6, 0.9], "3-2": [0.35, 0.66], "1-4": [0.55, 0.85] };
  const trend = Array.from({ length: 26 }, (_, i) => {
    const t = i / 25;
    const per_key: Record<string, { gates: number; accSum: number }> = {};
    for (const [k, [a, b]] of Object.entries(base)) {
      const acc = Math.min(0.98, a + (b - a) * t + 0.04 * Math.sin(i * 1.7 + k.length));
      per_key[k] = { gates: 10, accSum: 10 * acc };
    }
    return { day: day(i - 26), per_key };
  });
  return { shapes, trend };
}

const nav = (page: Page, tab: string) => page.locator(".game-nav-item", { hasText: tab }).first().click({ timeout: 8000 });

/** Clicks through the level pick and "Before you start" until `target` shows (as shots.ts). */
async function passGates(page: Page, target: string) {
  for (let i = 0; i < 12; i++) {
    if (await page.locator(target).count()) return;
    if (await page.locator(".level-select-screen").count()) {
      await page.locator("button", { hasText: "TOCFL 1" }).first().click();
      await page.locator(".level-select-screen .playhome-menu button.primary").click();
    } else if (await page.locator(".playhome-overlay", { hasText: "Before you start" }).count()) {
      await page.locator("button", { hasText: /^OK$/ }).first().click();
    }
    await page.waitForTimeout(700);
  }
  await page.locator(target).waitFor({ timeout: 15000 });
}

interface Clip {
  mic: string;
  /** Desktop viewport (CSS px) instead of the phone frame. */
  desktop?: { width: number; height: number };
  /** Drives the page; returns the [start, end] seconds to keep, measured from the recording's start. */
  run: (page: Page, base: string, t: () => number) => Promise<[number, number] | null>;
}

const CLIPS: Record<string, Clip> = {
  visualiser: {
    mic: micWav("ma3", ["jane_ma3.wav"], 1.4),
    desktop: { width: 1280, height: 860 },
    run: async (page, base, t) => {
      await page.goto(`${base}shots.html`);
      await page.locator(".playhome-menu").waitFor();
      await nav(page, "Visualiser");
      await passGates(page, ".visualiser-screen");
      // By tone → third tone → its first word: the target shape is drawn under the trace.
      await page.locator(".vis-tone-picker .tone-popover-tab", { hasText: "By tone" }).click();
      await page.locator(".vis-tone-picker .tone-pill").nth(2).click();
      await page.waitForTimeout(500);
      await page.locator(".word-rail button, .vis-tone-picker .word-chip, .vis-word").first().click().catch(() => {});
      await page.waitForTimeout(800);
      await page.locator("button", { hasText: /^Clear$/ }).first().click().catch(() => {});
      const start = t();
      await page.waitForTimeout(14000);
      return [start, t()];
    },
  },
  evolution: {
    mic: micWav("ma1", ["jane_ma1.wav"], 2),
    run: async (page, base, t) => {
      await page.goto(`${base}shots.html`);
      await page.locator(".playhome-menu").waitFor();
      await nav(page, "Progress");
      await page.locator(".progress-screen").waitFor();
      await page.waitForTimeout(1200);
      const compare = page.locator(".tone-compare").first();
      await compare.scrollIntoViewIfNeeded();
      await compare.evaluate((el: any) => el.scrollIntoView({ block: "start" }));
      await page.waitForTimeout(600);
      const start = t();
      await page.waitForTimeout(2500);
      for (const label of ["2 weeks", "4 weeks", "8 weeks"]) {
        const pill = page.locator(".compare-back-pill", { hasText: label }).first();
        if (await pill.count()) {
          await pill.click().catch(() => {});
          await page.waitForTimeout(2200);
        }
      }
      const pair = page.locator(".tone-compare-pair").first();
      if (await pair.count()) {
        await pair.click().catch(() => {});
        await page.waitForTimeout(2500);
      }
      return [start, t()];
    },
  },
  run: {
    mic: micWav("mix", ["jane_ma1.wav", "jane_ma2.wav", "jane_ma3.wav", "jane_ma4.wav"], 0.9),
    run: async (page, base, t) => {
      await page.goto(`${base}shots.html`);
      await page.locator(".playhome-menu").waitFor();
      await page.locator(".playhome-menu button.primary").click();
      await passGates(page, ".hud");
      await page.waitForTimeout(2500);
      const start = t();
      await page.waitForTimeout(16000);
      return [start, t()];
    },
  },
  stills: {
    mic: micWav("ma1s", ["jane_ma1.wav"], 2),
    run: async (page, base) => {
      await page.goto(`${base}shots.html`);
      await page.locator(".playhome-menu").waitFor();
      await nav(page, "Progress");
      await page.locator(".progress-screen").waitFor();
      await page.waitForTimeout(1200);
      const acc = page.locator(".acc-header").first().locator("xpath=..");
      await acc.locator("button", { hasText: "All time" }).first().click();
      await page.waitForTimeout(500);
      await acc.scrollIntoViewIfNeeded();
      await acc.screenshot({ path: join(out, "progress-accuracy.png") });
      await page.locator(".acc-tab", { hasText: "Accuracy progress" }).click();
      await page.locator(".acc-chart canvas").waitFor({ timeout: 10000 });
      await page.waitForTimeout(1500);
      await acc.screenshot({ path: join(out, "progress-trend.png") });
      return null;
    },
  },
};

const server = await createServer({ root, server: { port: 0, host: "127.0.0.1" }, logLevel: "error" });
await server.listen();
const base = server.resolvedUrls?.local[0];
if (!base) throw new Error("vite did not report a URL");
const rows = serverRows();

try {
  for (const [name, clip] of Object.entries(CLIPS)) {
    if (only && !only.includes(name)) continue;
    console.log(`lp-media: ${name}`);
    const browser = await chromium.launch({
      args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${clip.mic}`, "--autoplay-policy=no-user-gesture-required"],
    });
    const vp = clip.desktop ?? { width: W, height: H };
    const ctx = await browser.newContext({
      ignoreHTTPSErrors: true,
      viewport: vp,
      deviceScaleFactor: DPR,
      isMobile: !clip.desktop,
      hasTouch: !clip.desktop,
      userAgent: clip.desktop
        ? undefined
        : "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    });
    const kv = seed();
    await ctx.addInitScript(
      `try { const s = ${JSON.stringify(kv)}; for (const k in s) localStorage.setItem(k, s[k]); } catch {}
       globalThis.__ftShotsShapes = ${JSON.stringify(rows.shapes)};
       globalThis.__ftShotsTrend = ${JSON.stringify(rows.trend)};
       document.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style");
         st.textContent = ".setting-dev, [data-shots-ignore] { display: none !important; }"; document.head.appendChild(st); });`,
    );
    const page = await ctx.newPage();
    page.on("pageerror", (e) => console.error(`  page error: ${e.message}`));
    // Chrome's own screencast, at device pixels (Playwright's recorder is 1×).
    const frames: { t: number; data: string }[] = [];
    const cdp = await ctx.newCDPSession(page);
    cdp.on("Page.screencastFrame", (f: any) => {
      frames.push({ t: f.metadata.timestamp, data: f.data });
      void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: vp.width * DPR, maxHeight: vp.height * DPR, everyNthFrame: 1 });
    const t = () => Date.now() / 1000;
    const span = await clip.run(page, base, t);
    await cdp.send("Page.stopScreencast").catch(() => {});
    await ctx.close();
    await browser.close();
    if (span) {
      const [a, b] = span;
      // Chrome sends a frame only when the screen changes: the last one before
      // `a` is what is on screen at `a`.
      const before = frames.filter((f) => f.t < a).pop();
      const keep = [...(before ? [{ ...before, t: a }] : []), ...frames.filter((f) => f.t >= a && f.t <= b)];
      if (keep.length < 2) throw new Error(`${name}: only ${keep.length} frames`);
      const dir = join(out, `frames-${name}`);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir);
      // A concat list with each frame's real duration (the screencast only sends a frame on change).
      const list: string[] = [];
      keep.forEach((f, i) => {
        const file = join(dir, `${String(i).padStart(5, "0")}.jpg`);
        writeFileSync(file, Buffer.from(f.data, "base64"));
        const next = i + 1 < keep.length ? keep[i + 1].t : b;
        list.push(`file '${file}'`, `duration ${Math.max(0.001, next - f.t).toFixed(4)}`);
      });
      list.push(`file '${join(dir, `${String(keep.length - 1).padStart(5, "0")}.jpg`)}'`);
      const listFile = join(dir, "list.txt");
      writeFileSync(listFile, list.join("\n"));
      const width = clip.desktop ? clip.desktop.width : 540;
      execFileSync("ffmpeg", [
        "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile,
        "-vf", `scale=${width}:-2:flags=lanczos,fps=30`, "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "26", "-preset", "slow", "-movflags", "+faststart",
        join(out, `${name}.mp4`),
      ]);
      rmSync(dir, { recursive: true, force: true });
      console.log(`  → lp-media-out/${name}.mp4 (${(b - a).toFixed(1)}s, ${keep.length} frames)`);
    }
  }
} finally {
  await server.close();
}
