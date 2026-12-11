import { useEffect, useRef, useState } from "react";
import { BellRingingIcon } from "./icons.tsx";
import { currentNotices, loadSeen, markSeen, unreadCount, type HomeNotice } from "./homeNotices.ts";
import { useSessionVersion } from "../data/sessionVersion.ts";

interface Props {
  /** Opens Settings at the streak-reminder toggle. */
  onReminders: () => void;
  /** A row was tapped: GameApp starts a run or opens the update page. */
  onOpen: (notice: HomeNotice) => void;
}

/**
 * Play home's notification bell: streak notices + "what's new" (see
 * homeNotices.ts). Dot while any item is unseen; opening marks them all seen
 * (localStorage, per account).
 */
export function HomeBell({ onReminders, onOpen }: Props) {
  const version = useSessionVersion();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<string[]>(() => loadSeen());
  const [notices, setNotices] = useState<HomeNotice[]>(() => currentNotices());
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNotices(currentNotices());
    setSeen(loadSeen());
  }, [version]);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const unread = unreadCount(notices, seen);

  const toggle = () => {
    if (!open) setSeen(markSeen(notices.map((n) => n.id)));
    setOpen(!open);
  };

  return (
    <div className="home-bell" ref={root}>
      <button
        type="button"
        className="home-bell-btn"
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        aria-expanded={open}
        onClick={toggle}
      >
        <BellRingingIcon />
        {unread > 0 && <span className="home-bell-dot" data-testid="bell-dot" />}
      </button>
      {open && (
        <div className="home-bell-menu" role="dialog" aria-label="Notifications">
          <h2 className="home-bell-head">Notifications</h2>
          <ul>
            {notices.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className="home-bell-item"
                  onClick={() => {
                    setOpen(false);
                    onOpen(n);
                  }}
                >
                  <span className="home-bell-ico" aria-hidden="true">{n.kind === "streak" ? "🔥" : "✨"}</span>
                  <span className="home-bell-text">
                    <strong>{n.title}</strong>
                    {n.body && <span>{n.body}</span>}
                  </span>
                  <span className="home-bell-go" aria-hidden="true">{n.action === "play" ? "Play" : "›"}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="home-bell-link" onClick={onReminders}>
            Email streak reminders →
          </button>
        </div>
      )}
    </div>
  );
}
