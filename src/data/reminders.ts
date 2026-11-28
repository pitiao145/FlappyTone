/**
 * The streak-email opt-in (brief 56). Reads the player's own
 * `reminder_prefs` row (owner-only RLS select); writes go through
 * `api/remind?action=prefs` (the table has no client write policy).
 *
 * Separate from the newsletter consent (`profiles.marketing_consent`), which
 * this module never touches.
 *
 * Never throws (the `src/data/` contract): a failure returns null and the
 * card or toggle simply doesn't change.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase, warn } from "./supabase.ts";
import { track } from "../analytics/client.ts";

export interface ReminderPrefs {
  /** The player has answered the ask (a row exists): the end-of-run card stays hidden. */
  answered: boolean;
  optIn: boolean;
  /** Paused after 3 ignored reminders; turning it on again clears it. */
  paused: boolean;
}

export type ReminderSource = "first_run" | "settings";

/** Dev-only prefs for brief 54's shots page (no account there): `flappytone.devremind` =
 * "ask" | "on" | "off" | "paused". Dropped from production by the `import.meta.env.DEV`
 * guard (CLAUDE.md rule 7), like `flappytone.devtier`. */
function devPrefs(): ReminderPrefs | null {
  if (import.meta.env.DEV) {
    try {
      const raw = localStorage.getItem("flappytone.devremind");
      if (raw === "ask") return { answered: false, optIn: false, paused: false };
      if (raw === "on") return { answered: true, optIn: true, paused: false };
      if (raw === "off") return { answered: true, optIn: false, paused: false };
      if (raw === "paused") return { answered: true, optIn: true, paused: true };
    } catch {
      // ignore
    }
  }
  return null;
}

/** The player's prefs, or null when they can't be read (no session, offline). */
export async function loadReminderPrefs(): Promise<ReminderPrefs | null> {
  if (import.meta.env.DEV) {
    const dev = devPrefs();
    if (dev) return dev;
  }
  try {
    const supabase = getSupabase();
    if (!supabase) return null;
    const { data: session } = await supabase.auth.getSession();
    const userId = session.session?.user.id;
    if (!userId || session.session?.user.is_anonymous) return null;
    // Untyped until database.types.ts is regenerated after migration 0038.
    const { data, error } = await (supabase as unknown as SupabaseClient)
      .from("reminder_prefs")
      .select("email_opt_in, paused_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      warn("reminders", "read failed", error);
      return null;
    }
    if (!data) return { answered: false, optIn: false, paused: false };
    return { answered: true, optIn: data.email_opt_in === true, paused: data.paused_at != null };
  } catch (err) {
    warn("reminders", "read threw", err);
    return null;
  }
}

/** Turns the streak email on or off. Returns the saved prefs, or null on failure. */
export async function saveReminderPrefs(optIn: boolean, source: ReminderSource): Promise<ReminderPrefs | null> {
  if (import.meta.env.DEV && devPrefs()) {
    try {
      localStorage.setItem("flappytone.devremind", optIn ? "on" : "off");
    } catch {
      // ignore
    }
    return { answered: true, optIn, paused: false };
  }
  try {
    const supabase = getSupabase();
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return null;
    const res = await fetch("/api/remind?action=prefs", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ optIn, source }),
    });
    if (!res.ok) {
      warn("reminders", `save failed: ${res.status}`);
      return null;
    }
    const body = (await res.json()) as { optIn?: boolean; paused?: boolean };
    track(optIn ? { type: "reminder_opt_in", source } : { type: "reminder_opt_out", source });
    return { answered: true, optIn: body.optIn === true, paused: body.paused === true };
  } catch (err) {
    warn("reminders", "save threw", err);
    return null;
  }
}

/** The app was opened from the reminder's link (`?src=remind`): fire once, then clean the URL. */
export function noteReminderClick(): void {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get("src") !== "remind") return;
    track({ type: "reminder_click" });
    q.delete("src");
    const search = q.toString();
    history.replaceState(null, "", `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`);
  } catch {
    /* no window (tests) */
  }
}
