// Shared helpers for the Reel 1 motion components (window.setT(t) is a pure function of t).
const $ = id => document.getElementById(id);
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const back = x => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const ramp = (t, a, d = .3) => clamp((t - a) / d);
// pop in at a: opacity + scale overshoot from s0
const pop = (el, t, a, d = .35, s0 = .6, extra = '') => { const p = ramp(t, a, d); el.style.opacity = p > 0 ? Math.min(1, p * 2.5) : 0; el.style.transform = `${extra} scale(${s0 + (1 - s0) * back(p)})`; };
const shake = (t, a, d = .45, amp = 18) => { const p = (t - a) / d; return p > 0 && p < 1 ? Math.sin(p * 40) * amp * (1 - p) : 0; };
