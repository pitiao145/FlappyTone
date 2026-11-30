// Brief 57c: the chosen mic. Every request asks for it by exact ID; a mic that
// is gone falls back to the default; switchTo asks in the tap.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getChosenMic, liveTrackLabel, setChosenMic, startMic } from "./mic.ts";

type Constraints = { audio: { deviceId?: { exact: string } } };
const asked: Constraints[] = [];
let gumImpl: (c: Constraints) => Promise<MediaStream>;

class FakeContext {
  sampleRate = 48000;
  state = "running";
  onstatechange: (() => void) | null = null;
  close = vi.fn(async () => {});
  audioWorklet = { addModule: async () => {} };
  resume = async () => {};
  createMediaStreamSource() {
    return { connect: vi.fn(), disconnect: vi.fn() };
  }
}

class FakeNode {
  port = { onmessage: null as unknown };
}

function fakeStream(deviceId: string, label: string): MediaStream {
  const track = {
    label,
    readyState: "live",
    stop: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getSettings: () => ({ deviceId, groupId: deviceId + "-g" }),
  };
  return { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream;
}

const named = (name: string) => Object.assign(new Error(name), { name });

beforeEach(() => {
  asked.length = 0;
  setChosenMic(null);
  gumImpl = async (c) => fakeStream(c.audio.deviceId?.exact ?? "builtin", c.audio.deviceId?.exact ?? "Built-in");
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("AudioWorkletNode", FakeNode);
  vi.stubGlobal("navigator", {
    userAgent: "test",
    mediaDevices: {
      getUserMedia: (c: Constraints) => {
        asked.push(c);
        return gumImpl(c);
      },
    },
  });
  vi.stubGlobal("URL", { createObjectURL: () => "blob:x", revokeObjectURL: () => {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the chosen mic", () => {
  it("asks for the default mic when none is chosen", async () => {
    await startMic(() => {});
    expect(asked[0].audio.deviceId).toBeUndefined();
  });

  it("switchTo asks for the picked mic by exact ID, in the tap, and keeps it", async () => {
    const s = await startMic(() => {});
    const pending = s.switchTo("airpods");
    // Synchronous up to getUserMedia: the tap is not lost.
    expect(asked.at(-1)?.audio.deviceId).toEqual({ exact: "airpods" });
    await pending;
    expect(getChosenMic()).toBe("airpods");
    expect(s.liveMic()?.deviceId).toBe("airpods");

    // A cue's release and re-acquire stays on it.
    s.releaseStream();
    await s.acquireStream();
    expect(asked.at(-1)?.audio.deviceId).toEqual({ exact: "airpods" });
  });

  it("falls back to the default mic when the chosen one is gone", async () => {
    const s = await startMic(() => {});
    gumImpl = async (c) => {
      if (c.audio.deviceId) throw named("OverconstrainedError");
      return fakeStream("builtin", "Built-in");
    };
    await s.switchTo("unplugged");
    expect(asked.at(-1)?.audio.deviceId).toBeUndefined();
    expect(getChosenMic()).toBeNull();
    expect(s.hasStream()).toBe(true);
  });

  it("does not retry a refused permission", async () => {
    const s = await startMic(() => {});
    gumImpl = async () => {
      throw named("NotAllowedError");
    };
    const before = asked.length;
    await expect(s.switchTo("airpods")).rejects.toMatchObject({ kind: "permission-denied" });
    expect(asked.length - before).toBe(1);
  });
});

describe("liveTrackLabel", () => {
  it("drops Chrome's 'Default - ' prefix", () => {
    expect(liveTrackLabel(fakeStream("default", "Default - MacBook Air Microphone"))).toBe("MacBook Air Microphone");
  });
});
