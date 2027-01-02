import { describe, it, expect } from "vitest";
import { Vector2, Vector3 } from "three";
import { bags, measure, carryChart } from "./rangefinder";
import { cupDepth, holes, simulate, scoreShot, type Ground } from "./course";
const tee = new Vector2();
const flat: Ground = () => ({
  height: 0,
  normal: new Vector3(0, 1, 0),
  lava: false,
});
describe("golf shots", () => {
  it("rolls to a stop without reporting carry on a putt", () => {
    const shot = simulate(tee, 0, 50, "Putter", flat);
    expect(shot.result).toBe("ready");
    expect(shot.carry).toBe(0);
    expect(shot.impacts).toEqual([]);
    expect(shot.distance).toBeCloseTo(7.25 ** 2 / (2 * 4.5), 1);
  });
  it("flies over a missing floor strip but still loses balls over a void", () => {
    const gap: Ground = (x, z) => ({
      ...flat(x, z),
      height: z < -2 && z > -3 ? -Infinity : 0,
    });
    const clear = simulate(tee, 0, 75, "Wedge", flat);
    const shot = simulate(tee, 0, 75, "Wedge", gap);
    expect(shot.result).toBe("ready");
    expect(shot.frames).toEqual(clear.frames);
    const abyss: Ground = (x, z) =>
      z < -2 ? { ...flat(x, z), height: -Infinity } : flat(x, z);
    expect(simulate(tee, 0, 75, "Wedge", abyss).result).toBe("lost");
    const beforeGap = clear.frames[clear.frames.findIndex((p) => p.z < -2) - 1];
    const legacy = simulate(
      tee,
      0,
      75,
      "Wedge",
      gap,
      null,
      undefined,
      tee,
      49,
      0,
      { recordedLoss: beforeGap.toArray() },
    );
    expect(legacy.result).toBe("lost");
    expect(legacy.frames.at(-1)).toEqual(beforeGap);
  });
  it("rebounds at a wall before testing for missing floor beyond it", () => {
    const edge: Ground = (x, z) => ({
      ...flat(x, z),
      height: z < -2 ? -Infinity : 0,
    });
    expect(simulate(tee, 0, 60, "Putter", edge).result).toBe("lost");
    edge.wallNormal = (_, to) => (to.z < -2 ? new Vector3(0, 0, 1) : undefined);
    const shot = simulate(tee, 0, 60, "Putter", edge);
    expect(shot.result).toBe("ready");
    const closest = Math.min(...shot.frames.map((p) => p.z));
    expect(shot.impacts).toHaveLength(1);
    expect(shot.frames[shot.impacts[0].frame].z).toBe(closest);
    expect(closest).toBeGreaterThanOrEqual(-2);
    expect(shot.frames.at(-1)!.z).toBeGreaterThan(closest + 0.5);
    expect(scoreShot(0, shot.result).strokes).toBe(1);
  });
  it("rolls farther with every club without changing carry", () => {
    for (const standard of bags.standard) {
      const slippery = bags.slippery.find(
        (item) => item.name === standard.name,
      )!;
      expect(slippery.carry).toBe(standard.carry);
      expect(slippery.distance).toBeGreaterThan(standard.distance);
      if (standard.name === "Putter")
        expect(slippery.distance / standard.distance).toBeCloseTo(1.2, 2);
    }
    const standard = carryChart("Driver").byAngle;
    const slippery = carryChart("Driver", "slippery").byAngle;
    expect(standard[13].distance).toBeCloseTo(122.02, 2);
    expect(slippery[13].distance).toBeCloseTo(125.84, 2);
    expect(slippery[5].distance - standard[5].distance).toBeCloseTo(10.26, 2);
    expect(slippery[5].carry).toBe(standard[5].carry);
  });
  it("breaks more on a 5% side slope at half power", () => {
    const slope: Ground = (x) => ({
      height: -x * 0.05,
      normal: new Vector3(0.05, 1, 0).normalize(),
      lava: false,
    });
    const standard = simulate(tee, 0, 50, "Putter", slope);
    const slippery = simulate(
      tee,
      0,
      50,
      "Putter",
      slope,
      null,
      undefined,
      tee,
      0,
      0,
      { ball: "slippery" },
    );
    expect(standard.frames.at(-1)!.x).toBeCloseTo(0.26, 2);
    expect(slippery.frames.at(-1)!.x).toBeCloseTo(0.42, 2);
    // The extra slope response is already visible before the longer rollout.
    expect(slippery.frames[30].x).toBeGreaterThan(standard.frames[30].x * 1.08);
  });
  it("allows flight over lava and bounces before rolling out", () => {
    const strip: Ground = (x, z) => ({ ...flat(x, z), lava: z < -2 && z > -6 });
    expect(simulate(tee, 0, 75, "Putter", strip).result).toBe("lava");
    const shot = simulate(tee, 0, 75, "Wedge", strip);
    expect(shot.result).toBe("ready");
    expect(shot.carry).toBeGreaterThan(6);
    expect(shot.impacts.length).toBeGreaterThan(1);
    expect(shot.impacts[0].speed).toBeGreaterThan(shot.impacts[1].speed);
    expect(-shot.frames[shot.impacts[0].frame].z).toBeCloseTo(shot.carry);
    expect(shot.impacts.every(({ speed }) => speed >= 1)).toBe(true);
    expect(shot.frames.some((p) => -p.z > shot.carry && p.y > 0.05)).toBe(true);
    expect(shot.distance).toBeGreaterThan(shot.carry);
  });
  it("gives the driver a lower launch and more carry than the iron", () => {
    const driver = simulate(tee, 0, 65, "Driver", flat);
    const iron = simulate(tee, 0, 65, "7-iron", flat);
    expect(driver.frames[1].y).toBeLessThan(iron.frames[1].y);
    expect(driver.carry).toBeGreaterThan(iron.carry);
  });
});

it("uses level-ground carry for gaps and roll for putts", () => {
  expect(
    bags.standard.map(({ carry, distance }) => (carry || distance).toFixed(1)),
  ).toEqual(["23.3", "17.7", "59.9", "106.8"]);
  const target = new Vector2(0, -8);
  expect(measure(tee, target, flat).pick).toBe("Putter");
  const gap = measure(tee, target, (x, z) => ({
    ...flat(x, z),
    height: -z / 10,
    lava: z < -2 && z > -6,
  }));
  expect(gap.pick).toBe("Wedge");
  expect(gap.crossing).toBeCloseTo(6);
  expect(gap.elevation).toBeCloseTo(0.8);
});
it("drifts with a crosswind in flight while a flat putt holds its line", () => {
  const wind = new Vector2(4, 0);
  for (const club of ["Wedge", "Putter"] as const) {
    const shot = simulate(tee, 0, 90, club, flat, null, wind);
    const drift = shot.frames.at(-1)!.x;
    if (club === "Wedge") expect(drift).toBeGreaterThan(0.2);
    else expect(drift).toBe(0);
  }
});
it("adds stroke and distance penalties up to the hole limit", () => {
  expect(scoreShot(0, "lava")).toEqual({ strokes: 2, capped: false });
  expect(scoreShot(8, "ready")).toEqual({ strokes: 9, capped: false });
  expect(scoreShot(9, "ready")).toEqual({ strokes: 10, capped: true });
  expect(scoreShot(8, "lava")).toEqual({ strokes: 10, capped: true });
  expect(scoreShot(9, "lost")).toEqual({ strokes: 10, capped: true });
  expect(scoreShot(9, "sunk")).toEqual({ strokes: 10, capped: false });
});

describe("open cup", () => {
  const cup = new Vector2(0, -2);
  it("falls through the mouth before settling at the bottom", () => {
    const shot = simulate(tee, 0, 30, "Putter", flat, cup);
    expect(shot.result).toBe("sunk");
    expect(
      shot.frames.filter((p) => p.y < 0 && p.y > -cupDepth).length,
    ).toBeGreaterThan(12);
    expect(shot.frames.at(-1)!.y).toBe(-cupDepth);
  });
  it("drops and rebounds off the far lip on a fast crossing", () => {
    const shot = simulate(tee, 0, 65, "Putter", flat, cup);
    expect(shot.result).toBe("ready");
    expect(shot.frames.some((p) => p.y < -0.01)).toBe(true);
    expect(shot.frames.some((p) => p.y > 0.01)).toBe(true);
    expect(shot.frames.at(-1)!.z).toBeLessThan(-2.5);
  });
  it("deflects a glancing putt without pulling in a clear miss", () => {
    const graze = simulate(new Vector2(0.26, 0), 0, 60, "Putter", flat, cup);
    expect(graze.result).toBe("ready");
    expect(Math.abs(graze.frames.at(-1)!.x - 0.26)).toBeGreaterThan(0.05);
    const miss = simulate(new Vector2(0.5, 0), 0, 60, "Putter", flat, cup);
    expect(miss.frames.at(-1)!.x).toBe(0.5);
  });
  it("leaves a high shot over the pin untouched", () => {
    expect(simulate(tee, 0, 85, "Wedge", flat, cup).frames).toEqual(
      simulate(tee, 0, 85, "Wedge", flat).frames,
    );
  });
});

it("leaves room for approach shots across the round", () => {
  const iron = bags.standard.find(({ name }) => name === "7-iron")!;
  const lengths = holes.map(({ tee, cup }) => tee.distanceTo(cup));
  expect(Math.min(...lengths)).toBeGreaterThan(iron.carry);
  expect(
    lengths.filter((distance) => distance > iron.distance).length,
  ).toBeGreaterThanOrEqual(7);
});

it("trades distance for height on high chips and extends low drives", () => {
  const shot = (club: "Driver" | "Wedge", angle: number) =>
    simulate(tee, 0, 100, club, flat, null, undefined, tee, angle);
  expect(shot("Driver", 30).carry).toBeGreaterThan(shot("Driver", 13).carry);
  const high = shot("Wedge", 70),
    normal = shot("Wedge", 49);
  expect(high.carry).toBeLessThan(normal.carry);
  expect(Math.max(...high.frames.map((p) => p.y))).toBeGreaterThan(
    Math.max(...normal.frames.map((p) => p.y)),
  );
});

it("records first carry when a drive drops directly through the opening", () => {
  const cup = new Vector2(0, -60);
  const shot = simulate(tee, 0, 50, "Driver", flat, cup, undefined, tee, 40);
  expect(shot.result).toBe("sunk");
  expect(shot.carry).toBeCloseTo(59.83, 1);
});

it("covers the former iron and driver ranges with one iron and doubles peak drive carry", () => {
  expect(simulate(tee, 0, 67, "7-iron", flat).carry).toBeCloseTo(30, 0);
  expect(measure(tee, new Vector2(0, -60), flat).pick).toBe("7-iron");
  expect(measure(tee, new Vector2(0, -105), flat).pick).toBe("Driver");
  const drive = simulate(tee, 0, 100, "Driver", flat, null, undefined, tee, 31);
  expect(drive.carry).toBeGreaterThan(125);
  expect(drive.result).toBe("ready");
});
