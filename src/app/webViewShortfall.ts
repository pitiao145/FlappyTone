/**
 * How far an installed iPhone web app's web view stops short of the bottom
 * of the screen, in CSS px (0 when it reaches the edge, as it should).
 *
 * Seen on iOS 26 (home-screen app, black-translucent status bar): the web
 * view is laid out from the top of the screen but is the status bar's height
 * too short (797 of 844 px on a 390-wide iPhone), leaving a strip of
 * theme-colour under the page that nothing in the page can draw into. The
 * home indicator then sits over that strip, not over the page — yet
 * env(safe-area-inset-bottom) still reports its 34 px, so padding the nav or
 * the run by it doubled the dead space under them (brief 54 added that
 * padding; before it the strip alone read as the home bar's room).
 *
 * The shell's CSS subtracts this from the bottom inset (`--webview-shortfall`
 * in App.css); a normal screen gets 0 and keeps the inset as is.
 */
export interface ViewportSample {
  /** iOS's `navigator.standalone`: true only in a home-screen web app. */
  standalone: boolean;
  innerWidth: number;
  innerHeight: number;
  screenWidth: number;
  screenHeight: number;
}

/** Larger than any status bar; a bigger gap is something else (keyboard, split view). */
const MAX_SHORTFALL = 80;

export function webViewShortfall(s: ViewportSample): number {
  if (!s.standalone) return 0;
  const long = Math.max(s.screenWidth, s.screenHeight);
  const short = Math.min(s.screenWidth, s.screenHeight);
  const portrait = s.innerHeight >= s.innerWidth;
  const screenW = portrait ? short : long;
  const screenH = portrait ? long : short;
  // Full-width only: an iPad window in split view or Slide Over is shorter
  // than the screen by design.
  if (Math.abs(s.innerWidth - screenW) > 1) return 0;
  const gap = Math.round(screenH - s.innerHeight);
  return gap > 0 && gap <= MAX_SHORTFALL ? gap : 0;
}

function sample(): ViewportSample {
  return {
    standalone: (navigator as Navigator & { standalone?: boolean }).standalone === true,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
  };
}

/** Keeps `--webview-shortfall` on <html> current (rotation, resizes). Never throws. */
export function watchWebViewShortfall(): void {
  try {
    const apply = () => {
      document.documentElement.style.setProperty("--webview-shortfall", `${webViewShortfall(sample())}px`);
    };
    apply();
    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", apply);
    window.visualViewport?.addEventListener("resize", apply);
  } catch {
    // Layout falls back to the plain safe-area inset.
  }
}
