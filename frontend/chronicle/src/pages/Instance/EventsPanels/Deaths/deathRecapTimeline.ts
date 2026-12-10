import {
  applyRelativeHealthMessage,
  compareRelativeHealthMessages,
  createRelativeHealthState,
} from "@/components/ui/RelativeHealthBar/relativeHealth";
import { relativeHealthMessagesForEvents } from "../IncomingEvents/incomingEventsTimeline";
import { stackWidthPx } from "../RotationTimeline/railClusters";
import type { DeathRecapEntry } from "./deaths.processor";

export type RecapEventKind = "damage" | "heal" | "absorbed" | "resource_change" | "aura_cast";

export const RECAP_EVENT_KINDS: { kind: RecapEventKind; label: string }[] = [
  { kind: "damage", label: "Damage" },
  { kind: "heal", label: "Healing" },
  { kind: "absorbed", label: "Absorbs" },
  { kind: "resource_change", label: "Energize" },
  { kind: "aura_cast", label: "Casts" },
];

export interface RecapRow extends DeathRecapEntry {
  type: RecapEventKind;
  /** Milliseconds relative to the death (negative before it). */
  relativeMilli: number;
  key: string;
}

/** Recap rows inside the window, oldest first, without health samples. */
export function recapRows(recap: DeathRecapEntry[], deathOffsetMilli: number, windowMilli: number): RecapRow[] {
  const cutoff = deathOffsetMilli - windowMilli;
  return recap
    .filter((entry): entry is DeathRecapEntry & { type: RecapEventKind } =>
      entry.type !== "unit_resources"
      && entry.offsetMilli >= cutoff
      && entry.offsetMilli <= deathOffsetMilli)
    .map((entry) => ({
      ...entry,
      relativeMilli: entry.offsetMilli - deathOffsetMilli,
      key: `${entry.eventIndex}:${entry.offsetMilli}:${entry.type}`,
    }))
    .sort((a, b) => a.offsetMilli - b.offsetMilli || a.eventIndex - b.eventIndex);
}

export interface HealthPoint {
  relativeMilli: number;
  health: number;
}

export interface HealthSeries {
  points: HealthPoint[];
  /** True when the series is anchored on sampled HP rather than net change from zero. */
  actual: boolean;
  minimum: number;
  maximum: number;
}

/**
 * Health after each event in the window. With a unit-resources sample the
 * values are real HP; otherwise they are net change from the window start.
 *
 * One pass over the events: a health sample replaces everything before it, so
 * replaying from the last sample at or before the window start gives the same
 * value at every point as recomputing from that point's own latest sample.
 */
export function healthSeries(recap: DeathRecapEntry[], deathOffsetMilli: number, windowMilli: number): HealthSeries {
  const cutoff = deathOffsetMilli - windowMilli;
  let latestSampleBeforeWindow = -Infinity;
  for (const entry of recap) {
    if (entry.type === "unit_resources" && entry.offsetMilli <= cutoff) {
      latestSampleBeforeWindow = Math.max(latestSampleBeforeWindow, entry.offsetMilli);
    }
  }
  const startOffset = Number.isFinite(latestSampleBeforeWindow) ? latestSampleBeforeWindow : cutoff;
  const messages = relativeHealthMessagesForEvents(
    recap.filter((entry) => entry.offsetMilli >= startOffset && entry.offsetMilli <= deathOffsetMilli),
  ).sort(compareRelativeHealthMessages);

  const times = new Set<number>([-windowMilli, 0]);
  for (const entry of recap) {
    if (entry.offsetMilli >= cutoff && entry.offsetMilli <= deathOffsetMilli) {
      times.add(entry.offsetMilli - deathOffsetMilli);
    }
  }

  const state = createRelativeHealthState();
  const points: HealthPoint[] = [];
  let actual = false;
  let next = 0;
  let minimum = 0;
  let maximum = 0;
  for (const relativeMilli of Array.from(times).sort((x, y) => x - y)) {
    while (next < messages.length && messages[next].timestamp <= deathOffsetMilli + relativeMilli) {
      applyRelativeHealthMessage(state, messages[next++]);
    }
    actual ||= state.actualHealth === true;
    points.push({ relativeMilli, health: state.current });
    minimum = Math.min(minimum, state.current);
    maximum = Math.max(maximum, state.current);
  }

  if (actual) minimum = 0;
  if (maximum === minimum) maximum = minimum + 1;
  return { points, actual, minimum, maximum };
}

/** Index of the last row at or before the cursor, or -1. */
export function lastRowAtOrBefore(rows: RecapRow[], cursorMilli: number): number {
  let index = -1;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].relativeMilli > cursorMilli) break;
    index = i;
  }
  return index;
}

/** Health moved by a row: damage taken, effective healing, absorbed or energized. Casts move none. */
export function rowMagnitude(row: RecapRow): number {
  if (row.type === "heal") return Math.max(0, row.amount - (row.overheal ?? 0));
  if (row.type === "aura_cast") return 0;
  return Math.max(0, row.amount);
}

/**
 * Icon size scaled by magnitude against the window's largest event. The square
 * root keeps small events readable next to big ones.
 */
export function iconSizeForMagnitude(magnitude: number, maxMagnitude: number, minPx: number, maxPx: number): number {
  if (maxMagnitude <= 0 || magnitude <= 0) return minPx;
  return Math.round(minPx + (maxPx - minPx) * Math.sqrt(Math.min(1, magnitude / maxMagnitude)));
}

/**
 * The zoomed span of the spell timeline: zoomMilli wide, centred on the
 * playhead (or ending at death without one), kept inside the window.
 */
export function zoomRange(
  cursorMilli: number | null,
  zoomMilli: number,
  windowMilli: number,
): { startMilli: number; spanMilli: number } {
  const spanMilli = Math.min(zoomMilli, windowMilli);
  const centre = cursorMilli ?? 0;
  const startMilli = Math.max(-windowMilli, Math.min(-spanMilli, centre - spanMilli / 2));
  return { startMilli, spanMilli };
}

export interface TimelineTick {
  milli: number;
  /** Whole seconds; labelled. */
  major: boolean;
}

/** Minor tick spacings to try, finest first. */
const MINOR_TICK_STEPS = [100, 250, 500];
const MIN_TICK_GAP_PX = 6;

/**
 * Ruler ticks for a span: a major tick every second and the finest minor
 * spacing that keeps ticks at least MIN_TICK_GAP_PX apart.
 */
export function timelineTicks(startMilli: number, spanMilli: number, widthPx: number): TimelineTick[] {
  if (spanMilli <= 0 || widthPx <= 0) return [];
  const pxPerMilli = widthPx / spanMilli;
  const minor = MINOR_TICK_STEPS.find((step) => step * pxPerMilli >= MIN_TICK_GAP_PX) ?? 1000;
  const ticks: TimelineTick[] = [];
  for (let milli = Math.ceil(startMilli / minor) * minor; milli <= startMilli + spanMilli; milli += minor) {
    ticks.push({ milli, major: milli % 1000 === 0 });
  }
  return ticks;
}

export interface TimelineCluster {
  /** Rows in time order. */
  rows: RecapRow[];
  startMilli: number;
  endMilli: number;
}

/**
 * Groups rows whose icons would overlap into one stacked cluster, as the
 * player timeline's rail does. rows must be oldest first.
 */
export function clusterTimelineRows(rows: RecapRow[], windowMilli: number, widthPx: number, iconPx: number): TimelineCluster[] {
  const pxPerMilli = widthPx / Math.max(windowMilli, 1);
  const clusters: TimelineCluster[] = [];
  for (const row of rows) {
    const last = clusters[clusters.length - 1];
    if (last && (row.relativeMilli - last.startMilli) * pxPerMilli < stackWidthPx(last.rows.length + 1, iconPx)) {
      last.rows.push(row);
      last.endMilli = row.relativeMilli;
      continue;
    }
    clusters.push({ rows: [row], startMilli: row.relativeMilli, endMilli: row.relativeMilli });
  }
  return clusters;
}

/**
 * Get school color for styling
 */
export function getSchoolColor(school: number): string {
  const colors: Record<number, string> = {
    2: "text-amber-200",      // Physical
    3: "text-yellow-300",     // Holy
    4: "text-orange-500",     // Fire
    5: "text-green-400",      // Nature
    6: "text-cyan-400",       // Frost
    7: "text-purple-400",     // Shadow
    8: "text-blue-400",       // Arcane
  };
  return colors[school] || "text-muted-foreground";
}

/**
 * Window totals per event kind: damage taken, effective healing, energize and
 * absorbs. Absorbs count each absorbed hit once, whether it was logged on the
 * damage event or as its own absorb event.
 */
export function recapTotals(rows: RecapRow[]): Partial<Record<RecapEventKind, number>> {
  const totals: Partial<Record<RecapEventKind, number>> = {};
  const add = (kind: RecapEventKind, amount: number) => { totals[kind] = (totals[kind] ?? 0) + amount; };
  const attachedAbsorbs = new Set(
    rows.filter((row) => row.type === "damage" && row.absorbed).map((row) => `${row.eventIndex}:${row.offsetMilli}`),
  );
  for (const row of rows) {
    if (row.type === "damage") {
      add("damage", row.amount);
      if (row.absorbed) add("absorbed", row.absorbed);
    } else if (row.type === "heal") {
      add("heal", Math.max(0, row.amount - (row.overheal ?? 0)));
    } else if (row.type === "resource_change") {
      add("resource_change", Math.max(0, row.amount));
    } else if (row.type === "absorbed" && !attachedAbsorbs.has(`${row.eventIndex}:${row.offsetMilli}`)) {
      add("absorbed", row.amount);
    }
  }
  return totals;
}
