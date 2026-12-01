import { describe, expect, it } from "vitest";
import type { InstanceSearchFieldsResponse } from "@/api/typesGenerated";
import fixture from "./fixtures/searchFields.json";
import { HONORED_FIELDS, REVERED_FIELDS, fieldLock, treeNeedsHonored, treeNeedsRevered } from "./fieldTiers";
import { fieldLabel, fieldGroup } from "./fieldLabels";
import { KINDS } from "./sentenceKinds";
import { emptyForm, formToTree, type SearchForm } from "./queryModel";

const desc = fixture as unknown as InstanceSearchFieldsResponse;
const field = (name: string) => desc.fields.find((f) => f.name === name)!;

describe("fieldTiers", () => {
  it("names real fields", () => {
    for (const name of [...HONORED_FIELDS, ...REVERED_FIELDS]) expect(desc.fields.some((f) => f.name === name), name).toBe(true);
  });

  it("locks by tier", () => {
    expect(fieldLock(field("player.parse"), { honored: false, loggedIn: true })).toBe("honored");
    expect(fieldLock(field("player.parse"), { honored: true, loggedIn: true })).toBeNull();
    expect(fieldLock(field("player.class"), { honored: false, loggedIn: true })).toBeNull();
    expect(fieldLock(field("player.class"), { honored: false, loggedIn: false })).toBe("login");
    expect(fieldLock(field("instance.name"), { honored: false, loggedIn: false })).toBeNull();
    // Unknown access (still loading) is allowed.
    expect(fieldLock(field("player.parse"), {})).toBeNull();
  });

  it("finds Honored fields anywhere in a tree", () => {
    expect(treeNeedsHonored({ and: [{ field: "instance.name", op: "=", value: "x" }] })).toBe(false);
    expect(treeNeedsHonored({ not: { any_player: { or: [{ field: "player.class", op: "=", value: "MAGE" }, { field: "player.dps", op: ">=", value: 1 }] } } })).toBe(true);
    expect(treeNeedsHonored({ count_players: { where: { field: "player.parse", op: ">=", value: 1 }, op: ">=", value: 1 } })).toBe(true);
  });

  it("matches the sentence form's Honored conditions", () => {
    // Each sentence condition is Honored exactly when its query uses an Honored field.
    const samples: Partial<Record<string, Partial<SearchForm>>> = {
      playerParse: { playerParses: [{ name: "", class: "", spec: "", subSpec: "", min: 90, metric: "dps", bosses: [] }] },
      playerStat: { playerStats: [{ name: "", stat: "dps", min: 1, bosses: [] }] },
      bossTime: { bossTimeMaxSeconds: 10 },
      trashTime: { trashTimeMaxSeconds: 10 },
      idleTime: { idleTimeMaxSeconds: 10 },
      clearTime: { clearTimeMaxSeconds: 10 },
      clearParse: { clearParseMin: 90 },
      killParse: { killParseMin: 90 },
      classCount: { classCounts: [{ class: "MAGE", spec: "", subSpec: "", min: 1 }] },
      bossKillTime: { bossKillTimes: [{ boss: "Ragnaros", maxSeconds: 2 }] },
    };
    for (const [kind, sample] of Object.entries(samples)) {
      const def = KINDS.find((k) => k.kind === kind)!;
      expect(treeNeedsHonored(formToTree({ ...emptyForm(), ...sample })), kind).toBe(def.tier === "honored");
    }
  });
});

it.each(["", "honored", "revered", "exalted"])("requires Revered for hostile count at tier %s", (tier) => {
  const revered = tier === "revered" || tier === "exalted";
  expect(fieldLock(field("encounter.hostile_count"), { loggedIn: true, honored: tier !== "", revered })).toBe(revered ? null : "revered");
  expect(fieldLock(field("instance.name"), { loggedIn: true, revered })).toBeNull();
  expect(field("encounter.hostile_count").cost).toBe(40);
});
it("finds restricted fields in shared nested queries and fails closed while loading", () => {
  const predicate = { field: "encounter.hostile_count", op: ">=" as const, value: 3 };
  expect(fieldLock(field("encounter.hostile_count"), {})).toBe("revered");
  expect(treeNeedsRevered({ not: { or: [{ count_encounters: { where: predicate, op: ">=", value: 1 } }] } })).toBe(true);
  expect(treeNeedsRevered({ any_encounter: predicate })).toBe(true);
  expect(treeNeedsRevered({ field: "player.dps", op: ">", value: 1 })).toBe(false);
});


it.each(["encounter.difficulty", "encounter.variant"])("requires Revered and charges expensive cost for %s", (name) => {
  expect(fieldLock(field(name), {})).toBe("revered");
  expect(fieldLock(field(name), { loggedIn: true, honored: true })).toBe("revered");
  expect(fieldLock(field(name), { loggedIn: true, honored: true, revered: false })).toBe("revered");
  expect(fieldLock(field(name), { loggedIn: true, honored: true, revered: true })).toBeNull();
  expect(field(name).cost).toBe(40);
  const predicate = { field: name, op: "=" as const, value: "custom" };
  expect(treeNeedsRevered({ any_encounter: predicate })).toBe(true);
  expect(treeNeedsRevered({ not: { or: [{ count_encounters: { where: predicate, op: ">=", value: 1 } }] } })).toBe(true);
  expect(treeNeedsRevered(formToTree({ ...emptyForm(), killed: ["Hodir"], killedModifiers: { Hodir: { [name === "encounter.difficulty" ? "difficulty" : "variant"]: "custom" } } }))).toBe(true);
});

it("keeps basic named kills available without Revered", () => {
  expect(fieldLock(field("encounter.name"), { loggedIn: true, revered: false })).toBeNull();
  expect(fieldLock(field("encounter.killed"), { loggedIn: true, revered: false })).toBeNull();
  expect(treeNeedsRevered(formToTree({ ...emptyForm(), killed: ["Hodir"] }))).toBe(false);
});

it("requires Revered for encounter player structure without gated fields", () => {
  const player = { any_player: { field: "player.class", op: "=" as const, value: "PRIEST" } };
  expect(treeNeedsRevered(player)).toBe(false);
  expect(treeNeedsRevered({ any_encounter: { and: [player] } })).toBe(true);
  expect(treeNeedsRevered({ not: { count_encounters: { where: { or: [{ count_players: { op: ">=", value: 1 } }] }, op: ">=", value: 1 } } })).toBe(true);
});

it("labels the distinct death count and keeps its Revered gate", () => {
  const name = "encounter.players_died";
  expect(fieldLabel(name)).toBe("Players who died");
  expect(fieldGroup(name).group).toBe("Pull");
  expect(fieldLock(field(name), { loggedIn: true, revered: false })).toBe("revered");
  expect(fieldLock(field(name), { loggedIn: true, revered: true })).toBeNull();
  expect(treeNeedsRevered({ any_encounter: { field: name, op: ">=", value: 5 } })).toBe(true);
});
