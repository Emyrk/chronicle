import { describe, expect, it, vi } from "vitest";
import { unitFloorPlacement } from "./unitFloorPlacement";

import { floorTrackAt, type FloorTrack } from "./walkableFloors";

const gapTrack: FloorTrack = {
  ms: new Float64Array([0, 1000, 2000]), x: new Float64Array([0, 1, 2]), z: new Float64Array([0, 0, 0]),
  y: new Float64Array([411, NaN, 412]),
};

// The ordinary lookup intentionally borrows an endpoint across a gap. Reviewed
// support must preserve that gap rather than silently borrowing the next floor.
describe("strict floor-track lookup", () => {
  it("keeps missing steps and intervals unknown without hiding supported exact endpoints", () => {
    expect(floorTrackAt(gapTrack, 0, 0, 0, 0.1, true)).toBe(411);
    expect(floorTrackAt(gapTrack, 500, 0.5, 0, 0.1, true)).toBeNull();
    expect(floorTrackAt(gapTrack, 1000, 1, 0, 0.1, true)).toBeNull();
    expect(floorTrackAt(gapTrack, 1500, 1.5, 0, 0.1, true)).toBeNull();
    expect(floorTrackAt(gapTrack, 2000, 2, 0, 0.1, true)).toBe(412);
  });

  it("does not change ordinary best-effort lookups", () => {
    expect(floorTrackAt(gapTrack, 500, 0.5, 0, 0.1)).toBe(411);
    expect(floorTrackAt(gapTrack, 1500, 1.5, 0, 0.1)).toBe(412);
  });
});

describe("conservative scoped support", () => {
  it("does not replace a gap or unfinished track with unrelated geometry or zero", () => {
    const fallback = vi.fn(() => 342);
    expect(unitFloorPlacement(null, true, fallback)).toBeNull();
    expect(unitFloorPlacement(NaN, true, fallback)).toBeNull();
    expect(fallback).not.toHaveBeenCalled();
  });

  it("resumes actual support after a gap, without holding the last height", () => {
    const fallback = vi.fn(() => 451);
    expect([411.3, null, 412.1].map((floor) => unitFloorPlacement(floor, true, fallback)))
      .toEqual([411.3, null, 412.1]);
    expect(fallback).not.toHaveBeenCalled();
  });

  it("retains ordinary floor probing outside the scoped correction", () => {
    const fallback = vi.fn(() => 342);
    expect(unitFloorPlacement(null, false, fallback)).toBe(342);
    expect(unitFloorPlacement(411.3, false, fallback)).toBe(411.3);
    expect(fallback).toHaveBeenCalledTimes(1);
  });
});
