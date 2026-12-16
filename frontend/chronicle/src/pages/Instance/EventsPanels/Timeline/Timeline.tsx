/**
 * Timeline panel — Nivo line chart of damage over time.
 *
 * Click-and-drag on the chart to set the TimeRange (used by all panels).
 * Double-click to reset.
 */
/* eslint-disable react-refresh/only-export-components */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, TrendingUp } from "lucide-react";
import { createPortal } from "react-dom";
import { ResponsiveLine, type LineSeries, type LineCustomSvgLayerProps } from "@nivo/line";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/useIsMobile";

/** Custom series type with color for per-line coloring. */
interface ColoredSeries extends LineSeries {
  color: string;
}
import type { PanelDefinition, PanelRenderProps } from "../types";
import { usePanelAggregation } from "../usePanelAggregation";
import { usePlayerLifeState } from "../usePlayerLifeState";
import {
  statusProcessor,
  type StatusProcessorEvent,
  type StatusResult,
} from "../Status/status.processor";
import { createStatusRaidHealthModel } from "../Status/statusRaidHealth";
import { timelineProcessor, type TimelineResult } from "./timeline.processor";
import { applyAggregation } from "./aggregations";
import { TimelineFilterEditor } from "./TimelineFilterEditor";
import { useActualRaidDurabilityModel } from "../Status/useRaidDurabilityModel";
import { createTimelineRaidDurabilityBars } from "./timelineRaidDurability";
import {
  createTimelinePhaseAnnotations,
  formatTimelineDeathAnnotation,
  groupTimelineDeathAnnotations,
  timelineAnnotationsEnabled,
} from "./timelineAnnotations";
import { getTimelineHoverSnapshot, type TimelineHoverSnapshot } from "./timelineHover";
import { getSeriesConfigs, getTimelineSettings, hydrateFromPanelOption, serializeTimelineConfig } from "./timelineTypes";

import { useTimeRangeContextOptional } from "../../TimeRangeContext";
import { clipTimelinePoints, type TimelinePoint } from "./timelineZoom";
import { TimelineOverview, type TimelineRange } from "./TimelineOverview";
import { TimelineLegendMenu, type LegendPlayer } from "./TimelineLegendMenu";
import { TimelineLineEditor, TimelineQuickAdd } from "./TimelineQuickAdd";
import { copyLine, quickAddUnits } from "./timelineQuickAdd";
import { toast } from "sonner";
import { pinnedPlayer, retargetSeries, unitWithPets } from "../lineChartLink";
import type { TimelineSeriesConfig } from "./timelineTypes";
import { describeEntityFilterSides, followedSelections, resolveEntityScope, selectionBadge } from "../entityScope";
import { EntityScopeDetails, SelectionBadge } from "../EntityScopeDetails";
import { HintTooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip/tooltip";

/**
 * Create the Timeline panel definition.
 */
export function createTimelinePanel(): PanelDefinition<TimelineResult> {
  return {
    ...timelineProcessor,
    label: "Line Chart",
    icon: <TrendingUp className="h-4 w-4" />,
    keybinds: [],
    supportsPerSecond: false,
    supportsFiltering: false, // filters are per-series on card back

    hydrateContext: (panelOption: string) => hydrateFromPanelOption(panelOption),
    renderCardBack: (props) => <TimelineFilterEditor {...props} />,

    render: (props: PanelRenderProps<TimelineResult>) => {
      return <TimelineContent {...props} />;
    },
  };
}

// ── Hover tooltip ────────────────────────────────────────────────────────────

function formatValue(v: number): string {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
  return v.toFixed(0);
}

// ── Drag selection (uses Nivo's xScale for pixel-perfect alignment) ──────────

interface DragState {
  /** Start of selection in seconds (snapped to 1s) */
  startSec: number;
  /** Current drag position in seconds (snapped to 1s) */
  currentSec: number;
  active: boolean;
}

/** D3 linear scale with invert (Nivo wraps d3-scale under the hood). */
type D3ScaleLinear = ((v: number) => number) & { invert: (px: number) => number };

const CHART_MARGIN_DESKTOP = { top: 10, right: 20, bottom: 36, left: 50 } as const;
const CHART_MARGIN_MOBILE = { top: 10, right: 8, bottom: 30, left: 36 } as const;

interface TimelineHoverOverlayProps {
  hover: TimelineHoverState | null;
  margin: typeof CHART_MARGIN_DESKTOP | typeof CHART_MARGIN_MOBILE;
}

interface TimelineHoverState {
  x: number;
  plotWidth: number;
  snapshot: TimelineHoverSnapshot;
}

/** One HTML tooltip and crosshair replace Nivo's per-point SVG slices. */
function TimelineHoverOverlay({ hover, margin }: TimelineHoverOverlayProps) {
  if (!hover) return null;

  const placeLeft = hover.x > hover.plotWidth / 2;
  const timeLabel = Number.isInteger(hover.snapshot.sec)
    ? hover.snapshot.sec.toFixed(0)
    : hover.snapshot.sec.toFixed(1);

  return (
    <div
      className="absolute pointer-events-none z-20"
      style={{ top: margin.top, right: margin.right, bottom: margin.bottom, left: margin.left }}
      aria-hidden="true"
    >
      <div
        className="absolute inset-y-0 w-px bg-zinc-400/70"
        style={{ left: hover.x }}
      />
      <div
        className={cn(
          "absolute top-2 min-w-[140px] max-w-[220px] rounded-md border border-zinc-700 bg-zinc-900/95 px-2.5 py-1.5 text-xs shadow-lg backdrop-blur-sm",
          placeLeft ? "-translate-x-full -ml-2" : "ml-2",
        )}
        style={{ left: hover.x }}
      >
        <div className="mb-1 font-medium text-zinc-400">{timeLabel}s</div>
        {hover.snapshot.rows.map((row) => (
          <div key={row.seriesId} className="flex items-center gap-1.5 py-px">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
            <span className="min-w-0 flex-1 truncate text-zinc-300">{row.name}</span>
            <span className="ml-2 font-medium tabular-nums text-zinc-100">
              {formatValue(row.value)}{row.perSecond ? "/s" : ""}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const TIMELINE_DURABILITY_PANEL: PanelDefinition<StatusResult, StatusProcessorEvent> = {
  ...statusProcessor,
  label: "Raid Durability Background",
  icon: null,
  keybinds: [],
  syncDataMode: "full",
  render: () => null,
};

function TimelineContent({ result, durationMs, panelContext: pc, panelOption, setPanelContext, setPanelOption, context, headerSlot, flipCard }: PanelRenderProps<TimelineResult>) {
  const isMobile = useIsMobile();
  const CHART_MARGIN = isMobile ? CHART_MARGIN_MOBILE : CHART_MARGIN_DESKTOP;

  const timeRange = useTimeRangeContextOptional();
  const containerRef = useRef<HTMLDivElement>(null);
  // Capture Nivo's xScale so mouse handlers can convert pixels ↔ data values.
  const xScaleRef = useRef<D3ScaleLinear | null>(null);
  const [timelineHover, setTimelineHover] = useState<TimelineHoverState | null>(null);
  const [hoveredDeathOffsetSec, setHoveredDeathOffsetSec] = useState<number | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  /** Series IDs currently hidden by clicking the legend (hydrated from settings). */
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(() => {
    const settings = getTimelineSettings(pc);
    return new Set(settings.hiddenSeries ?? []);
  });

  const timelineSettings = useMemo(() => getTimelineSettings(pc), [pc]);
  const durabilitySelected = timelineSettings.background === "raid_durability";
  const durabilityEnabled = durabilitySelected && context.selectedEncounterIds.length === 1;
  const durabilityAggregation = usePanelAggregation<StatusResult>({
    panel: TIMELINE_DURABILITY_PANEL,
    context,
    enabled: durabilityEnabled,
  });
  const playerLife = usePlayerLifeState(context, durabilityEnabled);

  // Hydrate panelContext + hiddenSeries from saved panelOption on first render
  const hydrated = useRef(false);
  useEffect(() => {
    if (!hydrated.current && !pc?.timelineSeries && panelOption && setPanelContext) {
      const restored = hydrateFromPanelOption(panelOption);
      if (restored) {
        setPanelContext(restored);
        // Also hydrate hiddenSeries from the restored settings
        const restoredSettings = getTimelineSettings(restored);
        if (restoredSettings.hiddenSeries?.length) {
          // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from persisted panel config
          setHiddenSeries(new Set(restoredSettings.hiddenSeries));
        }
      }
    }
    hydrated.current = true;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- intentionally runs once

  // Re-read the series when the stored option changes from outside this panel
  // (e.g. "Add to line chart" from a meter row's Alt+click menu).
  useEffect(() => {
    if (!setPanelContext) return;
    const restored = hydrateFromPanelOption(panelOption);
    if (!restored) return;
    if (JSON.stringify(restored.timelineSeries) === JSON.stringify(pc?.timelineSeries)) return;
    setPanelContext({ ...(pc ?? {}), ...restored });
  }, [panelOption]); // eslint-disable-line react-hooks/exhaustive-deps -- only external option changes

  // Sync hiddenSeries when panelContext is hydrated externally (e.g. by parent hydrateContext
  // or preset switch). Track the serialised series config so we re-apply when it changes.
  const lastSyncedSeriesRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pc?.timelineSettings) return;
    const settings = getTimelineSettings(pc);
    const key = JSON.stringify(settings.hiddenSeries ?? []);
    if (key === lastSyncedSeriesRef.current) return;
    lastSyncedSeriesRef.current = key;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronize externally hydrated panel config
    setHiddenSeries(new Set(settings.hiddenSeries ?? []));
  }, [pc]);

  // Total duration in seconds — use encounter duration, not last-event time
  const totalSec = durationMs > 0 ? durationMs / 1000 : (result.binCount * result.binMs) / 1000;
  const totalBins = durationMs > 0
    ? Math.ceil(durationMs / result.binMs)
    : result.binCount;

  const durabilityEncounter = useMemo(() => {
    if (!durabilityEnabled) return null;
    return durabilityAggregation.result.encounters.get(context.selectedEncounterIds[0]) ?? null;
  }, [context.selectedEncounterIds, durabilityAggregation.result.encounters, durabilityEnabled]);
  const durabilityLifeTransitions = useMemo(() => {
    if (!durabilityEncounter || playerLife.loading || playerLife.error) return undefined;
    return new Map(Object.keys(context.instance.players ?? {}).map((playerId) => [
      playerId,
      playerLife.state.transitions(durabilityEncounter.encounterId, playerId),
    ]));
  }, [context.instance.players, durabilityEncounter, playerLife.error, playerLife.loading, playerLife.state]);
  const estimatedDurabilityModel = useMemo(() => createStatusRaidHealthModel(
    durabilityEncounter
      ? Array.from(durabilityEncounter.units.values()).filter((unit) => unit.kind === "player")
      : [],
    durabilityLifeTransitions,
  ), [durabilityEncounter, durabilityLifeTransitions]);
  const actualDurability = useActualRaidDurabilityModel(
    context,
    durabilityEncounter?.encounterId ?? null,
    durabilityEnabled,
  );
  const durabilityUsesActual = actualDurability.supported && actualDurability.available;
  const durabilityModel = durabilityUsesActual ? actualDurability.model : estimatedDurabilityModel;
  const durabilityBars = useMemo(() => {
    if (!durabilityEncounter || durabilityModel.unitCount === 0) return [];
    return createTimelineRaidDurabilityBars(
      durabilityModel,
      durabilityEncounter.startMilli,
      totalSec * 1000,
    );
  }, [durabilityEncounter, durabilityModel, totalSec]);

  const annotationsEnabled = timelineAnnotationsEnabled(context.selectedEncounterIds);
  const phaseAnnotations = useMemo(() => {
    if (!annotationsEnabled || !timelineSettings.annotations.includes("phases")) return [];
    return createTimelinePhaseAnnotations(
      context.instance.encounters,
      context.selectedEncounterIds,
    );
  }, [annotationsEnabled, context.instance.encounters, context.selectedEncounterIds, timelineSettings.annotations]);
  const deathAnnotations = useMemo(() => {
    if (!annotationsEnabled || !timelineSettings.annotations.includes("player_deaths")) return [];
    return groupTimelineDeathAnnotations(result.playerDeaths ?? []);
  }, [annotationsEnabled, result.playerDeaths, timelineSettings.annotations]);

  // Convert processor result → nivo series, applying per-series aggregation.
  // Filters out stale series that no longer exist in config (e.g., after deletion).
  // Name/color/aggregation come from the current config, so every configured
  // line (even one with no matching events, e.g. a player who did no damage in
  // this fight) gets a legend entry and a flat line instead of vanishing.
  const seriesMeta = useMemo(
    () => new Map(getSeriesConfigs(pc).map((cfg) => [cfg.id, { name: cfg.name, color: cfg.color, aggregation: cfg.aggregation }])),
    [pc],
  );

  const data = useMemo(() => {
    const series: ColoredSeries[] = [];

    for (const [seriesId, meta] of seriesMeta.entries()) {
      const rawBins = result.series.get(seriesId) ?? [];

      // Apply aggregation (runs on raw sums, instant — no reprocessing)
      const displayBins = applyAggregation(rawBins, result.binMs, meta.aggregation);

      const points = [{ x: 0, y: 0 }]; // No data at t=0
      for (let b = 0; b < totalBins; b++) {
        const val = b < displayBins.length ? displayBins[b] : 0;
        points.push({ x: ((b + 1) * result.binMs) / 1000, y: val });
      }
      series.push({ id: seriesId, data: points, color: meta.color });
    }

    return series;
  }, [result, totalBins, seriesMeta]);
  // Build legend from all series (before filtering hidden ones)
  const entityScope = useMemo(() => resolveEntityScope(context), [context]);
  const legendData = useMemo(() => {
    const configs = new Map(getSeriesConfigs(pc).map((cfg) => [cfg.id, cfg]));
    return data.map((s) => {
      const label = seriesMeta.get(String(s.id))?.name ?? String(s.id);
      const filters = configs.get(String(s.id))?.filters ?? [];
      return {
        id: s.id,
        label,
        color: s.color ?? "#888",
        hidden: hiddenSeries.has(String(s.id)),
        badge: selectionBadge(filters, entityScope),
        sides: describeEntityFilterSides(filters, entityScope),
        follows: followedSelections(filters).size > 0,
        // The processor only creates a series once an event matches it.
        empty: !result.series.has(String(s.id)),
        pinnedGuid: (() => {
          const cfg = configs.get(String(s.id));
          return cfg ? pinnedPlayer(cfg, context.instance.players)?.guid : undefined;
        })(),
      };
    });
  }, [data, seriesMeta, hiddenSeries, pc, entityScope, context.instance.players, result.series]);

  const legendPlayers = useMemo<LegendPlayer[]>(
    () => Object.entries(context.instance.players ?? {})
      .map(([guid, player]) => ({ guid, name: player.name, className: player.class }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [context.instance.players],
  );
  const [legendMenuId, setLegendMenuId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [legendCollapsed, setLegendCollapsed] = useState(false);

  // Persist a new series list (and hidden set) to panelContext + panelOption.
  const saveSeries = useCallback((configs: TimelineSeriesConfig[], hidden: Set<string>) => {
    const settings = getTimelineSettings(pc);
    const newSettings = { ...settings, hiddenSeries: hidden.size > 0 ? [...hidden] : undefined };
    setHiddenSeries(hidden);
    setPanelContext?.({ ...(pc ?? {}), timelineSeries: configs, timelineSettings: newSettings });
    if (setPanelOption) {
      const tokens = (panelOption ?? "").split(",").filter((t) => t && !t.startsWith("tl:"));
      tokens.push(`tl:${serializeTimelineConfig(configs, newSettings)}`);
      setPanelOption(tokens.join(","));
    }
  }, [pc, panelOption, setPanelContext, setPanelOption]);

  const removeSeries = useCallback((seriesId: string) => {
    const configs = getSeriesConfigs(pc).filter((cfg) => cfg.id !== seriesId);
    const hidden = new Set(hiddenSeries);
    hidden.delete(seriesId);
    saveSeries(configs, hidden);
  }, [pc, hiddenSeries, saveSeries]);

  const addSeries = useCallback((series: TimelineSeriesConfig) => {
    saveSeries([...getSeriesConfigs(pc), series], hiddenSeries);
  }, [pc, hiddenSeries, saveSeries]);

  const lineUnits = useMemo(
    () => quickAddUnits(context.instance.players, context.instance.units),
    [context.instance.players, context.instance.units],
  );

  const saveEditedSeries = useCallback((edited: TimelineSeriesConfig) => {
    saveSeries(getSeriesConfigs(pc).map((cfg) => (cfg.id === edited.id ? edited : cfg)), hiddenSeries);
  }, [pc, hiddenSeries, saveSeries]);

  const copySeries = useCallback((seriesId: string) => {
    const target = getSeriesConfigs(pc).find((cfg) => cfg.id === seriesId);
    if (!target) return;
    copyLine(target);
    toast.success(`Copied "${target.name}". Paste it from a line chart's + Add menu.`);
  }, [pc]);

  const changeSeriesPlayer = useCallback((seriesId: string, guid: string) => {
    const configs = getSeriesConfigs(pc);
    const target = configs.find((cfg) => cfg.id === seriesId);
    const players = context.instance.players;
    const pin = target ? pinnedPlayer(target, players) : null;
    const player = players?.[guid];
    if (!target || !pin || !player) return;
    const next = retargetSeries(
      target,
      pin,
      { guid, name: player.name, className: player.class, guids: unitWithPets(guid, context.instance.units) },
      players?.[pin.guid]?.name,
      configs.map((cfg) => cfg.color),
    );
    // Switching to a player already on the chart under the same id would duplicate it.
    if (next.id !== seriesId && configs.some((cfg) => cfg.id === next.id)) return;
    const hidden = new Set([...hiddenSeries].map((id) => (id === seriesId ? next.id : id)));
    saveSeries(configs.map((cfg) => (cfg.id === seriesId ? next : cfg)), hidden);
  }, [pc, hiddenSeries, saveSeries, context.instance.players, context.instance.units]);

  // Filter hidden series from chart data
  const visibleData = useMemo(() => {
    if (hiddenSeries.size === 0) return data;
    return data.filter((s) => !hiddenSeries.has(String(s.id)));
  }, [data, hiddenSeries]);

  // Zoom to the selected time range: the x-axis spans only the selection and
  // lines are clipped to it so the y-axis scales to the visible values.
  const committedZoom = useMemo(() => {
    if (!timeRange?.enabled || timeRange.startOffsetMs == null || timeRange.endOffsetMs == null) return null;
    const lo = Math.max(0, Math.min(timeRange.startOffsetMs, timeRange.endOffsetMs) / 1000);
    const hi = Math.min(totalSec, Math.max(timeRange.startOffsetMs, timeRange.endOffsetMs) / 1000);
    return hi > lo ? { lo, hi } : null;
  }, [timeRange, totalSec]);
  // Live range while dragging the overview strip; committed on release.
  const [previewZoom, setPreviewZoom] = useState<TimelineRange | null>(null);
  const zoomRange = previewZoom ?? committedZoom;

  const chartData = useMemo(() => {
    if (!zoomRange) return visibleData;
    return visibleData.map((s) => ({ ...s, data: clipTimelinePoints(s.data as TimelinePoint[], zoomRange.lo, zoomRange.hi) }));
  }, [visibleData, zoomRange]);

  const toggleSeries = useCallback((seriesId: string) => {
    setHiddenSeries((prev) => {
      const next = new Set(prev);
      if (next.has(seriesId)) next.delete(seriesId);
      else next.add(seriesId);

      // Persist to panelContext + panelOption
      const configs = getSeriesConfigs(pc);
      const settings = getTimelineSettings(pc);
      const newSettings = { ...settings, hiddenSeries: next.size > 0 ? [...next] : undefined };
      if (setPanelContext) {
        setPanelContext({ ...(pc ?? {}), timelineSettings: newSettings });
      }
      if (setPanelOption) {
        const existingTokens = (panelOption ?? "").split(",").filter((t) => t && !t.startsWith("tl:"));
        const tlToken = `tl:${serializeTimelineConfig(configs, newSettings)}`;
        existingTokens.push(tlToken);
        setPanelOption(existingTokens.join(","));
      }

      return next;
    });
  }, [pc, panelOption, setPanelContext, setPanelOption]);


  // Convert a mouse clientX to snapped seconds using Nivo's own xScale.
  const clientXToSec = useCallback((clientX: number, containerRect: DOMRect) => {
    const scale = xScaleRef.current;
    if (!scale?.invert) return 0;
    const px = clientX - containerRect.left - CHART_MARGIN.left;
    const rawSec = scale.invert(px);
    return Math.max(0, Math.round(rawSec)); // snap to nearest 1s
  }, [CHART_MARGIN.left]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setTimelineHover(null);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const sec = clientXToSec(e.clientX, rect);
    setDrag({ startSec: sec, currentSec: sec, active: true });
  }, [clientXToSec]);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      const container = e.currentTarget as HTMLElement;
      const rect = container.getBoundingClientRect();

      if (drag?.active) {
        setTimelineHover(null);
        const sec = clientXToSec(e.clientX, rect);
        setDrag((prev) => (prev ? { ...prev, currentSec: sec } : null));
        return;
      }

      if (e.target instanceof Element && e.target.closest("[data-timeline-death-marker]")) {
        setTimelineHover(null);
        return;
      }

      const scale = xScaleRef.current;
      const plotWidth = rect.width - CHART_MARGIN.left - CHART_MARGIN.right;
      const plotHeight = rect.height - CHART_MARGIN.top - CHART_MARGIN.bottom;
      const plotX = e.clientX - rect.left - CHART_MARGIN.left;
      const plotY = e.clientY - rect.top - CHART_MARGIN.top;
      if (!scale?.invert || plotWidth <= 0 || plotHeight <= 0 || plotX < 0 || plotX > plotWidth || plotY < 0 || plotY > plotHeight) {
        setTimelineHover(null);
        return;
      }

      const snapshot = getTimelineHoverSnapshot(visibleData, scale.invert(plotX), result.binMs, seriesMeta);
      if (!snapshot) {
        setTimelineHover(null);
        return;
      }

      const x = Math.max(0, Math.min(plotWidth, scale(snapshot.sec)));
      setTimelineHover((previous) => {
        const rowsUnchanged = previous?.snapshot.rows.length === snapshot.rows.length
          && previous.snapshot.rows.every((row, index) => {
            const next = snapshot.rows[index];
            return row.seriesId === next?.seriesId
              && row.value === next.value
              && row.name === next.name
              && row.color === next.color
              && row.perSecond === next.perSecond;
          });
        return previous?.snapshot.sec === snapshot.sec
          && previous.x === x
          && previous.plotWidth === plotWidth
          && rowsUnchanged
          ? previous
          : { x, plotWidth, snapshot };
      });
    },
    [CHART_MARGIN, drag?.active, clientXToSec, result.binMs, seriesMeta, visibleData],
  );

  const handleMouseUp = useCallback(
    (e: React.MouseEvent) => {
      if (!drag?.active || !timeRange) {
        setDrag(null);
        return;
      }
      const container = containerRef.current;
      if (!container) { setDrag(null); return; }
      const rect = container.getBoundingClientRect();
      const endSec = clientXToSec(e.clientX, rect);

      const lo = Math.min(drag.startSec, endSec);
      const hi = Math.max(drag.startSec, endSec);

      if (hi > lo) {
        timeRange.setRange(lo * 1000, hi * 1000);
      }
      setDrag(null);
    },
    [drag, timeRange, clientXToSec],
  );

  const handleMouseLeave = useCallback((e: React.MouseEvent) => {
    setTimelineHover(null);
    handleMouseUp(e);
  }, [handleMouseUp]);

  const handleDoubleClick = useCallback(() => {
    timeRange?.reset();
  }, [timeRange]);

  // Combined Nivo SVG layer: captures xScale + renders highlight & drag rect.
  const trEnabled = timeRange?.enabled ?? false;
  const trStart = timeRange?.startOffsetMs ?? null;
  const trEnd = timeRange?.endOffsetMs ?? null;
  const dragStartSec = drag?.startSec ?? 0;
  const dragCurrentSec = drag?.currentSec ?? 0;
  const dragActive = drag?.active ?? false;
  const zoomed = zoomRange != null;

  const durabilityLayer = useCallback(
    ({ innerHeight, innerWidth, xScale }: LineCustomSvgLayerProps<ColoredSeries>) => {
      if (durabilityBars.length === 0) return null;
      const scale = xScale as unknown as D3ScaleLinear;

      return (
        <g aria-label={`${durabilityUsesActual ? "Actual" : "Estimated"} raid durability background`}>
          {durabilityBars.map((bar, index) => {
            const x1 = Math.max(0, scale(bar.startSec));
            const x2 = Math.min(innerWidth, scale(bar.endSec));
            if (x2 <= x1) return null;
            const height = Math.max(1, innerHeight * bar.percent / 100);
            return (
              <rect
                key={index}
                x={x1}
                y={innerHeight - height}
                width={Math.max(0, x2 - x1 - 1)}
                height={height}
                fill={bar.color}
                fillOpacity={0.18}
              >
                <title>{`${Math.round(bar.percent)}% ${durabilityUsesActual ? "actual" : "estimated"} raid durability`}</title>
              </rect>
            );
          })}
          <text
            x={innerWidth - 6}
            y={innerHeight - 6}
            textAnchor="end"
            fill="rgba(161, 161, 170, 0.8)"
            fontSize={9}
            fontWeight={600}
            letterSpacing="0.08em"
          >
            RAID DURABILITY
          </text>
        </g>
      );
    },
    [durabilityBars, durabilityUsesActual],
  );

  const phaseAnnotationLayer = useCallback(
    ({ innerHeight, innerWidth, xScale }: LineCustomSvgLayerProps<ColoredSeries>) => {
      if (phaseAnnotations.length === 0) return null;
      const scale = xScale as unknown as D3ScaleLinear;

      return (
        <g aria-label="Timeline annotations">
          {phaseAnnotations.map((phase, index) => {
            const startX = Math.max(0, scale(phase.startSec));
            const endX = Math.min(innerWidth, scale(phase.endSec));
            if (endX <= startX) return null;
            const width = Math.max(1, endX - startX);
            return (
              <g key={phase.id}>
                <rect
                  x={startX}
                  y={0}
                  width={width}
                  height={innerHeight}
                  fill={index % 2 === 0 ? "#8b5cf6" : "#6366f1"}
                  fillOpacity={0.08}
                >
                  <title>{`${phase.name}: ${phase.startSec.toFixed(1)}s–${phase.endSec.toFixed(1)}s`}</title>
                </rect>
                <line
                  x1={startX}
                  x2={startX}
                  y1={0}
                  y2={innerHeight}
                  stroke="#a78bfa"
                  strokeOpacity={0.55}
                  strokeDasharray="4 4"
                />
                {width >= 36 ? (
                  <text
                    x={startX + 5}
                    y={12}
                    fill="#c4b5fd"
                    fontSize={9}
                    fontWeight={600}
                  >
                    {phase.name}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>
      );
    },
    [phaseAnnotations],
  );

  const deathAnnotationLayer = useCallback(
    ({ innerHeight, innerWidth, xScale }: LineCustomSvgLayerProps<ColoredSeries>) => {
      if (deathAnnotations.length === 0) return null;
      const scale = xScale as unknown as D3ScaleLinear;

      return (
        <g aria-label="Player death annotations">
          {deathAnnotations.map((annotation) => {
            const x = scale(annotation.offsetSec);
            if (x < 0 || x > innerWidth) return null;
            const label = formatTimelineDeathAnnotation(annotation);
            const hovered = hoveredDeathOffsetSec === annotation.offsetSec;
            const tooltipLines = annotation.deaths.map((death) => `${death.playerName} died`);
            const tooltipWidth = Math.max(
              104,
              ...tooltipLines.map((line) => line.length * 6 + 20),
            );
            const tooltipHeight = 25 + tooltipLines.length * 15;
            const tooltipX = Math.max(0, Math.min(x - tooltipWidth / 2, innerWidth - tooltipWidth));

            return (
              <g key={`${annotation.offsetSec}-${label}`}>
                <line
                  x1={x}
                  x2={x}
                  y1={0}
                  y2={innerHeight}
                  stroke="#ef4444"
                  strokeOpacity={hovered ? 1 : 0.75}
                  strokeWidth={hovered ? 2 : 1}
                  strokeDasharray="2 3"
                  pointerEvents="none"
                />
                <path
                  d={`M ${x - 4} 2 L ${x + 4} 2 L ${x} 10 Z`}
                  fill="#ef4444"
                  stroke="#fecaca"
                  strokeWidth={0.75}
                  pointerEvents="none"
                />
                <rect
                  x={x - 7}
                  y={0}
                  width={14}
                  height={innerHeight}
                  fill="transparent"
                  data-timeline-death-marker
                  role="img"
                  aria-label={label}
                  style={{ cursor: "help" }}
                  onMouseEnter={() => setHoveredDeathOffsetSec(annotation.offsetSec)}
                  onMouseLeave={() => setHoveredDeathOffsetSec(null)}
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  <title>{label}</title>
                </rect>
                {hovered ? (
                  <g pointerEvents="none" transform={`translate(${tooltipX}, 14)`}>
                    <rect
                      width={tooltipWidth}
                      height={tooltipHeight}
                      rx={5}
                      fill="rgba(24, 24, 27, 0.97)"
                      stroke="#52525b"
                    />
                    <text x={10} y={15} fill="#a1a1aa" fontSize={10} fontWeight={600}>
                      {annotation.offsetSec.toFixed(1)}s
                    </text>
                    {tooltipLines.map((line, index) => (
                      <text
                        key={line}
                        x={10}
                        y={31 + index * 15}
                        fill="#fecaca"
                        fontSize={11}
                        fontWeight={600}
                      >
                        {line}
                      </text>
                    ))}
                  </g>
                ) : null}
              </g>
            );
          })}
        </g>
      );
    },
    [deathAnnotations, hoveredDeathOffsetSec],
  );

  const overlayLayer = useCallback(
    ({ innerHeight, xScale }: LineCustomSvgLayerProps<ColoredSeries>) => {
      // Capture the scale so mouse handlers can use xScale.invert()
      xScaleRef.current = xScale as unknown as D3ScaleLinear;

      const scale = xScale as unknown as D3ScaleLinear;
      const elements: React.ReactNode[] = [];

      // Saved time-range highlight (the zoomed view already shows only the range)
      if (trEnabled && trStart != null && trEnd != null && !zoomed) {
        const x1 = scale(trStart / 1000);
        const x2 = scale(trEnd / 1000);
        elements.push(
          <rect
            key="highlight"
            x={Math.min(x1, x2)}
            y={0}
            width={Math.abs(x2 - x1)}
            height={innerHeight}
            fill="rgba(59, 130, 246, 0.15)"
            stroke="rgba(59, 130, 246, 0.5)"
            strokeWidth={1}
          />,
        );
      }

      // Ephemeral drag selection rectangle
      if (dragActive && dragStartSec !== dragCurrentSec) {
        const x1 = scale(Math.min(dragStartSec, dragCurrentSec));
        const x2 = scale(Math.max(dragStartSec, dragCurrentSec));
        elements.push(
          <rect
            key="drag"
            x={x1}
            y={0}
            width={x2 - x1}
            height={innerHeight}
            fill="rgba(59, 130, 246, 0.2)"
            stroke="rgba(59, 130, 246, 0.5)"
            strokeWidth={1}
          />,
        );
      }

      return elements.length > 0 ? <>{elements}</> : null;
    },
    [trEnabled, trStart, trEnd, zoomed, dragActive, dragStartSec, dragCurrentSec],
  );

  if (isMobile && context.selectedEncounterIds.length > 1) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground text-sm text-center px-4">
        Please select only 1 encounter, or use desktop to see this line chart.
      </div>
    );
  }

  if (result.series.size === 0) {
    const durabilityNeedsSingleEncounter = durabilitySelected && context.selectedEncounterIds.length > 1;
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center">
        <span className="text-sm text-muted-foreground">
          {durabilityNeedsSingleEncounter
            ? "Raid Durability requires a single selected encounter"
            : "No data for selected encounter"}
        </span>
        {durabilityNeedsSingleEncounter ? (
          <span className="text-xs text-muted-foreground/60">
            Select one encounter or set Background to None.
          </span>
        ) : null}
      </div>
    );
  }

  // The legend floats in the title row's empty right side when the panel has one,
  // hanging down over the chart, so it covers less of the plot.
  const legendInHeader = Boolean(headerSlot) && !isMobile;
  // Click a row to toggle the line; its ⋯ menu copies, retargets or removes it.
  const legend = (
      <div
        className={cn("pointer-events-none absolute flex flex-col gap-0.5 select-none rounded-md border border-transparent bg-zinc-950/35 p-1 transition-colors duration-150 hover:border-white/5 hover:bg-zinc-950/80 hover:shadow-sm hover:backdrop-blur-sm", legendInHeader ? "right-0 -top-3.5 z-20" : "top-2 right-2")}
        data-lesson-target="legend"
        onMouseEnter={() => setTimelineHover(null)}
        onMouseMove={(event) => event.stopPropagation()}
      >
        {legendCollapsed ? (
          <button
            type="button"
            title="Show legend"
            aria-label="Show legend"
            className="pointer-events-auto flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-300 hover:bg-zinc-800/60 hover:text-zinc-100"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); setLegendCollapsed(false); }}
          >
            <span className="mr-0.5">Legend</span>
            {legendData.map((item) => (
              <span
                key={String(item.id)}
                className="inline-block h-2 w-2 rounded-full"
                style={{
                  backgroundColor: item.hidden ? "transparent" : item.color,
                  border: item.hidden ? `1.5px solid ${item.color}` : "none",
                }}
              />
            ))}
            <ChevronDown className="h-3 w-3" />
          </button>
        ) : (
        <>
        <div className="mb-0.5 flex items-center justify-between gap-3 border-b border-white/10 pb-0.5 pl-1">
          <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">Legend</span>
          <div className="flex items-center gap-0.5">
          <TimelineQuickAdd series={getSeriesConfigs(pc)} units={lineUnits} onAdd={addSeries} />
          <button
            type="button"
            title="Minimize legend"
            aria-label="Minimize legend"
            className="pointer-events-auto flex cursor-pointer items-center gap-0.5 rounded px-1 text-[10px] text-zinc-400 hover:bg-zinc-700/60 hover:text-zinc-100"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); setLegendCollapsed(true); }}
          >
            Hide
            <ChevronUp className="h-3 w-3" />
          </button>
          </div>
        </div>
        {legendData.map((item) => {
          const config = getSeriesConfigs(pc).find((cfg) => cfg.id === String(item.id));
          const row = (
          <div className="group flex items-center justify-end gap-0.5 [&>*]:pointer-events-auto">
          <HintTooltip delayDuration={120}>
          <TooltipTrigger asChild>
          <button
            type="button"
            className="flex items-center gap-1.5 text-[11px] leading-4 px-1 py-px rounded hover:bg-zinc-800/60 transition-colors cursor-pointer"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); toggleSeries(String(item.id)); }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setLegendMenuId(String(item.id)); }}
          >
            <span
              className="inline-block h-2 w-2 rounded-full shrink-0"
              style={{
                backgroundColor: item.hidden ? "transparent" : item.color,
                border: item.hidden ? `1.5px solid ${item.color}` : "none",
              }}
            />
            <span
              className="truncate max-w-[140px]"
              style={{
                color: item.hidden ? "#71717a" : item.empty ? "#f87171" : "#d4d4d8",
                textDecoration: item.hidden ? "line-through" : "none",
              }}
            >
              {item.label}
            </span>
            {item.badge && !item.hidden && (
              <SelectionBadge text={item.badge} />
            )}
          </button>
          </TooltipTrigger>
          <TooltipContent side="left" hideArrow className="max-w-72 px-2.5 py-2">
            <EntityScopeDetails label={item.label} color={item.color} sides={item.sides} follows={item.follows} />
            {item.empty && (
              <div className="mt-1.5 border-t border-white/10 pt-1.5 text-[11px] text-red-400">
                No data in the selected fights
              </div>
            )}
          </TooltipContent>
          </HintTooltip>
          <TimelineLegendMenu
            label={item.label}
            hidden={item.hidden}
            open={legendMenuId === String(item.id)}
            onOpenChange={(open) => setLegendMenuId(open ? String(item.id) : null)}
            onToggle={() => toggleSeries(String(item.id))}
            onRemove={() => removeSeries(String(item.id))}
            onCopy={() => copySeries(String(item.id))}
            onEdit={() => setEditingId(String(item.id))}
            canRemove={legendData.length > 1}
            players={item.pinnedGuid ? legendPlayers : undefined}
            currentPlayer={item.pinnedGuid}
            onChangePlayer={(guid) => changeSeriesPlayer(String(item.id), guid)}
          />
          </div>
          );
          if (!config) return <div key={String(item.id)}>{row}</div>;
          return (
            <TimelineLineEditor
              key={String(item.id)}
              line={config}
              others={getSeriesConfigs(pc).filter((cfg) => cfg.id !== config.id)}
              units={lineUnits}
              open={editingId === config.id}
              onOpenChange={(open) => setEditingId(open ? config.id : null)}
              onSave={saveEditedSeries}
              onOpenSettings={flipCard}
            >
              {row}
            </TimelineLineEditor>
          );
        })}
        </>
        )}
      </div>
  );

  return (
    <div className="flex h-full w-full flex-col">
    {legendInHeader && headerSlot && createPortal(<div className="relative w-0 self-start">{legend}</div>, headerSlot)}
    <div
      className="relative min-h-0 w-full flex-1 select-none"
      style={{ cursor: "crosshair" }}
      data-lesson-target="time-range"
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
      onDoubleClick={handleDoubleClick}
    >
      <ResponsiveLine
        data={chartData}
        // Path morphing between different point counts (zoom in/out) leaves
        // stale, misplaced lines, so changes render immediately.
        animate={false}
        colors={(d) => (d as ColoredSeries).color ?? "#888"}
        margin={CHART_MARGIN}
        xScale={{ type: "linear", min: zoomRange?.lo ?? 0, max: zoomRange?.hi ?? totalSec, nice: false }}
        yScale={{ type: "linear", min: 0, stacked: false }}
        axisBottom={{
          tickSize: 5,
          tickPadding: 5,
          format: (v) => `${v}s`,
          tickValues: 8,
        }}
        axisLeft={{
          tickSize: 5,
          tickPadding: 5,
          format: (v) =>
            Number(v) >= 1000 ? `${(Number(v) / 1000).toFixed(0)}k` : String(v),
          tickValues: 5,
        }}
        enablePoints={false}
        enableGridX={false}
        curve="monotoneX"
        theme={{
          background: "transparent",
          text: { fill: "#a1a1aa" },
          grid: { line: { stroke: "rgba(255,255,255,0.06)" } },
          axis: {
            ticks: { text: { fill: "#a1a1aa", fontSize: 11 } },
          },
          crosshair: { line: { stroke: "#71717a" } },
        }}
        enableCrosshair={false}
        enableSlices={false}
        layers={[
          durabilityLayer,
          "grid",
          phaseAnnotationLayer,
          "axes",
          overlayLayer,
          "lines",
          deathAnnotationLayer,
        ]}
      />

      <TimelineHoverOverlay hover={dragActive ? null : timelineHover} margin={CHART_MARGIN} />

      {!legendInHeader && legend}

      {/* Hint when time range is active */}
      {trEnabled && (
        <button
          type="button"
          onClick={() => timeRange?.reset()}
          className="absolute top-1 left-14 rounded border border-red-500/30 bg-red-950/40 px-1.5 py-0.5 text-[10px] font-semibold text-red-400 hover:border-red-400/50 hover:bg-red-950/60 hover:text-red-300 cursor-pointer select-none transition-colors"
        >
          Reset Selection
        </button>
      )}
    </div>
    {committedZoom && timeRange && (
      <TimelineOverview
        series={visibleData}
        totalSec={totalSec}
        range={committedZoom}
        onPreview={setPreviewZoom}
        onCommit={(r) => timeRange.setRange(r.lo * 1000, r.hi * 1000)}
        marginLeft={CHART_MARGIN.left}
        marginRight={CHART_MARGIN.right}
      />
    )}
    </div>
  );
}
