import { Star } from "lucide-react";
import { useState } from "react";
import { ALGALON, GOLD, HARD, WIPE, bosses, clock, day, groups, pullsOf, report, runs, runsOf, shortBoss, unmarked, type Group, type Pull, type Run } from "../data/ulduar";
import { StudySection } from "./StudySection";
import { TeamTabs } from "./TeamTabs";

const NORMAL = "#7d8794";

// What each team's grid shows, in tab order.
const findings = [
  "One more hard mode each week from September 24, three by October 8. Seven on October 22, all nine on October 29.",
  "Hard modes from the first night: five by September 28, seven on October 10, eight on October 26, all nine on November 23.",
  "Normal clears with XT-002 on hard, then seven hard kills in one night on November 29.",
  "Eight hard kills on October 15, all nine on November 12, 17 days before the zEUg zEUg 25 followed.",
];

interface Cell {
  run: Run;
  boss: string;
  kill?: Pull;
  wipes: number;
}
const cellOf = (run: Run, boss: string): Cell => {
  const rows = pullsOf(run).filter((p) => p.boss === boss);
  return { run, boss, kill: rows.find((p) => p.win), wipes: rows.filter((p) => !p.win).length };
};
const describe = ({ kill, wipes, boss }: Cell) => {
  const tries = wipes ? ` after ${wipes} ${wipes === 1 ? "wipe" : "wipes"}` : "";
  if (!kill) return wipes ? `${wipes} ${wipes === 1 ? "wipe" : "wipes"}, no kill` : "not pulled";
  if (boss === ALGALON) return `killed in ${clock(kill.ms)}${tries}`;
  const mode = { hard: "hard-mode kill", normal: "normal kill", intermediate: "kill with part of the hard mode", unknown: "kill, mode not in the log" }[kill.mode];
  return `${mode} in ${clock(kill.ms)}${tries}`;
};

function Square({ cell }: { cell: Cell }) {
  const { kill, wipes, boss } = cell;
  if (!kill && !wipes) return <span className="block h-6 rounded-[3px] bg-white/[0.04]" />;
  const style = !kill
    ? { boxShadow: `inset 0 0 0 1px ${WIPE}`, color: WIPE }
    : boss === ALGALON
      ? { background: GOLD, color: "#141312" }
      : kill.mode === "hard"
        ? { background: HARD, color: "#141312" }
        : kill.mode === "intermediate"
          ? { background: `repeating-linear-gradient(135deg, ${HARD} 0 3px, ${NORMAL} 3px 6px)`, color: "#141312" }
          : kill.mode === "unknown"
            ? { boxShadow: `inset 0 0 0 1px ${NORMAL}`, color: "#a8a29e" }
            : { background: NORMAL, color: "#141312" };
  return (
    <span className="flex h-6 items-center justify-center rounded-[3px] text-[11px] font-semibold leading-none tabular-nums" style={style}>
      {kill && boss === ALGALON && <Star aria-hidden="true" className="mr-0.5 size-3 fill-current" />}
      {wipes || ""}
    </span>
  );
}

function Grid({ group }: { group: Group }) {
  const columns = runsOf(group);
  const [hover, setHover] = useState<Cell | null>(null);
  return (
    <figure onMouseLeave={() => setHover(null)}>
      <p className="leading-7 text-foreground">{findings[groups.indexOf(group)]}</p>
      <p aria-live="polite" className="mt-3 min-h-10 text-sm text-stone-300 sm:min-h-5">
        {hover ? `${hover.boss} · ${day(hover.run.start)} · ${describe(hover)}` : "Hover a square for the night. Click it to open the report."}
      </p>
      <div className="styled-scrollbar mt-2 overflow-x-auto pb-2">
        <div className="grid min-w-[34rem] gap-0.5" style={{ gridTemplateColumns: `8rem repeat(${columns.length}, minmax(1.25rem,1fr))` }}>
          <div />
          {columns.map((run) => (
            <div key={run.slug} className={`flex justify-center pb-1 ${hover?.run === run ? "text-foreground" : "text-muted-foreground"}`}>
              <span className="text-[10px] leading-none [writing-mode:vertical-rl]">{day(run.start)}</span>
            </div>
          ))}
          {bosses.map((boss) => [
            <div key={boss} className={`sticky left-0 z-10 truncate bg-background pr-2 text-sm leading-6 ${hover?.boss === boss ? "text-foreground" : "text-stone-300"}`}>
              {shortBoss(boss)}
            </div>,
            ...columns.map((run) => {
              const cell = cellOf(run, boss);
              return (
                <a
                  key={run.slug}
                  href={report(run.slug)}
                  aria-label={`${boss}, ${day(run.start)}: ${describe(cell)}`}
                  onMouseEnter={() => setHover(cell)}
                  onFocus={() => setHover(cell)}
                  className="block outline-none hover:brightness-125 focus-visible:ring-1 focus-visible:ring-white"
                >
                  <Square cell={cell} />
                </a>
              );
            }),
          ])}
        </div>
      </div>
      <figcaption className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        {[
          ["Hard mode", { background: HARD }],
          ["Part of the hard mode", { background: `repeating-linear-gradient(135deg, ${HARD} 0 3px, ${NORMAL} 3px 6px)` }],
          ["Normal", { background: NORMAL }],
          ["Kill, mode not in the log", { boxShadow: `inset 0 0 0 1px ${NORMAL}` }],
          ["Wipes only", { boxShadow: `inset 0 0 0 1px ${WIPE}` }],
        ].map(([label, style]) => (
          <span key={label as string} className="flex items-center gap-1.5">
            <span className="size-3 rounded-[2px]" style={style as React.CSSProperties} />
            {label as string}
          </span>
        ))}
        <span>Number: wipes that night</span>
      </figcaption>
    </figure>
  );
}

const missing = runs.filter(unmarked).length;
const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/** Every boss with a hard mode, every night, one grid per team. */
export function UlduarModes() {
  return (
    <StudySection
      id="modes"
      title="From normal to hard"
      insight="Each team learned hard modes in 10-player first"
      takeaway="Tuggin n Zuggin’s 10-player groups had five hard kills by September 28. Its 25 switched on October 22. zEUg zEUg’s 10 had eight by October 15, and its 25 followed on November 29."
    >
      <TeamTabs tabs={groups}>{(i) => <Grid group={groups[i]} />}</TeamTabs>
      <p className="mt-4 text-sm leading-6 text-muted-foreground">
        Hard mode means four towers on Flame Leviathan, three elders on Freya and one light or none on Yogg-Saron. A kill the report does
        not label as hard counts as normal. {words[missing]} reports name no mode on any kill; their kills are outlined.
      </p>
    </StudySection>
  );
}
