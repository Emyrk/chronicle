export const SOURCE_TYPE_IDENTITY_OPTIONS = [
  { label: "Selected Players", value: "selected_players" },
  { label: "Selected Enemies", value: "selected_enemies" },
  { label: "Custom", value: "custom" },
] as const;

export const SOURCE_TYPE_TYPE_OPTIONS = [
  { label: "Player", value: "player" },
  { label: "Pet", value: "pet" },
  { label: "Enemy Pet", value: "enemy_pet" },
  { label: "Enemy", value: "enemy" },
  { label: "Vehicle", value: "vehicle" },
  { label: "Object", value: "object" },
  { label: "None", value: "none" },
] as const;

const SOURCE_TYPE_ALL_OPTIONS = [...SOURCE_TYPE_IDENTITY_OPTIONS, ...SOURCE_TYPE_TYPE_OPTIONS];

/** Known toggle option keys — anything else in the value array is a custom entry */
export const SOURCE_TYPE_KEYS: Set<string> = new Set(SOURCE_TYPE_ALL_OPTIONS.map((o) => o.value));

/** Identity option keys — single-select within this group */
const SOURCE_TYPE_IDENTITY_KEYS: Set<string> = new Set(SOURCE_TYPE_IDENTITY_OPTIONS.map((o) => o.value));

/** Update entity selections for the shared source, target, and shield-caster editor. */
export function toggleEntityTypeSelection(values: string[], value: string): string[] {
  // Identity and type are mutually exclusive. Keep OR semantics in the evaluator
  // for existing saved filters, but never produce mixed selections in the editor.
  if (SOURCE_TYPE_IDENTITY_KEYS.has(value)) {
    if (values.includes(value)) return [];
    const custom = values.filter((v) => !SOURCE_TYPE_KEYS.has(v));
    return value === "custom" ? [value, ...custom] : [value];
  }
  // Switching to types also discards custom names/GUIDs from the identity group.
  const types = values.filter((v) => SOURCE_TYPE_KEYS.has(v) && !SOURCE_TYPE_IDENTITY_KEYS.has(v));
  return types.includes(value) ? types.filter((v) => v !== value) : [...types, value];
}

export type EntityFilterMode = "follow" | "type" | "custom";

export const ENTITY_FILTER_MODE_OPTIONS = [
  { label: "Follow selection", value: "follow" },
  { label: "By type", value: "type" },
  { label: "Custom", value: "custom" },
] as const;

export const FOLLOW_SELECTION_OPTIONS = [
  { label: "Players", value: "selected_players" },
  { label: "Enemies", value: "selected_enemies" },
] as const;

/** Which editor mode a saved value list belongs to; null when nothing is chosen. */
export function entityFilterMode(values: readonly string[]): EntityFilterMode | null {
  if (values.includes("selected_players") || values.includes("selected_enemies")) return "follow";
  if (values.includes("custom") || values.some((v) => !SOURCE_TYPE_KEYS.has(v))) return "custom";
  if (values.length > 0) return "type";
  return null;
}

/** Starting values when the user switches the editor to a mode. */
export function entityFilterModeDefault(mode: EntityFilterMode): string[] {
  if (mode === "follow") return ["selected_players"];
  if (mode === "custom") return ["custom"];
  return ["player", "pet"];
}
