import { useState } from "react";
import runs from "../data/zugZugAttendance.json";

const rosters = [
  { label: "Early UTC", team: 1, color: "#94c9e3" },
  { label: "Friday", team: 2, color: "#e2b25a" },
  { label: "Wednesday", team: 2, color: "#c7893a" },
  { label: "Regrouped", team: 2, color: "#f3d79b" },
];
const teamColor = ["", "#94c9e3", "#e2b25a"];

const raids = runs
  .flatMap((group, roster) => group.map((run) => ({ date: run.date, roster, names: new Set(run.names) })))
  .sort((a, b) => a.date.localeCompare(b.date) || a.roster - b.roster);

const teamsOf = new Map<string, Set<number>>();
for (const raid of raids)
  for (const name of raid.names) {
    const set = teamsOf.get(name) ?? new Set<number>();
    set.add(rosters[raid.roster].team);
    teamsOf.set(name, set);
  }
const crossers = new Set([...teamsOf].filter(([, set]) => set.size > 1).map(([name]) => name));

/** Builds one view: 1 = early, 2 = evening, 0 = characters seen in both schedules. */
function buildView(team: number) {
  const columns = raids.filter((r) => !team || rosters[r.roster].team === team);
  const counts = new Map<string, number>();
  const first = new Map<string, number>();
  // Per-roster span, so a Friday regular is not marked absent on Wednesdays.
  const spans = new Map<string, [number, number]>();
  columns.forEach((raid, i) => {
    for (const name of raid.names) {
      if (!team && !crossers.has(name)) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
      if (!first.has(name)) first.set(name, i);
      const key = `${name}|${raid.roster}`;
      spans.set(key, [spans.get(key)?.[0] ?? i, i]);
    }
  });
  const rows = [...counts.keys()].sort(
    (a, b) => counts.get(b)! - counts.get(a)! || first.get(a)! - first.get(b)! || a.localeCompare(b),
  );
  const seen = new Set<string>();
  const bars = columns.map((raid) => {
    let highlight = 0;
    for (const name of raid.names) if (team ? seen.has(name) : crossers.has(name)) highlight++;
    for (const name of raid.names) seen.add(name);
    return { total: raid.names.size, highlight };
  });
  return { columns, rows, counts, first, spans, bars };
}
const views = [buildView(0), buildView(1), buildView(2)];
const peak = Math.max(...raids.map((r) => r.names.size));
const collapsed = 30;

function mondayOf(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

export function AttendanceGrid({ team, onWeek }: { team: number; onWeek: (monday: string) => void }) {
  const view = views[team];
  const [expanded, setExpanded] = useState(false);
  const [hover, setHover] = useState<{ row?: string; col: number } | null>(null);
  const rows = expanded ? view.rows : view.rows.slice(0, collapsed);
  const template = `minmax(5.5rem,8rem) repeat(${view.columns.length}, minmax(0.6rem,1fr)) 2.75rem`;
  const regroup = view.columns.findIndex((r) => r.roster === 3);
  const highlightLabel = team ? "Raided with this team before" : "Crossed schedules";
  const restLabel = team ? "First raid with this team" : "Everyone else";
  const divider = (i: number) => (i === regroup && regroup > 0 ? "border-l border-dashed border-[#e2b25a]/80" : "");
  const barColor = teamColor[team] || "#6ee7b7";

  const raid = hover ? view.columns[hover.col] : null;
  const readout = !raid
    ? "Hover a square to see who attended. Select a date to list that week’s raiders."
    : hover?.row
      ? `${hover.row} · ${rosters[raid.roster].label} ${raid.date.slice(5)} · ${raid.names.has(hover.row) ? "attended" : "absent"} · ${view.counts.get(hover.row)} of ${view.columns.length} raids`
      : `${rosters[raid.roster].label} ${raid.date.slice(5)} · ${raid.names.size} characters · ${view.bars[hover!.col].highlight} ${highlightLabel.toLowerCase()}`;

  return (
    <figure className="my-6" onMouseLeave={() => setHover(null)}>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {rosters
          .filter((r) => !team || r.team === team)
          .map((r) => (
            <span key={r.label} className="flex items-center gap-1.5">
              <span className="inline-block size-3 rounded-sm" style={{ background: r.color }} />
              {r.label}
            </span>
          ))}
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm border border-white/25" /> Absent while active
        </span>
        {team !== 0 && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-1.5 rounded-full" style={{ background: teamColor[3 - team] }} /> Also
            raided {team === 1 ? "evenings" : "early"}
          </span>
        )}
      </figcaption>
      <p aria-live="polite" className="mt-3 min-h-10 text-sm text-stone-300 sm:min-h-5">
        {readout}
      </p>
      <div className="styled-scrollbar mt-2 overflow-x-auto pb-2">
        <div className="grid min-w-[36rem] gap-x-0.5" style={{ gridTemplateColumns: template }}>
          {/* Attendance per raid */}
          <div className="sticky left-0 z-10 flex flex-col justify-between bg-background py-1 pr-2 text-right text-xs text-muted-foreground">
            <span>{peak}</span>
            <span>Raiders</span>
          </div>
          {view.bars.map((bar, i) => (
            <div
              key={i}
              className={`flex h-24 flex-col justify-end ${divider(i)} ${hover?.col === i ? "bg-white/10" : ""}`}
              onMouseEnter={() => setHover({ col: i })}
            >
              <div className="bg-stone-500" style={{ height: `${(100 * (bar.total - bar.highlight)) / peak}%` }} />
              <div style={{ height: `${(100 * bar.highlight) / peak}%`, background: barColor }} />
            </div>
          ))}
          <div />

          {/* Roster strip and date buttons */}
          <div />
          {view.columns.map((raid, i) => (
            <button
              key={`${raid.roster}-${raid.date}`}
              type="button"
              aria-label={`${rosters[raid.roster].label} raid on ${raid.date}: ${raid.names.size} characters. List attendance for that week.`}
              aria-haspopup="dialog"
              onClick={() => onWeek(mondayOf(raid.date))}
              onMouseEnter={() => setHover({ col: i })}
              onFocus={() => setHover({ col: i })}
              className={`group mt-1 flex flex-col items-center pb-1 ${divider(i)} ${hover?.col === i ? "bg-white/10" : ""}`}
            >
              <span className="h-1 w-full" style={{ background: rosters[raid.roster].color }} />
              <span className="mt-1 text-[10px] leading-none text-muted-foreground [writing-mode:vertical-rl] group-hover:text-foreground">
                {raid.date.slice(5)}
              </span>
            </button>
          ))}
          <div className="self-end pb-1 text-right text-xs text-muted-foreground">Raids</div>

          {/* One row per character */}
          {rows.map((name) => {
            const active = hover?.row === name;
            return [
              <div
                key={name}
                className={`sticky left-0 z-10 flex items-center gap-1 truncate bg-background pr-2 text-xs leading-4 ${active ? "text-foreground" : "text-stone-300"}`}
              >
                <span className="truncate">{name}</span>
                {team !== 0 && crossers.has(name) && (
                  <span
                    title="Also raided on the other schedule"
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ background: teamColor[3 - team] }}
                  />
                )}
              </div>,
              ...view.columns.map((raid, i) => {
                const attended = raid.names.has(name);
                const span = view.spans.get(`${name}|${raid.roster}`);
                const missed = !attended && span && i > span[0] && i < span[1];
                const lit = active || hover?.col === i;
                return (
                  <div
                    key={`${name}-${i}`}
                    onMouseEnter={() => setHover({ row: name, col: i })}
                    className={`py-px ${divider(i)} ${lit ? "bg-white/10" : ""}`}
                  >
                    <div
                      className={`h-3 rounded-[2px] ${missed ? "border border-white/20" : ""}`}
                      style={attended ? { background: rosters[raid.roster].color } : undefined}
                    />
                  </div>
                );
              }),
              <div key={`${name}-n`} className="text-right text-xs leading-4 tabular-nums text-muted-foreground">
                {view.counts.get(name)}
              </div>,
            ];
          })}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3" style={{ background: barColor }} /> {highlightLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3 bg-stone-500" /> {restLabel}
        </span>
        {regroup > 0 && <span className="text-[#e2b25a]">┆ Nov 9 · evening rosters regroup</span>}
        {view.rows.length > collapsed && (
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="ml-auto rounded border border-border px-3 py-1.5 text-sm text-[#94c9e3]"
          >
            {expanded ? `Show top ${collapsed}` : `Show all ${view.rows.length} characters`}
          </button>
        )}
      </div>
    </figure>
  );
}
