/**
 * Subscribes an email to the FlappyTone Kit (ConvertKit) form, and answers
 * whether the signed-in account is subscribed.
 *
 * Same shape as easy-card-balance-checker's `/api/newsletter/subscribe`: the
 * client never sees `KIT_API_KEY`, it only POSTs an email (and which form it
 * came from) here. Two required Kit calls — upsert the subscriber, then
 * attach them to the form — because Kit's v4 API splits those, plus two
 * optional ones to tag the subscriber by source; see `KIT_TAG_NAME_BY_SOURCE`
 * below. Tag *names*, not ids: `POST /v4/tags` is idempotent (returns the
 * existing tag if the name is already taken), so the env var can hold a
 * human-readable name like "FT-roadmap-signup" instead of a numeric id you'd
 * have to go find in the Kit dashboard first.
 *
 * `{action: "status"}` with the session's Bearer token answers
 * `{subscribed}`: Kit's own state for the account's email (an unsubscribe
 * link clicked in an email only changes Kit), else `profiles.marketing_consent`
 * when Kit can't be asked. A Kit answer also writes that column when it
 * disagrees, so the database follows unsubscribes. Clients cannot read that
 * column (migration 0034), so this is the only way the app learns it.
 */
import { createClient } from "@supabase/supabase-js";
import { json } from "./_json.js";

const KIT_API_BASE = "https://api.kit.com";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SITE_URL = process.env.SITE_URL || "https://flappytone.com";

/**
 * Which form a signup came from, tagged in Kit so each source shows up as a
 * separate segment rather than one undifferentiated list. The older site
 * forms (ComingSoon's roadmap section, Landing's #mobile, the old EarlyBird
 * modal) read their tag from an env var; a source with no tag just isn't
 * tagged, it still subscribes. The app's own opt-ins carry fixed names:
 * the signup checkbox, the end-of-run ask and the Settings card.
 */
const KIT_TAG_NAME_BY_SOURCE: Record<string, string | undefined> = {
  coming_soon: process.env.KIT_TAG_ID_COMING_SOON,
  mobile: process.env.KIT_TAG_ID_MOBILE,
  earlybird: process.env.KIT_TAG_ID_EARLYBIRD,
  signup: "FT-signup",
  run_ask: "FT-run-ask",
  settings: "FT-settings",
};

/** A tool's slug, as `/tools/<slug>` gives it: lower-case words and dashes. */
const TOOL_SLUG = /^[a-z0-9-]{1,40}$/;

/**
 * The Kit tags for one opt-in: the source's tag, plus `FT-tool-<slug>` when
 * the visitor came from a tool (a lead magnet). Unknown sources and bad slugs
 * add nothing.
 */
export function newsletterTagNames(source: unknown, tool: unknown): string[] {
  const names: string[] = [];
  const sourceTag = typeof source === "string" && Object.hasOwn(KIT_TAG_NAME_BY_SOURCE, source)
    ? KIT_TAG_NAME_BY_SOURCE[source]
    : undefined;
  if (sourceTag) names.push(sourceTag);
  if (typeof tool === "string" && TOOL_SLUG.test(tool)) names.push(`FT-tool-${tool}`);
  return names;
}

/**
 * Kit's answer for one email (`GET /v4/subscribers?email_address=…&status=all`):
 * true when a subscriber with that email is `active`, false when it is
 * missing or in any other state (cancelled, bounced, complained, inactive).
 */
export function kitSubscribed(email: string, data: unknown): boolean {
  const list = (data as { subscribers?: unknown } | null)?.subscribers;
  if (!Array.isArray(list)) return false;
  const want = email.trim().toLowerCase();
  return list.some((s) => {
    const row = s as { email_address?: unknown; state?: unknown };
    return typeof row.email_address === "string" && row.email_address.toLowerCase() === want && row.state === "active";
  });
}

interface KitErrorBody {
  errors?: string[];
}

async function kitRequest(
  path: string,
  apiKey: string,
  body: Record<string, unknown>,
): Promise<{ ok: boolean; status: number; data: KitErrorBody | null }> {
  const res = await fetch(`${KIT_API_BASE}${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Kit-Api-Key": apiKey,
    },
    body: JSON.stringify(body),
  });
  let data: KitErrorBody | null;
  try {
    data = (await res.json()) as KitErrorBody;
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

/** Resolves a tag name to its Kit id, creating the tag if it doesn't exist
 * yet. Returns null (rather than throwing) on any failure — tagging is
 * best-effort and must never block a signup that otherwise succeeded. */
async function resolveTagId(name: string, apiKey: string): Promise<string | null> {
  const res = await kitRequest("/v4/tags", apiKey, { name });
  const id = (res.data as { tag?: { id?: number | string } } | null)?.tag?.id;
  if (!res.ok || id == null) {
    console.error(`[newsletter] Could not resolve Kit tag "${name}"`, res.data);
    return null;
  }
  return String(id);
}

function kitErrorMessage(data: KitErrorBody | null, fallback: string): string {
  if (data && Array.isArray(data.errors) && data.errors.length > 0) {
    return data.errors.join(" ");
  }
  return fallback;
}

/** Kit's state for one email: true/false, or null when Kit can't be asked. */
async function kitStatus(email: string, apiKey: string): Promise<boolean | null> {
  try {
    const q = new URLSearchParams({ email_address: email, status: "all" });
    const res = await fetch(`${KIT_API_BASE}/v4/subscribers?${q}`, {
      headers: { Accept: "application/json", "X-Kit-Api-Key": apiKey },
    });
    if (!res.ok) {
      console.error(`[newsletter] Kit status lookup failed (${res.status})`);
      return null;
    }
    return kitSubscribed(email, await res.json());
  } catch (err) {
    console.error("[newsletter] Kit status lookup threw", err);
    return null;
  }
}

/** `{action: "status"}`: is the signed-in account subscribed? */
async function status(request: Request): Promise<Response> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[newsletter] Missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY env vars");
    return json(503, { error: "Newsletter status is temporarily unavailable." });
  }
  const match = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "");
  if (!match) return json(401, { error: "Missing or malformed Authorization header." });

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const { data: userData, error: userError } = await supabase.auth.getUser(match[1]);
  const user = userData?.user;
  if (userError || !user) return json(401, { error: "Invalid or expired session." });
  if (user.is_anonymous || !user.email) return json(403, { error: "The newsletter needs an account." });

  const apiKey = process.env.KIT_API_KEY;
  const fromKit = apiKey ? await kitStatus(user.email, apiKey) : null;
  if (fromKit !== null) {
    // Keep the saved consent in step with Kit: an unsubscribe link clicked in
    // an email only reaches Kit. Updates only a row that disagrees, so most
    // calls change nothing. Best-effort: the answer goes back either way.
    const { error: syncError } = await supabase
      .from("profiles")
      .update({ marketing_consent: fromKit, marketing_consent_at: fromKit ? new Date().toISOString() : null })
      .eq("id", user.id)
      .eq("marketing_consent", !fromKit);
    if (syncError) console.error("[newsletter] consent sync failed", syncError);
    return json(200, { subscribed: fromKit, from: "kit" });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("marketing_consent")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("[newsletter] profile read failed", profileError);
    return json(502, { error: "Could not read the newsletter status." });
  }
  return json(200, { subscribed: profile?.marketing_consent === true, from: "profile" });
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "Invalid request body." });
  }
  if ((body as Record<string, unknown> | null)?.action === "status") return status(request);

  const email =
    typeof (body as Record<string, unknown>)?.email === "string"
      ? ((body as Record<string, unknown>).email as string).trim()
      : "";
  if (!email || !EMAIL_PATTERN.test(email)) {
    return json(400, { error: "Please enter a valid email address." });
  }
  const source = (body as Record<string, unknown>)?.source;
  const tool = (body as Record<string, unknown>)?.tool;

  const apiKey = process.env.KIT_API_KEY;
  const formId = process.env.KIT_FORM_ID;
  if (!apiKey || !formId) {
    console.error("[newsletter] Missing KIT_API_KEY and/or KIT_FORM_ID env vars");
    return json(503, { error: "Newsletter signup is temporarily unavailable." });
  }

  const create = await kitRequest("/v4/subscribers", apiKey, {
    email_address: email,
    state: "active",
  });
  if (!create.ok) {
    const message = kitErrorMessage(create.data, "Could not subscribe. Please try again.");
    return json(create.status === 422 ? 422 : 502, { error: message });
  }

  const addToForm = await kitRequest(`/v4/forms/${formId}/subscribers`, apiKey, {
    email_address: email,
    referrer: `${SITE_URL}/`,
  });
  if (!addToForm.ok) {
    const message = kitErrorMessage(addToForm.data, "Could not subscribe. Please try again.");
    return json(addToForm.status === 422 ? 422 : 502, { error: message });
  }

  // Best-effort: the subscription above already succeeded, so a tagging
  // failure (or an untagged source) shouldn't fail the request or block
  // the success response the form is waiting on.
  for (const tagName of newsletterTagNames(source, tool)) {
    const tagId = await resolveTagId(tagName, apiKey);
    if (!tagId) continue;
    const tag = await kitRequest(`/v4/tags/${tagId}/subscribers`, apiKey, {
      email_address: email,
    });
    if (!tag.ok) {
      console.error(`[newsletter] Failed to tag subscriber with "${tagName}"`, tag.data);
    }
  }

  return json(200, { ok: true });
}
