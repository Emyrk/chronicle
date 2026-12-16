import { describe, expect, it } from "vitest";
import type { PanelFilter } from "./processors/filters";
import { describeEntityFilters, followedSelections, selectionBadge, type EntityScope } from "./entityScope";

const none: EntityScope = { players: [], enemies: [] };
const some: EntityScope = { players: ["Thrall", "Jaina", "Rexxar"], enemies: ["Ragnaros"] };

const damageDone: PanelFilter[] = [
  { type: "source_type", value: "selected_players" },
  { type: "target_type", value: "selected_enemies", combinator: "and" },
];
const byType: PanelFilter[] = [
  { type: "source_type", value: ["player", "pet"] },
  { type: "target_type", value: ["enemy"], combinator: "and" },
];

describe("followedSelections", () => {
  it("finds selections on any entity filter, including custom charts", () => {
    expect([...followedSelections(damageDone)].sort()).toEqual(["enemies", "players"]);
    expect([...followedSelections([{ type: "shield_caster", value: ["selected_players"] }])]).toEqual(["players"]);
    expect(followedSelections(byType).size).toBe(0);
  });
});

describe("selectionBadge", () => {
  it("only shows when the selection narrows the series", () => {
    expect(selectionBadge(damageDone, none)).toBeNull();
    expect(selectionBadge(byType, some)).toBeNull();
    expect(selectionBadge(damageDone, some)).toBe("3 players · 1 enemy");
    expect(selectionBadge(damageDone, { players: [], enemies: ["A", "B"] })).toBe("2 enemies");
  });
});

describe("describeEntityFilters", () => {
  it("says when a selection falls back to everyone", () => {
    expect(describeEntityFilters("Damage Done", damageDone, none)).toBe(
      "Damage Done from all players (none selected) to all enemies (none selected)",
    );
  });

  it("names the selected entities", () => {
    expect(describeEntityFilters("Damage Done", damageDone, some)).toBe(
      "Damage Done from selected players (Thrall, Jaina +1) to selected enemies (Ragnaros)",
    );
  });

  it("describes types, custom entries, missing sides, and other filters", () => {
    expect(describeEntityFilters("Damage", byType, none)).toBe("Damage from players, pets to enemies");
    expect(describeEntityFilters("Healing Taken", [
      { type: "target_type", value: "selected_players" },
      { type: "ability_name", value: "Flash Heal", combinator: "and" },
    ], none)).toBe("Healing Taken from anyone to all players (none selected) (+1 more filter)");
    expect(describeEntityFilters("Damage", [
      { type: "source_type", value: ["custom", "Wolf"] },
      { type: "source_type", value: ["pet"], combinator: "or", negate: true },
    ], none)).toBe("Damage from Wolf or not pets to anyone");
  });
});

describe("unit names in filters", () => {
  it("names custom GUIDs and folds their pets in", () => {
    const scope: EntityScope = {
      players: [],
      enemies: [],
      lookup: (guid) => ({
        "0xA": { name: "Ravis", className: "PALADIN" },
        "0xP": { name: "Wolf", owner: "0xA" },
      } as Record<string, { name: string; className?: string; owner?: string }>)[guid],
    };
    expect(describeEntityFilters("Damage Taken", [
      { type: "target_type", value: ["0xA", "0xP"] },
    ], scope)).toBe("Damage Taken from anyone to Ravis + pets");
  });
});
