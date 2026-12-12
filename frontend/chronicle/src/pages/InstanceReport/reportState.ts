/** Independent report URL contract. No workspace panel or layout state is used. */
export const REPORT_METRICS = ["summary", "damage", "healing", "damage-taken", "deaths"] as const;
export type ReportMetric = typeof REPORT_METRICS[number];
export interface ReportInterval {
  /** Milliseconds from the first selected encounter's start, including gaps. */
  startMs: number;
  endMs: number;
}
export interface ReportState {
  metric: ReportMetric;
  /** Empty means all encounters. IDs are stable identifiers, never array indices. */
  encounterIds: readonly string[];
  actorGuid: string | null;
  targetGuid: string | null;
  /** Exact spell name key, not a spell ID. */
  ability: string | null;
  interval: ReportInterval | null;
  deathId: string | null;
}
export const DEFAULT_REPORT_STATE: Readonly<ReportState> = Object.freeze({
  metric: "summary",
  encounterIds: Object.freeze([]),
  actorGuid: null,
  targetGuid: null,
  ability: null,
  interval: null,
  deathId: null,
});

export type ReportAction =
  | { type: "metric"; metric: ReportMetric }
  | { type: "encounters"; encounterIds: readonly string[] }
  | { type: "actor"; actorGuid: string | null }
  | { type: "target"; targetGuid: string | null }
  | { type: "ability"; ability: string | null }
  | { type: "interval"; interval: ReportInterval | null }
  | { type: "death"; deathId: string | null };

const keys = ["metric", "encounter", "actor", "target", "ability", "start", "end", "death"] as const;
const nonempty = (value: string | null): string | null => value?.trim() ? value : null;

function canonicalize(state: ReportState): ReportState {
  const metric = REPORT_METRICS.includes(state.metric) ? state.metric : "summary";
  const breakdown = metric !== "summary" && metric !== "deaths";
  const interval = state.interval;
  return {
    metric,
    encounterIds: [...new Set(state.encounterIds.filter(id => nonempty(id) !== null))].sort(),
    actorGuid: nonempty(state.actorGuid),
    targetGuid: breakdown ? nonempty(state.targetGuid) : null,
    ability: breakdown ? nonempty(state.ability) : null,
    interval: interval && Number.isFinite(interval.startMs) && Number.isFinite(interval.endMs)
      && interval.startMs >= 0 && interval.endMs > interval.startMs
      ? { startMs: interval.startMs, endMs: interval.endMs } : null,
    deathId: metric === "deaths" ? nonempty(state.deathId) : null,
  };
}

function milliseconds(raw: string | null): number {
  // Reject empty strings, hexadecimal, Infinity and partially parsed numbers.
  return raw !== null && /^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(raw) ? Number(raw) : NaN;
}

/** Repeated encounter keys avoid delimiter escaping and retain opaque IDs verbatim. */
export function parseReportState(params: URLSearchParams): ReportState {
  return canonicalize({
    metric: params.get("metric") as ReportMetric,
    encounterIds: params.getAll("encounter"),
    actorGuid: params.get("actor"),
    targetGuid: params.get("target"),
    ability: params.get("ability"),
    interval: { startMs: milliseconds(params.get("start")), endMs: milliseconds(params.get("end")) },
    deathId: params.get("death"),
  });
}

/** Returns a fresh query, retaining unrelated entries (including repeated entries). */
export function serializeReportState(state: ReportState, existingParams = new URLSearchParams()): URLSearchParams {
  const result = new URLSearchParams(existingParams);
  const value = canonicalize(state);
  keys.forEach(key => result.delete(key));
  if (value.metric !== "summary") result.set("metric", value.metric);
  value.encounterIds.forEach(id => result.append("encounter", id));
  if (value.actorGuid) result.set("actor", value.actorGuid);
  if (value.targetGuid) result.set("target", value.targetGuid);
  if (value.ability) result.set("ability", value.ability);
  if (value.interval) {
    result.set("start", String(value.interval.startMs));
    result.set("end", String(value.interval.endMs));
  }
  if (value.deathId) result.set("death", value.deathId);
  return result;
}

/**
 * Actor and time are meaningful across metrics. Spell/target semantics are not
 * (especially source vs victim for damage taken), so changing metric clears them.
 * Encounter changes retain actor but discard encounter-local time and death IDs.
 * Parse URLs directly on back/forward: transitions are only for user actions.
 */
export function transitionReportState(state: ReportState, action: ReportAction): ReportState {
  const current = canonicalize(state);
  switch (action.type) {
    case "metric":
      return canonicalize(action.metric === current.metric ? current : {
        ...current, metric: action.metric, ability: null, targetGuid: null, deathId: null,
      });
    case "encounters": {
      const next = canonicalize({ ...current, encounterIds: action.encounterIds });
      return JSON.stringify(next.encounterIds) === JSON.stringify(current.encounterIds)
        ? next : { ...next, interval: null, deathId: null };
    }
    case "actor":
      return canonicalize(action.actorGuid === current.actorGuid ? current : {
        ...current, actorGuid: action.actorGuid, ability: null, targetGuid: null, deathId: null,
      });
    case "target": return canonicalize({ ...current, targetGuid: action.targetGuid });
    case "ability": return canonicalize(action.ability === current.ability ? current : {
      ...current, ability: action.ability, targetGuid: null,
    });
    case "interval": return canonicalize({ ...current, interval: action.interval, deathId: null });
    case "death": return canonicalize({ ...current, deathId: action.deathId });
  }
}
