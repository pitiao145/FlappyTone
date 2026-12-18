const FR = "/Users/pierrebruyninckx/repos/Pierrebuilds/FlappyTone/video/reels/flapped-2026/assets/frames-v5";
const page = await browser.getPage("vt");
await page.setViewport({ width: 414, height: 736, deviceScaleFactor: 1080 / 414, isMobile: true, hasTouch: true });
await page.emulateTimezone("Asia/Taipei");
await page.evaluateOnNewDocument(() => {
  try {
    localStorage.setItem("flappytone.devtier", "pro");
    localStorage.setItem("toneflap.settings.v3", JSON.stringify({ f0Center: 205, noiseFloor: 0.0008, rangeSemitones: 5.5, rangeDownSemitones: 5, voiceRms: 0.05 }));
  } catch {}
});
await page.evaluateOnNewDocument((input) => {
  let real;
  Object.defineProperty(globalThis, "__ftFlappedInput", { configurable: true, get() { return real; }, set(v) { real = { ...input, janeLines: v.janeLines }; } });
}, INPUT);
await page.evaluateOnNewDocument(() => {
  let now = performance.now(); let id = 1; const timers = new Map(); const rafs = new Map(); const seen = new WeakSet();
  performance.now = () => now;
  window.setTimeout = (fn, ms = 0, ...a) => { const i = id++; timers.set(i, { fn, at: now + Math.max(0, +ms || 0), a }); return i; };
  window.clearTimeout = (i) => { timers.delete(i); };
  window.setInterval = (fn, ms = 0, ...a) => { const e = Math.max(1, +ms || 0); const i = id++; timers.set(i, { fn, at: now + e, a, every: e }); return i; };
  window.clearInterval = (i) => { timers.delete(i); };
  window.requestAnimationFrame = (fn) => { const i = id++; rafs.set(i, fn); return i; };
  window.cancelAnimationFrame = (i) => { rafs.delete(i); };
  window.__vt = {
    advance(dt) {
      const target = now + dt;
      for (let guard = 0; guard < 500; guard++) {
        let bi = null, bt = null;
        for (const [i, t] of timers) if (t.at <= target && (!bt || t.at < bt.at)) { bi = i; bt = t; }
        if (!bt) break;
        now = Math.max(now, bt.at);
        if (bt.every) bt.at += bt.every; else timers.delete(bi);
        try { if (typeof bt.fn === "function") bt.fn(...bt.a); } catch (e) { console.error(e); }
      }
      now = target;
      const cbs = [...rafs.values()]; rafs.clear();
      for (const cb of cbs) { try { cb(now); } catch (e) { console.error(e); } }
      for (const an of document.getAnimations()) {
        if (!seen.has(an)) { seen.add(an); try { an.pause(); } catch {} }
        else { try { an.currentTime = (an.currentTime || 0) + dt; } catch {} }
      }
      const txt = document.querySelector(".flapped")?.innerText || "";
      return { prompt: /Tap to (drop|fight|open|throw|let it fly)/.test(txt), start: !!document.querySelector(".fl-start") };
    },
  };
});
await page.evaluateOnNewDocument(() => {
  // Round 1: show where each tap lands (a white ripple), so the interactive parts read in the reel.
  document.addEventListener("DOMContentLoaded", () => {
    const st = document.createElement("style");
    st.textContent = "@keyframes ftTap{from{transform:scale(.35);opacity:1}to{transform:scale(1.7);opacity:0}}.ft-tap{position:fixed;width:84px;height:84px;margin:-42px 0 0 -42px;border-radius:50%;border:5px solid #fff;background:rgba(255,255,255,.35);box-shadow:0 0 0 3px rgba(29,58,23,.5);pointer-events:none;z-index:2147483647;animation:ftTap .7s ease-out forwards}";
    document.head.appendChild(st);
  });
  document.addEventListener("pointerdown", (e) => {
    const d = document.createElement("div");
    d.className = "ft-tap"; d.style.left = e.clientX + "px"; d.style.top = e.clientY + "px";
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 800);
  }, true);
});
await page.evaluateOnNewDocument(() => {
  // Round 3 (Pierre: "keep the original sound effects"): the story's Web Audio (pops, Für Elise) renders into one
  // OfflineAudioContext on the virtual clock, and each native-speaker clip play is logged (mixed in afterwards).
  const SR = 48000;
  const shared = new OfflineAudioContext(2, SR * 200, SR);
  Object.defineProperty(shared, "currentTime", { get: () => performance.now() / 1000 });
  Object.defineProperty(shared, "state", { get: () => "running" });
  shared.resume = () => Promise.resolve();
  shared.suspend = () => Promise.resolve();
  shared.close = () => Promise.resolve();
  window.__ftAudio = shared;
  // Round 4 (no Für Elise): a bare stop() means "now" in a live context, but "time 0" offline, which silenced the
  // whole tune when the truck slide unmounted (and on StrictMode's double effect). Pin it to the virtual now.
  const realStop = AudioScheduledSourceNode.prototype.stop;
  AudioScheduledSourceNode.prototype.stop = function (when) {
    return realStop.call(this, when || performance.now() / 1000);
  };
  window.__ftClips = [];
  window.AudioContext = function () { return shared; };
  window.webkitAudioContext = window.AudioContext;
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    if (/clips\.flappytone\.com\/token/.test(url)) return Promise.resolve(new Response(JSON.stringify({ token: "capture" }), { headers: { "content-type": "application/json" } }));
    const m = /clips\.flappytone\.com\/clip\/[^/]+\/([^/?]+)/.exec(url);
    if (m) return Promise.resolve(new Response(new Blob(["CLIP:" + decodeURIComponent(m[1])], { type: "audio/wav" })));
    return realFetch(input, init);
  };
  const realPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    const t = performance.now() / 1000, src = this.src || "";
    if (src.startsWith("blob:")) {
      realFetch(src).then((r) => r.text()).then((x) => { if (x.startsWith("CLIP:")) window.__ftClips.push({ t, id: x.slice(5) }); });
      return Promise.resolve();
    }
    if (src.startsWith("data:")) return Promise.resolve();
    return realPlay.call(this);
  };
});
await page.goto("http://localhost:5180/shots.html?flapped=pro", { waitUntil: "domcontentloaded" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let st = {};
for (let i = 0; i < 300 && !st.start; i++) { await sleep(60); try { st = await page.evaluate(() => (window.__vt ? window.__vt.advance(33.333) : {})); } catch {} }
for (let i = 0; i < 15; i++) { await sleep(40); st = await page.evaluate(() => window.__vt.advance(33.333)); }
const ORDER = ["intro", "runs", "gates", "words", "weekday", "streak", "guess", "boss", "improved", "time", "shape", "earlybird", "note", "trash", "lantern", "share"];
const P = {
  intro: { at: [[3600, "start"]] }, runs: { next: 4500 }, gates: { next: 4800 },   // round 2: first slides slower
  // Round 1 (Pierre: "too fast, make sure people can see it all"): the prompt shows first, slower taps, longer holds.
  words: { tap: [1600, 750], after: 2400 }, weekday: { next: 250 }, streak: { next: 250 },
  guess: { at: [[3000, "guess3"]], next: 7000 }, boss: { tap: [1500, 650], after: 2600 },
  improved: { tap: [1800, 400], after: 3600 }, time: { next: 250 }, shape: { next: 4000 },
  earlybird: { next: 250 }, note: { next: 250 }, trash: { tap: [1600, 1000], after: 3200 },
  lantern: { at: [[2600, "wish"]], tap: [4200, 600], after: 3600 },
  share: { at: [[1800, "fw"], [2800, "fw"], [3600, "fw"]], end: 5200 },
};
const vp = { w: 414, h: 736 };
let idx = 0, rel = 0, f = 0, seenPrompt = false, doneAt = null, nextTap = 0, fired = new Set();
const log = ["intro@0"];
const DT = 1000 / 30;
const goNext = async () => {
  await page.mouse.click(vp.w * 0.82, vp.h * 0.45);
  idx++; rel = 0; seenPrompt = false; doneAt = null; nextTap = 0; fired = new Set();
  log.push(ORDER[idx] + "@" + f);
};
const T0 = await page.evaluate(() => performance.now() / 1000);
while (idx < ORDER.length && f < 3000) {
  await page.screenshot({ path: FR + "/f" + String(f).padStart(5, "0") + ".jpg", type: "jpeg", quality: 92 });
  f++;
  st = await page.evaluate((dt) => window.__vt.advance(dt), DT);
  rel += DT;
  const p = P[ORDER[idx]];
  let moved = false;
  for (const [t, a] of p.at || []) {
    if (rel < t || fired.has(t)) continue;
    fired.add(t);
    if (a === "start") { await page.click(".fl-start"); idx++; rel = 0; fired = new Set(); log.push("runs@" + f); moved = true; break; }
    if (a === "guess3") { const b = await page.$$(".fl-guess-btn"); await b[2].click(); }
    if (a === "wish") { await page.click(".fl-wish"); }
    if (a === "fw") { await page.mouse.click(vp.w * (0.45 + Math.random() * 0.4), vp.h * (0.25 + Math.random() * 0.25)); }
  }
  if (moved) continue;
  if (p.next && rel >= p.next) { await goNext(); continue; }
  if (p.tap) {
    if (st.prompt) {
      seenPrompt = true;
      if (rel >= p.tap[0] && rel >= nextTap) { await page.mouse.click(vp.w * (0.55 + Math.random() * 0.3), vp.h * (0.4 + Math.random() * 0.2)); nextTap = rel + p.tap[1]; }
    } else if (seenPrompt && doneAt === null) doneAt = rel;
    if (doneAt !== null && rel - doneAt >= p.after) { await goNext(); continue; }
  }
  if (p.end && rel >= p.end) break;
}
const T1 = await page.evaluate(() => performance.now() / 1000);
const audioInfo = await page.evaluate(async (t0, t1) => {
  const buf = await window.__ftAudio.startRendering();
  const SR = buf.sampleRate, a = Math.floor(t0 * SR), b = Math.min(buf.length, Math.ceil((t1 + 1) * SR)), n = b - a;
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const out = new DataView(new ArrayBuffer(44 + n * 4));
  const w = (o, str) => { for (let i = 0; i < str.length; i++) out.setUint8(o + i, str.charCodeAt(i)); };
  w(0, "RIFF"); out.setUint32(4, 36 + n * 4, true); w(8, "WAVE"); w(12, "fmt "); out.setUint32(16, 16, true);
  out.setUint16(20, 1, true); out.setUint16(22, 2, true); out.setUint32(24, SR, true); out.setUint32(28, SR * 4, true);
  out.setUint16(32, 4, true); out.setUint16(34, 16, true); w(36, "data"); out.setUint32(40, n * 4, true);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const l = Math.max(-1, Math.min(1, L[a + i])), r = Math.max(-1, Math.min(1, R[a + i]));
    peak = Math.max(peak, Math.abs(l), Math.abs(r));
    out.setInt16(44 + i * 4, l * 32767, true); out.setInt16(46 + i * 4, r * 32767, true);
  }
  await fetch("http://127.0.0.1:5199/?name=story-sfx-v5.wav", { method: "POST", body: out.buffer });
  const clips = window.__ftClips.map((c) => ({ t: +(c.t - t0).toFixed(3), id: c.id }));
  await fetch("http://127.0.0.1:5199/?name=clips-v5.json", { method: "POST", body: JSON.stringify(clips) });
  return { peak: +peak.toFixed(3), clips: clips.length };
}, T0, T1);
"frames " + f + " | " + JSON.stringify(audioInfo) + " | " + log.join(" ");
