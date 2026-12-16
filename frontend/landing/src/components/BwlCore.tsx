import { useState } from "react";
import { cores, ROLES, WEIGHT, type CoreRole, type CoreTeam } from "../data/bwlCore";
import { MERGE, SPLIT, mean, type Run } from "../data/bwlRuns";
import { eraOf, eras } from "../data/guildWeeks";
import { Card, Panel, Stats, day, localDay, x } from "./BwlPerformance";
import { CoreButton } from "./BwlCoreDialog";
import { StudySection } from "./StudySection";
import { TeamTabs } from "./TeamTabs";

const roleName: Record<CoreRole, string> = { tank: "Tank", heal: "Healers", dps: "Damage" };
const teams = [cores.early, cores.friday, cores.wednesday];
const evening = [cores.friday, cores.wednesday];

// The score line fills the top of each panel; one strip per role sits under it.
const PLOT = 58;
const y = (score: number) => (PLOT * (100 - score)) / 100;
const strip = (i: number) => 66 + i * 12;

const sizes = (team: CoreTeam) => ROLES.map((role) => `${team.size(role)} ${role === "tank" && team.size(role) !== 1 ? "tanks" : roleName[role].toLowerCase()}`).join(" · ");
const tankNights = (team: CoreTeam, runs: readonly Run[]) => runs.filter((run) => team.present(run, "tank") > 0).length;
// How much of that night's raid was the team's core.
const share = (team: CoreTeam, run: Run) => (run.players ? Math.round((100 * team.present(run)) / run.players) : 0);
const last = (team: CoreTeam) => team.runs[team.runs.length - 1];

function TeamCore({ team }: { team: CoreTeam }) {
  const [active, setActive] = useState<Run | null>(null);
  return (
    <Panel title={null} height="h-36" onLeave={() => setActive(null)}>
      {[100, 50].map((n) => (
        <div key={n} className="absolute inset-x-0 border-t border-white/10" style={{ top: `${y(n)}%` }}>
          <span className="absolute -left-10 -translate-y-1/2 text-xs tabular-nums text-muted-foreground">{n}%</span>
        </div>
      ))}
      {team !== cores.early && [SPLIT, MERGE].map((date) => <div key={date} className="absolute inset-y-0 border-l border-white/40" style={{ left: `${x(date)}%` }} />)}
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute size-full overflow-visible" fill="none">
        <polyline vectorEffect="non-scaling-stroke" stroke="#d6d3d1" strokeOpacity="0.75" strokeWidth="1.5" strokeDasharray="4 3" points={team.runs.map((run) => `${x(run.date)},${y(share(team, run))}`).join(" ")} />
        <polyline vectorEffect="non-scaling-stroke" stroke={team.color} strokeWidth="2" points={team.runs.map((run) => `${x(run.date)},${y(team.score(run))}`).join(" ")} />
      </svg>
      {ROLES.map((role, i) => (
        <span key={role} className="absolute -left-10 text-[10px] leading-3 text-muted-foreground" style={{ top: `${strip(i)}%` }}>
          {roleName[role]}
        </span>
      ))}
      {team.runs.map((run) => (
        <button
          key={run.slug}
          type="button"
          aria-label={`${day.format(Date.parse(run.started))}: ${team.score(run)}% of the core, weighted by role`}
          onMouseEnter={() => setActive(run)}
          onFocus={() => setActive(run)}
          onClick={() => setActive(run)}
          className="absolute inset-y-0 w-3 -translate-x-1/2 cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-white sm:w-4"
          style={{ left: `${x(run.date)}%` }}
        >
          <span
            className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${run === active ? "size-3.5" : "size-2.5"}`}
            style={{ top: `${y(team.score(run))}%`, borderColor: team.color, background: team === cores.early || team.own.has(run) ? team.color : "var(--background, #1c1b1a)" }}
          />
          {ROLES.map((role, i) => {
            const share = team.present(run, role) / team.size(role);
            return (
              <span
                key={role}
                className="absolute left-1/2 h-[9%] w-2 -translate-x-1/2 rounded-[1px] sm:w-3"
                style={{ top: `${strip(i)}%`, background: share ? team.color : "transparent", opacity: share ? 0.2 + 0.8 * share : 1, boxShadow: share ? undefined : "inset 0 0 0 1px #e07a5f" }}
              />
            );
          })}
        </button>
      ))}
      {active && (
        <Card at={x(active.date)} top="100%" color={team.color}>
          <p className="flex justify-between gap-3 px-3 py-1 text-[#141312]" style={{ background: team.color }}>
            <span className="font-semibold">{localDay.format(Date.parse(active.started))}</span>
            <span>{team.score(active)}% weighted</span>
          </p>
          <Stats items={ROLES.map((role) => ({ label: roleName[role].toLowerCase(), value: `${team.present(active, role)} of ${team.size(role)}`, tint: team.present(active, role) ? undefined : "#e07a5f" }))} />
          <p className="border-t border-white/10 px-3 py-2 text-xs tabular-nums text-muted-foreground">
            <span className="font-semibold text-stone-200">{share(team, active)}% of the raid was core</span>: {team.present(active)} of {active.players} raiders
          </p>
        </Card>
      )}
    </Panel>
  );
}

/** Each team's core, weighted by role, through the season. */
export function BwlCore() {
  const final = last(cores.friday);
  return (
    <StudySection
      id="core"
      title="Core attendance"
      insight="The tanks stayed longest"
      takeaway={`A core tank led the early team in ${tankNights(cores.early, cores.early.runs)} of ${cores.early.runs.length} runs. Both evening groups' core tanks played every run from the split to late November. On ${day.format(Date.parse(final.started))} the evening team raided without either.`}
    >
      <p className="text-sm leading-6 text-muted-foreground">
        A team's core is the characters in at least 70% of its runs. Each night is scored by how much of that core showed up, weighted by role: tanks{" "}
        {WEIGHT.tank * 100}%, healers {WEIGHT.heal * 100}%, damage {WEIGHT.dps * 100}%. Losing the tank costs more than losing half the damage dealers.
      </p>
      <p className="mb-4 mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="w-5 border-t-2 border-stone-300" />
          Core that showed up, weighted
        </span>
        <span className="flex items-center gap-2">
          <span className="w-5 border-t-2 border-dashed border-stone-300/75" />
          Share of the raid that is core
        </span>
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-stone-300" />
          The team's own run
        </span>
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-full border-2 border-stone-300" />
          Shared evening roster
        </span>
        <span className="flex items-center gap-2">
          <span className="h-4 border-l border-white/40" />
          Sep 25 split · Nov 9 regroup
        </span>
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-[1px]" style={{ boxShadow: "inset 0 0 0 1px #e07a5f" }} />
          Nobody from that role
        </span>
      </p>
      <TeamTabs tabs={teams}>
        {(i) => (
          <>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <p className="text-sm font-semibold" style={{ color: teams[i].color }}>
                  {teams[i].name} · core of {teams[i].members.size}: {sizes(teams[i])}
                </p>
                <CoreButton name={teams[i].name} color={teams[i].color} core={teams[i]} nights={teams[i].runs} />
              </div>
              <TeamCore team={teams[i]} />
            </div>
            <div className="rounded border-l-2 bg-white/[0.04] px-3 py-2 text-sm leading-6 text-stone-300" style={{ borderColor: teams[i].color }}>
              <strong className="text-foreground">What “core” means:</strong> a character is core if it was in at least 70% of {teams[i].basis}. For the {teams[i].name.replace(/^Early/, "early")} that is {teams[i].members.size} characters.
            </div>
          </>
        )}
      </TeamTabs>

      <div className="styled-scrollbar mt-8 overflow-x-auto">
        <table className="w-full min-w-[30rem] text-left text-sm tabular-nums">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th className="py-2 pr-3 font-normal">Weighted core present</th>
              {eras.map((era) => (
                <th key={era.name} className="px-3 py-2 font-normal">{era.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {teams.map((team) => (
              <tr key={team.name} className="border-b border-border">
                <th className="py-2 pr-3 font-semibold" style={{ color: team.color }}>{team.name}</th>
                {eras.map((era) => {
                  const inEra = team.runs.filter((run) => eraOf(run.date) === era);
                  return (
                    <td key={era.name} className="px-3 py-2">
                      {inEra.length ? (
                        <>
                          {mean(inEra.map(team.score))}% <span className="whitespace-nowrap text-xs text-muted-foreground">({mean(inEra.map((run) => share(team, run)))}% of raid)</span>
                        </>
                      ) : (
                        "–"
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-6 text-sm leading-6 text-foreground">
        Before the split, the Friday and Wednesday rows show how much of each future core was already in the shared evening roster: the Friday group was that roster, the Wednesday group was built mostly from new characters. The last run, on {day.format(Date.parse(final.started))}, had {evening.map((team) => `${team.present(final)} core characters from the ${team.name} (of ${team.members.size})`).join(" and ")}. Roles are the ones Chronicle classified on each night's boss kills.
      </p>
    </StudySection>
  );
}
