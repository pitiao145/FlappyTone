import { beforeEach, describe, expect, it, vi } from "vitest";

let tier = "pro";
let client: unknown = null;
vi.mock("./supabase.ts", () => ({ getSupabase: vi.fn(() => client), warn: vi.fn() }));
vi.mock("./tier.ts", () => ({ getTier: () => tier }));

const { fetchCoachHistory, uploadLocalCoachHistoryOnce, postCoachRun, uploadableRuns } = await import("./coachRuns.ts");

describe("uploadableRuns (what the server's backfill accepts)", () => {
  const NOW = Date.parse("2026-12-10T12:00:00Z");
  const DAY = 24 * 60 * 60 * 1000;
  type Line = { tone: 2; pct: number | null; gates: number; habit: null };
  const judged: Line[] = [{ tone: 2, pct: 70, gates: 3, habit: null }];
  const r = (atMs: number, perTone: Line[] = judged) => ({ atMs, perTone });
  it("drops too old, future, duplicate and unjudged runs; keeps the newest 30", () => {
    const keep = r(NOW - 10 * DAY);
    const out = uploadableRuns(
      [r(NOW - 401 * DAY), keep, r(NOW - 10 * DAY), r(NOW + 2 * DAY), r(NOW - DAY, [{ tone: 2, pct: null, gates: 0, habit: null }])],
      NOW,
    );
    expect(out).toEqual([keep]);
    const many = Array.from({ length: 40 }, (_, i) => r(NOW - (40 - i) * DAY));
    expect(uploadableRuns(many, NOW)).toEqual(many.slice(-30));
  });
});

const HISTORY = "flappytone.coach.history";
const localRun = {
  atMs: Date.parse("2026-12-01T10:00:00Z"),
  perTone: [
    { tone: 1, pct: null, gates: 0, habit: null },
    { tone: 2, pct: 70, gates: 3, habit: null },
    { tone: 3, pct: null, gates: 0, habit: null },
    { tone: 4, pct: 50, gates: 4, habit: { zone: "end", dir: "high", gates: 3, of: 4 } },
  ],
};

let storage: Record<string, string>;
let fetchMock: ReturnType<typeof vi.fn>;
/** A Supabase client whose session resolves and whose select returns `result`. */
function makeClient(result: { data: unknown; error: unknown } | "throw") {
  const q: any = {
    select: () => q,
    eq: () => q,
    order: () => q,
    limit: async () => {
      if (result === "throw") throw new Error("network");
      return result;
    },
  };
  return {
    auth: { getSession: async () => ({ data: { session: { access_token: "tok", user: { id: "u1", is_anonymous: false } } } }) },
    from: () => q,
  };
}

beforeEach(() => {
  tier = "pro";
  storage = { [HISTORY]: JSON.stringify([localRun]) };
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storage[k] ?? null,
    setItem: (k: string, v: string) => {
      storage[k] = v;
    },
    removeItem: (k: string) => {
      delete storage[k];
    },
  } as Storage);
  fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  client = makeClient({ data: [], error: null });
});

describe("fetchCoachHistory", () => {
  it("falls back to the local history when the read errors", async () => {
    client = makeClient({ data: null, error: { message: "boom" } });
    expect(await fetchCoachHistory()).toEqual({ runs: [localRun], source: "local" });
  });

  it("falls back to the local history when the read throws", async () => {
    client = makeClient("throw");
    expect(await fetchCoachHistory()).toEqual({ runs: [localRun], source: "local" });
  });

  it("reads server rows into runs, oldest first", async () => {
    client = makeClient({
      data: [
        { run_at: "2026-12-02T10:00:00Z", tone: 2, pct: 80, gates: 3, habit_zone: null, habit_dir: null, habit_gates: null, habit_of: null },
        { run_at: "2026-12-01T10:00:00Z", tone: 4, pct: 50, gates: 4, habit_zone: "end", habit_dir: "high", habit_gates: 3, habit_of: 4 },
      ],
      error: null,
    });
    const m = await fetchCoachHistory();
    expect(m.source).toBe("server");
    expect(m.runs.map((r) => r.perTone.map((t) => t.pct))).toEqual([
      [null, null, null, 50],
      [null, 80, null, null],
    ]);
    expect(m.runs[0].perTone[3].habit).toEqual({ zone: "end", dir: "high", gates: 3, of: 4 });
  });
});

describe("uploadLocalCoachHistoryOnce", () => {
  it("posts the local history once, then never again", async () => {
    await uploadLocalCoachHistoryOnce();
    await uploadLocalCoachHistoryOnce();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.backfill).toBe(true);
    expect(body.runs).toHaveLength(1);
    expect(storage["flappytone.coach.uploaded.u1"]).toBe("1");
  });

  it("retries next time when the server refused", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 502 }));
    await uploadLocalCoachHistoryOnce();
    await uploadLocalCoachHistoryOnce();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends nothing for a free account", async () => {
    tier = "free";
    await uploadLocalCoachHistoryOnce();
    await postCoachRun({ atMs: Date.now(), tone: 2, pct: 70, habit: null, words: [], perTone: localRun.perTone as any });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
