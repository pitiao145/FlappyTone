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
      <section className="go-card go-remind go-remind-done" aria-live="polite">
        <p className="go-remind-copy">✓ Reminder on. Turn it off anytime in Settings.</p>
      </section>
    );
  }

  return (
    <section className="go-card go-remind" aria-live="polite">
      <p className="go-remind-title">Want 1 reminder a day?</p>
      <p className="go-remind-copy">We&rsquo;ll email you only when your streak is about to end.</p>
      {state === "error" && <p className="go-remind-copy go-remind-error">Couldn&rsquo;t save that. Try again?</p>}
      <div className="go-recal-actions">
        <button type="button" className="go-btn-primary" disabled={state === "saving"} onClick={() => void answer(true)}>
          Yes, remind me
        </button>
        <button type="button" className="go-btn-ghost" disabled={state === "saving"} onClick={() => void answer(false)}>
          Not now
        </button>
      </div>
    </section>
  );
}
