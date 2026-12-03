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
