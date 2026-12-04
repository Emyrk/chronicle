import { describe, expect, it } from "vitest";
import { clipTimelinePoints } from "./timelineZoom";

const points = [0, 1, 2, 3, 4].map((x) => ({ x, y: x * 10 }));

describe("clipTimelinePoints", () => {
  it("keeps points inside the range", () => {
    expect(clipTimelinePoints(points, 1, 3)).toEqual([
      { x: 1, y: 10 },
      { x: 2, y: 20 },
      { x: 3, y: 30 },
    ]);
  });

  it("interpolates edges that fall between points", () => {
    expect(clipTimelinePoints(points, 1.5, 2.5)).toEqual([
      { x: 1.5, y: 15 },
      { x: 2, y: 20 },
      { x: 2.5, y: 25 },
    ]);
  });
});
