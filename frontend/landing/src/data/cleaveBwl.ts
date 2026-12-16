import data from "./cleaveBwl.json";
import { makeStudy } from "./speedrunStudy";

/** Cleave's Blackwing Lair record on OctoWoW. */
export const cleave = makeStudy(data, "octo");
