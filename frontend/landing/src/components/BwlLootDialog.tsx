import { useRef, useState, type ReactNode } from "react";
import { colors } from "../data/bwlRuns";
import lootByTeam from "../data/zugZugBwlLootByTeam.json";

const EPIC = "#a335ee";

// zugZugBwlLootByTeam.json: one row per epic gear item looted in a Blackwing Lair report, most looted first:
// [name, early team, evening team as one roster (before the split and after the regroup), Friday group, Wednesday group].
const items = lootByTeam as [string, number, number, number, number][];
const teams = [
  { name: "Early", color: colors.early },
  { name: "Evening", color: colors.evening },
  { name: "Friday", color: colors.friday },
  { name: "Wednesday", color: colors.wednesday },
];
const sum = (counts: number[]) => counts.reduce((a, b) => a + b, 0);
const teamTotals = teams.map((_, i) => sum(items.map((item) => item[i + 1] as number)));
const total = sum(teamTotals);

/** A button that opens every epic gear item looted in Blackwing Lair, counted for each team. */
export function LootButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  // Column to sort by: -1 is the item name, 0 the total, 1 and up a team. Numbers start high, names start at A.
  const [sort, setSort] = useState({ column: 0, down: true });
  const value = (item: (typeof items)[number], column: number) => (column === 0 ? sum(item.slice(1) as number[]) : (item[column] as number));
  const shown = items
    .filter(([name]) => name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => {
      const order = sort.column < 0 ? a[0].localeCompare(b[0]) : value(a, sort.column) - value(b, sort.column);
      return (sort.down ? -order : order) || a[0].localeCompare(b[0]);
    });
  const header = (column: number, label: ReactNode, color?: string) => (
    <th key={column} className={column < 0 ? "p-0 text-left" : "p-0"} aria-sort={sort.column !== column ? "none" : sort.down ? "descending" : "ascending"}>
      <button
        type="button"
        className="w-full cursor-pointer whitespace-nowrap px-1 py-2 font-semibold hover:bg-white/10 sm:px-2"
        style={{ color, textAlign: "inherit" }}
        onClick={() => setSort({ column, down: sort.column === column ? !sort.down : column >= 0 })}
      >
        {label}
        <span aria-hidden="true" className={sort.column === column ? "" : "hidden opacity-25 sm:inline"}> {sort.column === column && !sort.down ? "▲" : "▼"}</span>
      </button>
    </th>
  );
  return (
    <>
      <button
        type="button"
        className="mt-2 rounded border px-3 py-1.5 text-sm font-semibold hover:bg-card"
        style={{ borderColor: EPIC, color: "#c98bff" }}
        onClick={() => dialog.current?.showModal()}
      >
        Loot · {total.toLocaleString("en-US")} epics by team
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="loot-dialog-title"
        onClose={() => {
          setSearch("");
          setSort({ column: 0, down: true });
        }}
        onClick={(event) => event.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(94vw,44rem)] rounded-lg border border-border bg-background text-foreground shadow-xl backdrop:bg-black/75"
      >
        <div className="flex max-h-[85dvh] flex-col gap-3 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h3 id="loot-dialog-title" className="font-wow text-2xl">
              Epic gear from Blackwing Lair
            </h3>
            <button type="button" className="rounded border border-border px-3 py-1" onClick={() => dialog.current?.close()}>
              Close
            </button>
          </div>
          <dl className="grid grid-cols-3 gap-2 tabular-nums sm:grid-cols-5">
            {[{ name: "Total", color: EPIC }, ...teams].map(({ name, color }, i) => (
              <div key={name} className="rounded border border-white/10 bg-white/[0.03] px-2.5 py-1.5">
                <dd className="font-wow text-2xl leading-7" style={{ color: i ? color : "#c98bff" }}>
                  {(i ? teamTotals[i - 1] : total).toLocaleString("en-US")}
                </dd>
                <dt className="text-xs text-muted-foreground">{name}</dt>
              </div>
            ))}
          </dl>
          <input
            aria-label="Search items"
            type="search"
            placeholder="Search items"
            className="rounded bg-card px-2 py-1.5 text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="styled-scrollbar min-h-0 overflow-auto">
            <table className="w-full text-right text-xs tabular-nums sm:text-sm">
              <thead className="sticky top-0 bg-card">
                <tr>
                  {header(-1, "Item")}
                  {header(0, "Total")}
                  {teams.map((team, n) =>
                    header(
                      n + 1,
                      <>
                        <span className="sm:hidden">{team.name.slice(0, 3)}</span>
                        <span className="hidden sm:inline">{team.name}</span>
                      </>,
                      team.color,
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {shown.map(([name, ...counts]) => (
                  <tr key={name} className="border-b border-border">
                    <th className="px-1 py-2 text-left font-normal sm:px-2" style={{ color: "#c98bff" }}>{name}</th>
                    <td className="px-1 py-2 font-semibold sm:px-2">{sum(counts)}</td>
                    {counts.map((count, i) => (
                      <td key={teams[i].name} className={`px-1 py-2 sm:px-2 ${count ? "" : "text-muted-foreground/40"}`}>{count || "–"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!shown.length && <p className="py-6 text-center text-sm">No matching items.</p>}
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            Epic-quality gear looted during each report, including pieces later disenchanted. Crafting materials, plans, the Head of Nefarian and the
            mount are left out. "Evening" is the evening team as one roster, before the split and after the regroup.
          </p>
        </div>
      </dialog>
    </>
  );
}
