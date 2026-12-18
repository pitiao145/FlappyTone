/**
 * Brief 64: the "Your <year>, Flapped" entry card, in the story's own look
 * (Taipei at night, a red lantern, 101, a firework). Compact: on a phone it
 * fits the top row between the home logo and the bell. The whole card is the
 * button; no ×, it stays while the story is open so it can be rewatched.
 */
import "./FlappedBanner.css";

interface Props {
  year: number;
  /** In the app: opens the story. */
  onOpen?: () => void;
  /** On the landing page: a link to `/app?flapped` (the example when signed out). */
  href?: string;
  /** "pinned": the Play home's top row (absolute). "inline": in a screen's flow (Progress, landing). */
  variant?: "pinned" | "inline";
  /** The line shown when there is room. */
  sub?: string;
}

export function FlappedBanner({ year, onOpen, href, variant = "pinned", sub = "Your year in tones is here" }: Props) {
  const className = `flapped-banner flapped-banner--${variant}`;
  const label = `Your ${year}, Flapped: ${sub}`;
  const inner = (
    <>
      <span className="flapped-banner-sky" aria-hidden="true">
        <span className="flapped-banner-fw" />
        <svg className="flapped-banner-101" viewBox="0 0 100 400" preserveAspectRatio="xMidYMax meet">
          <path d="M50 0 L50 44 M40 44 H60 V74 H40 Z" stroke="#0b1029" strokeWidth="4" fill="#0b1029" />
          {Array.from({ length: 8 }, (_, i) => {
            const y = 74 + i * 32;
            return <path key={i} d={`M24 ${y} L76 ${y} L68 ${y + 32} L32 ${y + 32} Z`} fill="#0b1029" />;
          })}
          <path d="M30 330 L70 330 L80 400 L20 400 Z" fill="#0b1029" />
        </svg>
      </span>
      <svg className="flapped-banner-lantern" viewBox="0 0 60 86" aria-hidden="true">
        <path d="M30 0 V8" stroke="#241d15" strokeWidth="3" />
        <rect x="18" y="8" width="24" height="7" rx="2" fill="#e0a63a" stroke="#241d15" strokeWidth="3" />
        <ellipse cx="30" cy="38" rx="27" ry="24" fill="#c8412e" stroke="#241d15" strokeWidth="3" />
        <text x="30" y="46" textAnchor="middle" fontSize="22" fontWeight="900" fill="#ffe08a" fontFamily="'PingFang TC', 'Noto Sans TC', sans-serif">
          福
        </text>
        <rect x="18" y="61" width="24" height="7" rx="2" fill="#e0a63a" stroke="#241d15" strokeWidth="3" />
        <path d="M24 68 L22 84 M30 68 L30 86 M36 68 L38 84" stroke="#e0a63a" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <span className="flapped-banner-text">
        <span className="flapped-banner-kicker">Your {year},</span>
        <span className="flapped-banner-title">Flapped</span>
      </span>
      <span className="flapped-banner-sub">{sub}</span>
      <span className="flapped-banner-play" aria-hidden="true">
        <svg viewBox="0 0 20 20">
          <path d="M7 4.5 L16 10 L7 15.5 Z" fill="currentColor" />
        </svg>
      </span>
    </>
  );
  if (href) {
    return (
      <a className={className} href={href} onClick={onOpen} aria-label={label}>
        {inner}
      </a>
    );
  }
  return (
    <button type="button" className={className} onClick={onOpen} aria-label={label}>
      {inner}
    </button>
  );
}
