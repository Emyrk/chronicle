import type { Mesh, Object3D } from "three";

/**
 * GLB extras can mark decorative roofs/ceilings as `chronicleWalkable: false`.
 * They remain visible (and solid in Golf), but cannot support units, walk mode,
 * or block the Replay Map overhead orbit/director camera.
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
