import { describe, expect, it } from "vitest";
import {
  cachedNewsletterStatus,
  markNewsletterAsked,
  newsletterAsked,
  newsletterTool,
  rememberNewsletterStatus,
} from "./newsletter.ts";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe("newsletterTool", () => {
  it("reads the tool slug from the /app link", () => {
    expect(newsletterTool("?intent=visualiser&src=/tools/tone-visualizer&tone=3")).toBe("tone-visualizer");
    expect(newsletterTool("?src=%2Ftools%2Ftone-marks%2F")).toBe("tone-marks");
  });

  it("is null for any other entry", () => {
    expect(newsletterTool("")).toBeNull();
    expect(newsletterTool("?src=remind")).toBeNull();
    expect(newsletterTool("?src=/say/ni-hao")).toBeNull();
    expect(newsletterTool("?src=/tools/Bad Slug")).toBeNull();
  });
});

describe("newsletterAsked", () => {
  it("remembers the ask per account", () => {
    const s = memoryStorage();
    expect(newsletterAsked("u1", s)).toBe(false);
    markNewsletterAsked("u1", s);
    expect(newsletterAsked("u1", s)).toBe(true);
    expect(newsletterAsked("u2", s)).toBe(false);
  });

  it("never asks when it can't remember the answer", () => {
    expect(newsletterAsked(null, memoryStorage())).toBe(true);
    expect(newsletterAsked("u1", null)).toBe(true);
  });
});

describe("cachedNewsletterStatus", () => {
  it("returns the last status per account", () => {
    const s = memoryStorage();
    expect(cachedNewsletterStatus("u1", s)).toBeUndefined();
    rememberNewsletterStatus("u1", true, s);
    rememberNewsletterStatus("u2", false, s);
    expect(cachedNewsletterStatus("u1", s)).toBe(true);
    expect(cachedNewsletterStatus("u2", s)).toBe(false);
    rememberNewsletterStatus("u1", false, s);
    expect(cachedNewsletterStatus("u1", s)).toBe(false);
  });

  it("knows nothing without an account or storage", () => {
    expect(cachedNewsletterStatus(null, memoryStorage())).toBeUndefined();
    expect(cachedNewsletterStatus("u1", null)).toBeUndefined();
  });
});
