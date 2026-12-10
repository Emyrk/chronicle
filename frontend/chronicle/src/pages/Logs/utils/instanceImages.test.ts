import { describe, expect, it } from "vitest";
import {
  DEFAULT_INSTANCE_ACCENT,
  getInstanceAccentColor,
  getInstanceBackground,
  getInstanceContentLevel,
} from "./instanceImages";

describe("getInstanceContentLevel", () => {
  it("returns the configured expansion level", () => {
    expect(getInstanceContentLevel("Molten Core", 40)).toBe(60);
    expect(getInstanceContentLevel("Black Temple", 25)).toBe(70);
    expect(getInstanceContentLevel("Icecrown Citadel", 25)).toBe(80);
  });

  it("uses raid size to distinguish reused instance names", () => {
    expect(getInstanceContentLevel("Naxxramas", 40)).toBe(60);
    expect(getInstanceContentLevel("Naxxramas", 25)).toBe(80);
    expect(getInstanceContentLevel("Onyxia's Lair", 10)).toBe(80);
  });

  it("does not guess when a reused instance has no raid size", () => {
    expect(getInstanceContentLevel("Naxxramas")).toBeUndefined();
    expect(getInstanceContentLevel("Unknown Instance", 40)).toBeUndefined();
  });
});

describe("getInstanceBackground", () => {
  it("returns the WoW Forever Excavation Site loading screen", () => {
    expect(getInstanceBackground("Excavation Site: Wetlands")).toBe(
      "/c/images/loadingscreens/LoadingScreenExcavationSite.webp",
    );
  });

  it("returns the WoW Forever Ruins of Lordaeron loading screen", () => {
    expect(getInstanceBackground("Ruins of Lordaeron")).toBe(
      "/c/images/loadingscreens/LoadScreenRuinsOfLordaeron.webp",
    );
  });

  it.each([
    ["The Barrow Deeps", "LoadScreenBarrowDeeps"],
    ["Hyjal Summit", "LoadScreenHyjalSummit"],
  ])("returns the Forever loading screen for %s case-insensitively", (name, screen) => {
    const background = `/c/images/loadingscreens/${screen}.webp`;
    expect(getInstanceBackground(name)).toBe(background);
    expect(getInstanceBackground(name.toLowerCase())).toBe(background);
  });

  it("returns the City of Dalaran loading screen case-insensitively", () => {
    const background = "https://icons.chronicleclassic.com/forever/loadingscreens/2959-7e4b16c03c4a4ca4-city-of-dalaran.webp";
    expect(getInstanceBackground("City of Dalaran")).toBe(background);
    expect(getInstanceBackground("city of dalaran")).toBe(background);
    expect(getInstanceContentLevel("City of Dalaran")).toBe(60);
  });

  it("returns The Drowned City loading screen", () => {
    expect(getInstanceBackground("The Drowned City")).toBe(
      "https://icons.chronicleclassic.com/forever/loadingscreens/2970-bea509ce83d9e614-drowned-city.webp",
    );
  });
});

describe("getInstanceAccentColor", () => {
  it("returns the configured accent case-insensitively", () => {
    expect(getInstanceAccentColor("molten core")).toBe("#f97316");
  });

  it("returns the default accent for unknown instances", () => {
    expect(getInstanceAccentColor("Unknown Raid")).toBe(DEFAULT_INSTANCE_ACCENT);
  });
});
