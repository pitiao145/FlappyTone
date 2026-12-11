import { accountStorage } from "../lib/accountStorage.ts";
import { loadStreakState, streakStatus, type StreakStatus } from "../game/streak.ts";

/** One row in the Play-home bell. */
export interface HomeNotice {
  /** Stable id: a seen id never makes the dot come back. Streak ids carry a date/day. */
  id: string;
  kind: "streak" | "new";
  title: string;
  body?: string;
}

/**
 * "What's new" items, newest first. To add one: push a line here, e.g.
 * `{ id: "2026-12-20-pairs", kind: "new", title: "Tone pairs is live", body: "Try it in Modes." }`.
 */
export const WHATS_NEW: HomeNotice[] = [
  {
    id: "2026-12-11-bell",
    kind: "new",
    title: "New: the bell",
    body: "Streak alerts and news land here.",
  },
];

/** Streak lengths worth a "nice" notice. */
export const MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365];

function fmt(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Streak notices for the current streak state, read against `now`'s local day
 * (pass a date to test). At risk / broken / milestone; "none" and a plain
 * "done today" show nothing.
 */
export function streakNotices(
  s: Pick<StreakStatus, "state" | "current" | "best">,
  lastPlayed: string,
  now = new Date(),
): HomeNotice[] {
  const day = fmt(now);
  if (s.state === "at_risk") {
    return [
      {
        id: `streak-risk-${day}`,
        kind: "streak",
        title: `Your ${s.current}-day streak ends today`,
        body: "One run keeps it alive.",
      },
    ];
  }
  if (s.state === "broken" && s.best > 0) {
    return [
      {
        id: `streak-broken-${lastPlayed}`,
        kind: "streak",
        title: "Your streak ended",
        body: "Play a run today to start a new one.",
      },
    ];
  }
  if (s.state === "done_today" && MILESTONES.includes(s.current)) {
    return [
      {
        id: `streak-milestone-${s.current}-${day}`,
        kind: "streak",
        title: `${s.current}-day streak!`,
        body: "Nice. Keep it going.",
      },
    ];
  }
  return [];
}

export function currentNotices(now = new Date()): HomeNotice[] {
  return [...streakNotices(streakStatus(), loadStreakState().lastPlayedDate, now), ...WHATS_NEW];
}

const SEEN_KEY = "flappytone.bellSeen.v1";

export function loadSeen(): string[] {
  try {
    const raw = accountStorage.getItem(SEEN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function markSeen(ids: string[]): string[] {
  const next = [...new Set([...loadSeen(), ...ids])].slice(-60);
  try {
    accountStorage.setItem(SEEN_KEY, JSON.stringify(next));
  } catch {
    // Blocked/full storage: the dot just comes back next visit.
  }
  return next;
}

export function unreadCount(notices: HomeNotice[], seen: string[]): number {
  return notices.filter((n) => !seen.includes(n.id)).length;
}
