import { describe, expect, it } from "vitest";
import { SLOT } from "./gearListModel";
import {
  activeItemFilters,
  addableItemFilters,
  itemFilterChipLabel,
  itemFilterSearchParams,
  wearableArmorTypes,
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

describe("wearableArmorTypes", () => {
  it("lists what a class can wear, heaviest first", () => {
    expect(wearableArmorTypes(WARRIOR)).toEqual(["4", "3", "2", "1"]);
    expect(wearableArmorTypes(SHAMAN)).toEqual(["3", "2", "1"]);
    expect(wearableArmorTypes(MAGE)).toEqual(["1"]);
  });

  it("offers every type when the class is unknown", () => {
    expect(wearableArmorTypes()).toEqual(["4", "3", "2", "1"]);
    expect(wearableArmorTypes(0)).toEqual(["4", "3", "2", "1"]);
  });
});

describe("item filters", () => {
  it("pre-selects the class's heaviest armor on armor slots", () => {
    expect(labels(chest(WARRIOR))).toEqual(["Plate"]);
    expect(labels(chest(SHAMAN))).toEqual(["Mail"]);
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

  it("drops armor selections the class cannot wear", () => {
    const active = activeItemFilters(chest(MAGE), { armor: ["4", "1"] });
    expect(itemFilterSearchParams(active).subclass).toBe("1");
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
      "Plate",
      "Rare, Epic",
      "Req level ≤ 40",
      "Item level ≤ 66",
    ]);
    expect(itemFilterSearchParams(active)).toEqual({
      class: "4",
      subclass: "4",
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
