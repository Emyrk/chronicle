import runs from "./zugZugAttendance.json";

export const teams = ["All BWL", "Early UTC", "Evening UTC"];
const labels = ["Early UTC", "Friday", "Wednesday", "Regrouped"];
const history = runs.map((group) =>
  group.map((run) => ({ date: run.date, names: new Set(run.names) })),
);

// No borrowing attendance from another raid night, even during the split.
export function attendanceAt(monday: string, filter: number) {
  const end = new Date(Date.parse(monday) + 7 * 86400000)
    .toISOString()
    .slice(0, 10);
  const windows = history.flatMap((group, i) => {
    const team = i === 0 ? 1 : 2;
    if (filter && filter !== team) return [];
    if ((i === 1 || i === 2) && monday >= "2026-11-09") return [];
    const raids = group.filter((r) => r.date < end).slice(-4);
    if (!raids.length) return [];
    const counts = new Map<string, number>();
    for (const raid of raids)
      for (const name of raid.names)
        counts.set(name, (counts.get(name) ?? 0) + 1);
    const core = new Set(
      [...counts.keys()].filter(
        (name) => raids.length === 4 && (counts.get(name) ?? 0) >= 3,
      ),
    );
    return [{ label: labels[i], team, raids, core }];
  });
  const present = new Set(
    windows.flatMap((w) =>
      w.raids.filter((r) => r.date >= monday).flatMap((r) => [...r.names]),
    ),
  );
  const groupCore = (team: number) =>
    new Set(windows.filter((w) => w.team === team).flatMap((w) => [...w.core]));
  const early = groupCore(1),
    evening = groupCore(2);
  const core = new Set([...early, ...evening]);
  const active = [...present].filter((name) => core.has(name)).length;
  const ready = (team: number) =>
    windows.some((w) => w.team === team) &&
    windows.every((w) => w.team !== team || w.raids.length === 4);
  const complete =
    windows.length > 0 && windows.every((w) => w.raids.length === 4);
  return {
    windows,
    present,
    core,
    active,
    early,
    evening,
    complete,
    counts: [
      ready(1) ? early.size : null,
      ready(2) ? evening.size : null,
      complete ? core.size : null,
    ],
  };
}
