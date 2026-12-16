import { describe, expect, it } from "vitest";
import { BoxGeometry, Group, Mesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { isDungeonSurfaceWalkable } from "./dungeonSurfaces";

describe("dungeon surface eligibility", () => {
  it("keeps unannotated geometry walkable and requires an explicit false", () => {
    const root = new Group();
    const mesh = new Mesh(new BoxGeometry());
    root.add(mesh);
    for (const value of [undefined, true, 0, "false"]) {
      mesh.userData.chronicleWalkable = value;
      expect(isDungeonSurfaceWalkable(mesh, root)).toBe(true);
    }
  });

  it("honors object and ancestor exclusions without hiding geometry", () => {
    for (const location of ["mesh", "parent", "root"] as const) {
      const root = new Group();
      const parent = new Group();
      const mesh = new Mesh(new BoxGeometry());
      root.add(parent);
      parent.add(mesh);
      const target = { geometry: mesh.geometry, mesh, parent, root }[location];
      target.userData.chronicleWalkable = false;
      expect(isDungeonSurfaceWalkable(mesh, root)).toBe(false);
      expect(mesh.visible).toBe(true);
      expect(parent.children).toContain(mesh);
    }
  });

  it("does not inherit annotations from outside the loaded asset", () => {
    const outside = new Group();
    const root = new Group();
    const mesh = new Mesh(new BoxGeometry());
    outside.userData.chronicleWalkable = false;
    outside.add(root);
    root.add(mesh);
    expect(isDungeonSurfaceWalkable(mesh, root)).toBe(true);
  });

  it("reads real GLTF node extras without excluding a walkway sharing its geometry", async () => {
    const gltf = await new GLTFLoader().parseAsync(JSON.stringify({
      asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0, 1] }],
      nodes: [{ mesh: 0, extras: { chronicleWalkable: false } }, { mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 0, 1] }],
    }), "");
    const surfaces: Mesh[] = [];
    gltf.scene.traverse(object => { if (object instanceof Mesh) surfaces.push(object); });
    expect(surfaces).toHaveLength(2);
    expect(surfaces.map(mesh => isDungeonSurfaceWalkable(mesh, gltf.scene))).toEqual([false, true]);
    expect(surfaces.every(mesh => mesh.visible)).toBe(true);
  });
});
