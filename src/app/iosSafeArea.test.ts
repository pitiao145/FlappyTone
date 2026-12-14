/**
 * Guard for a regression that has shipped twice: padding the phone nav (or a
 * focus screen) by env(safe-area-inset-bottom) on iOS. An installed iPhone
 * app's web view already stops short of the home bar, so that padding leaves
 * an empty band under the nav and cuts the bottom off a run. Fixed 27 Aug
 * (8cfb3af), re-broken by brief 54 (3be4fcb). The why: DECISIONS.md, "No
 * home-bar padding on iOS". If this fails, read that before changing it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Read as text (like src/render/palette.test.ts), so excluded from tsconfig.app.json.
const css = readFileSync(new URL("../App.css", import.meta.url), "utf8");
const gameApp = readFileSync(new URL("./GameApp.tsx", import.meta.url), "utf8");
const siteCss = readFileSync(new URL("../site/site.css", import.meta.url), "utf8");

/** Declarations of every rule whose selector list includes `selector` exactly. */
function rulesFor(selector: string, sheet = css): string[] {
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (let m = re.exec(sheet); m; m = re.exec(sheet)) {
    const selectors = m[1].replace(/\/\*[\s\S]*?\*\//g, "").split(",").map((s) => s.trim().replace(/\s+/g, " "));
    if (selectors.includes(selector)) out.push(m[2]);
  }
  return out;
}

describe("iOS phone shell: no home-bar padding (DECISIONS.md)", () => {
  it.each([".app-game.is-ios .game-nav", ".app-game.is-ios.is-focus .app-main"])(
    "%s has padding-bottom: 0",
    (selector) => {
      const rules = rulesFor(selector);
      expect(rules.length, `no rule for ${selector} in App.css`).toBeGreaterThan(0);
      expect(rules.some((r) => /padding-bottom:\s*0\s*;/.test(r))).toBe(true);
    },
  );

  it("no is-ios rule pads by the bottom safe-area inset", () => {
    const re = /([^{}]+)\{([^{}]*)\}/g;
    for (let m = re.exec(css); m; m = re.exec(css)) {
      if (m[1].includes(".is-ios")) expect(m[2]).not.toMatch(/safe-area-inset-bottom/);
    }
  });

  it("GameApp marks the shell is-ios", () => {
    expect(gameApp).toMatch(/is-ios/);
    expect(gameApp).toMatch(/isIOS\(\)/);
  });
});

/**
 * The top edge (DECISIONS.md "Top: clear the status-bar blur"): iOS blurs the
 * status-bar strip a few px past the safe area, so the shell and the site nav
 * (the sign-up screen's bar, outside the shell) clear 1.25x the top inset.
 */
describe("installed app: content clears the status-bar blur (DECISIONS.md)", () => {
  const topClear = /padding-top:[^;]*env\(safe-area-inset-top[^;]*\*\s*1\.25[^;]*;/;
  it.each([
    [".app", css],
    [".sky-nav-bar", siteCss],
    [".sky-nav-bar.is-compact", siteCss],
  ])("%s pads the top by 1.25x the safe-area inset", (selector, sheet) => {
    const rules = rulesFor(selector, sheet);
    expect(rules.length, `no rule for ${selector}`).toBeGreaterThan(0);
    expect(rules.some((r) => topClear.test(r)), `${selector} lost its top clearance`).toBe(true);
  });
});
