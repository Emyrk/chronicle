import type { Mesh, Object3D } from "three";

/**
 * GLB extras can mark decorative roofs/domes as `chronicleWalkable: false`.
 * They remain visible and camera-solid, but cannot support units or walk mode.
 * Put this on node/mesh extras, not primitive extras: GLTFLoader may share
 * geometry between primitives, making primitive annotations leak to siblings.
 * Unannotated assets retain their existing floor-probe behavior.
 */
export function isDungeonSurfaceWalkable(mesh: Mesh, root: Object3D): boolean {
  for (let node: Object3D | null = mesh; node; node = node.parent) {
    if (node.userData.chronicleWalkable === false) return false;
    if (node === root) break;
  }
  return true;
}
