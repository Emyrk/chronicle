import { encounterVariantOptions, isEncounterVariant, supportsEncounterVariant, type EncounterVariants } from "@/components/EncounterDifficulty/encounterVariant"
import { CLASS_FILTER_ORDER } from "./Ratings/leaderboardClassOrder"
import type { RatingScope } from "./Ratings/ratingBoards.fixtures"
import type { HubRole, HubSubject } from "./Hub/hub.fixtures"
import { TABS, type HubTab } from "./Hub/hubTabs"
import { VIEW_ORDER, type RatingView } from "./Ratings/ratingThemes"

const tabIDs = new Set<string>(TABS.map((tab) => tab.id))

export const PERFORMANCE_PERIODS = ["all", "90d", "30d", "7d"] as const
export type PerformancePeriod = (typeof PERFORMANCE_PERIODS)[number]

/** Where the hub lives; each tab but Overview is a path segment under it. */
export const HUB_BASE = "/leaderboards"

/** A valid hub tab from a path segment (or the old `tab=` query); anything else is undefined. */
export function hubTab(value: string | null | undefined): HubTab | undefined {
  return value && tabIDs.has(value) ? (value as HubTab) : undefined
}

/** Encode an instance name for a readable path while preserving all non-space characters. */
export function instancePathSegment(instance: string): string {
  return encodeURIComponent(instance.replaceAll(" ", "-"))
}

/** Decode an instance path segment back to the exact name expected by leaderboard APIs. */
export function instanceNameFromPath(segment: string): string {
  return segment.replaceAll("-", " ")
}

/** The URL for a tab and query, with the selected instance as a path segment. */
export function hubPath(tab: HubTab, params: URLSearchParams, instance?: string | null): string {
  const query = new URLSearchParams(params)
  query.delete("tab")
  query.delete("instance")
  const segments = [HUB_BASE]
  if (instance) segments.push(instancePathSegment(instance))
  if (tab !== "overview") segments.push(tab)
  const search = query.toString()
  return `${segments.join("/")}${search ? `?${search}` : ""}`
}

/** Keep filter query state while changing one of the remaining query-backed selections. */
export function hubParams(params: URLSearchParams, key: "realm_ids" | "encounters" | "race", value?: string | string[]): URLSearchParams {
  const next = new URLSearchParams(params)
  // Filter changes start at the first page. The single-boss parameter predates
  // multi-boss selection; any encounter write replaces it.
  next.delete("page")
  if (key === "encounters") next.delete("encounter")
  next.delete(key)
  for (const item of [value ?? []].flat()) if (item) next.append(key, item)
  return next
}

export function hubClassScope(params: URLSearchParams): RatingScope {
  const cls = params.get("class")
  if (!cls || !CLASS_FILTER_ORDER.includes(cls)) return {}
  const spec = params.get("spec")
  if (!spec) return { cls }
  // An empty sub_spec explicitly selects None, unlike an omitted filter.
  return { cls, spec, subSpec: params.get("sub_spec") ?? undefined }
}

export interface HubFilterChange {
  reset?: boolean
  updateRace?: boolean
  updateBoss?: boolean
  role?: HubRole
}

// Apply related filters in one navigation, including a Whole raid reset.
export function hubFilterParams(params: URLSearchParams, scope: RatingScope, change: HubFilterChange = {}) {
  let next = new URLSearchParams(params)
  if (change.reset || change.updateBoss) next = hubParams(next, "encounters", scope.boss)
  if (change.reset || change.updateRace) next = hubParams(next, "race", scope.races)
  if (change.role === "healing") next.set("role", "healing")
  if (change.role === "dps") next.delete("role")
  for (const key of ["page", "class", "spec", "sub_spec"]) next.delete(key)
  if (scope.cls) next.set("class", scope.cls)
  if (scope.cls && scope.spec) {
    next.set("spec", scope.spec)
    if (scope.subSpec !== undefined) next.set("sub_spec", scope.subSpec)
  }
  return next
}

/** The performances time window from the shareable query; omitted and invalid values mean all time. */
export function hubPerformancePeriod(params: URLSearchParams): PerformancePeriod {
  const value = params.get("period")
  return PERFORMANCE_PERIODS.find((period) => period === value) ?? "all"
}

/** Keep a performances time window in the query; All time is the clean default URL. */
export function hubPerformancePeriodParams(params: URLSearchParams, period: PerformancePeriod): URLSearchParams {
  const next = new URLSearchParams(params)
  if (period === "all") next.delete("period")
  else next.set("period", period)
  next.delete("page")
  return next
}

/** The selected ratings board from the shareable query, defaulting invalid or absent values. */
export function hubRatingView(params: URLSearchParams): RatingView {
  const value = params.get("rating")
  return value && VIEW_ORDER.includes(value as RatingView) ? (value as RatingView) : "overview"
}

/** Keep the selected ratings board in the query; Overview is the clean default URL. */
export function hubRatingParams(params: URLSearchParams, view: RatingView): URLSearchParams {
  const next = new URLSearchParams(params)
  if (view === "overview") next.delete("rating")
  else next.set("rating", view)
  return next
}

/** The selected leaderboard subject from the shareable query. */
export function hubSubject(params: URLSearchParams): HubSubject {
  const value = params.get("subject")
  return value === "guild" || value === "guilds" ? "guilds" : "characters"
}

/** Keep guild mode in the query; Characters is the clean default URL. */
export function hubSubjectParams(params: URLSearchParams, subject: HubSubject): URLSearchParams {
  const next = new URLSearchParams(params)
  if (subject === "characters") next.delete("subject")
  else {
    next.set("subject", "guild")
    next.delete("race")
  }
  return next
}

/** Clear state that belongs to one instance before navigating to another instance path. */
export function hubInstanceParams(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params)
  next.delete("instance")
  next.delete("encounter")
  next.delete("encounters")
  next.delete("encounter_variants")
  next.delete("difficulty")
  next.delete("size")
  return next
}

export type HubRouteParams = {
  /** The one segment after the base route: either a landing tab or an instance overview. */
  segment?: string
  /** The instance segment when a tab follows it. */
  instance?: string
  tab?: string
}

/**
 * The hub's state from its URL. A single known tab segment is a landing tab; any other single
 * segment is an instance overview. With two segments, the first is the instance and second is tab.
 */
export function v2Selection(params: URLSearchParams, route: HubRouteParams = {}): { tab: HubTab; instance: string | null; realmIDs: string[]; encounters: string[] } {
  const listed = params.get("encounters") ?? params.get("encounter") ?? ""
  const landingTab = route.instance === undefined ? hubTab(route.segment) : undefined
  const instanceSegment = route.instance ?? (landingTab ? undefined : route.segment)
  return {
    tab: hubTab(route.tab) ?? landingTab ?? "overview",
    instance: instanceSegment ? instanceNameFromPath(instanceSegment) : null,
    encounters: [...new Set(listed.split(",").map((name) => name.trim()).filter(Boolean))],
    realmIDs: [...new Set((params.get("realm_ids") ?? "").split(",").filter(Boolean))],
  }
}

/** Parse only supported exact cohorts, independently of pending/stale summary metadata. */
export function hubEncounterVariants(params: URLSearchParams, instance: string | null): EncounterVariants {
  try {
    const value: unknown = JSON.parse(params.get("encounter_variants") ?? "{}")
    if (!value || typeof value !== "object" || Array.isArray(value)) return {}
    return Object.fromEntries(Object.entries(value)
      .filter(([boss, variant]) => instance !== null && supportsEncounterVariant(instance, boss) && isEncounterVariant(variant) && encounterVariantOptions(boss).includes(variant))
      .sort(([a], [b]) => a.localeCompare(b))) as EncounterVariants
  } catch {
    return {}
  }
}

/** Combined omits a boss; an entirely Combined selection omits the parameter. */
export function hubEncounterVariantParams(params: URLSearchParams, variants: EncounterVariants): URLSearchParams {
  const next = new URLSearchParams(params)
  const entries = Object.entries(variants).sort(([a], [b]) => a.localeCompare(b))
  if (entries.length) next.set("encounter_variants", JSON.stringify(Object.fromEntries(entries)))
  else next.delete("encounter_variants")
  next.delete("page")
  return next
}
