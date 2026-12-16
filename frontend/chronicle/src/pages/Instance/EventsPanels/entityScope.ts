import type { PanelFilter } from "./processors/filters";
import type { PanelContext } from "./types";
import { SOURCE_TYPE_KEYS } from "./entityTypeSelection";

/** The sidebar selection resolved to display names. Empty means nobody is selected. */
export interface EntityScope {
  players: string[];
  enemies: string[];
  /** Resolves a unit GUID (custom filter values) to a display name and class. */
  lookup?: (guid: string) => { name: string; className?: string; owner?: string } | undefined;
}

/** A unit named in a filter, shown in its class color. */
export interface UnitLabel {
  guid: string;
  name: string;
  className?: string;
  /** The filter also lists this unit's pets. */
  withPets: boolean;
}

/** Text and units, in reading order. */
export type SidePart = string | UnitLabel;

export const EMPTY_ENTITY_SCOPE: EntityScope = { players: [], enemies: [] };

export function resolveEntityScope(context: Pick<PanelContext, "instance" | "entitySelection">): EntityScope {
  const { instance } = context;
  const name = (guid: string) => instance.players?.[guid]?.name ?? instance.units?.[guid]?.name ?? guid;
  return {
    players: [...context.entitySelection.playerIds].map(name),
    enemies: [...context.entitySelection.enemyIds].map(name),
    lookup: (guid) => {
      const player = instance.players?.[guid];
      if (player) return { name: player.name, className: player.class };
      const unit = instance.units?.[guid];
      return unit ? { name: unit.name, owner: unit.owner } : undefined;
    },
  };
}

export type FollowedSelection = "players" | "enemies";

const ENTITY_FILTER_TYPES = new Set(["source_type", "target_type", "shield_caster"]);

function filterValues(filter: PanelFilter): string[] {
  const raw = Array.isArray(filter.value) ? filter.value : [filter.value];
  return raw.flatMap((v) => String(v).split(",")).map((v) => v.trim()).filter(Boolean);
}

/** Which sidebar selections change what these filters match. */
export function followedSelections(filters: readonly PanelFilter[]): Set<FollowedSelection> {
  const followed = new Set<FollowedSelection>();
  for (const filter of filters) {
    if (!ENTITY_FILTER_TYPES.has(filter.type)) continue;
    const values = filterValues(filter);
    if (values.includes("selected_players")) followed.add("players");
    if (values.includes("selected_enemies")) followed.add("enemies");
  }
  return followed;
}

/** Short badge for a series whose lines are narrowed by an active selection, e.g. "3 players". */
export function selectionBadge(filters: readonly PanelFilter[], scope: EntityScope): string | null {
  const followed = followedSelections(filters);
  const parts: string[] = [];
  if (followed.has("players") && scope.players.length > 0) parts.push(countLabel(scope.players.length, "player"));
  if (followed.has("enemies") && scope.enemies.length > 0) parts.push(countLabel(scope.enemies.length, "enemy", "enemies"));
  return parts.length > 0 ? parts.join(" · ") : null;
}

function countLabel(n: number, singular: string, plural = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

export function listNames(names: readonly string[], max = 2): string {
  if (names.length <= max) return names.join(", ");
  return `${names.slice(0, max).join(", ")} +${names.length - max}`;
}

const TYPE_PHRASES: Record<string, string> = {
  player: "players",
  pet: "pets",
  enemy_pet: "enemy pets",
  enemy: "enemies",
  vehicle: "vehicles",
  object: "objects",
  none: "no unit",
};

/** What a "Follow selection" value currently resolves to. */
export function describeSelection(kind: FollowedSelection, scope: EntityScope): string {
  const names = kind === "players" ? scope.players : scope.enemies;
  if (names.length === 0) return `all ${kind} (none selected)`;
  return `selected ${kind} (${listNames(names)})`;
}

/** Custom filter values as units: names and classes, pets folded into their owner. */
function customUnitParts(custom: readonly string[], scope: EntityScope): SidePart[] {
  const listed = new Set(custom);
  const labels: UnitLabel[] = [];
  const unknown: string[] = [];
  const petOwners = new Set<string>();
  for (const value of custom) {
    const info = value.startsWith("0x") ? scope.lookup?.(value) : undefined;
    if (!info) {
      unknown.push(value);
      continue;
    }
    if (info.owner && listed.has(info.owner)) {
      petOwners.add(info.owner);
      continue;
    }
    labels.push({ guid: value, name: info.name, className: info.className, withPets: false });
  }
  for (const label of labels) label.withPets = petOwners.has(label.guid);
  const parts: SidePart[] = [];
  labels.slice(0, 3).forEach((label, index) => {
    if (index > 0) parts.push(", ");
    parts.push(label);
  });
  if (labels.length > 3) parts.push(` +${labels.length - 3}`);
  if (unknown.length > 0) {
    if (parts.length > 0) parts.push(", ");
    parts.push(listNames(unknown, 3));
  }
  return parts;
}

function describeEntityValueParts(values: readonly string[], scope: EntityScope): SidePart[] {
  const groups: SidePart[][] = [];
  if (values.includes("selected_players")) groups.push([describeSelection("players", scope)]);
  if (values.includes("selected_enemies")) groups.push([describeSelection("enemies", scope)]);
  const custom = values.filter((v) => !SOURCE_TYPE_KEYS.has(v));
  if (custom.length > 0) groups.push(customUnitParts(custom, scope));
  const types = values.filter((v) => v in TYPE_PHRASES).map((v) => TYPE_PHRASES[v]);
  if (types.length > 0) groups.push([types.join(", ")]);
  if (groups.length === 0) return ["anyone"];
  return groups.flatMap((group, index) => (index > 0 ? [" or ", ...group] : group));
}

/** Plain text for side parts (units by name, "+ pets" when their pets count too). */
export function sideText(parts: readonly SidePart[]): string {
  return parts.map((part) => (typeof part === "string" ? part : part.withPets ? `${part.name} + pets` : part.name)).join("");
}

/** Plain-English phrase for one entity filter's values. */
export function describeEntityValues(values: readonly string[], scope: EntityScope): string {
  return sideText(describeEntityValueParts(values, scope));
}

export interface EntityFilterSides {
  source: SidePart[];
  target: SidePart[];
  /** Count of non-entity filters (ability, school, …) that also apply. */
  otherFilters: number;
}

/** Who a set of filters counts on each side, in plain English. */
export function describeEntityFilterSides(filters: readonly PanelFilter[], scope: EntityScope): EntityFilterSides {
  const sides: Record<"source_type" | "target_type", SidePart[]> = { source_type: [], target_type: [] };
  let otherFilters = 0;
  for (const filter of filters) {
    if (filter.type !== "source_type" && filter.type !== "target_type") {
      otherFilters++;
      continue;
    }
    const phrase = describeEntityValueParts(filterValues(filter), scope);
    const side = sides[filter.type];
    if (side.length > 0) side.push(filter.combinator === "or" ? " or " : " and ");
    if (filter.negate) side.push("not ");
    side.push(...phrase);
  }
  return {
    source: sides.source_type.length > 0 ? sides.source_type : ["anyone"],
    target: sides.target_type.length > 0 ? sides.target_type : ["anyone"],
    otherFilters,
  };
}

export function otherFiltersLabel(n: number): string {
  return countLabel(n, "more filter");
}

/**
 * One sentence describing what a set of filters counts, e.g.
 * "Damage from selected players (Thrall, Jaina) to all enemies (none selected)".
 */
export function describeEntityFilters(subject: string, filters: readonly PanelFilter[], scope: EntityScope): string {
  const { source, target, otherFilters } = describeEntityFilterSides(filters, scope);
  const extra = otherFilters > 0 ? ` (+${otherFiltersLabel(otherFilters)})` : "";
  return `${subject} from ${sideText(source)} to ${sideText(target)}${extra}`;
}
