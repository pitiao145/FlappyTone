/**
 * Brief 64: "Write back to Pierre" on the note slide. One row in
 * `public.feedback` (screen "flapped"), the same table as the in-app feedback
 * form and the note-from-Pierre answers. No schema change, insert-only.
 * The story is paused while this is open (FlappedStory).
 *
 * Signed-in accounts only: the button shows only when `replyAllowed()` says
 * so (never on the signed-out example, never for an anonymous session), and
 * `send` checks again right before the insert. The row's `user_id` is set by
 * the database (`auth.uid()`), never by the client.
 */
import { useEffect, useId, useState } from "react";
import { track } from "../analytics/client.ts";
import { FEEDBACK_MAX_CHARS, submitFeedback } from "../data/feedback.ts";
import { getAccount } from "../data/account.ts";
import { getTier } from "../data/tier.ts";
import { copy } from "./copy.ts";

type Status = "idle" | "sending" | "sent" | "failed";

/** True only for a signed-in, permanent account. Never throws. */
export async function replyAllowed(): Promise<boolean> {
  try {
    return (await getAccount()).status === "permanent";
  } catch {
    return false;
  }
}

export function NoteReply({ onClose }: { onClose: () => void }) {
  const titleId = useId();
  const textId = useId();
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  // Close on its own a moment after the thank-you.
  useEffect(() => {
    if (status !== "sent") return;
    const t = window.setTimeout(onClose, 2200);
    return () => window.clearTimeout(t);
  }, [status, onClose]);

  const canSend = message.trim().length > 0 && status !== "sending" && status !== "sent";

  const send = async () => {
    if (!canSend) return;
    setStatus("sending");
    if (!(await replyAllowed())) {
      setStatus("failed");
      return;
    }
    const ok = await submitFeedback({ message, rating: null, screen: "flapped", tier: getTier() });
    // Never the message: a flag only.
    track({ type: "flapped_reply", sent: ok });
    setStatus(ok ? "sent" : "failed");
  };

  return (
    <div className="fl-reply-backdrop" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
      <div className="fl-reply" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <button type="button" className="fl-reply-x" onClick={onClose} aria-label={copy.close}>
          ×
        </button>
        <h2 id={titleId} className="fl-reply-title">
          {copy.replyTitle}
        </h2>
        {status === "sent" ? (
          <p className="fl-reply-thanks" role="status">
            {copy.replyThanks}
          </p>
        ) : (
          <>
            <label htmlFor={textId} className="fl-reply-q">
              {copy.replyQuestion}
            </label>
            <textarea
              id={textId}
              className="fl-reply-text"
              rows={4}
              maxLength={FEEDBACK_MAX_CHARS}
              placeholder={copy.replyPlaceholder}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
            />
            {status === "failed" && (
              <p className="fl-reply-error" role="alert">
                {copy.replyFailed}
              </p>
            )}
            <button type="button" className="fl-btn fl-btn--primary fl-reply-send" onClick={() => void send()} disabled={!canSend}>
              {status === "sending" ? copy.replySending : copy.replySend}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
