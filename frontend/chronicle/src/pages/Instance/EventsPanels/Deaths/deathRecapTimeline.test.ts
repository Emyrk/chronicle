import { describe, expect, it } from "vitest";
import type { DeathRecapEntry } from "./deaths.processor";
import { healthSeries, lastRowAtOrBefore, layoutTimelineIcons, recapRows, recapTotals } from "./deathRecapTimeline";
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

  it("drops overlapping icons into the next lane", () => {
    const rows = recapRows([
      entry(20_000, "damage", 1),
      entry(20_010, "damage", 1),
      entry(25_000, "damage", 1),
    ], DEATH, 10_000);
    const icons = layoutTimelineIcons(rows, 10_000, 1000, 20, 3);
    expect(icons.map((icon) => icon.lane)).toEqual([0, 1, 0]);
  });
});
