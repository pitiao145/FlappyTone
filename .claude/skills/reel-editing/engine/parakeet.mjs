// FlappyTone fork: word timestamps with Parakeet (parakeet-mlx, local, Apple Silicon), in place of whisper.cpp.
// Writes <project>/assets/words-scribe.json in the ElevenLabs Scribe shape ({language_code, text, words: [{text, start,
// end, type}]}), so `prepare` and everything after it work unchanged.
//   node parakeet.mjs <project>          (also: node parakeet.mjs --check)
// Why chunks: on one long take (3 min), Parakeet silently dropped a whole 10 s sentence. Cutting the take at pauses into
// pieces of at most MAX_CHUNK seconds, transcribed in one parakeet-mlx call (the model loads once), fixed it.
// Binary: PARAKEET_CLI, else `parakeet-mlx` on the PATH, else ~/.local/bin/parakeet-mlx (uv tool install parakeet-mlx).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FFMPEG } from './platform.mjs';

const MAX_CHUNK = 25, SR = 16000;

export function findParakeet() {
  if (process.env.PARAKEET_CLI) return process.env.PARAKEET_CLI;
  const r = spawnSync('which', ['parakeet-mlx'], { encoding: 'utf8' });
  if (!r.status && r.stdout.trim()) return r.stdout.trim();
  const local = path.join(os.homedir(), '.local/bin/parakeet-mlx');
  return fs.existsSync(local) ? local : null;
}

// 20 ms RMS in dB over 16 kHz mono s16 PCM
function levels(pcm) {
  const hop = SR / 50, db = [];
  for (let i = 0; i + hop <= pcm.length; i += hop) {
    let s = 0; for (let j = i; j < i + hop; j++) s += pcm[j] * pcm[j];
    db.push(20 * Math.log10(Math.sqrt(s / hop) / 32768 + 1e-9));
  }
  return db;
}

// cut points at the middle of pauses, so no chunk is longer than MAX_CHUNK seconds and no word is split
function chunkBounds(db, dur) {
  const sorted = [...db].sort((a, b) => a - b), th = sorted[Math.floor(sorted.length / 10)] + 12;   // noise floor + 12 dB
  const quiet = [];   // [start, end] seconds of pauses >= 0.25 s
  let q0 = null;
  db.forEach((v, i) => { const t = i / 50; if (v <= th) { if (q0 === null) q0 = t; } else { if (q0 !== null && t - q0 >= .25) quiet.push([q0, t]); q0 = null; } });
  const cuts = [0];
  while (dur - cuts.at(-1) > MAX_CHUNK) {
    const from = cuts.at(-1), lim = from + MAX_CHUNK;
    const cand = quiet.filter(([a, b]) => (a + b) / 2 > from + 3 && (a + b) / 2 < lim);
    // the longest pause in the last 60 % of the window, else the latest one, else a hard cut
    const late = cand.filter(([a, b]) => (a + b) / 2 > from + MAX_CHUNK * .4);
    const pick = (late.length ? late : cand).sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0];
    cuts.push(pick ? (pick[0] + pick[1]) / 2 : lim);
  }
  cuts.push(dur);
  return cuts.slice(0, -1).map((a, i) => [a, cuts[i + 1]]);
}

export async function parakeetWords(PROJ, lang, wav, log = console.log) {
  const cli = findParakeet();
  if (!cli) throw new Error('parakeet-mlx not found: uv tool install parakeet-mlx (or set PARAKEET_CLI)');
  const t0 = Date.now(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parakeet-')), w16 = path.join(tmp, 'all.wav');
  let r = spawnSync(FFMPEG, ['-v', 'error', '-y', '-i', wav, '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', '-f', 's16le', w16]);
  if (r.status) throw new Error(`ffmpeg could not read ${wav}: ${String(r.stderr).slice(-300)}`);
  const buf = fs.readFileSync(w16), pcm = new Int16Array(buf.buffer, buf.byteOffset, buf.length >> 1), dur = pcm.length / SR;
  const chunks = chunkBounds(levels(pcm), dur);
  const files = chunks.map(([a, b], i) => {
    const f = path.join(tmp, `c${String(i).padStart(3, '0')}.wav`);
    const rr = spawnSync(FFMPEG, ['-v', 'error', '-y', '-f', 's16le', '-ar', String(SR), '-ac', '1', '-i', w16, '-ss', a.toFixed(3), '-to', b.toFixed(3), '-c:a', 'pcm_s16le', f]);
    if (rr.status) throw new Error(`chunk ${i} failed: ${String(rr.stderr).slice(-200)}`);
    return f;
  });
  log(`parakeet: transcribing ${dur.toFixed(0)} s in ${chunks.length} chunks on this computer`);
  r = spawnSync(cli, [...files, '--output-format', 'json', '--output-dir', tmp], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status) throw new Error(`parakeet-mlx failed (${r.status}): ${(r.stderr || r.stdout || '').slice(-400)}`);
  const words = [];
  chunks.forEach(([a], i) => {
    const json = JSON.parse(fs.readFileSync(files[i].replace(/\.wav$/, '.json'), 'utf8'));
    for (const s of json.sentences || []) for (const t of s.tokens || []) {
      const text = t.text || '', last = words.at(-1), from = a + t.start, to = a + t.end;
      if (!text.trim()) continue;
      if (last && last.chunk === i && !/^\s/.test(text)) { last.text += text; last.end = Math.max(last.end, to); continue; }
      words.push({ text: text.trim(), start: from, end: Math.max(to, from + .02), chunk: i });
    }
  });
  fs.rmSync(tmp, { recursive: true, force: true });
  for (let i = 1; i < words.length; i++) if (words[i].start < words[i - 1].end) words[i].start = Math.min(words[i - 1].end, words[i].end - .02);
  if (!words.length) throw new Error('transcription returned 0 words (silent audio?)');
  const out = [];
  words.forEach((w, i) => { if (i) out.push({ text: ' ', start: words[i - 1].end, end: w.start, type: 'spacing' }); out.push({ text: w.text, start: +w.start.toFixed(3), end: +w.end.toFixed(3), type: 'word' }); });
  const res = { language_code: lang || 'en', text: words.map(w => w.text).join(' '), words: out, source: 'parakeet-mlx' };
  fs.writeFileSync(path.join(PROJ, 'assets/words-scribe.json'), JSON.stringify(res, null, 2));
  log(`words: ${words.length} words (${((Date.now() - t0) / 1000).toFixed(1)}s, parakeet-mlx) -> assets/words-scribe.json`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [a, lang] = process.argv.slice(2);
  if (a === '--check') { const c = findParakeet(); console.log(c ? `parakeet-mlx: ${c}` : 'parakeet-mlx: missing'); process.exit(c ? 0 : 1); }
  if (!a) { console.error('usage: node parakeet.mjs <project> [lang] | --check'); process.exit(1); }
  const PROJ = path.resolve(a), wav = path.join(PROJ, 'assets/source.wav'), src = path.join(PROJ, 'assets/source.mp4');
  if (!fs.existsSync(wav)) spawnSync(FFMPEG, ['-v', 'error', '-y', '-i', src, '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', wav]);
  await parakeetWords(PROJ, lang, wav);
}
