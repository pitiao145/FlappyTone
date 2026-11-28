/**
 * Streak reminder (brief 56): the pure parts of `api/remind.ts`.
 *
 * Who gets an email this hour (`decide`), and what it says (`buildEmail`).
 * No I/O here, so the rule is unit-tested across time zones.
 *
 * The rule, per opted-in, not-paused account:
 * - it is `remind_hour` (default 19:00) or later in the player's time zone;
 * - no reminder was sent on that local day yet (max 1 a day);
 * - the streak is at risk: `streak_last_day` = local yesterday, streak >= 1
 *   (never a broken or empty streak);
 * - no counted run today yet.
 * Before each send, the previous reminder is scored: no counted run on its
 * day = ignored. The 3rd ignored in a row sends one last "pausing" email and
 * pauses the reminders.
 *
 * This module and `remind.ts` never touch the newsletter: a reminder
 * unsubscribe must not reach the newsletter list (`_remind.test.ts` checks).
 */

export const SITE_URL = process.env.SITE_URL || "https://flappytone.com";
export const FROM = "Pierre from FlappyTone <pierre@flappytone.com>";
export const REPLY_TO = "pierre@flappytone.com";
/** Ignored reminders in a row before the reminders pause themselves. */
export const MAX_IGNORED = 3;

export interface Candidate {
  user_id: string;
  email: string;
  time_zone: string | null;
  streak_current: number;
  streak_last_day: string | null;
  remind_hour: number;
  ignored_count: number;
  last_sent_day: string | null;
  unsub_token: string;
  /** Local days with at least one counted run, recent ones only. */
  run_days: string[];
  /** A counted run on `last_sent_day`. */
  played_last_sent: boolean;
}

export type Decision =
  | { kind: "skip"; reason: "no_time_zone" | "sent_today" | "too_early" | "not_at_risk" | "played_today" }
  | { kind: "send" | "pause"; day: string; ignored: number };

/** True for a time zone this runtime knows ("Asia/Taipei"). */
export function isTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The local date (YYYY-MM-DD) and hour (0-23) at `now` in `tz`. */
export function localParts(now: Date, tz: string): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { day: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) % 24 };
}

/** The calendar day before `day` (YYYY-MM-DD). */
export function dayBefore(day: string): string {
  const t = new Date(`${day}T00:00:00.000Z`).getTime() - 24 * 60 * 60 * 1000;
  return new Date(t).toISOString().slice(0, 10);
}

export function decide(c: Candidate, now: Date): Decision {
  if (!c.time_zone || !isTimeZone(c.time_zone)) return { kind: "skip", reason: "no_time_zone" };
  const { day, hour } = localParts(now, c.time_zone);
  if (c.last_sent_day === day) return { kind: "skip", reason: "sent_today" };
  if (hour < c.remind_hour) return { kind: "skip", reason: "too_early" };
  if (c.streak_current < 1 || c.streak_last_day !== dayBefore(day)) {
    return { kind: "skip", reason: "not_at_risk" };
  }
  if (c.run_days.includes(day)) return { kind: "skip", reason: "played_today" };
  const ignored = c.last_sent_day == null ? 0 : c.played_last_sent ? 0 : c.ignored_count + 1;
  return { kind: ignored >= MAX_IGNORED ? "pause" : "send", day, ignored };
}

export function unsubUrl(token: string): string {
  return `${SITE_URL}/api/remind?action=unsub&t=${encodeURIComponent(token)}`;
}

export interface Email {
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plain email, no tracking pixel. `kind: "pause"` is the last one before pausing. */
export function buildEmail(kind: "send" | "pause", streak: number, token: string): Email {
  const unsub = unsubUrl(token);
  const play = `${SITE_URL}/app?src=remind`;
  const why =
    "You get this because you turned on streak reminders in FlappyTone. Max 1 a day, only when your streak is about to end.";
  let subject: string;
  let lines: string[];
  let link: { label: string; url: string };
  if (kind === "send") {
    subject = streak >= 2 ? `Your ${streak}-day streak ends tonight` : "Your streak ends tonight";
    lines = ["One run keeps it."];
    link = { label: "Play now", url: play };
  } else {
    subject = "Pausing your streak reminders";
    lines = [
      `Your ${streak >= 2 ? `${streak}-day ` : ""}streak ends tonight. One run keeps it.`,
      "You didn't play after the last 3 reminders, so this is the last one. Turn them back on anytime in Settings.",
    ];
    link = { label: "Play now", url: play };
  }
  const text = [...lines, "", `${link.label}: ${link.url}`, "", "Pierre", "", "--", why, `Turn off: ${unsub}`].join(
    "\n",
  );
  const html = `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:16px;line-height:1.5;color:#222;max-width:480px;margin:0 auto;padding:24px 16px">
${lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join("\n")}
<p style="margin:20px 0"><a href="${esc(link.url)}" style="display:inline-block;background:#1c7a63;color:#f7f1e3;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:999px;border:2px solid #241d15">${esc(link.label)} →</a></p>
<p style="margin:0 0 24px">Pierre</p>
<p style="margin:0;font-size:13px;color:#777">${esc(why)} <a href="${esc(unsub)}" style="color:#777">Turn off reminders</a></p>
</body></html>`;
  return {
    subject,
    text,
    html,
    headers: {
      "List-Unsubscribe": `<${unsub}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
