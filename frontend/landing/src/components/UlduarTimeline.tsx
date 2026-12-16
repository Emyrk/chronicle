import { Star } from "lucide-react";
import { useState } from "react";
import { GOLD, HARD, algalonKill, groupOf, groups, hardKills, pullsOf, report, runs, unknownKills, type Run } from "../data/ulduar";

const START = Date.parse("2026-09-06");
const END = Date.parse("2026-12-14");
const x = (iso: string) => (100 * (Date.parse(iso) - START)) / (END - START);

// One lane per weekly raid, with room above each baseline for a bar as tall as a full clear.
const LANE = 58;
const UNIT = 3;
const HEIGHT = groups.length * LANE;
const baseline = (run: Run) => (groups.indexOf(groupOf(run)) + 1) * LANE - 6;

// Two raids on the same night would sit on top of each other, so the later one steps to the right.
const nudge = new Map<string, number>();
for (const group of groups) {
  let previous: Run | undefined;
  for (const run of runs.filter((r) => groupOf(r) === group)) {
    const close = previous && Date.parse(run.start) - Date.parse(previous.start) < 36 * 3600e3;
    nudge.set(run.slug, close ? (nudge.get(previous!.slug) ?? 0) + 9 : 0);
    previous = run;
  }
}

// The hover card only renders after a hover or tap, so it can use the reader's own time zone.
const localDay = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const localTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });

const marks = [
  ["2026-10-22T00:34Z", "Oct 22 · hard modes"],
  [algalonKill.start, "Nov 23 · Algalon falls"],
];

/** Every Ulduar raid as one bar on its team's line: how many bosses died, and how many of them on hard mode. */
export function UlduarTimeline({ highlight }: { highlight?: { from: string; to: string } | null }) {
  const [active, setActive] = useState<Run | null>(null);
  return (
    <figure className="mt-3">
      <div className="styled-scrollbar overflow-x-auto pb-6 pt-5">
        <div className="relative ml-24 min-w-[34rem]" style={{ height: HEIGHT }} onMouseLeave={() => setActive(null)}>
          {highlight && (
            <div className="absolute inset-y-0 rounded-sm border-x border-[#e2b25a]/50 bg-[#e2b25a]/10" style={{ left: `${x(highlight.from)}%`, right: `${100 - x(highlight.to)}%` }} />
          )}
          {marks.map(([date, label]) => (
            <div key={label} className="absolute -top-4 bottom-0 border-l border-dashed border-white/30" style={{ left: `${x(date)}%` }}>
              <span className="absolute right-1.5 top-0 whitespace-nowrap text-xs text-muted-foreground">{label}</span>
            </div>
          ))}
          {groups.map((group, i) => (
            <div key={group.key} className="absolute inset-x-0 border-b border-white/15" style={{ top: (i + 1) * LANE - 6 }}>
              <span className="absolute -left-24 bottom-0 translate-y-1/2 text-sm font-semibold" style={{ color: group.color }}>
                {group.name}
              </span>
            </div>
          ))}
          {runs.map((run) => {
            const group = groupOf(run);
            const hard = hardKills(run);
            // A report with no modes in it is drawn hollow: the kills are real, their difficulty is unknown.
            const hollow = unknownKills(run) >= 5;
            const won = run.slug === algalonKill.slug;
            return (
              <button
                key={run.slug}
                type="button"
                aria-label={`${group.name}, ${localDay.format(Date.parse(run.start))}: ${run.kills} bosses, ${hard} on hard mode`}
                onMouseEnter={() => setActive(run)}
                onFocus={() => setActive(run)}
                onClick={() => setActive(run)}
                className={`absolute flex w-[7px] -translate-x-1/2 cursor-pointer flex-col justify-end outline-none focus-visible:ring-1 focus-visible:ring-white ${run === active ? "brightness-125" : ""}`}
                style={{ left: `calc(${x(run.start)}% + ${nudge.get(run.slug)}px)`, top: baseline(run) - 14 * UNIT, height: 14 * UNIT }}
              >
                {won && <Star aria-hidden="true" className="absolute -left-1 size-[15px]" style={{ bottom: run.kills * UNIT + 2, color: GOLD, fill: GOLD }} />}
                <span
                  className="block w-full rounded-t-[2px]"
                  style={{ height: (run.kills - hard) * UNIT, background: hollow ? "transparent" : group.color, boxShadow: hollow ? `inset 0 0 0 1px ${group.color}` : undefined, opacity: hollow ? 0.8 : 0.85 }}
                />
                <span className="block w-full" style={{ height: hard * UNIT, background: HARD }} />
              </button>
            );
          })}
          {[["Sep 15", "2026-09-15"], ["Oct 1", "2026-10-01"], ["Oct 15", "2026-10-15"], ["Nov 1", "2026-11-01"], ["Nov 15", "2026-11-15"], ["Dec 1", "2026-12-01"]].map(([label, date]) => (
            <span key={label} className="absolute top-full mt-1 -translate-x-1/2 whitespace-nowrap text-xs text-muted-foreground" style={{ left: `${x(date)}%` }}>
              {label}
            </span>
          ))}
          {active && (
            <div
              className={`absolute z-10 w-64 overflow-hidden rounded-lg border bg-[#141312] text-sm shadow-2xl shadow-black/80 ring-1 ring-black/60 ${x(active.start) > 55 ? "-translate-x-full" : ""}`}
              style={{ left: `${x(active.start)}%`, top: groups.indexOf(groupOf(active)) < 2 ? baseline(active) + 4 : baseline(active) - 14 * UNIT - 104, borderColor: groupOf(active).color }}
            >
              <p className="flex justify-between gap-3 px-3 py-1 text-[#141312]" style={{ background: groupOf(active).color }}>
                <span className="font-semibold">{localDay.format(Date.parse(active.start))}</span>
                <span>{localTime.format(Date.parse(active.start))}</span>
              </p>
              <dl className="grid grid-cols-3 gap-x-3 px-3 pt-2 tabular-nums">
                {[
                  { label: "of 14 bosses", value: active.kills, color: undefined },
                  { label: "on hard mode", value: unknownKills(active) >= 5 ? "–" : hardKills(active), color: HARD },
                  { label: "wipes", value: active.wipes, color: undefined },
                ].map(({ label, value, color }) => (
                  <div key={label}>
                    <dd className="text-base font-semibold leading-5 text-foreground" style={{ color }}>{value}</dd>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                  </div>
                ))}
              </dl>
              <p className="flex justify-between gap-3 px-3 pb-2 pt-1.5 text-xs text-muted-foreground">
                <span>
                  {active.slug === algalonKill.slug
                    ? "Algalon killed"
                    : pullsOf(active).some((p) => p.boss === algalonKill.boss)
                      ? "Algalon pulled"
                      : unknownKills(active) >= 5
                        ? "Modes not in this log"
                        : `${active.roster.length} characters`}
                </span>
                <a className="shrink-0 text-[#94c9e3] underline-offset-4 hover:underline" href={report(active.slug)}>
                  Open report ↗
                </a>
              </p>
            </div>
          )}
        </div>
      </div>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <span>Bar height: bosses killed</span>
        <span className="flex items-center gap-2">
          <span className="h-3 w-[7px]" style={{ background: HARD }} />
          On hard mode
        </span>
        <span className="flex items-center gap-2">
          <span className="h-3 w-[7px] border border-[#94c9e3]" />
          Mode not in the log
        </span>
        <span className="flex items-center gap-1.5">
          <Star aria-hidden="true" className="size-3.5" style={{ color: GOLD, fill: GOLD }} />
          Algalon kill
        </span>
        <span>Hover or tap a bar for details.</span>
      </figcaption>
    </figure>
  );
}
