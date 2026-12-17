// Shared helpers for the Reel 3 motion components (copied from Reel 1) (window.setT(t) is a pure function of t).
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
