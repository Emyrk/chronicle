import runsCsv from "../../case-studies/zug-zug-blackwing-lair/data/runs.csv?raw";
import epicGear from "./zugZugBwlEpics.json";
import mainTanks from "./zugZugBwlMainTanks.json";
import bwlRoles from "./zugZugBwlRoles.json";

export const SPLIT = "2026-09-25";
export const MERGE = "2026-11-09";

// Epic gear looted per run, counted from loot.csv: quality 4, leaving out crafting materials (Elementium Ore,
// Nexus Crystal), plans, the Head of Nefarian quest item and the mount. A run missing here has unknown loot.
const epics: Record<string, number | undefined> = epicGear;

export type Role = "tank" | "heal" | "dps" | "other";
// Who was in each run and what they played, from attendance_roles.csv. A tank is anyone Chronicle classified as
// tanking more than two of that night's boss kills. A healer is anyone else who healed on more than half of the
// kills they were ranked on. The rest are damage dealers ("other" has no ranked kill). Characters are the dataset's aliases, never names.
const rolesBySlug: Record<string, Record<Role, string> | undefined> = bwlRoles;
const rosterOf = (slug: string) =>
  new Map(Object.entries(rolesBySlug[slug] ?? {}).flatMap(([role, aliases]) => (aliases ? aliases.split(" ").map((alias) => [alias, role as Role] as const) : [])));

// runs.csv: team,started_utc,report_slug,report,qualified,complete,players,shared_previous,clear_ms,ended_utc,kills,
// ...,clear_parse,clear_parse_precise,clear_rank,clear_sample_size,clear_status,...
// clear_parse is the server-wide clear-time parse (0-100, faster is higher) against the Blackwing Lair clears of
// the 60 days before the run. It is blank, not zero, when the site has no score.
// Teams: A early, B the evening team (one roster, then its Friday group), C its Wednesday group, D regrouped.
// The one "unassigned" run has no roster; it is drawn with the Wednesday group, whose night and start time it shares.
export const runs = runsCsv.trim().split("\n").slice(1).sort((a, b) => a.split(",")[1].localeCompare(b.split(",")[1])).map((line) => {
  const cells = line.split(",");
  const [team, started, slug, , , complete, players, , clearMs, , kills, wipes] = cells;
  const [parse, , rank, sample, status] = cells.slice(17);
  const date = started.slice(0, 10);
  const group = team[0] === "A" ? "early" : team[0] === "D" || (team[0] === "B" && date < SPLIT) ? "evening" : team[0] === "B" ? "friday" : "wednesday";
  return {
    slug,
    started,
    date,
    group,
    phase: team[0] === "B" && date < SPLIT ? "one" : group,
    players: Number(players),
    clearMs: Number(clearMs),
    kills: Number(kills),
    wipes: Number(wipes),
    complete: complete === "True",
    noRoster: team === "unassigned",
    epics: epics[slug],
    roster: rosterOf(slug),
    // The night's main tank: whoever tanked the most boss kills. Every other tank that night is an off-tank.
    mainTank: (mainTanks as Record<string, string | undefined>)[slug],
    parse: parse === "" ? undefined : { parse: Number(parse), rank: Number(rank), of: Number(sample), rough: status !== "ok" },
  } as const;
});
export type Run = (typeof runs)[number];

export const colors = { early: "#94c9e3", evening: "#e2b25a", friday: "#e2b25a", wednesday: "#c7893a" };
export const early = runs.filter((r) => r.group === "early");
export const evening = runs.filter((r) => r.group !== "early");
export const phase = (name: string) => evening.filter((r) => r.phase === name);
export const mean = (values: number[]) => Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
export const regrouped = evening.filter((r) => r.date >= MERGE);
// One row per stretch of the season. Each group raided Blackwing Lair once a week, so a row's groups add up
// to that stretch's weekly total.
export const periods = [
  { label: "Early team", when: "all season", groups: [{ name: "", color: colors.early, runs: early }] },
  { label: "Evening team, one roster", when: "Jul 31 to Sep 18", groups: [{ name: "", color: colors.evening, runs: phase("one") }] },
  {
    label: "Evening team, split",
    when: "Sep 25 to Nov 6",
    groups: [
      { name: "Fri", color: colors.friday, runs: phase("friday") },
      { name: "Wed", color: colors.wednesday, runs: phase("wednesday") },
    ],
  },
  { label: "Evening team, regrouped", when: "Nov 9 to Dec 9", groups: [{ name: "", color: colors.evening, runs: regrouped }] },
];
