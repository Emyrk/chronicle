/**
 * DeathRecapBreakout - the full death recap in a floating, draggable window: a
 * health line chart, a spell-icon timeline and a filterable event table that
 * share one playhead. In replay (Sync) mode the replay head drives the playhead.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Filter, GripHorizontal, HeartPulse, PanelLeftClose, PanelLeftOpen, Pause, Play, RotateCcw, Shield, Swords, X } from "lucide-react";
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
import { BreakoutIdentity } from "@/components/ui/BreakoutPanel/BreakoutIdentity";
import { useSyncModeContextOptional } from "../../SyncModeContext";
import {
  incomingEventsWindowMilli,
  relativeHealthMessagesAtCursor,
  syncCursorForDeath,
  type IncomingEventsWindow,
} from "../IncomingEvents/incomingEventsTimeline";
import type { DeathEvent } from "./deaths.processor";
import { CasterName, RecapAmount, RecapSortToggle } from "./DeathRecap";
import {
  RECAP_EVENT_KINDS,
  getSchoolColor,
  healthSeries,
  lastRowAtOrBefore,
  clusterTimelineRows,
  iconSizeForMagnitude,
  rowMagnitude,
  timelineTicks,
  zoomRange,
  recapRows,
  recapTotals,
  type RecapEventKind,
  type RecapRow,
  type TimelineCluster,
} from "./deathRecapTimeline";
import { MAX_STACKED_ICONS } from "../RotationTimeline/railClusters";
import { HintTooltip, TooltipContent, TooltipTrigger } from "@/components/ui/Tooltip/tooltip";
import { useSpell } from "@/api/queries";
import { getSpellIconUrl } from "@/api/wowdb";
import { useDatasetId, useIconBaseUrl } from "@/hooks/useDatasetId";
import { orderRecapRows, useRecapCompact, useRecapSortOrder } from "./recapSortOrder";

const WINDOWS = [10, 20, 30, 60];
const SPEEDS = [0.5, 1, 2, 4];
/** Seconds shown in the zoomed spell timeline. */
const ZOOMS = [3, 5, 10];
/** Timeline icons scale between these sizes by how much health the event moved. */
const ICON_MIN_PX = 16;
const ICON_MAX_PX = 30;

const KIND_STYLES: Record<RecapEventKind, { row: string; text: string; border: string; tick: string; label: string }> = {
  damage: { row: "bg-red-500/[0.06]", text: "text-red-300", border: "border-red-500/80", tick: "bg-red-400/80", label: "Damage" },
  heal: { row: "bg-green-500/[0.06]", text: "text-green-300", border: "border-green-500/80", tick: "bg-green-400/80", label: "Heal" },
  absorbed: { row: "bg-blue-500/[0.06]", text: "text-blue-300", border: "border-blue-500/80", tick: "bg-blue-400/80", label: "Absorb" },
  resource_change: { row: "bg-green-500/[0.04]", text: "text-green-300/80", border: "border-green-400/60", tick: "bg-green-300/60", label: "Energize" },
  aura_cast: { row: "bg-yellow-500/[0.05]", text: "text-yellow-300", border: "border-yellow-500/70", tick: "bg-yellow-400/70", label: "Cast" },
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

interface DeathRecapBreakoutProps {
  death: DeathEvent;
  instance: Pick<Instance, "players" | "realm">;
  window: IncomingEventsWindow;
  onWindowChange: (window: IncomingEventsWindow) => void;
  onClose: () => void;
}

/** Render inside FloatingIncomingEventsBreakout; its body height sizes the content. */
export function DeathRecapBreakout({ death, instance, window, onWindowChange, onClose }: DeathRecapBreakoutProps) {
  const sync = useSyncModeContextOptional();
  const replaying = sync?.enabled === true;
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
  const [localCursor, setLocalCursor] = useState<number | null>(null);
  const [hoverCursor, setHoverCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [zoomSeconds, setZoomSeconds] = useState(5);
  const [compact, setCompact] = useRecapCompact();

  const rows = useMemo(() => allRows.filter((row) => !hiddenKinds.has(row.type)), [allRows, hiddenKinds]);
  const kindCounts = useMemo(() => {
    const counts = new Map<RecapEventKind, number>();
    for (const row of allRows) counts.set(row.type, (counts.get(row.type) ?? 0) + 1);
    return counts;
  }, [allRows]);
  const totals = useMemo(() => recapTotals(allRows), [allRows]);
  const spells = useMemo(() => {
    const names = new Map<string, SpellOption>();
    for (const row of rows) {
      const { name, spellId } = rowAbility(row);
      const option = names.get(name) ?? { name, spellId, count: 0 };
      option.spellId ??= spellId;
      option.count++;
      names.set(name, option);
    }
    return Array.from(names.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [rows]);
  const timelineRows = useMemo(
    () => rows.filter((row) => !hiddenSpells.has(rowAbility(row).name)),
    [rows, hiddenSpells],
  );

  // Playback advances the playhead in real time, scaled by speed.
  const cursorRef = useRef(localCursor);
  useEffect(() => { cursorRef.current = localCursor; }, [localCursor]);
  useEffect(() => {
    if (!playing || replaying) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const next = Math.min(0, (cursorRef.current ?? -windowMilli) + (now - last) * speed);
      last = now;
      cursorRef.current = next;
      setLocalCursor(next);
      if (next >= 0) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, replaying, speed, windowMilli]);

  // While replaying, the replay head owns the playhead and the local controls
  // are off. Otherwise a pinned playhead (click, drag or Play) wins over hover.
  const cursorSource: "replay" | "pinned" | "hover" | null = replaying
    ? "replay"
    : localCursor !== null ? "pinned" : hoverCursor !== null ? "hover" : null;
  const cursor = replaying
    ? (sync?.currentTimestamp ? syncCursorForDeath(sync.currentTimestamp.getTime(), death.dateMilli, windowMilli) : null)
    : localCursor ?? hoverCursor;
  const hover = (relativeMilli: number | null) => {
    setHoverCursor(relativeMilli === null ? null : Math.max(-windowMilli, Math.min(0, relativeMilli)));
  };

  const togglePlay = () => {
    if (!playing && (localCursor === null || localCursor >= 0)) setLocalCursor(-windowMilli);
    setPlaying(!playing);
  };
  const reset = () => {
    setPlaying(false);
    setLocalCursor(null);
  };
  const seek = (relativeMilli: number) => {
    if (replaying) return;
    setPlaying(false);
    setLocalCursor(Math.max(-windowMilli, Math.min(0, relativeMilli)));
  };

  const activeIndex = cursor === null ? -1 : lastRowAtOrBefore(rows, cursor);
  const healthMessages = useMemo(
    () => relativeHealthMessagesAtCursor(death.recap, death.offsetMilli, windowMilli, cursor ?? 0),
    [death.recap, death.offsetMilli, windowMilli, cursor],
  );
  const healthState = useMemo(() => calculateRelativeHealth(healthMessages), [healthMessages]);

  const classColor = `var(--color-class-${death.className.toLowerCase()})`;
  const killingBlow = death.attribution;
  const controlClass = "flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";
  const replayTitle = replaying ? "The replay controls the playhead" : undefined;

  const healthBox = (
    <div className="shrink-0 rounded border border-border px-3 py-2">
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
  );
  const eventTable = (
    <EventTable
      rows={rows}
      instance={instance}
      activeKey={activeIndex >= 0 ? rows[activeIndex].key : null}
      cursor={cursor}
      kindCounts={kindCounts}
      totals={totals}
      hiddenKinds={hiddenKinds}
      onHiddenKindsChange={setHiddenKinds}
      onSeek={replaying ? undefined : seek}
      onHover={hover}
    />
  );

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded bg-popover text-foreground shadow-lg shadow-black/30",
        compact ? "w-[min(620px,90vw)]" : "w-[min(1240px,96vw)]",
      )}
      style={{ border: `1px solid color-mix(in oklch, ${classColor} 60%, transparent)` }}
      data-death-recap-breakout={compact ? "compact" : "full"}
    >
      <div className="flex cursor-grab items-center gap-2 border-b border-border px-2.5 py-1.5" data-drag-handle>
        <GripHorizontal className="h-3 w-3 shrink-0 text-muted-foreground" />
        <span className="shrink-0 text-xs text-muted-foreground">Death recap</span>
        <div className="min-w-0 shrink-0" {...instanceEntityAttributes(instance, death.playerID)}>
          <BreakoutIdentity color={classColor} name={death.playerName} className={death.className} />
        </div>
        {killingBlow && (
          <span className="min-w-0 truncate text-2xs text-muted-foreground">
            killed by {death.killerName || "Unknown"}'s {killingBlow.sourceName} for{" "}
            <span className={getSchoolColor(killingBlow.school)}>{killingBlow.amount.toLocaleString()}</span>
          </span>
        )}
        <div className="flex-1" />
        <button
          type="button"
          className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => setCompact(!compact)}
          title={compact ? "Show the health chart and spell timeline" : "Collapse to the compact recap"}
          aria-label={compact ? "Expand death recap" : "Collapse death recap"}
          data-recap-compact-toggle
        >
          {compact ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
        </button>
        <button type="button" className="rounded p-0.5 text-red-400 hover:bg-red-500/15" onClick={onClose} aria-label={`Close ${death.playerName} death recap`}>
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-white/5 px-3 py-1.5 text-xs">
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
            {value}s
          </button>
        ))}
        <div className="flex-1" />
        <span className="font-mono text-amber-200/80">
          {cursor === null
            ? (replaying ? "replay outside window" : "hover to preview")
            : `${formatSeconds(cursor)}${cursorSource === "replay" ? " replay" : cursorSource === "hover" ? " hover" : ""}`}
        </span>
        <label className={cn("flex items-center gap-1 text-muted-foreground", replaying && "opacity-40")} title={replayTitle}>
          Speed
          <select
            value={speed}
            disabled={replaying}
            onChange={(event) => setSpeed(Number(event.target.value))}
            className="rounded border border-border bg-background px-1 py-0.5 text-foreground"
          >
            {SPEEDS.map((value) => <option key={value} value={value}>{value}×</option>)}
          </select>
        </label>
        <button type="button" onClick={togglePlay} disabled={replaying} title={replayTitle} className={controlClass}>
          {playing && !replaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          {playing && !replaying ? "Pause" : "Play"}
        </button>
        <button type="button" onClick={reset} disabled={replaying} title={replayTitle} className={controlClass}>
          <RotateCcw className="h-3 w-3" /> Reset
        </button>
      </div>

      {compact ? (
        <div className="flex min-h-0 flex-col gap-3 p-3" style={{ height: "var(--incoming-events-body-height, 30rem)" }}>
          {healthBox}
          {eventTable}
        </div>
      ) : (
        <div
          className="grid min-h-0 grid-cols-1 gap-3 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]"
          style={{ height: "var(--incoming-events-body-height, 30rem)" }}
        >
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto styled-scrollbar">
            <HealthChart series={series} windowMilli={windowMilli} cursor={cursor} onSeek={seek} onHover={hover} />

            <div className="rounded border border-border">
              <div className="flex items-center gap-2 border-b border-border px-2 py-1.5 text-xs">
                <span className="text-muted-foreground">Spell timeline</span>
                <SpellFilter spells={spells} hidden={hiddenSpells} onChange={setHiddenSpells} />
                <div className="flex-1" />
                <span className="text-2xs text-muted-foreground">Zoom</span>
                {ZOOMS.map((seconds) => (
                  <button
                    key={seconds}
                    type="button"
                    onClick={() => setZoomSeconds(seconds)}
                    className={cn(
                      "rounded border px-1.5 py-0.5 font-mono text-2xs",
                      zoomSeconds === seconds
                        ? "border-amber-300/40 bg-amber-300/10 text-amber-200"
                        : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {seconds}s
                  </button>
                ))}
              </div>
              <SpellTimeline rows={timelineRows} windowMilli={windowMilli} zoomMilli={zoomSeconds * 1000} cursor={cursor} onSeek={seek} onHover={hover} />
            </div>

            {healthBox}
          </div>
          {eventTable}
        </div>
      )}
    </div>
  );
}

/** Time under the pointer, for a track spanning [startMilli, startMilli + spanMilli]. */
function pointerMilli(event: PointerEvent<HTMLElement>, startMilli: number, spanMilli: number): number {
  const rect = event.currentTarget.getBoundingClientRect();
  const fraction = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(rect.width, 1)));
  return startMilli + fraction * spanMilli;
}

/** Click and drag to seek along a track. */
function useScrub(startMilli: number, spanMilli: number, onSeek: (relativeMilli: number) => void) {
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      onSeek(pointerMilli(event, startMilli, spanMilli));
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) onSeek(pointerMilli(event, startMilli, spanMilli));
    },
  };
}

function Playhead({ cursor, startMilli, spanMilli }: { cursor: number | null; startMilli: number; spanMilli: number }) {
  if (cursor === null) return null;
  return (
    <div
      className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-amber-200 shadow-[0_0_8px_rgba(253,230,138,.6)]"
      style={{ left: `${((cursor - startMilli) / spanMilli) * 100}%` }}
      data-recap-playhead
    />
  );
}

function HealthChart({ series, windowMilli, cursor, onSeek, onHover }: {
  series: ReturnType<typeof healthSeries>;
  windowMilli: number;
  cursor: number | null;
  onSeek: (relativeMilli: number) => void;
  /** Moves the cursor while nothing pins it. */
  onHover: (relativeMilli: number | null) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const scrub = useScrub(-windowMilli, windowMilli, onSeek);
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
        className="relative mx-[22px] h-40 cursor-crosshair select-none"
        {...scrub}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const milli = -windowMilli + ((event.clientX - rect.left) / Math.max(rect.width, 1)) * windowMilli;
          setHover(milli);
          onHover(milli);
        }}
        onMouseLeave={() => { setHover(null); onHover(null); }}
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
        <Playhead cursor={cursor} startMilli={-windowMilli} spanMilli={windowMilli} />
      </div>
    </div>
  );
}

function SpellTimeline({ rows, windowMilli, zoomMilli, cursor, onSeek, onHover }: {
  rows: RecapRow[];
  windowMilli: number;
  zoomMilli: number;
  cursor: number | null;
  onSeek: (relativeMilli: number) => void;
  /** Hovering the overview strip moves the cursor; the zoomed row does not, as it recentres on the cursor. */
  onHover: (relativeMilli: number | null) => void;
}) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const { startMilli, spanMilli } = zoomRange(cursor, zoomMilli, windowMilli);
  const endMilli = startMilli + spanMilli;
  // Sizes compare against the whole window so icons keep their size as the zoom moves.
  const maxMagnitude = useMemo(() => Math.max(0, ...rows.map(rowMagnitude)), [rows]);
  const zoomedRows = useMemo(
    () => rows.filter((row) => row.relativeMilli >= startMilli && row.relativeMilli <= endMilli),
    [rows, startMilli, endMilli],
  );
  const clusters = useMemo(
    () => clusterTimelineRows(zoomedRows, spanMilli, Math.max(width, 1), ICON_MAX_PX),
    [zoomedRows, spanMilli, width],
  );
  const ticks = useMemo(() => timelineTicks(startMilli, spanMilli, width), [startMilli, spanMilli, width]);
  const overviewScrub = useScrub(-windowMilli, windowMilli, onSeek);
  const percentIn = (milli: number, from: number, span: number) => ((milli - from) / span) * 100;

  // The zoomed row follows the playhead, so clicking it seeks without dragging:
  // a drag would slide the view under the pointer. The 22px inset (half an icon
  // plus padding) matches the health chart so the playheads line up.
  return (
    <div className="py-2">
      <div
        ref={ref}
        className="relative mx-[22px] cursor-pointer select-none"
        style={{ height: ICON_MAX_PX + 4 }}
        onPointerDown={(event) => onSeek(pointerMilli(event, startMilli, spanMilli))}
        data-recap-spell-timeline
      >
        {/* Ruler: a faint line each second, short ticks between. */}
        {ticks.map((tick) => (
          <div
            key={tick.milli}
            className={cn(
              "pointer-events-none absolute bottom-0 w-px -translate-x-1/2",
              tick.major ? "top-0 bg-white/15" : "h-1.5 bg-white/20",
            )}
            style={{ left: `${percentIn(tick.milli, startMilli, spanMilli)}%` }}
            data-recap-tick={tick.major ? "major" : "minor"}
          />
        ))}
        {clusters.map((cluster) => {
          const stacked = [...cluster.rows]
            .sort((a, b) => rowMagnitude(b) - rowMagnitude(a) || a.relativeMilli - b.relativeMilli)
            .slice(0, MAX_STACKED_ICONS);
          const hidden = cluster.rows.length - stacked.length;
          const step = Math.round(ICON_MAX_PX * 0.5);
          return (
            <HintTooltip key={cluster.rows[0].key} delayDuration={80}>
              <TooltipTrigger asChild>
                <div
                  className="absolute flex items-center"
                  style={{
                    left: `${percentIn(cluster.startMilli, startMilli, spanMilli)}%`,
                    marginLeft: -ICON_MAX_PX / 2,
                    top: 2,
                    height: ICON_MAX_PX,
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => onSeek(cluster.startMilli)}
                  data-recap-cluster={cluster.rows.length}
                >
                  {stacked.map((row, index) => {
                    const size = iconSizeForMagnitude(rowMagnitude(row), maxMagnitude, ICON_MIN_PX, ICON_MAX_PX);
                    const past = cursor === null || row.relativeMilli <= cursor;
                    return (
                      <RecapSpellIcon
                        key={row.key}
                        row={row}
                        size={size}
                        className={cn(!past && "opacity-30")}
                        style={{ marginLeft: index === 0 ? 0 : -step, zIndex: MAX_STACKED_ICONS - index }}
                      />
                    );
                  })}
                  {hidden > 0 && (
                    <span className="ml-0.5 rounded bg-black/70 px-1 font-mono text-[9px] text-foreground">+{hidden}</span>
                  )}
                </div>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={6} hideArrow className="z-[300] w-72 border border-border bg-popover p-2 text-popover-foreground">
                <ClusterList cluster={cluster} />
              </TooltipContent>
            </HintTooltip>
          );
        })}
        <Playhead cursor={cursor} startMilli={startMilli} spanMilli={spanMilli} />
      </div>
      <div className="relative mx-[22px] mt-0.5 h-3 font-mono text-[9px] text-muted-foreground/70">
        {ticks.filter((tick) => tick.major).map((tick) => (
          <span
            key={tick.milli}
            className="absolute -translate-x-1/2"
            style={{ left: `${percentIn(tick.milli, startMilli, spanMilli)}%` }}
          >
            {tick.milli / 1000}s
          </span>
        ))}
      </div>

      {/* Overview: every event in the window as a tick, with the zoomed span boxed. */}
      <div
        className="relative mx-[22px] mt-1 h-4 cursor-crosshair select-none rounded-sm bg-white/[0.03]"
        {...overviewScrub}
        onPointerMove={(event) => {
          overviewScrub.onPointerMove(event);
          onHover(pointerMilli(event, -windowMilli, windowMilli));
        }}
        onPointerLeave={() => onHover(null)}
        data-recap-overview
      >
        <div
          className="pointer-events-none absolute inset-y-0 rounded-sm border border-amber-200/50 bg-amber-200/10"
          style={{
            left: `${percentIn(startMilli, -windowMilli, windowMilli)}%`,
            width: `${(spanMilli / windowMilli) * 100}%`,
          }}
          data-recap-zoom-box
        />
        {rows.map((row) => (
          <div
            key={row.key}
            className={cn("pointer-events-none absolute bottom-0 w-0.5 -translate-x-1/2 rounded-full", KIND_STYLES[row.type].tick)}
            style={{
              left: `${percentIn(row.relativeMilli, -windowMilli, windowMilli)}%`,
              height: `${25 + 75 * Math.sqrt(maxMagnitude > 0 ? rowMagnitude(row) / maxMagnitude : 0)}%`,
            }}
          />
        ))}
        <Playhead cursor={cursor} startMilli={-windowMilli} spanMilli={windowMilli} />
      </div>
    </div>
  );
}

/** Spell icon with a type-coloured border; a letter stands in until the icon loads. */
function RecapSpellIcon({ row, size, className, style }: {
  row: RecapRow;
  size: number;
  className?: string;
  style?: CSSProperties;
}) {
  const ability = rowAbility(row);
  const datasetId = useDatasetId();
  const iconBaseUrl = useIconBaseUrl();
  const { data: spell } = useSpell(ability.spellId?.toString() ?? "", datasetId, { enabled: ability.spellId != null });
  const url = spell ? getSpellIconUrl(spell.spell_icon, iconBaseUrl) : "";
  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded border-2 bg-black bg-cover bg-center text-[9px] font-semibold transition-opacity",
        KIND_STYLES[row.type].border,
        KIND_STYLES[row.type].text,
        className,
      )}
      style={{ ...style, width: size, height: size, backgroundImage: url ? `url(${url})` : undefined }}
    >
      {url ? null : ability.name.charAt(0)}
    </span>
  );
}

const CLUSTER_MAX_ROWS = 12;

function ClusterList({ cluster }: { cluster: TimelineCluster }) {
  const span = cluster.endMilli - cluster.startMilli;
  return (
    <div className="flex flex-col gap-1 text-2xs">
      <div className="font-semibold">
        {cluster.rows.length === 1 ? "1 event" : `${cluster.rows.length} events within ${(span / 1000).toFixed(2)}s`}
      </div>
      {cluster.rows.slice(0, CLUSTER_MAX_ROWS).map((row) => {
        const magnitude = rowMagnitude(row);
        const sign = row.type === "damage" ? "-" : row.type === "absorbed" ? "◇" : "+";
        return (
          <div key={row.key} className="grid grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-1.5 border-t border-border pt-1">
            <span className="font-mono text-muted-foreground">{formatSeconds(row.relativeMilli)}</span>
            <span className={cn("flex min-w-0 items-center gap-1.5", KIND_STYLES[row.type].text)}>
              <RecapSpellIcon row={row} size={16} />
              <span className="truncate">{rowAbility(row).name}</span>
            </span>
            <span className={cn("font-mono", KIND_STYLES[row.type].text)}>
              {row.type === "aura_cast" ? "Cast" : `${sign}${magnitude.toLocaleString()}`}
            </span>
          </div>
        );
      })}
      {cluster.rows.length > CLUSTER_MAX_ROWS && (
        <div className="border-t border-border pt-1 text-muted-foreground">
          +{cluster.rows.length - CLUSTER_MAX_ROWS} more in the event log
        </div>
      )}
    </div>
  );
}

interface SpellOption {
  name: string;
  spellId: number | null;
  count: number;
}

function SpellFilter({ spells, hidden, onChange }: {
  spells: SpellOption[];
  hidden: Set<string>;
  onChange: (hidden: Set<string>) => void;
}) {
  const shown = spells.filter(({ name }) => !hidden.has(name)).length;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-muted">
          <Filter className="h-3 w-3" /> Spells ({shown}/{spells.length})
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="z-[300] max-h-80 overflow-y-auto styled-scrollbar">
        <DropdownMenuItem onSelect={(event) => { event.preventDefault(); onChange(new Set()); }}>Show all</DropdownMenuItem>
        <DropdownMenuItem onSelect={(event) => { event.preventDefault(); onChange(new Set(spells.map(({ name }) => name))); }}>Hide all</DropdownMenuItem>
        <DropdownMenuSeparator />
        {spells.map(({ name, spellId, count }) => (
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
            <SpellIdTooltip spellId={spellId} name={name} size={16} className="flex-1" />
            <span className="ml-3 text-2xs text-muted-foreground">{count}</span>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function EventTable({ rows, instance, activeKey, cursor, kindCounts, totals, hiddenKinds, onHiddenKindsChange, onSeek, onHover }: {
  rows: RecapRow[];
  instance: Pick<Instance, "players" | "realm">;
  activeKey: string | null;
  cursor: number | null;
  kindCounts: Map<RecapEventKind, number>;
  /** Window totals; shown even when a kind is filtered out of the table. */
  totals: Partial<Record<RecapEventKind, number>>;
  hiddenKinds: Set<RecapEventKind>;
  onHiddenKindsChange: (hidden: Set<RecapEventKind>) => void;
  /** Omitted while the replay owns the playhead. */
  onSeek?: (relativeMilli: number) => void;
  onHover: (relativeMilli: number | null) => void;
}) {
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const [order, setOrder] = useRecapSortOrder();
  const displayRows = useMemo(() => orderRecapRows(rows, order), [rows, order]);

  // Keep the playhead row in view during playback and scrubbing.
  useEffect(() => {
    if (activeKey === null) return;
    const row = bodyRef.current?.querySelector(`[data-recap-key="${CSS.escape(activeKey)}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [activeKey, order]);

  return (
    <div className="flex min-h-0 flex-col rounded border border-border">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-2 py-1.5 text-xs">
        <span className="mr-1 text-muted-foreground">Event log</span>
        {RECAP_EVENT_KINDS.filter(({ kind }) => kindCounts.has(kind) || totals[kind]).map(({ kind, label }) => {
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
              {label} {kindCounts.get(kind) ?? 0}
              {totals[kind] !== undefined && (
                <span className="ml-1 font-mono font-semibold">{totals[kind].toLocaleString()}</span>
              )}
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
              <th className="px-2 py-1 text-right font-medium">
                <RecapSortToggle order={order} onChange={setOrder} />
              </th>
              <th className="px-2 py-1 text-left font-medium">Type</th>
              <th className="px-2 py-1 text-left font-medium">Ability</th>
              <th className="px-2 py-1 text-left font-medium">Source</th>
              <th className="px-2 py-1 text-right font-medium">Amount</th>
              <th className="whitespace-nowrap px-2 py-1 text-right font-medium" title="Overkill for damage, overheal for heals">OK / OH</th>
            </tr>
          </thead>
          <tbody ref={bodyRef} onMouseLeave={() => onHover(null)}>
            {displayRows.map((row) => {
              const ability = rowAbility(row);
              const style = KIND_STYLES[row.type];
              const future = cursor !== null && row.relativeMilli > cursor;
              const excess = row.type === "damage" ? row.overkill : row.type === "heal" ? row.overheal : undefined;
              return (
                <tr
                  key={row.key}
                  onClick={onSeek ? () => onSeek(row.relativeMilli) : undefined}
                  onMouseEnter={() => onHover(row.relativeMilli)}
                  className={cn(
                    "border-b border-border/20 hover:bg-muted/50",
                    onSeek && "cursor-pointer",
                    style.row,
                    future && "opacity-40",
                    row.key === activeKey && "outline outline-1 -outline-offset-1 outline-amber-200/70 bg-amber-200/10",
                  )}
                  data-recap-row={row.type}
                  data-recap-key={row.key}
                >
                  <td className="whitespace-nowrap px-2 py-1 text-right font-mono text-muted-foreground">
                    {formatSeconds(row.relativeMilli)}
                  </td>
                  <td className={cn("whitespace-nowrap px-2 py-1 text-2xs", style.text)}>{style.label}</td>
                  <td className="max-w-[180px] truncate px-2 py-1">
                    <SpellIdTooltip
                      spellId={ability.spellId}
                      name={ability.name}
                      size={16}
                      className={row.type === "damage" ? getSchoolColor(row.school) : style.text}
                    />
                  </td>
                  <td className="max-w-[120px] truncate px-2 py-1">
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
