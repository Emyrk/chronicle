import { useState } from "react";
import { ALGALON, GOLD, algalon, algalonKill, bosses, clock, day, fill, groupOf, groups, hours, mean, tuggin10, tuggin25, pulls, pullsOf, report, runOf, runs, shortBoss, type Group, type Pull, type Run } from "../data/ulduar";
import { StudySection } from "./StudySection";

// Every Algalon night in order, each with the team that pulled. Two groups of one team on the same night share a night.
const nights: { run: Run; group: Group; rows: Pull[] }[] = [];
for (const run of runs) {
  const rows = pullsOf(run).filter((p) => p.boss === ALGALON);
  const open = nights.find((night) => night.group === groupOf(run) && day(night.run.start) === day(run.start));
  if (open) open.rows.push(...rows);
  else if (rows.length > 0) nights.push({ run, group: groupOf(run), rows });
}
const number = (pull: Pull) => algalon.indexOf(pull) + 1;

// The chart's ceiling, in milliseconds. No pull ran past six minutes.
const TOP = 6 * 60000;
const GRID = [2, 4, 6];

const before = (items: typeof tuggin10) => items.flatMap(pullsOf).filter((p) => p.boss === ALGALON && p.start < algalonKill.start);
const killPull = before(tuggin10).length + 1;
const bigNights = nights.filter((night) => night.group.key === "tuggin25");
const bigWipes = tuggin25.flatMap(pullsOf).filter((p) => p.boss === ALGALON);
const average = (rows: Pull[]) => clock(mean(rows.map((p) => p.ms)));
const lastWipe = algalon[algalon.indexOf(algalonKill) - 1];

/** Share of the raid alive through one pull, as an SVG path over a 0..1000 by 0..100 box. */
function survival(pull: Pull, span: number) {
  const events = pull.people
    .flatMap((person) => [...person.deaths.map((t) => ({ t, name: person.name, dead: true })), ...person.revives.map((t) => ({ t, name: person.name, dead: false }))])
    .sort((a, b) => a.t - b.t);
  const dead = new Set<string>();
  let path = "M0 0";
  for (const event of events) {
    if (event.dead) dead.add(event.name);
    else dead.delete(event.name);
    path += ` H${(1000 * event.t) / span} V${(100 * dead.size) / pull.people.length}`;
  }
  return `${path} H${(1000 * pull.ms) / span}`;
}

/** All 64 Algalon pulls, and how the kill differed from the wipes around it. */
export function UlduarAlgalon() {
  const [picked, setPicked] = useState(lastWipe);
  const [hover, setHover] = useState<Pull | null>(null);
  const shown = hover ?? picked;
  const shownGroup = groupOf(runOf(shown));
  const span = Math.max(algalonKill.ms, picked.ms);
  return (
    <StudySection
      id="algalon"
      title={`${algalon.length} pulls on Algalon`}
      insight={`The kill came on pull ${killPull}`}
      takeaway={`Tuggin n Zuggin’s 10-player groups needed three nights. The kill took ${clock(algalonKill.ms)}. Its 25-player raid has ${bigWipes.length} wipes and no kill yet. Its pulls now last about a minute longer than on its first night.`}
    >
      <p className="leading-7 text-foreground">
        Each bar is one pull and its height is how long the raid lasted. The Tuggin n Zuggin 25 averaged {average(bigNights[0].rows)} on its first night, {average(bigNights[1].rows)} on
        its second and {average(bigNights[2].rows)} on its third.
      </p>
      <p aria-live="polite" className="mt-3 min-h-10 text-sm text-stone-300 sm:min-h-5">
        Pull {number(shown)} · {shownGroup.name} · {day(shown.start)} · {shown.win ? "kill" : "wipe"} at {clock(shown.ms)}
        {shown.deaths.length > 0 && ` · first death ${clock(shown.deaths[0])}`}
      </p>
      <div className="styled-scrollbar mt-2 overflow-x-auto pb-1 pt-2">
        <div className="relative flex min-w-[46rem] gap-4 pl-9" onMouseLeave={() => setHover(null)}>
          {GRID.map((minutes) => (
            <div key={minutes} className="pointer-events-none absolute inset-x-0 border-t border-white/10" style={{ top: `${(1 - (minutes * 60000) / TOP) * 9}rem` }}>
              <span className="absolute left-0 -translate-y-1/2 bg-background pr-1 text-xs tabular-nums text-muted-foreground">{minutes}:00</span>
            </div>
          ))}
          {nights.map(({ run, group, rows }) => (
            <div key={run.slug} style={{ flexGrow: rows.length, flexBasis: 0 }} className="min-w-0">
              <div className="flex h-36 items-end gap-[3px] border-b border-white/20">
                {rows.map((pull) => (
                  <button
                    key={pull.start}
                    type="button"
                    aria-label={`Pull ${number(pull)}, ${pull.win ? "kill" : "wipe"} at ${clock(pull.ms)}`}
                    aria-pressed={pull === picked}
                    onMouseEnter={() => setHover(pull)}
                    onFocus={() => setHover(pull)}
                    onClick={() => setPicked(pull)}
                    className="flex h-full min-w-0 flex-1 cursor-pointer items-end outline-none focus-visible:ring-1 focus-visible:ring-white"
                  >
                    <span
                      className={`block w-full rounded-t-[2px] ${pull === shown ? "brightness-125" : ""}`}
                      style={{ height: `${(100 * pull.ms) / TOP}%`, background: pull.win ? GOLD : group.color, boxShadow: pull === picked ? "0 0 0 1px #fff" : undefined }}
                    />
                  </button>
                ))}
              </div>
              <a href={report(run.slug)} className="mt-1.5 block whitespace-nowrap text-[11px] leading-4 hover:underline">
                <span className="block font-semibold" style={{ color: group.color }}>{day(run.start)}</span>
                <span className="block text-muted-foreground">{group.short}</span>
              </a>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6 rounded-lg border border-white/15 bg-background p-3 sm:p-5">
        <h3 className="font-semibold">
          Raid alive · <span style={{ color: GOLD }}>the kill</span>
          {picked !== algalonKill && (
            <>
              {" "}
              against <span style={{ color: groupOf(runOf(picked)).color }}>pull {number(picked)}</span>
            </>
          )}
        </h3>
        <div className="relative mt-3 pl-10">
          {[100, 50, 0].map((share) => (
            <span key={share} className="absolute left-0 -translate-y-1/2 text-xs tabular-nums text-muted-foreground" style={{ top: `${100 - share}%` }}>
              {share}%
            </span>
          ))}
          <svg viewBox="0 -3 1000 106" preserveAspectRatio="none" className="h-32 w-full" role="img" aria-label="Share of the raid alive over the pull, from recorded deaths and revivals">
            <path d="M0 50H1000" stroke="#ffffff22" vectorEffect="non-scaling-stroke" />
            <path d="M0 100H1000" stroke="#ffffff33" vectorEffect="non-scaling-stroke" />
            {picked !== algalonKill && <path d={survival(picked, span)} stroke={groupOf(runOf(picked)).color} strokeWidth={2} vectorEffect="non-scaling-stroke" fill="none" />}
            <path d={survival(algalonKill, span)} stroke={GOLD} strokeWidth={2.5} vectorEffect="non-scaling-stroke" fill="none" />
          </svg>
        </div>
        <div className="flex justify-between pl-10 pt-1 text-xs tabular-nums text-muted-foreground">
          <span>0:00</span>
          <span>{clock(span / 2)}</span>
          <span>{clock(span)}</span>
        </div>
        <p className="mt-3 text-sm leading-6 text-stone-300">
          On the kill the raid lost one player at {clock(algalonKill.deaths[0])} and nobody else until {clock(algalonKill.deaths[1])}. On the wipe before it, the second death came at{" "}
          {clock(lastWipe.deaths[1])}. Click any bar above to compare that pull.
        </p>
      </div>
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
