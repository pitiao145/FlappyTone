/**
 * The shape of what a play session sends home, and nothing else.
 *
 * Pure by the same rule as `src/pitch/`: values in, plain object out. No
 * network, no React, no `localStorage`, no `document`. That is what makes the
 * whole payload testable without a browser, and it is why the privacy rules
 * below can be checked by reading one file.
 *
 * The transport (`src/analytics/posthog.ts`, `client.ts`) sends each event
 * individually rather than assembling a `SessionRecord` to POST, but this
 * file's `AnalyticsEvent` union is still the closed
 * vocabulary both sides agree on — `posthog.ts`'s `before_send` re-enforces
 * the same allowlist at the transport boundary that `api/analytics.ts` used
 * to enforce server-side.
 *
 * ## What is sent
 *
 * Usage and gameplay outcomes. Per gate: the tone asked for, what happened,
 * and how accurate it was (score and tone accuracy). Per session: which
 * screens they reached and a coarse device bucket.
 *
 * ## What is never sent — this list is load-bearing
 *
 * - No audio. Not a sample, not a clip, not a duration of anything recorded.
 * - No per-frame pitch or contour data. Gate summaries only, so the trace of
 *   someone's voice cannot be reconstructed from the payload.
 * - No raw user-agent in our own fields — only `deviceBucket`'s closed set.
 *   PostHog's own `$raw_user_agent` is kept by `posthog.ts`'s `PH_ALLOW`, for
 *   bot filtering (DECISIONS.md, 29 Oct 2026).
 * - No voice profile: no calibration numbers (`f0Center`, range, noise
 *   floor) and no per-gate signal measures (brief 35, DECISIONS.md).
 * - No IP, geolocation, timezone, screen size, language, or cookies.
 * - No name, handle, email, or anything the player typed. The game has no
 *   text input; keep it that way.
 *
 * `AnalyticsEvent` is a closed discriminated union, so adding a forbidden
 * field is a type error rather than a review comment someone has to catch. If
 * you find yourself widening the union to `Record<string, unknown>`, that is
 * the guardrail breaking, not a nuisance.
 */

import type { CorridorWidth, Tone } from "../game/gates.ts";
import type { CueStyle, GateLogEntry, RunMode, WordMix } from "../game/run.ts";
import type { SpeechStyle } from "../game/words.ts";
import type { GateOutcome } from "../game/scoring.ts";
import type { ToolCta } from "../ui/toolEntry.ts";

/**
 * Why one clip download failed (`src/audio/reference.ts` records it per word).
 * Declared here, not in `src/audio/`, so this payload module stays free of the
 * audio graph. `other` = a failure nothing more specific tagged.
 */
export type ClipFailure =
  | "no_source"
  | "no_ticket"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "rate_limited"
  | "server"
  | "network"
  | "aborted"
  | "decode"
  | "http_other"
  | "other";

/** `cue_fallback.reason`: a failure, or why there is none to report. */
export type CueFallbackReason = ClipFailure | "loading" | "not_requested" | "no_word";

/**
 * Why a run stopped. `quit` and `restart` both come from the pause menu, which
 * otherwise leaves no trace. `abandoned`: the run sat out of sight (another
 * nav tab, or the page hidden) past `ABANDON_AFTER_MS`, or the page closed
 * mid-run (brief 31); it carries `idle_ms`.
 */
export type RunEndReason = "out_of_hearts" | "finished" | "quit" | "restart" | "abandoned";

/** The calibration steps, mirrored from Calibration.tsx's `Step`. */
// "middle": brief 44 middle step, only with the player ruler on (dev until brief 48).
/** Brief 50: the Settings tuner reports room, then t1-t4 (mā má mǎ mà), then done. top/bottom were an earlier tuner. */
export type CalibStep = "quiet" | "talk" | "middle" | "low" | "high" | "done" | "preview" | "room" | "top" | "bottom" | "t1" | "t2" | "t3" | "t4";

/**
 * Restated rather than imported from `audio/mic.ts`.
 *
 * Importing it would pull the whole Web Audio stack into this module's import
 * graph, and this file stays free of that dependency for the same reason
 * `src/pitch/` stays free of Web Audio — it is what makes it testable without
 * a browser.
 *
 * `session.test.ts` asserts this stays identical to `MicErrorKind`, so the two
 * cannot drift apart silently.
 */
export type MicFailureReason =
  | "permission-denied"
  | "no-microphone"
  | "no-audioworklet"
  | "in-use"
  | "unknown";

/** Restates `audio/mic.ts`'s `MicErrorName`; `session.test.ts` pins the two together. */
export type MicErrorNameValue =
  | "NotAllowedError"
  | "SecurityError"
  | "NotFoundError"
  | "NotReadableError"
  | "OverconstrainedError"
  | "AbortError"
  | "TypeError"
  | "other";

/**
 * Which page asked for the mic. `app` is the game's gate (runs);
 * `app-visualiser` is the in-app Visualiser (its gate and its unmute);
 * `app-settings` is Settings' recalibrate/tutorial links. The recording booth
 * sends no `mic` event.
 */
export type MicSurface = "app" | "app-visualiser" | "app-settings" | "demo" | "visualizer-tool";

/** Restates `audio/mic.ts`'s `MicStage`; `session.test.ts` pins the two together. */
export type MicStageValue = "context" | "worklet" | "gum";

/** Restates `audio/mic.ts`'s `MicDenial`; `session.test.ts` pins the two together. */
export type MicDenialValue = "dismissed" | "denied" | "system" | "other" | "none";

/** Restates `lib/micPermission.ts`'s `MicPermission`; pinned in `session.test.ts`. */
export type MicPermissionValue = "granted" | "prompt" | "denied" | "unsupported";

/** Restates `lib/inAppBrowser.ts`'s `InAppApp`; pinned in `session.test.ts`. */
export type InAppAppValue =
  | "instagram"
  | "facebook"
  | "threads"
  | "line"
  | "wechat"
  | "tiktok"
  | "linkedin"
  | "snapchat"
  | "pinterest"
  | "reddit"
  | "x"
  | "kakaotalk"
  | "google-app"
  | "webview-android"
  | "webview-ios"
  | "none";

/**
 * The blocked-mic panel's copy (brief 32), picked by `micHelpVariant` in
 * `src/ui/micHelpCopy.ts`. `*-retry`: a prompt was refused, "Try again"
 * first; `*-settings`: refused with no prompt, settings steps first.
 */
export type MicHelpVariantValue =
  | "ios-safari-retry"
  | "ios-safari-settings"
  | "ios-chrome-retry"
  | "ios-chrome-settings"
  | "ios-other-retry"
  | "ios-other-settings"
  | "dismissed"
  | "android-denied"
  | "android-system"
  | "desktop-denied"
  | "desktop-system"
  | "in-app";

/** Why the mic help panel or the in-app notice is on screen. */
export type MicHelpReason = "permission-denied" | "blocked-before" | "in-app" | "in-use";

/**
 * Every mic request's context. `perm_before` is the browser's permission
 * state read just before `getUserMedia`; `ms` is tap → result, rounded to
 * 100 ms (a denial under ~1 s means no prompt was shown); `attempt` counts
 * requests in this page load. `in_app_browser` rides on the super property.
 */
export interface MicContext {
  surface: MicSurface;
  perm_before: MicPermissionValue;
  ms: number;
  attempt: number;
}

/**
 * Properties a route-table page adds to its own `$pageview`.
 * Closed and reviewed like `AnalyticsEvent`: the page's own metadata from
 * `src/site/routes.ts`, never anything typed.
 */
export interface SeoPageViewProps {
  page_type: "landing" | "hub" | "tool" | "word" | "teacher" | "legal";
  lang: "en" | "zh-tw";
  angle: "learner" | "teacher" | "general";
  page_path: string;
}

/** The /say/* word pages' slugs (`src/site/sayWords.ts`), restated as a closed set. */
export const SAY_SLUGS = [
  "thank-you",
  "hello",
  "goodbye",
  "please",
  "sorry",
  "youre-welcome",
  "no-problem",
  "yuan",
] as const;
export type SaySlug = (typeof SAY_SLUGS)[number];
export type WordPageAction = "listen" | "see_it" | "practise_tone";

/**
 * Where a Try it now run happened: the demo overlay on the landing page
 * (`page` null) or a site page (`page` = route path), `seeded` = the word
 * flown first, or null.
 * Optional so older events still type-check.
 */
export interface DemoWhere {
  /** Always "overlay" since brief 29; "landing" was the old inline hero demo. */
  surface?: "landing" | "overlay";
  page?: string | null;
  seeded?: string | null;
  /** Classic ("game") or the game's Tone Drill / Tone Pairs. */
  mode?: "game" | "drill" | "pairs";
  /** Drill: the tone ("3"); Pairs: the combo ("3-2") or "shuffle"; null for Classic. */
  target?: string | null;
}

/** The routed CTAs on route-table pages (brief 25's table). */
export type SeoCta =
  | "nav_play"
  | "viewer_try"
  | "pip_cta"
  | "tone_test_result"
  | "tone_test_play_link"
  /** No longer shown (removed 2 Nov 2026); kept so old events still type. */
  | "visualizer_above_stage"
  | "visualizer_result_good"
  /** No longer shown (removed 2 Nov 2026); kept so old events still type. */
  | "visualizer_result_retry"
  /** "Hear it first" in the tone visualizer's reference card. */
  | "visualizer_hear_example"
  /** Brief 53: the "sign up to hear every word" note under the tool's Visualiser. */
  | "visualizer_sound_locked"
  /** /say word page: "Fly {hanzi} with your voice" in the practise section (brief 49). */
  | "say_practise"
  /** /say word page: small "Fly this word" beside the top card (brief 49). */
  | "say_top";

/**
 * Brief 52: on the auth events, when /app was opened from the tone visualizer
 * tool's signup CTAs (`src/ui/toolEntry.ts`): the tone or pair it carried
 * (`"3"`, `"3-3"`) and which CTA. Absent for every other entry.
 */
export interface ToolEntryProps {
  toolTarget?: string;
  toolCta?: ToolCta;
}

/** How a player signed in (brief 30). */
export type AuthMethod = "otp" | "google" | "password" | "magic_link";
export type AuthScreenStep = "signup" | "login" | "code" | "password" | "password_signup";

export type AnalyticsEvent =
  /**
   * `ref` is the closed set of `?ref=` values this app itself ever generates
   * — currently only the share card's link (`src/share/share.ts`). Absent on
   * an ordinary visit. This is the only way to see share-driven traffic:
   * PostHog's own `$current_url`/`$referrer` are stripped from every
   * gameplay event, `landed` included, by `before_send`'s allowlist.
   */
  | {
      type: "landed";
      ref?: "share";
      /**
       * The route-table page (`src/site/routes.ts`) whose CTA brought the
       * player here, from `?src=`. Validated against the table, so always one
       * of its paths. Absent on a direct visit.
       */
      seoPage?: string;
      seoAngle?: "learner" | "teacher" | "general";
    }
  | ({ type: "mic"; ok: true } & MicContext)
  | ({
      type: "mic";
      ok: false;
      reason: MicFailureReason;
      error_name: MicErrorNameValue;
      /** Which step failed: the audio engine, the capture worklet or the mic. */
      stage: MicStageValue;
      /** A `NotAllowedError`'s kind, from the browser's message; `none` otherwise. */
      denial: MicDenialValue;
    } & MicContext)
  /**
   * The page was hidden or closed while a mic request was still waiting for
   * an answer (the prompt left open). Sent with `sendBeacon`. Chrome counts
   * this as an "ignore" (4 in a row block the site for 7 days).
   */
  | { type: "mic_unanswered"; surface: MicSurface; ms: number; attempt: number }
  /**
   * Taking the mic back during a session, outside a tap: after a cue
   * (`phase: cue`) or after an OS interruption (`phase: recovery`). A failure
   * leaves the game deaf. `idle_ms` is the time since the mic was let go or
   * lost, rounded to 100 ms (WebKit forgets a grant without a tap after 1 min
   * on iPhone). A success is sent only for a recovery.
   */
  | ({ type: "mic_reacquire"; ok: true; phase: "recovery"; idle_ms: number })
  | {
      type: "mic_reacquire";
      ok: false;
      phase: "cue" | "recovery";
      idle_ms: number;
      reason: MicFailureReason;
      error_name: MicErrorNameValue;
      denial: MicDenialValue;
    }
  /**
   * The mic help shown at the mic step (`src/ui/MicHelp.tsx`): the blocked-mic
   * panel and the in-app "open in your browser" notice. Closed values only.
   */
  | {
      type: "mic_help";
      action: "shown" | "reload" | "try_again" | "open_external" | "copy_link" | "dismissed";
      surface: MicSurface;
      reason: MicHelpReason;
      /**
       * Which copy the blocked-mic panel showed (brief 32), the closed
       * `MicHelpVariant` of `src/ui/micHelpCopy.ts`. Absent on the in-app notice.
       */
      help_variant?: MicHelpVariantValue;
    }
  /**
   * Brief 57: the mic chip. "amber" when it turns amber (once per turn),
   * "open" on a tap, "check_voice" on the card's button. `state` is a coarse
   * label of how the mic hears the player, never a level, pitch or number.
   */
  | {
      type: "mic_level_help";
      /** `switch_mic` / `switch_mic_failed`: the picker (brief 57c). Never the mic's name or ID. */
      action: "amber" | "open" | "check_voice" | "switch_mic" | "switch_mic_failed";
      screen: "game" | "visualiser";
      state: "ok" | "quiet" | "loud" | "noisy";
    }
  | { type: "calib_step"; step: CalibStep }
  | { type: "calib_done" }
  | { type: "calib_abandoned"; step: CalibStep }
  | { type: "recal_offered" }
  | { type: "recal_resolved"; outcome: "accepted" | "dismissed" }
  /** Tap-only post-run sentiment prompt on GameOver — see docs/flappytone-SPEC-run-feedback.md. */
  | {
      type: "run_feedback";
      sentiment: "great" | "calib_off" | "too_easy" | "too_hard";
      mode: RunMode;
    }
  | {
      type: "run_start";
      mode: RunMode;
      corridor: CorridorWidth;
      cue: CueStyle;
    }
  | {
      type: "gate";
      /** Index within the run, so drop-off can be read as "quit after gate 4". */
      i: number;
      tone: Tone;
      /** Every syllable's tone, in order — `[tone]` for a single-syllable gate. Carries a `pairs`/mixed run's combo without a schema bump. */
      tones: number[];
      outcome: GateOutcome;
      /** Score accuracy (corridor fit on the gate's clock), 0..1. */
      acc: number;
      /**
       * Tone accuracy (`src/game/toneAccuracy.ts`), 0..1: did the voice make
       * the right tone shape, timing-free. A single rounded number derived
       * from the contour, never the contour itself. Null when unheard or
       * when the gate has no reference (a combo with a neutral syllable).
       */
      toneAcc: number | null;
    }
  | {
      type: "run_end";
      reason: RunEndReason;
      gates: number;
      score: number;
      bestMult: number;
      missedEarly: number;
      /**
       * Only on `reason: "abandoned"`: how long the run had been out of sight
       * when it ended, rounded to 100 ms (0 for a page closed while in view).
       */
      idle_ms?: number;
      /**
       * The voice the run was flown with — a speaker id from the roster
       * (`inventorySpeaker()`), never anything the player typed, so this
       * module's standing promise is intact.
       *
       * Here rather than on `run_start` because `run_end` is the event every
       * outcome number already lives on: with the voice beside them, "do runs
       * with the male voice score worse, or quit earlier?" is a breakdown
       * rather than a join.
       *
       * Optional because this union is read by more than the game — a future
       * emitter with no inventory in scope must be able to send a `run_end`
       * without inventing a speaker id. The one caller today
       * (`Game.tsx`'s `reportRunEnd`) always has one: `inventorySpeaker()`
       * returns a string unconditionally, defaulting to the default speaker,
       * so in practice the property is always present.
       */
      voice?: string;
      /** Classic `game` mode's word pool setting for this run. Absent for every other mode. */
      wordMix?: WordMix;
      /**
       * The recording style the run flew (`Run.speechStyle`, so a guest or a
       * tutorial reads `textbook` whatever the stored setting says). A closed
       * two-value union, never anything typed. Optional for the same reason
       * as `voice`.
       */
      speechStyle?: SpeechStyle;
      /**
       * How loud the room was during the run: the session noise floor in dB
       * full scale, a whole number (`runSignal.ts`). Describes the room, not
       * the voice. Absent when no floor was known (brief 51, logging option A).
       */
      noiseDb?: number;
      /**
       * Share of the frames inside gates where the game heard a voice, whole
       * percent 0–100. A quality number, not a voice profile. Absent when no
       * gate had frames (brief 51, logging option A).
       */
      heardPct?: number;
    }
  /**
   * The native clip wasn't loaded yet when its cue was due, so the synthetic
   * sweep played instead (see src/audio/reference.ts's `playToneCue`). Should
   * be rare to nonexistent in production; this exists to confirm that.
   * `reason`/`retrying`/`waitMs` come from `clipFallbackInfo` — why the clip
   * was not ready (e.g. `unauthorized` = the IP-bound ticket was refused,
   * `loading` = still downloading after `waitMs`). Closed values and a number.
   */
  | { type: "cue_fallback"; tone: Tone; reason: CueFallbackReason; retrying: boolean; waitMs?: number }
  /** Share button tapped on GameOver, before the share sheet opens — see docs/flappytone-SPEC-share.md. */
  | { type: "share_clicked"; mode: RunMode; score: number; is_best: boolean }
  /** A `?c=<score>` challenge link landed on a cold or returning session. */
  | { type: "challenge_landed"; target: number }
  /** The challenge-linked run just ended — closes the share -> click -> play -> beat funnel. */
  | { type: "challenge_resolved"; target: number; score: number; beaten: boolean }
  /**
   * The weekly leaderboard was rendered. `rows` is how many entries were
   * shown, `ranked` whether this player has a position on it — together they
   * answer "is the board empty enough to feel dead?".
   */
  | { type: "leaderboard_viewed"; rows: number; ranked: boolean }
  /** The join-the-board modal was offered on game over. */
  | { type: "join_board_shown"; score: number }
  /**
   * The player accepted or declined the join offer. `accepted` is what they
   * chose; `joined`/`ok` are what came of it. Without `accepted`, a decline
   * and a tapped-Join-that-failed are the same event, and the funnel cannot
   * tell a copy problem from an outage.
   *
   * Deliberately carries no display name — the "nothing the player is
   * identified by" rule at the top of this file covers generated handles too.
   */
  | { type: "join_board_submitted"; accepted: boolean; joined: boolean; ok: boolean }
  /** A score reached (or failed to reach) `api/score.ts`. */
  | { type: "score_submitted"; score: number; is_best: boolean; ok: boolean }
  /** A mode tapped from ModeSelect.tsx's `go()` — the single choke point every mode button calls. */
  | { type: "mode_selected"; intent: string; drillTone?: Tone; pairCombo?: number[] }
  /** A screen became visible — fired from a `[screen]`-keyed effect in GameApp.tsx. Dev-only screens are excluded from `TrackedScreen`. */
  | { type: "screen_viewed"; screen: TrackedScreen }
  /**
   * Brief 64, "Your 2026, Flapped": the year-recap story. `source` = where it
   * was opened from; `example` = a signed-out visitor's example story.
   */
  | { type: "flapped_opened"; variant: "full" | "mini"; example: boolean; source: "bell" | "banner" | "progress" | "link" | "example"; pro: boolean }
  /** A story slide shown for the first time this opening. */
  | { type: "flapped_slide"; slide: string; index: number }
  /** The guess-your-best-tone question answered. */
  | { type: "flapped_guess"; correct: boolean }
  /** The last slide reached. */
  | { type: "flapped_finished"; variant: "full" | "mini"; example: boolean }
  /** The end's "Play now" tapped. */
  | { type: "flapped_play" }
  /** Sky lantern wish picked (one of four fixed lines; "boss" = beat my weakest tone). */
  | { type: "flapped_wish"; wish: string }
  | { type: "flapped_reply_open" }
  | { type: "flapped_reply"; sent: boolean }
  /** The signed-out example's "Make mine" (to the sign-up screen). */
  | { type: "flapped_signup" }
  /** The share card shared, copied or saved. */
  | { type: "flapped_shared"; outcome: "shared" | "shared_no_image" | "copied" | "cancelled" | "failed" | "downloaded" }
  /** A Settings control changed. `value` is always stringified (booleans as "on"/"off") so the union stays flat primitives. */
  | { type: "setting_changed"; key: SettingKey; value: string }
  /**
   * The start of a sign-in attempt (AuthScreen.tsx, AccountCard.tsx). For the
   * email code and Google, new-vs-login is unknown until it succeeds, so
   * `mode` is "signup" there; `signup_completed.mode` is the real one.
   */
  | { type: "signup_started"; mode: "signup" | "login"; method?: AuthMethod }
  /**
   * A sign-in succeeded. `mode` "signup" = a new account (or a guest
   * upgraded), "login" = an existing one. Fired by AuthScreen.tsx (password,
   * code) and AuthGate.tsx (magic link, Google, after the redirect).
   */
  | ({ type: "signup_completed"; mode: "signup" | "login"; method?: AuthMethod } & ToolEntryProps)
  /**
   * AuthScreen.tsx (the /app login gate): a step became visible: "signup"
   * (Google + "Sign up with email"), "login" (Google + email login code),
   * "code", "password" (log in), "password_signup". Between brief 30's first
   * commit and its follow-up (never deployed) "email" replaced signup/login.
   */
  | ({ type: "auth_screen_viewed"; screen: AuthScreenStep; source: "challenge" | "direct" | "lp_cta" } & ToolEntryProps)
  /** AuthScreen.tsx: a cold visitor tapped the demo on the signup card or nav (brief 49). */
  | { type: "auth_try_demo"; source: "direct" | "lp_cta" }
  /** GameApp mount: a new account imported this many parked demo rounds (`src/data/demoImport.ts`, brief 50). */
  | { type: "demo_runs_imported"; count: number }
  /** A returning player signed in to an existing account (`signup_completed` with mode "login"). */
  | { type: "login_completed"; method: AuthMethod }
  /** AuthScreen.tsx: the sign-in code email was sent (also first-time sends; `resend` for the button). */
  | { type: "auth_code_sent"; resend: boolean }
  /** AuthScreen.tsx: the code was refused, or could not be sent. */
  | { type: "auth_code_failed"; reason: "expired" | "invalid" | "rate_limited" | "network"; stage: "send" | "verify" }
  /** The daily run cap blocked a start/retry — replaces the old ad-hoc `daily_limit_earlybird_shown`. */
  | { type: "daily_limit_reached"; trigger: "start" | "retry" }
  /** EarlyBirdModal.tsx's mount/surface-change effect. */
  | { type: "earlybird_modal_shown"; surface: string; feature: string; tier: string }
  | { type: "earlybird_create_account_click"; surface: string; feature: string }
  | { type: "earlybird_pay_click"; surface: string; feature: string }
  | { type: "earlybird_checkout_opened"; surface: string; feature: string }
  /** Profile.tsx's EarlyBird sticker CTA. */
  | { type: "profile_earlybird_cta_click" }
  /** Progress.tsx's locked-feature teaser CTAs (accuracy chart, run history, tone evolution), collapsed into one event with a `card` discriminator instead of a dynamic event name. */
  | { type: "progress_locked_cta_click"; card: string }
  /** Progress.tsx's pricing-section "Join EarlyBird" button. */
  | { type: "progress_earlybird_pricing_click" }
  /** Brief 55: Play home's streak card, once per Play home mount. `streak` is the current day count (0 for broken/none). */
  | { type: "streak_card_shown"; state: "done_today" | "at_risk" | "broken" | "none"; streak: number }
  /** Brief 55: the run that reached the daily goal (3 counted runs in a local day). */
  | { type: "daily_goal_completed"; runs_today: number }
  /** Brief 55: the weekly headline was shown (end of run or Progress). `tone` 1..4; `delta` in points (0 = steady). */
  | { type: "weekly_insight_shown"; tone: number; delta: number; surface: "gameover" | "progress" }
  /** Brief 55: the weekly compare view. `key` "3" (a tone) or "3-2" (a pair), `tone` its first tone. `week` = its Monday (YYYY-MM-DD); `mode` mock = free player's mock-up. */
  | { type: "tone_compare_viewed"; tone: number; key: string; week: string; mode: "pro" | "mock" }
  /** Brief 56: the streak-email opt-in card was shown (end of a finished run, once per account). */
  | { type: "reminder_prompt_shown" }
  /** Brief 56: the player turned the streak email on. */
  | { type: "reminder_opt_in"; source: "first_run" | "settings" }
  /** Brief 56: the player turned it off (Settings) or said "Not now" on the card (first_run). Email unsubscribes are server-side. */
  | { type: "reminder_opt_out"; source: "first_run" | "settings" }
  /** Brief 56: the app opened from the reminder's link (`?src=remind`). */
  | { type: "reminder_click" }
  /** The end-of-run newsletter ask was shown (once per account per browser, on a run after the reminder ask). */
  | { type: "newsletter_prompt_shown" }
  /** The account subscribed: the Sign up checkbox (Google or email), the end-of-run ask, or Settings. */
  | { type: "newsletter_opt_in"; source: "signup" | "run_ask" | "settings" }
  /** "No thanks" on the end-of-run ask. */
  | { type: "newsletter_prompt_dismissed" }
  /** Leaderboard.tsx's first successful board resolution per mount. */
  | {
      type: "visualiser_session";
      toneCount: number;
      wordSelected: boolean;
      durationMs: number;
      attempts: number;
      /** The effective speech style the visualiser played and scored in, at the end of the visit. */
      speechStyle?: SpeechStyle;
      /** The effective speech style when the visit started (before any toggle). */
      startStyle?: SpeechStyle;
      /** Which practice tabs were opened this visit ("free" counts only if tapped). */
      tabsUsed?: VisualiserTab[];
      /** Distinct tone pairs picked. */
      pairCombos?: number;
      /** Finished attempts on a two-syllable word (not counted in `attempts`). */
      pairAttempts?: number;
      /** Every word tap, replays included. */
      wordTaps?: number;
      /** Times the visualiser's own speech toggle changed the style. */
      styleToggles?: number;
      /** TOCFL lists selected at the end of the visit (empty = all the tier allows). */
      levels?: number[];
      /** Whether the player changed the word-list selection this visit. */
      levelsChanged?: boolean;
      /**
       * Brief 52: the tone visualizer tool's tone or pair (`"3"`, `"3-3"`)
       * this visit opened on, from its signup CTA (`?tone=`). Only on that
       * first visit; absent otherwise.
       */
      arrivalTarget?: string;
      /** Brief 59: what opened the visualiser ("coach" = the coach's practise flow). */
      source?: "coach" | "nav" | "gameover" | "tool";
    }
  /** Brief 59: the game over coach card rendered (tone + the habit's zone, "none" when it fell back). */
  | { type: "coach_shown"; tone: number; zone: "beginning" | "middle" | "end" | "whole" | "none"; dir: "high" | "low" | "none" }
  /** Brief 59: "Start the fix" (or the Coach tab's button) opened practise. */
  | { type: "coach_practise_started"; tone: number; from: "gameover" | "coach_tab"; words: number }
  /** Brief 59: a practise word reached 3 tries in the zone. */
  | { type: "coach_word_done"; tone: number; tries: number }
  /** Brief 59: the practise flow's "Play a tone-N drill". */
  | { type: "coach_fix_drill_started"; tone: number }
  /** Brief 60: the Pro Coach tab's memory rendered (tones with a trend, runs remembered). */
  | { type: "coach_pro_viewed"; tones: number; runs: number }
  /** Brief 60: a Pro game over where a habit just turned "fixed" (gone 3 runs). */
  | { type: "coach_habit_fixed"; tone: number; zone: "beginning" | "middle" | "end" | "whole" }
  /**
   * A "what's new" banner in the game (the landing page's banner sends its own
   * `landing_cta_clicked`). `shown` once per mount while visible.
   */
  | { type: "update_banner"; id: string; surface: UpdateBannerSurface; action: "shown" | "clicked" | "dismissed" }
  /**
   * The Play home's "open in your browser" prompt, shown only inside the
   * Instagram/TikTok/Facebook in-app browsers (`src/lib/inAppBrowser.ts`).
   * `detected` once per /app load for any in-app browser; the rest follow the
   * overlay. Closed unions.
   */
  | {
      type: "inapp_prompt";
      app: Exclude<InAppAppValue, "none">;
      platform: "ios" | "android" | "other";
      action: "detected" | "shown" | "dismissed" | "open_external_clicked" | "copy_link_clicked";
    }
  /**
   * A route-table tool page was used (`src/site/pages/ToneMarks.tsx`): at most
   * once per page load. Never carries the typed text — only which tool and
   * which way it converted.
   */
  | { type: "tool_used"; tool: "tone-marks"; direction: "to-marks" | "to-numbers" }
  /**
   * The public tone visualizer (`src/site/checker/`): each action at most once per
   * page load. No accuracy, no pitch, no word, nothing typed.
   */
  | {
      type: "tool_used";
      tool: "tone-visualizer";
      /** `calibrated`: a voice was chosen (brief 53). `sound_locked`: a word whose sound is locked was tapped. */
      action: "started" | "mic_denied" | "calibrated" | "first_attempt" | "sound_locked";
    }
  /**
   * A /say/<slug> word page (`src/site/pages/SayWord.tsx`): each action at
   * most once per page load. The slug is the page's own, from a closed set.
   */
  | { type: "word_page_action"; slug: SaySlug; action: WordPageAction }
  /** The tone visualizer's visit, once on `pagehide`: counts only. */
  | { type: "tool_summary"; tool: "tone-visualizer"; attempts: number; targets: number }
  /**
   * The tone listening test (`src/site/pages/ToneTest.tsx`): `started` and
   * `round_done` once per round, the summary once on `pagehide`. Counts and a
   * closed style only, never a word.
   */
  | { type: "tool_used"; tool: "tone-test"; action: "started" | "round_done" }
  | {
      type: "tool_summary";
      tool: "tone-test";
      rounds: number;
      cards: number;
      correct: number;
      t1Correct: number;
      t2Correct: number;
      t3Correct: number;
      t4Correct: number;
      style: "standard" | "spoken" | "mixed";
    }
  /** A funnel CTA on a public tool page; `weak_pair` is "2-3" or "none". */
  | {
      type: "tool_cta_click";
      tool: "tone-test";
      weak_pair: string;
      placement: "round_done" | "persistent";
    }
  /**
   * The landing page's Try it now mini run (`src/ui/landing/TryItNow.tsx`).
   * `opened` on the first tap, `started` with the voice preset ("saved" =
   * the device's own calibration), `ready` once the cues loaded, then
   * `finished`, `exited` (with the step it left from) or `mic_denied`/`error`.
   * Closed values only: no pitch, no audio, no word.
   */
  | {
      type: "tool_used";
      tool: "try-now";
      action: "opened" | "started" | "ready" | "finished" | "exited" | "mic_denied" | "error";
      voice?: "lower" | "higher" | "saved";
      stage?: "choose" | "preparing" | "playing";
    }
  /**
   * One finished Try it now run: counts only. `unheard` gates are neutral.
   * Per tone: `tNGates` flown, `tNCleared` flown through, `tNAcc` this run's
   * tone accuracy in % (null when that tone had no heard gate).
   */
  | ({
      type: "tool_summary";
      tool: "try-now";
      /** "pairs": two-syllable words (the Tone Pairs demo; before brief 29 also "Too easy?"). */
      level: "single" | "pairs";
      cleared: number;
      total: number;
      unheard: number;
      t1Gates: number;
      t1Cleared: number;
      t1Acc: number | null;
      t2Gates: number;
      t2Cleared: number;
      t2Acc: number | null;
      t3Gates: number;
      t3Cleared: number;
      t3Acc: number | null;
      t4Gates: number;
      t4Cleared: number;
      t4Acc: number | null;
    } & DemoWhere)
  /** Try it now's way into /app or a new round, from its end screen. `round`: this page load's round number (brief 50). */
  | ({ type: "tool_cta_click"; tool: "try-now"; placement: "demo_gameover_signup" | "demo_gameover_retry" | "demo_gameover_pairs"; round: number } & DemoWhere)
  /**
   * A routed CTA on a route-table page (brief 25): `overlay` opens the Try it
   * now demo on the page, `signup` leaves for /app. `page` is the route path,
   * `cta` a closed name (`SeoCta`).
   */
  | {
      type: "seo_cta_click";
      page: string;
      cta: SeoCta;
      target: "overlay" | "signup";
      /** Brief 52: the tone visualizer's tone or pair the signup link carries (`"3"`, `"3-3"`). */
      toolTarget?: string;
    }
  /** /app opened from the tone test's CTA (`?src=/tools/tone-test`), once per load. */
  | { type: "app_open"; source: "tone-test"; weak_pair: string }
  /**
   * The app's TONEder tab (`src/app/TonederScreen.tsx`). Counts only, never a
   * word. `toneder_swipe` is batched: one event per round (or on leaving the
   * tab) carrying how many swipes it covers.
   */
  | { type: "toneder_swipe"; tier: string; style: "standard" | "spoken"; count: number }
  | { type: "toneder_round_done"; tier: string; correct: number }
  | { type: "toneder_cap_hit"; tier: string }
  | { type: "toneder_upgrade_click"; tier: string; from: "cap" | "spoken" }
  /** FeedbackWidget.tsx's submit, once it resolves ok. Never carries the free-text message — screen/rating/tier only. */
  | { type: "feedback_submitted"; screen: string; rating: number | null; tier: string }
  /** The browser's `appinstalled` (Chromium only; iOS has no install event, see `display_mode`). */
  | { type: "pwa_installed" }
  /**
   * The note-from-Pierre card (`src/ui/PierreNote.tsx`). Never carries the
   * message or the email. `note_dismissed`'s `stage`: the small card or the
   * opened full card. `kind`: a note Pierre wrote for chosen accounts
   * (`targeted`) or the activity-based one (`generic`). Never the note's text
   * or id.
   */
  | { type: "note_shown"; kind: NoteKind }
  | { type: "note_sent"; kind: NoteKind; wants_chat: boolean }
  | { type: "note_dismissed"; kind: NoteKind; stage: "collapsed" | "card" };

export type NoteKind = "targeted" | "generic";

/**
 * A closed set mirroring `GameApp.tsx`'s `Screen` type, restated here rather
 * than imported so this file stays free of app-level deps (same rule as
 * `MicFailureReason`). Excludes `"lab"`/`"devlogin"` — dev-only screens that
 * should never reach a production event stream (CLAUDE.md hard rule 7).
 * `session.test.ts` pins this against the real `Screen` type both ways.
 */
export type TrackedScreen =
  | "play"
  | "modes"
  | "howto"
  | "calibrate"
  | "finetune"
  | "levelSelect"
  | "silentGate"
  | "tutorial"
  | "seeding"
  | "tutorialdone"
  | "game"
  | "drill"
  | "learn"
  | "pairs"
  | "gameover"
  | "settings"
  | "visualiser"
  | "progress"
  | "profile"
  | "coach"
  | "resetPassword"
  | "toneder"
  /** Brief 50: the quick start's voice choice and the Settings tuner. */
  | "voiceChoice"
  | "tuner"
  /** The in-app update page (bell news rows). */
  | "update";

/** The Settings controls that emit a `setting_changed` event. */
/** The visualiser's practice tabs, mirrored from Visualiser.tsx. */
export type VisualiserTab = "free" | "tone" | "pairs";

/** Where an in-game update banner sits. */
export type UpdateBannerSurface = "play_home";

export type SettingKey =
  | "voice"
  | "proficiency"
  | "tunnel_width"
  | "translation"
  | "pinyin"
  | "tone_marks"
  | "speech_style"
  | "theme"
  | "sharing"
  /** Brief 50: the quick start's lower/higher voice choice ("lower" | "higher"). Never a voice number. */
  | "voice_start"
  /** Brief 50: "Back to calibration" in the Your voice card (value "calibration"). */
  | "voice_scale";

/**
 * Every event type this app sends, one kind only (brief 35: no consent tiers
 * any more; the one "Usage analytics" switch stops all of them, and
 * everything else PostHog sends, at once). A `Record` over the union, so a
 * new type missing here, or a name here that is not in the union, is a type
 * error. `posthog.ts`'s `APP_EVENTS` (the sanitizer's list) is built from
 * these keys.
 */
export const APP_EVENT_TYPES: Record<AnalyticsEvent["type"], true> = {
  mic: true,
  mic_unanswered: true,
  mic_reacquire: true,
  mic_help: true,
  mic_level_help: true,
  calib_step: true,
  calib_done: true,
  calib_abandoned: true,
  recal_offered: true,
  recal_resolved: true,
  run_feedback: true,
  run_start: true,
  gate: true,
  run_end: true,
  cue_fallback: true,
  visualiser_session: true,
  coach_shown: true,
  coach_practise_started: true,
  coach_word_done: true,
  coach_fix_drill_started: true,
  coach_pro_viewed: true,
  coach_habit_fixed: true,
  landed: true,
  share_clicked: true,
  challenge_landed: true,
  challenge_resolved: true,
  leaderboard_viewed: true,
  join_board_shown: true,
  join_board_submitted: true,
  score_submitted: true,
  mode_selected: true,
  screen_viewed: true,
  setting_changed: true,
  signup_started: true,
  signup_completed: true,
  auth_screen_viewed: true,
  auth_try_demo: true,
  login_completed: true,
  demo_runs_imported: true,
  auth_code_sent: true,
  auth_code_failed: true,
  daily_limit_reached: true,
  earlybird_modal_shown: true,
  earlybird_create_account_click: true,
  earlybird_pay_click: true,
  earlybird_checkout_opened: true,
  profile_earlybird_cta_click: true,
  progress_locked_cta_click: true,
  streak_card_shown: true,
  daily_goal_completed: true,
  weekly_insight_shown: true,
  tone_compare_viewed: true,
  reminder_prompt_shown: true,
  reminder_opt_in: true,
  reminder_opt_out: true,
  reminder_click: true,
  newsletter_prompt_shown: true,
  newsletter_opt_in: true,
  newsletter_prompt_dismissed: true,
  progress_earlybird_pricing_click: true,
  feedback_submitted: true,
  update_banner: true,
  inapp_prompt: true,
  tool_used: true,
  tool_summary: true,
  word_page_action: true,
  tool_cta_click: true,
  seo_cta_click: true,
  app_open: true,
  toneder_swipe: true,
  toneder_round_done: true,
  toneder_cap_hit: true,
  toneder_upgrade_click: true,
  pwa_installed: true,
  note_shown: true,
  note_sent: true,
  note_dismissed: true,
  flapped_opened: true,
  flapped_slide: true,
  flapped_guess: true,
  flapped_finished: true,
  flapped_shared: true,
  flapped_play: true,
  flapped_wish: true,
  flapped_reply_open: true,
  flapped_reply: true,
  flapped_signup: true,
};

/**
 * Flattens one gate's diagnostics into an event.
 *
 * Everything here is already computed by the run; this adds no measurement.
 * Values are rounded because the raw floats carry ~15 significant digits of
 * meaningless precision, which is most of the payload's size.
 */
export function gateEvent(entry: GateLogEntry, index: number): AnalyticsEvent {
  return {
    type: "gate",
    i: index,
    tone: entry.tone,
    tones: entry.tones,
    outcome: entry.outcome,
    acc: round(entry.accuracy, 3),
    toneAcc: entry.toneAccuracy === null ? null : round(entry.toneAccuracy, 3),
  };
}

function round(n: number, places: number): number {
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

/**
 * A short, closed set — never the raw user-agent, which is a fingerprint.
 *
 * The point is to know which reports come from iOS Safari, since that is where
 * the audio stack fails silently (PRD §10) and where a bug report is most
 * likely to be about the platform rather than the game. Anything unrecognised
 * is "other"; there is deliberately no fallback that echoes the input.
 */
export function deviceBucket(ua: string): string {
  const s = ua.toLowerCase();
  const ios = /iphone|ipad|ipod/.test(s);
  // iPadOS reports as a Mac; a touch-capable "Mac" is an iPad.
  const android = /android/.test(s);

  let engine = "other";
  // Order matters: Chrome and Edge both claim Safari, Edge also claims Chrome.
  if (/edg\//.test(s)) engine = "edge";
  else if (/firefox|fxios/.test(s)) engine = "firefox";
  else if (/crios|chrome/.test(s)) engine = "chrome";
  else if (/safari/.test(s)) engine = "safari";

  const platform = ios ? "ios" : android ? "android" : "desktop";
  // On iOS every browser is WebKit underneath, but the wrapper still changes
  // getUserMedia behaviour enough to be worth distinguishing.
  return `${platform}/${engine}`;
}
