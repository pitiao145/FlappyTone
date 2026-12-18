/**
 * The Flapped moments where the player does something (round 3): fill a
 * bubble tea with your words, fight the boss tone, open a red envelope,
 * release a sky lantern, set off fireworks over 101.
 *
 * Each one registers an `act(x, y)` with the story: a tap anywhere right of
 * the back zone (or Space / →) is a move. React state changes once per tap,
 * never per frame (hard rule 1); the motion is CSS.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Tone } from "../game/gates.ts";
import { TONE_PATHS } from "../ui/toneIcons.tsx";
import { TONE_LINE_COLOR } from "../ui/toneColors.ts";
import { copy } from "./copy.ts";
import { pop } from "./sound.ts";
import { Bird } from "./stage.tsx";
import { SkyLantern } from "./taiwan.tsx";

export type Act = (x: number, y: number) => void;
export type Register = (act: Act | null) => void;

const v = (o: Record<string, string | number>) => o as CSSProperties;
const NOOP: Register = () => {};

/** Registers the latest `act` with the story for as long as the moment is on screen. */
function useAct(register: Register, act: Act) {
  const ref = useRef(act);
  ref.current = act;
  useEffect(() => {
    register((x, y) => ref.current(x, y));
    return () => register(null);
  }, [register]);
}

// ------------------------------------------------------------------ bubble tea

const PEARLS = 6;

/** Words: every tap drops a hanzi pearl in; six and the straw goes in. */
export function BobaShake({ hanzi, done, onDone, register }: { hanzi: string[]; done: boolean; onDone: () => void; register: Register }) {
  const [count, setCount] = useState(done ? PEARLS : 0);
  useAct(register, () => {
    if (count >= PEARLS) return;
    const next = count + 1;
    setCount(next);
    pop(0.8 + next * 0.15);
    if (next === PEARLS) window.setTimeout(onDone, 700);
  });
  const full = count >= PEARLS;
  return (
    <div className="fl-stage fl-stage--boba" aria-hidden="true">
      <p className={`fl-prompt${full ? " is-done" : ""}`}>{full ? copy.bobaDone : copy.bobaPrompt}</p>
      <div className="fl-boba">
        <span className="fl-boba-bird">
          <Bird id="boba" />
        </span>
        <div className="fl-cup" key={count}>
          <svg viewBox="0 0 140 190" className="fl-cup-svg">
            <defs>
              <clipPath id="fl-cup-clip">
                <path d="M14 34 L126 34 L112 184 L28 184 Z" />
              </clipPath>
            </defs>
            <g clipPath="url(#fl-cup-clip)">
              <rect x="0" y={184 - 24 - count * 21} width="140" height="200" fill="#d9a66b" className="fl-tea" />
              <rect x="0" y={184 - 24 - count * 21} width="140" height="8" fill="#e8c08f" />
            </g>
            <path d="M14 34 L126 34 L112 184 L28 184 Z" fill="rgba(255,255,255,0.18)" stroke="#241d15" strokeWidth="5" strokeLinejoin="round" />
            <path d="M8 34 Q70 6 132 34 Z" fill="#f7f1e3" stroke="#241d15" strokeWidth="5" strokeLinejoin="round" />
            <rect x="30" y="92" width="80" height="34" rx="8" fill="#f7f1e3" stroke="#241d15" strokeWidth="4" />
            <text x="70" y="116" textAnchor="middle" fontSize="20" fontWeight="900" fill="#c8412e" fontFamily="'Noto Sans TC', 'PingFang TC', sans-serif">
              珍珠奶茶
            </text>
          </svg>
          {full && <span className="fl-straw" />}
          <div className="fl-pearls">
            {Array.from({ length: count }, (_, i) => (
              <span key={i} className="fl-pearl" style={v({ "--col": i % 3, "--row": Math.floor(i / 3), "--r": `${((i * 47) % 40) - 20}deg` })}>
                {hanzi[i % hanzi.length]}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="fl-taps">
        {Array.from({ length: PEARLS }, (_, i) => (
          <span key={i} className={i < count ? "is-on" : ""} />
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ boss fight

const HITS = 7;

/** Boss: tap to hit the weak tone. It wobbles, it loses HP, it survives. For now. */
export function BossFight({ tone, pct, done, onDone, register }: { tone: Tone; pct: number; done: boolean; onDone: () => void; register: Register }) {
  const startHp = Math.max(8, 100 - pct);
  const [hits, setHits] = useState(done ? HITS : 0);
  const [pops, setPops] = useState<{ id: number; text: string; x: number; y: number }[]>([]);
  useAct(register, () => {
    if (hits >= HITS) return;
    const next = hits + 1;
    setHits(next);
    pop(0.5 + (next % 3) * 0.1);
    const id = next;
    setPops((p) => [...p.slice(-4), { id, text: copy.bossHit[(next - 1) % copy.bossHit.length], x: 30 + ((next * 37) % 50), y: 10 + ((next * 23) % 40) }]);
    if (navigator.vibrate) navigator.vibrate(18);
    if (next === HITS) window.setTimeout(onDone, 900);
  });
  // Each hit takes a bite; the last bites get smaller. It never reaches zero: that's 2027's job.
  const hp = startHp * (1 - 0.55 * (1 - Math.pow(0.72, hits)));
  const over = hits >= HITS;
  return (
    <div className="fl-stage fl-stage--boss" aria-hidden="true">
      <p className={`fl-prompt fl-prompt--boss${over ? " is-done" : ""}`}>{over ? copy.bossDone : copy.bossPrompt}</p>
      <div className="fl-hp fl-hp--boss">
        <span className="fl-hp-label">BOSS</span>
        <span className="fl-hp-track">
          <span className="fl-hp-fill" style={v({ "--p": `${hp}%` })} />
        </span>
      </div>
      <div className={`fl-boss-monster${hits ? " is-hit" : ""}`} key={`m${hits}`} style={v({ "--tone": TONE_LINE_COLOR[tone] })}>
        <svg viewBox="0 0 200 200" className="fl-boss-body">
          <path d="M100 12c52 0 86 36 86 86 0 46-22 78-36 90H50C36 176 14 144 14 98 14 48 48 12 100 12z" className="fl-boss-blob" />
          <g transform="translate(40 92)">
            <path d={TONE_PATHS[tone]} className="fl-boss-mark" />
          </g>
          <g className="fl-boss-eyes">
            <ellipse cx="74" cy="72" rx="15" ry="17" fill="#fff" />
            <ellipse cx="126" cy="72" rx="15" ry="17" fill="#fff" />
            <circle cx="78" cy="76" r="7" fill="#241d15" />
            <circle cx="122" cy="76" r="7" fill="#241d15" />
            <path d="M54 50l36 12M146 50l-36 12" stroke="#241d15" strokeWidth="8" strokeLinecap="round" />
          </g>
          <path d="M80 168l8-12 8 12 8-12 8 12 8-12 8 12" stroke="#fff" strokeWidth="5" fill="none" strokeLinejoin="round" />
        </svg>
      </div>
      <span className="fl-boss-pip">
        <span key={`p${hits}`} className={hits ? "fl-boss-dash" : ""}>
          <Bird id="pip" />
        </span>
      </span>
      {pops.map((p) => (
        <span key={p.id} className="fl-dmg" style={v({ "--x": `${p.x}%`, "--y": `${p.y}%` })}>
          {p.text}
        </span>
      ))}
      {hits > 0 && <span className="fl-boss-flash" key={`f${hits}`} />}
    </div>
  );
}

// ------------------------------------------------------------------ red envelope

/** Most improved: a red envelope (紅包). Tap: it opens, the points slide out, coins fly. */
export function RedEnvelope({ delta, done, onDone, register }: { delta: number; done: boolean; onDone: () => void; register: Register }) {
  const [open, setOpen] = useState(done);
  useAct(register, () => {
    if (open) return;
    setOpen(true);
    pop(1.3);
    window.setTimeout(() => pop(1.6), 180);
    window.setTimeout(onDone, 1400);
  });
  return (
    <div className="fl-stage fl-stage--envelope" aria-hidden="true">
      {!open && <p className="fl-prompt">{copy.envelopePrompt}</p>}
      <div className={`fl-envelope${open ? " is-open" : ""}`}>
        <div className="fl-envelope-card">
          <strong>{copy.envelopeInside(delta)}</strong>
          <span>{copy.envelopeUnit}</span>
        </div>
        <div className="fl-envelope-back" />
        <div className="fl-envelope-front">
          <span className="fl-envelope-fu">福</span>
        </div>
        <div className="fl-envelope-flap" />
      </div>
      {open && (
        <div className="fl-coins">
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i} style={v({ "--a": `${-170 + i * 12}deg`, "--d": `${(i % 4) * 40}ms`, "--dist": `${110 + ((i * 29) % 70)}px` })} />
          ))}
        </div>
      )}
      <span className={`fl-envelope-bird${open ? " is-open" : ""}`}>
        <Bird id="lu_rou_fan" />
      </span>
    </div>
  );
}

// ------------------------------------------------------------------ sky lantern

const BLESSINGS = ["平安", "快樂", "加油", "順利", "福", "健康", "2027", "好運"];

/** Pingxi: pick a wish, tap, and it flies up with everyone else's. */
export function LanternWish({
  wishes,
  wish,
  onWish,
  done,
  onDone,
  register,
}: {
  wishes: readonly string[];
  wish: string | null;
  onWish: (w: string) => void;
  done: boolean;
  onDone: () => void;
  register: Register;
}) {
  const [flying, setFlying] = useState(done);
  useAct(register, () => {
    if (!wish || flying) return;
    setFlying(true);
    pop(0.7);
    window.setTimeout(() => pop(1.1), 300);
    window.setTimeout(onDone, 1500);
  });
  return (
    <div className="fl-stage fl-stage--lantern" aria-hidden={wish ? "true" : undefined}>
      {!wish && (
        <div className="fl-wishes">
          {wishes.map((w, i) => (
            <button key={w} type="button" className="fl-wish" style={v({ "--d": `${500 + i * 110}ms` })} onClick={() => onWish(w)}>
              {w}
            </button>
          ))}
        </div>
      )}
      {wish && !flying && <p className="fl-prompt">{copy.lanternRelease}</p>}
      {flying && <p className="fl-prompt is-done">{copy.lanternDone}</p>}
      {wish && <SkyLantern text={wish} className={`fl-my-lantern${flying ? " is-flying" : ""}`} />}
      {flying && (
        <div className="fl-lantern-sky">
          {Array.from({ length: 16 }, (_, i) => (
            <SkyLantern
              key={i}
              text={BLESSINGS[i % BLESSINGS.length]}
              className="fl-other-lantern"
              style={v({ "--x": `${(i * 37) % 92}%`, "--d": `${(i * 230) % 2600}ms`, "--s": `${0.45 + ((i * 13) % 5) / 10}`, "--dur": `${6 + (i % 4)}s` })}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ fireworks

const FW_COLORS = ["#ffd35a", "#ff6b5a", "#5ad1b0", "#f7f1e3", "#ff9fd0", "#8ec5ff"];

/** New Year's Eve over 101: a show on its own, and one more burst where you tap. */
export function Fireworks({ register, auto = true }: { register?: Register; auto?: boolean }) {
  const [bursts, setBursts] = useState<{ id: number; x: number; y: number; c: string }[]>([]);
  const next = useRef(0);
  const host = useRef<HTMLDivElement>(null);
  const fire = (x: number, y: number) => {
    const id = ++next.current;
    setBursts((b) => [...b.slice(-7), { id, x, y, c: FW_COLORS[id % FW_COLORS.length] }]);
  };
  useAct(register ?? NOOP, (x, y) => {
    fire(x * 100, y * 100);
    pop(1.5 + Math.random() * 0.4);
  });
  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(() => {
      if (host.current?.closest(".is-paused")) return;
      fire(12 + Math.random() * 76, 30 + Math.random() * 30);
    }, 900);
    return () => window.clearInterval(id);
  }, [auto]);
  return (
    <div className="fl-fireworks" ref={host} aria-hidden="true">
      {bursts.map((b) => (
        <span key={b.id} className="fl-burst-fw" style={v({ "--x": `${b.x}%`, "--y": `${b.y}%`, "--c": b.c })}>
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i} style={v({ "--a": `${i * (360 / 14)}deg` })} />
          ))}
        </span>
      ))}
    </div>
  );
}
