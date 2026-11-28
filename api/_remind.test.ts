import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildEmail, dayBefore, decide, isTimeZone, localParts, type Candidate } from "./_remind.js";

const base: Candidate = {
  user_id: "u1",
  email: "player@example.test",
  time_zone: "Asia/Taipei",
  streak_current: 3,
  streak_last_day: "2026-11-27",
  remind_hour: 19,
  ignored_count: 0,
  last_sent_day: null,
  unsub_token: "11111111-2222-4333-8444-555555555555",
  run_days: ["2026-11-25", "2026-11-26", "2026-11-27"],
  played_last_sent: false,
};
const c = (over: Partial<Candidate> = {}): Candidate => ({ ...base, ...over });
/** 19:30 in Taipei (UTC+8) on 28 Nov. */
const TAIPEI_EVENING = new Date("2026-11-28T11:30:00Z");

describe("localParts / dayBefore / isTimeZone", () => {
  it("reads the local day and hour", () => {
    expect(localParts(TAIPEI_EVENING, "Asia/Taipei")).toEqual({ day: "2026-11-28", hour: 19 });
    expect(localParts(TAIPEI_EVENING, "America/New_York")).toEqual({ day: "2026-11-28", hour: 6 });
  });
  it("handles the far ends of the clock", () => {
    // 11:30 UTC = 01:30 next day in Kiritimati (UTC+14), 00:30 same day in Niue (UTC-11).
    expect(localParts(TAIPEI_EVENING, "Pacific/Kiritimati")).toEqual({ day: "2026-11-29", hour: 1 });
    expect(localParts(TAIPEI_EVENING, "Pacific/Niue")).toEqual({ day: "2026-11-28", hour: 0 });
  });
  it("follows DST", () => {
    // Berlin: UTC+2 in summer, UTC+1 in winter.
    expect(localParts(new Date("2026-07-01T17:00:00Z"), "Europe/Berlin").hour).toBe(19);
    expect(localParts(new Date("2026-12-01T17:00:00Z"), "Europe/Berlin").hour).toBe(18);
  });
  it("steps back over month and year ends", () => {
    expect(dayBefore("2026-12-01")).toBe("2026-11-30");
    expect(dayBefore("2027-01-01")).toBe("2026-12-31");
    expect(dayBefore("2028-03-01")).toBe("2028-02-29");
  });
  it("accepts IANA names only", () => {
    expect(isTimeZone("Asia/Taipei")).toBe(true);
    expect(isTimeZone("Not/AZone")).toBe(false);
    expect(isTimeZone("")).toBe(false);
    expect(isTimeZone(42)).toBe(false);
  });
});

describe("decide", () => {
  it("sends at 19:00 local when the streak is at risk", () => {
    expect(decide(c(), TAIPEI_EVENING)).toEqual({ kind: "send", day: "2026-11-28", ignored: 0 });
  });
  it("waits until remind_hour", () => {
    expect(decide(c(), new Date("2026-11-28T10:59:00Z"))).toEqual({ kind: "skip", reason: "too_early" });
    expect(decide(c({ remind_hour: 18 }), new Date("2026-11-28T10:59:00Z")).kind).toBe("send");
  });
  it("sends at most once a local day", () => {
    expect(decide(c({ last_sent_day: "2026-11-28" }), TAIPEI_EVENING)).toEqual({ kind: "skip", reason: "sent_today" });
  });
  it("never sends to a broken, empty or done streak", () => {
    expect(decide(c({ streak_last_day: "2026-11-26" }), TAIPEI_EVENING).kind).toBe("skip");
    expect(decide(c({ streak_current: 0 }), TAIPEI_EVENING).kind).toBe("skip");
    expect(decide(c({ streak_last_day: null }), TAIPEI_EVENING).kind).toBe("skip");
    expect(decide(c({ streak_last_day: "2026-11-28" }), TAIPEI_EVENING)).toEqual({
      kind: "skip",
      reason: "not_at_risk",
    });
  });
  it("skips a player who already has a counted run today", () => {
    expect(decide(c({ run_days: ["2026-11-27", "2026-11-28"] }), TAIPEI_EVENING)).toEqual({
      kind: "skip",
      reason: "played_today",
    });
  });
  it("skips accounts without a usable time zone", () => {
    expect(decide(c({ time_zone: null }), TAIPEI_EVENING).kind).toBe("skip");
    expect(decide(c({ time_zone: "Mars/Olympus" }), TAIPEI_EVENING).kind).toBe("skip");
  });
  it("uses the player's own yesterday, not UTC's", () => {
    // New York, 19:30 on 27 Nov = 00:30 UTC on 28 Nov.
    const ny = c({ time_zone: "America/New_York", streak_last_day: "2026-11-26", run_days: ["2026-11-26"] });
    expect(decide(ny, new Date("2026-11-28T00:30:00Z"))).toEqual({ kind: "send", day: "2026-11-27", ignored: 0 });
  });
  it("counts an ignored reminder and resets after a played one", () => {
    expect(decide(c({ last_sent_day: "2026-11-20", ignored_count: 1 }), TAIPEI_EVENING)).toMatchObject({
      kind: "send",
      ignored: 2,
    });
    expect(
      decide(c({ last_sent_day: "2026-11-27", ignored_count: 2, played_last_sent: true }), TAIPEI_EVENING),
    ).toMatchObject({ kind: "send", ignored: 0 });
  });
  it("pauses on the 3rd ignored reminder in a row", () => {
    expect(decide(c({ last_sent_day: "2026-11-20", ignored_count: 2 }), TAIPEI_EVENING)).toEqual({
      kind: "pause",
      day: "2026-11-28",
      ignored: 3,
    });
  });
});

describe("buildEmail", () => {
  it("names the streak length in the subject", () => {
    expect(buildEmail("send", 3, base.unsub_token).subject).toBe("Your 3-day streak ends tonight");
    expect(buildEmail("send", 1, base.unsub_token).subject).toBe("Your streak ends tonight");
  });
  it("links to the app and to a one-click unsubscribe", () => {
    const e = buildEmail("send", 3, base.unsub_token);
    expect(e.text).toContain("One run keeps it.");
    expect(e.text).toContain("https://flappytone.com/app?src=remind");
    expect(e.headers["List-Unsubscribe"]).toBe(
      `<https://flappytone.com/api/remind?action=unsub&t=${base.unsub_token}>`,
    );
    expect(e.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(e.html).toContain("Turn off reminders");
  });
  it("has no tracking pixel and no images", () => {
    expect(buildEmail("send", 3, base.unsub_token).html).not.toMatch(/<img/i);
  });
  it("says it is the last one when pausing", () => {
    const e = buildEmail("pause", 3, base.unsub_token);
    expect(e.subject).toBe("Pausing your streak reminders");
    expect(e.text).toContain("this is the last one");
  });
});

describe("newsletter guard", () => {
  it("never mentions the newsletter provider in the reminder code", () => {
    for (const f of ["api/remind.ts", "api/_remind.ts"]) {
      expect(readFileSync(f, "utf8")).not.toMatch(/kit/i);
    }
  });
});

// ---- the handler

async function load(opts: { candidates?: Candidate[]; claimRows?: unknown[]; user?: unknown; upsertError?: unknown } = {}) {
  const updates: Record<string, unknown>[] = [];
  const upserts: Record<string, unknown>[] = [];
  const chain: any = {
    update: vi.fn((row: Record<string, unknown>) => {
      updates.push(row);
      return chain;
    }),
    upsert: vi.fn((row: Record<string, unknown>) => {
      upserts.push(row);
      return chain;
    }),
    eq: vi.fn(() => chain),
    or: vi.fn(() => chain),
    select: vi.fn(() => chain),
    single: vi.fn(async () => ({
      data: opts.upsertError ? null : { email_opt_in: upserts.at(-1)?.email_opt_in ?? false, paused_at: null },
      error: opts.upsertError ?? null,
    })),
    then: (resolve: (v: unknown) => void) => resolve({ data: opts.claimRows ?? [{ user_id: "u1" }], error: null }),
  };
  const user = "user" in opts ? opts.user : { id: "u1", is_anonymous: false };
  vi.doMock("@supabase/supabase-js", () => ({
    createClient: vi.fn(() => ({
      auth: { getUser: vi.fn(async () => ({ data: { user }, error: null })) },
      from: vi.fn(() => chain),
      rpc: vi.fn(async () => ({ data: opts.candidates ?? [], error: null })),
    })),
  }));
  vi.resetModules();
  const mod = await import("./remind.js");
  return { ...mod, updates, upserts, chain };
}

describe("api/remind", () => {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}", { status: 200 }));
  beforeEach(() => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    process.env.REMIND_CRON_SECRET = "s3cret";
    process.env.RESEND_REMIND_API_KEY = "re_test";
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockClear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(TAIPEI_EVENING);
  });
  afterEach(() => {
    for (const k of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "REMIND_CRON_SECRET", "RESEND_REMIND_API_KEY"]) {
      delete process.env[k];
    }
    vi.unstubAllGlobals();
    vi.doUnmock("@supabase/supabase-js");
    vi.useRealTimers();
  });

  const send = (secret: string | null = "s3cret") =>
    new Request("https://flappytone.com/api/remind?action=send", {
      method: "POST",
      headers: secret ? { "x-remind-secret": secret } : {},
    });

  it("rejects the send without the cron secret", async () => {
    const { POST } = await load({ candidates: [base] });
    expect((await POST(send(null))).status).toBe(401);
    expect((await POST(send("wrong!"))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends one email to an at-risk player through Resend", async () => {
    const { POST, updates } = await load({ candidates: [base, c({ user_id: "u2", streak_last_day: "2026-11-28" })] });
    const res = await POST(send());
    const body = await res.json();
    expect(body).toMatchObject({ candidates: 2, sent: 1, skipped: { not_at_risk: 1 } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    const payload = JSON.parse(String(init?.body));
    expect(payload).toMatchObject({
      from: "Pierre from FlappyTone <pierre@flappytone.com>",
      to: ["player@example.test"],
      subject: "Your 3-day streak ends tonight",
    });
    expect(payload.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(updates[0]).toMatchObject({ last_sent_day: "2026-11-28", ignored_count: 0 });
  });

  it("doesn't send when another call already claimed the day", async () => {
    const { POST } = await load({ candidates: [base], claimRows: [] });
    await POST(send());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gives the day back when Resend fails", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 500 }));
    const { POST, updates } = await load({ candidates: [base] });
    const body = (await (await POST(send())).json()) as Record<string, number>;
    expect(body.failed).toBe(1);
    expect(updates[1]).toMatchObject({ last_sent_day: null, ignored_count: 0 });
  });

  it("pauses with a last email on the 3rd ignored", async () => {
    const { POST, updates } = await load({ candidates: [c({ last_sent_day: "2026-11-20", ignored_count: 2 })] });
    const body = (await (await POST(send())).json()) as Record<string, number>;
    expect(body.paused).toBe(1);
    expect(updates[0].paused_at).toBeTruthy();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).subject).toBe("Pausing your streak reminders");
  });

  it("unsubscribe GET only shows a confirm page", async () => {
    const { GET, updates } = await load();
    const res = await GET(new Request(`https://flappytone.com/api/remind?action=unsub&t=${base.unsub_token}`));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('method="post"');
    expect(updates).toHaveLength(0);
  });

  it("unsubscribe POST (one-click) opts out", async () => {
    const { POST, updates } = await load();
    const res = await POST(
      new Request(`https://flappytone.com/api/remind?action=unsub&t=${base.unsub_token}`, {
        method: "POST",
        body: "List-Unsubscribe=One-Click",
      }),
    );
    expect(res.status).toBe(200);
    expect(updates[0]).toMatchObject({ email_opt_in: false });
  });

  it("unsubscribe rejects a bad token", async () => {
    const { POST, updates } = await load();
    const res = await POST(new Request("https://flappytone.com/api/remind?action=unsub&t=nope", { method: "POST" }));
    expect(res.status).toBe(400);
    expect(updates).toHaveLength(0);
  });

  const prefs = (body: unknown, auth: string | null = "Bearer tok") =>
    new Request("https://flappytone.com/api/remind?action=prefs", {
      method: "POST",
      headers: auth ? { authorization: auth } : {},
      body: JSON.stringify(body),
    });

  it("prefs: opt in from the first-run card", async () => {
    const { POST, upserts } = await load();
    const res = await POST(prefs({ optIn: true, source: "first_run" }));
    expect(await res.json()).toEqual({ optIn: true, paused: false });
    expect(upserts[0]).toMatchObject({ user_id: "u1", email_opt_in: true, opt_in_source: "first_run", paused_at: null });
  });

  it("prefs: Not now stores a row with opt-in off", async () => {
    const { POST, upserts } = await load();
    await POST(prefs({ optIn: false, source: "first_run" }));
    expect(upserts[0]).toMatchObject({ user_id: "u1", email_opt_in: false });
  });

  it("prefs: needs a real account and a valid body", async () => {
    expect((await (await load()).POST(prefs({ optIn: true, source: "first_run" }, null))).status).toBe(401);
    expect((await (await load()).POST(prefs({ optIn: "yes", source: "first_run" }))).status).toBe(400);
    expect((await (await load()).POST(prefs({ optIn: true, source: "email" }))).status).toBe(400);
    expect(
      (await (await load({ user: { id: "a", is_anonymous: true } })).POST(prefs({ optIn: true, source: "settings" })))
        .status,
    ).toBe(403);
  });
});
