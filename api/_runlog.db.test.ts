/**
 * api/runlog.ts against the real SQL: the repo's migrations replayed into an
 * in-memory Postgres (PGlite). `_runlog.test.ts` mocks the database, so it
 * cannot see a run counted twice; this file can.
 *
 * PGlite is not a dependency of the repo. Without it the suite is skipped:
 *   PGLITE_PATH=<dir>/node_modules/@electric-sql/pglite/dist/index.js npx vitest run api/_runlog.db.test.ts
 *
 * PGlite has one connection, so "concurrent" here means two requests whose
 * database calls interleave, not two transactions waiting on one row lock.
 */
import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

interface Db {
  exec(sql: string): Promise<unknown>;
  query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
  close(): Promise<void>;
}

const MIGRATIONS = new URL("../supabase/migrations/", import.meta.url);
/** Need catalog rows or extensions PGlite does not have; nothing here uses them. */
const SKIP = ["0025_sampler_beginner_mao1.sql", "0039_streak_reminder_cron.sql", "0040_pg_net_extensions_schema.sql"];
const APPLIED_RUNS = "0042_applied_runs.sql";

/** The parts of a Supabase project the migrations expect to find. */
const SUPABASE_STUB = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, is_anonymous boolean default false,
    raw_user_meta_data jsonb, created_at timestamptz default now());
  create function auth.uid() returns uuid language sql as 'select null::uuid';
  create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
  grant usage on schema public, auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

const pglitePath: string = process.env.PGLITE_PATH ?? "@electric-sql/pglite";
const PGlite = await import(/* @vite-ignore */ pglitePath).then(
  (m: { PGlite: new () => Db }) => m.PGlite,
  (err: unknown) => {
    if (process.env.PGLITE_PATH) throw err;
    return null;
  },
);

describe.skipIf(!PGlite)("api/runlog on the real schema", () => {
  let db: Db;
  let POST: (request: Request) => Promise<Response>;
  const today = new Date().toISOString().slice(0, 10);
  const id = () => crypto.randomUUID();

  const migrate = (file: string) => db.exec(`begin; ${readFileSync(new URL(file, MIGRATIONS), "utf8")}; commit;`);

  /** Just enough of supabase-js for api/runlog.ts; the bearer token is the user id. */
  function client() {
    const from = (table: string) => {
      const where: [string, unknown][] = [];
      let cols = "*";
      let patch: Record<string, unknown> | null = null;
      const run = async () => {
        const params: unknown[] = [];
        const p = (v: unknown) => `$${params.push(v)}`;
        const set = patch && Object.entries(patch).map(([k, v]) => `${k} = ${p(v)}`).join(", ");
        const cond = where.map(([k, v]) => `${k} = ${p(v)}`).join(" and ");
        const sql = set ? `update public.${table} set ${set} where ${cond}` : `select ${cols} from public.${table} where ${cond}`;
        return (await db.query<Record<string, unknown>>(sql, params)).rows;
      };
      const q = {
        select: (c: string) => ((cols = c), q),
        update: (v: Record<string, unknown>) => ((patch = v), q),
        eq: (k: string, v: unknown) => (where.push([k, v]), q),
        limit: () => q,
        maybeSingle: async () => ({ data: (await run())[0] ?? null, error: null }),
        then: (ok: (v: unknown) => void, no: (e: unknown) => void) => run().then(() => ok({ error: null }), no),
      };
      return q;
    };
    return {
      auth: { getUser: async (token: string) => ({ data: { user: { id: token, is_anonymous: false } }, error: null }) },
      from,
      rpc: async (fn: string, args: Record<string, unknown>) => {
        const names = Object.keys(args).map((k, i) => `${k} => $${i + 1}`).join(", ");
        try {
          const { rows } = await db.query<{ r: unknown }>(`select public.${fn}(${names}) as r`, Object.values(args));
          return { data: rows[0].r, error: null };
        } catch (error) {
          return { data: null, error };
        }
      },
    };
  }

  async function newUser(pro = false): Promise<string> {
    const user = id();
    await db.exec(`
      reset role;
      insert into auth.users (id, email) values ('${user}', '${user}@example.test');
      insert into public.profiles (id, display_name) values ('${user}', 'TestBird') on conflict do nothing;
      ${pro ? `insert into public.entitlements (user_id, has_access) values ('${user}', true) on conflict (user_id) do update set has_access = true;` : ""}
      set role service_role;`);
    return user;
  }

  async function post(user: string, runId: string, run: Record<string, unknown> = {}) {
    const res = await POST(
      new Request("https://example.test/api/runlog", {
        method: "POST",
        headers: { authorization: `Bearer ${user}` },
        body: JSON.stringify({
          day: today,
          run: {
            runId, mode: "game", score: 100, gates: 4, outcome: "out_of_hearts", tone_acc: 0.75,
            per_key: { "2": { gates: 4, accSum: 3, unheard: 0, best: 0.9 } }, wordIds: ["ma1b"], ...run,
          },
        }),
      }),
    );
    return { status: res.status, body: (await res.json()) as unknown };
  }

  /** Every number a run adds to. */
  async function totals(user: string) {
    const { rows } = await db.query<Record<string, number>>(
      `select p.total_runs, p.total_gates, p.streak_current,
         coalesce((select sum(count) from public.counted_runs where user_id = p.id), 0)::int as counted_runs,
         coalesce((select sum(attempts) from public.tone_accuracy_stats where user_id = p.id), 0)::int as tone_attempts,
         coalesce((select sum(attempts) from public.weekly_tone_accuracy where user_id = p.id), 0)::int as week_attempts,
         (select count(*) from public.run_log where user_id = p.id)::int as log_rows
       from public.profiles p where p.id = $1`,
      [user],
    );
    return rows[0];
  }

  const legacyRecord = async (user: string, runId: string) =>
    (
      await db.query<{ r: boolean }>(
        `select public.record_run($1, $2, $3, 'game', 100, 4, 'finished', 0.75, '{}', '{}', true, true, 5) as r`,
        [user, runId, today],
      )
    ).rows[0].r;

  /** Logged before the migration, still in run_log, retried after it. */
  const before = { user: "", runId: id() };

  beforeAll(async () => {
    db = new PGlite!();
    await db.exec(SUPABASE_STUB);
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql") && !SKIP.includes(f)).sort();
    for (const f of files.filter((f) => f < APPLIED_RUNS)) await migrate(f);
    before.user = await newUser();
    await legacyRecord(before.user, before.runId);
    await db.exec("reset role");
    for (const f of files.filter((f) => f >= APPLIED_RUNS)) await migrate(f);
    await db.exec("set role service_role");

    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    vi.doMock("@supabase/supabase-js", () => ({ createClient: client }));
    vi.resetModules();
    ({ POST } = await import("./runlog.js"));
  }, 60_000);

  afterAll(async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    vi.doUnmock("@supabase/supabase-js");
    await db?.close();
  });

  it("free: a retry of a run already trimmed from run_log changes nothing", async () => {
    const user = await newUser();
    const first = id();
    for (const runId of [first, id(), id(), id(), id(), id()]) {
      expect(await post(user, runId)).toEqual({ status: 200, body: { applied: true } });
    }
    const was = await totals(user);
    expect(was).toEqual({
      total_runs: 6, total_gates: 24, streak_current: 1, counted_runs: 6, tone_attempts: 24, week_attempts: 24, log_rows: 5,
    });
    expect(await post(user, first)).toEqual({ status: 200, body: { applied: false } });
    expect(await totals(user)).toEqual(was);
  });

  it("two posts of the same new run at once: one applies and takes one slot", async () => {
    const user = await newUser();
    const runId = id();
    const answers = await Promise.all([post(user, runId), post(user, runId)]);
    expect(answers.map((a) => a.status)).toEqual([200, 200]);
    expect(answers.map((a) => a.body)).toEqual(expect.arrayContaining([{ applied: true }, { applied: false }]));
    expect(await totals(user)).toMatchObject({ total_runs: 1, total_gates: 4, counted_runs: 1, week_attempts: 4 });
  });

  it("pro: a retry is applied once and every row is kept", async () => {
    const user = await newUser(true);
    const first = id();
    for (const runId of [first, id(), id(), id(), id(), id()]) await post(user, runId);
    const was = await totals(user);
    expect(was).toMatchObject({ total_runs: 6, counted_runs: 6, log_rows: 6 });
    expect(await post(user, first)).toEqual({ status: 200, body: { applied: false } });
    expect(await totals(user)).toEqual(was);
  });

  it("a run refused by the daily bound is not marked applied, so it can land later", async () => {
    const user = await newUser();
    await db.query("insert into public.counted_runs (user_id, day, count) values ($1, $2, 30)", [user, today]);
    const runId = id();
    expect((await post(user, runId)).status).toBe(429);
    expect(await totals(user)).toMatchObject({ total_runs: 0, counted_runs: 30, log_rows: 0 });
    await db.query("update public.counted_runs set count = 0 where user_id = $1", [user]);
    expect(await post(user, runId)).toEqual({ status: 200, body: { applied: true } });
  });

  it("a retry on a full day answers 200, not 429 (it would block the outbox)", async () => {
    const user = await newUser();
    const first = id();
    for (const runId of [first, id(), id(), id(), id(), id()]) await post(user, runId);
    await db.query("update public.counted_runs set count = 30 where user_id = $1", [user]);
    expect(await post(user, first)).toEqual({ status: 200, body: { applied: false } });
  });

  it("a run logged before the migration is still known after it", async () => {
    const was = await totals(before.user);
    expect(await post(before.user, before.runId)).toEqual({ status: 200, body: { applied: false } });
    expect(await totals(before.user)).toEqual(was);
  });

  it("the API deployed before this migration (record_run) no longer re-applies a trimmed run", async () => {
    const user = await newUser();
    const first = id();
    for (const runId of [first, id(), id(), id(), id(), id()]) expect(await legacyRecord(user, runId)).toBe(true);
    expect(await legacyRecord(user, first)).toBe(false);
    expect(await totals(user)).toMatchObject({ total_runs: 6 });
  });

  it("forgets the account's run ids after 14 days", async () => {
    const user = await newUser();
    const [old, recent] = [id(), id()];
    await db.query(
      `insert into public.applied_runs (user_id, run_id, applied_at)
       values ($1, $2, now() - interval '15 days'), ($1, $3, now() - interval '13 days')`,
      [user, old, recent],
    );
    const latest = id();
    await post(user, latest);
    const { rows } = await db.query<{ run_id: string }>("select run_id from public.applied_runs where user_id = $1", [user]);
    expect(rows.map((r) => r.run_id).sort()).toEqual([recent, latest].sort());
  });

  it.each(["anon", "authenticated"])("%s can neither read applied_runs nor apply a run", async (role) => {
    const { rows } = await db.query<{ t: boolean; f: boolean }>(
      `select has_table_privilege($1, 'public.applied_runs', 'select, insert, update, delete') as t,
         bool_or(has_function_privilege($1, p.oid, 'execute')) as f
       from pg_proc p where p.proname in ('apply_run', 'record_run')`,
      [role],
    );
    expect(rows[0]).toEqual({ t: false, f: false });
  });
});
