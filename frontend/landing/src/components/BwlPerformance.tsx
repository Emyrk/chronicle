import { useState, type ReactNode } from "react";
import { MERGE, SPLIT, colors, early, phase, regrouped, type Run } from "../data/bwlRuns";
import { cores, type CoreTeam } from "../data/bwlCore";
import { AHNQIRAJ, FOREVER, THANKSGIVING, eraOf, eras, guildWeeks, type GuildWeek } from "../data/guildWeeks";
import nightTime from "../data/zugZugBwlNightTime.json";
import wipesByBoss from "../data/zugZugBwlWipes.json";
import { trackedTenantUrl } from "../trackedLinks";
import { TeamTabs } from "./TeamTabs";
import { StudySection } from "./StudySection";

const DAY = 86400e3;
const START = Date.parse("2026-07-27");
const END = Date.parse("2026-12-14");
export const x = (date: string | number) => (100 * ((typeof date === "number" ? date : Date.parse(date)) - START)) / (END - START);

// Clear time axis, in minutes.
const TOP = 150;
const BOTTOM = 60;
/** Clear-time axis for a chart whose slowest run needs `top` minutes of room. */
const scale = (top: number) => (ms: number) => (100 * (top - ms / 60000)) / (top - BOTTOM);

function clock(ms: number) {
  const minutes = Math.round(ms / 60000);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}
export const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
// Hover cards only render after a hover or tap, so they can use the reader's own time zone.
export const localDay = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
const localTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
const parseColor = (score: number) =>
  score >= 100 ? "#e5cc80" : score >= 99 ? "#e268a8" : score >= 95 ? "#ff8000" : score >= 75 ? "#a335ee" : score >= 50 ? "#3b8cff" : score >= 25 ? "#1eff00" : "#9d9d9d";

const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const minutes = (run: Run) => run.clearMs / 60000;
const fastest = (runs: readonly Run[]) => runs.reduce((a, b) => (b.clearMs < a.clearMs ? b : a));
const inEras = (runs: readonly Run[], ...names: string[]) => runs.filter((run) => names.includes(eraOf(run.date).name));

/** A sentence written on the clear-time chart, where it happened. */
interface Note {
  x: number;
  dx?: number;
  minutes: number;
  align: "left" | "center" | "right";
  width: string;
  text: string;
  /** Sits over the hatching, so it needs a backing. */
  boxed?: boolean;
  /** Left off phones, where there is no room. */
  wide?: boolean;
}

/** One tab: a team, the nights that count as its own, and how its clear-time chart is drawn. */
interface Team {
  tab: string;
  name: string;
  color: string;
  core: CoreTeam;
  /** Every night, including one that did not finish the raid. */
  nights: readonly Run[];
  /** One trendline per stretch where the direction changed. */
  spans: { name: string; runs: readonly Run[] }[];
  notes: Note[];
  /** Draw the split and the regroup. */
  evening?: boolean;
}

const single = phase("one");
const fridays = phase("friday");
const wednesdays = phase("wednesday");
const fridayClears = fridays.filter((run) => run.complete);
const merged = `Merged on Nov 9: ${regrouped[0].players} players, ${clock(regrouped[0].clearMs)}`;
const splitMiddle = (x(SPLIT) + x(MERGE)) / 2;
const teams: Team[] = [
  {
    tab: "Early team",
    name: "Early team",
    color: colors.early,
    core: cores.early,
    nights: early,
    // No line after November 4: six runs across a launch, the holidays and a new raid tier are a shift, not a trend.
    spans: [
      { name: "Building", runs: inEras(early, "Building") },
      { name: "Full strength", runs: inEras(early, "Full strength") },
    ],
    notes: [
      { x: x(early[1].date), dx: 12, minutes: minutes(early[1]), align: "left", width: "w-24 sm:w-36", text: `Two nights learning the raid, then ${Math.round(minutes(early[1]) - minutes(early[2]))} minutes faster in a week` },
      { x: (x(eras[1].from) + x(eras[1].to)) / 2, minutes: 112, align: "center", width: "w-40", wide: true, text: "Steady gains while the guild is at full strength" },
      { x: 100, minutes: 120, align: "right", width: "w-28 sm:w-40", boxed: true, text: "AQ takes the main night and the rhythm resets" },
    ],
  },
  {
    tab: "Friday group",
    name: "Friday group",
    color: colors.friday,
    core: cores.friday,
    nights: [...single, ...fridays, ...regrouped],
    // No line for the merged raid, for the same reason as the early team's last stretch.
    spans: [
      { name: "One roster", runs: single },
      { name: "Friday group", runs: fridays.filter((run) => run.complete) },
    ],
    notes: [
      { x: x(single[1].date), dx: 12, minutes: minutes(single[0]), align: "left", width: "w-28 sm:w-44", text: `${single[0].wipes} boss wipes on the first night, none by the eighth` },
      {
        x: splitMiddle,
        minutes: 142,
        align: "center",
        width: "w-44",
        wide: true,
        text: `Slower as the group shrinks from ${Math.max(...fridayClears.map((run) => run.players))} players to ${fridayClears[fridayClears.length - 1].players}, but still clearing in ${clock(Math.max(...fridayClears.map((run) => run.clearMs)))} or less`,
      },
      { x: 100, minutes: 200, align: "right", width: "w-24 sm:w-36", boxed: true, text: merged },
    ],
    evening: true,
  },
  {
    tab: "Wednesday group",
    name: "Wednesday group",
    color: colors.wednesday,
    core: cores.wednesday,
    nights: [...wednesdays, ...regrouped],
    spans: [
      { name: "Wednesday group", runs: wednesdays },
    ],
    notes: [
      {
        x: x(SPLIT) - 4.5,
        minutes: 172,
        align: "right",
        width: "w-28 sm:w-44",
        text: `A new roster: ${clock(wednesdays[0].clearMs)} and ${wednesdays[0].wipes} boss wipes on its first night, ${clock(wednesdays[wednesdays.length - 1].clearMs)} and none seven weeks later`,
      },
      { x: 100, minutes: 172, align: "right", width: "w-24 sm:w-36", boxed: true, text: merged },
    ],
    evening: true,
  },
];
const pace = (seconds: number) => `${Math.floor(Math.abs(seconds) / 60)}:${String(Math.abs(seconds) % 60).padStart(2, "0")} ${seconds < 0 ? "faster" : "slower"} each week`;

/** Least-squares line through clear time against date. */
function trend(runs: readonly Run[]) {
  const pts = runs.map((r) => [Date.parse(r.date), r.clearMs]);
  const mx = pts.reduce((sum, [t]) => sum + t, 0) / pts.length;
  const my = pts.reduce((sum, [, c]) => sum + c, 0) / pts.length;
  const slope = pts.reduce((sum, [t, c]) => sum + (t - mx) * (c - my), 0) / pts.reduce((sum, [t]) => sum + (t - mx) ** 2, 0);
  return { at: (date: string) => my + slope * (Date.parse(date) - mx), secondsPerWeek: Math.round((slope * 7 * DAY) / 1000) };
}

/** One chart in the stack. Every panel shares the date axis and the shaded periods. */
export function Panel({ title, height, children, onLeave }: { title: ReactNode; height: string; children: ReactNode; onLeave?: () => void }) {
  return (
    <div>
      <p className="text-sm font-semibold">{title}</p>
      <div className={`relative ml-10 mt-2 ${height}`} onMouseLeave={onLeave}>
        {eras.map((era, i) => (
          <div key={era.name} className={`absolute inset-y-0 ${i % 2 ? "bg-white/[0.045]" : ""}`} style={{ left: `${x(era.from)}%`, width: `${x(era.to) - x(era.from)}%` }} />
        ))}
        <div className="absolute inset-y-0 border-l border-dashed border-[#e2b25a]/70" style={{ left: `${x(FOREVER)}%` }} />
        {/* Holiday season: hatched from Thanksgiving to the end of the data. */}
        <div
          className="absolute inset-y-0 right-0 border-l border-dashed border-[#7bd88f]/70"
          style={{ left: `${x(THANKSGIVING)}%`, backgroundImage: "repeating-linear-gradient(135deg, rgba(123,216,143,0.10) 0 2px, transparent 2px 7px)" }}
        />
        <div className="absolute inset-y-0 border-l border-dashed border-[#c9a0ff]/80" style={{ left: `${x(AHNQIRAJ)}%` }} />
        {children}
      </div>
    </div>
  );
}

export function Card({ at, top, color, flipY, children }: { at: number; top: string; color: string; flipY?: boolean; children: ReactNode }) {
  return (
    <div
      className="absolute z-10 w-64 overflow-hidden rounded-lg border bg-[#141312] text-sm shadow-2xl shadow-black/80 ring-1 ring-black/60"
      // Slides from left-aligned at the chart's left edge to right-aligned at its right edge, so it never leaves the chart.
      style={{ left: `${at}%`, top, borderColor: color, translate: `-${Math.round(at)}% ${flipY ? "-100%" : "0"}` }}
    >
      {children}
    </div>
  );
}

export function Stats({ items }: { items: { label: string; value: ReactNode; tint?: string }[] }) {
  return (
    <dl className="grid grid-cols-3 gap-x-3 px-3 py-2 tabular-nums">
      {items.map(({ label, value, tint }) => (
        <div key={label}>
          <dd className="text-base font-semibold leading-5 text-foreground" style={{ color: tint }}>{value}</dd>
          <dt className="text-xs text-muted-foreground">{label}</dt>
        </div>
      ))}
    </dl>
  );
}

const GUILD_MAX = 150;

/** Different characters the whole guild put into any raid, per week. */
function GuildStrength() {
  const [active, setActive] = useState<GuildWeek | null>(null);
  return (
    <Panel title="The whole guild · characters raiding each week" height="h-28" onLeave={() => setActive(null)}>
      {[150, 75].map((n) => (
        <div key={n} className="absolute inset-x-0 border-t border-white/10" style={{ top: `${100 - (100 * n) / GUILD_MAX}%` }}>
          <span className="absolute -left-10 -translate-y-1/2 text-xs tabular-nums text-muted-foreground">{n}</span>
        </div>
      ))}
      {guildWeeks.map((w) => (
        <button
          key={w.week}
          type="button"
          aria-label={`Week of ${day.format(Date.parse(w.week))}: ${w.characters} characters in ${w.raids} raids`}
          onMouseEnter={() => setActive(w)}
          onFocus={() => setActive(w)}
          onClick={() => setActive(w)}
          className="absolute inset-y-0 flex cursor-pointer items-end outline-none focus-visible:ring-1 focus-visible:ring-white"
          style={{ left: `${x(Date.parse(w.week) + 0.6 * DAY)}%`, width: `${x(START + 5.8 * DAY)}%` }}
        >
          <span
            className={`w-full rounded-t-sm ${w === active ? "bg-stone-100" : w.partial ? "bg-stone-500/50" : "bg-stone-400"}`}
            style={{ height: `${(100 * w.characters) / GUILD_MAX}%` }}
          />
        </button>
      ))}
      {active && (
        <Card at={x(Date.parse(active.week) + 3.5 * DAY)} top="100%" color="#a8a29e">
          <p className="bg-stone-400 px-3 py-1 font-semibold text-[#141312]">Week of {day.format(Date.parse(active.week))}</p>
          <Stats
            items={[
              { label: "characters", value: active.characters },
              { label: "raids logged", value: active.raids },
              { label: "", value: active.partial ? <span className="text-xs font-normal text-muted-foreground">partial week</span> : "" },
            ]}
          />
        </Card>
      )}
    </Panel>
  );
}

/** Clear time per run for one team. */
function ClearTimes({ team }: { team: Team }) {
  const [active, setActive] = useState<Run | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const { color } = team;
  const runs = team.nights.filter((run) => run.complete);
  const best = fastest(runs);
  // Room for the slowest night, to the half hour.
  const top = Math.max(TOP, 30 * Math.ceil(Math.max(...runs.map(minutes)) / 30));
  const y = scale(top);
  const trends = team.spans.map(({ name, runs: fitted }) => ({ name, line: trend(fitted), ends: [fitted[0].date, fitted[fitted.length - 1].date] }));
  return (
    <>
      <Panel title={<span style={{ color }}>{team.name} · clear time per run</span>} height="h-64" onLeave={() => { setActive(null); setHovered(null); }}>
        {Array.from({ length: (top - BOTTOM) / 30 + 1 }, (_, i) => top - 30 * i).map((tick) => (
          <div key={tick} className="absolute inset-x-0 border-t border-white/10" style={{ top: `${y(tick * 60000)}%` }}>
            <span className="absolute -left-10 -translate-y-1/2 text-xs tabular-nums text-muted-foreground">{clock(tick * 60000)}</span>
          </div>
        ))}
        {team.evening && [SPLIT, MERGE].map((date) => <div key={date} className="absolute inset-y-0 border-l border-white/40" style={{ left: `${x(date)}%` }} />)}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute size-full overflow-visible" fill="none">
          {trends.map(({ name, line, ends }) => (
            <polyline key={name} vectorEffect="non-scaling-stroke" stroke="#ffffff" strokeOpacity={name === hovered ? 1 : 0.6} strokeWidth={name === hovered ? 2.5 : 1.5} strokeDasharray="5 4" points={ends.map((d) => `${x(d)},${y(line.at(d))}`).join(" ")} />
          ))}
          <polyline vectorEffect="non-scaling-stroke" stroke={color} strokeOpacity="0.6" strokeWidth="2" points={runs.map((r) => `${x(r.date)},${y(r.clearMs)}`).join(" ")} />
        </svg>
        {/* A wide invisible copy of each trendline to hover, and what that line says. */}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute size-full overflow-visible" fill="none">
          {trends.map(({ name, line, ends }) => (
            <polyline
              key={name}
              vectorEffect="non-scaling-stroke"
              stroke="transparent"
              strokeWidth="14"
              pointerEvents="stroke"
              className="cursor-help"
              points={ends.map((d) => `${x(d)},${y(line.at(d))}`).join(" ")}
              onMouseEnter={() => setHovered(name)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => setHovered(name)}
            />
          ))}
        </svg>
        {trends
          .filter(({ name }) => name === hovered)
          .map(({ name, line, ends }) => {
            const middle = new Date((Date.parse(ends[0]) + Date.parse(ends[1])) / 2).toISOString();
            return (
              <p key={name} className={`pointer-events-none absolute z-10 -translate-y-full whitespace-nowrap rounded-md border border-white/40 bg-[#141312] px-2.5 py-1.5 text-xs shadow-xl shadow-black/70 ${x(middle) > 55 ? "-translate-x-full" : ""}`} style={{ left: `${x(middle)}%`, top: `calc(${y(line.at(middle))}% - 8px)` }}>
                <strong className="block text-sm">{name}</strong>
                <span className="text-stone-300">Clear time trend: {pace(line.secondsPerWeek)}</span>
              </p>
            );
          })}
        {runs.map((run) => (
          <button
            key={run.slug}
            type="button"
            aria-label={`${day.format(Date.parse(run.started))}: cleared in ${clock(run.clearMs)}, ${run.wipes} boss wipes`}
            onMouseEnter={() => setActive(run)}
            onFocus={() => setActive(run)}
            onClick={() => setActive(run)}
            className="absolute flex size-5 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-1 focus-visible:ring-white"
            style={{ left: `${x(run.date)}%`, top: `${y(run.clearMs)}%` }}
          >
            <span className={`rounded-full border-2 ${run === active ? "size-3.5" : "size-2.5"}`} style={{ borderColor: color, background: run.noRoster ? "#8a8a8a" : run.wipes === 0 ? color : "var(--background, #1c1b1a)" }} />
          </button>
        ))}
        {[runs[0], best].map((run) => (
          <span key={run.slug} className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap text-xs font-semibold tabular-nums" style={{ left: `${x(run.date)}%`, top: `calc(${y(run.clearMs)}% + 10px)`, color }}>
            {clock(run.clearMs)}
          </span>
        ))}
        {/* What happened, written where it happened. */}
        {team.notes.map((note) => (
          <p
            key={note.text}
            className={`pointer-events-none absolute text-xs leading-4 ${note.width} ${note.wide ? "hidden sm:block" : ""} ${note.boxed ? "rounded bg-[#262524]/90 px-1.5 py-1 text-stone-200" : "text-stone-300"} ${note.align === "right" ? "-translate-x-full text-right" : note.align === "center" ? "-translate-x-1/2 text-center" : ""}`}
            style={{ left: `calc(${note.x}% + ${note.dx ?? 0}px)`, top: `${y(note.minutes * 60000)}%` }}
          >
            {note.text}
          </p>
        ))}
        {active && (
          <Card at={x(active.date)} top={`calc(${y(active.clearMs)}% + ${y(active.clearMs) > 55 ? -14 : 14}px)`} flipY={y(active.clearMs) > 55} color={color}>
            <p className="flex justify-between gap-3 px-3 py-1 text-[#141312]" style={{ background: color }}>
              <span className="font-semibold">{localDay.format(Date.parse(active.started))}</span>
              <span>{localTime.format(Date.parse(active.started))}</span>
            </p>
            <Stats
              items={[
                { label: "clear time", value: clock(active.clearMs), tint: color },
                { label: "players", value: active.players },
                { label: "clear parse", value: active.parse?.parse ?? "–", tint: active.parse && parseColor(active.parse.parse) },
              ]}
            />
            <p className="flex justify-between gap-3 px-3 pb-2 text-xs text-muted-foreground">
              <span>{active.noRoster ? "No wipe count" : active.wipes === 0 ? "No boss wipes" : `${active.wipes} boss ${active.wipes === 1 ? "wipe" : "wipes"}`}</span>
              <a className="shrink-0 text-[#94c9e3] underline-offset-4 hover:underline" href={trackedTenantUrl(`https://capy.chronicleclassic.com/instances/${active.slug}`, "featured_raid_report")}>
                Open report ↗
              </a>
            </p>
          </Card>
        )}
      </Panel>
      <p className="ml-10 mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: color }} />
          No boss wipes
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full border-2" style={{ borderColor: color }} />
          At least one boss wipe
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-5 border-t border-dashed border-white/60" />
          Clear time trend (hover a line)
        </span>
        {team.evening && (
          <span className="flex items-center gap-1.5">
            <span className="h-3 border-l border-white/40" />
            Sep 25 split · Nov 9 regroup
          </span>
        )}
      </p>
    </>
  );
}

const WIPE = "#e07a5f";
// Which bosses each night's wipes were on, from encounters.csv: boss pulls that ended in a wipe.
const wipedOn: Record<string, [string, number][] | undefined> = wipesByBoss as unknown as Record<string, [string, number][]>;

/** Boss wipes each night, one square per wipe, with the average for each period. */
function Wipes({ team }: { team: Team }) {
  // A run without a roster has no wipe count either.
  const runs = team.nights.filter((run) => !run.noRoster);
  const tall = Math.max(...runs.map((run) => run.wipes)) > 4;
  const [active, setActive] = useState<Run | null>(null);
  return (
    <Panel title={<span style={{ color: WIPE }}>{team.name} · boss wipes each night, with each period’s average</span>} height={tall ? "h-28" : "h-16"} onLeave={() => setActive(null)}>
      {eras.map((era) => {
        const inEra = runs.filter((run) => eraOf(run.date) === era);
        if (!inEra.length) return null;
        return (
          <p key={era.name} className="pointer-events-none absolute top-1 -translate-x-1/2 whitespace-nowrap text-center tabular-nums" style={{ left: `${(x(era.from) + x(era.to)) / 2}%` }}>
            <span className="font-wow text-xl leading-none" style={{ color: WIPE }}>{one(inEra.reduce((sum, r) => sum + r.wipes, 0) / inEra.length)}</span>
          </p>
        );
      })}
      {runs.map((run) => (
        <button
          key={run.slug}
          type="button"
          aria-label={`${day.format(Date.parse(run.started))}: ${run.wipes} boss wipes`}
          onMouseEnter={() => setActive(run)}
          onFocus={() => setActive(run)}
          onClick={() => setActive(run)}
          className={`absolute inset-y-0 flex w-3.5 -translate-x-1/2 cursor-pointer flex-col-reverse items-center gap-[2px] outline-none focus-visible:ring-1 focus-visible:ring-white sm:w-4 ${run === active ? "bg-white/10" : ""}`}
          style={{ left: `${x(run.date)}%` }}
        >
          {run.wipes === 0 && <span className="h-px w-2 bg-white/25 sm:w-2.5" />}
          {Array.from({ length: run.wipes }, (_, i) => (
            <span key={i} className="size-2 shrink-0 rounded-[1px] sm:size-2.5" style={{ background: WIPE }} />
          ))}
        </button>
      ))}
      {active && (
        <Card at={x(active.date)} top="100%" color={WIPE}>
          <p className="flex justify-between gap-3 px-3 py-1 text-[#141312]" style={{ background: WIPE }}>
            <span className="font-semibold">{localDay.format(Date.parse(active.started))}</span>
            <span>{eraOf(active.date).name}</span>
          </p>
          <Stats
            items={[
              { label: active.wipes === 1 ? "boss wipe" : "boss wipes", value: active.wipes, tint: active.wipes ? WIPE : undefined },
              { label: "bosses killed", value: `${active.kills} of 9` },
              { label: active.complete ? "clear time" : "no clear", value: active.complete ? clock(active.clearMs) : "–" },
            ]}
          />
          <p className="border-t border-white/10 px-3 py-2 text-xs text-muted-foreground">
            {active.wipes ? (wipedOn[active.slug] ?? []).map(([boss, count]) => (count > 1 ? `${boss} ×${count}` : boss)).join(" · ") : "No boss wipes that night."}
          </p>
        </Card>
      )}
    </Panel>
  );
}

// Each clear split four ways, in minutes: boss kills, failed boss attempts, trash fights, and the idle time left over.
const spent: Record<string, number[] | undefined> = nightTime;
const IDLE = "#a8a29e";
const TRASH = "#5eb5a6";
function split(run: Run) {
  const [kills = 0, wipes = 0, trash = 0] = spent[run.slug] ?? [];
  return { kills: kills / 60000, wipes: wipes / 60000, trash: trash / 60000, idle: (run.clearMs - kills - wipes - trash) / 60000 };
}
const timed = (team: Team) => team.nights.filter((run) => run.complete && !run.noRoster && spent[run.slug]);
const whole = (n: number) => Math.round(n);

/** Where each clear's time went: idle time, trash fights, boss kills and wipes. */
function NightTime({ team }: { team: Team }) {
  const runs = timed(team);
  const [active, setActive] = useState<Run | null>(null);
  // Layers switched off in the legend. The rest restack and the axis rescales to fit them.
  const [hidden, setHidden] = useState<readonly string[]>([]);
  const all = (run: Run) => {
    const time = split(run);
    // Bottom to top. Idle time sits on the baseline, so its trend reads straight off the axis.
    return [
      { label: "idle", minutes: time.idle, tint: IDLE },
      { label: "trash", minutes: time.trash, tint: TRASH },
      { label: "boss kills", minutes: time.kills, tint: team.color },
      { label: "wipes", minutes: time.wipes, tint: WIPE },
    ];
  };
  const parts = (run: Run) => all(run).filter((part) => !hidden.includes(part.label));
  const top = Math.max(1, ...runs.map((run) => parts(run).reduce((sum, part) => sum + part.minutes, 0)));
  const step = top >= 120 ? 60 : top >= 45 ? 30 : 10;
  // One stacked layer per part: its top edge across the runs, and the edge below it.
  const up = (minutes: number) => 100 - (100 * minutes) / top;
  const layers = parts(runs[0]).map((_, i) => {
    const edge = (run: Run, upTo: number) => `${x(run.date)},${up(parts(run).slice(0, upTo).reduce((sum, part) => sum + part.minutes, 0))}`;
    return { ...parts(runs[0])[i], line: runs.map((run) => edge(run, i + 1)), base: runs.map((run) => edge(run, i)).reverse() };
  });
  return (
    <div>
      <Panel title={<span style={{ color: team.color }}>{team.name} · where each clear’s time went</span>} height="h-32" onLeave={() => setActive(null)}>
        {Array.from({ length: Math.floor(top / step) }, (_, i) => (i + 1) * step).map((minutes) => (
            <div key={minutes} className="absolute inset-x-0 border-t border-white/10" style={{ bottom: `${(100 * minutes) / top}%` }}>
              <span className="absolute -left-10 -translate-y-1/2 text-xs tabular-nums text-muted-foreground">{clock(minutes * 60000)}</span>
            </div>
        ))}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute size-full overflow-visible">
          {layers.map((layer) => (
            <g key={layer.label}>
              <polygon points={[...layer.line, ...layer.base].join(" ")} fill={layer.tint} fillOpacity={layer.tint === IDLE ? 0.25 : 0.55} />
              <polyline points={layer.line.join(" ")} fill="none" stroke={layer.tint} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            </g>
          ))}
        </svg>
        {runs.map((run) => (
          <button
            key={run.slug}
            type="button"
            aria-label={`${day.format(Date.parse(run.started))}: ${all(run).map((part) => `${whole(part.minutes)} minutes of ${part.label}`).join(", ")}`}
            onMouseEnter={() => setActive(run)}
            onFocus={() => setActive(run)}
            onClick={() => setActive(run)}
            className={`absolute inset-y-0 w-3 -translate-x-1/2 cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-white sm:w-4 ${run === active ? "border-x border-white/30 bg-white/10" : ""}`}
            style={{ left: `${x(run.date)}%` }}
          />
        ))}
        {active && (
          <Card at={x(active.date)} top="100%" color={team.color}>
            <p className="flex justify-between gap-3 px-3 py-1 text-[#141312]" style={{ background: team.color }}>
              <span className="font-semibold">{localDay.format(Date.parse(active.started))}</span>
              <span>{clock(active.clearMs)} clear</span>
            </p>
            <ul className="space-y-1 px-3 py-2 tabular-nums">
              {[...all(active)].reverse().map((part) => (
                <li key={part.label} className={`flex items-center gap-2 ${hidden.includes(part.label) ? "opacity-40" : ""}`}>
                  <span className="size-2 rounded-[1px]" style={{ background: part.tint }} />
                  <span className="flex-1 text-muted-foreground">{part.label[0].toUpperCase() + part.label.slice(1)}</span>
                  <span className="font-semibold text-foreground">{whole(part.minutes)} min</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Panel>
      <div className="ml-10 mt-2 flex flex-wrap items-center gap-2 text-xs">
        {all(runs[0]).map((part) => {
          const off = hidden.includes(part.label);
          return (
            <button
              key={part.label}
              type="button"
              aria-pressed={!off}
              // The last visible layer stays on: an empty chart says nothing.
              disabled={!off && hidden.length === 3}
              onClick={() => setHidden(off ? hidden.filter((label) => label !== part.label) : [...hidden, part.label])}
              className={`flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 disabled:cursor-default ${off ? "border-white/10 text-muted-foreground line-through opacity-60" : "border-white/25 text-stone-200 hover:bg-white/10"}`}
            >
              <span className="size-2 rounded-[1px]" style={{ background: off ? "transparent" : part.tint, boxShadow: `inset 0 0 0 1px ${part.tint}` }} />
              {{ idle: "Idle, not in any fight", trash: "Trash fights", "boss kills": "Boss kills", wipes: "Wipes" }[part.label]}
            </button>
          );
        })}
        <span className="text-muted-foreground">Click to show or hide</span>
      </div>
    </div>
  );
}

/** One sentence on what moved a team's clear time. */
function finding(team: Team) {
  const times = timed(team).map(split);
  const kills = times.map((time) => whole(time.kills));
  const idle = times.map((time) => whole(time.idle));
  return `The ${team.name.replace(/^Early/, "early")} got faster by cutting idle time, from ${idle[0]} minutes on its first night to ${Math.min(...idle)} on its best, while boss kills stayed between ${Math.min(...kills)} and ${Math.max(...kills)} minutes.`;
}

/** How each team's clears changed over the season, and what was happening around them. One tab per team. */
export function BwlPerformance() {
  return (
    <StudySection
      id="performance"
      title="Performance"
      insight="Real events move the roster. A healthy guild adapts."
      takeaway="A new game launch, the holidays and a new raid tier each changed who showed up and what the guild ran that week. Zug Zug kept adjusting its teams and kept clearing with the raiders who were there to play."
    >
      <p className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-xs">
        <span className="flex items-center gap-2 text-[#e2b25a]">
          <span className="h-4 border-l border-dashed border-[#e2b25a]" />
          Nov 4 · WoW Forever launches
        </span>
        <span className="flex items-center gap-2 text-[#7bd88f]">
          <span className="h-4 w-4 border-l border-dashed border-[#7bd88f]" style={{ backgroundImage: "repeating-linear-gradient(135deg, rgba(123,216,143,0.35) 0 2px, transparent 2px 6px)" }} />
          From Nov 26 · Thanksgiving and the holidays
        </span>
        <span className="flex items-center gap-2 text-[#c9a0ff]">
          <span className="h-4 border-l border-dashed border-[#c9a0ff]" />
          Dec 2 · first Temple of Ahn’Qiraj raids
        </span>
      </p>
      <GuildStrength />

      <TeamTabs tabs={teams.map((t) => ({ name: t.tab, color: t.color }))} className="mt-8">
        {(i) => (
          <>
            <ClearTimes team={teams[i]} />
            <NightTime team={teams[i]} />
            <Wipes team={teams[i]} />
            <p className="text-sm leading-6 text-foreground">{finding(teams[i])}</p>
          </>
        )}
      </TeamTabs>
    </StudySection>
  );
}
