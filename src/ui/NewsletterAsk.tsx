import { useEffect, useState } from "react";
import { recordMarketingConsent } from "../data/account.ts";
import { loadNewsletterStatus, markNewsletterAsked, newsletterAsked, rememberNewsletterStatus } from "../data/newsletter.ts";
import { loadReminderPrefs } from "../data/reminders.ts";
import { currentAccountId } from "../lib/accountStorage.ts";
import { track } from "../analytics/client.ts";

/**
 * The newsletter ask on the end-of-run screen (Pierre, 16 Dec 2026). Catches
 * the accounts that never saw the Sign up checkbox (Google sign-ups before
 * it moved) or left it unticked.
 *
 * Never on the same screen as the streak-reminder ask: it waits until the
 * account has answered that one (on an earlier run). Then once per account
 * per browser (`newsletterAsked`), only while the account is not subscribed.
 * Shows nothing while loading or when anything can't be read.
 *
 * Its own look, so it never reads as the reminder ask again: a daytime sky
 * card with clouds and a paper plane (the reminder is a night card with an
 * envelope). Same layout and button, `go-remind go-news`.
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
      <section className="go-remind go-news go-remind-done" aria-live="polite">
        <PaperPlane />
        <p className="go-remind-copy">
          <strong>You&rsquo;re in.</strong> Watch your inbox for tone tips.
        </p>
      </section>
    );
  }

  return (
    <section className="go-remind go-news" aria-live="polite">
      <span className="go-news-clouds" aria-hidden />
      <PaperPlane />
      <div className="go-remind-body">
        <p className="go-remind-eyebrow">💡 Free tips</p>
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

/** A paper plane trailing a tone curve: tips flying to the inbox. */
function PaperPlane() {
  return (
    <svg className="go-remind-envelope go-news-plane" viewBox="0 0 64 52" aria-hidden="true">
      <path d="M4 46c8-2 12-10 18-10s8 5 14 2" fill="none" stroke="#241d15" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="3 5" />
      <path d="M60 6L18 24l14 6z" fill="#f7f1e3" stroke="#241d15" strokeWidth="3" strokeLinejoin="round" />
      <path d="M60 6L32 30l4 14z" fill="#e2d5b8" stroke="#241d15" strokeWidth="3" strokeLinejoin="round" />
      <path d="M32 30l-2 10 6 4" fill="#c9481f" stroke="#241d15" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  );
}
