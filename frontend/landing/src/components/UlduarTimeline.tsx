import { Star } from "lucide-react";
import { useState } from "react";
import { ALGALON, GOLD, HARD, algalonKill, day, groupOf, groups, hardKills, pullsOf, report, runs, unknownKills, type Group, type Run } from "../data/ulduar";
import { lockoutWeeks } from "../data/ulduarWeeks";

// One column per weekly lockout, one row per raid. A week's raids sit side by side in its cell, so two raids in
// one week never overlap.
const weeks = lockoutWeeks(runs);
const teams = [{ rows: groups.slice(0, 2) }, { rows: groups.slice(2) }];
// A report that leaves the mode off most kills: the hard kills it does name are a floor, shown as "4+".
// With none named at all it is a "?".
const partial = (run: Run) => unknownKills(run) >= 5;
const count = (run: Run) => (partial(run) ? (hardKills(run) ? `${hardKills(run)}+` : "?") : `${hardKills(run)}`);
const pulledAlgalon = (run: Run) => pullsOf(run).some((p) => p.boss === ALGALON);

// The hover card only renders after a hover or tap, so it can use the reader's own time zone.
const localDay = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const localTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });

// The fill deepens with the number of hard-mode kills, from grey at none to full violet at all nine.
const fill = (hard: number) =>
  hard === 0 ? { background: "#57534e", color: "#e7e5e4" } : { background: `color-mix(in srgb, ${HARD} ${25 + (75 * hard) / 9}%, #2f2b3a)`, color: hard >= 5 ? "#141312" : "#f5f5f4" };

/** One raid, labelled with its hard-mode kills. */
function Dot({ run, active }: { run: Run; active: boolean }) {
  const ring = active ? "0 0 0 2px #fff" : pulledAlgalon(run) ? `0 0 0 2px ${GOLD}` : undefined;
  return (
    <span
      className="relative flex size-6 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums"
      style={{ ...(count(run) === "?" ? { color: "#a8a29e" } : fill(hardKills(run))), border: partial(run) ? "1px dashed #d6d3d1" : undefined, boxShadow: ring }}
    >
      {count(run)}
      {run.slug === algalonKill.slug && <Star aria-hidden="true" className="absolute -right-2 -top-2 size-4" style={{ color: GOLD, fill: GOLD }} />}
    </span>
  );
}

/** One team's raids by week: how many of the nine hard modes each one killed. */
export function UlduarTimeline({ team: index, highlight }: { team: number; highlight?: { from: string; to: string } | null }) {
  const [active, setActive] = useState<{ run: Run; group: Group; week: number } | null>(null);
  const lit = (start: string) => highlight && start >= highlight.from && start < highlight.to;
  return (
    <figure className="mt-3" onMouseLeave={() => setActive(null)}>
      {/* A scrolling box clips the hover card, so it only scrolls on screens too narrow for the grid. There it reaches
          down over the content below, which gives the card room without moving anything when it opens. */}
      <div className="styled-scrollbar pb-2 max-md:pointer-events-none max-md:-mb-34 max-md:overflow-x-auto max-md:pb-36">
        <div className="grid gap-y-1 max-md:pointer-events-auto max-md:min-w-[44rem]" style={{ gridTemplateColumns: `6rem repeat(${weeks.length}, minmax(0, 1fr))` }}>
          <div className="self-end pb-1 text-xs text-muted-foreground">Week of</div>
          {weeks.map(({ start }) => (
            <div key={start} className={`rounded-t px-0.5 pb-1 pt-1.5 text-center text-xs tabular-nums ${lit(start) ? "bg-[#e2b25a]/10 text-foreground" : "text-muted-foreground"}`}>
              {day(start)}
            </div>
          ))}
          {[teams[index]].map((team) => [
            ...team.rows.map((group) => [
              <div key={group.key} className="flex items-center text-sm text-stone-300">
                {group.size}-player
              </div>,
              ...weeks.map(({ start, entries }, week) => (
                <div key={`${group.key}-${start}`} className={`relative flex h-10 items-center justify-center gap-1 ${lit(start) ? "bg-[#e2b25a]/10" : week % 2 ? "" : "bg-white/[0.03]"}`}>
                  {entries
                    .filter((run) => groupOf(run) === group)
                    .map((run) => (
                      <button
                        key={run.slug}
                        type="button"
                        aria-label={`${group.name}, ${localDay.format(Date.parse(run.start))}: ${count(run) === "?" ? "modes not in the log" : `${count(run)} hard-mode kills`}, ${run.kills} bosses`}
                        onMouseEnter={() => setActive({ run, group, week })}
                        onFocus={() => setActive({ run, group, week })}
                        onClick={() => setActive({ run, group, week })}
                        className="cursor-pointer rounded-full outline-none"
                      >
                        <Dot run={run} active={active?.run === run} />
                      </button>
                    ))}
                  {active && active.group === group && active.week === week && (
                    <div className={`absolute top-full z-20 w-64 overflow-hidden rounded-lg border bg-[#141312] text-left text-sm shadow-2xl shadow-black/80 ring-1 ring-black/60 ${week > weeks.length / 2 ? "right-0" : "left-0"}`} style={{ borderColor: group.color }}>
                      <p className="flex justify-between gap-3 px-3 py-1 text-[#141312]" style={{ background: group.color }}>
                        <span className="font-semibold">{localDay.format(Date.parse(active.run.start))}</span>
                        <span>{localTime.format(Date.parse(active.run.start))}</span>
                      </p>
                      <dl className="grid grid-cols-3 gap-x-3 px-3 pt-2 tabular-nums">
                        {[
                          { label: "on hard mode", value: count(active.run), color: HARD },
                          { label: "of 14 bosses", value: active.run.kills, color: undefined },
                          { label: "wipes", value: active.run.wipes, color: undefined },
                        ].map(({ label, value, color }) => (
                          <div key={label}>
                            <dd className="text-base font-semibold leading-5 text-foreground" style={{ color }}>{value}</dd>
                            <dt className="text-xs text-muted-foreground">{label}</dt>
                          </div>
                        ))}
                      </dl>
                      <p className="flex justify-between gap-3 px-3 pb-2 pt-1.5 text-xs text-muted-foreground">
                        <span>{active.run.slug === algalonKill.slug ? "Algalon killed" : pulledAlgalon(active.run) ? "Algalon pulled" : partial(active.run) ? `${unknownKills(active.run)} kills with no mode in the log` : `${active.run.roster.length} characters`}</span>
                        <a className="shrink-0 text-[#94c9e3] underline-offset-4 hover:underline" href={report(active.run.slug)}>
                          Open report ↗
                        </a>
                      </p>
                    </div>
                  )}
                </div>
              )),
            ]),
          ])}
        </div>
      </div>
      <figcaption className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          Hard-mode kills, of nine
          {[0, 3, 6, 9].map((hard) => (
            <span key={hard} className="flex size-5 items-center justify-center rounded-full text-[11px] font-semibold" style={fill(hard)}>
              {hard}
            </span>
          ))}
        </span>
        <span className="flex items-center gap-2">
          <span className="flex size-5 items-center justify-center rounded-full border border-dashed border-[#d6d3d1] text-[10px] font-semibold" style={fill(4)}>4+</span>
          <span className="flex size-5 items-center justify-center rounded-full border border-dashed border-[#d6d3d1] text-[11px]">?</span>
          Some kills have no mode in the log
        </span>
        <span className="flex items-center gap-2">
          <span className="size-4 rounded-full" style={{ boxShadow: `inset 0 0 0 2px ${GOLD}` }} />
          Pulled Algalon
        </span>
        <span className="flex items-center gap-1.5">
          <Star aria-hidden="true" className="size-4" style={{ color: GOLD, fill: GOLD }} />
          Killed him
        </span>
      </figcaption>
    </figure>
  );
}
