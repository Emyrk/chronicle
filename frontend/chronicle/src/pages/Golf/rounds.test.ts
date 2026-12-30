import { describe, expect, it } from "vitest";
import { progress, version, type Shot } from "./rounds";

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
