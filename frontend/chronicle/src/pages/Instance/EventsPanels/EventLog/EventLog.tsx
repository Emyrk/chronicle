/* eslint-disable react-refresh/only-export-components -- Panel factory and its view share this module. */
/**
 * Event Log panel: every raw event behind the layout's line chart lines, in
 * one scrolling list (only the rows on screen are rendered).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link2, ListTree, Search } from "lucide-react";
import { SpellIdTooltip } from "@/components/ui/SpellIdTooltip";
import { instanceEntityAttributes } from "@/components/ui/PlayerMetricChart/instanceEntity";
import { getClassColorVar } from "@/pages/ArmoryPage/types";
import { cn } from "@/lib/utils";
import { useTimeRangeContextOptional } from "../../TimeRangeContext";
import { GenericPanel } from "../GenericPanel";
import { schoolColor } from "../Map/replayEffects";
import type { PanelDefinition, PanelRenderProps } from "../types";
import { eventLogProcessor, EVENT_LOG_MAX_ROWS, type EventLogProcessorEvent, type EventLogResult } from "./eventLog.processor";
import { formatLogTime, outcomeLabels, rowDetail, rowKind, rowLine, visibleRows } from "./eventLogView";

const ROW_HEIGHT = 22;
const OVERSCAN = 12;
const HEAL_COLOR = "var(--color-school-nature)";
const CRIT_COLOR = "#facc15";
const MUTED = "#71717a";
const COLUMNS = "grid-cols-[3.75rem_0.5rem_minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,1.1fr)_5.5rem_minmax(0,1.3fr)]";

export function createEventLogPanel(): PanelDefinition<EventLogResult, EventLogProcessorEvent> {
  return {
    ...eventLogProcessor,
    label: "Event Log",
    icon: <ListTree className="h-4 w-4" />,
    keybinds: [],
    // Follow the line chart's selected time range, like the line chart's own zoom.
    defaultFilters: [{ type: "time_range" as const, value: "controller" }],
    render: (props) => <EventLogContent {...props} />,
  };
}

function EventLogContent(props: PanelRenderProps<EventLogResult>) {
  const { result, context } = props;
  const players = context.instance.players ?? {};
  const units = context.instance.units ?? {};
  const timeRange = useTimeRangeContextOptional();
  const [search, setSearch] = useState("");
  const [hiddenLines, setHiddenLines] = useState<ReadonlySet<number>>(new Set());

  const nameOf = (guid: string) => players[guid]?.name ?? units[guid]?.name ?? (guid ? "Unknown" : "");
  const colorOf = (guid: string) => {
    if (players[guid]) return getClassColorVar(players[guid].class);
    const owner = units[guid]?.owner?.toString();
    if (owner && players[owner]) return "#67e8f9";
    return "var(--color-class-enemy)";
  };

  const instancePlayers = context.instance.players;
  const instanceUnits = context.instance.units;
  const rows = useMemo(
    () => visibleRows(result, hiddenLines, search, (guid) => instancePlayers?.[guid]?.name ?? instanceUnits?.[guid]?.name ?? ""),
    [result, hiddenLines, search, instancePlayers, instanceUnits],
  );

  const toggleLine = (index: number) => setHiddenLines((prev) => {
    const next = new Set(prev);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    return next;
  });

  const rangeLabel = timeRange?.enabled && timeRange.startOffsetMs != null && timeRange.endOffsetMs != null
    ? `${formatLogTime(Math.min(timeRange.startOffsetMs, timeRange.endOffsetMs))}–${formatLogTime(Math.max(timeRange.startOffsetMs, timeRange.endOffsetMs))}`
    : null;

  return (
    <GenericPanel {...props}>
      <div className="flex min-h-0 flex-1 flex-col gap-1.5">
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs">
          <span className="flex items-center gap-1 text-zinc-400" title="Rows are the events counted by the line chart's visible lines">
            <Link2 className="h-3 w-3 text-sky-400" />
            Line chart{rangeLabel ? ` · ${rangeLabel}` : ""}
          </span>
          {result.lines.map((line, index) => (
            <button
              key={line.id}
              type="button"
              aria-pressed={!hiddenLines.has(index)}
              onClick={() => toggleLine(index)}
              className={cn(
                "flex cursor-pointer items-center gap-1 rounded border border-zinc-700 px-1.5 py-px hover:border-zinc-500",
                hiddenLines.has(index) && "text-zinc-500 line-through",
              )}
            >
              <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: hiddenLines.has(index) ? "transparent" : line.color, border: `1.5px solid ${line.color}` }} />
              {line.name}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-1 rounded border border-zinc-700 px-1.5 py-px focus-within:border-blue-500">
            <Search className="h-3 w-3 text-zinc-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search unit or ability…"
              aria-label="Search the event log"
              className="w-40 bg-transparent outline-none placeholder:text-zinc-500"
            />
          </label>
          <span className="tabular-nums text-zinc-500">
            {rows.length.toLocaleString()} events
            {result.truncated > 0 && ` (first ${EVENT_LOG_MAX_ROWS.toLocaleString()})`}
          </span>
        </div>

        {result.lines.length === 0 ? (
          <div className="flex flex-1 items-center justify-center px-4 text-center text-xs text-muted-foreground">
            Add a line chart to this layout. The Event Log lists the events behind its lines.
          </div>
        ) : (
          <VirtualRows
            rows={rows}
            render={(row) => (
              <LogRow result={result} row={row} hiddenLines={hiddenLines} nameOf={nameOf} colorOf={colorOf} instance={context.instance} />
            )}
          />
        )}
      </div>
    </GenericPanel>
  );
}

/** A scrolling list that renders only the rows in view. */
function VirtualRows({ rows, render }: { rows: readonly number[]; render: (row: number) => React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(400);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const first = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((scrollTop + height) / ROW_HEIGHT) + OVERSCAN);

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded border border-white/5 font-mono text-xs">
      <div className={cn("grid shrink-0 gap-2 border-b border-white/10 px-2 py-1 font-sans text-[10px] font-medium uppercase tracking-wide text-zinc-500", COLUMNS)}>
        <span>Time</span>
        <span />
        <span>Source</span>
        <span>Ability</span>
        <span>Target</span>
        <span className="text-right">Amount</span>
        <span>Outcome</span>
      </div>
      <div ref={ref} className="styled-scrollbar relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden" onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}>
        {rows.length === 0 ? (
          <div className="px-2 py-3 font-sans text-muted-foreground">No events for these lines in the selected fights.</div>
        ) : (
          <div style={{ height: rows.length * ROW_HEIGHT }} className="relative">
            {rows.slice(first, last).map((row, offset) => (
              <div
                key={row}
                className={cn("absolute inset-x-0", (first + offset) % 2 === 1 && "bg-white/[0.025]")}
                style={{ top: (first + offset) * ROW_HEIGHT, height: ROW_HEIGHT }}
              >
                {render(row)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function LogRow({ result, row, hiddenLines, nameOf, colorOf, instance }: {
  result: EventLogResult;
  row: number;
  hiddenLines: ReadonlySet<number>;
  nameOf: (guid: string) => string;
  colorOf: (guid: string) => string;
  instance: PanelRenderProps<EventLogResult>["context"]["instance"];
}) {
  const kind = rowKind(result, row);
  const line = result.lines[rowLine(result, row, hiddenLines)];
  const unit = (index: number) => {
    if (index < 0) return <span />;
    const guid = result.guids[index];
    return (
      <span className="truncate" style={{ color: colorOf(guid) }} {...instanceEntityAttributes(instance, guid)}>
        {nameOf(guid)}
      </span>
    );
  };
  const spell = result.spell[row] >= 0 ? result.spells[result.spell[row]] : null;
  const crit = outcomeLabels(result.hitType[row]).includes("Crit");
  const outcomes = outcomeLabels(result.hitType[row]).filter((label) => label !== "Crit");
  const detail = rowDetail(result, row);
  const amount = result.amount[row];

  let ability: React.ReactNode = null;
  if (kind === "death") {
    ability = <span className="text-red-400">☠ died</span>;
  } else if (spell) {
    const color = kind === "heal" ? HEAL_COLOR : result.school[row] ? schoolColor(result.school[row]) : "var(--foreground)";
    ability = (
      <span className="flex min-w-0 items-center gap-1 truncate [&_img]:shrink-0" style={{ color }}>
        <SpellIdTooltip spellId={spell.id} name={spell.name} size={14} />
      </span>
    );
  }

  let amountText = "";
  if (kind === "heal") amountText = `+${amount.toLocaleString()}`;
  else if (kind === "resource") amountText = `+${amount.toLocaleString()} ${result.note[row] >= 0 ? result.notes[result.note[row]] : ""}`.trim();
  else if (kind === "extra_attack") amountText = `${amount} extra`;
  else if (kind === "damage") amountText = amount.toLocaleString();

  return (
    <div className={cn("grid h-full items-center gap-2 whitespace-nowrap px-2", COLUMNS)}>
      <span className="text-zinc-500 tabular-nums">{formatLogTime(result.time[row])}</span>
      <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: line?.color }} title={line?.name} />
      {kind === "death" ? unit(result.target[row]) : unit(result.source[row])}
      {ability}
      {kind === "death" ? (result.source[row] >= 0 ? <span className="flex min-w-0 gap-1"><span className="text-zinc-500">by</span>{unit(result.source[row])}</span> : <span />) : unit(result.target[row])}
      <span
        className={cn("truncate text-right tabular-nums", crit && "font-bold")}
        style={{ color: crit ? CRIT_COLOR : kind === "heal" ? (amount - result.over[row] > 0 ? HEAL_COLOR : MUTED) : undefined }}
      >
        {amountText}
      </span>
      <span className="truncate text-zinc-400">
        {[crit ? "Crit" : null, ...outcomes, detail || null].filter(Boolean).join(" · ")}
      </span>
    </div>
  );
}
