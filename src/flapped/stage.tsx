/**
 * The Flapped cast (brief 64): Pip and the four roster birds
 * (docs/bird-design/roster), each slide its own little scene. Pure DOM +
 * CSS keyframes (flapped.css "Stage"), so a running slide costs React
 * nothing, and the hold/pause button freezes it with animation-play-state.
 */
import type { CSSProperties, ReactNode } from "react";
import type { Tone } from "../game/gates.ts";
import { TONE_PATHS } from "../ui/toneIcons.tsx";
import { TONE_LINE_COLOR } from "../ui/toneColors.ts";
import type { DayPeriod } from "./stats.ts";

export type BirdId = "pip" | "boba" | "ji_pai" | "lu_rou_fan" | "xiao_long_bao";

const SRC: Record<BirdId, string> = {
  pip: "/Bird-hor-no-halo.png",
  boba: "/lp/birds/boba.webp",
  ji_pai: "/lp/birds/ji_pai.webp",
  lu_rou_fan: "/lp/birds/lu_rou_fan.webp",
  xiao_long_bao: "/lp/birds/xiao_long_bao.webp",
};

/** Who holds which tone's sign on the guess slide. */
export const TONE_BIRD: Record<Tone, BirdId> = { 1: "boba", 2: "ji_pai", 3: "lu_rou_fan", 4: "xiao_long_bao" };

export const CAST: readonly BirdId[] = ["pip", "boba", "ji_pai", "lu_rou_fan", "xiao_long_bao"];

const v = (o: Record<string, string | number>) => o as CSSProperties;

export function Bird({ id, className = "", style }: { id: BirdId; className?: string; style?: CSSProperties }) {
  return <img src={SRC[id]} alt="" className={`fl-bird fl-bird--${id} ${className}`} style={style} draggable={false} />;
}

function Stage({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`fl-stage ${className}`} aria-hidden="true">
      {children}
    </div>
  );
}

/** Intro: the cast pops up in a row under the title. */
export function CastRow({ delay = 1500 }: { delay?: number }) {
  return (
    <div className="fl-cast" aria-hidden="true">
      {CAST.map((id, i) => (
        <span key={id} className="fl-cast-slot" style={v({ "--d": `${delay + i * 140}ms` })}>
          <Bird id={id} />
        </span>
      ))}
    </div>
  );
}

/** Runs: the whole flock flies by in a V, again and again. */
export function FlockStage() {
  const spots = [
    { id: "pip", x: 0, y: 40 },
    { id: "boba", x: -70, y: 0 },
    { id: "ji_pai", x: -70, y: 80 },
    { id: "lu_rou_fan", x: -140, y: -40 },
    { id: "xiao_long_bao", x: -140, y: 120 },
  ] as const;
  return (
    <Stage className="fl-stage--flock">
      {[0, 1].map((wave) => (
        <div key={wave} className="fl-flock" style={v({ "--w": `${wave * 2.4}s` })}>
          {spots.map((s, i) => (
            <span key={s.id} className="fl-flock-bird" style={v({ "--x": `${s.x}px`, "--y": `${s.y}px`, "--i": i })}>
              <Bird id={s.id} />
            </span>
          ))}
        </div>
      ))}
    </Stage>
  );
}

/** Gates: warp speed. */
export function SpeedLines() {
  return (
    <Stage className="fl-stage--speed">
      {Array.from({ length: 14 }, (_, i) => (
        <span key={i} className="fl-streak" style={v({ "--y": `${(i * 53) % 100}%`, "--d": `${(i * 170) % 900}ms`, "--l": `${60 + ((i * 37) % 120)}px` })} />
      ))}
    </Stage>
  );
}

/** Words: Xiao Long Bao in a steamer, hanzi rising like steam. */
export function SteamerStage({ hanzi }: { hanzi: string[] }) {
  return (
    <Stage className="fl-stage--steamer">
      <div className="fl-steamer">
        <div className="fl-steam">
          {hanzi.map((h, i) => (
            <span key={h + i} style={v({ "--d": `${400 + i * 420}ms`, "--x": `${((i * 47) % 140) - 70}px`, "--r": `${((i * 29) % 30) - 15}deg` })}>
              {h}
            </span>
          ))}
        </div>
        <Bird id="xiao_long_bao" className="fl-steamer-bird" />
        <div className="fl-basket">
          <span />
        </div>
      </div>
    </Stage>
  );
}

/** Weekday: Boba hops along the week and lands on the favourite day. */
export function WeekHopper({ fav }: { fav: number }) {
  const hops = Math.max(1, fav);
  return (
    <span className="fl-hopper" style={v({ "--fav": fav, "--hops": hops, "--ms": `${hops * 380}ms` })}>
      <span className="fl-hopper-inner">
        <Bird id="boba" />
      </span>
    </span>
  );
}

/** Streak: a Mexican wave of the cast, one bird per day (up to 9). */
export function StreakWave({ days }: { days: number }) {
  const n = Math.max(1, Math.min(days, 9));
  return (
    <Stage className="fl-stage--wave">
      <div className="fl-wave">
        {Array.from({ length: n }, (_, i) => (
          <span key={i} className="fl-wave-bird" style={v({ "--i": i })}>
            {i === n - 1 && <span className="fl-wave-fire">🔥</span>}
            <Bird id={CAST[i % CAST.length]} />
          </span>
        ))}
      </div>
    </Stage>
  );
}

/** Boss fight: the weak tone as a giant, grumpy boss. Pip squares up. */
export function BossStage({ tone }: { tone: Tone }) {
  return (
    <Stage className="fl-stage--boss">
      <div className="fl-boss-monster" style={v({ "--tone": TONE_LINE_COLOR[tone] })}>
        <svg viewBox="0 0 200 200" className="fl-boss-body">
          <path d="M100 12c52 0 86 36 86 86 0 46-22 78-36 90H50C36 176 14 144 14 98 14 48 48 12 100 12z" className="fl-boss-blob" />
          <g transform="translate(40 92) scale(1)">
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
        <span className="fl-boss-bang">!</span>
        <Bird id="pip" />
      </span>
      <span className="fl-boss-flash" />
    </Stage>
  );
}

/** Most improved: Lu Rou Fan rockets up a meter from the old score to the new one. */
export function RocketStage({ from, to }: { from: number; to: number }) {
  return (
    <Stage className="fl-stage--rocket">
      <div className="fl-meter" style={v({ "--from": `${from}%`, "--to": `${to}%` })}>
        <span className="fl-meter-fill" />
        {[25, 50, 75].map((t) => (
          <span key={t} className="fl-meter-tick" style={v({ "--t": `${t}%` })}>
            {t}
          </span>
        ))}
        <span className="fl-rocket">
          <Bird id="lu_rou_fan" />
          <span className="fl-rocket-flame" />
        </span>
        <span className="fl-levelup">LEVEL UP!</span>
      </div>
    </Stage>
  );
}

/** Time of day: the whole sky turns, and the bird lives it. */
export function SkyStage({ period, scenery }: { period: DayPeriod; scenery?: ReactNode }) {
  return (
    <>
      <div className={`fl-skyfill fl-skyfill--${period}`} aria-hidden="true">
        {scenery}
        {period === "night" &&
          Array.from({ length: 24 }, (_, i) => (
            <span key={i} className="fl-star" style={v({ "--x": `${(i * 41) % 100}%`, "--y": `${(i * 23) % 55}%`, "--d": `${(i * 190) % 2000}ms` })} />
          ))}
        <span className={`fl-orb fl-orb--${period}`} />
      </div>
      <Stage className="fl-stage--sky">
        <span className={`fl-sky-bird fl-sky-bird--${period}`}>
          {period === "night" && (
            <span className="fl-zzz">
              <span>z</span>
              <span>z</span>
              <span>Z</span>
            </span>
          )}
          <Bird id={period === "night" ? "xiao_long_bao" : period === "morning" ? "ji_pai" : "boba"} />
        </span>
      </Stage>
    </>
  );
}

/** EarlyBird: an egg wobbles, cracks, and Pip hatches. */
export function HatchStage() {
  return (
    <Stage className="fl-stage--hatch">
      <div className="fl-egg">
        <span className="fl-egg-pip">
          <span className="fl-egg-cheer">
            <Bird id="pip" />
          </span>
        </span>
        <span className="fl-egg-top" />
        <span className="fl-egg-bottom" />
      </div>
      <div className="fl-shells">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} style={v({ "--a": `${-160 + i * 20}deg` })} />
        ))}
      </div>
    </Stage>
  );
}

/** The note: the cast peeks up from the bottom and waves. */
export function PeekStage() {
  return (
    <Stage className="fl-stage--peek">
      {CAST.map((id, i) => (
        <span key={id} className="fl-peek" style={v({ "--i": i, "--d": `${600 + i * 180}ms` })}>
          <Bird id={id} />
        </span>
      ))}
    </Stage>
  );
}

/** The end: a dance party and confetti. */
export function PartyStage({ confetti = true }: { confetti?: boolean }) {
  const colors = ["#1c7a63", "#c98a3c", "#3b6fa0", "#a3341f", "#f7f1e3"];
  return (
    <Stage className="fl-stage--party">
      {confetti && <div className="fl-confetti">
        {Array.from({ length: 36 }, (_, i) => (
          <span
            key={i}
            style={v({ "--x": `${(i * 29) % 100}%`, "--d": `${(i * 137) % 2400}ms`, "--c": colors[i % colors.length], "--r": `${(i * 53) % 360}deg`, "--s": `${2.4 + ((i * 7) % 10) / 6}s` })}
          />
        ))}
      </div>}
      <div className="fl-dance">
        {CAST.map((id, i) => (
          <span key={id} className="fl-dancer" style={v({ "--i": i })}>
            <Bird id={id} />
          </span>
        ))}
      </div>
    </Stage>
  );
}
