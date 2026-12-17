import { useSyncExternalStore, type ReactNode } from "react";
import { groups } from "../data/ulduar";

export const ulduarTeams = [
  { id: "tuggin", name: "Tuggin n Zuggin", color: groups[0].color },
  { id: "zeug", name: "zEUg zEUg", color: groups[2].color },
];

// Which team's tab is open. One choice for the page, so every section with team tabs shows the same team.
let selected = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const selectUlduarTeam = (index: number) => {
  selected = index;
  listeners.forEach((listener) => listener());
};
export const useUlduarTeam = () =>
  useSyncExternalStore(
    subscribe,
    () => selected,
    () => 0,
  );

/**
 * A bordered box with one tab per raid team. Both panels sit in the same grid cell and only the open one shows, so
 * the box keeps its height when the tab changes.
 */
export function UlduarTeamTabs({ children }: { children: (index: number) => ReactNode }) {
  const open = useUlduarTeam();
  return (
    <div className="rounded-lg border border-white/15 bg-background">
      <div role="tablist" aria-label="Team" className="flex border-b border-white/15">
        {ulduarTeams.map((team, i) => (
          <button
            key={team.id}
            type="button"
            role="tab"
            aria-selected={i === open}
            className={`cursor-pointer whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold ${i === open ? "bg-white/[0.04]" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            style={i === open ? { borderColor: team.color, color: team.color } : undefined}
            onClick={() => selectUlduarTeam(i)}
          >
            {team.name}
          </button>
        ))}
      </div>
      <div className="grid">
        {ulduarTeams.map((team, i) => (
          <div key={team.id} role="tabpanel" inert={i !== open} className={`col-start-1 row-start-1 min-w-0 p-3 sm:p-5 ${i === open ? "" : "invisible"}`}>
            {children(i)}
          </div>
        ))}
      </div>
    </div>
  );
}
