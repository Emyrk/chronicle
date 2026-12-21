import { useMemo } from "react";
import type { Instance } from "../Instance/InstancePage";
import type { PanelContext } from "../Instance/EventsPanels/types";
import type { PanelFilter } from "../Instance/EventsPanels/processors/filters";
import { useProcessorAggregation, type AggregationDefinition } from "../Instance/EventsPanels/usePanelAggregation";
import { instanceReportProcessor } from "./instanceReport.processor";
import type { InstanceReportResult } from "./reportTypes";
import type { ReportState } from "./reportState";
import { resolveReportSelection } from "./reportSelection";

const processor: AggregationDefinition<InstanceReportResult> = {
  ...instanceReportProcessor, label: "Instance report", syncDataMode: "full",
};

export function useInstanceReportData(instance: Instance, state: ReportState) {
  const selection = useMemo(() => resolveReportSelection(instance.encounters, state), [instance.encounters, state]);
  const encounterKey = JSON.stringify(selection.encounterIds);
  const context = useMemo<PanelContext>(() => ({
    instance,
    selectedEncounterIds: JSON.parse(encounterKey) as string[],
    entitySelection: { playerIds: new Set(), enemyIds: new Set() },
  }), [instance, encounterKey]);
  const inputs = useMemo(() => ({ binMs: selection.binMs }), [selection.binMs]);
  const start = state.interval?.startMs;
  const end = state.interval?.endMs;
  const filters = useMemo<PanelFilter[]>(() => start !== undefined && end !== undefined
    ? [{ type: "time_range", value: `${start},${end}` }] : [], [start, end]);
  const valid = selection.encounterIds.length > 0 && !selection.intervalOutOfBounds && selection.invalidEncounterIds.length === 0;
  const aggregation = useProcessorAggregation({ processor, context, inputs, filters, enabled: valid && state.metric !== "deaths" });
  return { ...aggregation, selection, context, valid };
}
