// Shared helpers for the Reel 4 motion components (copied from Reel 3) (window.setT(t) is a pure function of t).
// Look: FlappyTone Sky (landing page + the game's pixel-flappy theme). Old paper look: source/paper/.
const $ = id => document.getElementById(id);
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const back = x => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const ramp = (t, a, d = .3) => clamp((t - a) / d);
const pop = (el, t, a, d = .35, s0 = .6, extra = '') => { const p = ramp(t, a, d); el.style.opacity = p > 0 ? Math.min(1, p * 2.5) : 0; el.style.transform = `${extra} scale(${s0 + (1 - s0) * back(p)})`; };
const shake = (t, a, d = .45, amp = 18) => { const p = (t - a) / d; return p > 0 && p < 1 ? Math.sin(p * 40) * amp * (1 - p) : 0; };

// Sky palette (src/site/site.css, src/ui/tokens.css --pf-*)
const SKY = { ink: '#1d3a17', ink2: '#3d5a36', green: '#3a8f30', grass: '#7cc23a', rim: '#d3ee86', orange: '#c98a3c', card: '#ffffff', sky5: '#d7f2fb' };
const BIRD = { hor: '../assets/bird/Bird-hor-no-halo.png', up: '../assets/bird/Bird-up-no-halo.png', down: '../assets/bird/Bird-down-no-halo.png' };

// Tone shapes on the Chao 1-5 scale, the game's own (src/dev/youtube-banner-source.html, PRD §6 for the third)
const TONES = { 1: [[0, 5], [1, 5]], 2: [[0, 3], [.3, 2.8], [1, 5]], 3: [[0, 3], [.45, 1.2], [.72, 1.2], [1, 5]], 4: [[0, 5], [1, 1]] };
const toneAt = (pts, t) => { for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) { const [t0, c0] = pts[i - 1], [t1, c1] = pts[i]; return c0 + (c1 - c0) * ((t - t0) / (t1 - t0 || 1)); } return pts.at(-1)[1]; };
const smooth = pts => t => { const d = .06; return (toneAt(pts, Math.max(0, t - d)) + toneAt(pts, t) * 2 + toneAt(pts, Math.min(1, t + d))) / 4; };

// A visualiser chart (like /tools/tone-visualizer): Chao lines 1-5, the tone's target zone, a dashed reference,
// and trails the bird draws. chart(host, {w, h, tone}) → {trail(id, fn, color), draw(id, p, bird?)}
function chart(host, { w = 400, h = 250, tone, zone = .75 }) {
  const L = 44, R = 18, T = 18, B = 18, X = t => L + t * (w - L - R), Y = c => T + (5 - c) / 4 * (h - T - B);
  const ref = smooth(TONES[tone]), N = 48, line = (fn, a = 0, b = 1) => { let d = ''; for (let i = 0; i <= N; i++) { const t = a + (b - a) * i / N; d += (i ? 'L' : 'M') + X(t).toFixed(1) + ' ' + Y(fn(t)).toFixed(1); } return d; };
  let up = '', dn = ''; for (let i = 0; i <= N; i++) { const t = i / N; up += (i ? 'L' : 'M') + X(t) + ' ' + Y(ref(t) + zone); dn = 'L' + X(t) + ' ' + Y(ref(t) - zone) + dn; }
  let grid = ''; for (let c = 1; c <= 5; c++) grid += `<line x1="${L}" x2="${w - R}" y1="${Y(c)}" y2="${Y(c)}" stroke="${SKY.ink}" stroke-opacity=".18" stroke-width="2"/><text x="${L - 14}" y="${Y(c) + 7}" text-anchor="end" font-family="Figtree" font-weight="700" font-size="20" fill="${SKY.ink2}" fill-opacity=".7">${c}</text>`;
  host.style.position = 'absolute'; host.style.width = w + 'px'; host.style.height = h + 'px';
  host.innerHTML = `<svg width="${w}" height="${h}" style="position:absolute;left:0;top:0;overflow:visible">${grid}
    <path d="${up + dn}Z" fill="${SKY.grass}" fill-opacity=".28" stroke="${SKY.green}" stroke-opacity=".5" stroke-width="2"/>
    <path d="${line(ref)}" fill="none" stroke="${SKY.ink2}" stroke-width="3" stroke-dasharray="9 9" stroke-opacity=".55"/>
    <g class="trails"></g></svg><img class="bird" src="${BIRD.hor}" style="position:absolute;width:170px;height:170px;opacity:0">`;
  const g = host.querySelector('.trails'), bird = host.querySelector('.bird'), tr = {};
  return {
    zoneEl: host.querySelector('svg path'),
    trail(id, fn, color = SKY.green) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('fill', 'none'); p.setAttribute('stroke', color); p.setAttribute('stroke-width', '9'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round'); g.appendChild(p); tr[id] = { p, fn }; return p; },
    // draw trail id up to progress p (0..1); bird: put the bird on its head
    draw(id, p, withBird = true) {
      const { p: el, fn } = tr[id]; el.setAttribute('d', p > 0 ? line(fn, 0, Math.max(.001, p)) : '');
      if (withBird && p > 0) {
        const t = Math.min(1, p), c = fn(t), s = (fn(Math.min(1, t + .03)) - fn(Math.max(0, t - .03))) / .06;
        bird.style.opacity = 1; bird.style.left = (X(t) - 85) + 'px'; bird.style.top = (Y(c) - 88) + 'px';
        bird.src = s > 1.2 ? BIRD.up : s < -1.2 ? BIRD.down : BIRD.hor; bird.style.transform = `rotate(${Math.max(-30, Math.min(30, -s * 6))}deg)`;
      }
    },
    hideBird() { bird.style.opacity = 0; },
  };
}

// Reel 4: a flat person (local, doctor, nurse) in the sky look. person(host, {shirt, hair, coat, cap, w}) → {mouth(kind), eyes(kind)}
// mouth: smile | flat | worried | o · eyes: dot | wide | side (looking right) | sideL
function person(host, { shirt = SKY.green, hair = '#2b2118', coat = false, cap = false, w = 260 } = {}) {
  const ink = SKY.ink, skin = '#f3c7a1';
  host.style.position = 'absolute'; host.style.width = w + 'px'; host.style.height = (w * 1.3) + 'px';
  host.innerHTML = `<svg viewBox="0 0 200 260" width="${w}" height="${w * 1.3}" style="overflow:visible">
    <path d="M22 258 Q22 150 100 146 Q178 150 178 258 Z" fill="${coat ? '#ffffff' : shirt}" stroke="${ink}" stroke-width="6" stroke-linejoin="round"/>
    ${coat ? `<path d="M100 150 L78 205 M100 150 L122 205" stroke="${ink}" stroke-width="5" fill="none"/><path d="M68 162 Q60 215 92 222 Q118 224 128 196" stroke="#6b7c87" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="128" cy="192" r="9" fill="#9aa8b1" stroke="${ink}" stroke-width="4"/>` : `<path d="M78 150 Q100 175 122 150" fill="none" stroke="${ink}" stroke-width="5"/>`}
    <rect x="86" y="118" width="28" height="34" fill="${skin}" stroke="${ink}" stroke-width="5"/>
    <circle cx="100" cy="76" r="56" fill="${skin}" stroke="${ink}" stroke-width="6"/>
    <path d="M46 70 Q48 16 100 18 Q154 16 156 70 Q140 44 100 46 Q62 44 46 70 Z" fill="${hair}" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/>
    ${cap ? `<path d="M58 34 Q100 -4 142 34 L136 52 Q100 38 64 52 Z" fill="#fff" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/><path d="M100 18 v22 M89 29 h22" stroke="${SKY.green}" stroke-width="7"/>` : ''}
    <g class="eyes"></g><g class="mouth"></g>
    <g class="sweat" opacity="0"><path d="M160 52 Q170 70 160 78 Q150 70 160 52 Z" fill="#7cc8f0" stroke="${ink}" stroke-width="4"/></g>
  </svg>`;
  const E = host.querySelector('.eyes'), M = host.querySelector('.mouth'), S = host.querySelector('.sweat');
  const api = {
    eyes(k = 'dot') {
      const dx = k === 'side' ? 8 : k === 'sideL' ? -8 : 0, r = k === 'wide' ? 9 : 7;
      E.innerHTML = `<circle cx="${80 + dx}" cy="80" r="${r}" fill="${ink}"/><circle cx="${120 + dx}" cy="80" r="${r}" fill="${ink}"/>` +
        (k === 'wide' ? `<path d="M68 62 l20 4 M132 62 l-20 4" stroke="${ink}" stroke-width="5" stroke-linecap="round"/>` : '');
    },
    mouth(k = 'smile') {
      const d = { smile: 'M80 102 Q100 120 120 102', flat: 'M84 108 L116 108', worried: 'M80 114 Q100 98 120 114' }[k];
      M.innerHTML = k === 'o' ? `<ellipse cx="100" cy="108" rx="10" ry="13" fill="${ink}"/>` : `<path d="${d}" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/>`;
    },
    sweat(o) { S.setAttribute('opacity', o); },
  };
  api.eyes(); api.mouth(); return api;
}
// a speech bubble card with a tail; typed(el, words, t, a, b) reveals words between a and b
const typed = (el, words, t, a, b) => { const n = t < a ? 0 : Math.min(words.length, Math.floor((t - a) / Math.max(.01, b - a) * words.length) + 1); el.innerHTML = words.map((w, i) => `<span style="opacity:${i < n ? 1 : 0}">${w}</span>`).join(' '); };
