import { describe, expect, it } from "vitest";
import { SLOT } from "./gearListModel";
import {
  activeItemFilters,
  equipmentSearchParams,
  addableItemFilters,
  itemFilterChipLabel,
  itemFilterSearchParams,
  type ItemFilterContext,
} from "./itemFilters";

const WARRIOR = 1;
const SHAMAN = 7;
const MAGE = 8;

const chest = (classId?: number): ItemFilterContext => ({
  slotIndex: SLOT.chest,
  classId,
  characterLevel: 60,
});

const labels = (ctx: ItemFilterContext, overrides = {}) =>
  activeItemFilters(ctx, overrides).map((f) => itemFilterChipLabel(f, ctx));

describe("item filters", () => {
  it("pre-selects every wearable tier on armor slots", () => {
    expect(labels(chest(WARRIOR))).toEqual(["Plate, Mail, Leather, Cloth"]);
    expect(labels(chest(SHAMAN))).toEqual(["Mail, Leather, Cloth"]);
    expect(labels(chest(4))).toEqual(["Leather, Cloth"]);
    expect(labels(chest(2))).toEqual(["Plate, Mail, Leather, Cloth"]);
    expect(itemFilterSearchParams(activeItemFilters(chest(MAGE), {}))).toEqual({
      class: "4",
      subclass: "1",
    });
  });

  it("starts with no filters when the class is unknown", () => {
    expect(labels(chest())).toEqual([]);
  });

  it("hides the armor filter on non-armor slots", () => {
    const ring = { ...chest(WARRIOR), slotIndex: SLOT.finger1 };
    const active = activeItemFilters(ring, {});
    expect(active).toEqual([]);
    expect(addableItemFilters(ring, active).map((d) => d.id)).toEqual([
      "quality",
      "reqLevel",
      "itemLevel",
    ]);
  });

  it("lets the user remove or widen the default armor filter", () => {
    expect(labels(chest(WARRIOR), { armor: null })).toEqual([]);
    expect(labels(chest(WARRIOR), { armor: ["4", "2"] })).toEqual([
      "Plate, Leather",
    ]);
  });

  it("offers every armor type regardless of class", () => {
    const active = activeItemFilters(chest(MAGE), { armor: ["4", "1"] });
    expect(itemFilterSearchParams(active).subclass).toBe("4,1");
  });

  it("treats freshly added, unset filters as no filter", () => {
    const ctx = chest();
    const overrides = { quality: [], itemLevel: 0 };
    expect(labels(ctx, overrides)).toEqual(["Quality: any", "Item level: any"]);
    expect(itemFilterSearchParams(activeItemFilters(ctx, overrides))).toEqual(
      {},
    );
  });

  it("builds search params from every active filter", () => {
    const ctx = chest(WARRIOR);
    const active = activeItemFilters(ctx, {
      quality: ["3", "4"],
      reqLevel: 40,
      itemLevel: 66,
    });
    expect(active.map((f) => itemFilterChipLabel(f, ctx))).toEqual([
      "Plate, Mail, Leather, Cloth",
      "Rare, Epic",
      "Req level ≤ 40",
      "Item level ≤ 66",
    ]);
    expect(itemFilterSearchParams(active)).toEqual({
      class: "4",
      subclass: "4,3,2,1",
      quality: "3,4",
      maxRequiredLevel: 40,
      maxItemLevel: 66,
    });
    expect(addableItemFilters(ctx, active)).toEqual([]);
  });

  it("clamps the required level to the dataset's level cap", () => {
    const active = activeItemFilters(chest(), { reqLevel: 90 });
    expect(itemFilterSearchParams(active).maxRequiredLevel).toBe(60);
  });
});

describe("class equipment eligibility", () => {
  it("restricts main hand weapon types and passes the playable class mask", () => {
    expect(equipmentSearchParams({ slotIndex: SLOT.mainHand, classId: MAGE })).toEqual({
      slot: "13,17,21", class: "2", weaponSubclasses: "7,10,15", equipClassMask: 128,
    });
    expect(equipmentSearchParams({ slotIndex: SLOT.mainHand })).toEqual({ slot: "13,17,21" });
  });

  it("keeps holdables without granting shields or dual wield to every class", () => {
    const offHand = (classId: number, characterLevel = 60) =>
      equipmentSearchParams({ slotIndex: SLOT.offHand, classId, characterLevel });
    expect(offHand(MAGE).slot).toBe("23");
    expect(offHand(2).slot).toBe("23,14");
    expect(offHand(4).slot).toBe("23,13,22");
    expect(offHand(4).weaponSubclasses).toBe("4,7,13,15");
    expect(offHand(4, 80).weaponSubclasses).toContain(",0");
    expect(offHand(SHAMAN).slot).toBe("23,14");
    expect(offHand(SHAMAN, 70).slot).toBe("23,14,13,22");
  });

  it("distinguishes wands, ranged weapons, and class relics", () => {
    const ranged = (classId: number) => equipmentSearchParams({ slotIndex: SLOT.ranged, classId });
    expect(ranged(MAGE).subclass).toBe("19");
    expect(ranged(4).subclass).toBe("2,3,16,18");
    expect(ranged(2)).toEqual({ slot: "28", class: "4", subclass: "7", equipClassMask: 2 });
  });
});

it("allows replacing and removing class weapon defaults", () => {
  const ctx = { slotIndex: SLOT.mainHand, classId: MAGE };
  expect(labels(ctx, { weapon: ["0"] })).toEqual(["1H Axe"]);
  expect(equipmentSearchParams(ctx, { weapon: ["0"] })).toEqual({
    slot: "13,17,21", class: "2", weaponSubclasses: "0",
  });
  expect(equipmentSearchParams(ctx, { weapon: null })).toEqual({ slot: "13,17,21" });
});

it("lets users mix weapons with shields or relics and clear the chip", () => {
  const off = { slotIndex: SLOT.offHand, classId: MAGE };
  expect(equipmentSearchParams(off, { weapon: ["shield", "15"] })).toEqual({
    slot: "14,13,22", weaponSubclasses: "15",
  });
  expect(equipmentSearchParams(off, { weapon: [] })).toEqual({ slot: "13,14,22,23" });
  const ranged = { slotIndex: SLOT.ranged, classId: MAGE };
  expect(equipmentSearchParams(ranged, { weapon: ["19", "7"] })).toEqual({
    slot: "15,25,26,28", subclass: "19,7",
  });
});
