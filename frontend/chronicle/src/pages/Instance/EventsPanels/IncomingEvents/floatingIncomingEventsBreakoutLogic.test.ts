import { describe, expect, it } from "vitest";
import {
  clampBreakoutBodyHeight,
  clampBreakoutPosition,
  MIN_BREAKOUT_BODY_HEIGHT,
} from "./floatingIncomingEventsBreakoutLogic";

describe("clampBreakoutBodyHeight", () => {
  it("allows the event body to grow within the viewport", () => {
    expect(clampBreakoutBodyHeight(420, 900)).toBe(420);
  });

  it("enforces the minimum event body height", () => {
    expect(clampBreakoutBodyHeight(40, 900)).toBe(MIN_BREAKOUT_BODY_HEIGHT);
  });

  it("leaves room for the breakout header and relative-health content", () => {
    expect(clampBreakoutBodyHeight(900, 700)).toBe(480);
  });
});

describe("clampBreakoutPosition", () => {
  it("keeps the drag header on screen", () => {
    expect(clampBreakoutPosition({ x: 100, y: -300 }, 1000, 1400, 800)).toEqual({ x: 100, y: 0 });
    expect(clampBreakoutPosition({ x: 100, y: 900 }, 1000, 1400, 800)).toEqual({ x: 100, y: 764 });
    expect(clampBreakoutPosition({ x: -2000, y: 50 }, 1000, 1400, 800)).toEqual({ x: 0, y: 50 });
    expect(clampBreakoutPosition({ x: 2000, y: 50 }, 1000, 1400, 800)).toEqual({ x: 400, y: 50 });
  });

  it("pins a window wider than the viewport to the left edge", () => {
    expect(clampBreakoutPosition({ x: 300, y: 50 }, 1600, 1400, 800)).toEqual({ x: 0, y: 50 });
  });
});
