import { describe, expect, it } from "vitest";
import { MIC_STATE_LINE, MIC_SWITCH_FAILED, MIC_SWITCH_TIP_DESKTOP, micPillLabel, micTips } from "./micCopy.ts";

describe("mic card copy", () => {
  it("has a state line for every state", () => {
    expect(Object.keys(MIC_STATE_LINE).sort()).toEqual(["loud", "noisy", "ok", "quiet"]);
  });

  it("gives no tips when the mic is fine", () => {
    expect(micTips("ok", "phone")).toEqual([]);
    expect(micTips("ok", "desktop")).toEqual([]);
  });

  it("tells a phone player to hold it closer, a desktop player about the headset", () => {
    expect(micTips("quiet", "phone")[0]).toMatch(/phone closer/);
    expect(micTips("quiet", "desktop").join(" ")).toMatch(/headset/);
    expect(micTips("noisy", "desktop")).toEqual(micTips("quiet", "desktop"));
  });

  it("tells a loud player to move away, on any device", () => {
    expect(micTips("loud", "phone")).toEqual(["Move a bit away from the mic."]);
    expect(micTips("loud", "desktop")).toEqual(["Move a bit away from the mic."]);
  });

  it("names the mic in use, says when the pill opens a picker, and tells a desktop player where to change it", () => {
    expect(micPillLabel("MacBook Pro Microphone", false)).toBe("Microphone: MacBook Pro Microphone");
    expect(micPillLabel("AirPods", true)).toBe("Microphone: AirPods. Change mic");
    expect(MIC_SWITCH_FAILED).toMatch(/default mic/);
    expect(MIC_SWITCH_TIP_DESKTOP).toMatch(/system sound settings/);
    expect(MIC_SWITCH_TIP_DESKTOP).toMatch(/site settings/);
  });
});
