import * as THREE from "three";

/** Measure the standing pose, not the bind pose, for replay grounding and sizing. */
export function standingModelBounds(scene: THREE.Object3D, clips: readonly THREE.AnimationClip[]): THREE.Box3 {
  const stand = clips.find((clip) => clip.name === "Stand");
  if (stand) {
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(stand).play();
    mixer.update(0);
  }
  scene.updateMatrixWorld(true);
  scene.traverse((child) => {
    if (child instanceof THREE.SkinnedMesh) child.computeBoundingBox();
  });
  return new THREE.Box3().setFromObject(scene);
}
