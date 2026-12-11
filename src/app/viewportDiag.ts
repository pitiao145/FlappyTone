/**
 * Preview builds only (VITE_VERCEL_ENV === "preview", see vite.config.ts):
 * a small panel with what the device reports about its viewport, so a phone
 * screenshot shows why an installed iPhone app lays out the way it does.
 * Tap it to collapse to the build id. Never in production: main.tsx imports
 * this behind a build-time constant, so the production bundle has no trace.
 * Kept on previews on purpose: the phone shell's edges are checked on a real
 * iPhone (CLAUDE.md hard rule 15), and this shows what iOS reports.
 */
const probe = (css: string): number => {
  const el = document.createElement("div");
  el.style.cssText = `position:fixed;left:-9999px;top:0;width:1px;visibility:hidden;${css}`;
  document.body.appendChild(el);
  const h = el.getBoundingClientRect().height;
  el.remove();
  return Math.round(h);
};

const rect = (sel: string): string => {
  const el = document.querySelector(sel);
  if (!el) return "-";
  const b = el.getBoundingClientRect();
  return `${Math.round(b.top)}→${Math.round(b.bottom)}`;
};

function lines(): string[] {
  const nav = navigator as Navigator & { standalone?: boolean };
  const navEl = document.querySelector(".game-nav");
  return [
    `build ${import.meta.env.VITE_COMMIT_SHA}`,
    `standalone nav=${nav.standalone} mq=${matchMedia("(display-mode: standalone)").matches}`,
    `screen ${screen.width}×${screen.height} dpr ${devicePixelRatio}`,
    `inner ${innerWidth}×${innerHeight} outerH ${outerHeight}`,
    `docEl ${document.documentElement.clientHeight} vv ${Math.round(visualViewport?.height ?? -1)} vvTop ${Math.round(visualViewport?.offsetTop ?? -1)} scrollY ${Math.round(scrollY)}`,
    `vh ${probe("height:100vh")} dvh ${probe("height:100dvh")} svh ${probe("height:100svh")} lvh ${probe("height:100lvh")} 100% ${probe("top:0;bottom:0")}`,
    `safe top ${probe("height:env(safe-area-inset-top)")} bottom ${probe("height:env(safe-area-inset-bottom)")}`,
    `shell ${rect(".app-game")} main ${rect(".app-main")}`,
    `nav ${rect(".game-nav")} pad ${navEl ? getComputedStyle(navEl).paddingBottom : "-"}`,
  ];
}

export function mountViewportDiag(): void {
  const box = document.createElement("pre");
  box.style.cssText =
    "position:fixed;z-index:99999;left:50%;top:calc(env(safe-area-inset-top) + 4px);transform:translateX(-50%);" +
    "margin:0;padding:6px 8px;max-width:96vw;font:10px/1.35 ui-monospace,Menlo,monospace;white-space:pre-wrap;" +
    "background:rgba(20,20,20,.82);color:#9f9;border-radius:6px;pointer-events:auto;";
  let open = true;
  const render = () => {
    box.textContent = open ? lines().join("\n") : `build ${import.meta.env.VITE_COMMIT_SHA} (tap)`;
  };
  box.addEventListener("click", () => {
    open = !open;
    render();
  });
  const start = () => {
    document.body.appendChild(box);
    render();
    setInterval(render, 1000);
  };
  if (document.body) start();
  else addEventListener("DOMContentLoaded", start);
}
