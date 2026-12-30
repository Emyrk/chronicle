import * as T from "three";
import { expect, it, vi } from "vitest";
import { overheadMap } from "./overheadMap";

it("keeps ceilings in play but off the calibrated editor view", () => {
  const world = new T.Group();
  const roof = new T.Group();
  roof.userData.chronicleWalkable = false;
  const ceiling = new T.Mesh();
  ceiling.name = "ceiling";
  roof.add(ceiling);
  const floor = new T.Mesh();
  floor.name = "floor";
  world.add(roof, floor);
  const setDrawingBufferSize = vi.fn();
  const render = vi.fn((scene: T.Scene, camera: T.OrthographicCamera) => {
    expect(scene.getObjectByName("ceiling")?.visible).toBe(false);
    expect(scene.getObjectByName("floor")?.visible).toBe(true);
    camera.updateMatrixWorld();
    const point = new T.Vector3(-100, 54, 40).project(camera);
    expect(point.x).toBeCloseTo(-0.5);
    expect(point.y).toBeCloseTo(-0.5);
  });
  const renderer = {
    render,
    setDrawingBufferSize,
    getSize: () => new T.Vector2(800, 600),
    getPixelRatio: () => 1.5,
    domElement: { toDataURL: () => "image" },
  };
  const art = {
    width: 1002,
    height: 668,
    location: (left: number, top: number) =>
      new T.Vector2(-200 + left * 400, -110 + top * 200),
  };
  expect(overheadMap(renderer as unknown as T.WebGLRenderer, world, art)).toBe(
    "image",
  );
  expect(render).toHaveBeenCalledOnce();
  expect(ceiling.visible).toBe(true);
  expect(setDrawingBufferSize).toHaveBeenLastCalledWith(800, 600, 1.5);
});
