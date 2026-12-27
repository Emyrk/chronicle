import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { formatReportTime } from "./reportFormatting";
import { ReportAnalysis } from "./ReportAnalysis";
import type { Instance } from "../Instance/InstancePage";
import { instancePath } from "../Instance/instanceRoute";
import { parseReportState, serializeReportState, transitionReportState, REPORT_METRICS, type ReportAction, type ReportMetric } from "./reportState";

const metricLabels: Record<ReportMetric, string> = {
  summary: "Summary", damage: "Damage Done", healing: "Healing", "damage-taken": "Damage Taken", deaths: "Deaths",
};

/** Fixed report structure and URL-owned selection, independent of saved layouts. */
export function ReportWorkspace({ instance }: { instance: Instance }) {
  const [params, setParams] = useSearchParams();
  const state = useMemo(() => parseReportState(params), [params]);
  const dispatch = (action: ReportAction) => setParams(serializeReportState(transitionReportState(state, action), params));
  const encounters = useMemo(() => [...instance.encounters].sort((a, b) => a.start_time.localeCompare(b.start_time)), [instance.encounters]);
  const players = Object.entries(instance.players ?? {}).sort(([, a], [, b]) => a.name.localeCompare(b.name));
  const selectedEncounter = state.encounterIds.length === 1 ? state.encounterIds[0] : state.encounterIds.length ? "custom" : "all";

  return (
    <div className="overflow-hidden border border-border bg-background text-sm">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-card px-4 py-4">
        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Instance report</p>
          <h1 className="text-xl font-semibold tracking-tight">{instance.name}</h1>
          <p className="mt-1 text-xs text-muted-foreground">{new Date(instance.startTime).toLocaleDateString()} · {players.length} players · {encounters.length} encounters{instance.unlisted ? " · Unlisted" : ""}</p>
        </div>
        <Link to={instancePath(instance.slug || instance.id)} className="border border-border px-3 py-2 text-xs hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary">Open panel workspace</Link>
      </header>
      <div className="flex flex-wrap items-end gap-4 border-b border-border bg-muted/20 px-4 py-3">
        <label className="flex min-w-48 flex-col gap-1 text-xs text-muted-foreground">Encounter
          <select className="max-w-full border border-border bg-background px-2 py-2 text-sm text-foreground" value={selectedEncounter} onChange={event => dispatch({ type: "encounters", encounterIds: event.target.value === "all" ? [] : [event.target.value] })}>
            <option value="all">All encounters</option>
            {selectedEncounter === "custom" && <option value="custom" disabled>Custom selection ({state.encounterIds.length})</option>}
            {encounters.map((encounter, index) => <option key={encounter.id} value={encounter.id}>{index + 1}. {encounter.name} · {encounter.kill_type}</option>)}
          </select>
        </label>
        <label className="flex min-w-44 flex-col gap-1 text-xs text-muted-foreground">Player
          <select className="border border-border bg-background px-2 py-2 text-sm text-foreground" value={state.actorGuid ?? ""} onChange={event => dispatch({ type: "actor", actorGuid: event.target.value || null })}>
            <option value="">All players</option>
            {players.map(([guid, player]) => <option key={guid} value={guid}>{player.name}</option>)}
          </select>
        </label>
        {state.actorGuid && <button type="button" className="py-2 text-xs text-muted-foreground underline underline-offset-4" onClick={() => dispatch({ type: "actor", actorGuid: null })}>Clear player</button>}
      </div>
      <nav aria-label="Report metrics" className="styled-scrollbar flex overflow-x-auto border-b border-border bg-card">
        {REPORT_METRICS.map(metric => <button type="button" key={metric} aria-current={state.metric === metric ? "page" : undefined} onClick={() => dispatch({ type: "metric", metric })} className={`shrink-0 border-b-2 px-4 py-3 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-primary ${state.metric === metric ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"}`}>{metricLabels[metric]}</button>)}
      </nav>
      <section aria-label={metricLabels[state.metric]} className="min-h-80 p-4">
        {state.metric === "deaths" && state.interval && <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">Time range: {formatReportTime(state.interval.startMs)}–{formatReportTime(state.interval.endMs)}<button className="underline" onClick={() => dispatch({ type: "interval", interval: null })}>Reset time range</button></div>}
        {/* A new aggregation scope must never render the previous scope's totals. */}
        <ReportAnalysis key={JSON.stringify([state.encounterIds, state.interval, state.metric === "deaths"])} instance={instance} state={state} dispatch={dispatch} />
      </section>
    </div>
  );
}
