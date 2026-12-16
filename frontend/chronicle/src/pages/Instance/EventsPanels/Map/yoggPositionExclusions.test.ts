import { describe, expect, it } from "vitest";
import { movementTrailPoints, replayPositionAt } from "./mapModel";
import { positionSegmentAt, yoggPositionExclusions } from "./yoggPositionExclusions";
const positions = [0, 1000, 5500, 6000, 7000].map(timestampMs => ({ timestampMs, x: timestampMs / 1000, y: 0, mapId: 530, floor: 4 }));
describe("Yogg missing illusion positions", () => {
  it("keeps measured endpoints but hides the illusion and early return sample", () => {
    const exclusions = yoggPositionExclusions(positions, [{ ms: 1800, active: true }, { ms: 5800, active: false }]);
    expect(exclusions).toEqual([{ start: 1000, end: 6000 }]);
    expect(positionSegmentAt(positions, exclusions, 3000)).toBeNull();
    expect(positionSegmentAt(positions, exclusions, 5500)).toBeNull();
    expect(positionSegmentAt(positions, exclusions, 1000)).toEqual(positions.slice(0, 2));
    expect(positionSegmentAt(positions, exclusions, 6000)).toEqual(positions.slice(3));
    const after = positionSegmentAt(positions, exclusions, 6500)!;
    expect(replayPositionAt(after, 6500)?.x).toBe(6.5);
    expect(movementTrailPoints(after, replayPositionAt(after, 6500)!, 6000, true, s => ({ leftPercent: s.x, topPercent: s.y }))).toHaveLength(6);
  });
  it("sorts out-of-order events and preserves the first application across refreshes", () => {
    expect(yoggPositionExclusions(positions, [{ ms: 5800, active: false }, { ms: 1800, active: true }, { ms: 2000, active: true }, { ms: 5800, active: false }])).toEqual([{ start: 1000, end: 6000 }]);
  });
  it("fails closed for incomplete intervals without inventing timestamps", () => {
    expect(yoggPositionExclusions(positions, [{ ms: 1800, active: true }])).toEqual([{ start: 1000, end: Infinity }]);
    expect(yoggPositionExclusions(positions, [{ ms: 5800, active: false }])).toEqual([{ start: -Infinity, end: 6000 }]);
    expect(positionSegmentAt(positions, [{ start: -Infinity, end: 6000 }], 0)).toBeNull();
  });
  it("uses recorded Sidekick observations despite their overloaded synthetic flag", () => {
    const recorded = [1796703830961, 1796703884144, 1796703884993].map(timestampMs => ({ ...positions[0], timestampMs, synthetic: true }));
    const exclusions = yoggPositionExclusions(recorded, [{ ms: 1796703832532, active: true }, { ms: 1796703884498, active: false }]);
    expect(exclusions).toEqual([{ start: 1796703830961, end: 1796703884993 }]);
    expect(positionSegmentAt(recorded, exclusions, 1796703884144)).toBeNull();
    expect(positionSegmentAt(recorded, exclusions, 1796703884993)).toEqual([recorded[2]]);
  });
  it("leaves other encounters and units without realm transitions unchanged", () => {
    expect(yoggPositionExclusions(positions, [])).toEqual([]);
    expect(positionSegmentAt(positions, [], 3000)).toBe(positions);
  });
});
