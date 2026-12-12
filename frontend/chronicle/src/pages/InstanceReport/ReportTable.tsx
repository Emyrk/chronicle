import { useMemo, useState } from "react";

export interface ReportTableRow {
  id: string;
  name: string;
  amount: number;
  hits?: number;
  crits?: number;
  misses?: number;
  overheal?: number;
  color?: string;
}

type SortKey = "name" | "amount" | "hits" | "crits" | "overheal";
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

export function ReportTable({ rows, durationMs, rateLabel, detail = false, onSelect, selectedSeries = [], onToggleSeries, caption }: {
  rows: readonly ReportTableRow[];
  durationMs: number;
  rateLabel: string;
  detail?: boolean;
  onSelect?: (id: string) => void;
  selectedSeries?: readonly string[];
  onToggleSeries?: (id: string) => void;
  caption: string;
}) {
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({ key: "amount", descending: true });
  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const value = sort.key === "name" ? a.name.localeCompare(b.name) : (a[sort.key] ?? 0) - (b[sort.key] ?? 0);
    return (sort.descending ? -value : value) || a.id.localeCompare(b.id);
  }), [rows, sort]);
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const max = Math.max(0, ...rows.map(row => row.amount));
  const seconds = durationMs / 1000;
  const hasOverheal = rows.some(row => row.overheal !== undefined);
  const sortHeader = (key: SortKey, label: string) => (
    <th scope="col" aria-sort={sort.key === key ? sort.descending ? "descending" : "ascending" : "none"} className="border-r border-border/60 px-2 py-2 font-normal">
      <button type="button" className="w-full whitespace-nowrap focus-visible:outline-2 focus-visible:outline-primary" onClick={() => setSort(previous => ({ key, descending: previous.key === key ? !previous.descending : key !== "name" }))}>{label}{sort.key === key && <span aria-hidden="true"> {sort.descending ? "↓" : "↑"}</span>}</button>
    </th>
  );

  return (
    <div className="styled-scrollbar overflow-x-auto border border-border">
      <table className="w-full min-w-[560px] border-collapse text-xs tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted text-muted-foreground"><tr>
          {sortHeader("name", "Name")}{sortHeader("amount", "Amount")}
          {detail && <>{sortHeader("hits", "Hits")}{sortHeader("crits", "Crits")}</>}
          {hasOverheal && sortHeader("overheal", "Overheal")}
          <th scope="col" className="px-2 py-2 text-right font-normal">{rateLabel}</th>
          {onToggleSeries && <th scope="col" className="px-2 py-2 font-normal">Graph</th>}
        </tr></thead>
        <tbody>
          {sorted.map(row => (
            <tr key={row.id} className="border-t border-border/60 odd:bg-muted/10 hover:bg-muted/40">
              <th scope="row" className="w-[24%] min-w-36 border-r border-border/60 px-2 py-1.5 text-left font-normal">
                <span className="mr-2 inline-block size-2" style={{ backgroundColor: row.color ?? "var(--color-primary)" }} aria-hidden="true" />
                {onSelect ? <button type="button" className="text-left hover:underline focus-visible:outline-2 focus-visible:outline-primary" style={{ color: row.color }} onClick={() => onSelect(row.id)}>{row.name}</button> : row.name}
              </th>
              <td className="min-w-48 border-r border-border/60 px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-12 shrink-0 text-right text-muted-foreground">{total ? (100 * row.amount / total).toFixed(2) : "0.00"}%</span>
                  <span className="relative h-3 flex-1 bg-muted/30" aria-hidden="true"><span className="absolute inset-y-0 left-0 opacity-75" style={{ width: `${max ? 100 * row.amount / max : 0}%`, backgroundColor: row.color ?? "var(--color-primary)" }} /></span>
                  <span className="w-16 shrink-0 text-right" title={number.format(row.amount)}>{compact.format(row.amount)}</span>
                </div>
              </td>
              {detail && <><td className="px-2 text-right">{row.hits === undefined ? "—" : number.format(row.hits)}</td><td className="px-2 text-right">{row.crits === undefined ? "—" : number.format(row.crits)}</td></>}
              {hasOverheal && <td className="px-2 text-right text-muted-foreground">{row.overheal === undefined ? "—" : compact.format(row.overheal)}</td>}
              <td className="px-2 text-right text-foreground">{seconds > 0 ? number.format(row.amount / seconds) : "—"}</td>
              {onToggleSeries && <td className="text-center"><button type="button" aria-label={`Show ${row.name} on graph`} aria-pressed={selectedSeries.includes(row.id)} onClick={() => onToggleSeries(row.id)} className="px-3 py-1.5 text-muted-foreground hover:text-foreground aria-pressed:text-primary focus-visible:outline-2 focus-visible:outline-primary">{selectedSeries.includes(row.id) ? "−" : "+"}</button></td>}
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={2 + (detail ? 2 : 0) + (hasOverheal ? 1 : 0) + 1 + (onToggleSeries ? 1 : 0)} className="px-4 py-10 text-center text-muted-foreground">No matching events in this selection.</td></tr>}
        </tbody>
        <tfoot className="border-t border-border bg-muted/50"><tr>
          <th scope="row" className="px-2 py-2 text-left font-medium">Total</th>
          <td className="px-2 py-2 text-right">{number.format(total)}</td>
          {detail && <><td /><td /></>}{hasOverheal && <td />}
          <td className="px-2 py-2 text-right">{seconds > 0 ? number.format(total / seconds) : "—"}</td>
          {onToggleSeries && <td />}
        </tr></tfoot>
      </table>
    </div>
  );
}
