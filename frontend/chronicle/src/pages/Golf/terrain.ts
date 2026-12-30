import { radius } from "./course";
import * as T from "three";
import { parsedDungeonMesh } from "../Instance/EventsPanels/Map/MapScene3D";
import {
  mapAssetUrl,
  mapManifestUrl,
  type WowMapManifest,
} from "../Technical/mapGallery";
import {
  replayDungeonMesh,
  dungeonMeshUrl,
  dungeonMeshLiquid,
} from "../Instance/EventsPanels/Map/dungeonMeshes";

import { molten, venue } from "./venue";
const icons =
  "https://icons.chronicleclassic.com/" + (molten ? "turtle" : "vanillaplus");
export async function terrain() {
  const response = await fetch(mapManifestUrl(icons));
  if (!response.ok) throw new Error("Could not load the replay map manifest.");
  const manifest: WowMapManifest = await response.json();
  const instance = manifest.instances?.find(
    (entry) => entry.mapID === (molten ? 409 : 389),
  );
  const mesh = instance && replayDungeonMesh(instance, undefined);
  if (!mesh) throw new Error(venue + " is missing from the replay manifest.");
  const parsed = await parsedDungeonMesh({
    url: dungeonMeshUrl(mesh, icons),
    bounds: mesh.bounds,
    liquid: dungeonMeshLiquid(mesh),
  });
  if (!parsed) throw new Error("Could not open that replay mesh.");
  // Keep saved Molten Core positions relative to the original tee near Ragnaros.
  const { caves, liquids, scale, floorProbeHeight } = parsed;
  const tee = molten ? new T.Vector3(10, -230, 138) : new T.Vector3();
  const yards = 1;
  const world = new T.Group();
  world.add(parsed.template.clone());
  world.scale.setScalar(1 / (yards * scale));
  world.position.copy(tee).multiplyScalar(-1 / yards);
  const ray = new T.Ray();
  function highest(
    parts: typeof caves,
    x: number,
    z: number,
    normal?: T.Vector3,
    ceiling = floorProbeHeight,
  ) {
    // North Crown and its approach have overhanging rock above the passage.
    // Cast from the gap above the 99 m putting surface in that room.
    const probe =
      molten &&
      (Math.hypot(x + 39, z + 504) < 54 || Math.hypot(x + 73, z + 412) < 28)
        ? Math.min(ceiling, (tee.y + 120 * yards) * scale)
        : ceiling;
    let y = -Infinity;
    for (const part of parts) {
      if (!part.walkable) continue;
      ray.origin.set(
        (tee.x + yards * x) * scale,
        probe,
        (tee.z + yards * z) * scale,
      );
      ray.direction.set(0, -1, 0);
      ray.applyMatrix4(part.inverse);
      const hit = part.bvh.raycastFirst(ray, T.DoubleSide);
      if (!hit) continue;
      const height = hit.point.applyMatrix4(part.mesh.matrixWorld).y;
      if (height <= y) continue;
      y = height;
      if (normal && hit.face) {
        normal.copy(hit.face.normal).transformDirection(part.mesh.matrixWorld);
        if (normal.y < 0) normal.negate();
      }
    }
    return (y / scale - tee.y) / yards;
  }
  function ground(
    x: number,
    z: number,
    floorHint?: number,
    ballHeight = floorHint,
  ) {
    const normal = new T.Vector3(0, 1, 0);
    let y = highest(caves, x, z, normal);
    // A ray from the sky can hit an arch spanning a continuous lower path.
    // Probe again just above the previous floor and follow that path, keeping solid ledges
    // when there is no supporting floor directly below the obstruction.
    if (
      floorHint !== undefined &&
      ballHeight !== undefined &&
      y > ballHeight + 2 * radius
    ) {
      const lowerNormal = new T.Vector3();
      const lower = highest(
        caves,
        x,
        z,
        lowerNormal,
        (tee.y + (floorHint + 2 * radius) * yards) * scale,
      );
      if (Number.isFinite(lower) && lower >= floorHint - 1) {
        normal.copy(lowerNormal);
        y = lower;
      }
    }
    const lava = highest(liquids, x, z);
    return { height: Math.max(y, lava), normal, lava: lava >= y };
  }
  // The simulation tracks the bottom of the ball. Cast from its center
  // through the next step plus its radius, including non-walkable cave faces.
  const origin = new T.Vector3();
  const direction = new T.Vector3();
  function wallNormal(from: T.Vector3, to: T.Vector3) {
    origin.copy(from);
    origin.y += radius;
    origin.multiplyScalar(yards).add(tee).multiplyScalar(scale);
    direction.subVectors(to, from);
    let nearest = (direction.length() + radius) * yards * scale;
    direction.normalize();
    let wall: T.Vector3 | undefined;
    for (const part of caves) {
      ray.set(origin, direction).applyMatrix4(part.inverse);
      const hit = part.bvh.raycastFirst(ray, T.DoubleSide);
      if (!hit?.face) continue;
      const distance = hit.point
        .applyMatrix4(part.mesh.matrixWorld)
        .distanceTo(origin);
      if (distance > nearest) continue;
      const n = hit.face.normal
        .clone()
        .transformDirection(part.mesh.matrixWorld);
      // Slopes and cup edges are handled by the vertical ground probe.
      if (Math.abs(n.y) > 0.65) continue;
      wall = n.setY(0).normalize();
      nearest = distance;
    }
    return wall;
  }
  // Keep the chase camera on the ball's side of cave walls and bridge supports.
  function cameraFraction(ball: T.Vector3, eye: T.Vector3) {
    const distance = eye.distanceTo(ball);
    let clear = distance;
    for (const part of caves) {
      ray.origin
        .copy(ball)
        .multiplyScalar(yards)
        .add(tee)
        .multiplyScalar(scale);
      ray.direction.subVectors(eye, ball).normalize();
      ray.applyMatrix4(part.inverse);
      const hit = part.bvh.raycastFirst(ray, T.DoubleSide);
      if (!hit) continue;
      const point = hit.point
        .applyMatrix4(part.mesh.matrixWorld)
        .divideScalar(scale)
        .sub(tee)
        .divideScalar(yards);
      clear = Math.min(clear, point.distanceTo(ball) - 0.6);
    }
    return Math.max(Math.min(0.16, 1.4 / distance), clear / distance);
  }
  const art = instance?.renders;
  const bounds = art?.bounds;
  const map =
    art && bounds
      ? {
          url: mapAssetUrl(icons, art.path),
          width: art.width,
          height: art.height,
          ground,
          location(left: number, top: number) {
            const wy = bounds.maxY - left * (bounds.maxY - bounds.minY);
            const wx = bounds.maxX - top * (bounds.maxX - bounds.minX);
            return new T.Vector2(
              ((mesh.bounds.maxY + mesh.bounds.minY) / 2 - tee.x - wy) / yards,
              ((mesh.bounds.maxX + mesh.bounds.minX) / 2 - tee.z - wx) / yards,
            );
          },
          point(p: T.Vector2) {
            // Both world axes descend from the top left of the calibrated render.
            const wx =
              (mesh.bounds.maxX + mesh.bounds.minX) / 2 - tee.z - yards * p.y;
            const wy =
              (mesh.bounds.maxY + mesh.bounds.minY) / 2 - tee.x - yards * p.x;
            return {
              x: ((bounds.maxY - wy) / (bounds.maxY - bounds.minY)) * art.width,
              y:
                ((bounds.maxX - wx) / (bounds.maxX - bounds.minX)) * art.height,
            };
          },
        }
      : undefined;
  return {
    world,
    ground: Object.assign(ground, { wallNormal }),
    map,
    cameraFraction,
  };
}
