import { useState } from "react";
import { ALGALON, GOLD, algalon, algalonKill, bosses, clock, day, fill, groupOf, groups, hours, tuggin10, pulls, pullsOf, runOf, runs, shortBoss, type Group, type Pull, type Run } from "../data/ulduar";
import { Star } from "lucide-react";
import { lockoutWeeks } from "../data/ulduarWeeks";
import { StudySection } from "./StudySection";
import { UlduarTeamTabs, useUlduarTeam } from "./UlduarTeamTabs";

// One column per weekly lockout, from the first week anyone pulled Algalon.
const allWeeks = lockoutWeeks(runs);
const algalonWeeks = allWeeks.slice(allWeeks.findIndex(({ entries }) => entries.some((run) => pullsOf(run).some((p) => p.boss === ALGALON))));
// What one raid did on Algalon in one week: its wipes and how low it got him on its best pull.
const week = (group: Group, entries: Run[]) => {
  const rows = entries.filter((run) => groupOf(run) === group).flatMap((run) => pullsOf(run).filter((p) => p.boss === ALGALON));
  if (rows.length === 0) return null;
  return { wipes: rows.filter((p) => !p.win).length, left: Math.min(...rows.map((p) => p.left ?? 100)), kill: rows.some((p) => p.win) };
};
const teamCharts = [0, 1].map((team) => {
  const rows = [groups[team * 2], groups[team * 2 + 1]].map((group) => ({ group, cells: algalonWeeks.map(({ entries }) => week(group, entries)) }));
  const [big, small] = rows.map(({ cells }) => {
    const seen = cells.flatMap((cell) => (cell ? [cell] : []));
    return { wipes: seen.reduce((sum, cell) => sum + cell.wipes, 0), nights: seen.length, best: Math.min(100, ...seen.map((cell) => cell.left)), kill: seen.some((cell) => cell.kill) };
  });
  return { rows, big, small };
});
const most = Math.max(...teamCharts.flatMap(({ rows }) => rows.flatMap(({ cells }) => cells.map((cell) => cell?.wipes ?? 0))));
const killPull = tuggin10.flatMap(pullsOf).filter((p) => p.boss === ALGALON && p.start <= algalonKill.start).length;
const percent = (left: number) => `${Math.round(left)}%`;
const texts = [
  {
    insight: `One kill in 10-player, ${percent(teamCharts[0].big.best)} left in 25`,
    takeaway: `The 10-player groups killed Algalon on November 23, on pull ${killPull}. The 25 has ${teamCharts[0].big.wipes} wipes over ${teamCharts[0].big.nights} nights and its best pull left him at ${percent(teamCharts[0].big.best)}.`,
  },
  {
    insight: `${teamCharts[1].small.wipes} pulls, ${percent(teamCharts[1].small.best)} left`,
    takeaway: `The 10 pulled Algalon ${teamCharts[1].small.wipes} times on November 12 and got him to ${percent(teamCharts[1].small.best)}. The 25 has not pulled him.`,
  },
];
const x = (i: number) => (100 * (i + 0.5)) / algalonWeeks.length;
const dash = (group: Group) => (group.size === "25" ? undefined : "5 4");

function TeamChart({ team }: { team: number }) {
  const { rows } = teamCharts[team];
  return (
    <figure>
      <h3 className="font-semibold">Algalon’s health left on the best pull of the week</h3>
      <div className="relative ml-10 mt-8 h-44">
        {[100, 50, 0].map((left) => (
          <div key={left} className="absolute inset-x-0 border-t border-white/10" style={{ top: `${100 - left}%` }}>
            <span className="absolute -left-10 -translate-y-1/2 text-xs tabular-nums text-muted-foreground">{left}%</span>
          </div>
        ))}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute size-full overflow-visible" fill="none">
          {rows.map(({ group, cells }) => (
            <path
              key={group.key}
              d={cells.flatMap((cell, i) => (cell ? [`${x(i)} ${100 - cell.left}`] : [])).map((point, i) => `${i ? "L" : "M"}${point}`).join(" ")}
              stroke={group.color}
              strokeWidth={group.size === "25" ? 3 : 2}
              strokeDasharray={dash(group)}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {rows.map(({ group, cells }) =>
          cells.map((cell, i) =>
            cell ? (
              <span key={`${group.key}-${i}`} className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center" style={{ left: `${x(i)}%`, top: `${100 - cell.left}%` }}>
                {cell.kill ? <Star aria-hidden="true" className="size-5" style={{ color: GOLD, fill: GOLD }} /> : <span className="size-2.5 rounded-full border border-background" style={{ background: group.color }} />}
                <span className={`absolute whitespace-nowrap text-xs font-semibold tabular-nums ${group.size === "25" ? "bottom-full mb-0.5" : "top-full mt-0.5"}`} style={{ color: cell.kill ? GOLD : group.color }}>
                  {cell.kill ? "Kill" : percent(cell.left)}
                </span>
              </span>
            ) : null,
          ),
        )}
      </div>
      <h3 className="mt-10 font-semibold">Wipes on Algalon that week</h3>
      <div className="relative ml-10 mt-6 h-24 border-b border-white/15">
        {algalonWeeks.map(({ start }, i) => (
          <div key={start} className="absolute bottom-0 flex h-full -translate-x-1/2 items-end gap-0.5 sm:gap-1" style={{ left: `${x(i)}%` }}>
            {rows.map(({ group, cells }) =>
              cells[i] ? (
                <span key={group.key} className="flex h-full w-3 flex-col items-center justify-end sm:w-5" title={`${group.name}: ${cells[i].wipes} wipes`}>
                  <span className="text-xs font-semibold tabular-nums" style={{ color: group.color }}>{cells[i].wipes}</span>
                  <span className="w-full rounded-t-[2px]" style={{ height: `${(80 * cells[i].wipes) / most}%`, background: fill(group) }} />
                </span>
              ) : null,
            )}
          </div>
        ))}
      </div>
      <div className="relative ml-10 mt-1 h-5">
        {algalonWeeks.map(({ start }, i) => (
          <span key={start} className={`absolute -translate-x-1/2 whitespace-nowrap text-xs tabular-nums text-muted-foreground ${i % 2 ? "max-sm:hidden" : ""}`} style={{ left: `${x(i)}%` }}>
            {day(start)}
          </span>
        ))}
      </div>
      <figcaption className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
        {rows.map(({ group }) => (
          <span key={group.key} className="flex items-center gap-2">
            <svg aria-hidden="true" width="28" height="6" className="shrink-0">
              <path d="M0 3H28" stroke={group.color} strokeWidth={group.size === "25" ? 3 : 2} strokeDasharray={dash(group)} />
            </svg>
            <span className="size-3 rounded-[2px]" style={{ background: fill(group) }} />
            <span style={{ color: group.color }}>{group.size}-player</span>
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <Star aria-hidden="true" className="size-4" style={{ color: GOLD, fill: GOLD }} />
          Kill
        </span>
        <span>Weeks start on Wednesday.</span>
      </figcaption>
    </figure>
  );
}

/** Each team on Algalon, week by week: how low its best pull got him and how many times it wiped. */
export function UlduarAlgalon() {
  const open = useUlduarTeam();
  return (
    <StudySection id="algalon" title="Algalon" insight={texts[open].insight} takeaway={texts[open].takeaway}>
      <p className="mb-4 leading-7 text-foreground">
        {algalon.length} pulls, one kill. Health left is the damage Algalon took on a pull against his full health.
      </p>
      <UlduarTeamTabs>{(i) => <TeamChart team={i} />}</UlduarTeamTabs>
    </StudySection>
  );
}

// A wipe costs its combat time, then the reset: from the end of the pull to the start of the next pull on that boss
// that night, which is the run back and rebuffing. The last wipe of a night has no next pull and no reset.
const reset = new Map<Pull, number>();
for (const run of runs)
  for (const boss of bosses) {
    const rows = pullsOf(run).filter((p) => p.boss === boss).sort((a, b) => a.start.localeCompare(b.start));
    rows.forEach((p, i) => reset.set(p, rows[i + 1] ? Math.max(0, Date.parse(rows[i + 1].start) - Date.parse(p.start) - p.ms) : 0));
  }
const timings = [
  { tab: "Total", unit: "from pull to next pull", bar: "time from the start of each wipe to the start of the next pull on that boss", ms: (p: Pull) => p.ms + reset.get(p)! },
  { tab: "Wipe combat time", unit: "in combat", bar: "time in combat on pulls that ended in a wipe", ms: (p: Pull) => p.ms },
  { tab: "Wipe reset time", unit: "resetting", bar: "time from the end of each wipe to the start of the next pull on that boss", ms: (p: Pull) => reset.get(p)! },
].map((timing) => {
  // Wipes per boss, split by team, longest first.
  const rows = bosses
    .map((boss) => {
      const wipes = pulls.filter((p) => p.boss === boss && !p.win).map((p) => ({ ms: timing.ms(p), group: groupOf(runOf(p)) }));
      const sum = (items: typeof wipes) => items.reduce((total, p) => total + p.ms, 0);
      return { boss, count: wipes.length, ms: sum(wipes), parts: groups.map((group) => ({ group, ms: sum(wipes.filter((p) => p.group === group)), count: wipes.filter((p) => p.group === group).length })) };
    })
    .sort((x, y) => y.ms - x.ms);
  return { ...timing, rows, totalMs: rows.reduce((total, row) => total + row.ms, 0) };
});
const totalWipes = timings[0].rows.reduce((sum, row) => sum + row.count, 0);
type Part = (typeof timings)[number]["rows"][number]["parts"][number];

/** Where the time lost to wipes went, boss by boss: in combat, resetting, or both. */
export function UlduarWipes() {
  const [mode, setMode] = useState(0);
  const [hover, setHover] = useState<{ boss: string; part: Part } | null>(null);
  const { rows: wipeRows, totalMs, unit, bar } = timings[mode];
  const [longest, second] = wipeRows;
  return (
    <StudySection
      id="wipes"
      title="Where the wipes went"
      insight={`${shortBoss(longest.boss)} cost the most`}
      takeaway={`${longest.count} wipes on ${shortBoss(longest.boss)} took ${hours(longest.ms)} ${unit}, ${clock(longest.ms / longest.count)} each. ${shortBoss(second.boss)} is next: ${second.count} wipes, ${hours(second.ms)}, ${clock(second.ms / second.count)} each.`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="leading-7 text-foreground">
          {totalWipes} wipes, {hours(totalMs)} {unit}, on the nine hard-mode bosses and Algalon.
        </p>
        <div role="tablist" aria-label="What to time" className="flex rounded-md border border-white/15 p-0.5 text-sm">
          {timings.map((timing, i) => (
            <button
              key={timing.tab}
              type="button"
              role="tab"
              aria-selected={i === mode}
              onClick={() => setMode(i)}
              className={`cursor-pointer rounded px-3 py-1 font-semibold ${i === mode ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {timing.tab}
            </button>
          ))}
        </div>
      </div>
      <p aria-live="polite" className="mt-3 min-h-5 text-sm text-stone-300">
        {hover ? `${hover.boss} · ${hover.part.group.name} · ${hover.part.count} wipes · ${hours(hover.part.ms)}` : `Bar length: ${bar}.`}
      </p>
      <ul className="mt-2 space-y-1.5" onMouseLeave={() => setHover(null)}>
        {wipeRows.map(({ boss, count, ms, parts }) => (
          <li key={boss} className="grid grid-cols-[6.5rem_minmax(0,1fr)_7.5rem] items-center gap-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)_8.5rem]">
            <span className="truncate text-stone-300">{shortBoss(boss)}</span>
            <span className="flex h-5">
              {parts.map((part) => (
                <span
                  key={part.group.key}
                  onMouseEnter={() => setHover({ boss, part })}
                  className="h-full border-r border-background last:border-r-0 hover:brightness-125"
                  style={{ width: `${(100 * part.ms) / longest.ms}%`, background: fill(part.group) }}
                />
              ))}
            </span>
            <span className="text-right tabular-nums">
              <span className="font-semibold">{hours(ms)}</span>
              <span className="text-muted-foreground"> · {count}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {groups.map((group) => (
          <span key={group.key} className="flex items-center gap-1.5">
            <span className="size-3 rounded-[2px]" style={{ background: fill(group) }} />
            {group.name}
          </span>
        ))}
        <span>Right: time · wipes</span>
      </p>
    </StudySection>
  );
}
