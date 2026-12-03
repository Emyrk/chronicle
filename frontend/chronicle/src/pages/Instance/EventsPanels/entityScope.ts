import type { PanelFilter } from "./processors/filters";
import type { PanelContext } from "./types";
import { SOURCE_TYPE_KEYS } from "./entityTypeSelection";

/** The sidebar selection resolved to display names. Empty means nobody is selected. */
export interface EntityScope {
  players: string[];
  enemies: string[];
}

export const EMPTY_ENTITY_SCOPE: EntityScope = { players: [], enemies: [] };

export function resolveEntityScope(context: Pick<PanelContext, "instance" | "entitySelection">): EntityScope {
  const { instance } = context;
  const name = (guid: string) => instance.players?.[guid]?.name ?? instance.units?.[guid]?.name ?? guid;
  return {
    players: [...context.entitySelection.playerIds].map(name),
    enemies: [...context.entitySelection.enemyIds].map(name),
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

/** Plain-English phrase for one entity filter's values. */
export function describeEntityValues(values: readonly string[], scope: EntityScope): string {
  const parts: string[] = [];
  if (values.includes("selected_players")) parts.push(describeSelection("players", scope));
  if (values.includes("selected_enemies")) parts.push(describeSelection("enemies", scope));
  const custom = values.filter((v) => !SOURCE_TYPE_KEYS.has(v));
  if (custom.length > 0) parts.push(listNames(custom, 3));
  const types = values.filter((v) => v in TYPE_PHRASES).map((v) => TYPE_PHRASES[v]);
  if (types.length > 0) parts.push(types.join(", "));
  return parts.length > 0 ? parts.join(" or ") : "anyone";
}

export interface EntityFilterSides {
  source: string;
  target: string;
  /** Count of non-entity filters (ability, school, …) that also apply. */
  otherFilters: number;
}

/** Who a set of filters counts on each side, in plain English. */
export function describeEntityFilterSides(filters: readonly PanelFilter[], scope: EntityScope): EntityFilterSides {
  const sides: Record<"source_type" | "target_type", string[]> = { source_type: [], target_type: [] };
  let otherFilters = 0;
  for (const filter of filters) {
    if (filter.type !== "source_type" && filter.type !== "target_type") {
      otherFilters++;
      continue;
    }
    const phrase = describeEntityValues(filterValues(filter), scope);
    const side = sides[filter.type];
    if (side.length > 0) side.push(filter.combinator === "or" ? "or" : "and");
    side.push(filter.negate ? `not ${phrase}` : phrase);
  }
  return {
    source: sides.source_type.length > 0 ? sides.source_type.join(" ") : "anyone",
    target: sides.target_type.length > 0 ? sides.target_type.join(" ") : "anyone",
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
  return `${subject} from ${source} to ${target}${extra}`;
}
