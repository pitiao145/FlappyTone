/**
 * The TONEder badge as one button: the green bird (public/Bird-hor-no-halo.png,
 * cropped by CSS) + a pink "TONEder" wordmark on a cream pill. Ref:
 * Briefs/refs/toneder-badge.png.
 */
export function TonederBadge({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="toneder-badge" onClick={onClick} aria-label="Open TONEder">
      <span className="toneder-badge-bird">
        <img src="/Bird-hor-no-halo.png" alt="" width={64} height={64} />
      </span>
      <span className="toneder-badge-word">TONEder</span>
    </button>
  );
}
