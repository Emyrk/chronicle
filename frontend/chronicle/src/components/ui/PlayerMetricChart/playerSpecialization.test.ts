import { describe, expect, it } from "vitest";
import type { ClassTalentData, TalentEntry, TalentTabData } from "@/components/ui/TalentTreeViewer/talentLogic";
import {
  dominantTalentTreeIndex,
  playerTalentSnapshot,
  resolvePlayerSpecialization,
} from "./playerSpecialization";

function talent(name: string, tabIndex: number): TalentEntry {
  return {
    id: tabIndex + 1,
    name,
    tierID: 0,
    columnIndex: tabIndex,
    maxRank: 5,
    tabIndex,
    spellRanks: [],
    iconTexture: "",
  };
}

function tab(
  name: string,
  iconTexture: string,
  orderIndex: number,
  talents: TalentEntry[] = [],
): TalentTabData {
  return {
    id: orderIndex + 1,
    name,
    backgroundFile: "",
    orderIndex,
    iconTexture,
    talents,
  };
}

const warrior: ClassTalentData = {
  id: 1,
  name: "Warrior",
  tabs: [
    tab("Protection", "ability_warrior_defensivestance", 2, [talent("Defiance", 0)]),
    tab("Arms", "ability_warrior_savageblow", 0),
    tab("Fury", "ability_warrior_innerrage", 1, [talent("Bloodthirst", 0)]),
  ],
};

describe("dominantTalentTreeIndex", () => {
  it("returns the unique tree with the most points", () => {
    expect(dominantTalentTreeIndex([20, 31, 0])).toBe(1);
  });

  it("does not guess for tied or empty allocations", () => {
    expect(dominantTalentTreeIndex([25, 25, 1])).toBeNull();
    expect(dominantTalentTreeIndex([0, 0, 0])).toBeNull();
  });
});

describe("resolvePlayerSpecialization", () => {
  it("uses talent tab order rather than response array order", () => {
    expect(resolvePlayerSpecialization(
      { heroClass: "Warrior", summary: [0, 31, 20], trees: ["", "", ""] },
      { "1": warrior },
    )).toEqual({
      name: "Fury",
      iconUrl: "/c/icons/spec_warrior_fury.png",
    });
  });

  it("resolves configured subspecs from full talent ranks", () => {
    const shaman: ClassTalentData = {
      id: 7,
      name: "Shaman",
      tabs: [
        tab("Elemental", "", 0),
        tab("Enhancement", "", 1, [
          talent("Totemic Alignment", 0),
          talent("Ancestral Guardian", 1),
          talent("Spirit Armor", 2),
        ]),
        tab("Restoration", "", 2),
      ],
    };

    expect(resolvePlayerSpecialization(
      { heroClass: "Shaman", summary: [22, 29, 0], trees: ["", "111", ""] },
      { "7": shaman },
      ["vanilla", "nightmare-of-ursol"],
    )).toMatchObject({ name: "Enhancement", subSpec: "Tank" });

    expect(resolvePlayerSpecialization(
      { heroClass: "Shaman", summary: [22, 29, 0], trees: ["", "101", ""] },
      { "7": shaman },
      ["vanilla", "nightmare-of-ursol"],
    )).toMatchObject({ name: "Enhancement", subSpec: "DPS" });
  });

  it("separates Fury Prot from other Fury builds", () => {
    const flavor = ["vanilla", "nightmare-of-ursol"];
    const resolveWarrior = (trees: readonly string[], summary = [20, 31, 0]) =>
      resolvePlayerSpecialization(
        { heroClass: "Warrior", summary, trees },
        { "1": warrior },
        flavor,
      );

    expect(resolveWarrior(["", "1", "1"])).toMatchObject({
      name: "Fury",
      subSpec: "Fury Prot",
    });
    expect(resolveWarrior(["", "1", "0"])).toMatchObject({ name: "Fury" });
    expect(resolveWarrior(["", "1", "0"])?.subSpec).toBeUndefined();
    expect(resolveWarrior(["", "0", "1"])).toMatchObject({ name: "Fury" });
    expect(resolveWarrior(["", "0", "1"])?.subSpec).toBeUndefined();
    expect(resolveWarrior(["", "1", "1"], [31, 20, 0])).toMatchObject({ name: "Arms" });
    expect(resolveWarrior(["", "1", "1"], [31, 20, 0])?.subSpec).toBeUndefined();
  });

  it("normalizes spaced class names and falls back when metadata is missing", () => {
    expect(resolvePlayerSpecialization(
      { heroClass: "Death Knight", summary: [51, 0, 0], trees: ["", "", ""] },
      {},
    )).toBeNull();
  });
});

describe("inferred specialization", () => {
  it("resolves canonical spec without talent assets or fabricated subspec", () => {
    const snapshot = playerTalentSnapshot({ heroClass: "Paladin", talents: null,
      inferredSpecialization: { spec: "Retribution", spellId: 35395 } });
    expect(resolvePlayerSpecialization(snapshot, {})).toEqual({
      name: "Retribution", iconUrl: "/c/icons/spec_paladin_retribution.png", inferred: true,
    });
  });

  it("replaces stale talents with inference and clears inference on repair", () => {
    const snapshots = new Map();
    snapshots.set("player", playerTalentSnapshot({ heroClass: "Warrior",
      talents: { summary: [0, 31, 0], trees: ["", "1", ""] }, inferredSpecialization: null }));
    expect(resolvePlayerSpecialization(snapshots.get("player"), { "1": warrior })?.name).toBe("Fury");
    snapshots.set("player", playerTalentSnapshot({ heroClass: "Warrior", talents: null,
      inferredSpecialization: { spec: "Arms", spellId: 12294 } }));
    expect(resolvePlayerSpecialization(snapshots.get("player"), {})?.name).toBe("Arms");
    snapshots.set("player", playerTalentSnapshot({ heroClass: "Warrior", talents: null, inferredSpecialization: null }));
    expect(resolvePlayerSpecialization(snapshots.get("player"), { "1": warrior })).toBeNull();
  });

  it("prefers real talents over inference", () => {
    const snapshot = playerTalentSnapshot({ heroClass: "Warrior",
      talents: { summary: [0, 31, 0], trees: ["", "1", ""] },
      inferredSpecialization: { spec: "Arms", spellId: 12294 } });
    const resolved = resolvePlayerSpecialization(snapshot, { "1": warrior });
    expect(resolved?.name).toBe("Fury");
    expect(resolved?.inferred).toBeUndefined();
  });
});

it("clears stale Retribution on a nil-talent correction", () => {
  const classes = { "2": { id: 2, name: "Paladin", tabs: [
    tab("Holy", "", 0), tab("Protection", "", 1), tab("Retribution", "", 2),
  ] } };
  let snapshot = playerTalentSnapshot({ heroClass: "Paladin",
    talents: { summary: [0, 0, 31], trees: ["", "", "1"] }, inferredSpecialization: null });
  expect(resolvePlayerSpecialization(snapshot, classes)?.name).toBe("Retribution");
  snapshot = playerTalentSnapshot({ heroClass: "Paladin", talents: null, inferredSpecialization: null });
  expect(resolvePlayerSpecialization(snapshot, classes)).toBeNull();
});
