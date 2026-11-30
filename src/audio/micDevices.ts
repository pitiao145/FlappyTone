/**
 * The mic picker's list (brief 57c), from `enumerateDevices()`. Pure: no Web
 * Audio, no `navigator`, so it is tested offline.
 *
 * Browser quirks it handles (research 30 Nov 2026):
 * - Chrome lists the system default mic twice: once as the alias
 *   `deviceId: "default"` (label "Default - <name>"), once as the device.
 *   Windows adds a `"communications"` alias too. An alias is dropped when it
 *   repeats a listed device (same `groupId` or name), else it stays (headless
 *   Chromium's fake "default" stands for no listed device).
 * - Every browser gives empty labels before mic permission. An entry with no
 *   label cannot be shown, so it is dropped.
 * - Safari can change device IDs inside a session, so the list is read fresh
 *   each time (never cached), and the mic in use is matched by ID, then by
 *   group, then by name.
 */

/** The parts of a `MediaDeviceInfo` the list reads. */
export interface DeviceLike {
  kind: string;
  deviceId: string;
  groupId: string;
  label: string;
}

/** The live mic track, from `getSettings()` and `label`. Any part can be missing. */
export interface LiveMic {
  deviceId?: string;
  groupId?: string;
  label?: string | null;
}

export interface MicOption {
  deviceId: string;
  /** For the screen: `cleanMicLabel` applied. */
  label: string;
  /** The mic the browser uses now. */
  current: boolean;
}

const ALIAS_IDS = new Set(["default", "communications"]);

/** Chrome's alias prefixes ("Default - ", "Communications - "), off. */
export function cleanMicLabel(label: string): string {
  return label.replace(/^(Default|Communications) - /, "").trim();
}

export function micOptions(devices: readonly DeviceLike[], live: LiveMic | null): MicOption[] {
  const inputs = devices.filter((d) => d.kind === "audioinput");
  const seen = new Set<string>();
  const options: Array<MicOption & { groupId: string }> = [];
  const devices_ = inputs.filter((d) => d.deviceId && !ALIAS_IDS.has(d.deviceId));
  // An alias stays only when it stands for no listed device (same group or
  // same name): then it is the only way back to that mic.
  const duplicates = (alias: DeviceLike): boolean =>
    devices_.some(
      (d) => (alias.groupId && d.groupId === alias.groupId) || cleanMicLabel(d.label) === cleanMicLabel(alias.label),
    );
  for (const d of inputs) {
    if (!d.deviceId || seen.has(d.deviceId)) continue;
    const label = cleanMicLabel(d.label);
    if (!label) continue;
    if (ALIAS_IDS.has(d.deviceId) && (duplicates(d) || options.some((o) => o.label === label))) continue;
    seen.add(d.deviceId);
    options.push({ deviceId: d.deviceId, label, current: false, groupId: d.groupId });
  }

  const pick = (): number => {
    if (!live) return -1;
    if (live.deviceId) {
      const i = options.findIndex((o) => o.deviceId === live.deviceId);
      if (i >= 0) return i;
    }
    // Opened as Chrome's "default" alias: the alias entry's group, or the
    // track's own group, names the device behind it.
    const alias = live.deviceId ? inputs.find((d) => d.deviceId === live.deviceId) : undefined;
    const groupId = alias?.groupId || live.groupId;
    if (groupId) {
      const i = options.findIndex((o) => o.groupId === groupId);
      if (i >= 0) return i;
    }
    if (live.label) {
      const name = cleanMicLabel(live.label);
      return options.findIndex((o) => o.label === name);
    }
    return -1;
  };
  const current = pick();

  return options.map(({ deviceId, label }, i) => ({ deviceId, label, current: i === current }));
}
