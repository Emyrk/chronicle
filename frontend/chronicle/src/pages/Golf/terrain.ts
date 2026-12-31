import { radius } from "./course";
import * as T from "three";
import { parsedDungeonMesh } from "../Instance/EventsPanels/Map/MapScene3D";
import {
  dungeonMeshUrl,
  dungeonMeshLiquid,
} from "../Instance/EventsPanels/Map/dungeonMeshes";
import { courseMapData } from "./courseMapData";
import type { Venue } from "./venue";

export async function terrain(course: Venue) {
  const { mesh, icons, tee, yards, map } = await courseMapData(course);
  const parsed = await parsedDungeonMesh({
    url: dungeonMeshUrl(mesh, icons),
    bounds: mesh.bounds,
    liquid: dungeonMeshLiquid(mesh),
  });
  if (!parsed) throw new Error("Could not open that replay mesh.");
  const { caves, liquids, scale, floorProbeHeight } = parsed;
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
      course.key === "mc" &&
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
    // In Deadmines the foundry arch spans a drop and ship beams span
    // open water. Probe from the top of the flying ball so overhead
    // geometry cannot become a ledge. The forward ray still hits posts.
    const ceiling =
      course.key === "deadmines" &&
      floorHint !== undefined &&
      ballHeight !== undefined &&
      ballHeight > floorHint + radius
        ? (tee.y + (ballHeight + 2 * radius) * yards) * scale
        : floorProbeHeight;
    // The lower docks south of the ship span 7.51–9.70 m. For low
    // shots, probe from just above the planks so their actual footprint
    // acts as a solid ledge, leaving gaps between platforms open.
    const lowerDocks =
      course.key === "deadmines" &&
      x >= -11 &&
      x <= 64 &&
      z >= -148 &&
      z <= -35 &&
      ballHeight !== undefined &&
      ballHeight < 9.75;
    let y = highest(
      caves,
      x,
      z,
      normal,
      lowerDocks ? (tee.y + 9.75 * yards) * scale : ceiling,
    );
    // A ray from the sky can hit an arch spanning a continuous lower path.
    // Probe again just above the previous floor and follow that path, keeping solid ledges
    // when there is no supporting floor directly below the obstruction.
    if (
      floorHint !== undefined &&
      ballHeight !== undefined &&
      !(lowerDocks && y >= 7.5) &&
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
    const travel = direction.length() * yards * scale;
    direction.normalize();
    let wall: T.Vector3 | undefined;
    let nearest = travel + radius * yards * scale;
    function sweep(underside: boolean) {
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
        if (underside) {
          if (n.y >= -0.65 || n.dot(direction) >= 0) continue;
          wall = n;
        } else {
          // The vertical ground probe handles slopes and cup edges.
          if (Math.abs(n.y) > 0.65) continue;
          wall = n.setY(0).normalize();
        }
        nearest = distance;
      }
    }
    sweep(false);
    // Sweep the top of a rising ball against dock undersides. Keep the
    // vertical normal so contact sends the ball back down.
    if (course.key === "deadmines" && direction.y > 0) {
      origin.y += radius * yards * scale;
      nearest = Math.min(nearest, travel);
      sweep(true);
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
  return {
    world,
    ground: Object.assign(ground, { wallNormal }),
    map: map ? { ...map, ground } : undefined,
    cameraFraction,
  };
}
