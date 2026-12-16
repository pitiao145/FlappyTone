import { useEffect, useState } from "react";
import { loadReminderPrefs, saveReminderPrefs } from "../data/reminders.ts";
import { track } from "../analytics/client.ts";

/**
 * Brief 56: the streak-email ask on the end-of-run screen, once per account.
 * From the Habits Garden teardown: ask after the first reward, not at signup.
 * Shows only when the account has never answered (no `reminder_prefs` row);
 * "Not now" stores a row with the email off, so it never comes back on its
 * own (Settings can still turn it on). Renders nothing while loading or when
 * the prefs can't be read.
 */
export function ReminderAsk() {
  const [state, setState] = useState<"hidden" | "ask" | "saving" | "on" | "error">("hidden");

  useEffect(() => {
    let live = true;
    void loadReminderPrefs().then((p) => {
      if (!live || !p || p.answered) return;
      setState("ask");
      track({ type: "reminder_prompt_shown" });
    });
    return () => {
      live = false;
    };
  }, []);

  if (state === "hidden") return null;

  const answer = async (optIn: boolean) => {
    setState("saving");
    const saved = await saveReminderPrefs(optIn, "first_run");
    if (!saved) setState("error");
    else setState(saved.optIn ? "on" : "hidden");
  };

  if (state === "on") {
    return (
      <section className="go-remind go-remind-done" aria-live="polite">
        <Envelope seal="check" />
        <p className="go-remind-copy">
          <strong>Reminder on.</strong> Turn it off anytime in Settings.
        </p>
      </section>
    );
  }

  return (
    <section className="go-remind" aria-live="polite">
      <span className="go-remind-stars" aria-hidden />
      <Envelope />
      <div className="go-remind-body">
        <p className="go-remind-eyebrow">🔥 Keep your streak</p>
        <p className="go-remind-title">Want 1 reminder a day?</p>
        <p className="go-remind-copy">We&rsquo;ll email you only when your streak is about to end.</p>
        {state === "error" && <p className="go-remind-copy go-remind-error">Couldn&rsquo;t save that. Try again?</p>}
        <div className="go-remind-actions">
          <button type="button" className="go-remind-yes" disabled={state === "saving"} onClick={() => void answer(true)}>
            Yes, remind me
          </button>
          <button type="button" className="go-remind-no" disabled={state === "saving"} onClick={() => void answer(false)}>
            Not now
          </button>
        </div>
      </div>
    </section>
  );
}

/**
 * A paper envelope with a seal: a flame (the streak ask), a star (the
 * newsletter ask), or a check once the answer is yes.
 */
export function Envelope({ seal = "flame" }: { seal?: "flame" | "star" | "check" }) {
  const sealed = seal === "check";
  return (
    <svg className="go-remind-envelope" viewBox="0 0 64 52" aria-hidden="true">
      <rect x="3" y="9" width="58" height="40" rx="5" fill="#f7f1e3" stroke="#241d15" strokeWidth="3" />
      <path d="M5 12l27 20 27-20" fill="none" stroke="#241d15" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="32" cy="31" r="10" fill={sealed ? "#2c8f61" : "#e0a526"} stroke="#241d15" strokeWidth="2.5" />
      {sealed ? (
        <path d="M27 31l3.5 3.5L37.5 27" fill="none" stroke="#f7f1e3" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      ) : seal === "star" ? (
        <path d="M32 24l2.1 4.4 4.8.6-3.5 3.3.9 4.7-4.3-2.3-4.3 2.3.9-4.7-3.5-3.3 4.8-.6z" fill="#c9481f" />
      ) : (
        <path d="M32 24.5c3.6 3 5 5.4 5 8a5 5 0 0 1-10 0c0-1.6.8-3 2-4 .2 1.5 1 2.3 2 2.5-.6-2.4.1-4.6 1-6.5z" fill="#c9481f" />
      )}
    </svg>
  );
}
