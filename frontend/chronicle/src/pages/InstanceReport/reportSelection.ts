import type { Encounter } from "../Instance/InstancePage";
import type { ReportState } from "./reportState";

/** A single wall-clock axis shared by worker offsets, graph bins, and table rates. */
export function resolveReportSelection(encounters: readonly Encounter[], state: ReportState) {
  const requested = new Set(state.encounterIds);
  const selected = encounters.filter(encounter => !requested.size || requested.has(encounter.id));
  const times = selected.map(encounter => ({ start: Date.parse(encounter.start_time), end: Date.parse(encounter.end_time) }))
    .filter(time => Number.isFinite(time.start) && Number.isFinite(time.end) && time.end >= time.start);
  const startMs = times.length ? Math.min(...times.map(time => time.start)) : 0;
  const endMs = times.length ? Math.max(...times.map(time => time.end)) : 0;
  const durationMs = Math.max(0, endMs - startMs);
  const rangeStartMs = state.interval?.startMs ?? 0;
  const rangeEndMs = Math.min(state.interval?.endMs ?? durationMs, durationMs);
  return {
    encounterIds: selected.map(encounter => encounter.id),
    encounters: selected,
    startMs,
    durationMs,
    rangeStartMs,
    rangeEndMs,
    rateDurationMs: Math.max(0, rangeEndMs - rangeStartMs),
    invalidEncounterIds: state.encounterIds.filter(id => !encounters.some(encounter => encounter.id === id)),
    intervalOutOfBounds: state.interval !== null && (state.interval.startMs >= durationMs || state.interval.endMs > durationMs),
    // Keep charts bounded while retaining useful detail in short fights.
    binMs: Math.max(1000, Math.ceil(durationMs / 300 / 1000) * 1000),
  };
}
