import { useRef, useState, type FormEvent, type PointerEvent } from "react";
import type { ReportInterval } from "./reportState";
import { formatReportTime } from "./reportFormatting";

export interface ReportGraphSeries {
  id: string;
  name: string;
  color: string;
  points: readonly { offsetMs: number; amount: number }[];
}


/** Report-owned chart: drag selection also has a keyboard-accessible numeric form. */
export function ReportGraph({ series, binMs, durationMs, interval, onRange, rateLabel }: {
  series: readonly ReportGraphSeries[];
  binMs: number;
  durationMs: number;
  interval: ReportInterval | null;
  onRange: (range: ReportInterval | null) => void;
  rateLabel: string;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ start: number; end: number } | null>(null);
  const [rangeError, setRangeError] = useState("");
  const start = interval?.startMs ?? 0;
  const end = Math.min(interval?.endMs ?? durationMs, durationMs);
  const span = Math.max(1, end - start);
  const visible = series.map(entry => ({ ...entry, points: entry.points.filter(point => point.offsetMs < end && point.offsetMs + binMs > start) }));
  const rate = (point: { offsetMs: number; amount: number }) => point.amount / (Math.max(1, Math.min(point.offsetMs + binMs, end) - Math.max(point.offsetMs, start)) / 1000);
  const max = Math.max(1, ...visible.flatMap(entry => entry.points.map(rate)));
  const x = (offset: number) => 48 + Math.max(0, Math.min(1, (offset - start) / span)) * 936;
  const y = (value: number) => 200 - (value / max) * 174;
  const pointerTime = (event: PointerEvent<SVGSVGElement>) => {
    const rect = svg.current!.getBoundingClientRect();
    return Math.round(start + Math.max(0, Math.min(1, ((event.clientX - rect.left) / rect.width * 1000 - 48) / 936)) * span);
  };
  const finishDrag = (event: PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const finish = pointerTime(event);
    const lo = Math.min(drag.start, finish);
    const hi = Math.max(drag.start, finish);
    setDrag(null);
    if (hi - lo >= Math.min(1000, span / 100)) onRange({ startMs: lo, endMs: hi });
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const from = Number(data.get("from")) * 1000;
    const to = Number(data.get("to")) * 1000;
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to <= from || to > durationMs) {
      setRangeError("Choose a start before the end, within this encounter selection.");
      return;
    }
    setRangeError("");
    onRange({ startMs: from, endMs: to });
  };

  return (
    <section aria-label={`${rateLabel} over time`} className="mb-3 border border-border bg-card/40">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2 text-xs">
        <span className="text-muted-foreground">{rateLabel} · {formatReportTime(start)} to {formatReportTime(end)}</span>
        <form key={`${start}:${end}`} onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <label>From <input aria-label="Range start in seconds" name="from" type="number" step="0.1" min="0" max={durationMs / 1000} defaultValue={(start / 1000).toFixed(1)} className="w-20 border border-border bg-background px-1 py-0.5" /></label>
          <label>To <input aria-label="Range end in seconds" name="to" type="number" step="0.1" min="0" max={durationMs / 1000} defaultValue={(end / 1000).toFixed(1)} className="w-20 border border-border bg-background px-1 py-0.5" /></label>
          <span className="text-muted-foreground">seconds</span>
          <button type="submit" className="border border-border px-2 py-1 hover:bg-muted">Apply range</button>
          {interval && <button type="button" className="px-2 py-1 underline underline-offset-4" onClick={() => { setRangeError(""); onRange(null); }}>Reset zoom</button>}
        </form>
      </div>
      {rangeError && <p role="alert" className="px-3 py-2 text-xs text-destructive">{rangeError}</p>}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-3 pt-3 text-[10px] text-muted-foreground">{series.map(entry => <span key={entry.id}><span aria-hidden="true" className="mr-1 inline-block h-0.5 w-4 align-middle" style={{ backgroundColor: entry.color }} />{entry.name}</span>)}</div>
      <svg ref={svg} viewBox="0 0 1000 228" preserveAspectRatio="none" className="h-56 w-full touch-pan-y select-none" role="img" aria-label={`${rateLabel} graph. Drag to select a time range, or use the range fields above.`}
        onPointerDown={event => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); const offset = pointerTime(event); setDrag({ start: offset, end: offset }); }}
        onPointerMove={event => { if (drag) setDrag({ ...drag, end: pointerTime(event) }); }} onPointerUp={finishDrag} onPointerCancel={() => setDrag(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map(fraction => <g key={fraction}><line x1="48" x2="984" y1={y(max * fraction)} y2={y(max * fraction)} stroke="currentColor" className="text-border" /><text x="42" y={y(max * fraction) + 3} textAnchor="end" fill="currentColor" className="text-[9px] text-muted-foreground">{Math.round(max * fraction).toLocaleString()}</text></g>)}
        {visible.map(entry => <polyline key={entry.id} fill="none" stroke={entry.color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" points={entry.points.map(point => `${x(point.offsetMs)},${y(rate(point))}`).join(" ")} />)}
        {[0, 0.2, 0.4, 0.6, 0.8, 1].map(fraction => <text key={fraction} x={48 + fraction * 936} y="219" textAnchor={fraction === 0 ? "start" : fraction === 1 ? "end" : "middle"} fill="currentColor" className="text-[9px] text-muted-foreground">{formatReportTime(start + fraction * span)}</text>)}
        {drag && <rect x={x(Math.min(drag.start, drag.end))} y="26" width={Math.abs(x(drag.end) - x(drag.start))} height="174" className="fill-primary/20 stroke-primary" />}
      </svg>
    </section>
  );
}
