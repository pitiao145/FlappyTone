#!/usr/bin/env node
// FlappyTone fork. Review every cut of a prepared short BEFORE rendering. Run after `prepare`:
//   node <skill>/engine/tools/cut-check.mjs <project> [--fps 6]
// Flags, in SHORT time (the time in the video), with the source time and the words around:
//   AWAY     kept frames where the face is gone, shifted sideways or much smaller (walking away, leaning to the script)
//   CLIPPED  a join where voice continues past a keep's end or starts before the next keep (a cut word: "302" lost its "two")
//   DEAD     a kept stretch of .45 s or more with no voice (a pause or a noise the cutter kept)
// Fix: widen or move the spec `cut` (AWAY, DEAD), or end the `cut` later / start it earlier (CLIPPED), then prepare + rerun.
// Exit 1 when anything is flagged.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { FFMPEG, visionTool } from '../platform.mjs';
import { voiceFramesOf } from '../speech.mjs';

const args = process.argv.slice(2), PROJ = path.resolve(args.find(a => !a.startsWith('--')) || '.');
const fps = +(args[args.indexOf('--fps') + 1] || 6) || 6;
const P = (...x) => path.join(PROJ, ...x);
const tl = JSON.parse(fs.readFileSync(P('assets/timeline.json'), 'utf8'));
const keeps = tl.keeps.map(k => [k[0], k[1], k[2]]);   // [srcA, srcB, shortStart]
const toShort = t => { for (const [a, b, s] of keeps) if (t >= a - 1e-6 && t <= b + 1e-6) return s + (t - a) / tl.speed; return null; };
const words = JSON.parse(fs.readFileSync(P('assets/words-scribe.json'), 'utf8')).words.filter(w => w.type === 'word');
const near = t => { const i = words.findIndex(w => w.start > t); const j = i < 0 ? words.length : i; return words.slice(Math.max(0, j - 3), j + 2).map(w => w.text).join(' '); };
const fmt = x => x == null ? '  ?  ' : x.toFixed(2).padStart(6);
const flags = [];

// ---- audio: clipped joins and kept dead air
const V = voiceFramesOf(P('assets/source.wav'));
const sp = t => V.speech[Math.max(0, Math.min(V.speech.length - 1, Math.round(t / V.dt)))];
for (let i = 0; i < keeps.length; i++) {
  const [a, b] = keeps[i];
  // a removed stretch with voice in its middle (not just the .12 s consonant margins of the mask at its edges)
  if (i < keeps.length - 1) {
    const na = keeps[i + 1][0], mid = []; for (let t = b + .13; t < na - .13; t += V.dt) mid.push(sp(t));
    const lead = [b + .03, b + .08].every(sp) && sp(b + .13), tail = [na - .13, na - .08, na - .03].every(sp);
    if (na - b > .2 && lead) flags.push(['CLIPPED', toShort(b), b, `voice goes on after this keep ends: "${near(b)}"`]);
    else if (na - b > .2 && tail) flags.push(['CLIPPED', toShort(na), na, `voice starts before the next keep: "${near(na)}"`]);
  }
  let run = 0;
  for (let t = a; t <= b; t += V.dt) {
    if (!sp(t)) run += V.dt; else run = 0;
    if (run >= .45 && (t + V.dt > b || sp(t + V.dt))) { flags.push(['DEAD', toShort(Math.max(a, t - run)), t - run, `${run.toFixed(2)} s kept with no voice, before "${near(t)}"`]); run = 0; }
  }
}

// ---- video: the face in every kept frame
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cutcheck-'));
try {
  spawnSync(FFMPEG, ['-v', 'error', '-i', P('assets/source.mp4'), '-vf', `fps=${fps},scale=360:-2`, '-q:v', '4', path.join(tmp, '%05d.jpg')]);
  const tool = visionTool('faceraw');
  if (tool.web) throw new Error('faceraw needs Apple Vision (macOS)');
  const r = spawnSync(tool.cmd, [tmp, path.join(tmp, 'f.json')], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr || r.stdout);
  const F = JSON.parse(fs.readFileSync(path.join(tmp, 'f.json'), 'utf8'));
  const kept = (t) => keeps.some(([a, b]) => t >= a && t <= b);
  const ok = F.filter((f, i) => f && kept((i + .5) / fps));
  const med = k => { const s = ok.map(f => f[k]).sort((x, y) => x - y); return s[s.length >> 1]; };
  const mx = med(0), mw = med(2);
  let st = null, why = '';
  const close = (i) => { if (st !== null) { const t0 = (st + .5) / fps, t1 = (i + .5) / fps; if (t1 - t0 >= .15) flags.push(['AWAY', toShort(t0), t0, `${(t1 - t0).toFixed(2)} s: ${why}, near "${near(t0)}"`]); st = null; } };
  F.forEach((f, i) => {
    const t = (i + .5) / fps;
    if (!kept(t)) { close(i); return; }
    const bad = !f ? 'no face' : Math.abs(f[0] - mx) > .6 * mw ? 'face shifted sideways' : f[2] < .75 * mw ? 'face smaller (leaning back)' : '';
    if (bad) { if (st === null) { st = i; why = bad; } } else close(i);
  });
  close(F.length);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

flags.sort((x, y) => (x[1] ?? 1e9) - (y[1] ?? 1e9));
for (const [k, s, src, m] of flags) console.log(`${k.padEnd(8)} short ${fmt(s)}  src ${fmt(src)}  ${m}`);
console.log(flags.length ? `${flags.length} to check` : 'cut-check: clean');
process.exit(flags.length ? 1 : 0);
