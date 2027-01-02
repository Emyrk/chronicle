import { Vector2 } from "three";
import rfc from "./ragefire-chasm-course.json?raw";
import { parseLayout } from "./layout";
import { holes, moltenHoles } from "./course";
// Golf uses one calibrated replay scene per course, independent of the player's realm.
const params = new URLSearchParams(
  location.pathname.startsWith("/golf-experiment") ? location.search : "",
);
export const courses = [
  {
    key: "rfc",
    name: "Ragefire Chasm",
    id: "ragefire-chasm-8",
    draft: ".rfc8",
    namespace: "vanillaplus",
    mapId: 389,
  },
  {
    key: "deadmines",
    name: "Deadmines",
    id: "deadmines",
    draft: ".deadmines",
    namespace: "forever",
    mapId: 36,
  },
  {
    key: "zf",
    name: "Zul'Farrak",
    id: "zul-farrak",
    draft: ".zf",
    namespace: "forever",
    mapId: 209,
  },
  {
    key: "mc",
    name: "Molten Core",
    id: "molten-core",
    draft: "",
    namespace: "turtle",
    mapId: 409,
  },
  {
    key: "original",
    name: "Ragefire Chasm",
    id: "ragefire-chasm",
    draft: ".rfc",
    namespace: "vanillaplus",
    mapId: 389,
  },
] as const;
export const course =
  courses.find((c) => c.key === params.get("course")) ?? courses[0];
export const molten = course.key === "mc";
export const venue = course.name;
export const courseId = course.id;
export const practiceMode = params.has("practice");

function initialHoles(): typeof holes {
  switch (course.key) {
    case "deadmines":
    case "zf": {
      // Start on the entrance road in Zul'Farrak or near Rhahk'Zor in Deadmines.
      const zf = course.key === "zf";
      return [
        {
          name: "Hole 1",
          tee: zf ? new Vector2(158, 364) : new Vector2(-266, 53),
          cup: zf ? new Vector2(161, 340) : new Vector2(-246, 53),
          par: 3,
          club: "Wedge",
          wind: new Vector2(),
        },
      ];
    }
    case "mc":
      return moltenHoles;
    case "original":
      return holes;
    case "rfc":
      return parseLayout(rfc);
  }
}
export const defaults = initialHoles();
