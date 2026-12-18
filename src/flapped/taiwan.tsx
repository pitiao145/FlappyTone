/**
 * Taiwan, drawn in the reels' style (video/src: flat vector, thick ink
 * outlines, the brand palette): Taipei 101, scooters, the High Speed Rail, a
 * temple roof, night-market stalls, lanterns, Turtle Island, Alishan's sea of
 * clouds. Pure SVG/DOM + CSS keyframes (flapped.css "Taiwan"), no state.
 * All hanzi Traditional (hard rule 9).
 */
import type { CSSProperties, ReactNode } from "react";
import { Bird, CAST, type BirdId } from "./stage.tsx";

export const INK = "#241d15";
export const PAPER = "#f7f1e3";
export const RED = "#c8412e";
export const GOLD = "#e0a63a";
export const TEAL = "#1c7a63";
export const ORANGE = "#e9762b";

const v = (o: Record<string, string | number>) => o as CSSProperties;
const S = { stroke: INK, strokeWidth: 3, strokeLinejoin: "round", strokeLinecap: "round" } as const;

function Stage({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`fl-stage ${className}`} aria-hidden="true">
      {children}
    </div>
  );
}

/** "📍 Raohe Night Market, Taipei": a sticker under the bars. */
export function PlaceTag({ text }: { text: string }) {
  return (
    <span className="fl-place" aria-hidden="true">
      <span className="fl-place-pin">📍</span>
      {text}
    </span>
  );
}

// ------------------------------------------------------------------ props

/** Taipei 101: base, eight flared blocks, crown, spire. viewBox 100×400. */
export function Taipei101({ lit = false, className = "" }: { lit?: boolean; className?: string }) {
  const body = lit ? "#2f3a63" : "#9fb3c8";
  const glow = lit ? "#ffd35a" : "#e8f1f7";
  return (
    <svg viewBox="0 0 100 400" className={`fl-101 ${className}`} aria-hidden="true">
      <path d="M50 2 L50 44" {...S} strokeWidth={4} />
      <rect x="40" y="44" width="20" height="30" fill={body} {...S} />
      {Array.from({ length: 8 }, (_, i) => {
        const y = 74 + i * 32;
        return (
          <g key={i}>
            <path d={`M24 ${y} L76 ${y} L68 ${y + 32} L32 ${y + 32} Z`} fill={body} {...S} />
            <path d={`M33 ${y + 12} L67 ${y + 12} M35 ${y + 22} L65 ${y + 22}`} stroke={glow} strokeWidth={3} opacity={lit ? 0.95 : 0.7} />
          </g>
        );
      })}
      <path d="M30 330 L70 330 L80 400 L20 400 Z" fill={body} {...S} />
      <path d="M38 350 L62 350 M36 370 L64 370" stroke={glow} strokeWidth={3} opacity={lit ? 0.95 : 0.7} />
      {lit && <circle cx="50" cy="4" r="4" fill="#ff5a4a" className="fl-101-tip" />}
    </svg>
  );
}

/** A city skyline with 101 in it. Stretches across its box, anchored at the bottom. */
export function Skyline({ lit = false }: { lit?: boolean }) {
  const fill = lit ? "#1f2748" : "#b9c9d8";
  const win = lit ? "#ffd35a" : "#eef5fa";
  const blocks = [
    [0, 120, 46],
    [40, 90, 38],
    [74, 140, 52],
    [122, 70, 30],
    [238, 110, 44],
    [278, 80, 36],
    [310, 130, 50],
    [356, 95, 44],
  ];
  return (
    <div className="fl-skyline" aria-hidden="true">
      <svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMax slice">
        {blocks.map(([x, h, w], i) => (
          <g key={i}>
            <rect x={x} y={220 - h} width={w} height={h} fill={fill} {...S} />
            {Array.from({ length: Math.floor(h / 22) }, (_, r) => (
              <rect key={r} x={x + 8} y={220 - h + 10 + r * 22} width={w - 16} height={7} rx={2} fill={win} opacity={(i + r) % 3 ? 0.85 : 0.35} />
            ))}
          </g>
        ))}
      </svg>
      <Taipei101 lit={lit} className="fl-skyline-101" />
    </div>
  );
}

/** Round red lantern with a gold character. viewBox 60×86. */
export function RedLantern({ char = "福", lit = true, className = "", style }: { char?: string; lit?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 60 86" className={`fl-red-lantern${lit ? " is-lit" : ""} ${className}`} style={style} aria-hidden="true">
      <path d="M30 0 L30 8" {...S} />
      <rect x="18" y="8" width="24" height="7" rx="2" fill={GOLD} {...S} />
      <ellipse cx="30" cy="38" rx="27" ry="24" fill={lit ? RED : "#7d3a2f"} {...S} />
      <path d="M30 14 Q12 38 30 62 M30 14 Q48 38 30 62" fill="none" stroke={INK} strokeWidth={2} opacity={0.5} />
      <text x="30" y="46" textAnchor="middle" fontSize="22" fontWeight="900" fill={lit ? "#ffe08a" : "#c9a36a"} fontFamily="'Noto Sans TC', 'PingFang TC', sans-serif">
        {char}
      </text>
      <rect x="18" y="61" width="24" height="7" rx="2" fill={GOLD} {...S} />
      <path d="M24 68 L22 84 M30 68 L30 86 M36 68 L38 84" stroke={GOLD} strokeWidth={3} strokeLinecap="round" />
    </svg>
  );
}

/** A paper sky lantern (天燈) with text on it. */
export function SkyLantern({ text, className = "", style }: { text: string; className?: string; style?: CSSProperties }) {
  return (
    <span className={`fl-sky-lantern ${className}`} style={style} aria-hidden="true">
      <span className="fl-sky-lantern-paper">
        <span className="fl-sky-lantern-text">{text}</span>
      </span>
      <span className="fl-sky-lantern-flame" />
    </span>
  );
}

/** A scooter (機車) with one of the cast riding it, helmet on. */
export function Scooter({ rider, color = RED }: { rider: BirdId; color?: string }) {
  return (
    <span className="fl-scooter" aria-hidden="true">
      <span className="fl-scooter-rider">
        <Bird id={rider} />
        <span className="fl-helmet" style={v({ "--c": color })} />
      </span>
      <svg viewBox="0 0 120 70" className="fl-scooter-body">
        <path d="M22 44 L74 44 L84 22 L96 22" fill="none" {...S} strokeWidth={5} />
        <path d="M14 46 Q16 30 40 32 L70 34 Q78 34 80 46 Z" fill={color} {...S} />
        <path d="M86 18 L92 50" {...S} strokeWidth={5} />
        <rect x="88" y="12" width="16" height="7" rx="3" fill={INK} />
        <circle cx="25" cy="54" r="12" fill={INK} />
        <circle cx="25" cy="54" r="5" fill={PAPER} />
        <circle cx="95" cy="54" r="12" fill={INK} />
        <circle cx="95" cy="54" r="5" fill={PAPER} />
        <circle cx="104" cy="28" r="4" fill="#ffd35a" {...S} strokeWidth={2} />
      </svg>
    </span>
  );
}

/** Swallowtail temple roof (燕尾脊), red tiles, a pearl on top. viewBox 400×150. */
export function TempleRoof() {
  return (
    <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMax meet" className="fl-temple" aria-hidden="true">
      <path d="M60 64 L340 64 L392 128 L8 128 Z" fill={RED} {...S} />
      {Array.from({ length: 16 }, (_, i) => (
        <path key={i} d={`M${72 + i * 17} 66 L${30 + i * 22.6} 126`} stroke="#9c2e20" strokeWidth={3} />
      ))}
      <rect x="40" y="126" width="320" height="24" fill={TEAL} {...S} />
      <path d="M52 52 L348 52 L340 66 L60 66 Z" fill={TEAL} {...S} />
      <path d="M60 58 Q24 58 12 22 Q24 34 40 40" fill={TEAL} {...S} />
      <path d="M340 58 Q376 58 388 22 Q376 34 360 40" fill={TEAL} {...S} />
      <circle cx="200" cy="40" r="11" fill={GOLD} {...S} className="fl-temple-pearl" />
      <path d="M176 50 Q160 30 150 42 M224 50 Q240 30 250 42" fill="none" stroke={GOLD} strokeWidth={5} strokeLinecap="round" />
    </svg>
  );
}

/** One night-market stall with a hanzi sign. */
function Stall({ sign, color, x }: { sign: string; color: string; x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <rect x="4" y="74" width="92" height="76" fill="#3b3354" {...S} />
      <rect x="10" y="20" width="80" height="34" rx="6" fill={color} {...S} />
      <text x="50" y="45" textAnchor="middle" fontSize="22" fontWeight="900" fill={PAPER} fontFamily="'Noto Sans TC', 'PingFang TC', sans-serif">
        {sign}
      </text>
      {Array.from({ length: 5 }, (_, i) => (
        <path key={i} d={`M${i * 20} 56 L${i * 20 + 20} 56 L${i * 20 + 20} 70 Q${i * 20 + 10} 82 ${i * 20} 70 Z`} fill={i % 2 ? PAPER : color} {...S} strokeWidth={2} />
      ))}
      <rect x="0" y="116" width="100" height="12" fill={GOLD} {...S} />
      <path d="M30 112 q-6 -12 0 -24 M50 112 q-6 -12 0 -24 M70 112 q-6 -12 0 -24" stroke={PAPER} strokeWidth={3} fill="none" opacity={0.7} className="fl-stall-steam" />
    </g>
  );
}

/** A row of night-market stalls, one per cast member's food. viewBox 400×150. */
export function NightMarket() {
  return (
    <div className="fl-market" aria-hidden="true">
      <svg viewBox="0 0 400 150" preserveAspectRatio="xMidYMax slice">
        <Stall sign="雞排" color={RED} x={0} />
        <Stall sign="珍奶" color={TEAL} x={100} />
        <Stall sign="滷肉飯" color="#3b6fa0" x={200} />
        <Stall sign="小籠包" color={ORANGE} x={300} />
      </svg>
      <LanternString count={9} className="fl-market-lanterns" />
    </div>
  );
}

/** A sagging string of small red lanterns, swinging. */
export function LanternString({ count, lit, className = "" }: { count: number; lit?: (i: number) => boolean; className?: string }) {
  return (
    <div className={`fl-lantern-string ${className}`} aria-hidden="true">
      <svg viewBox="0 0 100 20" preserveAspectRatio="none" className="fl-lantern-wire">
        <path d="M0 2 Q50 22 100 2" fill="none" stroke={INK} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </svg>
      {Array.from({ length: count }, (_, i) => {
        const t = (i + 0.5) / count;
        const sag = Math.sin(t * Math.PI) * 18;
        return <RedLantern key={i} lit={lit ? lit(i) : true} className="fl-string-lantern" style={v({ "--x": `${t * 100}%`, "--sag": `${sag}px`, "--i": i })} />;
      })}
    </div>
  );
}

/** Turtle Island (龜山島), off Toucheng: head to the left, shell to the right. */
export function TurtleIsland() {
  return (
    <svg viewBox="0 0 200 64" className="fl-turtle" aria-hidden="true">
      <path d="M0 62 Q14 60 22 52 Q30 40 38 50 Q46 58 60 54 Q86 8 128 10 Q172 14 194 62 Z" fill="#4f7d78" {...S} />
      <path d="M0 62 L200 62" stroke={INK} strokeWidth={3} />
    </svg>
  );
}

/** Alishan's sea of clouds, with the sun rising out of it. */
export function SeaOfClouds() {
  return (
    <div className="fl-clouds" aria-hidden="true">
      <span className="fl-clouds-sun" />
      <svg viewBox="0 0 400 200" preserveAspectRatio="xMidYMax slice">
        <path d="M0 120 L60 60 L110 100 L170 40 L240 110 L300 56 L360 96 L400 70 L400 200 L0 200 Z" fill="#6c7fa8" {...S} />
        <path d="M0 150 L80 96 L150 140 L230 90 L310 146 L400 104 L400 200 L0 200 Z" fill="#4c5d86" {...S} />
      </svg>
      <div className="fl-cloud-sea">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} style={v({ "--i": i })} />
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ scenes

/** Runs: the Taipei Bridge scooter waterfall, the cast riding to work. */
export function ScooterStage() {
  const lanes: { rider: BirdId; color: string; lane: number; d: number }[] = [
    { rider: "pip", color: RED, lane: 0, d: 0 },
    { rider: "boba", color: TEAL, lane: 1, d: 0.5 },
    { rider: "ji_pai", color: "#3b6fa0", lane: 2, d: 0.2 },
    { rider: "lu_rou_fan", color: GOLD, lane: 0, d: 1.6 },
    { rider: "xiao_long_bao", color: ORANGE, lane: 1, d: 2.1 },
    { rider: "pip", color: "#7a5aa0", lane: 2, d: 1.9 },
    { rider: "boba", color: RED, lane: 0, d: 3.1 },
    { rider: "ji_pai", color: TEAL, lane: 2, d: 3.5 },
  ];
  return (
    <Stage className="fl-stage--scooters">
      <div className="fl-road" />
      {lanes.map((l, i) => (
        <span key={i} className="fl-lane" style={v({ "--lane": l.lane, "--d": `${l.d}s`, "--s": `${3.4 + l.lane * 0.5}s` })}>
          <Scooter rider={l.rider} color={l.color} />
        </span>
      ))}
    </Stage>
  );
}

/** Gates: the High Speed Rail shoots through, the cast at the windows. */
export function TrainStage() {
  const riders: BirdId[] = ["pip", "boba", "ji_pai", "lu_rou_fan", "xiao_long_bao"];
  return (
    <Stage className="fl-stage--train">
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className="fl-streak" style={v({ "--y": `${8 + ((i * 37) % 80)}%`, "--d": `${(i * 170) % 900}ms`, "--l": `${60 + ((i * 41) % 120)}px` })} />
      ))}
      <div className="fl-train">
        <svg viewBox="0 0 700 90" className="fl-train-body">
          <path d="M0 12 L560 12 Q640 14 696 70 L696 82 L0 82 Z" fill={PAPER} {...S} strokeWidth={4} />
          <path d="M0 58 L630 58 L652 66 L0 66 Z" fill={ORANGE} />
          <path d="M0 68 L660 68" stroke={INK} strokeWidth={3} />
          <path d="M600 24 Q640 30 668 52 L600 52 Z" fill="#2f3a63" {...S} />
          {Array.from({ length: 5 }, (_, i) => (
            <rect key={i} x={40 + i * 108} y={24} width={78} height={28} rx={8} fill="#a9d6ef" {...S} />
          ))}
          <path d="M0 82 L696 82" stroke={INK} strokeWidth={6} />
        </svg>
        {riders.map((r, i) => (
          <span key={r} className="fl-train-rider" style={v({ "--x": `${(46 + i * 108) / 7}%`, "--i": i })}>
            <Bird id={r} />
          </span>
        ))}
      </div>
      <div className="fl-rail" />
    </Stage>
  );
}

/** Streak: the cast on a temple ridge, doing the wave. */
export function TempleWave({ days }: { days: number }) {
  const n = Math.max(1, Math.min(days, 7));
  const cast: BirdId[] = CAST as BirdId[];
  return (
    <Stage className="fl-stage--temple">
      <div className="fl-temple-wrap">
        <div className="fl-wave fl-wave--roof">
          {Array.from({ length: n }, (_, i) => (
            <span key={i} className="fl-wave-bird" style={v({ "--i": i })}>
              {i === n - 1 && <span className="fl-wave-fire">🔥</span>}
              <Bird id={cast[i % cast.length]} />
            </span>
          ))}
        </div>
        <TempleRoof />
      </div>
      <div className="fl-incense">
        {[0, 1, 2].map((i) => (
          <span key={i} style={v({ "--i": i })} />
        ))}
      </div>
    </Stage>
  );
}

/** The note's backdrop: the sea off Toucheng with Turtle Island on it. */
export function TouchengStage() {
  return (
    <Stage className="fl-stage--toucheng">
      <div className="fl-sea">
        <TurtleIsland />
        <span className="fl-wave-line" />
        <span className="fl-wave-line fl-wave-line--2" />
      </div>
    </Stage>
  );
}

/** The time-of-day sky, Taiwan edition. */
export function TaiwanSky({ period }: { period: "morning" | "afternoon" | "evening" | "night" }) {
  if (period === "morning") return <SeaOfClouds />;
  if (period === "evening") return <NightMarket />;
  return <Skyline lit={period === "night"} />;
}

/** A night sky with twinkling stars, behind everything on the slide. */
export function NightSky({ children }: { children?: ReactNode }) {
  return (
    <div className="fl-skyfill fl-skyfill--night" aria-hidden="true">
      {Array.from({ length: 30 }, (_, i) => (
        <span key={i} className="fl-star" style={v({ "--x": `${(i * 41) % 100}%`, "--y": `${(i * 23) % 60}%`, "--d": `${(i * 190) % 2000}ms` })} />
      ))}
      {children}
    </div>
  );
}
