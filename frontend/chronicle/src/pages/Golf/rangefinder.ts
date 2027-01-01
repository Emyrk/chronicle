import { Vector2, Vector3 } from "three";
import { clubs, simulate, type Ball, type Club, type Ground } from "./course";

// Measure on level ground with no pin or chamber boundary.
const flat = { height: 0, normal: new Vector3(0, 1, 0), lava: false };
export function fullSwing(
  name: Club,
  angle = clubs[name].loft,
  ball: Ball = "standard",
) {
  const { carry, distance } = simulate(
    new Vector2(),
    0,
    100,
    name,
    () => flat,
    null,
    undefined,
    undefined,
    angle,
    undefined,
    { ball },
  );
  return { name, carry, distance };
}
function buildBag(ball: Ball) {
  return (Object.keys(clubs) as Club[]).map((name) =>
    fullSwing(name, clubs[name].loft, ball),
  );
}
export const bags = {
  standard: buildBag("standard"),
  slippery: buildBag("slippery"),
};

export function measure(
  from: Vector2,
  to: Vector2,
  ground: Ground,
  lieHeight?: number,
  ball: Ball = "standard",
) {
  const distance = from.distanceTo(to);
  const target = ground(to.x, to.y);
  const elevation =
    target.height - (lieHeight ?? ground(from.x, from.y).height);
  const samples = Math.ceil(distance / 0.2);
  let crossing = 0;
  const point = new Vector2();
  for (let i = 1; i <= samples; i++) {
    point.lerpVectors(from, to, i / samples);
    if (ground(point.x, point.y).lava)
      crossing = Math.min(distance, ((i + 1) * distance) / samples);
  }
  // Prefer a short roll on continuous rock. Leave room for a soft landing across lava.
  const reach = distance + Math.max(0, elevation);
  const pick = bags[ball].find(({ name, carry, distance: total }) =>
    name === "Putter"
      ? !crossing && reach <= 10
      : carry >= crossing && total >= reach,
  );
  return {
    distance,
    elevation,
    crossing,
    lava: target.lava,
    pick: target.lava ? undefined : pick?.name,
  };
}

// Compute once per ball and club. Never run the full set of simulations on each drag.
const charts = new Map<
  string,
  { byAngle: Record<number, ReturnType<typeof fullSwing>>; peak: number }
>();
export function carryChart(club: Club, ball: Ball = "standard") {
  const key = ball + ":" + club;
  const cached = charts.get(key);
  if (cached) return cached;
  const byAngle: Record<number, ReturnType<typeof fullSwing>> = {};
  let peak = 5;
  for (let a = 5; a <= 75; a++) {
    byAngle[a] = fullSwing(club, a, ball);
    if (byAngle[a].carry > byAngle[peak].carry) peak = a;
  }
  const chart = { byAngle, peak };
  charts.set(key, chart);
  return chart;
}
