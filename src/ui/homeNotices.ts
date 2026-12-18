import { accountStorage } from "../lib/accountStorage.ts";
import { loadStreakState, streakStatus, type StreakStatus } from "../game/streak.ts";
import { flappedYear } from "../flapped/slides.ts";

/** One row in the Play-home bell. */
export interface HomeNotice {
  /** Stable id: a seen id never makes the dot come back. Streak ids carry a date/day. */
  id: string;
  kind: "streak" | "new";
  title: string;
  body?: string;
  /** Streak notices start a run; "new" items open their update page; "flapped" opens the year recap (brief 64). */
  action: "play" | "update" | "flapped";
  /** Only for "new" items: the recap shown on the update page. */
  update?: UpdateNote;
}

/** A product update: a small recap with a date and a version. */
export interface UpdateNote {
  date: string; // YYYY-MM-DD
  version: string;
  summary: string;
  points: string[];
}

/**
 * "What's new" items, newest first. To add one: push a line here, e.g.
 * `{ id, kind: "new", action: "update", title, body, update: { date, version, summary, points: [...] } }`.
 */
export const WHATS_NEW: HomeNotice[] = [
  {
    id: "2026-12-11-bell",
    kind: "new",
    action: "update",
    title: "New: the bell",
    body: "Streak alerts and news land here.",
    update: {
      date: "2026-12-11",
      version: "1.12",
      summary: "The Play home has a bell now.",
      points: [
        "Streak alerts: when your streak is about to end, ends, or hits a milestone.",
        "Product news shows up here too, with a short recap.",
        "Tap a streak alert to start a run. Tap news to read the recap.",
        "Turn on email streak reminders from the link at the bottom of the bell.",
      ],
    },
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
        action: "play",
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
        action: "play",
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
        action: "play",
        title: `${s.current}-day streak!`,
        body: "Nice. Keep it going.",
      },
    ];
  }
  return [];
}

/**
 * Dev only: `?bell=risk|broken|milestone` fakes a streak state so the streak
 * notices can be tested. Never in the production bundle (import.meta.env.DEV).
 * Preview ids are unique per load, so they always show as new.
 */
function previewNotices(now: Date): HomeNotice[] | null {
  if (!import.meta.env.DEV || typeof window === "undefined") return null;
  const v = new URLSearchParams(window.location.search).get("bell");
  const nonce = `-preview-${Date.now()}`;
  const fake =
    v === "risk"
      ? streakNotices({ state: "at_risk", current: 6, best: 6 }, "", now)
      : v === "broken"
        ? streakNotices({ state: "broken", current: 0, best: 6 }, "2026-01-01", now)
        : v === "milestone"
          ? streakNotices({ state: "done_today", current: 7, best: 7 }, "", now)
          : null;
  return fake && fake.map((n) => ({ ...n, id: n.id + nonce }));
}

/** Brief 64: "Your <year>, Flapped", only while the story is open (Dec 26 to Jan 15). */
export function flappedNotices(now = new Date()): HomeNotice[] {
  const year = flappedYear(now);
  if (year === null) return [];
  return [
    {
      id: `flapped-${year}`,
      kind: "new",
      action: "flapped",
      title: `Your ${year}, Flapped is here`,
      body: "Your year in tones. Tap to watch.",
    },
  ];
}

export function currentNotices(now = new Date()): HomeNotice[] {
  const streak =
    previewNotices(now) ?? streakNotices(streakStatus(), loadStreakState().lastPlayedDate, now);
  const gone = loadDismissed();
  return [...streak, ...flappedNotices(now), ...WHATS_NEW].filter((n) => !gone.includes(n.id));
}

const GONE_KEY = "flappytone.bellCleared.v1";

export function loadDismissed(): string[] {
  try {
    const raw = accountStorage.getItem(GONE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Clears notices from the panel for good (streak ids carry a day, so a new day's notice still shows). */
export function dismiss(ids: string[]): void {
  const next = [...new Set([...loadDismissed(), ...ids])].slice(-60);
  try {
    accountStorage.setItem(GONE_KEY, JSON.stringify(next));
  } catch {
    // Blocked/full storage: they come back next visit.
  }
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
