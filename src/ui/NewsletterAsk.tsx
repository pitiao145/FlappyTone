import { useEffect, useState } from "react";
import { recordMarketingConsent } from "../data/account.ts";
import { loadNewsletterStatus, markNewsletterAsked, newsletterAsked, rememberNewsletterStatus } from "../data/newsletter.ts";
import { loadReminderPrefs } from "../data/reminders.ts";
import { currentAccountId } from "../lib/accountStorage.ts";
import { track } from "../analytics/client.ts";
import { Envelope } from "./ReminderAsk.tsx";

/**
 * The newsletter ask on the end-of-run screen (Pierre, 16 Dec 2026). Catches
 * the accounts that never saw the Sign up checkbox (Google sign-ups before
 * it moved) or left it unticked.
 *
 * Never on the same screen as the streak-reminder ask: it waits until the
 * account has answered that one (on an earlier run). Then once per account
 * per browser (`newsletterAsked`), only while the account is not subscribed.
 * Shows nothing while loading or when anything can't be read.
 */
export function NewsletterAsk() {
  const [state, setState] = useState<"hidden" | "ask" | "saving" | "on" | "error">("hidden");
  const [userId] = useState(() => currentAccountId());

  useEffect(() => {
    let live = true;
    if (newsletterAsked(userId)) return;
    void (async () => {
      const prefs = await loadReminderPrefs();
      // Unanswered (or unreadable): the reminder ask owns this screen.
      if (!live || !prefs?.answered) return;
      const subscribed = await loadNewsletterStatus();
      if (!live || subscribed !== false) return;
      setState("ask");
      markNewsletterAsked(userId);
      track({ type: "newsletter_prompt_shown" });
    })();
    return () => {
      live = false;
    };
  }, [userId]);

  if (state === "hidden") return null;

  const yes = async () => {
    setState("saving");
    const ok = await recordMarketingConsent(true, { source: "run_ask" });
    if (!ok) {
      setState("error");
      return;
    }
    rememberNewsletterStatus(userId, true);
    track({ type: "newsletter_opt_in", source: "run_ask" });
    setState("on");
  };

  const no = () => {
    track({ type: "newsletter_prompt_dismissed" });
    setState("hidden");
  };

  if (state === "on") {
    return (
      <section className="go-remind go-remind-done" aria-live="polite">
        <Envelope seal="check" />
        <p className="go-remind-copy">
          <strong>You&rsquo;re in.</strong> Watch your inbox for tone tips.
        </p>
      </section>
    );
  }

  return (
    <section className="go-remind" aria-live="polite">
      <span className="go-remind-stars" aria-hidden />
      <Envelope seal="star" />
      <div className="go-remind-body">
        <p className="go-remind-eyebrow">📬 Free tips</p>
        <p className="go-remind-title">Want useful tone tips?</p>
        <p className="go-remind-copy">Plus product news and subscriber-only updates. Unsubscribe anytime.</p>
        {state === "error" && <p className="go-remind-copy go-remind-error">Couldn&rsquo;t save that. Try again?</p>}
        <div className="go-remind-actions">
          <button type="button" className="go-remind-yes" disabled={state === "saving"} onClick={() => void yes()}>
            Yes, send them
          </button>
          <button type="button" className="go-remind-no" disabled={state === "saving"} onClick={no}>
            No thanks
          </button>
        </div>
      </div>
    </section>
  );
}
