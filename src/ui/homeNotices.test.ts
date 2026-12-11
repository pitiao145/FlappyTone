import { describe, expect, it } from "vitest";
import { streakNotices, unreadCount, WHATS_NEW } from "./homeNotices.ts";

const NOW = new Date(2026, 11, 11, 10);

describe("streakNotices", () => {
  it("warns when the streak is at risk", () => {
    const n = streakNotices({ state: "at_risk", current: 4, best: 4 }, "2026-12-10", NOW);
    expect(n).toHaveLength(1);
    expect(n[0].id).toBe("streak-risk-2026-12-11");
    expect(n[0].title).toContain("4-day");
  });
  it("says a streak ended, only if there was one", () => {
    expect(streakNotices({ state: "broken", current: 0, best: 5 }, "2026-12-01", NOW)[0].id).toBe("streak-broken-2026-12-01");
    expect(streakNotices({ state: "broken", current: 0, best: 0 }, "2026-12-01", NOW)).toEqual([]);
  });
  it("celebrates a milestone once done today", () => {
    expect(streakNotices({ state: "done_today", current: 7, best: 7 }, "2026-12-11", NOW)[0].title).toBe("7-day streak!");
    expect(streakNotices({ state: "done_today", current: 8, best: 8 }, "2026-12-11", NOW)).toEqual([]);
    expect(streakNotices({ state: "none", current: 0, best: 0 }, "", NOW)).toEqual([]);
  });
});

describe("notice actions", () => {
  it("streak notices start a run", () => {
    expect(streakNotices({ state: "at_risk", current: 2, best: 2 }, "2026-12-10", NOW)[0].action).toBe("play");
    expect(streakNotices({ state: "done_today", current: 3, best: 3 }, "2026-12-11", NOW)[0].action).toBe("play");
  });
  it("every what's new item has a recap", () => {
    for (const n of WHATS_NEW) {
      expect(n.action).toBe("update");
      expect(n.update?.version).toBeTruthy();
      expect(n.update?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("unreadCount", () => {
  it("counts ids not yet seen", () => {
    const items = [
      { id: "a", kind: "new" as const, action: "update" as const, title: "A" },
      { id: "b", kind: "new" as const, action: "update" as const, title: "B" },
    ];
    expect(unreadCount(items, ["a"])).toBe(1);
    expect(unreadCount(items, ["a", "b"])).toBe(0);
  });
});
