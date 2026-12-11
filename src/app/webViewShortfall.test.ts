import { describe, expect, it } from "vitest";
import { webViewShortfall } from "./webViewShortfall.ts";

const iphone = { standalone: true, innerWidth: 390, screenWidth: 390, screenHeight: 844 };

describe("webViewShortfall", () => {
  it("is 0 when the installed app's web view reaches the bottom", () => {
    expect(webViewShortfall({ ...iphone, innerHeight: 844 })).toBe(0);
  });

  it("is the gap when iOS lays the web view out a status bar short (iOS 26)", () => {
    expect(webViewShortfall({ ...iphone, innerHeight: 797 })).toBe(47);
  });

  it("is 0 in a browser tab, whose toolbars are meant to take room", () => {
    expect(webViewShortfall({ ...iphone, standalone: false, innerHeight: 664 })).toBe(0);
  });

  it("ignores gaps too large to be a status bar (keyboard, split view)", () => {
    expect(webViewShortfall({ ...iphone, innerHeight: 500 })).toBe(0);
  });

  it("ignores a window narrower than the screen (iPad Slide Over)", () => {
    expect(webViewShortfall({ standalone: true, innerWidth: 320, innerHeight: 980, screenWidth: 1024, screenHeight: 1366 })).toBe(0);
  });

  it("uses the landscape screen height when rotated", () => {
    expect(webViewShortfall({ ...iphone, innerWidth: 844, innerHeight: 390 })).toBe(0);
    expect(webViewShortfall({ ...iphone, innerWidth: 844, innerHeight: 370 })).toBe(20);
  });
});
