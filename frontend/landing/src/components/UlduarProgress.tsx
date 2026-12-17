import { Star } from "lucide-react";
import { useState, type PointerEvent } from "react";
import { GOLD, HARD, algalonKills, day, allBosses, firstAny, firsts, groupOf, groups, hardBosses, report, runOf, runsOf, shortBoss, unmarked } from "../data/ulduar";

const START = Date.parse("2026-09-07");
const END = Date.parse("2026-12-21");
const x = (iso: string) => (100 * (Date.parse(iso) - START)) / (END - START);

const standing = (steps: string[], at: string) => steps.filter((start) => start <= at).length;
type Group = (typeof groups)[number];
interface Night {
  group: Group;
  slug: string;
  start: string;
  count: number;
  bosses: string[];
  killed: string[];
}
// One view of the chart: which bosses count, and each raid's first kill of them in the order they came.
const view = (tab: string, title: string, note: string, list: string[], kills: { slug: string; boss: string; start: string }[][], ticks: number[], hard: boolean) => {
  const y = (count: number) => 100 - (100 * count) / list.length;
  // Each raid's line: flat from its first night, one step up at every boss it kills for the first time.
  const lines = groups.map((group, i) => {
    const raids = runsOf(group);
    const steps = kills[i].map((kill) => kill.start);
    let path = `M${x(raids[0].start)} ${y(0)}`;
    steps.forEach((start, n) => (path += ` H${x(start)} V${y(n + 1)}`));
    return { group, path: `${path} H${x(raids[raids.length - 1].start)}`, steps, done: steps.length === list.length ? steps[steps.length - 1] : undefined };
  });
  // Every night a raid killed something for the first time: the points the pointer snaps to.
  const nights = groups.flatMap((group, i) => {
    const bySlug = new Map<string, Night>();
    const killed: string[] = [];
    kills[i].forEach((kill, n) => {
      const night = bySlug.get(kill.slug) ?? { group, slug: kill.slug, start: kill.start, count: 0, bosses: [], killed: [] };
      killed.push(shortBoss(kill.boss));
      bySlug.set(kill.slug, { ...night, start: kill.start, count: n + 1, bosses: [...night.bosses, shortBoss(kill.boss)], killed: [...killed] });
    });
    return [...bySlug.values()];
  });
  // Raids whose report names no mode: a "?" on the line, since that night could hide a first hard-mode kill.
  const gaps = hard ? lines.flatMap(({ group, steps }) => runsOf(group).filter(unmarked).map((run) => ({ group, run, count: standing(steps, run.start) }))) : [];
  return { tab, title, note, bosses: list.map(shortBoss), y, lines, nights, ticks, gaps };
};
const views = [
  view("Hard modes", "Hard modes killed so far, of nine", "first hard-mode kill that night", hardBosses, firsts.map((first) => [...first.values()]), [0, 3, 6, 9], true),
  view("Any mode", "Bosses killed so far in any mode, of fourteen", "first kill that night", allBosses, groups.map((group) => [...firstAny(group).values()]), [0, 7, 14], false),
];
const months = [["Sep 15", "2026-09-15"], ["Oct 1", "2026-10-01"], ["Oct 15", "2026-10-15"], ["Nov 1", "2026-11-01"], ["Nov 15", "2026-11-15"], ["Dec 1", "2026-12-01"], ["Dec 15", "2026-12-15"]];

/** How many bosses each raid had killed, week by week: the nine hard modes, or all fourteen bosses in any mode. */
export function UlduarProgress() {
  const [tab, setTab] = useState(0);
  const [active, setActive] = useState<Night>();
  const { title, note, bosses, y, lines, nights, ticks, gaps } = views[tab];
  const nearest = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const distance = (night: Night) =>
      Math.hypot((x(night.start) / 100) * box.width - (event.clientX - box.left), (y(night.count) / 100) * box.height - (event.clientY - box.top));
    setActive(nights.reduce((best, night) => (distance(night) < distance(best) ? night : best)));
  };
  return (
    <figure className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="font-wow text-xl">{title}</h2>
        <div role="tablist" aria-label="Which kills count" className="flex rounded-md border border-white/15 p-0.5 text-sm">
          {views.map((item, i) => (
            <button
              key={item.tab}
              type="button"
              role="tab"
              aria-selected={i === tab}
              onClick={() => {
                setTab(i);
                setActive(undefined);
              }}
              className={`cursor-pointer rounded px-3 py-1 font-semibold ${i === tab ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {item.tab}
            </button>
          ))}
        </div>
      </div>
      <p className="mb-8 mt-3 text-sm text-muted-foreground">{bosses.join(" · ")}</p>
      <div className="relative ml-6 h-56" onPointerMove={nearest} onPointerDown={nearest} onPointerLeave={() => setActive(undefined)}>
        {ticks.map((count) => (
          <div key={count} className="absolute inset-x-0 border-t border-white/10" style={{ top: `${y(count)}%` }}>
            <span className="absolute -left-6 -translate-y-1/2 text-xs tabular-nums text-muted-foreground">{count}</span>
          </div>
        ))}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute size-full overflow-visible" fill="none">
          {active && <path d={`M${x(active.start)} 0V100`} stroke="white" strokeOpacity={0.25} vectorEffect="non-scaling-stroke" />}
          {lines.map(({ group, path }) => (
            <path key={group.key} d={path} stroke={group.color} strokeOpacity={active && active.group !== group ? 0.35 : 1} strokeWidth={group.size === "25" ? 3 : 2} strokeDasharray={group.size === "25" ? undefined : "5 4"} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {lines.map(({ group, steps }) =>
          steps.map((start, n) => (
            <span key={`${group.key}-${n}`} className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background" style={{ left: `${x(start)}%`, top: `${y(n + 1)}%`, background: group.color }} />
          )),
        )}
        {gaps.map(({ group, run, count }) => (
          <a
            key={run.slug}
            href={report(run.slug)}
            target="_blank"
            rel="noreferrer"
            title={`${group.name}, ${day(run.start)}: modes not in the log`}
            className="absolute flex size-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-dashed bg-background text-[10px] font-semibold leading-none"
            style={{ left: `${x(run.start)}%`, top: `${y(count)}%`, borderColor: group.color, color: group.color }}
          >
            ?
          </a>
        ))}
        {nights.map((night) => (
          <a
            key={night.slug}
            href={report(night.slug)}
            target="_blank"
            rel="noreferrer"
            aria-label={`${night.group.name}, ${day(night.start)}: ${night.count} of ${bosses.length}. Open report`}
            onFocus={() => setActive(night)}
            onBlur={() => setActive(undefined)}
            className={`absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 outline-none ${night === active ? "border-white" : "border-transparent"}`}
            style={{ left: `${x(night.start)}%`, top: `${y(night.count)}%`, background: night === active ? night.group.color : undefined }}
          />
        ))}
        {active && (
          <div
            className="pointer-events-none absolute top-2 z-20 w-64 overflow-hidden rounded-lg border bg-[#141312] text-left text-sm shadow-2xl shadow-black/80 ring-1 ring-black/60"
            style={{ borderColor: active.group.color, left: x(active.start) > 50 ? `max(-1.5rem, calc(${x(active.start)}% - 16.75rem))` : `min(calc(100% - 16rem), calc(${x(active.start)}% + 0.75rem))` }}
          >
            <p className="flex justify-between gap-3 px-3 py-1 text-[#141312]" style={{ background: active.group.color }}>
              <span className="font-semibold">{active.group.name}</span>
              <span className="shrink-0">{day(active.start)}</span>
            </p>
            <ul className="grid grid-cols-2 gap-x-3 px-3 pt-2 text-xs">
              {bosses.map((boss) => {
                const state = active.bosses.includes(boss) ? "new" : active.killed.includes(boss) ? "killed" : "left";
                return (
                  <li key={boss} className={state === "new" ? "font-semibold" : state === "killed" ? "text-stone-300" : "text-muted-foreground/50"} style={{ color: state === "new" ? HARD : undefined }}>
                    {boss}
                    {state === "new" && <span className="sr-only"> (first kill this night)</span>}
                  </li>
                );
              })}
            </ul>
            <p className="px-3 pt-1 text-xs text-muted-foreground">
              <span style={{ color: HARD }}>Violet</span>: {note}
            </p>
            <ul className="mt-2 border-t border-white/10 px-3 py-2 text-xs tabular-nums">
              {lines.map(({ group, steps }) => (
                <li key={group.key} className={`flex justify-between gap-3 ${group === active.group ? "text-foreground" : "text-muted-foreground"}`}>
                  <span style={{ color: group.color }}>{group.name}</span>
                  <span>
                    {standing(steps, active.start)} of {bosses.length}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {algalonKills.map((kill) => (
          <span key={kill.slug} className="absolute -translate-x-1/2" style={{ left: `${x(kill.start)}%`, top: -26 }} title={`${groupOf(runOf(kill)).name} kills Algalon, ${day(kill.start)}`}>
            <Star aria-hidden="true" className="size-4" style={{ color: GOLD, fill: GOLD }} />
          </span>
        ))}
        {months.map(([label, date]) => (
          <span key={label} className="absolute top-full mt-1 -translate-x-1/2 whitespace-nowrap text-xs text-muted-foreground" style={{ left: `${x(date)}%` }}>
            {label}
          </span>
        ))}
      </div>
      <figcaption className="mt-8 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        {lines.map(({ group, steps, done }) => (
          <span key={group.key} className="flex items-center gap-2">
            <svg aria-hidden="true" width="28" height="6" className="shrink-0">
              <path d="M0 3H28" stroke={group.color} strokeWidth={group.size === "25" ? 3 : 2} strokeDasharray={group.size === "25" ? undefined : "5 4"} />
            </svg>
            <span className="font-semibold" style={{ color: group.color }}>{group.name}</span>
            <span className="tabular-nums text-stone-300">
              {steps.length} of {bosses.length}
              {done && <span className="text-muted-foreground"> · done {day(done)}</span>}
            </span>
          </span>
        ))}
        {gaps.length > 0 && (
          <span className="flex items-center gap-2 text-muted-foreground sm:col-span-2">
            <span className="flex size-4 items-center justify-center rounded-full border border-dashed border-current text-[10px] font-semibold leading-none">?</span>
            A raid whose log names no mode
          </span>
        )}
        <span className="flex items-center gap-2 text-muted-foreground sm:col-span-2">
          <Star aria-hidden="true" className="size-4" style={{ color: GOLD, fill: GOLD }} />
          Algalon kills: {algalonKills.map((kill) => `${groupOf(runOf(kill)).name} on ${day(kill.start)}`).join(", ")}
        </span>
      </figcaption>
    </figure>
  );
}
