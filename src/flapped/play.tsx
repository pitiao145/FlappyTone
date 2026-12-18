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
import { garbageTruckTune, pop, stopTune } from "./sound.ts";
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

// ------------------------------------------------------------------ garbage truck

/** Where each bag waits on the curb, in % of the stage: [left, bottom]. */
const BAG_SPOTS: [number, number][] = [
  [62, 4],
  [81, 4],
  [63, 21],
  [81, 21],
];
/** The truck's hopper, same units. */
const HOPPER: [number, number] = [55, 22];

/** A Taiwanese apartment block's front: iron window grilles, AC units, laundry. */
function Apartments() {
  const blocks: [number, number, number, string][] = [
    [0, 150, 96, "#c9b79c"],
    [96, 120, 80, "#a9bcb8"],
    [176, 170, 104, "#d8c3a5"],
    [280, 135, 120, "#b7a99a"],
  ];
  return (
    <svg viewBox="0 0 400 180" preserveAspectRatio="xMidYMax slice" className="fl-apartments">
      {blocks.map(([x, h, w, c], b) => (
        <g key={b}>
          <rect x={x} y={180 - h} width={w} height={h} fill={c} stroke="#241d15" strokeWidth="3" />
          <rect x={x} y={180 - h - 8} width={w} height="10" fill={b % 2 ? "#3b6fa0" : "#c8412e"} stroke="#241d15" strokeWidth="3" />
          {Array.from({ length: Math.floor((h - 30) / 34) }, (_, r) =>
            Array.from({ length: Math.floor(w / 44) }, (_, col) => {
              const wx = x + 10 + col * 44;
              const wy = 180 - h + 14 + r * 34;
              const lit = (b + r * 3 + col) % 3 !== 0;
              return (
                <g key={`${r}-${col}`}>
                  <rect x={wx} y={wy} width="26" height="20" fill={lit ? "#ffd979" : "#4a4f63"} stroke="#241d15" strokeWidth="2" />
                  <path d={`M${wx + 6} ${wy} V${wy + 20} M${wx + 13} ${wy} V${wy + 20} M${wx + 20} ${wy} V${wy + 20}`} stroke="#241d15" strokeWidth="1.5" />
                  {(r + col + b) % 2 === 0 && <rect x={wx + 28} y={wy + 8} width="11" height="9" fill="#f7f1e3" stroke="#241d15" strokeWidth="1.5" />}
                </g>
              );
            }),
          )}
        </g>
      ))}
      <path d="M190 52 Q230 60 270 52" fill="none" stroke="#241d15" strokeWidth="1.5" />
      {[
        [200, "#c8412e"],
        [216, "#3b6fa0"],
        [232, "#f2c230"],
        [250, "#1c7a63"],
      ].map(([x, c]) => (
        <rect key={x as number} x={x as number} y={56} width="10" height="14" fill={c as string} stroke="#241d15" strokeWidth="1.5" className="fl-laundry" />
      ))}
    </svg>
  );
}

/**
 * Leave it in 2026: Taiwan's garbage truck rolls up playing Für Elise. Each tap
 * throws one bad habit in; the last one and it drives off, still playing.
 */
export function GarbageTruck({ bags, sign, done, onDone, register }: { bags: readonly string[]; sign: string; done: boolean; onDone: () => void; register: Register }) {
  const [thrown, setThrown] = useState(done ? bags.length : 0);
  const [leaving, setLeaving] = useState(done);
  useEffect(() => {
    if (!done) garbageTruckTune();
    return () => stopTune();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useAct(register, () => {
    if (thrown >= bags.length) return;
    const next = thrown + 1;
    setThrown(next);
    pop(0.6 + next * 0.1);
    window.setTimeout(() => pop(0.45), 520);
    if (next === bags.length) {
      window.setTimeout(() => {
        setLeaving(true);
        garbageTruckTune();
      }, 800);
      window.setTimeout(onDone, 2200);
    }
  });
  return (
    <div className="fl-stage fl-stage--trash" aria-hidden="true">
      <p className={`fl-prompt${leaving ? " is-done" : ""}`}>{leaving ? copy.trashDone : copy.trashPrompt}</p>
      <Apartments />
      <div className="fl-street">
        <span className="fl-lamp" />
      </div>
      <div className={`fl-truck${leaving ? " is-leaving" : ""}`}>
        <div className="fl-truck-notes">
          {["♪", "♫", "♪", "♬"].map((n, i) => (
            <span key={i} style={v({ "--i": i })}>
              {n}
            </span>
          ))}
        </div>
        <span className="fl-truck-rider">
          <Bird id="pip" />
        </span>
        <div className="fl-truck-chomp" key={thrown}>
          <svg viewBox="0 0 300 150" className="fl-truck-svg">
            <rect x="122" y="6" width="34" height="16" rx="4" fill="#f7f1e3" stroke="#241d15" strokeWidth="4" />
            <path d="M80 30 L262 30 Q284 30 290 52 L296 112 L80 112 Z" fill="#f2c230" stroke="#241d15" strokeWidth="5" strokeLinejoin="round" />
            <path d="M80 92 L296 92" stroke="#1c7a63" strokeWidth="10" />
            <rect x="110" y="44" width="110" height="34" rx="6" fill="#f7f1e3" stroke="#241d15" strokeWidth="4" />
            <text x="165" y="70" textAnchor="middle" fontSize="24" fontWeight="900" fill="#1c7a63" fontFamily="'PingFang TC', 'Noto Sans TC', sans-serif">
              {sign}
            </text>
            <path d="M246 40 L286 46 L292 94 L246 94 Z" fill="#3a2e22" stroke="#241d15" strokeWidth="4" strokeLinejoin="round" />
            <path d="M8 112 L8 66 Q10 44 32 42 L80 42 L80 112 Z" fill="#f2c230" stroke="#241d15" strokeWidth="5" strokeLinejoin="round" />
            <path d="M16 68 Q18 54 32 52 L66 52 L66 74 L16 74 Z" fill="#a9d6ef" stroke="#241d15" strokeWidth="4" strokeLinejoin="round" />
            <rect x="0" y="100" width="300" height="16" rx="6" fill="#5b5146" stroke="#241d15" strokeWidth="4" />
            {[48, 210, 262].map((x) => (
              <g key={x}>
                <circle cx={x} cy="122" r="20" fill="#241d15" />
                <circle cx={x} cy="122" r="8" fill="#c9c1b0" className="fl-hubcap" />
              </g>
            ))}
            <circle cx="6" cy="94" r="5" fill="#ffd35a" stroke="#241d15" strokeWidth="2" />
          </svg>
        </div>
      </div>
      {bags.map((b, i) => {
        const [left, bottom] = BAG_SPOTS[i % BAG_SPOTS.length];
        return (
          <span
            key={b}
            className={`fl-bag${i < thrown ? " is-thrown" : ""}`}
            style={v({
              "--left": `${left}%`,
              "--bottom": `${bottom}%`,
              "--dx": `${HOPPER[0] - left}cqw`,
              "--dy": `${(bottom - HOPPER[1]) * 0.55}cqh`,
              "--i": i,
            })}
          >
            <span className="fl-bag-arc">
              <span className="fl-bag-body">
                <span className="fl-bag-label">{b}</span>
              </span>
            </span>
          </span>
        );
      })}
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
