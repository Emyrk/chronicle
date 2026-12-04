import { useMemo, type ReactNode } from "react";
import { LineChartLinkContext, readLineChartConfig, toggleLineChartSeries, type LineChartLink } from "./lineChartLink";

interface LineChartLinkProviderProps {
  /** Layout item ids in order; the first one whose type is "timeline" receives the lines. */
  itemIds: readonly string[];
  panelTypesById: Record<string, string>;
  panelOptionsById: Record<string, string | null>;
  onPanelOptionChange: (itemId: string, option: string | null) => void;
  children: ReactNode;
}

/** Lets meter rows add lines to the layout's line chart. No line chart → no actions. */
export function LineChartLinkProvider({ itemIds, panelTypesById, panelOptionsById, onPanelOptionChange, children }: LineChartLinkProviderProps) {
  const chartId = itemIds.find((id) => panelTypesById[id] === "timeline");
  const chartOption = chartId ? (panelOptionsById[chartId] ?? null) : null;

  const link = useMemo<LineChartLink | null>(() => {
    if (!chartId) return null;
    const { series, settings } = readLineChartConfig(chartOption);
    const hidden = new Set(settings.hiddenSeries ?? []);
    return {
      visibleLines: series.filter((s) => !hidden.has(s.id)),
      seriesIds: new Set(series.map((s) => s.id)),
      usedColors: series.map((s) => s.color),
      toggle: (next) => onPanelOptionChange(chartId, toggleLineChartSeries(chartOption, next)),
    };
  }, [chartId, chartOption, onPanelOptionChange]);

  return <LineChartLinkContext.Provider value={link}>{children}</LineChartLinkContext.Provider>;
}
