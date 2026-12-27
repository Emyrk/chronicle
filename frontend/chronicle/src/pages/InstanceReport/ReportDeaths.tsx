import { useMemo } from "react";
import { Loader2 } from "lucide-react";
import type { PanelContext } from "../Instance/EventsPanels/types";
import { deathsProcessor, type DeathEvent, type DeathsResult } from "../Instance/EventsPanels/Deaths/deaths.processor";
import { useProcessorAggregation, type AggregationDefinition } from "../Instance/EventsPanels/usePanelAggregation";
import type { ReportAction, ReportState } from "./reportState";
import { formatReportTime } from "./reportFormatting";

const definition: AggregationDefinition<DeathsResult> = { ...deathsProcessor, id: "death_log", label: "Report deaths", syncDataMode: "full" };
function deathKey(death: DeathEvent) { return `${death.encounterID}:${death.playerID}:${death.eventIndex}`; }

export function ReportDeaths({ context, state, startMs, rangeStartMs, rangeEndMs, dispatch }: {
  context: PanelContext;
  state: ReportState;
  startMs: number;
  rangeStartMs: number;
  rangeEndMs: number;
  dispatch: (action: ReportAction) => void;
}) {
  // Recap streams must retain pre-selection history. Apply display filters after aggregation.
  const data = useProcessorAggregation({ processor: definition, context });
  const deaths = useMemo(() => data.result.DeathEvents.filter(death =>
    (!state.actorGuid || death.playerID === state.actorGuid)
    && death.dateMilli - startMs >= rangeStartMs && death.dateMilli - startMs <= rangeEndMs,
  ).sort((a, b) => a.dateMilli - b.dateMilli || a.eventIndex - b.eventIndex), [data.result, state.actorGuid, startMs, rangeStartMs, rangeEndMs]);
  if (data.loading || data.processing || (!data.error && data.processingTimeMs === null)) return <div role="status" className="flex min-h-60 items-center justify-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading death history…</div>;
  if (data.error) return <p role="alert" className="text-destructive">Unable to load death history: {data.error.message}</p>;
  const selected = state.deathId ? deaths.find(death => deathKey(death) === state.deathId) : null;
  if (state.deathId && !selected) return <p role="alert">This death is not in the current selection. <button className="underline" onClick={() => dispatch({ type: "death", deathId: null })}>Return to deaths</button></p>;
  if (selected) {
    const recap = [...selected.recap].sort((a, b) => b.offsetMilli - a.offsetMilli || b.eventIndex - a.eventIndex);
    return <>
      <div className="mb-3 flex flex-wrap items-center gap-3"><button className="border border-border px-3 py-1.5 text-xs hover:bg-muted" onClick={() => dispatch({ type: "death", deathId: null })}>← All deaths</button><h2 className="text-sm font-semibold">{selected.playerName} · {formatReportTime(selected.dateMilli - startMs)}</h2><span className="text-xs text-muted-foreground">Killed by {selected.attribution?.sourceName || selected.killerName || "unknown damage"}</span></div>
      <p className="mb-3 text-xs text-muted-foreground">Incoming events before death. Health is shown only when recorded; no health values are invented.</p>
      <div className="styled-scrollbar overflow-x-auto border border-border"><table className="w-full min-w-[650px] text-xs tabular-nums"><caption className="sr-only">Incoming events before {selected.playerName}'s death</caption><thead className="bg-muted text-muted-foreground"><tr>{["Time to death", "Type", "Ability", "Amount", "Health", "Source → Target"].map(label => <th key={label} scope="col" className="px-2 py-2 text-left font-normal">{label}</th>)}</tr></thead><tbody>
        {recap.map((entry, index) => <tr key={`${entry.eventIndex}:${entry.type}:${index}`} className="border-t border-border/60 odd:bg-muted/10"><td className="px-2 py-1.5">{((entry.offsetMilli - selected.offsetMilli) / 1000).toFixed(2)}s</td><td className={`px-2 py-1.5 ${entry.type === "damage" ? "text-rose-400" : entry.type === "heal" ? "text-emerald-400" : "text-muted-foreground"}`}>{entry.type.replaceAll("_", " ")}</td><td className="px-2 py-1.5">{entry.sourceName}</td><td className="px-2 py-1.5 text-right">{entry.amount.toLocaleString()}</td><td className="px-2 py-1.5">{entry.currentHealth === undefined ? "—" : `${entry.currentHealth.toLocaleString()}${entry.maximumHealth ? ` / ${entry.maximumHealth.toLocaleString()}` : ""}`}</td><td className="px-2 py-1.5">{entry.casterName} → {entry.targetName}</td></tr>)}
        {!recap.length && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No preceding events recorded.</td></tr>}
      </tbody></table></div>
    </>;
  }
  return <div className="styled-scrollbar overflow-x-auto border border-border"><table className="w-full min-w-[600px] text-xs tabular-nums"><caption className="sr-only">Player deaths</caption><thead className="bg-muted text-muted-foreground"><tr>{["Time", "Player", "Killing blow", "Killer", "Last three damage events"].map(label => <th scope="col" key={label} className="px-2 py-2 text-left font-normal">{label}</th>)}</tr></thead><tbody>{deaths.map(death => <tr key={deathKey(death)} className="border-t border-border/60 odd:bg-muted/10 hover:bg-muted/40"><td className="px-2 py-2">{formatReportTime(death.dateMilli - startMs)}</td><td className="px-2 py-2"><button type="button" className="text-primary hover:underline" onClick={() => dispatch({ type: "death", deathId: deathKey(death) })}>{death.playerName}</button></td><td className="px-2 py-2">{death.attribution?.sourceName || "Unknown"}</td><td className="px-2 py-2">{death.killerName || "Unknown"}</td><td className="px-2 py-2 text-muted-foreground">{death.recap.filter(entry => entry.type === "damage").slice(-3).map(entry => entry.sourceName).join(" · ") || "—"}</td></tr>)}{!deaths.length && <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">No player deaths in this selection.</td></tr>}</tbody></table></div>;
}
