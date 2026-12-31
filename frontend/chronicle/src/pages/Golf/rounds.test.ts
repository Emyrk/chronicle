import { describe, expect, it } from "vitest";
import {
  replayPath,
  replayTarget,
  progress,
  version,
  type Shot,
} from "./rounds";

const shot: Shot = {
  club: "Driver",
  power: 98,
  aim: 1.5,
  loft: 17,
  result: "ready",
  end: [120, 8, -110],
};

describe("ranked scorecard recovery", () => {
  it("restores only finished holes and counts penalties", () => {
    const sunk = { ...shot, result: "sunk" } as const;
    expect(
      progress({
        course: version,
        holes: [[sunk], [{ ...shot, result: "lava" }, shot, sunk], [shot]],
      }),
    ).toEqual([1, 4]);
  });

  it("caps the score when a penalty takes a hole over ten", () => {
    expect(
      progress({
        course: version,
        holes: [[...Array(9).fill(shot), { ...shot, result: "lost" }]],
      }),
    ).toEqual([10]);
  });
});

describe("replay links", () => {
  const log = {
    course: version,
    holes: [[shot], [{ ...shot, result: "lava" as const }, shot]],
  };
  it("uses one-based holes and actual swings, including after penalties", () => {
    expect(replayPath("id")).toBe("/golf/view/id");
    expect(replayPath("id", 2)).toBe("/golf/view/id?hole=2");
    expect(replayPath("id", 2, 2)).toBe("/golf/view/id?hole=2&stroke=2");
    expect(replayTarget(new URLSearchParams(), log)).toEqual({
      hole: 0,
      stroke: 0,
    });
    expect(replayTarget(new URLSearchParams("hole=2&stroke=2"), log)).toEqual({
      hole: 1,
      stroke: 1,
    });
  });
  it.each([
    "hole=0",
    "hole=1&stroke=0",
    "hole=1&stroke=2",
    "hole=2&stroke=3",
    "hole=3",
    "stroke=1",
    "hole=2&hole=1",
    "hole=1.1",
    "hole=1&stroke=1x",
  ])("rejects an invalid target %s", (search) => {
    expect(replayTarget(new URLSearchParams(search), log)).toBeNull();
  });
});
