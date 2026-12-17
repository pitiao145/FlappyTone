// FlappyTone fork: "speech" = voiced (pitch-periodic) frames, widened by .12 s before and .10 s after for the unvoiced
// consonants around them, and loud enough. A quiet take (phone mic at arm's length) puts chair creaks, footsteps and a
// rustling script above the 21 dB line: loudness alone kept every walk-away between two lines (Reel 1, 17 Dec 2026).
export function speechMask(x16k, db, quiet) {
  const n = db.length, voiced = new Uint8Array(n), W = 320;   // 40 ms window at 8 kHz
  const x = new Float32Array(Math.floor(x16k.length / 2)); for (let i = 0; i < x.length; i++) x[i] = (x16k[2 * i] + x16k[2 * i + 1]) / 2;
  for (let f = 0; f < n; f++) {
    if (db[f] < quiet) continue;
    const s = f * 80; if (s + W + 115 > x.length) break;
    let e0 = 0; for (let i = s; i < s + W; i++) e0 += x[i] * x[i];
    let best = 0;
    for (let L = 20; L <= 115; L++) {   // 70 to 400 Hz
      let c = 0, e1 = 0; for (let i = s; i < s + W; i++) { c += x[i] * x[i + L]; e1 += x[i + L] * x[i + L]; }
      const r = c / Math.sqrt(e0 * e1 + 1e-12); if (r > best) best = r;
    }
    voiced[f] = best > .5;
  }
  const sp = new Uint8Array(n);
  for (let f = 0; f < n; f++) if (voiced[f]) for (let g = Math.max(0, f - 12); g <= Math.min(n - 1, f + 10); g++) if (db[g] >= quiet) sp[g] = 1;
  return sp;
}

// 10 ms loudness frames (dB) of a wav + the quiet line (p95 - 21 dB) + the speech mask, same as prepare
import { execFileSync } from 'node:child_process';
import { FFMPEG } from './platform.mjs';
export function voiceFramesOf(wav) {
  const raw = execFileSync(FFMPEG, ['-v', 'error', '-i', wav, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], { maxBuffer: 1 << 30 });
  const x = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4), hop = 160, db = new Float32Array(Math.floor(x.length / hop));
  for (let f = 0; f < db.length; f++) { let e = 0; for (let i = f * hop; i < (f + 1) * hop; i++) e += x[i] * x[i]; db[f] = 10 * Math.log10(e / hop + 1e-12); }
  const ref = Float32Array.from(db).sort()[Math.floor(db.length * .95)];
  return { db, quiet: ref - 21, dt: .01, speech: speechMask(x, db, ref - 21) };
}
