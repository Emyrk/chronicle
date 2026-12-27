import { useState } from "react";
import { Loader2 } from "lucide-react";
import type { Instance } from "../Instance/InstancePage";
import type { ReportAction, ReportState } from "./reportState";
import type { ReportAmountMetric, ReportFilters, ReportRow, ReportSeries } from "./reportTypes";
import { selectReportRows, selectReportAbilityRows, selectReportTargetRows, selectReportSeries, selectReportSummary, selectReportDeathRows } from "./reportSelectors";
import { useInstanceReportData } from "./useInstanceReportData";
import { ReportDeaths } from "./ReportDeaths";
import { ReportTable } from "./ReportTable";
import { ReportGraph, type ReportGraphSeries } from "./ReportGraph";

const colors = ["#7dd3fc", "#fbbf24", "#c084fc", "#34d399", "#fb7185", "#fb923c", "#a3e635", "#22d3ee"];
const labels: Record<ReportAmountMetric, string> = { damage: "Damage Done", healing: "Effective Healing", "damage-taken": "Damage Taken" };
const metricColors: Record<ReportAmountMetric, string> = { damage: "#7dd3fc", healing: "#34d399", "damage-taken": "#fb7185" };

function reportColor(id: string, className?: string): string {
  const playerClass = className?.toLowerCase().replaceAll(" ", "");
  if (playerClass && ["warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid", "deathknight"].includes(playerClass)) return `var(--color-class-${playerClass})`;
  let hash = 0;
  for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return id === "total" ? "#7dd3fc" : colors[hash % colors.length];
}

/** Sparse worker bins become explicit zeroes so downtime does not draw sustained output. */
function graphSeries(series: ReportSeries[], binMs: number, durationMs: number, players: Instance["players"]): ReportGraphSeries[] {
  return series.map(entry => {
    const points = new Map(entry.points.map(point => [point.offsetMs, point.amount]));
    return { ...entry, color: reportColor(entry.id, players?.[entry.id]?.class), points: Array.from({ length: Math.ceil(durationMs / binMs) }, (_, i) => ({ offsetMs: i * binMs, amount: points.get(i * binMs) ?? 0 })) };
  });
}

export function ReportAnalysis({ instance, state, dispatch }: { instance: Instance; state: ReportState; dispatch: (action: ReportAction) => void }) {
  const data = useInstanceReportData(instance, state);
  const seriesScope = `${state.metric}:${state.actorGuid ?? ""}:${state.ability ?? ""}`;
  const [seriesSelection, setSeriesSelection] = useState<{ scope: string; ids: string[] }>({ scope: seriesScope, ids: [] });
  const shownSeries = seriesSelection.scope === seriesScope ? seriesSelection.ids : [];
  const filters: ReportFilters = { actorGuid: state.actorGuid, ability: state.ability, targetGuid: state.targetGuid };
  const { selection, result } = data;
  const colorRows = (rows: ReportRow[]) => rows.map(row => ({ ...row, color: reportColor(row.id, row.className), overheal: state.metric === "healing" ? row.overheal : undefined }));

  if (!data.valid) return <div role="alert" className="border border-border p-6 text-muted-foreground">{selection.intervalOutOfBounds ? "This time range is outside the selected encounters." : "No valid encounters match this link."}<button className="ml-2 underline" onClick={() => dispatch(selection.intervalOutOfBounds ? { type: "interval", interval: null } : { type: "encounters", encounterIds: [] })}>Reset selection</button></div>;
  if (state.actorGuid && !instance.players?.[state.actorGuid]) return <div role="alert">The selected player is not in this report. <button className="underline" onClick={() => dispatch({ type: "actor", actorGuid: null })}>Show all players</button></div>;
  if (state.metric === "deaths") return <ReportDeaths context={data.context} state={state} startMs={selection.startMs} rangeStartMs={selection.rangeStartMs} rangeEndMs={selection.rangeEndMs} dispatch={dispatch} />;
  if (data.error) return <p role="alert" className="p-6 text-destructive">Unable to analyze events: {data.error.message}</p>;
  if (data.loading || data.processing || data.processingTimeMs === null) return <div role="status" className="flex min-h-80 items-center justify-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" />{data.loading ? "Loading combat events…" : "Analyzing combat events…"}</div>;

  const range = (interval: ReportState["interval"]) => dispatch({ type: "interval", interval });
  if (state.metric === "summary") {
    const summary = selectReportSummary(result, filters);
    const metrics: ReportAmountMetric[] = ["damage", "healing", "damage-taken"];
    const series = metrics.flatMap(metric => graphSeries(selectReportSeries(result, metric, filters), result.binMs, selection.durationMs, instance.players).map(entry => ({ ...entry, id: metric, name: labels[metric], color: metricColors[metric] })));
    return <>
      <ReportGraph series={series} binMs={result.binMs} durationMs={selection.durationMs} interval={state.interval} onRange={range} rateLabel="Per second" />
      <div className="mb-3 grid grid-cols-2 border border-border bg-card sm:grid-cols-4">{[["Damage", summary.damage], ["Effective healing", summary.healing], ["Damage taken", summary.damageTaken], ["Deaths", summary.deaths]].map(([label, value]) => <div key={label} className="border-r border-border px-3 py-3"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-1 text-lg tabular-nums">{Number(value).toLocaleString(undefined, { maximumFractionDigits: 0 })}</p></div>)}</div>
      <div className="grid gap-3 lg:grid-cols-2">{metrics.map(metric => <section key={metric}><button type="button" className="w-full border border-b-0 border-border bg-muted/40 px-3 py-2 text-left text-xs hover:bg-muted" onClick={() => dispatch({ type: "metric", metric })}>{labels[metric]} by player →</button><ReportTable rows={colorRows(selectReportRows(result, metric, filters))} durationMs={selection.rateDurationMs} rateLabel={metric === "healing" ? "HPS" : metric === "damage-taken" ? "DTPS" : "DPS"} caption={labels[metric]} onSelect={actorGuid => dispatch({ type: "actor", actorGuid })} /></section>)}
        <section><button type="button" className="w-full border border-b-0 border-border bg-muted/40 px-3 py-2 text-left text-xs hover:bg-muted" onClick={() => dispatch({ type: "metric", metric: "deaths" })}>Deaths by player →</button><ul className="border border-border">{selectReportDeathRows(result, state.actorGuid).map(row => <li key={row.id} className="flex justify-between border-b border-border/50 px-3 py-2 text-xs"><button className="hover:underline" onClick={() => dispatch({ type: "actor", actorGuid: row.id })}>{row.name}</button><span>{row.amount}</span></li>)}{summary.deaths === 0 && <li className="p-6 text-center text-xs text-muted-foreground">No player deaths in this selection.</li>}</ul></section>
      </div>
    </>;
  }

  const metric = state.metric;
  const rows = state.actorGuid ? state.ability
    ? selectReportTargetRows(result, metric, state.actorGuid, state.ability, filters)
    : selectReportAbilityRows(result, metric, state.actorGuid, filters)
    : selectReportRows(result, metric, filters);
  const grouped = selectReportSeries(result, metric, filters, state.actorGuid ? "ability" : "actor");
  const selected = grouped.filter(entry => shownSeries.includes(entry.id));
  const series = graphSeries([...selectReportSeries(result, metric, filters), ...selected], result.binMs, selection.durationMs, instance.players);
  const rateLabel = metric === "healing" ? "HPS" : metric === "damage-taken" ? "DTPS" : "DPS";
  const select = (id: string) => dispatch(!state.actorGuid ? { type: "actor", actorGuid: id } : !state.ability ? { type: "ability", ability: id } : { type: "target", targetGuid: id });
  return <>
    <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted-foreground">{state.ability ? metric === "damage-taken" ? "Taken from source" : "Done to target" : state.actorGuid ? "By ability" : "By player"}</span>
      {state.ability && <button className="border border-border px-2 py-1" onClick={() => dispatch({ type: "ability", ability: null })}>{state.ability} ×</button>}
      {state.targetGuid && <button className="border border-border px-2 py-1" onClick={() => dispatch({ type: "target", targetGuid: null })}>{instance.units?.[state.targetGuid]?.name || instance.players?.[state.targetGuid]?.name || "Selected target"} ×</button>}
      <span className="ml-auto text-muted-foreground">Rates use elapsed selection time, including gaps.</span>
    </div>
    <ReportGraph series={series} binMs={result.binMs} durationMs={selection.durationMs} interval={state.interval} onRange={range} rateLabel={rateLabel} />
    <ReportTable rows={colorRows(rows)} durationMs={selection.rateDurationMs} rateLabel={rateLabel} detail={!!state.actorGuid} caption={`${labels[metric]} ${state.actorGuid ? "breakdown" : "by player"}`} onSelect={select} selectedSeries={shownSeries} onToggleSeries={state.ability ? undefined : id => setSeriesSelection({ scope: seriesScope, ids: shownSeries.includes(id) ? shownSeries.filter(value => value !== id) : [...shownSeries, id] })} />
    <p className="mt-3 text-[11px] text-muted-foreground">Chronicle calculations. {metric === "damage" ? "Damage includes absorbed damage and overkill, matching the existing Damage Done processor." : metric === "healing" ? "Effective healing includes recorded absorbs; older logs use Chronicle’s deficit reconstruction." : "Damage taken follows Chronicle’s existing incoming-damage calculation."} Unavailable WCL-specific columns are omitted.</p>
  </>;
}
