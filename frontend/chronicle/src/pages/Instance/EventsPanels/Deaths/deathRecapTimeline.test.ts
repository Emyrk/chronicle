import { describe, expect, it } from "vitest";
import type { DeathRecapEntry } from "./deaths.processor";
import { clusterTimelineRows, healthSeries, iconSizeForMagnitude, lastRowAtOrBefore, recapRows, recapTotals, rowMagnitude, timelineTicks, zoomRange } from "./deathRecapTimeline";
import { calculateRelativeHealth } from "@/components/ui/RelativeHealthBar/relativeHealth";
import { relativeHealthMessagesAtCursor } from "../IncomingEvents/incomingEventsTimeline";

function entry(offsetMilli: number, type: DeathRecapEntry["type"], amount: number, extra: Partial<DeathRecapEntry> = {}): DeathRecapEntry {
  return {
    offsetMilli,
    eventIndex: offsetMilli,
    sourceName: "Hit",
    casterName: "Boss",
    casterID: "boss",
    targetName: "Tank",
    targetID: "tank",
    targetClass: "WARRIOR",
    amount,
    school: 2,
    hitType: 0,
    spellId: null,
    type,
    casterClass: null,
    ...extra,
  };
}

const DEATH = 30_000;

describe("recapRows", () => {
  it("keeps events inside the window, oldest first, without health samples", () => {
    const rows = recapRows([
      entry(29_000, "damage", 5),
      entry(5_000, "damage", 1),
      entry(25_000, "heal", 3),
      entry(26_000, "unit_resources", 100, { currentHealth: 100, maximumHealth: 100 }),
    ], DEATH, 10_000);

    expect(rows.map((row) => [row.relativeMilli, row.type])).toEqual([
      [-5_000, "heal"],
      [-1_000, "damage"],
    ]);
  });
});

describe("healthSeries", () => {
  it("tracks net change when no health sample exists", () => {
    const series = healthSeries([
      entry(22_000, "damage", 100),
      entry(25_000, "heal", 40),
      entry(29_000, "damage", 200),
    ], DEATH, 10_000);

    expect(series.actual).toBe(false);
    expect(series.points.map((point) => [point.relativeMilli, point.health])).toEqual([
      [-10_000, 0],
      [-8_000, -100],
      [-5_000, -60],
      [-1_000, -260],
      [0, -260],
    ]);
  });

  it("uses real HP once a health sample anchors it", () => {
    const series = healthSeries([
      entry(21_000, "unit_resources", 1000, { currentHealth: 1000, maximumHealth: 1000 }),
      entry(29_000, "damage", 1000),
    ], DEATH, 10_000);

    expect(series.actual).toBe(true);
    expect(series.minimum).toBe(0);
    expect(series.points.at(-1)?.health).toBe(0);
  });
});

describe("healthSeries single pass", () => {
  it("matches recomputing health at every point", () => {
    const recap = [
      entry(15_000, "unit_resources", 0, { currentHealth: 4_000, maximumHealth: 5_000 }),
      entry(19_000, "damage", 700),
      entry(21_000, "heal", 1_500, { overheal: 400 }),
      entry(22_000, "damage", 900, { absorbed: 100 }),
      { ...entry(22_000, "absorbed", 100), eventIndex: 22_000 },
      entry(24_000, "unit_resources", 0, { currentHealth: 2_500, maximumHealth: 5_000 }),
      entry(25_000, "damage", 1_200),
      entry(27_000, "heal", 3_000),
      entry(29_500, "damage", 6_000),
    ];
    const series = healthSeries(recap, DEATH, 10_000);
    const recomputed = series.points.map((point) => calculateRelativeHealth(
      relativeHealthMessagesAtCursor(recap, DEATH, 10_000, point.relativeMilli),
    ).current);

    expect(series.actual).toBe(true);
    expect(series.points.map((point) => point.health)).toEqual(recomputed);
  });
});

describe("recapTotals", () => {
  it("sums damage, effective healing and each absorb once", () => {
    const totals = recapTotals(recapRows([
      entry(21_000, "damage", 500, { absorbed: 200 }),
      // The same absorb logged as its own event is not counted twice.
      { ...entry(21_000, "absorbed", 200), eventIndex: 21_000 },
      entry(22_000, "absorbed", 300),
      entry(23_000, "heal", 400, { overheal: 150 }),
      entry(24_000, "damage", 100),
    ], DEATH, 10_000));

    expect(totals).toEqual({ damage: 600, absorbed: 500, heal: 250 });
  });
});

describe("timeline helpers", () => {
  it("finds the last row at the playhead", () => {
    const rows = recapRows([entry(22_000, "damage", 1), entry(26_000, "damage", 1)], DEATH, 10_000);
    expect(lastRowAtOrBefore(rows, -9_000)).toBe(-1);
    expect(lastRowAtOrBefore(rows, -4_000)).toBe(1);
  });

  it("stacks icons that would overlap into one cluster", () => {
    const rows = recapRows([
      entry(20_000, "damage", 1),
      entry(20_010, "damage", 1),
      entry(25_000, "damage", 1),
    ], DEATH, 10_000);
    const clusters = clusterTimelineRows(rows, 10_000, 1000, 20);
    expect(clusters.map((cluster) => cluster.rows.length)).toEqual([2, 1]);
    expect(clusters[0]).toMatchObject({ startMilli: -10_000, endMilli: -9_990 });
  });

  it("centres the zoom on the playhead and keeps it inside the window", () => {
    expect(zoomRange(null, 5_000, 30_000)).toEqual({ startMilli: -5_000, spanMilli: 5_000 });
    expect(zoomRange(-10_000, 5_000, 30_000)).toEqual({ startMilli: -12_500, spanMilli: 5_000 });
    expect(zoomRange(-29_000, 5_000, 30_000)).toEqual({ startMilli: -30_000, spanMilli: 5_000 });
    expect(zoomRange(-1_000, 5_000, 30_000)).toEqual({ startMilli: -5_000, spanMilli: 5_000 });
    expect(zoomRange(-3_000, 10_000, 8_000)).toEqual({ startMilli: -8_000, spanMilli: 8_000 });
  });

  it("ticks every 100ms when there is room, coarser when not", () => {
    const fine = timelineTicks(-2_000, 1_000, 500);
    expect(fine).toHaveLength(11);
    expect(fine.filter((tick) => tick.major).map((tick) => tick.milli)).toEqual([-2_000, -1_000]);
    // 10s across 400px: 100ms is 4px, so 250ms (10px) is used.
    const coarse = timelineTicks(-10_000, 10_000, 400);
    expect(coarse[1].milli - coarse[0].milli).toBe(250);
  });

  it("scales icons by magnitude", () => {
    expect(iconSizeForMagnitude(0, 1000, 16, 30)).toBe(16);
    expect(iconSizeForMagnitude(1000, 1000, 16, 30)).toBe(30);
    expect(iconSizeForMagnitude(250, 1000, 16, 30)).toBe(23);
  });

  it("measures effective healing and ignores casts", () => {
    const [heal, cast] = recapRows([
      entry(21_000, "heal", 500, { overheal: 200 }),
      entry(22_000, "aura_cast", 0),
    ], DEATH, 10_000);
    expect(rowMagnitude(heal)).toBe(300);
    expect(rowMagnitude(cast)).toBe(0);
  });
});
