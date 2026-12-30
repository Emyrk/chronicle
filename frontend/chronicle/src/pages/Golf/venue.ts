import rfc from "./ragefire-chasm-course.json?raw";
import { parseLayout } from "./layout";
import { holes, moltenHoles } from "./course";
// Golf uses one calibrated replay scene per course, independent of the player's realm.
const params = new URLSearchParams(
  location.pathname.startsWith("/golf-experiment") ? location.search : "",
);
export const molten = params.get("course") === "mc";
export const venue = molten ? "Molten Core" : "Ragefire Chasm";
export const original = params.get("course") === "original";
export const courseId = molten
  ? "molten-core"
  : original
    ? "ragefire-chasm"
    : "ragefire-chasm-8";
export const practiceMode = params.has("practice");
export const defaults = molten
  ? moltenHoles
  : original
    ? holes
    : parseLayout(rfc);
