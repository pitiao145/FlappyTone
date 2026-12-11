/**
 * The TONEder logo as one button, identical to the top-left of the TONEder
 * game (`.tt-logo` in `src/toneder/Toneder.tsx`): the bird with the flame
 * and the gradient "TONEder" wordmark.
 */
export function TonederBadge({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="toneder-badge" onClick={onClick} aria-label="Open TONEder">
      <span className="tt-logo" aria-hidden="true">
        <svg viewBox="0 0 100 100" className="tt-logo-bird">
          <circle cx="44" cy="52" r="36" fill="#338773" />
          <circle cx="54" cy="34" r="7" fill="#f3efe2" />
          <circle cx="56" cy="34" r="3.4" fill="#241d15" />
          <path d="M78 46 L98 52 L78 58 z" fill="#c98a3c" />
          <path
            d="M42 46c2 8 12 12 12 24a12 12 0 0 1-24 0c0-6 4-10 6-14 2 4 2 6 6 8 0-8-2-12 0-18z"
            fill="url(#home-tt-flame)"
          />
          <defs>
            <linearGradient id="home-tt-flame" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" stopColor="#ff655b" />
              <stop offset="1" stopColor="#fd297b" />
            </linearGradient>
          </defs>
        </svg>
        <span>
          <b>TONE</b>der
        </span>
      </span>
    </button>
  );
}
