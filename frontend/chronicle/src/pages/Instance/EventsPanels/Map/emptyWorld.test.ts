import { describe, expect, it } from "vitest";
import { cachedEmptyWorld, emptyWorld } from "./emptyWorld";
import type { MapPositionSample } from "./map.processor";

const sample: MapPositionSample = { timestampMs: 0, x: 100, y: 200, z: 999, mapId: 10, floor: 1 };

describe("empty world coordinate frame", () => {
  it("fits only recorded positions from one map and one explicit floor", () => {
    const other = { ...sample, x: 120, y: 220 };
    const foreign = [{ ...sample, mapId: 11 }, { ...sample, floor: 2 }, { ...sample, floor: undefined }];
    const world = emptyWorld([[sample, other, ...foreign]], sample, false)!;
    expect(world.project(sample)).toEqual({ leftPercent: 90, topPercent: 90 });
    expect(world.project(other)).toEqual({ leftPercent: 10, topPercent: 10 });
    for (const position of foreign) expect(world.project(position)).toBeNull();
    expect(world.project({ ...sample, x: NaN })).toBeNull();
  });

  it("does not infer a floor for unknown-floor telemetry", () => {
    const unknown = { ...sample, floor: undefined };
    const world = emptyWorld([[unknown, sample]], unknown, false)!;
    expect(world.project(sample)).toBeNull();
    expect(world.floor).toBeNull();
  });

  it("handles stationary telemetry and ignores recorded z", () => {
    const world = emptyWorld([[sample]], sample, false)!;
    expect(world.project(sample)).toEqual({ leftPercent: 50, topPercent: 50 });
    expect(world.project({ ...sample, z: -100 })).toEqual(world.project(sample));
  });

  it("rejects absent, nonfinite and invalid normalized positions", () => {
    expect(emptyWorld([], sample, false)).toBeNull();
    expect(emptyWorld([[{ ...sample, y: Infinity }]], sample, false)).toBeNull();
    expect(emptyWorld([[sample]], sample, true)).toBeNull();
  });

  it("preserves normalized screen-axis orientation without inventing world bounds", () => {
    const a = { ...sample, x: 0.2, y: 0.3 };
    const b = { ...sample, x: 0.4, y: 0.5 };
    const world = emptyWorld([[a, b]], a, true)!;
    expect(world.project(a)!.leftPercent).toBeLessThan(world.project(b)!.leftPercent);
    expect(world.project(a)!.topPercent).toBeLessThan(world.project(b)!.topPercent);
    expect("bounds" in world.canvas).toBe(false);
  });
});

it("reuses the extent across replay ticks and refreshes when telemetry streams in", () => {
  const positions = [sample];
  const tracks = new Map([["unit", positions]]);
  const first = cachedEmptyWorld(tracks, sample, false)!;
  expect(cachedEmptyWorld(tracks, sample, false)).toBe(first);
  positions.push({ ...sample, x: sample.x + 100 });
  const updated = cachedEmptyWorld(tracks, sample, false)!;
  expect(updated).not.toBe(first);
  expect(updated.canvas.width).toBeGreaterThan(first.canvas.width);
  expect(cachedEmptyWorld(tracks, { ...sample, mapId: 11 }, false)).toBeNull();
});
