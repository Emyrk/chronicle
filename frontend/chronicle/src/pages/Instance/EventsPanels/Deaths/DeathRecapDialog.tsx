/**
 * DeathRecapDialog - the full death recap: a health line chart, a spell-icon
 * timeline and a filterable event table that share one playhead.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Filter, HeartPulse, Pause, Play, RotateCcw, Shield, Swords } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu/DropdownMenu";
import { SpellIdTooltip } from "@/components/ui/SpellIdTooltip/SpellIdTooltip";
import { RelativeHealthBar } from "@/components/ui/RelativeHealthBar/RelativeHealthBar";
import { calculateRelativeHealth } from "@/components/ui/RelativeHealthBar/relativeHealth";
import { instanceEntityAttributes } from "@/components/ui/PlayerMetricChart/instanceEntity";
import type { Instance } from "@/pages/Instance/InstancePage";
import { cn } from "@/lib/utils";
import {
  incomingEventsWindowMilli,
  relativeHealthMessagesAtCursor,
  type IncomingEventsWindow,
} from "../IncomingEvents/incomingEventsTimeline";
import type { DeathEvent } from "./deaths.processor";
import { CasterName, RecapAmount } from "./DeathRecap";
import {
  RECAP_EVENT_KINDS,
  getSchoolColor,
  healthSeries,
  lastRowAtOrBefore,
  layoutTimelineIcons,
  recapRows,
  type RecapEventKind,
  type RecapRow,
} from "./deathRecapTimeline";

const WINDOWS: IncomingEventsWindow[] = [10, 20, 30, 60, "all"];
const SPEEDS = [0.5, 1, 2, 4];
const ICON_PX = 26;
const ICON_LANES = 3;

const KIND_STYLES: Record<RecapEventKind, { row: string; text: string; border: string; label: string }> = {
  damage: { row: "bg-red-500/[0.06]", text: "text-red-300", border: "border-red-500/80", label: "Damage" },
  heal: { row: "bg-green-500/[0.06]", text: "text-green-300", border: "border-green-500/80", label: "Heal" },
  absorbed: { row: "bg-blue-500/[0.06]", text: "text-blue-300", border: "border-blue-500/80", label: "Absorb" },
  resource_change: { row: "bg-green-500/[0.04]", text: "text-green-300/80", border: "border-green-400/60", label: "Energize" },
  aura_cast: { row: "bg-yellow-500/[0.05]", text: "text-yellow-300", border: "border-yellow-500/70", label: "Cast" },
};

function formatSeconds(milli: number): string {
  return `${(milli / 1000).toFixed(2)}s`;
}

function rowAbility(row: RecapRow): { spellId: number | null; name: string } {
  return row.type === "absorbed"
    ? { spellId: row.absorbSpellId ?? null, name: row.absorbSpellName || row.sourceName }
    : { spellId: row.spellId, name: row.sourceName };
}

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

interface DeathRecapDialogProps {
  death: DeathEvent;
  instance: Pick<Instance, "players" | "realm">;
  window: IncomingEventsWindow;
  onWindowChange: (window: IncomingEventsWindow) => void;
  onClose: () => void;
}

export function DeathRecapDialog({ death, instance, window, onWindowChange, onClose }: DeathRecapDialogProps) {
  const windowMilli = useMemo(
    () => incomingEventsWindowMilli(window, death.recap, death.offsetMilli),
    [window, death.recap, death.offsetMilli],
  );
  const allRows = useMemo(
    () => recapRows(death.recap, death.offsetMilli, windowMilli),
    [death.recap, death.offsetMilli, windowMilli],
  );
  const series = useMemo(
    () => healthSeries(death.recap, death.offsetMilli, windowMilli),
    [death.recap, death.offsetMilli, windowMilli],
  );

  const [hiddenKinds, setHiddenKinds] = useState<Set<RecapEventKind>>(() => new Set());
  const [hiddenSpells, setHiddenSpells] = useState<Set<string>>(() => new Set());
  const [cursor, setCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const rows = useMemo(() => allRows.filter((row) => !hiddenKinds.has(row.type)), [allRows, hiddenKinds]);
  const kindCounts = useMemo(() => {
    const counts = new Map<RecapEventKind, number>();
    for (const row of allRows) counts.set(row.type, (counts.get(row.type) ?? 0) + 1);
    return counts;
  }, [allRows]);
  const spells = useMemo(() => {
    const names = new Map<string, number>();
    for (const row of rows) {
      const name = rowAbility(row).name;
      names.set(name, (names.get(name) ?? 0) + 1);
    }
    return Array.from(names).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [rows]);
  const timelineRows = useMemo(
    () => rows.filter((row) => !hiddenSpells.has(rowAbility(row).name)),
    [rows, hiddenSpells],
  );

  // Playback advances the playhead in real time, scaled by speed.
  const cursorRef = useRef(cursor);
  useEffect(() => { cursorRef.current = cursor; }, [cursor]);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const next = Math.min(0, (cursorRef.current ?? -windowMilli) + (now - last) * speed);
      last = now;
      cursorRef.current = next;
      setCursor(next);
      if (next >= 0) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, windowMilli]);

  const togglePlay = () => {
    if (!playing && (cursor === null || cursor >= 0)) setCursor(-windowMilli);
    setPlaying(!playing);
  };
  const reset = () => {
    setPlaying(false);
    setCursor(null);
  };
  const seek = (relativeMilli: number) => {
    setPlaying(false);
    setCursor(Math.max(-windowMilli, Math.min(0, relativeMilli)));
  };

  const activeIndex = cursor === null ? -1 : lastRowAtOrBefore(rows, cursor);
  const healthMessages = useMemo(
    () => relativeHealthMessagesAtCursor(death.recap, death.offsetMilli, windowMilli, cursor ?? 0),
    [death.recap, death.offsetMilli, windowMilli, cursor],
  );
  const healthState = useMemo(() => calculateRelativeHealth(healthMessages), [healthMessages]);

  const classColor = `var(--color-class-${death.className.toLowerCase()})`;
  const killingBlow = death.attribution;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="flex h-[90vh] max-w-[min(1500px,96vw)] flex-col gap-3 p-4 sm:max-w-[min(1500px,96vw)]"
        data-death-recap-dialog
        onClick={(event) => event.stopPropagation()}
      >
        <div className="pr-8">
          <DialogTitle className="text-base">
            Death recap ·{" "}
            <span style={{ color: classColor }} {...instanceEntityAttributes(instance, death.playerID)}>
              {death.playerName}
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            {window === "all" ? "All retained history" : `${window}s before death`} through death.
            {killingBlow && (
              <> Killed by {death.killerName || "Unknown"}'s {killingBlow.sourceName} for{" "}
                <span className={getSchoolColor(killingBlow.school)}>{killingBlow.amount.toLocaleString()}</span>.</>
            )}
            {" "}Click the chart, timeline or a row to move the playhead.
          </DialogDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">Window</span>
          {WINDOWS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => { reset(); onWindowChange(value); }}
              className={cn(
                "rounded border px-2 py-0.5 font-mono",
                window === value
                  ? "border-amber-300/40 bg-amber-300/10 text-amber-200"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {value === "all" ? "All" : `${value}s`}
            </button>
          ))}
          <div className="flex-1" />
          <span className="font-mono text-amber-200/80">
            {cursor === null ? "no playhead" : `${formatSeconds(cursor)}`}
          </span>
          <label className="flex items-center gap-1 text-muted-foreground">
            Speed
            <select
              value={speed}
              onChange={(event) => setSpeed(Number(event.target.value))}
              className="rounded border border-border bg-background px-1 py-0.5 text-foreground"
            >
              {SPEEDS.map((value) => <option key={value} value={value}>{value}×</option>)}
            </select>
          </label>
          <button
            type="button"
            onClick={togglePlay}
            className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-muted"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {playing ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            onClick={reset}
            className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-muted"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto styled-scrollbar">
            <HealthChart series={series} windowMilli={windowMilli} cursor={cursor} onSeek={seek} />

            <div className="rounded border border-border">
              <div className="flex items-center gap-2 border-b border-border px-2 py-1.5 text-xs">
                <span className="text-muted-foreground">Spell timeline</span>
                <SpellFilter spells={spells} hidden={hiddenSpells} onChange={setHiddenSpells} />
                <div className="flex-1" />
                <span className="text-2xs text-muted-foreground">Hidden spells stay in the event log.</span>
              </div>
              <SpellTimeline rows={timelineRows} windowMilli={windowMilli} cursor={cursor} onSeek={seek} />
            </div>

            <div className="rounded border border-border px-3 py-2">
              <div className="mb-1.5 flex items-baseline gap-2">
                <span className="text-2xs uppercase tracking-widest text-muted-foreground">
                  {cursor === null ? "At death" : "At playhead"}
                </span>
                <span className="text-[9px] text-muted-foreground/60">
                  {healthState.actualHealth ? "actual HP from unit resources" : "relative change · max HP unknown"}
                </span>
              </div>
              <RelativeHealthBar messages={healthMessages} state={healthState} />
              <div className="mt-1.5 flex flex-wrap gap-4 font-mono text-2xs">
                <span className="text-red-300"><Swords className="mr-1 inline h-3 w-3" />{healthState.damage.toLocaleString()} taken</span>
                <span className="text-green-300"><HeartPulse className="mr-1 inline h-3 w-3" />{healthState.effectiveHealing.toLocaleString()} healed</span>
                <span className="text-blue-300"><Shield className="mr-1 inline h-3 w-3" />{healthState.prevented.toLocaleString()} prevented</span>
                {healthState.overhealing > 0 && <span className="text-amber-300/70">+{healthState.overhealing.toLocaleString()} overheal</span>}
              </div>
            </div>
          </div>

          <EventTable
            rows={rows}
            instance={instance}
            activeIndex={activeIndex}
            cursor={cursor}
            kindCounts={kindCounts}
            hiddenKinds={hiddenKinds}
            onHiddenKindsChange={setHiddenKinds}
            onSeek={seek}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function pointerMilli(event: PointerEvent<HTMLElement>, windowMilli: number): number {
  const rect = event.currentTarget.getBoundingClientRect();
  const fraction = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(rect.width, 1)));
  return -windowMilli + fraction * windowMilli;
}

function useScrub(windowMilli: number, onSeek: (relativeMilli: number) => void) {
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      onSeek(pointerMilli(event, windowMilli));
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) onSeek(pointerMilli(event, windowMilli));
    },
  };
}

function Playhead({ cursor, windowMilli }: { cursor: number | null; windowMilli: number }) {
  if (cursor === null) return null;
  return (
    <div
      className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-amber-200 shadow-[0_0_8px_rgba(253,230,138,.6)]"
      style={{ left: `${((cursor + windowMilli) / windowMilli) * 100}%` }}
      data-recap-playhead
    />
  );
}

function HealthChart({ series, windowMilli, cursor, onSeek }: {
  series: ReturnType<typeof healthSeries>;
  windowMilli: number;
  cursor: number | null;
  onSeek: (relativeMilli: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const scrub = useScrub(windowMilli, onSeek);
  const width = 1000;
  const height = 160;
  const x = (relativeMilli: number) => ((relativeMilli + windowMilli) / windowMilli) * width;
  const y = (health: number) =>
    height - 6 - ((health - series.minimum) / (series.maximum - series.minimum)) * (height - 12);

  // Health changes in steps, so draw a step line.
  let line = "";
  series.points.forEach((point, index) => {
    if (index === 0) line = `M${x(point.relativeMilli)},${y(point.health)}`;
    else line += ` H${x(point.relativeMilli)} V${y(point.health)}`;
  });
  const area = `${line} V${height} H${x(series.points[0]?.relativeMilli ?? -windowMilli)} Z`;
  const ticks = 5;
  const hoverHealth = hover === null
    ? null
    : [...series.points].reverse().find((point) => point.relativeMilli <= hover)?.health ?? null;

  return (
    <div className="rounded border border-border">
      <div className="flex items-baseline gap-2 border-b border-border px-2 py-1.5 text-xs">
        <span className="text-muted-foreground">{series.actual ? "Health" : "Net health change"}</span>
        {hover !== null && hoverHealth !== null && (
          <span className="font-mono text-2xs text-foreground">
            {formatSeconds(hover)} · {Math.round(hoverHealth).toLocaleString()}
          </span>
        )}
      </div>
      <div
        className="relative mx-[13px] h-40 cursor-crosshair select-none"
        {...scrub}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setHover(-windowMilli + ((event.clientX - rect.left) / Math.max(rect.width, 1)) * windowMilli);
        }}
        onMouseLeave={() => setHover(null)}
        data-recap-health-chart
      >
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          {Array.from({ length: ticks + 1 }, (_, i) => (
            <line key={i} x1={(i / ticks) * width} x2={(i / ticks) * width} y1={0} y2={height} stroke="currentColor" className="text-white/5" />
          ))}
          {!series.actual && series.minimum < 0 && (
            <line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke="currentColor" strokeDasharray="4 4" className="text-white/20" />
          )}
          <path d={area} className="fill-rose-500/20" />
          <path d={line} fill="none" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" className="text-rose-400" />
        </svg>
        {Array.from({ length: ticks + 1 }, (_, i) => (
          <span
            key={i}
            className="pointer-events-none absolute bottom-0.5 -translate-x-1/2 font-mono text-[9px] text-muted-foreground/70 first:translate-x-0 last:-translate-x-full"
            style={{ left: `${(i / ticks) * 100}%` }}
          >
            {Math.round((-windowMilli + (i / ticks) * windowMilli) / 1000)}s
          </span>
        ))}
        {hover !== null && (
          <div className="pointer-events-none absolute inset-y-0 w-px bg-white/30" style={{ left: `${((hover + windowMilli) / windowMilli) * 100}%` }} />
        )}
        <Playhead cursor={cursor} windowMilli={windowMilli} />
      </div>
    </div>
  );
}

function SpellTimeline({ rows, windowMilli, cursor, onSeek }: {
  rows: RecapRow[];
  windowMilli: number;
  cursor: number | null;
  onSeek: (relativeMilli: number) => void;
}) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const scrub = useScrub(windowMilli, onSeek);
  const icons = useMemo(
    () => layoutTimelineIcons(rows, windowMilli, Math.max(width, 1), ICON_PX, ICON_LANES),
    [rows, windowMilli, width],
  );
  const lanes = Math.max(1, ...icons.map((icon) => icon.lane + 1));

  // Icons centre on their time; the 13px inset matches the health chart so playheads line up.
  return (
    <div className="py-2">
      <div
        ref={ref}
        className="relative mx-[13px] cursor-crosshair select-none"
        style={{ height: lanes * (ICON_PX + 4) }}
        {...scrub}
        data-recap-spell-timeline
      >
        {icons.map(({ row, position, lane }) => {
          const ability = rowAbility(row);
          const past = cursor === null || row.relativeMilli <= cursor;
          return (
            <div
              key={row.key}
              className={cn(
                "absolute overflow-hidden rounded border-2 bg-black transition-opacity",
                KIND_STYLES[row.type].border,
                !past && "opacity-30",
              )}
              style={{
                left: `${position * 100}%`,
                marginLeft: -ICON_PX / 2,
                top: lane * (ICON_PX + 4),
                width: ICON_PX,
                height: ICON_PX,
              }}
              title={`${formatSeconds(row.relativeMilli)} · ${ability.name} · ${row.casterName}`}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => onSeek(row.relativeMilli)}
            >
              {/* The letter shows until the icon loads, or for spells without an ID. */}
              <span className={cn("absolute inset-0 flex items-center justify-center text-2xs font-semibold", KIND_STYLES[row.type].text)}>
                {ability.name.charAt(0)}
              </span>
              <SpellIdTooltip spellId={ability.spellId} name="" size={ICON_PX - 4} className="relative block leading-none" />
            </div>
          );
        })}
        <Playhead cursor={cursor} windowMilli={windowMilli} />
      </div>
    </div>
  );
}

function SpellFilter({ spells, hidden, onChange }: {
  spells: [string, number][];
  hidden: Set<string>;
  onChange: (hidden: Set<string>) => void;
}) {
  const shown = spells.filter(([name]) => !hidden.has(name)).length;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-muted">
          <Filter className="h-3 w-3" /> Spells ({shown}/{spells.length})
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto styled-scrollbar">
        <DropdownMenuItem onSelect={(event) => { event.preventDefault(); onChange(new Set()); }}>Show all</DropdownMenuItem>
        <DropdownMenuItem onSelect={(event) => { event.preventDefault(); onChange(new Set(spells.map(([name]) => name))); }}>Hide all</DropdownMenuItem>
        <DropdownMenuSeparator />
        {spells.map(([name, count]) => (
          <DropdownMenuCheckboxItem
            key={name}
            checked={!hidden.has(name)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) => {
              const next = new Set(hidden);
              if (checked) next.delete(name);
              else next.add(name);
              onChange(next);
            }}
          >
            <span className="flex-1">{name}</span>
            <span className="ml-3 text-2xs text-muted-foreground">{count}</span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function EventTable({ rows, instance, activeIndex, cursor, kindCounts, hiddenKinds, onHiddenKindsChange, onSeek }: {
  rows: RecapRow[];
  instance: Pick<Instance, "players" | "realm">;
  activeIndex: number;
  cursor: number | null;
  kindCounts: Map<RecapEventKind, number>;
  hiddenKinds: Set<RecapEventKind>;
  onHiddenKindsChange: (hidden: Set<RecapEventKind>) => void;
  onSeek: (relativeMilli: number) => void;
}) {
  const bodyRef = useRef<HTMLTableSectionElement>(null);

  // Keep the playhead row in view during playback and scrubbing.
  useEffect(() => {
    if (activeIndex < 0) return;
    const row = bodyRef.current?.children[activeIndex] as HTMLElement | undefined;
    row?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  return (
    <div className="flex min-h-0 flex-col rounded border border-border">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-2 py-1.5 text-xs">
        <span className="mr-1 text-muted-foreground">Event log</span>
        {RECAP_EVENT_KINDS.filter(({ kind }) => kindCounts.has(kind)).map(({ kind, label }) => {
          const hidden = hiddenKinds.has(kind);
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={!hidden}
              onClick={() => {
                const next = new Set(hiddenKinds);
                if (hidden) next.delete(kind);
                else next.add(kind);
                onHiddenKindsChange(next);
              }}
              className={cn(
                "rounded border px-2 py-0.5 text-2xs",
                hidden
                  ? "border-border text-muted-foreground/60 line-through"
                  : cn("border-current/30", KIND_STYLES[kind].text),
              )}
            >
              {label} {kindCounts.get(kind)}
            </button>
          );
        })}
        <div className="flex-1" />
        <span className="text-2xs text-muted-foreground">{rows.length} events</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto styled-scrollbar">
        <table className="w-full text-xs">
          <thead className="sticky top-0 z-10 bg-card text-2xs text-muted-foreground shadow-[0_1px_0_0] shadow-border">
            <tr>
              <th className="px-2 py-1 text-right font-medium">Time</th>
              <th className="px-2 py-1 text-left font-medium">Type</th>
              <th className="px-2 py-1 text-left font-medium">Ability</th>
              <th className="px-2 py-1 text-left font-medium">Source</th>
              <th className="px-2 py-1 text-right font-medium">Amount</th>
              <th className="px-2 py-1 text-right font-medium">Overkill / OH</th>
            </tr>
          </thead>
          <tbody ref={bodyRef}>
            {rows.map((row, index) => {
              const ability = rowAbility(row);
              const style = KIND_STYLES[row.type];
              const future = cursor !== null && row.relativeMilli > cursor;
              const excess = row.type === "damage" ? row.overkill : row.type === "heal" ? row.overheal : undefined;
              return (
                <tr
                  key={row.key}
                  onClick={() => onSeek(row.relativeMilli)}
                  className={cn(
                    "cursor-pointer border-b border-border/20 hover:bg-muted/50",
                    style.row,
                    future && "opacity-40",
                    index === activeIndex && "outline outline-1 -outline-offset-1 outline-amber-200/70 bg-amber-200/10",
                  )}
                  data-recap-row={row.type}
                >
                  <td className="whitespace-nowrap px-2 py-1 text-right font-mono text-muted-foreground">
                    {formatSeconds(row.relativeMilli)}
                  </td>
                  <td className={cn("whitespace-nowrap px-2 py-1 text-2xs", style.text)}>{style.label}</td>
                  <td className="max-w-[200px] truncate px-2 py-1">
                    <SpellIdTooltip
                      spellId={ability.spellId}
                      name={ability.name}
                      size={16}
                      className={row.type === "damage" ? getSchoolColor(row.school) : style.text}
                    />
                  </td>
                  <td className="max-w-[140px] truncate px-2 py-1">
                    <CasterName entry={row} instance={instance} />
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 text-right font-mono">
                    <RecapAmount entry={row} />
                  </td>
                  <td className={cn(
                    "whitespace-nowrap px-2 py-1 text-right font-mono",
                    row.type === "damage" ? "text-red-400" : "text-amber-300/70",
                  )}>
                    {excess ? excess.toLocaleString() : "–"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="py-6 text-center text-xs text-muted-foreground">No events in this window.</div>
        )}
      </div>
    </div>
  );
}
