import { Info, Plus, Shield, Swords } from "lucide-react";
import { useState } from "react";
import { day, groups, namesOf, runs, runsOf, type Group } from "../data/ulduar";
import { StudySection } from "./StudySection";
import { TeamTabs } from "./TeamTabs";

const classColor: Record<string, string> = {
  DEATHKNIGHT: "#c41f3b",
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

// Class and every role a character was ranked in, across all its raids.
const info = new Map<string, { job: string; roles: Set<string> }>();
for (const run of runs)
  for (const member of run.roster) {
    const entry = info.get(member.name) ?? { job: member.job, roles: new Set<string>() };
    entry.roles.add(member.role);
    info.set(member.name, entry);
  }
const teamNames = { tuggin: namesOf(runs.filter((r) => r.team === "tuggin")), zeug: namesOf(runs.filter((r) => r.team === "zeug")) };
const other = (team: Group["team"]) => (team === "tuggin" ? "zeug" : "tuggin");
const teamColor = { tuggin: "#94c9e3", zeug: "#e2b25a" };
const teamName = { tuggin: "Tuggin n Zuggin", zeug: "zEUg zEUg" };
const collapsed = 25;

function buildView(group: Group) {
  const columns = runsOf(group).map((run) => ({ run, names: new Set(run.roster.map((m) => m.name)) }));
  const counts = new Map<string, number>();
  const first = new Map<string, number>();
  columns.forEach(({ names }, i) => {
    for (const name of names) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
      if (!first.has(name)) first.set(name, i);
    }
  });
  const rows = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || first.get(a)! - first.get(b)! || a.localeCompare(b));
  return { columns, rows, counts };
}
const views = groups.map(buildView);

function Grid({ group }: { group: Group }) {
  const view = views[groups.indexOf(group)];
  const [expanded, setExpanded] = useState(false);
  const [hover, setHover] = useState<{ row?: string; col: number } | null>(null);
  const rows = expanded ? view.rows : view.rows.slice(0, collapsed);
  const nights = view.columns.length;
  const regulars = view.rows.filter((name) => view.counts.get(name)! >= nights / 2).length;
  const size = Math.round(view.columns.reduce((sum, c) => sum + c.names.size, 0) / nights);
  const column = hover ? view.columns[hover.col] : null;
  const readout = !column
    ? "Hover a square to see who attended."
    : hover?.row
      ? `${hover.row} · ${day(column.run.start)} · ${column.names.has(hover.row) ? "attended" : "absent"} · ${view.counts.get(hover.row)} of ${nights} raids`
      : `${day(column.run.start)} · ${column.names.size} characters`;
  return (
    <figure onMouseLeave={() => setHover(null)}>
      <p className="mb-4 flex gap-2.5 rounded border border-[#4a9eff]/40 bg-[#4a9eff]/10 px-3 py-2 text-sm leading-6 text-foreground">
        <Info aria-hidden="true" className="mt-1 size-4 shrink-0 text-[#4a9eff]" />
        <span>
          {view.rows.length} characters filled about {size} spots a night over {nights} raids. {regulars} of them came to at least half.
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {roleIcons.map(({ role, label, color, Icon }) => (
          <span key={role} className="flex items-center gap-1">
            <Icon className="size-3" style={{ color }} />
            {label}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full" style={{ background: teamColor[other(group.team)] }} />
          Also raided with {teamName[other(group.team)]}
        </span>
      </div>
      <p aria-live="polite" className="mt-3 min-h-5 text-sm text-stone-300">
        {readout}
      </p>
      <div className="styled-scrollbar mt-2 overflow-x-auto pb-2">
        <div className="grid min-w-[30rem] gap-x-0.5" style={{ gridTemplateColumns: `minmax(7.5rem,10rem) repeat(${nights}, minmax(0.9rem,1fr)) 2.75rem` }}>
          <div />
          {view.columns.map(({ run }, i) => (
            <div key={run.slug} onMouseEnter={() => setHover({ col: i })} className={`flex justify-center pb-1 ${hover?.col === i ? "bg-white/10" : ""}`}>
              <span className="text-[10px] leading-none text-muted-foreground [writing-mode:vertical-rl]">{day(run.start)}</span>
            </div>
          ))}
          <div className="self-end pb-1 text-right text-xs text-muted-foreground">Raids</div>
          {rows.map((name) => [
            <div
              key={name}
              onMouseEnter={() => setHover(hover && { ...hover, row: name })}
              className="sticky left-0 z-10 flex items-center gap-1 truncate bg-background pr-2 text-xs leading-4"
              style={{ color: classColor[info.get(name)!.job] ?? "#d6d3d1" }}
            >
              <span className="truncate">{name}</span>
              {roleIcons.map(({ role, label, color, Icon }) => info.get(name)!.roles.has(role) && <Icon key={role} aria-label={label} className="size-3 shrink-0" style={{ color }} />)}
              {teamNames[other(group.team)].has(name) && <span title={`Also raided with ${teamName[other(group.team)]}`} className="size-1.5 shrink-0 rounded-full" style={{ background: teamColor[other(group.team)] }} />}
            </div>,
            ...view.columns.map(({ run, names }, i) => (
              <div key={`${name}-${run.slug}`} onMouseEnter={() => setHover({ row: name, col: i })} className={`py-px ${hover?.row === name || hover?.col === i ? "bg-white/10" : ""}`}>
                <div className="h-3 rounded-[2px]" style={names.has(name) ? { background: group.color } : undefined} />
              </div>
            )),
            <div key={`${name}-n`} className="text-right text-xs leading-4 tabular-nums text-muted-foreground">
              {view.counts.get(name)}
            </div>,
          ])}
        </div>
      </div>
      {view.rows.length > collapsed && (
        <button type="button" onClick={() => setExpanded(!expanded)} className="mt-2 cursor-pointer rounded border border-border px-3 py-1.5 text-sm text-[#94c9e3]">
          {expanded ? `Show top ${collapsed}` : `Show all ${view.rows.length} characters`}
        </button>
      )}
    </figure>
  );
}

const both = [...teamNames.tuggin].filter((name) => teamNames.zeug.has(name)).length;

/** Who raided, night by night, for each team. */
export function UlduarRoster() {
  const tuggin = views[0];
  const everyNight = tuggin.rows.filter((name) => tuggin.counts.get(name) === tuggin.columns.length).length;
  return (
    <StudySection
      id="roster"
      title="Roster"
      insight="The 25s are steady, the 10s rotate"
      takeaway={`${everyNight} characters made all ${tuggin.columns.length} Tuggin n Zuggin 25-player raids. No character made every 10-player raid on either team. Only ${both} characters raided with both teams.`}
    >
      <TeamTabs tabs={groups}>{(i) => <Grid group={groups[i]} />}</TeamTabs>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">Each row is a character and each column is one raid. One player can have several characters, and each counts separately.</p>
    </StudySection>
  );
}
