import { Star } from "lucide-react";
import { GOLD, algalonKill, day, firsts, groups, hardBosses, runsOf } from "../data/ulduar";

const START = Date.parse("2026-09-07");
const END = Date.parse("2026-12-14");
const x = (iso: string) => (100 * (Date.parse(iso) - START)) / (END - START);
const y = (count: number) => 100 - (100 * count) / hardBosses.length;

// Each raid's line: flat from its first night, one step up at every boss it kills on hard mode for the first time.
const lines = groups.map((group, i) => {
  const raids = runsOf(group);
  const steps = [...firsts[i].values()].map((pull) => pull.start);
  let path = `M${x(raids[0].start)} ${y(0)}`;
  steps.forEach((start, n) => (path += ` H${x(start)} V${y(n + 1)}`));
  return { group, path: `${path} H${x(raids[raids.length - 1].start)}`, steps, done: steps.length === hardBosses.length ? steps[steps.length - 1] : undefined };
});
const months = [["Sep 15", "2026-09-15"], ["Oct 1", "2026-10-01"], ["Oct 15", "2026-10-15"], ["Nov 1", "2026-11-01"], ["Nov 15", "2026-11-15"], ["Dec 1", "2026-12-01"]];

/** How many of the nine hard modes each raid had killed, week by week. */
export function UlduarProgress() {
  return (
    <figure className="mt-3">
      <div className="relative ml-6 h-56">
        {[0, 3, 6, 9].map((count) => (
          <div key={count} className="absolute inset-x-0 border-t border-white/10" style={{ top: `${y(count)}%` }}>
            <span className="absolute -left-6 -translate-y-1/2 text-xs tabular-nums text-muted-foreground">{count}</span>
          </div>
        ))}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute size-full overflow-visible" fill="none">
          {lines.map(({ group, path }) => (
            <path key={group.key} d={path} stroke={group.color} strokeWidth={group.size === "25" ? 3 : 2} strokeDasharray={group.size === "25" ? undefined : "5 4"} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {lines.map(({ group, steps }) =>
          steps.map((start, n) => (
            <span key={`${group.key}-${n}`} className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-background" style={{ left: `${x(start)}%`, top: `${y(n + 1)}%`, background: group.color }} />
          )),
        )}
        <span className="absolute flex -translate-x-1/2 flex-col items-center whitespace-nowrap text-xs text-muted-foreground" style={{ left: `${x(algalonKill.start)}%`, top: -26 }}>
          <Star aria-hidden="true" className="size-4" style={{ color: GOLD, fill: GOLD }} />
        </span>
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
              {steps.length} of {hardBosses.length}
              {done && <span className="text-muted-foreground"> · done {day(done)}</span>}
            </span>
          </span>
        ))}
        <span className="flex items-center gap-2 text-muted-foreground sm:col-span-2">
          <Star aria-hidden="true" className="size-4" style={{ color: GOLD, fill: GOLD }} />
          {day(algalonKill.start)} · a Tuggin n Zuggin 10 kills Algalon
        </span>
      </figcaption>
    </figure>
  );
}
