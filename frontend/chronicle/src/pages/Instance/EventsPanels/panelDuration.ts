import type { Encounter, EncounterRankingWindow } from "../InstancePage";
import type { PanelFilter } from "./processors/filters";

export interface PanelTimeRange {
  enabled: boolean;
  startOffsetMs: number | null;
  endOffsetMs: number | null;
  totalDurationMs: number;
}

function parseTimeRange(
  filter: PanelFilter,
  controller: PanelTimeRange | null,
): { startMs: number | null; endMs: number | null; totalDurationMs: number } | null {
  if (filter.type !== "time_range" || filter.negate) return null;

  const value = Array.isArray(filter.value) ? (filter.value[0] ?? "") : filter.value;
  if (value === "controller") {
    if (
      !controller?.enabled ||
      (controller.startOffsetMs == null && controller.endOffsetMs == null)
    ) {
      return null;
    }
    return {
      startMs: controller.startOffsetMs,
      endMs: controller.endOffsetMs,
      totalDurationMs: controller.totalDurationMs,
    };
  }

  const [startValue, endValue] = value.split(",");
  const startMs = startValue === "" ? null : Number(startValue);
  const endMs = endValue === "" ? null : Number(endValue);
  if (
    (startMs == null || !Number.isFinite(startMs)) &&
    (endMs == null || !Number.isFinite(endMs))
  ) {
    return null;
  }

  return {
    startMs: startMs != null && Number.isFinite(startMs) ? startMs : null,
    endMs: endMs != null && Number.isFinite(endMs) ? endMs : null,
    totalDurationMs: controller?.totalDurationMs ?? 0,
  };
}

export function partialRankingWindow(encounter: Encounter) {
  const window = encounter.ranking_window;
  if (!window) return;
  const duration = Date.parse(encounter.end_time) - Date.parse(encounter.start_time);
  const start = Math.max(0, window.start_offset_ms);
  const end = Math.min(duration, window.end_offset_ms);
  if (end > start && (start > 0 || end < duration)) {
    return { start_offset_ms: start, end_offset_ms: end };
  }
}

// Worker damage offsets are encounter-local. Time filters instead use elapsed
// time from the earliest selected encounter, including gaps between pulls.
export function rankedSelection(encounters: readonly Encounter[], ids: readonly string[]) {
  const selected = new Set(ids);
  const fights = encounters.filter(e => selected.has(e.id));
  const base = Math.min(...fights.map(e => Date.parse(e.start_time)));
  const windows: Record<string, EncounterRankingWindow> = {};
  const intervals = fights.map(e => {
    const offset = Date.parse(e.start_time) - base;
    const window = partialRankingWindow(e);
    if (window) windows[e.id] = window;
    return {
      startMs: offset + (window?.start_offset_ms ?? 0),
      endMs: window ? offset + window.end_offset_ms : Date.parse(e.end_time) - base,
    };
  });
  return Object.keys(windows).length ? { windows, intervals } : null;
}

/**
 * Return the duration selected by an active Time Range filter.
 *
 * Controller-backed filters use the shared Time Range selection. Direct filters
 * use their own bounds. A minimum of 1 ms keeps per-second calculations finite
 * for a zero-width selection.
 */
export function getTimeRangeDurationMs(
  filters: PanelFilter[],
  controller: PanelTimeRange | null,
  fullDurationMs: number,
  intervals?: readonly { startMs: number; endMs: number }[],
  elapsedMs = Infinity,
): number | null {
  if (intervals) {
    let start = 0;
    let end = elapsedMs;
    for (const filter of filters) {
      const range = parseTimeRange(filter, controller);
      if (!range) continue;
      start = Math.max(start, range.startMs ?? 0);
      end = Math.min(end, range.endMs ?? Infinity);
    }
    return Math.max(1, intervals.reduce((sum, { startMs, endMs }) =>
      sum + Math.max(0, Math.min(end, endMs) - Math.max(start, startMs)), 0));
  }

  for (const filter of filters) {
    const range = parseTimeRange(filter, controller);
    if (!range) continue;

    const totalDurationMs = range.totalDurationMs > 0
      ? Math.min(range.totalDurationMs, fullDurationMs)
      : fullDurationMs;
    const startMs = Math.max(0, Math.min(range.startMs ?? 0, totalDurationMs));
    const endMs = Math.max(startMs, Math.min(range.endMs ?? totalDurationMs, totalDurationMs));
    return Math.max(endMs - startMs, 1);
  }

  return null;
}
