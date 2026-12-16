import { useEffect, useState } from "react";
import { MicError } from "../audio/mic.ts";
import { ensurePlaybackCtx } from "../audio/reference.ts";
import { ensureMic, MicCancelled } from "../audio/session.ts";
import { getAccount, recordMarketingConsent, signOut, type Account } from "../data/account.ts";
import { fireAuthToast } from "../data/authToast.ts";
import { micErrorCopy } from "./micErrors.ts";
import { VoiceCard } from "./VoiceCard.tsx";
import { tuning } from "../game/tuning.ts";
import { track, trackSpeechStyle } from "../analytics/client.ts";
import { currentAccountId } from "../data/accountScope.ts";
import { setUsageAnalytics } from "../data/usageAnalytics.ts";
import { CORRIDOR_WIDTH_LABEL, CORRIDOR_WIDTHS, type CorridorWidth } from "../game/gates.ts";
import type { CueStyle } from "../game/run.ts";
import {
  clearSettings,
  loadCorridorWidth,
  loadCueStyle,
  loadSettings,
  loadShareData,
  loadShowPinyin,
  loadShowToneMarks,
  loadShowTranslation,
  saveCorridorWidth,
  saveCueStyle,
  saveSettings,
  saveShowPinyin,
  saveShowToneMarks,
  saveShowTranslation,
  type CalibrationSettings,
} from "../game/settings.ts";
import { resolveSpeaker, type Gender, type Speaker } from "../game/voice.ts";
import {
  adoptInventory,
  inventoryNow,
  inventorySpeaker,
  subscribeInventory,
} from "../audio/inventory.ts";
import { loadRoster } from "../data/speakers.ts";
import { fetchCatalog } from "../data/words.ts";
import { multiWords, type Word } from "../game/words.ts";
import {
  effectiveSpeechStyle,
  loadProficiency,
  loadSpeechStyle,
  saveProficiency,
  saveSpeechStyle,
} from "../game/settings.ts";
import type { SpeechStyle } from "../game/words.ts";
import type { Proficiency } from "../game/tiers.ts";
import { useTier } from "../data/tier.ts";
import { Choice } from "./Choice.tsx";
import { ThemeSection } from "./ThemeSection.tsx";
import { MicrophoneIcon } from "./toneIcons.tsx";
import { Switch } from "./Switch.tsx";
import { loadReminderPrefs, saveReminderPrefs, type ReminderPrefs } from "../data/reminders.ts";
import {
  cachedNewsletterStatus,
  loadNewsletterStatus,
  markNewsletterAsked,
  rememberNewsletterStatus,
} from "../data/newsletter.ts";
import { SPEECH_STYLE_LABEL } from "./speechStyleLabel.ts";

const SHARING = ["on", "off"] as const;

const VOICES = ["female", "male"] as const satisfies readonly Gender[];
/**
 * The switch is labelled by gender because that is what reads to a player, but
 * what it actually matches is **pitch range**. A low-voiced woman flying the
 * man's recordings is the correct outcome, not a mistake to correct: the
 * corridors she is asked to fly are then the ones her own voice reaches. The
 * guess is made from her measured centre, and this control exists for everyone
 * the guess suits badly.
 */
const VOICE_LABEL: Record<Gender, string> = {
  female: "Woman's voice",
  male: "Man's voice",
};

const SPEECH_STYLES = ["textbook", "natural"] as const satisfies readonly SpeechStyle[];

export { SPEECH_STYLE_LABEL };

const PROFICIENCIES = ["beginner", "intermediate"] as const satisfies readonly Proficiency[];

const PROFICIENCY_LABEL: Record<Proficiency, string> = {
  beginner: "Beginner (single syllables only)",
  intermediate: "Intermediate (all words)",
};

const WIDTH_HELP: Record<CorridorWidth, string> = {
  extraNarrow: "Very demanding. Pitch and timing both have to be close.",
  narrow: "Demanding. Your pitch has to sit close to the line.",
  normal: "Moderate difficulty. Good for practice.",
  wide: "Forgiving on pitch. Good while a tone is still new.",
};

function SettingIcon({ children }: { children: React.ReactNode }) {
  return (
    <span className="setting-icon" aria-hidden>
      {children}
    </span>
  );
}

function ChartIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4 19V5M4 19h16M8 17V11M12 17V7M16 17v-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Brief 56: an envelope, for the streak email. */
function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4 6h16v12H4zM4 7l8 6 8-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4 7h16M4 17h16M9 4v6M15 14v6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function LevelIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4 20v-5M11 20V10M18 20V4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PaletteIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-1.3-1.1-1.6-1.1-2.7 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.4 17 3 12 3Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="7.5" cy="11" r="1.3" fill="currentColor" />
      <circle cx="10" cy="7" r="1.3" fill="currentColor" />
      <circle cx="15" cy="7.5" r="1.3" fill="currentColor" />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M5 5.5A2.5 2.5 0 0 1 7.5 3H18v18H7.5A2.5 2.5 0 0 0 5 18.5V5.5ZM5 18.5A2.5 2.5 0 0 1 7.5 21H18"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface Props {
  /** The saved calibration, or null if the player has never calibrated. */
  settings: CalibrationSettings | null;
  
  /** Called after the calibration is recalibrated, so the router can re-check it. */
  onRecalibrate: () => void;
  /** Opens the live preview + sensitivity slider, seeded from `settings`. */
  onFineTune: () => void;
  /** Brief 50 (new foundation): opens the tuner to redo one part. */
  onAdjust?: () => void;
  /** Called after the calibration is deleted, so the router can re-check it. */
  onForget: () => void;
  /** Opens the mic and starts a tutorial run — same gate as the Play tab's own button. */
  onTutorial: () => void;
  onHowTo: () => void;
  /** Called after sign-out resolves, so the router can land on Play home. */
  onSignedOut?: () => void;
  /** Scrolls the named section into view on arrival (e.g. from a Play-home update banner). */
  focus?: "speechStyle" | "theme" | "reminders" | null;
  /** Dev builds only: starts the Lab (goes through the Play tab's gesture path). */
  onDevLab?: () => void;
  /** Dev builds only: opens the magic-link login. */
  onDevLogin?: () => void;
}

/**
 * The settings screen: who you are, and nothing else.
 *
 * It used to carry speed, tunnel width, demo style, motion and a link to the
 * visualiser as well. Difficulty knobs now live in the in-game pause menu,
 * where you find out you want them; the visualiser has its own section on the
 * landing page; and motion follows the OS `prefers-reduced-motion` setting
 * rather than asking a second time in different words.
 *
 * What is left is calibration — the one setting that is about the player rather
 * than the game, and the only place the numbers behind it are shown.
 */
export function Settings({
  settings,
  onRecalibrate,
  onFineTune,
  onAdjust,
  onForget,
  onTutorial,
  onHowTo,
  onSignedOut,
  focus,
  onDevLab,
  onDevLogin,
}: Props) {
  const [confirmForget, setConfirmForget] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Seeded from the store, saved on change — the pause menu's own convention.
  const [sharing, setSharing] = useState<(typeof SHARING)[number]>(() =>
    loadShareData() ? "on" : "off",
  );
  const [account, setAccount] = useState<Account | null>(null);
  /** Brief 56: the streak email. Null until read (or unreadable): the toggle hides. */
  const [reminder, setReminder] = useState<ReminderPrefs | null>(null);
  const [reminderSaving, setReminderSaving] = useState(false);
  /**
   * The newsletter: starts from the last status this browser saw (so the card
   * is there at once), then the fresh answer from Kit replaces it. Undefined
   * only on a first visit while Kit is asked (Subscribe shows, disabled);
   * null when it can't be known (Subscribe offered: a second subscribe is
   * harmless).
   */
  const [newsletter, setNewsletter] = useState<boolean | null | undefined>(() =>
    cachedNewsletterStatus(currentAccountId()),
  );
  const [newsletterSaving, setNewsletterSaving] = useState(false);
  const [newsletterError, setNewsletterError] = useState(false);
  useEffect(() => {
    let live = true;
    void loadReminderPrefs().then((p) => {
      if (live) setReminder(p);
    });
    void loadNewsletterStatus().then((s) => {
      // A failed check keeps the cached answer rather than flipping the card.
      if (live) setNewsletter((prev) => (s === null && prev !== undefined ? prev : s));
    });
    return () => {
      live = false;
    };
  }, []);
  /**
   * The roster, for deciding whether the switch is worth showing at all. Null
   * while it is still being read — the control renders nothing until then, and
   * nothing at all while fewer than two speakers are active, because with one
   * voice there is nothing to switch to.
   */
  const [roster, setRoster] = useState<Speaker[] | null>(null);
  /**
   * The player's *stored* preference, and only that — `?? null`, the same read
   * the app-load resolver makes, never a guess.
   *
   * Seeding this from `guessGender(settings.f0Center)` was wrong and shipped
   * briefly: a legacy player with no stored preference would fly the default
   * speaker at app load and then silently swap to the guessed one mid-session
   * the first time they merely opened this screen, with nothing persisted.
   * Opening a settings screen must not change which voice you are flying.
   *
   * Persisting the guess here was the other option and is worse: a guess is not
   * an explicit choice, and writing one would make it permanent under the rule
   * that an explicit choice is never re-guessed. Calibration is where the guess
   * belongs, because that is where the measurement it is made from happens.
   */
  const [voice, setVoice] = useState<Gender | null>(settings?.voice?.gender ?? null);
  /**
   * The current inventory, only to decide whether the word-mix choice is
   * worth showing — same "nothing to switch to" gate as the voice switch.
   * Read from the live inventory module (`inventoryNow`/`subscribeInventory`)
   * rather than fetched here, since a catalog fetch is already in flight
   * elsewhere by the time a player reaches Settings.
   */
  const [words, setWords] = useState<Word[] | null>(() => inventoryNow());
  useEffect(() => {
    if (focus === "speechStyle") {
      document.getElementById("setting-speech-style")?.scrollIntoView({ block: "center" });
    } else if (focus === "theme") {
      document.getElementById("setting-theme")?.scrollIntoView({ block: "start" });
    } else if (focus === "reminders") {
      // The card mounts once the prefs load, so retry briefly.
      let tries = 0;
      const t = window.setInterval(() => {
        const el = document.getElementById("setting-reminders");
        if (el) el.scrollIntoView({ block: "center" });
        if (el || ++tries > 20) window.clearInterval(t);
      }, 100);
      return () => window.clearInterval(t);
    }
  }, [focus]);
  const [proficiency, setProficiency] = useState<Proficiency>(() => loadProficiency());
  const tier = useTier();
  const [speechStyle, setSpeechStyle] = useState<SpeechStyle>(() => loadSpeechStyle());
  const [width, setWidth] = useState<CorridorWidth>(loadCorridorWidth);
  // "off" is disabled below (broken), so a previously-persisted "off" is
  // coerced back to "pause" rather than silently staying selected.
  const [cueStyle, setCueStyle] = useState<CueStyle>(() => {
    const loaded = loadCueStyle();
    return loaded === "off" ? "pause" : loaded;
  });
  const [translation, setTranslation] = useState<boolean>(loadShowTranslation);
  const [pinyinShown, setPinyinShown] = useState<boolean>(loadShowPinyin);
  const [toneMarksShown, setToneMarksShown] = useState<boolean>(loadShowToneMarks);

  useEffect(() => subscribeInventory(setWords), []);

  useEffect(() => {
    let live = true;
    void getAccount().then((a) => {
      if (live) setAccount(a);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    void loadRoster().then((r) => {
      if (live) setRoster(r);
    });
    return () => {
      live = false;
    };
  }, []);

  /**
   * Fetch the chosen voice's catalog, in its own effect.
   *
   * Deliberately separate from the click handler, and deliberately routed
   * through `adoptInventory` rather than anything that rebuilds a run: a run
   * can still be alive behind this screen, and it picks the new pool up
   * through `Run.setWords` — the seam the late-tier answer already uses.
   * Gates already spawned keep the word and corridor they were built with;
   * nothing is torn down.
   */
  useEffect(() => {
    if (!roster || !voice) return;
    // `voice` is null until the player taps, so a screen visit alone adopts
    // nothing.
    const id = resolveSpeaker(roster, { gender: voice })?.id;
    if (!id || id === inventorySpeaker()) return;
    let live = true;
    void fetchCatalog({ speaker: id }).then((words) => {
      // A switch that landed after the player moved on is still the right
      // catalog for the preference they saved, but another effect may have
      // adopted since — so re-check rather than clobber.
      if (live && id !== inventorySpeaker()) adoptInventory(id, words);
    });
    return () => {
      live = false;
    };
  }, [roster, voice]);

  /**
   * What the control shows: the stored preference when there is one, otherwise
   * the gender of the speaker the player is *actually* flying right now. Never
   * a guess — the control reports the current state, and only a tap changes it.
   */
  const flying: Gender | null =
    voice ??
    (roster ? (resolveSpeaker(roster, null)?.gender ?? null) : null);

  // Both of these lead to screens that listen. iOS Safari grants getUserMedia
  // only inside the gesture, so the mic opens here rather than in the
  // destination screen's mount effect.
  const goListening = (then: () => void) => async () => {
    setBusy(true);
    setError(null);
    try {
      void ensurePlaybackCtx(); // resume cue-playback ctx in-gesture (reference.ts)
      await ensureMic("app-settings");
      then();
    } catch (err) {
      if (!(err instanceof MicCancelled)) {
        setError(micErrorCopy(err instanceof MicError ? err.kind : "unknown"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen settings-screen">
      <h2>Settings</h2>

      {/* Dev builds only. The Lab is a separate instance of the game for
          tuning, and it is not part of the product. */}
      {import.meta.env.DEV && onDevLab && onDevLogin && (
        <section className="setting setting-card setting-dev">
          <div className="setting-card-head">
            <h3>Development</h3>
          </div>
          <div className="setting-actions setting-actions-row">
            <button onClick={onDevLab}>Lab</button>
            <button onClick={onDevLogin}>Login</button>
          </div>
        </section>
      )}

      <section className="setting setting-card">
        <div className="setting-card-head">
          <SettingIcon>
            <MicrophoneIcon />
          </SettingIcon>
          <h3>{tuning().playerRulerV2 ? "Your voice" : "Your voice (calibration)"}</h3>
        </div>
        {tuning().playerRulerV2 ? (
          <VoiceCard
            settings={settings}
            busy={busy}
            onCalibrate={() => void goListening(onRecalibrate)()}
            onAdjust={() => void goListening(onAdjust ?? onRecalibrate)()}
          />
        ) : (
        <>
        {settings ? (
          <div className="setting-callout">
            Centred on <strong>{Math.round(settings.f0Center)} Hz</strong>, your
            speaking pitch, which sits on line 3. Reaching{" "}
            <strong>{settings.rangeSemitones.toFixed(1)} semitones</strong> above it
            gets you to line 5, and{" "}
            <strong>{settings.rangeDownSemitones.toFixed(1)} semitones</strong> below
            it to line 1.
          </div>
        ) : (
          <div className="setting-callout setting-callout-empty">
            Not calibrated yet. The game maps your voice through someone
            else&rsquo;s range until you do.
          </div>
        )}
        <div className="setting-actions setting-actions-row">
          <button
            disabled={busy}
            onClick={() => void goListening(onRecalibrate)()}
          >
            {settings ? "Re-calibrate" : "Calibrate"}
          </button>
          {settings && (
            <button disabled={busy} onClick={() => void goListening(onFineTune)()}>
              Fine-tune
            </button>
          )}
          {settings &&
            (confirmForget ? (
              <button
                className="danger"
                onClick={() => {
                  clearSettings();
                  setConfirmForget(false);
                  onForget();
                }}
              >
                Really forget it?
              </button>
            ) : (
              <button onClick={() => setConfirmForget(true)}>
                Forget my calibration
              </button>
            ))}
        </div>
        </>
        )}
        {settings && flying && (roster?.filter((s) => s.active).length ?? 0) > 1 && (
          <>
            <Choice
              options={VOICES}
              value={flying}
              label={(v) => VOICE_LABEL[v]}
              onChange={(v) => {
                setVoice(v);
                // Read back rather than spreading the `settings` prop, which is
                // not refreshed after a save — spreading it would resurrect the
                // rest of a stale record alongside the new preference.
                saveSettings({ ...(loadSettings() ?? settings), voice: { gender: v } });
                track({ type: "setting_changed", key: "voice", value: v });
              }}
            />
            <p className="param-help">
              Which recording you hear, and whose corridors you fly. This is
              about pitch range, not about you: pick whichever sits closer to
              your own voice.
            </p>
          </>
        )}
        {!tuning().playerRulerV2 && (
          <p className="param-help">
            Re-calibrate if you've changed microphone or room. Fine-tune opens the
            live dot and a sensitivity slider, if the board feels too big or too
            small for your voice.
          </p>
        )}
      </section>

      <ThemeSection
        tier={tier}
        icon={
          <SettingIcon>
            <PaletteIcon />
          </SettingIcon>
        }
      />

      {settings && (
        <section className="setting setting-card">
          <div className="setting-card-head">
            <SettingIcon>
              <LevelIcon />
            </SettingIcon>
            <h3>Proficiency</h3>
          </div>
          {multiWords(words ?? []).length > 0 && (
            <section>
              <h4>Words</h4>
              <Choice
                options={PROFICIENCIES}
                value={proficiency}
                label={(v) => PROFICIENCY_LABEL[v]}
                onChange={(v) => {
                  setProficiency(v);
                  // Also writes wordMix (run.ts's single/multi draw) — see
                  // saveProficiency's own comment for why that's bundled in.
                  saveProficiency(v);
                  track({ type: "setting_changed", key: "proficiency", value: v });
                }}
              />
              <p className="param-help">
                Beginner is single syllables only, applies to each game mode.
                Intermediate adds two-syllable tone pairs into the same run.
              </p>
            </section>
          )}
          <section id="setting-speech-style">
            <h4>Speech style</h4>
            {/* A guest sees the effective style (always textbook), disabled; a
                free/Pro player who later signs out keeps the stored choice. */}
            <Choice
              options={SPEECH_STYLES}
              value={tier === "guest" ? effectiveSpeechStyle(tier) : speechStyle}
              label={(v) => SPEECH_STYLE_LABEL[v]}
              disabled={() => tier === "guest"}
              onChange={(v) => {
                setSpeechStyle(v);
                saveSpeechStyle(v);
                track({ type: "setting_changed", key: "speech_style", value: v });
                trackSpeechStyle(v);
              }}
            />
            <p className="param-help">
            Standard: slow and clear pronunciation. Spoken: a bit faster, the way people really talk.
              {tier === "guest" && " Create a free account to choose."}
            </p>
          </section>
        </section>
      )}

      <section className="setting setting-card">
        <div className="setting-card-head">
          <SettingIcon>
            <SlidersIcon />
          </SettingIcon>
          <h3>Playing</h3>
        </div>
        <section>
          <h4>Tunnel width</h4>
          <Choice
            options={CORRIDOR_WIDTHS}
            value={width}
            label={(w) => CORRIDOR_WIDTH_LABEL[w]}
            onChange={(w) => {
              setWidth(w);
              saveCorridorWidth(w);
              track({ type: "setting_changed", key: "tunnel_width", value: w });
            }}
          />
          <p className="param-help">
            {WIDTH_HELP[width]} Takes effect next run.
          </p>
        </section>

        <section>
          <Switch
            checked={translation}
            onChange={(show) => {
              setTranslation(show);
              saveShowTranslation(show);
              track({ type: "setting_changed", key: "translation", value: show ? "on" : "off" });
            }}
            label="Translation"
            sublabel="English meaning above the pinyin"
          />
        </section>

        <section>
          <Switch
            checked={pinyinShown}
            onChange={(show) => {
              setPinyinShown(show);
              saveShowPinyin(show);
              track({ type: "setting_changed", key: "pinyin", value: show ? "on" : "off" });
            }}
            label="Pinyin"
            sublabel="Romanized spelling under the hanzi"
          />
        </section>

        <section>
          <Switch
            checked={toneMarksShown}
            onChange={(show) => {
              setToneMarksShown(show);
              saveShowToneMarks(show);
              track({ type: "setting_changed", key: "tone_marks", value: show ? "on" : "off" });
            }}
            label="Tone marks"
            sublabel="Pitch-contour clue for how to say it"
          />
        </section>

        <section>
          <Switch
            checked={cueStyle === "pause"}
            disabled
            onChange={(on) => {
              if (!on) return;
              const style: CueStyle = "pause";
              setCueStyle(style);
              saveCueStyle(style);
            }}
            label="Listen-first example"
            sublabel="Native speaker says it, then your turn"
          />
          <p className="param-help">
            Turning it off is coming in a future update.
          </p>
        </section>

      </section>

      <section className="setting setting-card">
        <div className="setting-card-head">
          <SettingIcon>
            <BookIcon />
          </SettingIcon>
          <h3>Learn</h3>
        </div>
        <div className="setting-actions">
          <button disabled={busy} onClick={() => void goListening(onTutorial)()}>
            Tutorial
          </button>
          <button disabled={busy} onClick={onHowTo}>
            How to play
          </button>
        </div>
      </section>

      <section className="setting setting-card">
        <div className="setting-card-head">
          <SettingIcon>
            <ChartIcon />
          </SettingIcon>
          <h3>Usage analytics</h3>
        </div>
        <Choice
          options={SHARING}
          value={sharing}
          onChange={(v) => {
            setSharing(v);
            // Applied at once in this browser, then saved to the account
            // (brief 35). A failed account write is retried on the next sync.
            void setUsageAnalytics(currentAccountId(), v === "on");
            // Sent only when it goes on, from then on: an "off" sends nothing.
            if (v === "on") track({ type: "setting_changed", key: "sharing", value: v });
          }}
        />
        <p className="param-help">
          {sharing === "on"
            ? "Sends data about how you use the app and how your runs go (gates, scores, mic and calibration steps), so we can improve it. Never audio, never your voice. Saved with your account."
            : "Nothing is sent. This applies wherever you're signed in."}{" "}
          {/* A new tab: Settings can be open over a paused run. */}
          Details are in the{" "}
          <a href="/privacy-policy" target="_blank" rel="noopener">
            privacy policy
          </a>
          .
        </p>
      </section>

      {reminder && tier !== "guest" && (
        <section className="setting setting-card" id="setting-reminders">
          <div className="setting-card-head">
            <SettingIcon>
              <MailIcon />
            </SettingIcon>
            <h3>Reminders</h3>
          </div>
          <Switch
            checked={reminder.optIn && !reminder.paused}
            disabled={reminderSaving}
            onChange={(on) => {
              setReminderSaving(true);
              void saveReminderPrefs(on, "settings").then((saved) => {
                if (saved) setReminder(saved);
                setReminderSaving(false);
              });
            }}
            label="Streak reminders (email)"
            sublabel="Only on days your streak is about to end. Max 1 a day."
          />
          {reminder.optIn && reminder.paused && (
            <p className="param-help">Paused after 3 reminders in a row with no run. Turn it on to start again.</p>
          )}
        </section>
      )}

      {tier !== "guest" && (
        <section className="setting setting-card" id="setting-newsletter">
          <div className="setting-card-head">
            <SettingIcon>
              <MailIcon />
            </SettingIcon>
            <h3>Newsletter</h3>
          </div>
          {newsletter ? (
            <p className="param-help">
              You&rsquo;re subscribed{account?.email ? <> as <strong>{account.email}</strong></> : null}. To stop,
              use the unsubscribe link in any email.
            </p>
          ) : (
            <>
              <p className="param-help">Useful tone tips, product news and subscriber-only updates by email.</p>
              {newsletterError && <p className="param-help">Couldn&rsquo;t subscribe. Try again?</p>}
              <div className="setting-actions">
                <button
                  disabled={newsletterSaving || newsletter === undefined}
                  onClick={() => {
                    setNewsletterSaving(true);
                    setNewsletterError(false);
                    void recordMarketingConsent(true, { source: "settings" }).then((ok) => {
                      setNewsletterSaving(false);
                      if (!ok) {
                        setNewsletterError(true);
                        return;
                      }
                      setNewsletter(true);
                      rememberNewsletterStatus(currentAccountId(), true);
                      // Subscribed here: the end-of-run ask has nothing left to offer.
                      markNewsletterAsked(currentAccountId());
                      track({ type: "newsletter_opt_in", source: "settings" });
                    });
                  }}
                >
                  {newsletterSaving ? "Subscribing…" : "Subscribe"}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {account?.status === "permanent" && (
        <section className="setting setting-card">
          <div className="setting-card-head">
            <h3>Account</h3>
          </div>
          <p className="param-help">Signed in as {account.email}</p>
          <div className="setting-actions">
            <button
              onClick={() => {
                void signOut().then(() => {
                  fireAuthToast("signed-out");
                  onSignedOut?.();
                });
              }}
            >
              Sign out
            </button>
          </div>
        </section>
      )}

      {error && <p className="error">{error}</p>}

      
    </div>
  );
}
