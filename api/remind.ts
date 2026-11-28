/**
 * Streak reminder email (brief 56). One function, three actions:
 *
 * - `POST ?action=send` — the hourly pg_cron call (migration 0039), guarded by
 *   the `x-remind-secret` header (= env `REMIND_CRON_SECRET`). Picks who is
 *   due with `decide()` (`_remind.ts`), claims the day in `reminder_prefs`
 *   (so a second call in the same hour can't send twice), then sends through
 *   the Resend HTTP API (env `RESEND_REMIND_API_KEY`).
 * - `GET|POST ?action=unsub&t=<token>` — the unsubscribe link. GET shows a
 *   page with a confirm button (link scanners open GETs, so a GET changes
 *   nothing). POST turns reminders off; mail apps' one-click button
 *   (RFC 8058, `List-Unsubscribe-Post`) posts here too.
 * - `POST ?action=prefs` — the signed-in player's own toggle (opt-in card at
 *   the end of a run, Settings). Bearer token, no anonymous users.
 *
 * `reminder_prefs` has no client write policy: this is its only writer
 * (hard rule 11). The newsletter consent is never read or written here.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";
import { json } from "./_json.js";
import { FROM, REPLY_TO, buildEmail, decide, type Candidate } from "./_remind.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Resend's default rate limit is 2 requests a second. */
const SEND_GAP_MS = 600;

function admin(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("[remind] Missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY env vars");
    return null;
  }
  return createClient(url, key);
}

function page(status: number, title: string, body: string): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · FlappyTone</title></head>
<body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:17px;line-height:1.5;color:#222;background:#fdf6e3;max-width:440px;margin:0 auto;padding:48px 16px;text-align:center">
<h1 style="font-size:22px;margin:0 0 12px">${title}</h1>${body}
</body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

function secretOk(given: string | null): boolean {
  const want = process.env.REMIND_CRON_SECRET;
  if (!want || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---- unsubscribe

function unsubToken(url: URL): string | null {
  const t = url.searchParams.get("t") ?? "";
  return UUID_RE.test(t) ? t : null;
}

const BTN =
  "font:inherit;font-weight:700;background:#1c7a63;color:#f7f1e3;border:2px solid #241d15;border-radius:999px;padding:12px 22px;cursor:pointer";

function unsubConfirmPage(url: URL): Response {
  const t = unsubToken(url);
  if (!t) return page(400, "This link doesn't work", "<p>Turn reminders off in FlappyTone → Settings instead.</p>");
  return page(
    200,
    "Turn off streak reminders?",
    `<p>You'll stop getting the streak email. Nothing else changes.</p>
<form method="post" action="/api/remind?action=unsub&amp;t=${t}"><button type="submit" style="${BTN}">Turn off reminders</button></form>`,
  );
}

async function unsubscribe(url: URL): Promise<Response> {
  const t = unsubToken(url);
  if (!t) return page(400, "This link doesn't work", "<p>Turn reminders off in FlappyTone → Settings instead.</p>");
  const supabase = admin();
  if (!supabase) return page(503, "Please try again later", "<p>Something went wrong on our side.</p>");
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("reminder_prefs")
    .update({ email_opt_in: false, opt_out_at: now, updated_at: now })
    .eq("unsub_token", t);
  if (error) {
    console.error("[remind] unsubscribe failed", error);
    return page(502, "Please try again", "<p>We couldn't turn reminders off just now.</p>");
  }
  return page(
    200,
    "Reminders are off",
    `<p>You won't get the streak email again. Turn it back on anytime in Settings.</p><p><a href="/app" style="color:#222">Back to FlappyTone</a></p>`,
  );
}

// ---- prefs (signed-in player)

async function updatePrefs(request: Request): Promise<Response> {
  const supabase = admin();
  if (!supabase) return json(503, { error: "Reminders are temporarily unavailable." });
  const match = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "");
  if (!match) return json(401, { error: "Missing or malformed Authorization header." });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json(400, { error: "Invalid request body." });
  }
  const optIn = body?.optIn;
  const source = body?.source;
  if (typeof optIn !== "boolean") return json(400, { error: "optIn must be a boolean." });
  if (source !== "first_run" && source !== "settings") return json(400, { error: "source is invalid." });

  const { data: userData, error: userError } = await supabase.auth.getUser(match[1]);
  const user = userData?.user;
  if (userError || !user) return json(401, { error: "Invalid or expired session." });
  if (user.is_anonymous) return json(403, { error: "Reminders need an account." });

  const now = new Date().toISOString();
  const row: Record<string, unknown> = optIn
    ? {
        user_id: user.id,
        email_opt_in: true,
        opt_in_at: now,
        opt_in_source: source,
        opt_out_at: null,
        paused_at: null,
        ignored_count: 0,
        updated_at: now,
      }
    : { user_id: user.id, email_opt_in: false, opt_out_at: now, updated_at: now };
  const { data, error } = await supabase
    .from("reminder_prefs")
    .upsert(row, { onConflict: "user_id" })
    .select("email_opt_in, paused_at")
    .single();
  if (error) {
    console.error("[remind] prefs upsert failed", error);
    return json(502, { error: "Could not save your reminder setting." });
  }
  return json(200, { optIn: data.email_opt_in === true, paused: data.paused_at != null });
}

// ---- hourly send

async function sendOne(apiKey: string, to: string, email: ReturnType<typeof buildEmail>, key: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
      // Resend drops a repeat with the same key (24h), a second guard against doubles.
      "idempotency-key": key,
    },
    body: JSON.stringify({
      from: FROM,
      to: [to],
      reply_to: REPLY_TO,
      subject: email.subject,
      text: email.text,
      html: email.html,
      headers: email.headers,
      tags: [{ name: "category", value: "streak_reminder" }],
    }),
  });
  if (!res.ok) {
    let detail: unknown = null;
    try {
      detail = await res.json();
    } catch {
      /* no body */
    }
    console.error(`[remind] Resend ${res.status}`, detail);
  }
  return res.ok;
}

async function sendDue(request: Request): Promise<Response> {
  if (!secretOk(request.headers.get("x-remind-secret"))) return json(401, { error: "Unauthorized." });
  const supabase = admin();
  const apiKey = process.env.RESEND_REMIND_API_KEY;
  if (!supabase || !apiKey) {
    if (!apiKey) console.error("[remind] Missing RESEND_REMIND_API_KEY");
    return json(503, { error: "Reminders are not configured." });
  }

  const { data, error } = await supabase.rpc("reminder_candidates");
  if (error) {
    console.error("[remind] candidates failed", error);
    return json(502, { error: "Could not read candidates." });
  }
  const now = new Date();
  const counts = { candidates: 0, sent: 0, paused: 0, failed: 0, skipped: {} as Record<string, number> };
  const rows = (data ?? []) as Candidate[];
  counts.candidates = rows.length;
  let first = true;
  for (const c of rows) {
    const d = decide(c, now);
    if (d.kind === "skip") {
      counts.skipped[d.reason] = (counts.skipped[d.reason] ?? 0) + 1;
      continue;
    }
    // Claim the day first: only one call can move last_sent_day to today.
    const stamp = now.toISOString();
    const { data: claimed, error: claimError } = await supabase
      .from("reminder_prefs")
      .update({
        last_sent_day: d.day,
        last_sent_at: stamp,
        ignored_count: d.ignored,
        updated_at: stamp,
        ...(d.kind === "pause" ? { paused_at: stamp } : {}),
      })
      .eq("user_id", c.user_id)
      .eq("email_opt_in", true)
      .or(`last_sent_day.is.null,last_sent_day.lt.${d.day}`)
      .select("user_id");
    if (claimError || !claimed || claimed.length === 0) {
      if (claimError) console.error("[remind] claim failed", claimError);
      continue;
    }
    if (!first) await new Promise((r) => setTimeout(r, SEND_GAP_MS));
    first = false;
    const ok = await sendOne(apiKey, c.email, buildEmail(d.kind, c.streak_current, c.unsub_token), `remind-${c.user_id}-${d.day}`);
    if (ok) {
      if (d.kind === "pause") counts.paused++;
      else counts.sent++;
    } else {
      counts.failed++;
      // Give the day back so the next hour retries.
      const { error: undoError } = await supabase
        .from("reminder_prefs")
        .update({
          last_sent_day: c.last_sent_day,
          ignored_count: c.ignored_count,
          paused_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", c.user_id);
      if (undoError) console.error("[remind] undo failed", undoError);
    }
  }
  console.log("[remind] run", JSON.stringify(counts));
  return json(200, counts);
}

// ---- routes

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.searchParams.get("action") === "unsub") return unsubConfirmPage(url);
  return json(404, { error: "Not found." });
}

export async function POST(request: Request): Promise<Response> {
  const url = new URL(request.url);
  switch (url.searchParams.get("action")) {
    case "send":
      return sendDue(request);
    case "unsub":
      return unsubscribe(url);
    case "prefs":
      return updatePrefs(request);
    default:
      return json(404, { error: "Not found." });
  }
}
