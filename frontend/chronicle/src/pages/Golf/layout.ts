import { Vector2 } from "three";
import { clubs, type Ground, type Club, type holes } from "./course";

export type Layout = typeof holes;
export type Hole = Layout[number];
export const draftKey = "golf.course.draft.v1";
export function serialize(layout: Layout) {
  return JSON.stringify({ version: 1, holes: layout }, null, 2);
}
export function parseLayout(text: string): Layout {
  const data = JSON.parse(text);
  if (
    data.version !== 1 ||
    !Array.isArray(data.holes) ||
    !data.holes.length ||
    data.holes.length > 9
  )
    throw Error("Expected a course with 1–9 holes.");
  function point(p: Vector2) {
    if (
      !Number.isFinite(p?.x) ||
      !Number.isFinite(p?.y) ||
      Math.abs(p.x) > 1000 ||
      Math.abs(p.y) > 1000
    )
      throw Error("Invalid coordinates.");
    return new Vector2(p.x, p.y);
  }
  return data.holes.map((h: Hole) => {
    if (
      typeof h.name !== "string" ||
      h.name.length > 32 ||
      !Number.isInteger(h.par) ||
      h.par < 2 ||
      h.par > 6 ||
      typeof h.club !== "string" ||
      !Object.hasOwn(clubs, h.club)
    )
      throw Error("Invalid hole details.");
    const wind = point(h.wind);
    if (wind.length() > 20) throw Error("Invalid wind.");
    return {
      tee: point(h.tee),
      cup: point(h.cup),
      name: h.name,
      par: h.par,
      club: h.club as Club,
      wind,
    };
  });
}
export function problem(p: Vector2, ground: Ground) {
  const hit = ground(p.x, p.y);
  if (!Number.isFinite(hit.height)) return "Outside the playable map";
  if (hit.lava) return "Lava";
  if (hit.normal.y < 0.8) return "Too steep";
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6;
    const edge = ground(
      p.x + 0.65 * Math.cos(angle),
      p.y + 0.65 * Math.sin(angle),
    );
    if (edge.lava || Math.abs(edge.height - hit.height) > 0.6)
      return "Too close to a ledge";
  }
  return "";
}
export function validate(h: Hole, ground: Ground) {
  const tee = problem(h.tee, ground);
  if (tee) return "Move tee · " + tee;
  const cup = problem(h.cup, ground);
  if (cup) return "Move cup · " + cup;
  return h.tee.distanceTo(h.cup) < 2
    ? "Place the cup at least 2 m from the tee"
    : "";
}
