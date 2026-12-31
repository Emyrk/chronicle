import * as T from "three";
import { MeshBVH } from "three-mesh-bvh";
import { expect, it, vi } from "vitest";
import { simulate } from "./course";
import { terrain } from "./terrain";
import type { Venue } from "./venue";

const deadmines = { key: "deadmines" } as Venue;
vi.mock("./courseMapData", () => ({
  courseMapData: async () => ({
    mesh: { path: "3d/mine.glb" },
    icons: "https://example.com",
    tee: new T.Vector3(),
    yards: 1,
  }),
}));

function part(geometry: T.BufferGeometry) {
  return {
    mesh: new T.Mesh(geometry),
    inverse: new T.Matrix4(),
    bvh: new MeshBVH(geometry),
    walkable: true,
  };
}

vi.mock("../Instance/EventsPanels/Map/MapScene3D", () => ({
  parsedDungeonMesh: async () => ({
    template: new T.Group(),
    scale: 1,
    floorProbeHeight: 100,
    liquids: [
      part(
        new T.PlaneGeometry(10, 10).rotateX(-Math.PI / 2).translate(78, 0, -56),
      ),
    ],
    caves: [
      part(
        new T.PlaneGeometry(12, 24).rotateX(-Math.PI / 2).translate(5, 2, -39),
      ),
      part(new T.BoxGeometry(10, 1, 8).translate(5, 8.5, -43)),
      part(new T.BoxGeometry(10, 1, 12).translate(78, 26, -56)),
      part(new T.BoxGeometry(2, 1, 12).translate(81, 10, -56)),
      // The foundry entrance ends under an arch, 32 m above the room floor.
      part(
        new T.PlaneGeometry(12, 10)
          .rotateX(-Math.PI / 2)
          .translate(-117, 51, 108),
      ),
      part(
        new T.PlaneGeometry(12, 100)
          .rotateX(-Math.PI / 2)
          .translate(-117, 19, 52),
      ),
      part(new T.BoxGeometry(12, 2, 2).translate(-117, 60, 102)),
      part(new T.BoxGeometry(1, 8, 2).translate(-113, 55, 102)),
    ],
  }),
}));

it("flies under the foundry arch but still hits its post", async () => {
  const { ground } = await terrain(deadmines);
  expect(ground(-117, 101.5, 51, 54).height).toBeCloseTo(19);
  const shoot = (x: number) =>
    simulate(new T.Vector2(x - 117, 110), 0, 75, "7-iron", ground);
  expect(shoot(0).frames.some((p) => p.z < 93)).toBe(true);
  const blocked = shoot(4);
  expect(blocked.impacts.length).toBeGreaterThan(0);
  expect(blocked.frames.every((p) => p.z >= 103)).toBe(true);
});

it("sees the water and raised deck below the ship beams in flight", async () => {
  const { ground } = await terrain(deadmines);
  expect(ground(78, -56, 0, 18).height).toBeCloseTo(0);
  expect(ground(81, -56, 0, 18).height).toBeCloseTo(10.5);
  expect(ground(78, -56).height).toBeCloseTo(26.5);
});

it("bounces a rising shot off the underside of the dock", async () => {
  const { ground } = await terrain(deadmines);
  const start = new T.Vector2(81, -56);
  const shot = simulate(
    start,
    0,
    75,
    "Driver",
    ground,
    null,
    undefined,
    start,
    75,
    10.5,
  );
  expect(shot.impacts.length).toBeGreaterThan(0);
  const impact = shot.impacts[0].frame;
  expect(shot.frames[impact].y).toBeLessThan(25.5);
  expect(shot.frames[impact + 1].y).toBeLessThan(shot.frames[impact].y);
});

it("blocks low shots at the dock edge and allows play on the boards", async () => {
  const { ground } = await terrain(deadmines);
  const start = new T.Vector2(5, -36);
  for (const club of ["Putter", "Driver"] as const) {
    const shot = simulate(start, 0, 60, club, ground);
    expect(shot.frames.every((p) => p.z > -39)).toBe(true);
    expect(shot.impacts.length).toBeGreaterThan(0);
  }
  expect(ground(5, -41, 2, 9.1).height).toBeCloseTo(9);
  expect(ground(5.5, -38, 2, 3).height).toBeCloseTo(2);
  const putt = simulate(new T.Vector2(5, -41), 0, 30, "Putter", ground);
  expect(putt.frames.at(-1)!.z).toBeLessThan(-42);
  expect(putt.frames.at(-1)!.y).toBeCloseTo(9);
});
