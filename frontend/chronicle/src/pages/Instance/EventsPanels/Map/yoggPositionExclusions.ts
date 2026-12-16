import type { MapPositionSample } from "./map.processor";

export interface YoggRealmTransition { ms: number; active: boolean }
/** Open interval: measured endpoints remain visible; absent endpoints fail closed. */
export interface PositionExclusion { start: number; end: number }
export const YOGG_CALIBRATION_ID = "chromie-ulduar-yogg-v1";

/** No inferred teleport times: expand logged Illusion Room intervals to measured boundaries. */
export function yoggPositionExclusions(positions: readonly MapPositionSample[], transitions: readonly YoggRealmTransition[]): PositionExclusion[] {
  const ordered = [...transitions].sort((a, b) => a.ms - b.ms || Number(b.active) - Number(a.active));
  const intervals: PositionExclusion[] = [];
  let open: number | undefined;
  let previous: YoggRealmTransition | undefined;
  for (const event of ordered) {
    if (previous?.ms === event.ms && previous.active === event.active) continue;
    if (!event.active && previous && !previous.active) continue;
    previous = event;
    if (event.active) open ??= event.ms; // Refreshes never move entry forward.
    else {
      intervals.push({ start: open ?? -Infinity, end: event.ms });
      open = undefined;
    }
  }
  if (open !== undefined) intervals.push({ start: open, end: Infinity });
  const expanded = intervals.map(interval => {
    let start = -Infinity;
    let end = Infinity;
    for (const sample of positions) {
      // Sidekick marks recorded addon positions synthetic too. This flag cannot
      // distinguish observations from cached encounter-start snapshots. Use the
      // recorded stream endpoints, never interpolated replay/solver positions;
      // an endpoint can conservatively retain a cached position's timestamp.
      if (sample.timestampMs <= interval.start) start = Math.max(start, sample.timestampMs);
      if (sample.timestampMs >= interval.end) end = Math.min(end, sample.timestampMs);
    }
    return { start, end };
  });
  const merged: PositionExclusion[] = [];
  for (const interval of expanded) {
    const last = merged.at(-1);
    if (last && interval.start < last.end) last.end = Math.max(last.end, interval.end);
    else merged.push(interval);
  }
  return merged;
}

/** The contiguous measured segment containing ms; shared by markers, smoothing and trails. */
export function positionSegmentAt(positions: MapPositionSample[], exclusions: readonly PositionExclusion[], ms: number): MapPositionSample[] | null {
  if (!exclusions.length) return positions;
  let start = -Infinity;
  let end = Infinity;
  for (const interval of exclusions) {
    if (ms > interval.start && ms < interval.end) return null;
    if (ms >= interval.end) start = Math.max(start, interval.end);
    if (ms <= interval.start) end = Math.min(end, interval.start);
  }
  return positions.filter(sample => sample.timestampMs >= start && sample.timestampMs <= end);
}
