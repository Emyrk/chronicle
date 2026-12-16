import { Info, Plus, Shield, Swords } from "lucide-react";
import { useState } from "react";
import runs from "../data/zugZugAttendance.json";
import characters from "../data/zugZugBwlCharacters.json";

// Class, the roles played, and the guild tag when it is not Zug Zug, for each Blackwing Lair character.
const info: Record<string, string[] | undefined> = characters;
const classColor: Record<string, string> = {
  DRUID: "#ff7d0a",
  HUNTER: "#abd473",
  MAGE: "#69ccf0",
  PALADIN: "#f58cba",
  PRIEST: "#ffffff",
  ROGUE: "#fff569",
  SHAMAN: "#0070de",
  WARLOCK: "#9482c9",
  WARRIOR: "#c79c6e",
};
const roleIcons = [
  { role: "tank", label: "Tank", color: "#4a9eff", Icon: Shield },
  { role: "heal", label: "Healer", color: "#7bd88f", Icon: Plus },
  { role: "dps", label: "Damage", color: "#e5565b", Icon: Swords },
] as const;
const rolesOf = (name: string) => info[name]?.[1].split(" ") ?? [];
const roleRank = (name: string) => {
  const first = roleIcons.findIndex(({ role }) => rolesOf(name).includes(role));
  return first < 0 ? roleIcons.length : first;
};
const sorts = [
  { key: "raids", label: "Raids" },
  { key: "name", label: "Name" },
  { key: "class", label: "Class" },
  { key: "role", label: "Role" },
] as const;
type Sort = (typeof sorts)[number]["key"];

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

// One view per team tab, in tab order: the rosters whose raids it shows. The regrouped evening raids belong to
// both evening groups.
const shown = [[0], [1, 3], [2, 3]];
const tabColor = ["#94c9e3", "#e2b25a", "#c7893a"];

/** Builds one team's view: its raids, and everyone who was in them. */
function buildView(index: number) {
  const columns = raids.filter((r) => shown[index].includes(r.roster));
  const counts = new Map<string, number>();
  const first = new Map<string, number>();
  columns.forEach((raid, i) => {
    for (const name of raid.names) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
      if (!first.has(name)) first.set(name, i);
    }
  });
  const rows = [...counts.keys()].sort(
    (a, b) => counts.get(b)! - counts.get(a)! || first.get(a)! - first.get(b)! || a.localeCompare(b),
  );
  const seen = new Set<string>();
  const bars = columns.map((raid) => {
    let highlight = 0;
    for (const name of raid.names) if (seen.has(name)) highlight++;
    for (const name of raid.names) seen.add(name);
    return { total: raid.names.size, highlight };
  });
  return { columns, rows, counts, first, bars };
}
const views = [buildView(0), buildView(1), buildView(2)];
const peak = Math.max(...raids.map((r) => r.names.size));
const collapsed = 30;

export function AttendanceGrid({ index }: { index: number }) {
  const view = views[index];
  // The schedule this team raids on: 1 = early, 2 = evening.
  const team = index === 0 ? 1 : 2;
  const [expanded, setExpanded] = useState(false);
  const [hover, setHover] = useState<{ row?: string; col: number } | null>(null);
  // Rows come ordered by attendance. Any other sort keeps that order within ties.
  const [sort, setSort] = useState<{ key: Sort; reversed: boolean }>({ key: "raids", reversed: false });
  const compare: Record<Sort, (a: string, b: string) => number> = {
    raids: () => 0,
    name: (a, b) => a.localeCompare(b),
    class: (a, b) => (info[a]?.[0] ?? "~").localeCompare(info[b]?.[0] ?? "~"),
    role: (a, b) => roleRank(a) - roleRank(b),
  };
  const sorted = [...view.rows].sort(compare[sort.key]);
  if (sort.reversed) sorted.reverse();
  // Characters clicked to follow. While any are picked, the rest of the grid dims.
  const [picked, setPicked] = useState<readonly string[]>([]);
  const pick = (name: string) => setPicked(picked.includes(name) ? picked.filter((other) => other !== name) : [...picked, name]);
  const rows = expanded ? sorted : [...new Set([...sorted.slice(0, collapsed), ...sorted.filter((name) => picked.includes(name))])];
  const template = `minmax(7.5rem,10rem) repeat(${view.columns.length}, minmax(0.6rem,1fr)) 2.75rem`;
  const regroup = view.columns.findIndex((r) => r.roster === 3);
  const highlightLabel = "Raided with this team before";
  const restLabel = "First raid with this team";
  const divider = (i: number) => (i === regroup && regroup > 0 ? "border-l border-dashed border-[#e2b25a]/80" : "");
  const barColor = tabColor[index];

  const raid = hover ? view.columns[hover.col] : null;
  const readout = !raid
    ? "Hover a square to see who attended. Click a character to keep them highlighted."
    : hover?.row
      ? `${hover.row}${info[hover.row]?.[2] ? ` <${info[hover.row]?.[2]}>` : ""} · ${rosters[raid.roster].label} ${raid.date.slice(5)} · ${raid.names.has(hover.row) ? "attended" : "absent"} · ${view.counts.get(hover.row)} of ${view.columns.length} raids`
      : `${rosters[raid.roster].label} ${raid.date.slice(5)} · ${raid.names.size} characters · ${view.bars[hover!.col].highlight} ${highlightLabel.toLowerCase()}`;

  // The roster in one sentence: how many characters it took to fill the raid, and how many stayed.
  const nights = view.columns.length;
  const regulars = view.rows.filter((name) => view.counts.get(name)! >= nights / 2).length;
  const opening = view.columns[0].names;
  const stayed = [...opening].filter((name) => view.columns[nights - 1].names.has(name)).length;
  const size = Math.round(view.columns.reduce((sum, raid) => sum + raid.names.size, 0) / nights);

  return (
    <figure onMouseLeave={() => setHover(null)}>
      <p className="mb-4 flex gap-2.5 rounded border border-[#4a9eff]/40 bg-[#4a9eff]/10 px-3 py-2 text-sm leading-6 text-foreground">
        <Info aria-hidden="true" className="mt-1 size-4 shrink-0 text-[#4a9eff]" />
        <span>
          It took {view.rows.length} characters to fill about {size} spots a night over {nights} raids. {regulars} of them came to at least half, and {stayed} of the{" "}
          {opening.size} from the first night were still raiding on the last.
        </span>
      </p>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {rosters
          .filter((_, i) => shown[index].includes(i))
          .map((r) => (
            <span key={r.label} className="flex items-center gap-1.5">
              <span className="inline-block size-3 rounded-sm" style={{ background: r.color }} />
              {r.label}
            </span>
          ))}
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-1.5 rounded-full" style={{ background: teamColor[3 - team] }} /> Also
          raided {team === 1 ? "evenings" : "early"}
        </span>
      </figcaption>
      <p aria-live="polite" className="mt-3 min-h-10 text-sm text-stone-300 sm:min-h-5">
        {readout}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">Sort by</span>
        {sorts.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={sort.key === key}
            onClick={() => setSort({ key, reversed: sort.key === key && !sort.reversed })}
            className={`cursor-pointer rounded border px-2 py-1 ${sort.key === key ? "border-white/40 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
          >
            {label}
            {sort.key === key && <span aria-hidden="true"> {sort.reversed ? "↑" : "↓"}</span>}
          </button>
        ))}
        {picked.length > 0 && (
          <button type="button" onClick={() => setPicked([])} className="cursor-pointer rounded border border-[#e2b25a]/60 px-2 py-1 text-[#e2b25a] hover:bg-white/10">
            Clear {picked.length} highlighted
          </button>
        )}
        <span className="ml-auto flex items-center gap-3 text-muted-foreground">
          {roleIcons.map(({ role, label, color, Icon }) => (
            <span key={role} className="flex items-center gap-1">
              <Icon className="size-3" style={{ color }} />
              {label}
            </span>
          ))}
        </span>
      </div>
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
            <div
              key={`${raid.roster}-${raid.date}`}
              onMouseEnter={() => setHover({ col: i })}
              className={`mt-1 flex flex-col items-center pb-1 ${divider(i)} ${hover?.col === i ? "bg-white/10" : ""}`}
            >
              <span className="h-1 w-full" style={{ background: rosters[raid.roster].color }} />
              <span className="mt-1 text-[10px] leading-none text-muted-foreground [writing-mode:vertical-rl]">{raid.date.slice(5)}</span>
            </div>
          ))}
          <div className="self-end pb-1 text-right text-xs text-muted-foreground">Raids</div>

          {/* One row per character */}
          {rows.map((name) => {
            const chosen = picked.includes(name);
            const active = hover?.row === name || chosen;
            const dim = picked.length > 0 && !chosen ? "opacity-30" : "";
            return [
              <button
                key={name}
                type="button"
                aria-pressed={chosen}
                onClick={() => pick(name)}
                onMouseEnter={() => setHover(hover && { ...hover, row: name })}
                className={`sticky left-0 z-10 flex cursor-pointer items-center gap-1 truncate bg-background pr-2 text-left text-xs leading-4 ${chosen ? "font-semibold" : ""} ${dim}`}
                style={{ color: classColor[info[name]?.[0] ?? ""] ?? "#d6d3d1" }}
              >
                <span className="truncate">{name}</span>
                {roleIcons.map(({ role, label, color, Icon }) => rolesOf(name).includes(role) && <Icon key={role} aria-label={label} className="size-3 shrink-0" style={{ color }} />)}
                {crossers.has(name) && (
                  <span
                    title="Also raided on the other schedule"
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ background: teamColor[3 - team] }}
                  />
                )}
              </button>,
              ...view.columns.map((raid, i) => {
                const attended = raid.names.has(name);
                const lit = active || hover?.col === i;
                return (
                  <div
                    key={`${name}-${i}`}
                    onMouseEnter={() => setHover({ row: name, col: i })}
                    onClick={() => pick(name)}
                    className={`cursor-pointer py-px ${divider(i)} ${lit ? "bg-white/10" : ""} ${dim}`}
                  >
                    <div
                      className="h-3 rounded-[2px]"
                      style={attended ? { background: rosters[raid.roster].color } : undefined}
                    />
                  </div>
                );
              }),
              <div key={`${name}-n`} className={`text-right text-xs leading-4 tabular-nums text-muted-foreground ${dim}`}>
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
      <p className="mt-4 border-t border-white/10 pt-3 text-sm leading-6 text-stone-300">
        Each row is a character and each column is one Blackwing Lair raid. A filled square means the character was there. The bars on top show how many of
        that night's raiders had raided with this team before.
        {index > 0 && " The last four raids, from November 9, are the two evening groups merged back into one, so they appear on both the Friday and Wednesday tabs."}
      </p>
    </figure>
  );
}
