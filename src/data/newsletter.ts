/**
 * The newsletter (Kit) from the app's side: is this account subscribed, has
 * this browser already asked, and which tool sent the visitor. Subscribing
 * itself is `recordMarketingConsent()` in `account.ts`.
 *
 * Three places offer it (Pierre, 16 Dec 2026): the checkbox on the Sign up
 * card (Google and email alike), a one-time ask on the end-of-run screen
 * (`NewsletterAsk.tsx`), and the Settings card. Never throws (hard rule 10).
 */
import { currentAccountId } from "../lib/accountStorage.ts";
import { getSupabase, warn } from "./supabase.ts";

/** Where an opt-in happened. Each is its own Kit tag (`api/newsletter.ts`). */
export type NewsletterSource = "signup" | "run_ask" | "settings";

/** The one sentence all three places promise. */
export const NEWSLETTER_CHECKBOX = "Send me useful tone tips and exclusive updates";

/**
 * Whether the signed-in account is subscribed: Kit's own state (so an
 * unsubscribe link clicked in an email counts), or the account's saved
 * consent when Kit can't be asked. Null when it can't be known (no account,
 * offline, server error).
 */
export async function loadNewsletterStatus(): Promise<boolean | null> {
  // Dev only (`npm run dev` has no api/): `flappytone.devnewsletter` = "on" | "off",
  // like `flappytone.devremind`. Dropped from production (hard rule 7).
  if (import.meta.env.DEV) {
    try {
      const raw = localStorage.getItem("flappytone.devnewsletter");
      if (raw === "on" || raw === "off") return raw === "on";
    } catch {
      // ignore
    }
  }
  const supabase = getSupabase();
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return null;
    const res = await fetch("/api/newsletter", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "status" }),
    });
    if (!res.ok) {
      warn("newsletter", `status check failed (${res.status})`);
      return null;
    }
    const body = (await res.json()) as { subscribed?: unknown };
    if (typeof body.subscribed !== "boolean") return null;
    rememberNewsletterStatus(currentAccountId(), body.subscribed);
    return body.subscribed;
  } catch (err) {
    warn("newsletter", "status check threw", err);
    return null;
  }
}

const STATUS_KEY = "flappytone.newsletterStatus.v1";

/**
 * The last status this browser saw for this account, so the Settings card
 * renders at once and does not jump when the fresh answer lands. Undefined
 * when never seen here.
 */
export function cachedNewsletterStatus(
  userId: string | null,
  storage: Storage | null = safeStorage(),
): boolean | undefined {
  if (!userId || !storage) return undefined;
  try {
    const raw = storage.getItem(`${STATUS_KEY}.${userId}`);
    return raw === "1" ? true : raw === "0" ? false : undefined;
  } catch {
    return undefined;
  }
}

/** Saves the latest known status for this account (see `cachedNewsletterStatus`). */
export function rememberNewsletterStatus(
  userId: string | null,
  subscribed: boolean,
  storage: Storage | null = safeStorage(),
): void {
  if (!userId || !storage) return;
  try {
    storage.setItem(`${STATUS_KEY}.${userId}`, subscribed ? "1" : "0");
  } catch {
    // Private mode or a full quota: the card just waits for the fresh answer.
  }
}

const ASKED_KEY = "flappytone.newsletterAsked.v1";

function askedKey(userId: string): string {
  return `${ASKED_KEY}.${userId}`;
}

/** Whether this browser already showed this account the end-of-run ask. */
export function newsletterAsked(userId: string | null, storage: Storage | null = safeStorage()): boolean {
  if (!userId || !storage) return true; // can't remember an answer: don't ask
  try {
    return storage.getItem(askedKey(userId)) !== null;
  } catch {
    return true;
  }
}

/** Remembers that this account answered (or subscribed elsewhere), so the ask never shows again here. */
export function markNewsletterAsked(userId: string | null, storage: Storage | null = safeStorage()): void {
  if (!userId || !storage) return;
  try {
    storage.setItem(askedKey(userId), String(Date.now()));
  } catch {
    // Private mode or a full quota: the ask may show once more. Harmless.
  }
}

/**
 * The tool slug an `/app` link came from (`?src=/tools/<slug>`), for the
 * `FT-tool-<slug>` Kit tag; null for any other entry.
 */
export function newsletterTool(search: string): string | null {
  const src = new URLSearchParams(search).get("src") ?? "";
  const m = /^\/tools\/([a-z0-9-]{1,40})\/?$/.exec(src);
  return m ? m[1] : null;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
