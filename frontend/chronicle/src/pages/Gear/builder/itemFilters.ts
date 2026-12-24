import { CLASS_NAME_TO_ID } from "@/pages/Rankings/classDisplay";
import type { SearchItemsParams } from "@/api/gamedata";
import { SLOT, SLOT_INVENTORY_TYPES } from "./gearListModel";

/**
 * Item-picker filters as data. The picker renders one chip per active
 * filter plus an "add filter" menu, so a new search option is one entry in
 * ITEM_FILTERS (and its line in itemFilterSearchParams) rather than another
 * control squeezed into the toolbar.
 */

export type ItemFilterId = "armor" | "weapon" | "quality" | "reqLevel" | "itemLevel";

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

/** Heaviest armor subclass each class can wear. */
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

// ─── Registry ────────────────────────────────────────────────

export const ITEM_FILTERS: readonly ItemFilterDef[] = [
  {
    id: "armor",
    kind: "choice",
    label: "Armor type",
    available: (ctx) => ARMOR_SLOTS.has(ctx.slotIndex),
    options: () =>
      ALL_ARMOR.map((value) => ({ value, label: ARMOR_LABELS[value] })),
  },
  {
    id: "weapon",
    kind: "choice",
    label: "Weapon type",
    available: ({ slotIndex }) => slotIndex === SLOT.mainHand || slotIndex === SLOT.offHand || slotIndex === SLOT.ranged,
    options: weaponOptions,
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

/** Select all wearable armor tiers, leaving the chip editable. */
export function defaultItemFilters(
  ctx: ItemFilterContext,
): Partial<Record<ItemFilterId, ItemFilterValue>> {
  if (ctx.classId == null || HEAVIEST_ARMOR[ctx.classId] == null) return {};
  if (!ARMOR_SLOTS.has(ctx.slotIndex)) return { weapon: defaultWeapons(ctx, ctx.classId) };
  const maxTier = HEAVIEST_ARMOR[ctx.classId];
  return { armor: ALL_ARMOR.filter((tier) => Number(tier) <= maxTier) };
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
  // Drop values the filter does not offer.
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
  if (def.id === "weapon" && selected.length > 3) return `${selected.length} weapon types`;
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

// Weapon subclasses (item class 2). Ranged weapons and relics use separate slots.
const { WARRIOR, PALADIN, HUNTER, ROGUE, PRIEST, DEATHKNIGHT, SHAMAN, MAGE, WARLOCK, DRUID } = CLASS_NAME_TO_ID;
const axes = [0, 1], maces = [4, 5], swords = [7, 8];
const polearm = 6, staff = 10, fist = 13, dagger = 15;
const MELEE: Record<number, number[]> = {
  [WARRIOR]: [...axes, ...maces, ...swords, polearm, staff, fist, dagger],
  [PALADIN]: [...axes, ...maces, ...swords, polearm],
  [HUNTER]: [...axes, ...swords, polearm, staff, fist, dagger],
  [ROGUE]: [4, 7, fist, dagger],
  [PRIEST]: [4, staff, dagger],
  [DEATHKNIGHT]: [...axes, ...maces, ...swords, polearm],
  [SHAMAN]: [...axes, ...maces, staff, fist, dagger],
  [MAGE]: [7, staff, dagger],
  [WARLOCK]: [7, staff, dagger],
  [DRUID]: [...maces, staff, fist, dagger],
};
const RELICS: Record<number, number> = {
  [PALADIN]: 7, [DRUID]: 8, [SHAMAN]: 9, [DEATHKNIGHT]: 10,
};

const WEAPON_LABELS: Record<string, string> = {
  0: "1H Axe", 1: "2H Axe", 4: "1H Mace", 5: "2H Mace", 6: "Polearm",
  7: "1H Sword", 8: "2H Sword", 10: "Staff", 13: "Fist weapon", 15: "Dagger",
  shield: "Shield", held: "Held in off-hand",
};
const RANGED_LABELS: Record<string, string> = {
  2: "Bow", 3: "Gun", 16: "Thrown", 18: "Crossbow", 19: "Wand",
  7: "Libram", 8: "Idol", 9: "Totem", 10: "Sigil",
};

function weaponOptions({ slotIndex }: ItemFilterContext): ItemFilterOption[] {
  if (slotIndex === SLOT.ranged) {
    return Object.entries(RANGED_LABELS).map(([value, label]) => ({ value, label }));
  }
  const types = slotIndex === SLOT.offHand
    ? [0, 4, 7, fist, dagger, "shield", "held"]
    : [0, 1, 4, 5, 7, 8, polearm, staff, fist, dagger];
  return types.map((type) => ({ value: String(type), label: WEAPON_LABELS[type] }));
}

function defaultWeapons({ slotIndex, characterLevel = 60 }: ItemFilterContext, classId: number): string[] {
  if (slotIndex === SLOT.ranged) {
    const relic = RELICS[classId];
    if (relic) return [String(relic)];
    return [MAGE, WARLOCK, PRIEST].includes(classId) ? ["19"] : ["2", "3", "16", "18"];
  }
  const weapons = [...MELEE[classId]];
  if (characterLevel >= 80 && classId === ROGUE) weapons.push(0);
  if (characterLevel >= 80 && classId === DRUID) weapons.push(polearm);
  if (slotIndex !== SLOT.offHand) return weapons.map(String);

  const types = ["held"];
  if ([WARRIOR, PALADIN, SHAMAN].includes(classId)) types.push("shield");
  if ([WARRIOR, HUNTER, ROGUE, DEATHKNIGHT].includes(classId) || (classId === SHAMAN && characterLevel >= 70)) {
    types.push(...weapons.map(String));
  }
  return types;
}

export function equipmentSearchParams(
  ctx: ItemFilterContext,
  overrides: ItemFilterOverrides = {},
): Partial<SearchItemsParams> {
  const { slotIndex, classId } = ctx;
  const slot = (SLOT_INVENTORY_TYPES[slotIndex] ?? []).join(",");
  const selected = activeItemFilters(ctx, overrides).find(({ def }) => def.id === "weapon")?.value;
  if (!Array.isArray(selected) || !selected.length) return { slot };

  // Manual selections replace class restrictions, including item-specific masks.
  const mask = classId && !("weapon" in overrides) ? { equipClassMask: 1 << (classId - 1) } : {};
  if (slotIndex === SLOT.ranged) {
    const relic = selected.some((v) => Number(v) >= 7 && Number(v) <= 10);
    const ranged = selected.some((v) => Number(v) < 7 || Number(v) > 10);
    const subclass = selected.join(",");
    if (relic && ranged) return { slot, subclass, ...mask };
    return { slot: relic ? "28" : "15,25,26", class: relic ? "4" : "2", subclass, ...mask };
  }
  if (slotIndex === SLOT.mainHand) return { slot, class: "2", weaponSubclasses: selected.join(","), ...mask };

  const offHand = [];
  if (selected.includes("held")) offHand.push(23);
  if (selected.includes("shield")) offHand.push(14);
  const weapons = selected.filter((v) => v !== "held" && v !== "shield");
  if (weapons.length) offHand.push(13, 22);
  return { slot: offHand.join(","), weaponSubclasses: weapons.join(",") || undefined, ...mask };
}
