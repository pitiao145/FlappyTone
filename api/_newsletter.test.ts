import { describe, expect, it } from "vitest";
import { kitSubscribed, newsletterTagNames } from "./newsletter.js";

describe("newsletterTagNames", () => {
  it("tags each app opt-in by where it happened", () => {
    expect(newsletterTagNames("signup", undefined)).toEqual(["FT-signup"]);
    expect(newsletterTagNames("run_ask", undefined)).toEqual(["FT-run-ask"]);
    expect(newsletterTagNames("settings", undefined)).toEqual(["FT-settings"]);
  });

  it("adds the tool a lead came from", () => {
    expect(newsletterTagNames("signup", "tone-visualizer")).toEqual(["FT-signup", "FT-tool-tone-visualizer"]);
  });

  it("ignores unknown sources and unsafe tool slugs", () => {
    expect(newsletterTagNames("toString", undefined)).toEqual([]);
    expect(newsletterTagNames(undefined, "Tone Visualizer")).toEqual([]);
    expect(newsletterTagNames("signup", "../x")).toEqual(["FT-signup"]);
    expect(newsletterTagNames("signup", "a".repeat(41))).toEqual(["FT-signup"]);
  });
});

describe("kitSubscribed", () => {
  it("is true only for an active subscriber with that email", () => {
    expect(kitSubscribed("A@b.com", { subscribers: [{ email_address: "a@b.com", state: "active" }] })).toBe(true);
    expect(kitSubscribed("a@b.com", { subscribers: [{ email_address: "a@b.com", state: "cancelled" }] })).toBe(false);
    expect(kitSubscribed("a@b.com", { subscribers: [{ email_address: "c@d.com", state: "active" }] })).toBe(false);
    expect(kitSubscribed("a@b.com", { subscribers: [] })).toBe(false);
    expect(kitSubscribed("a@b.com", null)).toBe(false);
  });
});
