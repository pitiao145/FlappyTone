// Brief 57c: the mic picker's list, from enumerateDevices() as Chrome and
// Safari give it.
import { describe, expect, it } from "vitest";
import { cleanMicLabel, micOptions, type DeviceLike } from "./micDevices.ts";

const mic = (deviceId: string, label: string, groupId = deviceId + "-g"): DeviceLike => ({
  kind: "audioinput",
  deviceId,
  groupId,
  label,
});

// Chrome on a Mac with AirPods: the default alias first, then the devices.
const chromeMac: DeviceLike[] = [
  mic("default", "Default - MacBook Air Microphone (Built-in)", "builtin-g"),
  mic("builtin", "MacBook Air Microphone (Built-in)", "builtin-g"),
  mic("airpods", "AirPods Pro (Bluetooth)", "airpods-g"),
  { kind: "audiooutput", deviceId: "default", groupId: "builtin-g", label: "Default - MacBook Air Speakers" },
  { kind: "videoinput", deviceId: "cam", groupId: "cam-g", label: "FaceTime HD Camera" },
];

describe("cleanMicLabel", () => {
  it("drops Chrome's alias prefixes", () => {
    expect(cleanMicLabel("Default - MacBook Air Microphone (Built-in)")).toBe("MacBook Air Microphone (Built-in)");
    expect(cleanMicLabel("Communications - Headset (USB)")).toBe("Headset (USB)");
    expect(cleanMicLabel("iPhone Microphone")).toBe("iPhone Microphone");
  });
});

describe("micOptions", () => {
  it("lists real mics only: no Chrome aliases, no outputs, no cameras", () => {
    expect(micOptions(chromeMac, null).map((o) => o.deviceId)).toEqual(["builtin", "airpods"]);
  });

  it("drops Windows' communications alias too", () => {
    const win = [mic("default", "Default - Headset", "h"), mic("communications", "Communications - Headset", "h"), mic("h1", "Headset", "h")];
    expect(micOptions(win, null).map((o) => o.label)).toEqual(["Headset"]);
  });

  it("keeps an alias that stands for no listed mic, so the player can go back to it", () => {
    const fake = [mic("default", "Fake Default Audio Input", "fd"), mic("f1", "Fake Audio Input 1", "f1g"), mic("f2", "Fake Audio Input 2", "f2g")];
    const o = micOptions(fake, { deviceId: "default", label: "Fake Default Audio Input" });
    expect(o.map((m) => m.label)).toEqual(["Fake Default Audio Input", "Fake Audio Input 1", "Fake Audio Input 2"]);
    expect(o[0].current).toBe(true);
  });

  it("drops mics without a name (no permission yet) and repeated IDs", () => {
    expect(micOptions([mic("a", ""), mic("b", "USB Mic"), mic("b", "USB Mic")], null).map((o) => o.deviceId)).toEqual(["b"]);
  });

  it("ticks the mic in use by its ID", () => {
    const o = micOptions(chromeMac, { deviceId: "airpods", label: "AirPods Pro (Bluetooth)" });
    expect(o.filter((m) => m.current).map((m) => m.deviceId)).toEqual(["airpods"]);
  });

  it("ticks the device behind Chrome's default alias, by group", () => {
    const o = micOptions(chromeMac, { deviceId: "default", groupId: "builtin-g", label: "Default - MacBook Air Microphone (Built-in)" });
    expect(o.filter((m) => m.current).map((m) => m.deviceId)).toEqual(["builtin"]);
  });

  it("ticks by name when Safari changed the ID", () => {
    const safari = [mic("s1", "MacBook Air Microphone"), mic("s2", "AirPods Pro")];
    const o = micOptions(safari, { deviceId: "old-id", label: "AirPods Pro" });
    expect(o.filter((m) => m.current).map((m) => m.deviceId)).toEqual(["s2"]);
  });

  it("ticks nothing when the mic in use is not listed", () => {
    expect(micOptions(chromeMac, { deviceId: "gone", label: "Old USB mic" }).some((m) => m.current)).toBe(false);
  });

  it("gives one mic for an iPhone, so there is no picker", () => {
    expect(micOptions([mic("ios", "iPhone Microphone")], { label: "iPhone Microphone" })).toEqual([
      { deviceId: "ios", label: "iPhone Microphone", current: true },
    ]);
  });
});
