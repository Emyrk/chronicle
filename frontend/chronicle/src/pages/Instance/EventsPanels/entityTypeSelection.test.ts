import { describe, expect, it } from "vitest";
import { entityFilterMode, entityFilterModeDefault, toggleEntityTypeSelection } from "./entityTypeSelection";

describe("toggleEntityTypeSelection", () => {
  it.each(["selected_players", "selected_enemies", "custom"])("selecting %s clears types", (identity) => {
    expect(toggleEntityTypeSelection(["player", "pet"], identity)).toEqual([identity]);
  });

  it.each(["player", "pet", "enemy_pet", "enemy", "vehicle", "object", "none"])("selecting %s clears identities and custom entries", (type) => {
    for (const identity of ["selected_players", "selected_enemies", "custom"]) {
      expect(toggleEntityTypeSelection([identity, "Wolf", "0x0000000000000001"], type)).toEqual([type]);
    }
  });

  it("keeps types multi-select and allows deselecting them", () => {
    expect(toggleEntityTypeSelection(["player"], "pet")).toEqual(["player", "pet"]);
    expect(toggleEntityTypeSelection(["player", "pet"], "player")).toEqual(["pet"]);
    expect(toggleEntityTypeSelection(["pet"], "pet")).toEqual([]);
  });

  it("keeps identities single-select and allows deselecting them", () => {
    expect(toggleEntityTypeSelection(["selected_players"], "selected_enemies")).toEqual(["selected_enemies"]);
    expect(toggleEntityTypeSelection(["selected_players"], "selected_players")).toEqual([]);
  });

  it("clears custom entries when leaving or deselecting Custom", () => {
    expect(toggleEntityTypeSelection(["custom", "Wolf"], "selected_players")).toEqual(["selected_players"]);
    expect(toggleEntityTypeSelection(["custom", "Wolf"], "custom")).toEqual([]);
  });

  it("normalizes a legacy mixed selection on the next toggle", () => {
    expect(toggleEntityTypeSelection(["selected_players", "player", "pet"], "selected_players")).toEqual([]);
    expect(toggleEntityTypeSelection(["selected_players", "player", "pet"], "player")).toEqual(["pet"]);
  });
});

describe("entityFilterMode", () => {
  it.each([
    [["selected_players"], "follow"],
    [["selected_enemies"], "follow"],
    [["custom", "Wolf"], "custom"],
    [["Wolf"], "custom"],
    [["player", "pet"], "type"],
    [[], null],
  ] as const)("%j is %s", (values, mode) => {
    expect(entityFilterMode([...values])).toBe(mode);
  });

  it("round-trips each mode's default", () => {
    for (const mode of ["follow", "type", "custom"] as const) {
      expect(entityFilterMode(entityFilterModeDefault(mode))).toBe(mode);
    }
  });
});
