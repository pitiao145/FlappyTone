/**
 * The mic chip and the mic card (brief 57, proposal B "Level ring").
 *
 * The chip sits next to Pause (game) or Mute (Visualiser): a round button
 * whose ring fills with the player's voice. When the mic hears the player
 * badly it turns amber and drops a "Mic too quiet? Tap" bubble. A tap opens
 * the card: a live ring, what is wrong, tips for this device and "Check my
 * voice" into calibration.
 *
 * Both read a mutable `MicMeter` from their own rAF loop and paint the ring
 * through a ref; React only hears about a change of state, which is rare
 * (hard rule 1).
 */
import { useEffect, useRef, useState, type RefObject } from "react";
import { track } from "../analytics/client.ts";
import type { MicOption } from "../audio/micDevices.ts";
import {
  getMicLabel,
  getMicStatus,
  listMics,
  onMicDevicesChange,
  subscribeMicStatus,
  switchMic,
} from "../audio/session.ts";
import { chipLabel, type MicMeter, type MicState } from "../game/micMeter.ts";
import {
  MIC_CARD_BUTTON,
  MIC_CARD_FOOTER,
  MIC_CARD_TITLE,
  MIC_PICK_TITLE,
  MIC_STATE_LINE,
  MIC_SWITCH_FAILED,
  MIC_SWITCH_TIP_DESKTOP,
  MIC_SWITCHING,
  micDevice,
  micPillLabel,
  micTips,
  type MicDevice,
} from "./micCopy.ts";

type MicScreen = "game" | "visualiser";

interface RingProps {
  size: number;
  stroke: number;
  icon: "mic" | "wave";
  fillRef: RefObject<SVGCircleElement | null>;
}

function ringRadius(size: number, stroke: number): number {
  return size / 2 - stroke / 2 - 1;
}

/** The ring: a track, a fill drawn from the meter, and an icon in the middle. */
function MicRing({ size, stroke, icon, fillRef }: RingProps) {
  const r = ringRadius(size, stroke);
  const c = 2 * Math.PI * r;
  const iconSize = Math.round(size * 0.46);
  const at = (size - iconSize) / 2;
  return (
    <svg className="mic-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle className="mic-ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
      <circle
        ref={fillRef}
        className="mic-ring-fill"
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <svg x={at} y={at} width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {icon === "mic" ? (
          <>
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0" />
            <path d="M12 18v3" />
          </>
        ) : (
          <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
        )}
      </svg>
    </svg>
  );
}

/**
 * Paints the ring every frame from `meter.level` and reports a change of
 * state. `onChange` fires on the frame the state changes, and once on mount.
 */
function useMeterLoop(
  meter: MicMeter,
  fillRef: RefObject<SVGCircleElement | null>,
  size: number,
  stroke: number,
  onChange: (s: MicState) => void,
): void {
  const changeRef = useRef(onChange);
  useEffect(() => {
    changeRef.current = onChange;
  });
  useEffect(() => {
    const c = 2 * Math.PI * ringRadius(size, stroke);
    let last: MicState | null = null;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const s = meter.state(performance.now());
      if (s !== last) {
        last = s;
        changeRef.current(s);
      }
      const el = fillRef.current;
      // A sliver always shows, so an empty ring still reads as a meter.
      if (el) el.style.strokeDashoffset = String(c * (1 - Math.max(0.04, meter.level)));
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [meter, fillRef, size, stroke]);
}

interface ChipProps {
  meter: MicMeter;
  screen: MicScreen;
  /** "wave" next to the Visualiser's own mic (mute) button, so it does not read as a second mute. */
  icon?: "mic" | "wave";
  onOpen: () => void;
}

export function MicChip({ meter, screen, icon = "mic", onOpen }: ChipProps) {
  const fillRef = useRef<SVGCircleElement>(null);
  const [state, setState] = useState<MicState>("ok");
  const stateRef = useRef<MicState>("ok");
  useMeterLoop(meter, fillRef, 44, 4, (s) => {
    if (chipLabel(s) && !chipLabel(stateRef.current)) {
      track({ type: "mic_level_help", action: "amber", screen, state: s });
    }
    stateRef.current = s;
    setState(s);
  });
  const label = chipLabel(state);
  const open = () => {
    track({ type: "mic_level_help", action: "open", screen, state });
    onOpen();
  };
  return (
    <div className="mic-chip-wrap">
      <button
        type="button"
        className={`mic-chip is-${state}`}
        onClick={open}
        aria-label={label ? `${label.replace("? Tap", "")}. Open mic help` : "Microphone level. Open mic help"}
        title="Your mic"
      >
        <MicRing size={44} stroke={4} icon={icon} fillRef={fillRef} />
      </button>
      {label && (
        <button type="button" className="mic-chip-bubble" onClick={open}>
          {label}
        </button>
      )}
    </div>
  );
}

/** How often the open card re-reads the mic's name. */
const LABEL_POLL_MS = 500;

/**
 * Which mic the browser uses, for the card's "Using:" line. Read when the card
 * opens, on each mic-status change (a reconnect can land on another device),
 * and every `LABEL_POLL_MS`: the game lets go of the mic for a cue and takes
 * it back without a status change, even while paused. Through that gap (no
 * live track, status still "live") the last name stays. Shown only, never
 * tracked or stored: it can identify a device.
 */
function useMicLabel(): string | null {
  const [label, setLabel] = useState(getMicLabel);
  useEffect(() => {
    const read = () =>
      setLabel((prev) => getMicLabel() ?? (getMicStatus() === "live" ? prev : null));
    const id = window.setInterval(read, LABEL_POLL_MS);
    const unsubscribe = subscribeMicStatus(read);
    return () => {
      window.clearInterval(id);
      unsubscribe();
    };
  }, []);
  return label;
}

interface PillProps {
  label: string;
  device: MicDevice;
  screen: MicScreen;
  state: MicState;
}

/**
 * The mic in use as a pill (brief 57c). With more than one mic it opens the
 * picker: the browser's mics, the one in use ticked. One mic (most phones, or
 * a Safari that lists only the default): the pill only shows the name.
 * The list is read fresh on open, on plug/unplug, on a mic-status change and
 * when the name changes (Safari can change IDs). Names and IDs are never
 * tracked or stored.
 */
function MicPill({ label, device, screen, state }: PillProps) {
  const [mics, setMics] = useState<MicOption[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const alive = useRef(true);
  const refresh = useRef(() => {
    void listMics().then((m) => {
      if (alive.current) setMics(m);
    });
  });
  useEffect(() => {
    alive.current = true;
    const offDevices = onMicDevicesChange(refresh.current);
    const offStatus = subscribeMicStatus(refresh.current);
    return () => {
      alive.current = false;
      offDevices();
      offStatus();
    };
  }, []);
  // On open, and when the name changes: a switch, or a reconnect elsewhere.
  useEffect(() => refresh.current(), [label]);

  const canPick = mics.length > 1;
  const pick = (m: MicOption) => {
    setOpen(false);
    if (m.current) return;
    setBusy(true);
    setFailed(false);
    // In the tap, before any await: getUserMedia must see the gesture (hard rule 4).
    void switchMic(m.deviceId).then((ok) => {
      track({ type: "mic_level_help", action: ok ? "switch_mic" : "switch_mic_failed", screen, state });
      if (!alive.current) return;
      setBusy(false);
      setFailed(!ok);
      refresh.current();
    });
  };

  return (
    <div className="mic-card-device">
      {canPick ? (
        <button
          type="button"
          className="mic-pill"
          aria-expanded={open}
          aria-label={micPillLabel(label, true)}
          disabled={busy}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="mic-pill-name">{busy ? MIC_SWITCHING : label}</span>
          <svg className="mic-pill-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      ) : (
        <p className="mic-pill is-static" aria-label={micPillLabel(label, false)}>
          <span className="mic-pill-name">{label}</span>
        </p>
      )}
      {open && canPick && (
        <ul className="mic-pick" aria-label={MIC_PICK_TITLE}>
          {mics.map((m) => (
            <li key={m.deviceId}>
              <button
                type="button"
                className={`mic-pick-item${m.current ? " is-current" : ""}`}
                aria-current={m.current ? "true" : undefined}
                onClick={() => pick(m)}
              >
                <svg className="mic-pick-tick" width="16" height="16" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12l5 5 9-10" />
                </svg>
                <span>{m.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {failed && (
        <p className="mic-card-switch is-failed" role="status">
          {MIC_SWITCH_FAILED}
        </p>
      )}
      {device === "desktop" && !canPick && <p className="mic-card-switch">{MIC_SWITCH_TIP_DESKTOP}</p>}
    </div>
  );
}

interface CardProps {
  meter: MicMeter;
  screen: MicScreen;
  /** Into calibration. Called inside the tap, so the caller can keep the gesture (hard rule 4). */
  onCheckVoice: () => void;
}

export function MicCard({ meter, screen, onCheckVoice }: CardProps) {
  const fillRef = useRef<SVGCircleElement>(null);
  const [state, setState] = useState<MicState>("ok");
  useMeterLoop(meter, fillRef, 72, 6, setState);
  const [device] = useState(micDevice);
  const label = useMicLabel();
  const tips = micTips(state, device);
  return (
    <section className={`mic-card is-${state}`} aria-label={MIC_CARD_TITLE}>
      <div className="mic-card-head">
        <span className="mic-card-ring">
          <MicRing size={72} stroke={6} icon="mic" fillRef={fillRef} />
        </span>
        <div>
          <h3 className="mic-card-title">{MIC_CARD_TITLE}</h3>
          <p className="mic-card-state" role="status">{MIC_STATE_LINE[state]}</p>
        </div>
      </div>
      {tips.length > 0 && (
        <ul className="mic-card-tips">
          {tips.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {label && <MicPill label={label} device={device} screen={screen} state={state} />}
      <p className="mic-card-foot">{MIC_CARD_FOOTER}</p>
      <button
        type="button"
        className="mic-card-check"
        onClick={() => {
          track({ type: "mic_level_help", action: "check_voice", screen, state });
          onCheckVoice();
        }}
      >
        {MIC_CARD_BUTTON}
      </button>
    </section>
  );
}
