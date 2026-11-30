// Brief 57b: the mic card's "Using: <mic>" line reads the live track's label.
import { describe, expect, it } from "vitest";
import { liveTrackLabel } from "./mic.ts";

function stream(...tracks: Array<{ label: string; readyState: string }>): MediaStream {
  return { getAudioTracks: () => tracks } as unknown as MediaStream;
}

describe("liveTrackLabel", () => {
  it("gives the first live track's label", () => {
    expect(
      liveTrackLabel(
        stream({ label: "Old mic", readyState: "ended" }, { label: "MacBook Pro Microphone", readyState: "live" }),
      ),
    ).toBe("MacBook Pro Microphone");
  });

  it("is null with no stream", () => {
    expect(liveTrackLabel(null)).toBeNull();
  });

  it("is null with no live track", () => {
    expect(liveTrackLabel(stream())).toBeNull();
    expect(liveTrackLabel(stream({ label: "Gone", readyState: "ended" }))).toBeNull();
  });

  it("is null when the label is empty", () => {
    expect(liveTrackLabel(stream({ label: "", readyState: "live" }))).toBeNull();
    expect(liveTrackLabel(stream({ label: "   ", readyState: "live" }))).toBeNull();
  });
});
