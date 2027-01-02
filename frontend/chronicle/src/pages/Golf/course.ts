import { Vector2, Vector3 } from "three";

export const moltenHoles: readonly {
  name: string;
  tee: Vector2;
  cup: Vector2;
  wind: Vector2;
  par: number;
  club: Club;
}[] = [
  {
    name: "Basalt Gate",
    wind: new Vector2(-2, 2),
    tee: new Vector2(-318, -318),
    cup: new Vector2(-270, -354),
    par: 4,
    club: "Driver",
  },
  {
    name: "North Crown",
    wind: new Vector2(0, 0),
    tee: new Vector2(-55, -519),
    cup: new Vector2(-15, -489),
    par: 4,
    club: "7-iron",
  },
  {
    name: "East Approach",
    wind: new Vector2(0, 0),
    tee: new Vector2(426, -525),
    cup: new Vector2(468, -477),
    par: 4,
    club: "Driver",
  },
  {
    name: "Lava Shelf",
    wind: new Vector2(-2, -2),
    tee: new Vector2(477, -213),
    cup: new Vector2(459, -174),
    par: 3,
    club: "7-iron",
  },
  {
    name: "The Descent",
    wind: new Vector2(3, -3),
    tee: new Vector2(300, 210),
    cup: new Vector2(216, 180),
    par: 5,
    club: "Driver",
  },
  {
    name: "Southern Arc",
    wind: new Vector2(-3, 1),
    tee: new Vector2(-24, 210),
    cup: new Vector2(-78, 162),
    par: 5,
    club: "Driver",
  },
  {
    name: "West Bank",
    wind: new Vector2(0, 0),
    tee: new Vector2(-321, 111),
    cup: new Vector2(-294, 54),
    par: 4,
    club: "Driver",
  },
  {
    name: "Cinder Run",
    wind: new Vector2(3, -1),
    tee: new Vector2(-153, -270),
    cup: new Vector2(-81, -294),
    par: 5,
    club: "7-iron",
  },
  {
    name: "Spiral Crossing",
    wind: new Vector2(3, 1),
    tee: new Vector2(-5, -5),
    cup: new Vector2(-43, -64),
    par: 4,
    club: "Driver",
  },
];

export const holes: typeof moltenHoles = [
  {
    name: "Basalt Gate",
    tee: new Vector2(144, -145),
    cup: new Vector2(102, -97),
    par: 3,
    club: "7-iron",
    wind: new Vector2(0, 0),
  },
  {
    name: "The Narrows",
    tee: new Vector2(132, -123),
    cup: new Vector2(117, -43),
    par: 4,
    club: "7-iron",
    wind: new Vector2(0, 0),
  },
  {
    name: "Firefall",
    tee: new Vector2(115, -37),
    cup: new Vector2(116, 54),
    par: 4,
    club: "Driver",
    wind: new Vector2(0, 0),
  },
  {
    name: "Ash Slide",
    tee: new Vector2(61, 7),
    cup: new Vector2(69, 81),
    par: 4,
    club: "7-iron",
    wind: new Vector2(0, 0),
  },
  {
    name: "Searing Bend",
    tee: new Vector2(6, -64),
    cup: new Vector2(7, 40),
    par: 4,
    club: "7-iron",
    wind: new Vector2(1, 0),
  },
  {
    name: "Ember Bridge",
    tee: new Vector2(8, 38),
    cup: new Vector2(-111, 28),
    par: 4,
    club: "Driver",
    wind: new Vector2(0, 0),
  },
  {
    name: "Across the Coals",
    tee: new Vector2(-101, 25),
    cup: new Vector2(-50, 92),
    par: 3,
    club: "Driver",
    wind: new Vector2(0, 0),
  },
  {
    name: "The Long Forge",
    tee: new Vector2(-29, 138),
    cup: new Vector2(-139, 134),
    par: 5,
    club: "Driver",
    wind: new Vector2(0, 0),
  },
  {
    name: "Cinder Bowl",
    tee: new Vector2(-169, 147),
    cup: new Vector2(-103, 211),
    par: 4,
    club: "7-iron",
    wind: new Vector2(2, 1),
  },
];
export const radius = 0.17;
export const cupRadius = 0.38;
export const cupDepth = 0.7;
export const step = 1 / 120;
export type Surface = { height: number; normal: Vector3; lava: boolean };
export type Ground = {
  (x: number, z: number, floorHint?: number, ballHeight?: number): Surface;
  wallNormal?(from: Vector3, to: Vector3): Vector3 | undefined;
};
// Launch speeds in course metres per second, tuned for the miniature chamber.
// Spin controls aerodynamic lift and how much the ball checks on first contact.
export const clubs = {
  Putter: { speed: 14.5, loft: 0, spin: 0 },
  Wedge: { speed: 14, loft: 49, spin: 1 },
  "7-iron": { speed: 30, loft: 27, spin: 0.65 },
  Driver: { speed: 60, loft: 13, spin: 0.28 },
};
export type Club = keyof typeof clubs;
const gravity = 9.81;
// Give rolling shots 15% more break without changing flat-ground friction or flight.
const rollingGravity = (5 / 7) * gravity * 1.15;
// Ball choice affects contact with the ground only. Keep the original
// coefficients for Standard so existing recordings play back unchanged.
const balls = {
  standard: { friction: 4.5, retention: 0.68, slope: rollingGravity },
  slippery: { friction: 3.75, retention: 0.73, slope: rollingGravity * 1.1 },
};
export type Ball = keyof typeof balls;

export function playRadius(tee: Vector2, cup: Vector2) {
  return Math.max(125, tee.distanceTo(cup) + 35);
}
export function simulate(
  start: Vector2,
  angle: number,
  power: number,
  club: Club,
  ground: Ground,
  cup: Vector2 | null = null,
  wind: Vector2 = new Vector2(),
  tee = start,
  launchAngle = clubs[club].loft,
  lieHeight?: number,
  {
    ball = "standard",
    recordedLoss,
  }: { ball?: Ball; recordedLoss?: readonly number[] } = {},
) {
  const { friction, retention, slope } = balls[ball];
  const boundary = cup ? playRadius(tee, cup) : Infinity;
  const spec = clubs[club];
  const loft = club === "Putter" ? 0 : (launchAngle * Math.PI) / 180;
  const speed = (spec.speed * power) / 100;
  const v = new Vector3(
    Math.sin(angle) * Math.cos(loft),
    Math.sin(loft),
    -Math.cos(angle) * Math.cos(loft),
  ).multiplyScalar(speed);
  let surface = ground(start.x, start.y, lieHeight);
  const p = new Vector3(start.x, surface.height, start.y);
  let airborne = loft > 0;
  let spin = spec.spin;
  let carry = 0;
  const frames = [p.clone()];
  const impacts: { frame: number; speed: number }[] = [];
  function contact(speed: number) {
    if (speed >= 1) impacts.push({ frame: frames.length, speed });
  }
  const bottom = cup ? ground(cup.x, cup.y).height - cupDepth : 0;
  function finish(result: "ready" | "sunk" | "lava" | "lost") {
    frames.push(p.clone());
    return {
      frames,
      impacts,
      result,
      carry,
      distance: Math.hypot(p.x - start.x, p.z - start.y),
    };
  }
  for (let i = 0; i < 12 / step; i++) {
    if (airborne) {
      // Quadratic drag and backspin lift, perpendicular to the velocity.
      const lift = new Vector3(
        -v.x * v.y,
        v.x * v.x + v.z * v.z,
        -v.z * v.y,
      ).normalize();
      // Wind is fixed in world space and only affects airborne shots.
      const air = new Vector3(v.x - wind.x, v.y, v.z - wind.y);
      const s = v.length();
      v.addScaledVector(air, -0.009 * air.length() * step).addScaledVector(
        lift,
        0.007 * spin * s * s * step,
      );
      v.y -= gravity * step;
    } else {
      const n = surface.normal;
      // Gravity projected onto the slope of the triangle under the ball.
      v.projectOnPlane(n);
      v.addScaledVector(n, slope * n.y * step);
      v.y -= slope * step;
      v.setLength(Math.max(0, v.length() - friction * step));
      if (v.length() < 0.08) return finish("ready");
    }
    const next = p.clone().addScaledVector(v, step);
    // Test the leading edge before the floor probe can classify a wall as a void.
    const normal = ground.wallNormal?.(p, next);
    if (normal) {
      contact(Math.abs(v.dot(normal)));
      v.reflect(normal).multiplyScalar(0.45);
      frames.push(p.clone());
      continue;
    }
    const hit = ground(next.x, next.z, surface.height, Math.max(p.y, next.y));
    if (cup && Math.hypot(next.x - cup.x, next.z - cup.y) > boundary)
      return finish("lost");
    if (!Number.isFinite(hit.height)) {
      // Older replays ended at the first gap. Preserve that outcome only
      // when we independently reach the exact recorded loss position.
      if (
        recordedLoss &&
        p.distanceToSquared(new Vector3().fromArray(recordedLoss)) < 1e-8
      )
        return finish("lost");
      // A hole in the floor mesh isn't a wall in midair. Keep the last
      // valid floor for height probes until we cross the gap or fall in.
      if (!airborne || next.y <= surface.height) return finish("lost");
      p.copy(next);
      frames.push(p.clone());
      continue;
    }
    if (cup) {
      const dx = next.x - cup.x,
        dz = next.z - cup.y;
      const distance = Math.hypot(dx, dz);
      if (distance < cupRadius) {
        // A direct drop can cross the lip plane without touching the ground.
        if (loft > 0 && !carry && next.y <= bottom + cupDepth)
          carry = Math.hypot(next.x - start.x, next.z - start.y);
        // Frames track the bottom of the ball. Inside the bore there is no
        // ground support. The closest solid point is on the lip or side wall.
        if (!airborne) {
          v.y -= gravity * step;
          next.y -= gravity * step * step;
        }
        const gap = cupRadius - distance;
        if (gap < radius) {
          const nx = dx / distance,
            nz = dz / distance;
          const rim = ground(
            cup.x + nx * cupRadius,
            cup.y + nz * cupRadius,
          ).height;
          const rise = Math.max(0, next.y + radius - rim);
          const separation = Math.hypot(gap, rise);
          if (separation < radius) {
            const normal = new Vector3(-nx * gap, rise, -nz * gap).divideScalar(
              separation,
            );
            next.addScaledVector(normal, radius - separation);
            const impact = -v.dot(normal);
            if (impact > 0) {
              v.addScaledVector(normal, impact * 1.22);
              v.multiplyScalar(0.98);
            }
          }
        }
        p.copy(next);
        if (p.y <= bottom) {
          p.y = bottom;
          return finish("sunk");
        }
        airborne = true;
        frames.push(p.clone());
        continue;
      }
    }
    if (hit.height - Math.max(p.y, next.y) > 0.14 && !hit.lava) {
      // A vertical ledge has no top-facing triangle at its side.
      const wall = hit.normal.clone().setY(0).normalize();
      if (v.dot(wall) >= 0) wall.set(-v.x, 0, -v.z).normalize();
      contact(Math.abs(v.dot(wall)));
      v.reflect(wall).multiplyScalar(0.45);
      continue;
    }
    p.copy(next);
    if (airborne && loft > 0 && !carry && p.y <= hit.height + 0.001)
      carry = Math.hypot(p.x - start.x, p.z - start.y);
    if (p.y > hit.height + 0.001) {
      airborne = true;
    } else {
      p.y = hit.height;
      if (hit.lava) return finish("lava");
      const impact = -v.dot(hit.normal);
      if (airborne && impact > 0.65) {
        contact(impact);
        v.projectOnPlane(hit.normal).multiplyScalar(retention - 0.24 * spin);
        v.addScaledVector(hit.normal, impact * (0.36 - 0.12 * spin));
        spin *= 0.25;
        airborne = v.y > 0.32;
      } else airborne = false;
    }
    surface = hit;
    frames.push(p.clone());
  }
  return finish("lost");
}

export const strokeLimit = 10;

export function scoreShot(
  previous: number,
  result: ReturnType<typeof simulate>["result"],
) {
  const penalty = result === "lava" || result === "lost";
  const strokes = Math.min(previous + 1 + Number(penalty), strokeLimit);
  return { strokes, capped: strokes === strokeLimit && result !== "sunk" };
}
