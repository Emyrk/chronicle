export interface TimelinePoint {
  x: number;
  y: number;
}

/**
 * Clip a series to [lo, hi] seconds so a zoomed chart draws only the selected
 * window and its y-axis scales to the visible values. Edge points are linearly
 * interpolated so lines meet the plot edges instead of stopping short.
 */
export function clipTimelinePoints(points: readonly TimelinePoint[], lo: number, hi: number): TimelinePoint[] {
  const clipped: TimelinePoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = points[i - 1];
    if (prev && prev.x < lo && p.x > lo) clipped.push({ x: lo, y: lerp(prev, p, lo) });
    if (p.x >= lo && p.x <= hi) clipped.push(p);
    if (prev && prev.x < hi && p.x > hi) {
      clipped.push({ x: hi, y: lerp(prev, p, hi) });
      break;
    }
  }
  return clipped;
}

function lerp(a: TimelinePoint, b: TimelinePoint, x: number): number {
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
}
