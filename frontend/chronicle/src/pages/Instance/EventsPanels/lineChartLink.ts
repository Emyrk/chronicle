/**
 * "Add to line chart" from a meter row: builds a line chart series for one unit
 * from the row's panel and adds it to (or removes it from) the layout's line chart.
 */

import { createContext } from "react";
import type { PanelFilter } from "./processors/filters";
import {
  FALLBACK_SERIES_CONFIG,
  SERIES_COLORS,
  getDefaultSettings,
  hydrateFromPanelOption,
  serializeTimelineConfig,
  type TimelineSeriesConfig,
  type TimelineSettings,
  type TimelineSourceType,
} from "./Timeline/timelineTypes";

/** Which side of a panel's events its rows are, and the line chart stream that matches its values. */
export interface LineChartRowSpec {
  side: "source" | "target";
  stream: TimelineSourceType;
}

export interface LineChartLink {
  /** Series ids currently on the line chart. */
  seriesIds: ReadonlySet<string>;
  /** Colors already used by the line chart's series. */
  usedColors: readonly string[];
  /** Add the series, or remove it when one with the same id is already there. */
  toggle: (series: TimelineSeriesConfig) => void;
  /** The lines the chart shows (hidden ones left out), for the Event Log. */
  visibleLines: readonly TimelineSeriesConfig[];
}

/** Provided by the panel grid when its layout has a line chart. */
export const LineChartLinkContext = createContext<LineChartLink | null>(null);

/** Stable per panel type + unit, so the same row toggles its line. */
export function rowSeriesId(panelType: string, guid: string): string {
  return `row:${panelType}:${guid}`;
}

/**
 * The series for one row: the panel's own filters (minus Time Range, which the
 * line chart shows as its axis) with the row's side pinned to the unit and its pets.
 */
export function buildRowSeries({
  id,
  name,
  spec,
  panelFilters,
  guids,
  className,
  usedColors,
}: {
  id: string;
  name: string;
  spec: LineChartRowSpec;
  panelFilters: readonly PanelFilter[];
  guids: readonly string[];
  /** The unit's class; its line uses the class color (or a shade when taken). */
  className?: string;
  usedColors: readonly string[];
}): TimelineSeriesConfig {
  const sideType = spec.side === "source" ? "source_type" : "target_type";
  const kept = panelFilters
    .filter((filter) => filter.type !== "time_range" && filter.type !== sideType)
    .map((filter, index) => (index === 0 ? { ...filter, combinator: undefined } : filter));
  const unitFilter: PanelFilter = { type: sideType, value: [...guids], ...(kept.length > 0 ? { combinator: "and" as const } : {}) };
  const color = pickRowColor(className, usedColors);
  return { id, name, stream: spec.stream, aggregation: "rolling_avg", color, filters: [...kept, unitFilter] };
}

/** Class colors as hex (mirrors --color-class-* in index.css); series colors must be hex. */
const CLASS_HEX: Record<string, string> = {
  warrior: "#C79C6E",
  paladin: "#F58CBA",
  hunter: "#ABD473",
  rogue: "#FFF569",
  priest: "#FFFFFF",
  shaman: "#0070DE",
  mage: "#69CCF0",
  warlock: "#9482C9",
  druid: "#FF7D0A",
  deathknight: "#C41E3A",
};

/** Mix a hex color toward white (amount > 0) or black (amount < 0). */
function shade(hex: string, amount: number): string {
  const target = amount > 0 ? 255 : 0;
  const t = Math.abs(amount);
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `#${channels.map((c) => Math.round(c + (target - c) * t).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

const SHADE_STEPS = [0, -0.3, 0.35, -0.5, 0.6, -0.65];

/** The class color, else the first unused shade of it, else the first unused palette color. */
export function pickRowColor(className: string | undefined, usedColors: readonly string[]): string {
  const used = new Set(usedColors.map((c) => c.toUpperCase()));
  const base = className ? CLASS_HEX[className.toLowerCase()] : undefined;
  if (base) {
    for (const step of SHADE_STEPS) {
      const candidate = shade(base, step);
      if (!used.has(candidate)) return candidate;
    }
  }
  return SERIES_COLORS.find((c) => !used.has(c.toUpperCase())) ?? SERIES_COLORS[usedColors.length % SERIES_COLORS.length];
}

/** The line chart's series and settings as stored in its panel option. */
export function readLineChartConfig(panelOption: string | null | undefined): { series: TimelineSeriesConfig[]; settings: TimelineSettings } {
  const restored = hydrateFromPanelOption(panelOption);
  const series = restored?.timelineSeries as TimelineSeriesConfig[] | undefined;
  const settings = restored?.timelineSettings as TimelineSettings | undefined;
  return {
    series: series && series.length > 0 ? series : FALLBACK_SERIES_CONFIG,
    settings: settings ?? getDefaultSettings(),
  };
}

/** The panel option with `series` toggled on the line chart (shown, if it was hidden). */
export function toggleLineChartSeries(panelOption: string | null | undefined, series: TimelineSeriesConfig): string {
  const config = readLineChartConfig(panelOption);
  const exists = config.series.some((s) => s.id === series.id);
  const nextSeries = exists ? config.series.filter((s) => s.id !== series.id) : [...config.series, series];
  const hidden = (config.settings.hiddenSeries ?? []).filter((id) => id !== series.id);
  const nextSettings = { ...config.settings, hiddenSeries: hidden.length > 0 ? hidden : undefined };
  const tokens = (panelOption ?? "").split(",").filter((t) => t && !t.startsWith("tl:"));
  tokens.push(`tl:${serializeTimelineConfig(nextSeries, nextSettings)}`);
  return tokens.join(",");
}

/** A player GUID and the GUIDs of their pets, for pinning a series side to them. */
export function unitWithPets(guid: string, units: Record<string, { owner?: string }> | undefined): string[] {
  const pets = Object.entries(units ?? {})
    .filter(([, unit]) => unit.owner === guid)
    .map(([petGuid]) => petGuid);
  return [guid, ...pets];
}

/** The player a series is pinned to: a source/target filter listing only unit GUIDs, one of them a player. */
export function pinnedPlayer(
  series: TimelineSeriesConfig,
  players: Record<string, unknown> | undefined,
): { filterIndex: number; guid: string } | null {
  for (let i = 0; i < series.filters.length; i++) {
    const filter = series.filters[i];
    if ((filter.type !== "source_type" && filter.type !== "target_type") || filter.negate) continue;
    const values = Array.isArray(filter.value) ? filter.value : [filter.value];
    if (values.length === 0 || !values.every((v) => v.startsWith("0x"))) continue;
    const guid = values.find((v) => players?.[v] != null);
    if (guid) return { filterIndex: i, guid };
  }
  return null;
}

/** The series pinned to another player: filter, name, color and (for row lines) id follow. */
export function retargetSeries(
  series: TimelineSeriesConfig,
  pin: { filterIndex: number; guid: string },
  next: { guid: string; name: string; className?: string; guids: readonly string[] },
  previousName: string | undefined,
  usedColors: readonly string[],
): TimelineSeriesConfig {
  const filters = series.filters.map((filter, i) => (i === pin.filterIndex ? { ...filter, value: [...next.guids] } : filter));
  const name = previousName && series.name.includes(previousName) ? series.name.replace(previousName, next.name) : series.name;
  const id = series.id.startsWith("row:") && series.id.endsWith(`:${pin.guid}`)
    ? `${series.id.slice(0, -pin.guid.length)}${next.guid}`
    : series.id;
  const color = pickRowColor(next.className, usedColors.filter((c) => c !== series.color));
  return { ...series, id, name, color, filters };
}
