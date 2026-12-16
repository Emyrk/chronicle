import { evening, mean, periods, phase, runs, type Run } from "../data/bwlRuns";
import { LootButton } from "./BwlLootDialog";
import { Tally } from "./BwlTally";
import { StudySection } from "./StudySection";

const EPIC = "#a335ee";

const looted = (items: Run[]) => items.filter((r) => r.epics !== undefined);
const epics = (items: Run[]) => looted(items).reduce((sum, r) => sum + (r.epics ?? 0), 0);
const avgEpics = (items: Run[]) => mean(looted(items).map((r) => r.epics ?? 0));
// Items per raid spot, over the runs with loot data.
const perPlayer = (items: Run[]) => (epics(items) / looted(items).reduce((sum, r) => sum + r.players, 0)).toFixed(1);

const one = avgEpics(phase("one"));
const split = avgEpics(phase("friday")) + avgEpics(phase("wednesday"));

/** Epic gear per week in each stretch of the season: what the split bought. */
export function BwlLoot() {
  return (
    <StudySection
      id="loot"
      title={`${epics(runs).toLocaleString("en-US")} epics from Blackwing Lair`}
      insight="Two raids, nearly twice the loot"
      takeaway={`As one roster the evening team took home about ${one} epic items a week. Split into two groups it took home about ${split}.`}
    >
      <p className="text-sm text-muted-foreground">Average epic gear per weekly run. One square is one item.</p>
      <ul className="mt-3 divide-y divide-border border-y border-border">
        {periods.map(({ label, when, groups }) => (
          <li key={label} className="grid grid-cols-2 gap-x-3 gap-y-3 py-4 sm:grid-cols-[11rem_1fr_8rem] sm:gap-x-6">
            <div className="col-span-2 sm:col-span-1">
              <p className="text-sm font-semibold">{label}</p>
              <p className="text-xs text-muted-foreground">{when} · {groups.reduce((sum, g) => sum + g.runs.length, 0)} runs</p>
            </div>
            <Tally unit="epic items a week" square groups={groups.map((g) => ({ name: g.name, color: EPIC, count: avgEpics(g.runs) }))} />
            <div className="tabular-nums">
              <p>
                <span className="font-wow text-2xl">{perPlayer(groups.flatMap((g) => g.runs))}</span>
                <span className="text-xs text-muted-foreground"> per player</span>
              </p>
              {groups.length > 1 && <p className="mt-1.5 text-xs text-muted-foreground">{groups.map((g) => `${g.name} · ${perPlayer(g.runs)}`).join("  ")}</p>}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm leading-6 text-muted-foreground">
        Counts epic-quality gear recorded in each report: {epics(evening).toLocaleString("en-US")} items for the evening team in all. Crafting materials, plans, the Head of Nefarian and mounts are left out. One run has no loot record and is not counted.
      </p>
      <div className="mt-5">
        <LootButton />
      </div>
    </StudySection>
  );
}
