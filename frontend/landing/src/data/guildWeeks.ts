import attendanceCsv from "../../case-studies/zug-zug-blackwing-lair/data/attendance.csv?raw";

const DAY = 86400e3;

/** Stretches of the season, split where guild-wide raiding changed. Dates are UTC Mondays; `to` is exclusive. */
export const eras = [
  { name: "Building", from: "2026-07-27", to: "2026-08-31" },
  { name: "Full strength", from: "2026-08-31", to: "2026-11-02" },
  { name: "After Forever", from: "2026-11-02", to: "2026-11-30" },
  { name: "Thinned out", from: "2026-11-30", to: "2026-12-14" },
] as const;
export type Era = (typeof eras)[number];
export const eraOf = (date: string) => eras.find((e) => date >= e.from && date < e.to) ?? eras[eras.length - 1];

/** WoW Forever launched on this day. */
export const FOREVER = "2026-11-04";

/** The guild's first Temple of Ahn'Qiraj raids: both teams went that night (US time), in their Blackwing Lair slots. */
export const AHNQIRAJ = "2026-12-02";

/** US Thanksgiving. From here to the new year is the holiday season, when players generally raid less. */
export const THANKSGIVING = "2026-11-26";

// attendance.csv: started_utc,raid,report_slug,characters,... One row per raid report of any raid the guild
// logged, with the aliases of the characters in it.
export const raids = attendanceCsv.trim().split("\n").slice(1).map((line) => {
  const [started, raid, , characters] = line.split(",");
  return { started, raid, characters: characters.split(" ") };
});
const firstDay = raids.reduce((min, r) => (r.started < min ? r.started : min), raids[0].started).slice(0, 10);
const lastDay = raids.reduce((max, r) => (r.started > max ? r.started : max), raids[0].started).slice(0, 10);

const monday = (iso: string) => {
  const t = Date.parse(iso.slice(0, 10));
  return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
};

/** Guild-wide raiding per week (UTC, Monday to Sunday): raids logged and different characters seen. */
export const guildWeeks = [...new Set(raids.map((r) => monday(r.started)))].sort().map((week) => {
  const inWeek = raids.filter((r) => monday(r.started) === week);
  const end = new Date(Date.parse(week) + 6 * DAY).toISOString().slice(0, 10);
  return {
    week,
    raids: inWeek.length,
    characters: new Set(inWeek.flatMap((r) => r.characters)).size,
    // The data starts and ends mid-week.
    partial: week < firstDay || end > lastDay,
  };
});
export type GuildWeek = (typeof guildWeeks)[number];
