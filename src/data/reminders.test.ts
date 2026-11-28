/** Brief 56: the streak-email opt-in, client side. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  session: { access_token: "tok", user: { id: "u1", is_anonymous: false } } as unknown,
  row: null as { email_opt_in: boolean; paused_at: string | null } | null,
  readError: null as { message: string } | null,
}));

vi.mock("./supabase.ts", () => ({
  warn: vi.fn(),
  getSupabase: () => ({
    auth: { getSession: async () => ({ data: { session: db.session } }) },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: db.row, error: db.readError }) }),
      }),
    }),
  }),
}));

const events = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("../analytics/client.ts", () => ({ track: (e: unknown) => events.list.push(e) }));

import { loadReminderPrefs, noteReminderClick, saveReminderPrefs } from "./reminders.ts";

const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
  const { optIn } = JSON.parse(String(init?.body)) as { optIn: boolean };
  return new Response(JSON.stringify({ optIn, paused: false }), { status: 200 });
});

beforeEach(() => {
  db.session = { access_token: "tok", user: { id: "u1", is_anonymous: false } };
  db.row = null;
  db.readError = null;
  events.list = [];
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("loadReminderPrefs", () => {
  it("no row = not answered yet (the card shows)", async () => {
    expect(await loadReminderPrefs()).toEqual({ answered: false, optIn: false, paused: false });
  });
  it("reads an answered row", async () => {
    db.row = { email_opt_in: true, paused_at: "2026-11-28T00:00:00Z" };
    expect(await loadReminderPrefs()).toEqual({ answered: true, optIn: true, paused: true });
  });
  it("is null without a session or on a read error (nothing shows)", async () => {
    db.session = null;
    expect(await loadReminderPrefs()).toBeNull();
    db.session = { access_token: "tok", user: { id: "u1", is_anonymous: false } };
    db.readError = { message: "offline" };
    expect(await loadReminderPrefs()).toBeNull();
  });
});

describe("saveReminderPrefs", () => {
  it("posts to api/remind and fires the opt-in event", async () => {
    expect(await saveReminderPrefs(true, "first_run")).toEqual({ answered: true, optIn: true, paused: false });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/remind?action=prefs");
    expect((init?.headers as Record<string, string>).authorization).toBe("Bearer tok");
    expect(events.list).toEqual([{ type: "reminder_opt_in", source: "first_run" }]);
  });
  it("fires the opt-out event for Not now / Settings off", async () => {
    await saveReminderPrefs(false, "settings");
    expect(events.list).toEqual([{ type: "reminder_opt_out", source: "settings" }]);
  });
  it("returns null and fires nothing when the server fails", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 502 }));
    expect(await saveReminderPrefs(true, "settings")).toBeNull();
    expect(events.list).toEqual([]);
  });
});

describe("noteReminderClick", () => {
  it("fires once for ?src=remind and cleans the URL", () => {
    const replace = vi.fn();
    vi.stubGlobal("window", { location: { search: "?src=remind&x=1", pathname: "/app", hash: "" } });
    vi.stubGlobal("history", { replaceState: replace });
    noteReminderClick();
    expect(events.list).toEqual([{ type: "reminder_click" }]);
    expect(replace).toHaveBeenCalledWith(null, "", "/app?x=1");
  });
  it("does nothing without it", () => {
    vi.stubGlobal("window", { location: { search: "", pathname: "/app", hash: "" } });
    vi.stubGlobal("history", { replaceState: vi.fn() });
    noteReminderClick();
    expect(events.list).toEqual([]);
  });
});
