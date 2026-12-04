/**
 * Quick add for the line chart: a "<metric> from <who> to <whom>" sentence
 * that builds a series, plus copy/paste of whole lines between line charts.
 */

import type { PanelFilter } from "../processors/filters";
import { SERIES_COLORS, type AggregationType, type TimelineSeriesConfig } from "./timelineTypes";

export type QuickAddMetric = "damage" | "heal" | "effective_heal";
export type QuickAddWho = "selected_players" | "selected_enemies" | "all_players" | "all_enemies";

export interface QuickAddSentence {
  metric: QuickAddMetric;
  from: QuickAddWho;
  to: QuickAddWho;
}

export const QUICK_ADD_METRICS: ReadonlyArray<{ value: QuickAddMetric; label: string }> = [
  { value: "damage", label: "Damage" },
  { value: "heal", label: "Healing" },
  { value: "effective_heal", label: "Effective healing" },
];

export const QUICK_ADD_WHO: ReadonlyArray<{ value: QuickAddWho; label: string }> = [
  { value: "selected_players", label: "selected players" },
  { value: "selected_enemies", label: "selected enemies" },
  { value: "all_players", label: "any player" },
  { value: "all_enemies", label: "any enemy" },
];

interface KnownLine {
  name: string;
  color: string;
  aggregation: AggregationType;
  sentence: QuickAddSentence;
}

/** The built-in preset lines, so the sentence that makes one gets its usual name and color. */
export const KNOWN_LINES: readonly KnownLine[] = [
  { name: "Damage Done", color: "#117ae4", aggregation: "rolling_avg", sentence: { metric: "damage", from: "selected_players", to: "selected_enemies" } },
  { name: "Damage Taken", color: "#ec1337", aggregation: "rolling_avg", sentence: { metric: "damage", from: "selected_enemies", to: "selected_players" } },
  { name: "Healing Taken", color: "#c1e194", aggregation: "rolling_avg", sentence: { metric: "heal", from: "all_players", to: "selected_players" } },
  { name: "Effective Healing Taken", color: "#85e203", aggregation: "rolling_avg", sentence: { metric: "effective_heal", from: "all_players", to: "selected_players" } },
  { name: "Friendly Fire", color: "#FF7D0A", aggregation: "sum", sentence: { metric: "damage", from: "selected_players", to: "all_players" } },
];

function whoValue(who: QuickAddWho): string | string[] {
  if (who === "all_players") return ["player", "pet"];
  if (who === "all_enemies") return ["enemy", "enemy_pet"];
  return who;
}

function sameSentence(a: QuickAddSentence, b: QuickAddSentence): boolean {
  return a.metric === b.metric && a.from === b.from && a.to === b.to;
}

export function knownLineFor(sentence: QuickAddSentence): KnownLine | undefined {
  return KNOWN_LINES.find((line) => sameSentence(line.sentence, sentence));
}

/** "Damage from selected players to any enemy". */
export function describeSentence(sentence: QuickAddSentence): string {
  const metric = QUICK_ADD_METRICS.find((m) => m.value === sentence.metric)?.label ?? sentence.metric;
  const label = (who: QuickAddWho) => QUICK_ADD_WHO.find((w) => w.value === who)?.label ?? who;
  return `${metric} from ${label(sentence.from)} to ${label(sentence.to)}`;
}

/** The next free "sN" id. */
export function nextSeriesId(existing: readonly TimelineSeriesConfig[]): string {
  const maxNum = Math.max(0, ...existing.map((c) => parseInt(c.id.slice(1), 10)).filter((n) => !isNaN(n)));
  return `s${maxNum + 1}`;
}

function unusedColor(preferred: string | undefined, existing: readonly TimelineSeriesConfig[]): string {
  const used = new Set(existing.map((c) => c.color.toUpperCase()));
  if (preferred && !used.has(preferred.toUpperCase())) return preferred;
  return SERIES_COLORS.find((c) => !used.has(c.toUpperCase())) ?? SERIES_COLORS[existing.length % SERIES_COLORS.length];
}

/** Build the series a sentence describes, with an id and color not already on the chart. */
export function buildSentenceSeries(sentence: QuickAddSentence, existing: readonly TimelineSeriesConfig[]): TimelineSeriesConfig {
  const known = knownLineFor(sentence);
  const filters: PanelFilter[] = [
    { type: "source_type", value: whoValue(sentence.from) },
    { type: "target_type", value: whoValue(sentence.to), combinator: "and" },
  ];
  return {
    id: nextSeriesId(existing),
    name: known?.name ?? describeSentence(sentence),
    stream: sentence.metric,
    aggregation: known?.aggregation ?? "rolling_avg",
    color: unusedColor(known?.color, existing),
    filters,
  };
}

// ── Copy / paste ────────────────────────────────────────────────────────────

const CLIPBOARD_KIND = "chronicle-line-chart-series";

/** The last copied line, shared by every line chart on the page. */
let copiedLine: TimelineSeriesConfig | null = null;

export function getCopiedLine(): TimelineSeriesConfig | null {
  return copiedLine;
}

/** Remember the line for pasting and put it on the system clipboard (for other tabs). */
export function copyLine(series: TimelineSeriesConfig): void {
  copiedLine = structuredClone(series);
  void navigator.clipboard?.writeText(JSON.stringify({ kind: CLIPBOARD_KIND, series })).catch(() => {});
}

/** Parse a line copied by {@link copyLine}; null for anything else. */
export function parseCopiedLine(text: string): TimelineSeriesConfig | null {
  try {
    const parsed = JSON.parse(text) as { kind?: unknown; series?: Partial<TimelineSeriesConfig> };
    const s = parsed?.series;
    if (parsed?.kind !== CLIPBOARD_KIND || !s) return null;
    if (typeof s.name !== "string" || typeof s.stream !== "string" || typeof s.aggregation !== "string" || !Array.isArray(s.filters)) return null;
    return { id: typeof s.id === "string" ? s.id : "s0", name: s.name, stream: s.stream, aggregation: s.aggregation, color: typeof s.color === "string" ? s.color : SERIES_COLORS[0], filters: s.filters };
  } catch {
    return null;
  }
}

/** The copied line from this page, else from the system clipboard. */
export async function readCopiedLine(): Promise<TimelineSeriesConfig | null> {
  if (copiedLine) return copiedLine;
  try {
    const text = await navigator.clipboard?.readText();
    return text ? parseCopiedLine(text) : null;
  } catch {
    return null;
  }
}

/** A pasted line keeps its id, name and color unless the chart already uses them. */
export function prepareSeriesForPaste(series: TimelineSeriesConfig, existing: readonly TimelineSeriesConfig[]): TimelineSeriesConfig {
  const id = existing.some((c) => c.id === series.id) ? nextSeriesId(existing) : series.id;
  const name = existing.some((c) => c.name === series.name) ? `${series.name} (copy)` : series.name;
  return { ...structuredClone(series), id, name, color: unusedColor(series.color, existing) };
}
