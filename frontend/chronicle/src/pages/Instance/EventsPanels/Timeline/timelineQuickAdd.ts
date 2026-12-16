/**
 * Quick add for the line chart: a "<metric> from <who> to <whom>" sentence
 * that builds a series, plus copy/paste of whole lines between line charts.
 */

import type { PanelFilter } from "../processors/filters";
import { pickRowColor, unitWithPets } from "../lineChartLink";
import { SERIES_COLORS, type AggregationType, type TimelineSeriesConfig } from "./timelineTypes";

export type QuickAddMetric = "damage" | "heal" | "effective_heal";
export type QuickAddGroup = "selected_players" | "selected_enemies" | "all_players" | "all_enemies";
/** A group, one player (with their pets) by GUID, or every enemy with a name. */
export type QuickAddWho = QuickAddGroup | `player:${string}` | `enemy:${string}`;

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

export const QUICK_ADD_WHO: ReadonlyArray<{ value: QuickAddGroup; label: string }> = [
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

export interface QuickAddPlayer {
  guid: string;
  name: string;
  className?: string;
}

/** The players and enemies a sentence can name, from the instance. */
export interface QuickAddUnits {
  players: readonly QuickAddPlayer[];
  /** Distinct enemy names, sorted. */
  enemies: readonly string[];
  /** Every unit, to find a player's pets. */
  units: Record<string, { owner?: string }>;
}

export function quickAddUnits(
  players: Record<string, { name: string; class?: string }> | undefined,
  units: Record<string, { name?: string; owner?: string }> | undefined,
): QuickAddUnits {
  const playerList = Object.entries(players ?? {})
    .map(([guid, p]) => ({ guid, name: p.name, className: p.class }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const enemies = new Set<string>();
  for (const [guid, unit] of Object.entries(units ?? {})) {
    if (players?.[guid] || unit.owner || !unit.name || unit.name === guid) continue;
    enemies.add(unit.name);
  }
  return { players: playerList, enemies: [...enemies].sort((a, b) => a.localeCompare(b)), units: units ?? {} };
}

function whoValue(who: QuickAddWho, units: QuickAddUnits | undefined): string | string[] {
  if (who === "all_players") return ["player", "pet"];
  if (who === "all_enemies") return ["enemy", "enemy_pet"];
  if (who.startsWith("player:")) return unitWithPets(who.slice(7), units?.units);
  if (who.startsWith("enemy:")) return [who.slice(6)];
  return who;
}

export function whoLabel(who: QuickAddWho, units: QuickAddUnits | undefined): string {
  if (who.startsWith("player:")) return units?.players.find((p) => p.guid === who.slice(7))?.name ?? "unknown player";
  if (who.startsWith("enemy:")) return who.slice(6);
  return QUICK_ADD_WHO.find((w) => w.value === who)?.label ?? who;
}

function sameSentence(a: QuickAddSentence, b: QuickAddSentence): boolean {
  return a.metric === b.metric && a.from === b.from && a.to === b.to;
}

export function knownLineFor(sentence: QuickAddSentence): KnownLine | undefined {
  return KNOWN_LINES.find((line) => sameSentence(line.sentence, sentence));
}

const SHORT_METRIC: Record<QuickAddMetric, string> = { damage: "Dmg", heal: "Heal", effective_heal: "Eff heal" };
const SHORT_GROUP: Record<QuickAddGroup, string> = {
  selected_players: "sel players",
  selected_enemies: "sel enemies",
  all_players: "players",
  all_enemies: "enemies",
};

/** A short line name, "Dmg players → sel enemies"; the legend tooltip spells out From/To. */
export function describeSentence(sentence: QuickAddSentence, units?: QuickAddUnits): string {
  const short = (who: QuickAddWho) => (who in SHORT_GROUP ? SHORT_GROUP[who as QuickAddGroup] : whoLabel(who, units));
  return `${SHORT_METRIC[sentence.metric]} ${short(sentence.from)} → ${short(sentence.to)}`;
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

/**
 * "Fyros Damage Done" when the sentence is a built-in line with one player in
 * place of "selected players", matching lines added from meter rows.
 */
function playerLineName(sentence: QuickAddSentence, units: QuickAddUnits | undefined): string | undefined {
  for (const side of ["from", "to"] as const) {
    const who = sentence[side];
    if (!who.startsWith("player:")) continue;
    const known = knownLineFor({ ...sentence, [side]: "selected_players" });
    const player = units?.players.find((p) => p.guid === who.slice(7));
    if (known && player) return `${player.name} ${known.name}`;
  }
  return undefined;
}

/** The class of the player a sentence names (the source first), for the line color. */
function sentencePlayerClass(sentence: QuickAddSentence, units: QuickAddUnits | undefined): string | undefined {
  for (const who of [sentence.from, sentence.to]) {
    if (who.startsWith("player:")) return units?.players.find((p) => p.guid === who.slice(7))?.className;
  }
  return undefined;
}

/**
 * Build the series a sentence describes, with an id and color not already on
 * the chart. A line naming a player uses their class color, like meter rows do.
 */
export function buildSentenceSeries(
  sentence: QuickAddSentence,
  existing: readonly TimelineSeriesConfig[],
  units?: QuickAddUnits,
): TimelineSeriesConfig {
  const known = knownLineFor(sentence);
  const filters: PanelFilter[] = [
    { type: "source_type", value: whoValue(sentence.from, units) },
    { type: "target_type", value: whoValue(sentence.to, units), combinator: "and" },
  ];
  const className = sentencePlayerClass(sentence, units);
  return {
    id: nextSeriesId(existing),
    name: known?.name ?? playerLineName(sentence, units) ?? describeSentence(sentence, units),
    stream: sentence.metric,
    aggregation: known?.aggregation ?? "rolling_avg",
    color: className ? pickRowColor(className, existing.map((c) => c.color)) : unusedColor(known?.color, existing),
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
  void globalThis.navigator?.clipboard?.writeText(JSON.stringify({ kind: CLIPBOARD_KIND, series })).catch(() => {});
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

// ── Editing an existing line ────────────────────────────────────────────────

function sameSet(values: readonly string[], expected: readonly string[]): boolean {
  return values.length === expected.length && expected.every((v) => values.includes(v));
}

function whoFromValue(value: string | string[], units: QuickAddUnits | undefined): QuickAddWho | null {
  const values = Array.isArray(value) ? value : [value];
  if (values.length === 1 && (values[0] === "selected_players" || values[0] === "selected_enemies")) return values[0];
  if (sameSet(values, ["player", "pet"])) return "all_players";
  if (sameSet(values, ["enemy", "enemy_pet"])) return "all_enemies";
  if (values.every((v) => v.startsWith("0x"))) {
    const player = values.find((v) => units?.players.some((p) => p.guid === v));
    if (player && values.every((v) => v === player || units?.units[v]?.owner === player)) return `player:${player}`;
    return null;
  }
  if (values.length === 1 && !QUICK_ADD_WHO.some((w) => w.value === values[0]) && !["player", "pet", "enemy", "enemy_pet"].includes(values[0])) {
    return `enemy:${values[0]}`;
  }
  return null;
}

/** The sentence a line was built from, or null when its filters say more than a sentence can. */
export function sentenceFromSeries(series: TimelineSeriesConfig, units: QuickAddUnits | undefined): QuickAddSentence | null {
  if (!QUICK_ADD_METRICS.some((m) => m.value === series.stream)) return null;
  const source = series.filters.filter((f) => f.type === "source_type");
  const target = series.filters.filter((f) => f.type === "target_type");
  if (source.length !== 1 || target.length !== 1 || series.filters.length !== 2) return null;
  if (source[0].negate || target[0].negate) return null;
  if (series.filters.some((f, i) => i > 0 && f.combinator === "or")) return null;
  const from = whoFromValue(source[0].value, units);
  const to = whoFromValue(target[0].value, units);
  if (!from || !to) return null;
  return { metric: series.stream as QuickAddMetric, from, to };
}

/**
 * The line rebuilt from an edited sentence: same id; the sentence's filters,
 * name and (for a player) class color when the sentence changed.
 */
export function applySentence(
  series: TimelineSeriesConfig,
  sentence: QuickAddSentence,
  others: readonly TimelineSeriesConfig[],
  units: QuickAddUnits | undefined,
): TimelineSeriesConfig {
  const built = buildSentenceSeries(sentence, others, units);
  return {
    ...series,
    name: built.name,
    stream: built.stream,
    aggregation: built.aggregation,
    filters: built.filters,
    color: sentencePlayerClass(sentence, units) ? built.color : series.color,
  };
}
