import deadmines from "./deadmines-course.json?raw";
import rfc from "./ragefire-chasm-course.json?raw";
import { parseLayout, type Layout } from "./layout";
import { holes, moltenHoles } from "./course";

// Golf uses one calibrated replay scene per course, independent of the player's realm.
export type Venue = {
  key: "rfc" | "deadmines" | "mc" | "original";
  name: string;
  id: string;
  draft: string;
  namespace: string;
  mapId: number;
  holes: Layout;
};
const ragefire: Venue = {
  key: "rfc",
  name: "Ragefire Chasm",
  id: "ragefire-chasm-8",
  draft: ".rfc8",
  namespace: "vanillaplus",
  mapId: 389,
  holes: parseLayout(rfc),
};
const mines: Venue = {
  key: "deadmines",
  name: "Deadmines",
  id: "deadmines",
  draft: ".deadmines",
  namespace: "forever",
  mapId: 36,
  holes: parseLayout(deadmines),
};
/** Every layout in the editor, including private experiments. */
export const courses: Venue[] = [
  ragefire,
  mines,
  {
    key: "mc",
    name: "Molten Core",
    id: "molten-core",
    draft: "",
    namespace: "turtle",
    mapId: 409,
    holes: moltenHoles,
  },
  {
    key: "original",
    name: "Ragefire Chasm",
    id: "ragefire-chasm",
    draft: ".rfc",
    namespace: "vanillaplus",
    mapId: 389,
    holes,
  },
];

export type Course = Venue & {
  /** Matches the scoring service's version of this layout. */
  version: string;
  slug: string;
  tagline: string;
};
/** Courses open to players. The total leaderboard adds up all of them. */
export const publishedCourses: Course[] = [
  {
    ...ragefire,
    version: "rfc-v1",
    slug: "ragefire-chasm",
    tagline: "Mind the lava.",
  },
  {
    ...mines,
    version: "deadmines-v1",
    slug: "deadmines",
    tagline: "Tee off in the tunnels and finish at the docks.",
  },
];
export function publishedCourse(version: string) {
  return publishedCourses.find((c) => c.version === version);
}
export function coursePath(course: Course) {
  return "/golf/courses/" + course.slug;
}
/** A course's full leaderboard, or the overall one. */
export function boardPath(course?: Course) {
  return "/golf/leaderboards" + (course ? "/" + course.slug : "");
}
export function coursePar(course: Venue) {
  return course.holes.reduce((sum, hole) => sum + hole.par, 0);
}
/** Par across every published course, for the overall leaderboard. */
export const clubPar = publishedCourses.reduce((sum, c) => sum + coursePar(c), 0);
export function courseLength(course: Venue) {
  return course.holes.reduce((sum, h) => sum + h.tee.distanceTo(h.cup), 0);
}

/** The editor picks its course and practice mode from the page address. */
export function experiment(search: string) {
  const params = new URLSearchParams(search);
  return {
    course: courses.find((c) => c.key === params.get("course")) ?? courses[0],
    practiceMode: params.has("practice"),
  };
}
