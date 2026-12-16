import { useSyncExternalStore, type ReactNode } from "react";

// Which team's tab is open. One choice for the whole page, so every tabbed section shows the same team.
let selected = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const select = (index: number) => {
  selected = index;
  listeners.forEach((listener) => listener());
};

/** The open team tab, shared by every section that has team tabs. */
export const useTeamTab = () =>
  useSyncExternalStore(
    subscribe,
    () => selected,
    () => 0,
  );

/**
 * A bordered box with one tab per team on top. Picking a tab switches every such box on the page.
 * Every team's panel is laid out in the same grid cell and only the open one is visible, so the box is as tall as
 * its tallest panel and the page does not jump when the tab changes.
 */
export function TeamTabs({ tabs, className = "", children }: { tabs: readonly { name: string; color: string }[]; className?: string; children: (index: number) => ReactNode }) {
  const open = useTeamTab();
  return (
    <div className={`rounded-lg border border-white/15 bg-background ${className}`}>
      <div role="tablist" aria-label="Team" className="styled-scrollbar flex overflow-x-auto overflow-y-hidden border-b border-white/15">
        {tabs.map((tab, i) => (
          <button
            key={tab.name}
            type="button"
            role="tab"
            aria-selected={i === open}
            className={`cursor-pointer whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold ${i === open ? "bg-white/[0.04]" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            style={i === open ? { borderColor: tab.color, color: tab.color } : undefined}
            onClick={() => select(i)}
          >
            {tab.name}
          </button>
        ))}
      </div>
      <div className="grid">
        {tabs.map((tab, i) => (
          <div key={tab.name} role="tabpanel" inert={i !== open} className={`col-start-1 row-start-1 min-w-0 space-y-6 p-3 sm:p-5 ${i === open ? "" : "invisible"}`}>
            {children(i)}
          </div>
        ))}
      </div>
    </div>
  );
}
