import type { InstanceReportResult, ReportAmountMetric, ReportCell, ReportFilters, ReportRow, ReportSeries } from "./reportTypes";
export type { InstanceReportResult, ReportAmountMetric, ReportFilters, ReportRow, ReportSeries } from "./reportTypes";

function matches(cell: ReportCell, filters: ReportFilters): boolean {
  return (!filters.actorGuid || cell.actor.id === filters.actorGuid)
    && (!filters.ability || cell.ability === filters.ability)
    && (!filters.targetGuid || cell.target.id === filters.targetGuid);
}
const sorted = (rows: Iterable<ReportRow>): ReportRow[] => [...rows].sort((a, b) =>
  b.amount - a.amount || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

function rows(result: InstanceReportResult, metric: ReportAmountMetric, filters: ReportFilters,
  group: "actor" | "ability" | "target"): ReportRow[] {
  const grouped = new Map<string, ReportRow>();
  for (const cell of result.metrics[metric].values()) {
    if (!matches(cell, filters)) continue;
    const identity = group === "ability" ? cell.stats : cell[group];
    let row = grouped.get(identity.id);
    if (!row) {
      row = { id: identity.id, name: identity.name, className: identity.className,
        amount: 0, hits: 0, crits: 0, misses: 0, overheal: 0 };
      grouped.set(row.id, row);
    }
    row.amount += cell.stats.amount;
    row.hits! += cell.stats.hits ?? 0;
    row.crits! += cell.stats.crits ?? 0;
    row.misses! += cell.stats.misses ?? 0;
    row.overheal! += cell.stats.overheal ?? 0;
    if (group === "ability") row.spellId ??= cell.stats.spellId;
  }
  return sorted(grouped.values());
}

export function selectReportRows(result: InstanceReportResult, metric: ReportAmountMetric,
  filters: ReportFilters = result.filters): ReportRow[] {
  return rows(result, metric, filters, "actor");
}
export function selectReportAbilityRows(result: InstanceReportResult, metric: ReportAmountMetric,
  actorGuid: string, filters: ReportFilters = result.filters): ReportRow[] {
  return rows(result, metric, { ...filters, actorGuid }, "ability");
}
export function selectReportTargetRows(result: InstanceReportResult, metric: ReportAmountMetric,
  actorGuid: string, ability: string, filters: ReportFilters = result.filters): ReportRow[] {
  return rows(result, metric, { ...filters, actorGuid, ability }, "target");
}

export function selectReportSeries(result: InstanceReportResult, metric: ReportAmountMetric,
  filters: ReportFilters = result.filters, groupBy: "total" | "actor" | "ability" = "total"): ReportSeries[] {
  const series = new Map<string, { name: string; bins: Map<number, number> }>();
  for (const cell of result.metrics[metric].values()) {
    if (!matches(cell, filters)) continue;
    const id = groupBy === "total" ? "total" : groupBy === "actor" ? cell.actor.id : cell.ability;
    const name = groupBy === "total" ? "Total" : groupBy === "actor" ? cell.actor.name : cell.ability;
    let entry = series.get(id);
    if (!entry) {
      entry = { name, bins: new Map() };
      series.set(id, entry);
    }
    for (const [offset, amount] of cell.bins) entry.bins.set(offset, (entry.bins.get(offset) ?? 0) + amount);
  }
  return [...series].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([id, { name, bins }]) => ({ id, name,
      points: [...bins].sort(([a], [b]) => a - b).map(([offsetMs, amount]) => ({ offsetMs, amount })),
    }));
}

/** Player death counts only. Recaps are deliberately a separate lazy request. */
export function selectReportDeathRows(result: InstanceReportResult,
  actorGuid: string | null | undefined = result.filters.actorGuid): ReportRow[] {
  const grouped = new Map<string, ReportRow>();
  for (const encounter of result.deaths.EncounterDeaths.values()) {
    for (const death of encounter.values()) {
      if (actorGuid && death.playerID !== actorGuid) continue;
      const row = grouped.get(death.playerID) ?? { id: death.playerID, name: death.playerName,
        amount: 0, className: death.className };
      row.amount += death.deathCount;
      grouped.set(row.id, row);
    }
  }
  return sorted(grouped.values());
}

export interface ReportSummary {
  damage: number;
  healing: number;
  damageTaken: number;
  overheal: number;
  deaths: number;
}
export function selectReportSummary(result: InstanceReportResult,
  filters: ReportFilters = result.filters): ReportSummary {
  const total = (metric: ReportAmountMetric) => selectReportRows(result, metric, filters)
    .reduce((sum, row) => sum + row.amount, 0);
  return {
    damage: total("damage"), healing: total("healing"), damageTaken: total("damage-taken"),
    overheal: selectReportRows(result, "healing", filters).reduce((sum, row) => sum + (row.overheal ?? 0), 0),
    deaths: selectReportDeathRows(result, filters.actorGuid ?? null).reduce((sum, row) => sum + row.amount, 0),
  };
}
