import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { standingModelBounds } from "./modelBounds";

function skinnedModel() {
  const geometry = new THREE.BoxGeometry(1, 2, 1);
  const count = geometry.getAttribute("position").count;
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) weights[i * 4] = 1;
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
  const bone = new THREE.Bone();
  bone.name = "root_bone";
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  mesh.add(bone);
  mesh.bind(new THREE.Skeleton([bone]));
  return mesh;
}

describe("standingModelBounds", () => {
  it("refreshes cached bind-pose bounds after applying Stand for grounding and sizing", () => {
    const scene = skinnedModel();
    scene.computeBoundingBox();
    expect(scene.boundingBox!.min.y).toBe(-1);
    const stand = new THREE.AnimationClip("Stand", 1, [
      new THREE.VectorKeyframeTrack("root_bone.position", [0, 1], [0, 2, 0, 0, 2, 0]),
      new THREE.VectorKeyframeTrack("root_bone.scale", [0, 1], [1, 2, 1, 1, 2, 1]),
    ]);
    const box = standingModelBounds(scene, [stand]);
    expect(box.min.y).toBeCloseTo(0);
    expect(box.max.y).toBeCloseTo(4);
    expect(box.getSize(new THREE.Vector3()).y).toBeCloseTo(4);
    scene.geometry.dispose();
    scene.material.dispose();
  });

  it("preserves the existing pose when no Stand clip is available", () => {
    const scene = skinnedModel();
    const box = standingModelBounds(scene, []);
    expect(box.min.y).toBeCloseTo(-1);
    expect(box.max.y).toBeCloseTo(1);
    scene.geometry.dispose();
    scene.material.dispose();
  });
});
