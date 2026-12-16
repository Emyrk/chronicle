/**
 * Full-fight overview strip shown under a zoomed line chart. It draws every
 * visible series across the whole timeline and highlights the zoomed window.
 * Drag the window to pan, or drag elsewhere to pick a new range.
 */

import { useMemo, useRef, useState } from "react";

export interface TimelineOverviewSeries {
  id: string | number;
  color?: string;
  data: readonly { x: unknown; y: unknown }[];
}

export interface TimelineRange {
  lo: number;
  hi: number;
}

interface TimelineOverviewProps {
  series: readonly TimelineOverviewSeries[];
  totalSec: number;
  range: TimelineRange;
  /** Live range while dragging (null when the drag ends). */
  onPreview: (range: TimelineRange | null) => void;
  /** Final range when the drag ends. */
  onCommit: (range: TimelineRange) => void;
  marginLeft: number;
  marginRight: number;
}

type OverviewDrag =
  | { mode: "pan"; grabSec: number; start: TimelineRange; current: TimelineRange }
  | { mode: "select"; startSec: number; current: TimelineRange };

export function TimelineOverview({ series, totalSec, range, onPreview, onCommit, marginLeft, marginRight }: TimelineOverviewProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<OverviewDrag | null>(null);

  const paths = useMemo(() => {
    let max = 0;
    for (const s of series) for (const p of s.data) max = Math.max(max, Number(p.y) || 0);
    if (max <= 0 || totalSec <= 0) return [];
    return series.map((s) => ({
      id: String(s.id),
      color: s.color ?? "#888",
      d: s.data
        .map((p, i) => `${i === 0 ? "M" : "L"}${Number(p.x)} ${1 - (Number(p.y) || 0) / max}`)
        .join(""),
    }));
  }, [series, totalSec]);

  const toSec = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return Math.max(0, Math.min(totalSec, ((clientX - rect.left) / rect.width) * totalSec));
  };

  const shown = drag?.current ?? range;

  const update = (next: OverviewDrag) => {
    setDrag(next);
    onPreview(next.current);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const sec = toSec(e.clientX);
    if (sec >= range.lo && sec <= range.hi) {
      update({ mode: "pan", grabSec: sec, start: range, current: range });
    } else {
      const snapped = Math.round(sec);
      update({ mode: "select", startSec: snapped, current: { lo: snapped, hi: snapped } });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!drag) return;
    const sec = toSec(e.clientX);
    if (drag.mode === "pan") {
      const width = drag.start.hi - drag.start.lo;
      const lo = Math.max(0, Math.min(totalSec - width, drag.start.lo + Math.round(sec - drag.grabSec)));
      update({ ...drag, current: { lo, hi: lo + width } });
    } else {
      const snapped = Math.round(sec);
      update({ ...drag, current: { lo: Math.min(drag.startSec, snapped), hi: Math.max(drag.startSec, snapped) } });
    }
  };

  const finish = () => {
    if (!drag) return;
    const final = drag.current;
    setDrag(null);
    onPreview(null);
    if (final.hi > final.lo && (final.lo !== range.lo || final.hi !== range.hi)) onCommit(final);
  };

  const pct = (sec: number) => `${(sec / totalSec) * 100}%`;

  return (
    <div className="h-10 shrink-0 pb-1" style={{ paddingLeft: marginLeft, paddingRight: marginRight }}>
      <div
        ref={trackRef}
        className="relative h-full select-none overflow-hidden rounded border border-zinc-700/70 bg-zinc-900/60"
        style={{ cursor: drag?.mode === "pan" ? "grabbing" : "crosshair" }}
        aria-label="Full timeline overview"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={finish}
        onMouseLeave={finish}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox={`0 -0.05 ${totalSec} 1.1`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {paths.map((p) => (
            <path key={p.id} d={p.d} fill="none" stroke={p.color} strokeOpacity={0.7} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {/* Dim everything outside the zoomed window */}
        <div className="absolute inset-y-0 left-0 bg-zinc-950/60" style={{ width: pct(shown.lo) }} />
        <div className="absolute inset-y-0 right-0 bg-zinc-950/60" style={{ left: pct(shown.hi) }} />
        <div
          className="absolute inset-y-0 border-x border-blue-400/80 bg-blue-500/10"
          style={{ left: pct(shown.lo), width: pct(shown.hi - shown.lo), cursor: drag ? undefined : "grab" }}
        />
      </div>
    </div>
  );
}
