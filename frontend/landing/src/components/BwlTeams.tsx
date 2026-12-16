import { useState } from "react";
import { MERGE, SPLIT, colors, early, evening, mean, periods, phase, runs, type Run } from "../data/bwlRuns";
import { trackedTenantUrl } from "../trackedLinks";
import { Tally } from "./BwlTally";
import { StudySection } from "./StudySection";

const BOSSES = 9;

const parseColor = (score: number) =>
  score >= 100 ? "#e5cc80" : score >= 99 ? "#e268a8" : score >= 95 ? "#ff8000" : score >= 75 ? "#a335ee" : score >= 50 ? "#3b8cff" : score >= 25 ? "#1eff00" : "#9d9d9d";

// Lane heights in px inside the chart.
const Y = { early: 44, evening: 150, friday: 120, wednesday: 180 };

const avg = (items: Run[]) => mean(items.map((r) => r.players));
const first = (items: Run[]) => items[0].date;
const last = (items: Run[]) => items[items.length - 1].date;

const START = Date.parse("2026-07-27");
const END = Date.parse("2026-12-13");
const x = (date: string) => (100 * (Date.parse(date) - START)) / (END - START);
const path = (points: [string, number][]) => points.map(([date, y]) => `${x(date)},${y}`).join(" ");

function clock(ms: number) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
const day = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
// The hover card only renders after a hover or tap, so it can use the reader's own time zone.
const localDay = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const localTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
const weeks = Math.ceil((Date.parse(runs[runs.length - 1].started) - Date.parse(runs[0].started)) / (7 * 86400e3));

/** Every Blackwing Lair run on one line per team: the split, the regroup, and each night's result on hover. */
export function BwlTimeline({ highlight }: { highlight?: { from: string; to: string } | null }) {
  const [active, setActive] = useState<Run | null>(null);
  const beforeSplit = last(phase("one"));
  return (
    <figure className="mt-3">
      <div className="relative h-56" onMouseLeave={() => setActive(null)}>
        {/* The stretch of the season a story step below is talking about. */}
        {highlight && (
          <div className="absolute inset-y-0 rounded-sm border-x border-[#e2b25a]/50 bg-[#e2b25a]/10" style={{ left: `${Math.max(0, x(highlight.from))}%`, right: `${Math.max(0, 100 - x(highlight.to))}%` }} />
        )}
        {[[SPLIT, "Sep 25 · split", "right-1.5"], [MERGE, "Nov 9 · regroup", "right-1.5"]].map(([date, label, side]) => (
          <div key={date} className="absolute inset-y-0 border-l border-dashed border-white/25" style={{ left: `${x(date)}%` }}>
            <span className={`absolute ${side} top-[84px] whitespace-nowrap text-xs text-muted-foreground`}>{label}</span>
          </div>
        ))}
        <svg aria-hidden="true" viewBox="0 0 100 224" preserveAspectRatio="none" className="absolute size-full" fill="none" strokeWidth="2">
          <polyline vectorEffect="non-scaling-stroke" stroke={colors.early} strokeOpacity="0.5" points={path([[first(early), Y.early], [last(early), Y.early]])} />
          <polyline
            vectorEffect="non-scaling-stroke"
            stroke={colors.friday}
            strokeOpacity="0.5"
            points={path([[first(evening), Y.evening], [beforeSplit, Y.evening], [SPLIT, Y.friday], [last(phase("friday")), Y.friday], [MERGE, Y.evening], [last(evening), Y.evening]])}
          />
          <polyline
            vectorEffect="non-scaling-stroke"
            stroke={colors.wednesday}
            strokeOpacity="0.5"
            points={path([[beforeSplit, Y.evening], [SPLIT, Y.wednesday], [last(phase("wednesday")), Y.wednesday], [MERGE, Y.evening]])}
          />
        </svg>
        {runs.map((run) => (
          <button
            key={run.slug}
            type="button"
            aria-label={`${day.format(Date.parse(run.started))}: ${run.players} players, ${clock(run.clearMs)}`}
            onMouseEnter={() => setActive(run)}
            onFocus={() => setActive(run)}
            onClick={() => setActive(run)}
            className="absolute flex size-5 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-1 focus-visible:ring-white"
            style={{ left: `${x(run.date)}%`, top: Y[run.group] }}
          >
            <span
              className={`rounded-full border ${run === active ? "size-3.5 border-white" : "size-2.5 border-background"}`}
              style={{
                background: run.complete ? colors[run.group] : "transparent",
                borderColor: run.complete ? undefined : colors[run.group],
                boxShadow: run.parse && `0 0 0 1px ${parseColor(run.parse.parse)}cc, 0 0 3px ${parseColor(run.parse.parse)}55`,
              }}
            />
          </button>
        ))}
        <span className="absolute left-0 top-3 text-sm font-semibold text-[#94c9e3]">Early team</span>
        <span className="absolute left-0 top-[196px] text-sm font-semibold text-[#e2b25a]">Evening team</span>
        {["Aug", "Sep", "Oct", "Nov", "Dec"].map((month, i) => (
          <span key={month} className="absolute top-full mt-1 -translate-x-1/2 text-xs text-muted-foreground" style={{ left: `${x(`2026-${String(i + 8).padStart(2, "0")}-01`)}%` }}>
            {month}
          </span>
        ))}
        {/* The one hollow dot: the Friday group's last night, raided short-handed. */}
        {runs.filter((run) => !run.complete).map((run) => (
          <span key={run.slug} tabIndex={0} aria-label="Why this run was not a full clear" className="group absolute -translate-x-full cursor-help outline-none" style={{ left: `calc(${x(run.date)}% - 8px)`, top: Y[run.group] + 6 }}>
            <span className="flex size-4 items-center justify-center rounded-full bg-[#e07a5f] text-[11px] font-bold leading-none text-[#141312] group-focus-visible:ring-1 group-focus-visible:ring-white">!</span>
            <span className="absolute right-0 top-full z-10 mt-1.5 hidden w-52 rounded-lg border border-[#e07a5f] bg-[#141312] px-3 py-2 text-xs leading-4 text-stone-200 shadow-2xl shadow-black/80 group-hover:block group-focus:block">
              <strong className="block text-sm text-[#e07a5f]">Incomplete team</strong>
              Only {run.players} players showed up, the smallest raid of the season. They stopped at {run.kills} of {BOSSES} bosses.
            </span>
          </span>
        ))}
        {active && (
          <div
            className={`absolute z-10 w-64 overflow-hidden rounded-lg border bg-[#141312] text-sm shadow-2xl shadow-black/80 ring-1 ring-black/60 ${x(active.date) > 60 ? "-translate-x-full" : ""}`}
            style={{ left: `${x(active.date)}%`, top: Y[active.group] + 14, borderColor: colors[active.group] }}
          >
            <p className="flex justify-between gap-3 px-3 py-1 text-[#141312]" style={{ background: colors[active.group] }}>
              <span className="font-semibold">{localDay.format(Date.parse(active.started))}</span>
              <span>{localTime.format(Date.parse(active.started))}</span>
            </p>
            <dl className="grid grid-cols-3 gap-x-3 px-3 pt-2 tabular-nums">
              {[
                { label: "players", value: active.players, color: undefined },
                { label: active.complete ? "clear time" : "time", value: clock(active.clearMs), color: colors[active.group] },
                active.complete
                  ? { label: "clear parse", value: active.parse?.parse ?? "–", color: active.parse && parseColor(active.parse.parse) }
                  : { label: "bosses", value: `${active.kills} of ${BOSSES}`, color: "#e07a5f" },
              ].map(({ label, value, color }) => (
                <div key={label}>
                  <dd className="text-base font-semibold leading-5 text-foreground" style={{ color }}>{value}</dd>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                </div>
              ))}
            </dl>
            <p className="flex justify-between gap-3 px-3 pb-2 pt-1.5 text-xs text-muted-foreground">
              <span>
                {active.noRoster ? "No roster in the report" : !active.complete ? "Not a full clear" : active.parse ? active.parse.of ? `#${active.parse.rank} of ${active.parse.of} ${active.parse.rough ? " · small sample" : " clears"}` : "From guild history" : "No parse yet"}
              </span>
              {!active.noRoster && (
                <a className="shrink-0 text-[#94c9e3] underline-offset-4 hover:underline" href={trackedTenantUrl(`https://capy.chronicleclassic.com/instances/${active.slug}`, "featured_raid_report")}>
                  Open report ↗
                </a>
              )}
            </p>
          </div>
        )}
      </div>
      <figcaption className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-[#e2b25a]" />
          Full clear
        </span>
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-full border border-[#e2b25a]" />
          Not a full clear
        </span>
        <span className="flex items-center gap-2">
          Ring: clear parse
          {[["0", 0], ["25", 25], ["50", 50], ["75", 75], ["95", 95]].map(([label, score]) => (
            <span key={label} className="flex items-center gap-1 text-xs tabular-nums">
              <span className="size-2 rounded-full" style={{ background: parseColor(Number(score)) }} />
              {label}+
            </span>
          ))}
        </span>
        <span>Hover or tap a dot for details.</span>
      </figcaption>
    </figure>
  );
}

/** The top-level picture: how many Blackwing Lairs the guild ran, and which roster ran each. */
export function BwlTeams() {
  return (
    <StudySection
      id="teams"
      title={`${runs.length} Blackwing Lairs over ${weeks} weeks, two teams`}
      insight="Everyone had a slot on an effective team"
      takeaway="The guild shaped its teams around its roster. When the evening roster grew it split into two groups, and when numbers fell it merged them again, so every raider had a place and every team it fielded cleared the raid."
    >
      <ul className="divide-y divide-border border-y border-border lg:grid lg:grid-cols-[1fr_1fr_1.3fr_1fr] lg:divide-x lg:divide-y-0">
        {periods.map(({ label, when, groups }) => (
          <li key={label} className="grid grid-cols-2 gap-x-3 gap-y-3 py-4 sm:grid-cols-[11rem_1fr] sm:gap-x-6 lg:block lg:space-y-3 lg:px-4 lg:first:pl-0 lg:last:pr-0">
            <div className="col-span-2 sm:col-span-1">
              <p className="text-sm font-semibold">{label}</p>
              <p className="text-xs text-muted-foreground">
                <span className="text-sm font-semibold tabular-nums" style={{ color: groups[0].color }}>{groups.reduce((sum, g) => sum + g.runs.length, 0)} runs</span> · {when}
              </p>
            </div>
            <Tally unit="players" groups={groups.map((g) => ({ name: g.name, color: g.color, count: avg(g.runs) }))} />
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm leading-6 text-muted-foreground lg:mt-4">
        {runs.filter((r) => r.complete).length} of the {runs.length} were full clears. The early team started between 00:00 and 03:00 UTC. Team names describe schedules and shared rosters in public reports; they are not official guild designations.
      </p>
    </StudySection>
  );
}
