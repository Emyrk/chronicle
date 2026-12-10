import {
  applyRelativeHealthMessage,
  compareRelativeHealthMessages,
  createRelativeHealthState,
} from "@/components/ui/RelativeHealthBar/relativeHealth";
import { relativeHealthMessagesForEvents } from "../IncomingEvents/incomingEventsTimeline";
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

export interface TimelineIcon {
  row: RecapRow;
  /** 0–1 position across the window. */
  position: number;
  lane: number;
}

/**
 * Places icons left to right, dropping each into the first lane where it does
 * not overlap the previous icon. Icons that fit nowhere stack in the last lane.
 */
export function layoutTimelineIcons(
  rows: RecapRow[],
  windowMilli: number,
  widthPx: number,
  iconPx: number,
  lanes: number,
): TimelineIcon[] {
  const laneEnds = new Array<number>(lanes).fill(-Infinity);
  return rows.map((row) => {
    const position = Math.max(0, Math.min(1, (row.relativeMilli + windowMilli) / windowMilli));
    const x = position * widthPx;
    let lane = laneEnds.findIndex((end) => x >= end);
    if (lane === -1) lane = lanes - 1;
    laneEnds[lane] = x + iconPx + 2;
    return { row, position, lane };
  });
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
