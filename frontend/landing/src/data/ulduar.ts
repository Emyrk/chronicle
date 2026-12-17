import snapshot from "../../case-studies/zug-zug-ulduar/snapshot.json";
import { trackedTenantUrl } from "../trackedLinks";
import { lockoutWeeks } from "./ulduarWeeks";

export interface Member {
  name: string;
  job: string;
  role: string;
}
export interface Run {
  slug: string;
  start: string;
  size: string;
  team: string;
  /** Bosses killed, out of all 14 in the raid. */
  kills: number;
  /** When each of those bosses died, in any mode. */
  killed: { boss: string; start: string }[];
  wipes: number;
  roster: Member[];
}
export interface Pull {
  slug: string;
  boss: string;
  start: string;
  ms: number;
  win: boolean;
  /** A kill is hard, normal or intermediate (part of the hard mode), or unknown when its report names no mode at all; Algalon is standalone. */
  mode: string;
  /** Milliseconds into the pull of every player death. */
  deaths: number[];
  /** Algalon pulls only: the share of his health left when the pull ended, 0 to 100. */
  left?: number;
  /** Algalon pulls only: who was seen in the fight, and when each died or was revived. */
  people: { name: string; deaths: number[]; revives: number[] }[];
}

export const runs: Run[] = [...snapshot.runs].sort((a, b) => a.start.localeCompare(b.start));
export const pulls: Pull[] = snapshot.pulls;

/** The ten fights with a harder version, in raid order. Algalon has only the one. */
export const bosses = ["Flame Leviathan", "XT-002 Deconstructor", "Assembly of Iron", "Hodir", "Thorim", "Freya", "Mimiron", "General Vezax", "Yogg-Saron", "Algalon the Observer"];
export const ALGALON = bosses[9];
export const shortBoss = (boss: string) => boss.replace(" Deconstructor", "").replace(" the Observer", "").replace(" the Furnace Master", "");

/** Hard-mode kills are violet everywhere on the page, so they never read as a team colour. */
export const HARD = "#b48cf2";
export const WIPE = "#e07a5f";
export const GOLD = "#ffd100";

/**
 * The guild's four weekly raids. Its two raid teams share almost no characters: Tuggin n Zuggin (NA) and
 * zEUg zEUg (EU). Each runs a 25-player raid and its own 10-player groups. `short` is for tight chart labels.
 */
export const groups = [
  { key: "tuggin25", team: "tuggin", size: "25", name: "Tuggin n Zuggin 25", short: "NA 25", color: "#94c9e3" },
  { key: "tuggin10", team: "tuggin", size: "10", name: "Tuggin n Zuggin 10", short: "NA 10", color: "#94c9e3" },
  { key: "zeug25", team: "zeug", size: "25", name: "zEUg zEUg 25", short: "EU 25", color: "#e2b25a" },
  { key: "zeug10", team: "zeug", size: "10", name: "zEUg zEUg 10", short: "EU 10", color: "#e2b25a" },
] as const;
export type Group = (typeof groups)[number];
export const groupOf = (run: Run) => groups.find((g) => g.team === run.team && g.size === run.size)!;
export const runsOf = (group: Group) => runs.filter((run) => groupOf(run) === group);
export const [tuggin25, tuggin10, zeug25, zeug10] = groups.map(runsOf);

const bySlug = new Map(runs.map((run) => [run.slug, run]));
export const runOf = (pull: Pull) => bySlug.get(pull.slug)!;
const pullsBySlug = new Map<string, Pull[]>();
for (const pull of pulls) pullsBySlug.set(pull.slug, [...(pullsBySlug.get(pull.slug) ?? []), pull]);
export const pullsOf = (run: Run) => pullsBySlug.get(run.slug) ?? [];

/** Hard-mode kills in one raid, out of nine. */
export const hardKills = (run: Run) => pullsOf(run).filter((p) => p.win && p.mode === "hard").length;

/** A report that names no mode on any kill: its kills are real, their difficulty is unknown. */
export const unmarked = (run: Run) => pullsOf(run).some((p) => p.win && p.mode === "unknown");

export const weeks = lockoutWeeks(runs).length;
export const characters = new Set(runs.flatMap((run) => run.roster.map((m) => m.name)));
export const namesOf = (items: Run[]) => new Set(items.flatMap((run) => run.roster.map((m) => m.name)));

export const algalon = pulls.filter((p) => p.boss === ALGALON);
/** Every Algalon kill, oldest first. */
export const algalonKills = algalon.filter((p) => p.win);

export const report = (slug: string) => trackedTenantUrl(`https://chromie.chronicleclassic.com/instances/${slug}`, "featured_raid_report");

/** Minutes and seconds. */
export function clock(ms: number) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
/** Hours and minutes, for totals. */
export function hours(ms: number) {
  const minutes = Math.round(ms / 60000);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}
// Dates are shown in UTC so the prerendered page and the browser agree.
const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const day = (iso: string) => dayFormat.format(Date.parse(iso));
export const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** The nine fights with a hard mode: every boss on the list but Algalon. */
/** A filled swatch for a raid: solid for 25-player, hatched for 10-player, the way lines are solid and dashed. */
export const fill = (group: Group) =>
  group.size === "25" ? group.color : `repeating-linear-gradient(135deg, ${group.color} 0 3px, color-mix(in srgb, ${group.color} 35%, transparent) 3px 6px)`;
export const hardBosses = bosses.slice(0, 9);
/** A raid's first hard-mode kill of each boss, in the order they came. */
export const firstHard = (group: Group) => {
  const first = new Map<string, Pull>();
  for (const pull of runsOf(group).flatMap(pullsOf).sort((a, b) => a.start.localeCompare(b.start)))
    if (pull.win && pull.mode === "hard" && !first.has(pull.boss)) first.set(pull.boss, pull);
  return first;
};
export const firsts = groups.map(firstHard);
/** Every boss in the raid, in the order the raid meets them. */
export const allBosses = ["Flame Leviathan", "Ignis the Furnace Master", "Razorscale", "XT-002 Deconstructor", "Assembly of Iron", "Kologarn", "Auriaya", "Hodir", "Thorim", "Freya", "Mimiron", "General Vezax", "Yogg-Saron", ALGALON];
/** A raid's first kill of each boss in any mode, in the order they came. */
export const firstAny = (group: Group) => {
  const kills = runsOf(group).flatMap((run) => run.killed.map((kill) => ({ slug: run.slug, ...kill })));
  const first = new Map<string, (typeof kills)[number]>();
  for (const kill of kills.sort((a, b) => a.start.localeCompare(b.start))) if (!first.has(kill.boss)) first.set(kill.boss, kill);
  return first;
};
