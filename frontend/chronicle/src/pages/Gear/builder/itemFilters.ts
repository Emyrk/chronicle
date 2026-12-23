import { CLASS_NAME_TO_ID } from "@/pages/Rankings/classDisplay";
import type { SearchItemsParams } from "@/api/gamedata";
import { SLOT } from "./gearListModel";

/**
 * Item-picker filters as data. The picker renders one chip per active
 * filter plus an "add filter" menu, so a new search option is one entry in
 * ITEM_FILTERS (and its line in itemFilterSearchParams) rather than another
 * control squeezed into the toolbar.
 */

export type ItemFilterId = "armor" | "quality" | "reqLevel" | "itemLevel";

/** Choice filters hold the selected option values; ceilings hold a number (0 = not set yet). */
export type ItemFilterValue = readonly string[] | number;

/**
 * The user's edits on top of the context defaults: a missing key keeps the
 * default, `null` removes a default filter.
 */
export type ItemFilterOverrides = Partial<
  Record<ItemFilterId, ItemFilterValue | null>
>;

export interface ItemFilterContext {
  slotIndex: number;
  /** WoW numeric class ID of the list being edited, when known. */
  classId?: number;
  /** Level cap for the dataset; bounds the required-level filter. */
  characterLevel?: number;
}

export interface ItemFilterOption {
  value: string;
  label: string;
  /** Item quality for colouring the label, on quality options. */
  quality?: number;
}

interface ItemFilterBase {
  id: ItemFilterId;
  /** Name in the add-filter menu and on an unset chip. */
  label: string;
  available?: (ctx: ItemFilterContext) => boolean;
}

export interface ChoiceItemFilter extends ItemFilterBase {
  kind: "choice";
  options: (ctx: ItemFilterContext) => ItemFilterOption[];
}

export interface CeilingItemFilter extends ItemFilterBase {
  kind: "ceiling";
  /** Chip text before the number, e.g. "Req level ≤". */
  prefix: string;
  max: (ctx: ItemFilterContext) => number;
}

export type ItemFilterDef = ChoiceItemFilter | CeilingItemFilter;

export interface ActiveItemFilter {
  def: ItemFilterDef;
  value: ItemFilterValue;
}

// ─── Armor ───────────────────────────────────────────────────

const ARMOR_SLOTS = new Set<number>([
  SLOT.head, SLOT.shoulder, SLOT.chest, SLOT.wrist,
  SLOT.hands, SLOT.waist, SLOT.legs, SLOT.feet,
]);

/** Item subclass IDs within item class 4 (armor). */
const ARMOR_LABELS: Record<string, string> = {
  "1": "Cloth",
  "2": "Leather",
  "3": "Mail",
  "4": "Plate",
};
const ALL_ARMOR = ["4", "3", "2", "1"] as const;

/** Heaviest armor subclass each class can wear; everything lighter is wearable too. */
const HEAVIEST_ARMOR: Record<number, number> = {
  [CLASS_NAME_TO_ID.WARRIOR]: 4,
  [CLASS_NAME_TO_ID.PALADIN]: 4,
  [CLASS_NAME_TO_ID.DEATHKNIGHT]: 4,
  [CLASS_NAME_TO_ID.HUNTER]: 3,
  [CLASS_NAME_TO_ID.SHAMAN]: 3,
  [CLASS_NAME_TO_ID.ROGUE]: 2,
  [CLASS_NAME_TO_ID.DRUID]: 2,
  [CLASS_NAME_TO_ID.PRIEST]: 1,
  [CLASS_NAME_TO_ID.MAGE]: 1,
  [CLASS_NAME_TO_ID.WARLOCK]: 1,
};

/**
 * Armor subclasses a class can wear, heaviest first. An unknown class gets
 * every type.
 */
export function wearableArmorTypes(classId?: number): string[] {
  const heaviest = classId != null ? HEAVIEST_ARMOR[classId] : undefined;
  if (heaviest == null) return [...ALL_ARMOR];
  return ALL_ARMOR.filter((type) => Number(type) <= heaviest);
}

// ─── Registry ────────────────────────────────────────────────

export const ITEM_FILTERS: readonly ItemFilterDef[] = [
  {
    id: "armor",
    kind: "choice",
    label: "Armor type",
    available: (ctx) => ARMOR_SLOTS.has(ctx.slotIndex),
    options: (ctx) =>
      wearableArmorTypes(ctx.classId).map((value) => ({
        value,
        label: ARMOR_LABELS[value],
      })),
  },
  {
    id: "quality",
    kind: "choice",
    label: "Quality",
    options: () => [
      { value: "2", label: "Uncommon", quality: 2 },
      { value: "3", label: "Rare", quality: 3 },
      { value: "4", label: "Epic", quality: 4 },
      { value: "5", label: "Legendary", quality: 5 },
    ],
  },
  {
    id: "reqLevel",
    kind: "ceiling",
    label: "Required level",
    prefix: "Req level ≤",
    max: (ctx) => ctx.characterLevel ?? 80,
  },
  {
    id: "itemLevel",
    kind: "ceiling",
    label: "Item level",
    prefix: "Item level ≤",
    max: () => 9999,
  },
];

/**
 * Filters applied before the user touches anything. A known class starts
 * on its heaviest armor type — the lighter wearable types stay one click
 * away in the chip, and unwearable ones are not offered at all.
 */
export function defaultItemFilters(
  ctx: ItemFilterContext,
): Partial<Record<ItemFilterId, ItemFilterValue>> {
  if (ctx.classId == null || HEAVIEST_ARMOR[ctx.classId] == null) return {};
  return { armor: [String(HEAVIEST_ARMOR[ctx.classId])] };
}

function normalize(
  def: ItemFilterDef,
  value: ItemFilterValue,
  ctx: ItemFilterContext,
): ItemFilterValue {
  if (def.kind === "ceiling") {
    const n = typeof value === "number" && Number.isInteger(value) ? value : 0;
    return Math.max(0, Math.min(n, def.max(ctx)));
  }
  // Drop selections the context no longer offers (the class changed).
  const allowed = new Set(def.options(ctx).map((option) => option.value));
  return (Array.isArray(value) ? value : []).filter((v: string) =>
    allowed.has(v),
  );
}

/** The chips to show for this context, in registry order. */
export function activeItemFilters(
  ctx: ItemFilterContext,
  overrides: ItemFilterOverrides,
): ActiveItemFilter[] {
  const defaults = defaultItemFilters(ctx);
  const active: ActiveItemFilter[] = [];
  for (const def of ITEM_FILTERS) {
    if (def.available && !def.available(ctx)) continue;
    const value = def.id in overrides ? overrides[def.id] : defaults[def.id];
    if (value == null) continue;
    active.push({ def, value: normalize(def, value, ctx) });
  }
  return active;
}

/** Filters that can still be added in this context. */
export function addableItemFilters(
  ctx: ItemFilterContext,
  active: readonly ActiveItemFilter[],
): ItemFilterDef[] {
  const shown = new Set(active.map((filter) => filter.def.id));
  return ITEM_FILTERS.filter(
    (def) => !shown.has(def.id) && (!def.available || def.available(ctx)),
  );
}

/** Value a filter starts with when added from the menu. */
export function initialItemFilterValue(def: ItemFilterDef): ItemFilterValue {
  return def.kind === "choice" ? [] : 0;
}

export function itemFilterChipLabel(
  { def, value }: ActiveItemFilter,
  ctx: ItemFilterContext,
): string {
  if (def.kind === "ceiling") {
    return value ? `${def.prefix} ${value}` : `${def.label}: any`;
  }
  const selected = value as readonly string[];
  if (selected.length === 0) return `${def.label}: any`;
  return def
    .options(ctx)
    .filter((option) => selected.includes(option.value))
    .map((option) => option.label)
    .join(", ");
}

/** Server-side search params for the active filters. Unset chips filter nothing. */
export function itemFilterSearchParams(
  active: readonly ActiveItemFilter[],
): Pick<
  SearchItemsParams,
  "quality" | "class" | "subclass" | "maxItemLevel" | "maxRequiredLevel"
> {
  const params: ReturnType<typeof itemFilterSearchParams> = {};
  for (const { def, value } of active) {
    if (def.kind === "ceiling") {
      if (!value) continue;
      if (def.id === "reqLevel") params.maxRequiredLevel = value as number;
      if (def.id === "itemLevel") params.maxItemLevel = value as number;
      continue;
    }
    const selected = value as readonly string[];
    if (selected.length === 0) continue;
    if (def.id === "quality") params.quality = selected.join(",");
    if (def.id === "armor") {
      params.class = "4";
      params.subclass = selected.join(",");
    }
  }
  return params;
}
