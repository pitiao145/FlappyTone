import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const NOW = new Date("2026-12-10T12:00:00.000Z").getTime();
const HOUR = 60 * 60 * 1000;
const habit = { zone: "end", dir: "high", gates: 3, of: 4 };
const line = (tone: number, pct: number | null, h: unknown = null) => ({ tone, pct, gates: pct === null ? 0 : 4, habit: h });
const goodRun = { atMs: NOW - HOUR, perTone: [line(1, null), line(2, 80), line(3, null), line(4, 55, habit)] };
const goodBody = { runs: [goodRun] };

function req(options: { body?: unknown; auth?: string | null; rawBody?: string } = {}): Request {
  const headers: Record<string, string> = {};
  if (options.auth !== null) headers.authorization = options.auth ?? "Bearer valid-token";
  return new Request("https://example.test/api/coach", {
    method: "POST",
    headers,
    body: options.rawBody ?? JSON.stringify(options.body ?? goodBody),
  });
}

async function load(opts: {
  user?: { id: string; is_anonymous?: boolean } | null;
  entitlement?: { has_access: boolean } | null;
  insertError?: unknown;
} = {}) {
  const user = "user" in opts ? opts.user : { id: "user-1", is_anonymous: false };
  const entitlement = "entitlement" in opts ? opts.entitlement : { has_access: true };
  const upsert = vi.fn(async () => ({ data: null, error: opts.insertError ?? null }));
  const ent: any = {
    select: vi.fn(() => ent),
    eq: vi.fn(() => ent),
    maybeSingle: vi.fn(async () => ({ data: entitlement, error: null })),
  };
  vi.doMock("@supabase/supabase-js", () => ({
    createClient: vi.fn(() => ({
      auth: { getUser: vi.fn(async () => ({ data: { user }, error: null })) },
      from: vi.fn((table: string) => (table === "coach_runs" ? { upsert } : ent)),
    })),
  }));
  vi.resetModules();
  const mod = await import("./coach.js");
  return { ...mod, upsert };
}

describe("POST /api/coach", () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    vi.restoreAllMocks();
    vi.doUnmock("@supabase/supabase-js");
    vi.useRealTimers();
  });

  it("returns 503 without env vars", async () => {
    delete process.env.SUPABASE_URL;
    const { POST } = await load();
    expect((await POST(req())).status).toBe(503);
  });

  it("rejects a guest (no bearer token)", async () => {
    const { POST, upsert } = await load();
    expect((await POST(req({ auth: null }))).status).toBe(401);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("rejects a session that does not resolve", async () => {
    const { POST } = await load({ user: null });
    expect((await POST(req())).status).toBe(401);
  });

  it("rejects an anonymous account", async () => {
    const { POST, upsert } = await load({ user: { id: "u", is_anonymous: true } });
    expect((await POST(req())).status).toBe(403);
    expect(upsert).not.toHaveBeenCalled();
  });

  it.each([null, { has_access: false }])("rejects a free account (%p)", async (entitlement) => {
    const { POST, upsert } = await load({ entitlement });
    expect((await POST(req())).status).toBe(403);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("returns 400 for malformed JSON", async () => {
    const { POST } = await load();
    expect((await POST(req({ rawBody: "{nope" }))).status).toBe(400);
  });

  const withLine = (l: unknown) => ({ runs: [{ atMs: NOW, perTone: [l] }] });
  it.each([
    ["tone 0", withLine(line(0, 50))],
    ["tone 5", withLine(line(5, 50))],
    ["tone as string", withLine({ ...line(2, 50), tone: "2" })],
    ["duplicate tone", { runs: [{ atMs: NOW, perTone: [line(2, 50), line(2, 60)] }] }],
    ["pct 101", withLine(line(2, 101))],
    ["pct -1", withLine(line(2, -1))],
    ["pct fractional", withLine(line(2, 55.5))],
    ["gates absurd", withLine({ ...line(2, 50), gates: 9999 })],
    ["bad zone", withLine(line(4, 50, { ...habit, zone: "top" }))],
    ["bad dir", withLine(line(4, 50, { ...habit, dir: "sideways" }))],
    ["habit gates > of", withLine(line(4, 50, { ...habit, gates: 5, of: 4 }))],
    ["time 2 days ago", { runs: [{ ...goodRun, atMs: NOW - 48 * HOUR }] }],
    ["time 2 days ahead", { runs: [{ ...goodRun, atMs: NOW + 48 * HOUR }] }],
    ["time not a number", { runs: [{ ...goodRun, atMs: "now" }] }],
    ["two runs without backfill", { runs: [goodRun, { ...goodRun, atMs: NOW - 2 * HOUR }] }],
    ["empty", { runs: [] }],
    ["not an array", { runs: "x" }],
  ])("returns 400 for %s", async (_name, body) => {
    const { POST, upsert } = await load();
    expect((await POST(req({ body }))).status).toBe(400);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("accepts a valid Pro run: one row per judged tone, derived numbers only", async () => {
    const { POST, upsert } = await load();
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(upsert).toHaveBeenCalledWith(
      [
        { user_id: "user-1", run_at: new Date(NOW - HOUR).toISOString(), tone: 2, pct: 80, gates: 4, habit_zone: null, habit_dir: null, habit_gates: null, habit_of: null },
        { user_id: "user-1", run_at: new Date(NOW - HOUR).toISOString(), tone: 4, pct: 55, gates: 4, habit_zone: "end", habit_dir: "high", habit_gates: 3, habit_of: 4 },
      ],
      { onConflict: "user_id,run_at,tone", ignoreDuplicates: true },
    );
  });

  it("backfill accepts older runs in one batch (the one-time upload)", async () => {
    const { POST, upsert } = await load();
    const runs = [
      { ...goodRun, atMs: NOW - 30 * 24 * HOUR },
      { ...goodRun, atMs: NOW - 2 * 24 * HOUR },
    ];
    expect((await POST(req({ body: { backfill: true, runs } }))).status).toBe(200);
    expect((upsert.mock.calls[0] as unknown[])[0]).toHaveLength(4);
  });

  it("backfill still rejects the future", async () => {
    const { POST } = await load();
    const runs = [{ ...goodRun, atMs: NOW + 48 * HOUR }];
    expect((await POST(req({ body: { backfill: true, runs } }))).status).toBe(400);
  });

  it("returns 502 when the insert fails", async () => {
    const { POST } = await load({ insertError: new Error("db down") });
    expect((await POST(req())).status).toBe(502);
  });
});
