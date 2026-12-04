import type { WowMapInstanceFloor } from "@/pages/Technical/mapGallery";
import type { MapPositionSample } from "./map.processor";
import { renderedDungeonMapPoint, type MapPoint } from "./mapModel";

/** A flat coordinate frame, never terrain or an inferred floor. The grid has no yard labels. */
export function emptyWorld(
  tracks: Iterable<MapPositionSample[]>,
  reference: MapPositionSample,
  normalized: boolean,
) {
  const accepts = (sample: MapPositionSample) => sample.mapId === reference.mapId
    && sample.floor === reference.floor && Number.isFinite(sample.x) && Number.isFinite(sample.y)
    && (!normalized || (sample.x >= 0 && sample.x <= 1 && sample.y >= 0 && sample.y <= 1));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const positions of tracks) {
    for (const sample of positions) {
      if (!accepts(sample)) continue;
      minX = Math.min(minX, sample.x); maxX = Math.max(maxX, sample.x);
      minY = Math.min(minY, sample.y); maxY = Math.max(maxY, sample.y);
    }
  }
  if (!Number.isFinite(minX)) return null;
  // Equal horizontal and vertical units preserve recorded geometry. The small
  // minimum extent only makes stationary telemetry visible; it creates no units.
  const span = Math.max(maxX - minX, maxY - minY, normalized ? 0.01 : 10) * 1.25;
  const bounds = {
    minX: (minX + maxX - span) / 2, maxX: (minX + maxX + span) / 2,
    minY: (minY + maxY - span) / 2, maxY: (minY + maxY + span) / 2,
  };
  const canvas: WowMapInstanceFloor = {
    floor: reference.floor ?? 0, width: span, height: span,
    tileWidth: 0, tileHeight: 0, tiles: [],
    // Normalized telemetry does not establish world-yard bounds.
  };
  const project = (sample: MapPositionSample): MapPoint | null => accepts(sample)
    ? normalized
      ? { leftPercent: (sample.x - bounds.minX) / span * 100, topPercent: (sample.y - bounds.minY) / span * 100 }
      : renderedDungeonMapPoint(sample, bounds)
    : null;
  return { canvas, project, floor: reference.floor ?? null, key: `${normalized}:${bounds.minX}:${bounds.minY}:${span}` };
}

// Replay ticks reuse the extent. The processor appends samples while streaming;
// count them without rescanning their coordinates, and release everything when
// the encounter's tracks leave memory, just like useMapScene's focus cache.
const worlds = new WeakMap<Map<string, MapPositionSample[]>, Map<string, { count: number; world: ReturnType<typeof emptyWorld> }>>();

export function cachedEmptyWorld(tracks: Map<string, MapPositionSample[]>, reference: MapPositionSample, normalized: boolean) {
  let cache = worlds.get(tracks);
  if (!cache) { cache = new Map(); worlds.set(tracks, cache); }
  const key = `${reference.mapId}:${reference.floor ?? "unknown"}:${normalized}`;
  let count = 0;
  for (const positions of tracks.values()) count += positions.length;
  const cached = cache.get(key);
  if (cached?.count === count) return cached.world;
  const world = emptyWorld(tracks.values(), reference, normalized);
  cache.set(key, { count, world });
  return world;
}
