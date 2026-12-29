import { positionSegmentAt, yoggPositionExclusions, YOGG_CALIBRATION_ID, type PositionExclusion } from "./yoggPositionExclusions";
import { cachedEmptyWorld } from "./emptyWorld";
import { encounterHeightReference } from "./encounterHeightCalibration";
import { encounterMeshCalibration } from "./encounterMeshCalibration";
import { firstFloorEncounter } from "./encounterFloor";
import { useEncounterFloor } from "./useEncounterFloor";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getClassColorVar } from "@/pages/ArmoryPage/types";
import {
  type WowMapInstanceFloor,
  type WowMapLayer,
  type WowMapMeshInstance,
  type WowMapOverlay,
  type WowMapRenderedInstance,
} from "@/pages/Technical/mapGallery";
import { fetchMapManifest } from "@/pages/Technical/mapManifest";
import { useSyncModeContextOptional } from "../../SyncModeContext";
import type { PanelRenderProps } from "../types";
import { placeableDungeonMesh, replayDungeonMesh } from "./dungeonMeshes";
import { groupCentre, isStaleRunSample, mergeRunEncounters, RUN_UNIT_STALE_MS, runPositionAt, runSignature } from "./wholeRun";
import { POWER_COLORS } from "../RaidFrames/raidFrameShared";
import { activeDebuffsAt, type MapDebuff, type MapEncounterPositions, type MapPositionSample, type MapResult } from "./map.processor";
import { inferRoles } from "../Roles/roles.processor";
import { deriveRecentHealGain, isDeadAt, type EncounterEffects } from "./replayEffects";
import type { MapSceneFollowSource, MapSceneFollowUnit, MapSceneUnitTrack } from "./MapScene3D";
import { totemLifetimes } from "./totemLifetime";
import { isMapUnitDespawned, isMapUnitPositionExpired, shouldShowMapUnit } from "./mapUnitVisibility";
import {
  AUTO_FIT_MIN_SPAN_YARDS,
  autoFitViewport,
  calibratedDungeonMapPoint,
  dominantMapId,
  dungeonMapPoint,
  focusCentre,
  latestHealthAt,
  replayPositionAt,
  projectionScale,
  renderedDungeonMapPoint,
  replayDungeonCanvasForCoordinates,
  replayDungeonSources,
  resolveDungeonMapCalibration,
  resolveMapArtwork,
  selectHealthBars,
  selectMapEncounter,
  unitFocusBounds,
  uiMapDungeonMeshPoint,
  uiMapPoint,
  zoneMapPoint,
  type MapPoint,
  type MapPointBounds,
  type MapViewport,
  type ReplayMapSource,
  type SelectedReplayMapSource,
} from "./mapModel";

interface MapFocus {
  bounds: MapPointBounds;
  autoFit: MapViewport;
  /** The focus centre (median boss position) on the artwork, or null when no boss is known. */
  centre: MapPoint | null;
}

// Fit bounds scan the encounter's whole track, so cache them per encounter
// and projection instead of recomputing on every replay tick.
const focusBoundsCache = new WeakMap<Map<string, MapPositionSample[]>, Map<string, MapFocus | null>>();

function cachedFocusBounds(
  positionsByUnit: Map<string, MapPositionSample[]>,
  key: string,
  compute: () => MapFocus | null,
): MapFocus | null {
  let byKey = focusBoundsCache.get(positionsByUnit);
  if (!byKey) {
    byKey = new Map();
    focusBoundsCache.set(positionsByUnit, byKey);
  }
  if (!byKey.has(key)) byKey.set(key, compute());
  return byKey.get(key) ?? null;
}

// The Director's look-ahead source (chronicle-1579): the players' and bosses'
// recorded tracks, one object per encounter and projection so replay ticks
// reuse it. Its `key` leaves out how far the data has streamed, so the scene
// does not rebuild its framing track for every streamed chunk.
const followSourceCache = new WeakMap<MapEncounterPositions, { key: string; source: MapSceneFollowSource }>();

function cachedFollowSource(encounter: MapEncounterPositions, key: string, create: () => MapSceneFollowSource): MapSceneFollowSource {
  const cached = followSourceCache.get(encounter);
  if (cached && cached.key === key) return cached.source;
  const source = create();
  followSourceCache.set(encounter, { key, source });
  return source;
}

// The merged run is rebuilt only when more of the result has streamed in.
const runCache = new WeakMap<Map<string, MapEncounterPositions>, { signature: string; run: MapEncounterPositions | null }>();

function cachedRun(encounters: Map<string, MapEncounterPositions>): MapEncounterPositions | null {
  const signature = runSignature(encounters);
  const cached = runCache.get(encounters);
  if (cached && cached.signature === signature) return cached.run;
  const run = mergeRunEncounters(encounters);
  runCache.set(encounters, { signature, run });
  return run;
}

/** The follow camera frames this many yards across the longer axis. */
const FOLLOW_SPAN_YARDS = 70;
// The follow centre snaps to this grid (artwork fraction) so sub-pixel drift
// does not re-frame the camera on every replay tick.
const FOLLOW_GRID = 1 / 400;

function useMapManifest(iconBaseUrl: string | undefined) {
  return useQuery({
    queryKey: ["wow-map-manifest", iconBaseUrl],
    enabled: Boolean(iconBaseUrl),
    staleTime: 60 * 60 * 1000,
    queryFn: () => fetchMapManifest(iconBaseUrl!),
  });
}

export type MapMarkerKind = "player" | "pet" | "hostile";

export interface MapUnitHealth {
  current: number;
  max: number;
  absorb: number;
  dead: boolean;
  /** Health recently gained from heals (deriveRecentHealGain), drawn as a pale chunk. */
  healGain?: number;
}

export interface MapSceneMarker {
  guid: string;
  sample: MapPositionSample;
  /** Every sample for this unit in the encounter, for interpolation. */
  positions: MapPositionSample[];
  positionExclusions?: readonly PositionExclusion[];
  /** Whole run: a player held at a stale sample between encounters; the view must not interpolate it toward the next one. */
  held?: boolean;
  point: MapPoint;
  color: string;
  kind: MapMarkerKind;
  muted: boolean;
  name: string;
  /** Health at the cursor for every unit with health data, or null. */
  health: MapUnitHealth | null;
  /** The declutter (selectHealthBars) gives this unit a health bar (the 3D view moves it into the nameplate for units that have one). */
  bar: boolean;
  /** Creature entry used by the shared miniature registry (hostiles, pets, totems, etc.). */
  entry?: number;
  /** The 3D token's icon: a player's class icon, or null. */
  icon: string | null;
  /** Health at the cursor (0-1) for every unit with health data, or null. */
  healthFraction: number | null;
  /** A guardian's (pet, summon, totem) owning player. */
  owner?: string;
  /** Spell ids of the debuffs on this player at the cursor (the map tints it by their dispel type). */
  debuffs?: number[];
  /** Power at the cursor (0-1) and its raid-frame colour, for the strip under the health bar; absent without power. */
  power?: { fraction: number; color: string };
  /** An objective the unit carries (e.g. a battleground flag), drawn as a badge on the 2D token. */
  carrying?: { color: string; title: string };
}

export interface MapSceneGround {
  iconBaseUrl: string;
  /** Flat position-only replay, with no terrain or recorded height. */
  positionOnly?: boolean;
  canvas: WowMapLayer | WowMapInstanceFloor | WowMapRenderedInstance;
  overlays?: WowMapOverlay[];
}

/**
 * The ground while the dungeon mesh stands in for the tiles: no image (the
 * scene hides the tiles), just the mesh's world extent as a canvas, so markers,
 * fit and the camera keep the mesh's aspect. Its width spans world Y and its
 * height world X, as `renderedDungeonMapPoint` projects.
 */
function dungeonMeshCanvas(mesh: WowMapMeshInstance): WowMapInstanceFloor {
  return {
    floor: 0,
    width: mesh.bounds.maxY - mesh.bounds.minY,
    height: mesh.bounds.maxX - mesh.bounds.minX,
    tileWidth: 0,
    tileHeight: 0,
    bounds: mesh.bounds,
    tiles: [],
  };
}

// Tanks by inferRoles over the encounter's own damage and heal events,
// recomputed only when more events have streamed in.
const tankCache = new WeakMap<EncounterEffects, { count: number; tanks: ReadonlySet<string> }>();

function cachedTankGuids(fx: EncounterEffects, players: Record<string, { name: string; class: string }>): ReadonlySet<string> {
  const cached = tankCache.get(fx);
  if (cached && cached.count === fx.events.length) return cached.tanks;
  const damageTaken = new Map<string, number>();
  const healingDone = new Map<string, number>();
  const damageDone = new Map<string, number>();
  const add = (totals: Map<string, number>, guid: string, amount: number) => {
    if (players[guid]) totals.set(guid, (totals.get(guid) ?? 0) + amount);
  };
  for (const event of fx.events) {
    if (event.kind === "damage") {
      add(damageTaken, event.target, event.amount);
      add(damageDone, event.source, event.amount);
    } else if (event.kind === "heal") {
      add(healingDone, event.source, event.effective);
    }
  }
  const { roles } = inferRoles(damageTaken, healingDone, damageDone, players);
  const tanks = new Set([...roles.values()].filter((role) => role.role === "tank").map((role) => role.playerID));
  tankCache.set(fx, { count: fx.events.length, tanks });
  return tanks;
}

const debuffSpellIdCache = new WeakMap<Map<string, MapDebuff[]>, { count: number; ids: number[] }>();

// The distinct debuff spell ids in an encounter, cached (and kept the same
// array) until more debuffs stream in.
function encounterDebuffSpellIds(debuffsByUnit: Map<string, MapDebuff[]>): number[] {
  let count = 0;
  for (const debuffs of debuffsByUnit.values()) count += debuffs.length;
  const cached = debuffSpellIdCache.get(debuffsByUnit);
  if (cached && cached.count === count) return cached.ids;
  const ids = new Set<number>();
  for (const debuffs of debuffsByUnit.values()) for (const debuff of debuffs) ids.add(debuff.spellId);
  const result = [...ids].sort((left, right) => left - right);
  debuffSpellIdCache.set(debuffsByUnit, { count, ids: result });
  return result;
}

export type MapScene =
  | {
    status: "message";
    title: string;
    detail: string;
    /** While loading: the selected encounter's dungeon mesh, when the manifest has one, so it can be fetched early. */
    meshHint?: WowMapMeshInstance | null;
    /** Available when another floor may resolve the missing artwork. */
    floors?: number[];
    selectedFloorNumber?: number | null;
    setFloorNumber?: (floor: number | null) => void;
    manualFloorNumber?: number | null;
    floorUncertain?: boolean;
  }
  | {
    status: "ready";
    /** The scene replays the whole run: `autoFit` / `focusCentre` follow the party. */
    wholeRun: boolean;
    encounterId: string;
    mapName: string;
    displayedMapId: number;
    floors: number[];
    selectedFloorNumber: number | null;
    setFloorNumber: (floor: number | null) => void;
    manualFloorNumber: number | null;
    floorUncertain: boolean;
    overlayAvailable: boolean;
    syncEnabled: boolean;
    playing: boolean;
    playbackSpeed: number;
    cursorMs: number;
    /** The replayed encounter's span (the merged run's, across a whole run). */
    encounterStartMs: number;
    encounterEndMs: number;
    ground: MapSceneGround;
    /** Selectable, calibrated 2D sources published for the active floor. */
    mapSources: SelectedReplayMapSource[];
    /** The 2D source currently selected after defaults and fallbacks are applied. */
    mapSource: SelectedReplayMapSource | null;
    /** The preferred 2D artwork retained while the active ground switches to mesh coordinates. */
    alignmentGround: MapSceneGround | null;
    /** Players who dealt damage or effective healing during the full encounter. */
    activePlayerGuids: readonly string[];
    markers: MapSceneMarker[];
    /** Every debuff spell seen on a player in the encounter (stable per encounter), to look up dispel types. */
    debuffSpellIds: number[];
    /** The world map the scene shows (the encounter's), which raid plans are drawn for. */
    worldMapId: number;
    /** Projects a sample onto the artwork with the same mapping as `markers`. */
    projectSample: (sample: MapPositionSample) => MapPoint | null;
    /** Boss-area bounds of the encounter's whole unit track; stable across replay ticks. */
    focusBounds: MapPointBounds | null;
    /** The auto-fit framing of `focusBounds`: a minimum span, centred on the boss when known. */
    autoFit: MapViewport | null;
    /** The boss's median position on the artwork (what `autoFit` centres on), or null when no boss is known. */
    focusCentre: MapPoint | null;
    /** Whether the view should start on `autoFit` (one boss encounter selected) rather than the full map. */
    fitByDefault: boolean;
    /** The instance's real dungeon mesh from the manifest (`instances[].mesh`), when the scene can place it. */
    mesh: WowMapMeshInstance | null;
    /** Encounter-only asset integrity and conservative support policy. */
    meshCalibration?: { id: string; sha256: string };
    /** The instance has no map artwork, only `mesh`: the ground is always the mesh's extent and there is no 2D map. */
    meshOnly: boolean;
    /** The run's first sample and last event, in whole-run mode. */
    runStartMs: number | null;
    runEndMs: number | null;
    /** Combat events for the replay effects layer. */
    effects: EncounterEffects;
    /** The players' and bosses' recorded tracks, for the cinematic camera's look-ahead; stable across replay ticks. */
    followSource: MapSceneFollowSource;
    bossGuids: ReadonlySet<string>;
    /** Players inferRoles takes for tanks; their heals get priority and numbers. */
    tankGuids: ReadonlySet<string>;
  };

export interface MapSceneOptions {
  /**
   * Project dungeon positions with the pure world transform instead of the
   * per-boss artwork calibration (Wailing Caverns): the 3D view's real
   * dungeon mesh is true geometry, so calibrated points would land off it.
   * The mesh entry's bounds become the canvas and the projection; without a
   * placeable mesh the option does nothing.
   */
  rawDungeonProjection?: boolean;
  /** Use the floor's automatic 2D source instead of forcing native artwork while the mesh is inactive. */
  preferRenderedCanvas?: boolean;
  /** Explicit 2D source chosen by the user; auto preserves the manifest/default behavior. */
  mapSource?: ReplayMapSource;
  /**
   * Replay every processed encounter as one run: the camera follows the
   * party's median position rather than a boss, and non-player units that
   * stopped reporting drop off the map.
   */
  wholeRun?: boolean;
  /** Reveal units suppressed by map-specific visibility rules. */
  showHiddenUnits?: boolean;
  /**
   * A clock of the scene's own for when the page's Replay is off (the mini
   * map's preview): `elapsedMs` of real time loops the encounter at
   * `previewSpeed(span)`. Ignored while Replay is on.
   */
  preview?: { elapsedMs: number; playing: boolean; maxSpeed?: number } | null;
}

/** How long one preview loop takes, whatever the fight's length. */
const PREVIEW_LOOP_MS = 90_000;

/** The preview's playback speed: a loop takes about PREVIEW_LOOP_MS, never slower than real time. */
export function previewSpeed(spanMs: number, maxSpeed = 32): number {
  return Math.max(1, Math.min(maxSpeed, Math.round(spanMs / PREVIEW_LOOP_MS)));
}

/** Where the preview is in the encounter after `elapsedMs` of real time, looping. */
export function previewCursorMs(startMs: number, endMs: number, elapsedMs: number, maxSpeed = 32): number {
  const span = Math.max(1, endMs - startMs);
  return startMs + ((elapsedMs * previewSpeed(span, maxSpeed)) % span);
}

/**
 * Everything the Map panel's views share: the encounter at the replay cursor,
 * the artwork canvas and the projected unit markers. Both the 2D and 3D views
 * consume this so filters, selection, floor and cursor stay identical.
 */
export function useMapScene(props: PanelRenderProps<MapResult>, options: MapSceneOptions = {}): MapScene {
  const sync = useSyncModeContextOptional();
  const iconBaseUrl = props.context.instance.iconBaseUrl;
  const manifestQuery = useMapManifest(iconBaseUrl);
  const timestampMs = sync?.enabled && sync.currentTimestamp ? sync.currentTimestamp.getTime() : null;
  const wholeRun = Boolean(options.wholeRun);
  const resultSignature = wholeRun ? runSignature(props.result.encounters) : "";
  const encounter = useMemo(
    () => wholeRun
      ? cachedRun(props.result.encounters)
      : selectMapEncounter(props.result.encounters, props.context.selectedEncounterIds, timestampMs),
    // resultSignature: the run is re-merged as the result streams in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.context.selectedEncounterIds, props.result.encounters, timestampMs, wholeRun, resultSignature],
  );
  const preview = !sync?.enabled ? options.preview ?? null : null;
  const cursorMs = timestampMs
    ?? (preview && encounter ? previewCursorMs(encounter.startMs, encounter.endMs, preview.elapsedMs, preview.maxSpeed) : encounter?.endMs)
    ?? null;
  const totems = useMemo(
    () => encounter ? totemLifetimes(encounter, props.context.instance.units ?? {}) : new Map(),
    [encounter, props.context.instance.units],
  );
  const visibleUnits = useMemo(() => {
    if (!encounter || cursorMs === null) return [];
    return Array.from(encounter.positionsByUnit.entries()).flatMap(([guid, positions]) => {
      const player = props.context.instance.players?.[guid];
      const metadata = props.context.instance.units?.[guid];
      const totem = totems.get(guid);
      if (totem && (cursorMs < totem.startMs || cursorMs >= totem.endMs)) return [];
      if (isMapUnitDespawned(metadata?.despawnAtMs, cursorMs)) return [];
      if (!player && !shouldShowMapUnit(
        props.context.instance.name,
        props.context.instance.flavor ?? [],
        metadata?.entry,
        options.showHiddenUnits,
      )) return [];
      // Across a run, nobody glides between distant encounter samples and other units leave once telemetry
      // stops, while players hold their last known positions so a gap between encounters keeps the scene up.
      const run = wholeRun
        ? runPositionAt(positions, cursorMs, Boolean(player))
        : { sample: replayPositionAt(positions, cursorMs, Boolean(player)), held: false };
      const sample = run?.sample;
      if (!sample) return [];
      if (!player && isMapUnitPositionExpired(
        props.context.instance.name,
        props.context.instance.flavor ?? [],
        metadata?.entry,
        sample.timestampMs,
        cursorMs,
      )) return [];
      return [{ guid, sample, positions, held: run.held }];
    });
  }, [
    cursorMs,
    encounter,
    options.showHiddenUnits,
    props.context.instance.flavor,
    props.context.instance.name,
    props.context.instance.players,
    props.context.instance.units,
    totems,
    wholeRun,
  ]);
  const mapId = dominantMapId(visibleUnits.map((unit) => unit.sample));
  const representativeSample = visibleUnits.find((unit) => unit.sample.mapId === mapId
    && Number.isFinite(unit.sample.x) && Number.isFinite(unit.sample.y))?.sample;
  // A run has no single instance encounter: the first with a map stands in for artwork lookup.
  const instanceEncounter = firstFloorEncounter(props.context.instance.encounters, props.context.selectedEncounterIds);
  const encounterMapId = instanceEncounter?.mapId ?? 0;
  const artworkMapId = encounterMapId || mapId;
  const normalizedUIMap = props.context.instance.positionCoordinateSpace === "ui-map-normalized";
  const artwork = manifestQuery.data && artworkMapId !== null
    ? resolveMapArtwork(
      manifestQuery.data,
      artworkMapId,
      normalizedUIMap ? undefined : representativeSample,
      props.context.instance.name,
    )
    : null;
  const floorSelection = useEncounterFloor(props, artwork?.kind === "instance" ? artwork.instance : undefined);
  const { manualFloorNumber, floorUncertain, setFloorNumber } = floorSelection;
  const floorControls = artwork?.kind === "instance" ? {
    floors: artwork.instance.floors.map(floor => floor.floor),
    selectedFloorNumber: floorSelection.selectedFloorNumber,
    manualFloorNumber, floorUncertain, setFloorNumber,
  } : {};
  if (floorSelection.pending) return {
    status: "message", title: "Choosing encounter floor", detail: "Loading geometry support. You can choose a floor manually while it loads.", ...floorControls,
  };
  if (manifestQuery.isLoading || props.loading) {
    // The selected encounter's map is known before its telemetry is processed:
    // name its mesh so the (large) download can start now.
    const selectedMapId = props.context.instance.encounters.find((candidate) => candidate.id === props.context.selectedEncounterIds[0])?.mapId;
    const hintArtwork = manifestQuery.data && selectedMapId ? resolveMapArtwork(manifestQuery.data, selectedMapId, undefined, props.context.instance.name) : null;
    const meshHint = hintArtwork?.kind === "instance" ? placeableDungeonMesh(hintArtwork.instance.mesh) : null;
    return { status: "message", title: "Loading map", detail: "Fetching artwork and position telemetry…", meshHint };
  }
  if (!encounter || visibleUnits.length === 0 || mapId === null || cursorMs === null) {
    return { status: "message", title: "No position telemetry", detail: "This encounter does not contain unit-position data.", ...floorControls };
  }

  const zoneSelection = artwork?.kind === "zone"
    ? artwork.map.art?.flatMap((art) => art.layers.map((layer) => ({ art, layer })))
      .find(({ layer }) => layer.width > 0 && layer.height > 0 && layer.tiles.length > 0)
    : undefined;
  let selectedFloorNumber = artwork?.kind === "instance" ? floorSelection.selectedFloorNumber : null;
  const selectedFloor = artwork?.kind === "instance"
    ? artwork.instance.floors.find((floor) => floor.floor === selectedFloorNumber) ?? artwork.instance.floors[0]
    : undefined;
  // The active floor owns its mesh and render when published; legacy
  // instance-level assets remain the fallback.
  const candidateMesh = artwork?.kind === "instance"
    ? replayDungeonMesh(artwork.instance, selectedFloor)
    : null;
  const activeEncounter = props.context.instance.encounters.find((candidate) => candidate.id === encounter.encounterId);
  const meshCalibration = encounterMeshCalibration({
    datasetId: props.context.instance.datasetId,
    mapId: artwork?.kind === "instance" ? artwork.instance.mapID : undefined,
    positionMapId: mapId,
    floor: selectedFloorNumber,
    nativeBounds: selectedFloor?.bounds,
    sourceMesh: candidateMesh,
    coordinateSpace: props.context.instance.positionCoordinateSpace,
    frame: candidateMesh?.frame,
    wholeRun,
    selectedEncounterIds: props.context.selectedEncounterIds,
    activeEncounter: activeEncounter ? {
      id: activeEncounter.id, name: activeEncounter.name, mapId: activeEncounter.mapId,
      enemyEntries: (activeEncounter.enemies ?? []).flatMap((enemy) => {
        const entry = props.context.instance.units?.[enemy.id]?.entry;
        return entry === undefined ? [] : [entry];
      }),
    } : undefined,
  });
  // Normalized telemetry refers to the native DungeonMap frame, not a mesh's
  // cropped extent. Do not offer a misleading 3D placement until the manifest
  // supplies the floor bounds needed to register those two coordinate frames.
  const mesh = normalizedUIMap && !selectedFloor?.bounds ? null : meshCalibration?.mesh ?? candidateMesh;
  const availableFlatCanvas = artwork?.kind === "instance"
    ? replayDungeonCanvasForCoordinates(
      artwork.instance,
      selectedFloor,
      normalizedUIMap,
      Boolean(options.preferRenderedCanvas) || !selectedFloor?.bounds,
      options.mapSource,
    )
    : null;
  const mapSources = artwork?.kind === "instance" && !normalizedUIMap
    ? replayDungeonSources(artwork.instance, selectedFloor)
    : [];
  // A mesh-only floor has no native or calibrated 2D canvas to fall back on,
  // so its mesh is the canvas from the start, not only once asked.
  const meshOnly = artwork?.kind === "instance" && mesh !== null && availableFlatCanvas === null;
  const rawProjection = (Boolean(options.rawDungeonProjection) || meshOnly) && mesh !== null;
  const meshCanvas = rawProjection && mesh ? dungeonMeshCanvas(mesh) : null;
  const flatCanvas = !meshCanvas ? availableFlatCanvas : null;
  const renderCanvas = flatCanvas?.rendered ? flatCanvas.canvas : null;
  let canvas = artwork?.kind === "zone" ? zoneSelection?.layer : meshCanvas ?? flatCanvas?.canvas;
  const fallback = (!canvas || (!normalizedUIMap && artwork?.kind === "instance" && !mesh && !flatCanvas?.canvas.bounds)) && representativeSample
    ? cachedEmptyWorld(encounter.positionsByUnit, representativeSample, normalizedUIMap)
    : null;
  const positionOnly = fallback !== null;
  if (fallback) {
    canvas = fallback.canvas;
    selectedFloorNumber = fallback.floor;
  }
  if (!canvas) return {
    status: "message", title: "No position telemetry",
    detail: "This encounter does not contain usable unit-position data.", ...floorControls,
  };

  const dungeonBounds = artwork?.kind === "instance" ? meshCanvas?.bounds ?? flatCanvas?.canvas.bounds ?? null : null;
  const dungeonCalibration = artwork?.kind === "instance" && encounter && !rawProjection && !renderCanvas
    ? resolveDungeonMapCalibration(
      artwork.instance.mapID,
      encounter,
      (guid) => props.context.instance.units?.[guid]?.entry,
    )
    : null;
  const overlayAvailable = normalizedUIMap || (Boolean(dungeonBounds)
    && (artwork?.kind !== "instance" || artwork.instance.mapID !== 43 || rawProjection || renderCanvas !== null || dungeonCalibration !== null));
  const projectSample = (sample: MapPositionSample): MapPoint | null => fallback ? fallback.project(sample) : normalizedUIMap
    ? meshCanvas && mesh && selectedFloor?.bounds
      ? uiMapDungeonMeshPoint(sample, selectedFloor.bounds, mesh.bounds, meshCalibration?.axes)
      : uiMapPoint(sample)
    : artwork?.kind === "zone"
      ? zoneMapPoint(sample, artwork.assignment)
      : dungeonBounds && overlayAvailable
        ? meshCanvas || renderCanvas
          ? renderedDungeonMapPoint(sample, dungeonBounds)
          : dungeonCalibration
            ? calibratedDungeonMapPoint(sample, dungeonBounds, dungeonCalibration)
            : dungeonMapPoint(sample, dungeonBounds)
        : null;

  const projectionKind = normalizedUIMap
    ? meshCanvas && selectedFloor?.bounds ? "ui-map-mesh" : "ui-map"
    : meshCanvas ? "mesh" : renderCanvas ? "render" : "calibrated";
  const projectionKey = fallback ? `empty:${mapId}:${selectedFloorNumber}:${fallback.key}` : artwork?.kind === "zone"
    ? `zone:${artwork.map.id}:${artwork.assignment.id}`
    : `instance:${artwork?.kind === "instance" ? artwork.instance.mapID : mapId}:${selectedFloorNumber}:${overlayAvailable}:${projectionKind}:${meshCanvas ? meshCalibration?.id ?? "shared" : "native"}`;

  const realmExclusions = new Map<string, PositionExclusion[]>();
  if (meshCalibration?.id === YOGG_CALIBRATION_ID) {
    for (const [guid, positions] of encounter.positionsByUnit) {
      realmExclusions.set(guid, yoggPositionExclusions(positions, encounter.yoggRealmByUnit?.get(guid) ?? []));
    }
  }
  // Includes streamed aura changes even when the position stream has not advanced.
  const realmKey = JSON.stringify([...realmExclusions]);
  const selectedPlayers = props.context.entitySelection.playerIds;
  const bossGuids = new Set((wholeRun ? props.context.instance.encounters : instanceEncounter ? [instanceEncounter] : [])
    .flatMap((candidate) => candidate.enemies?.filter((enemy) => enemy.boss).map((enemy) => enemy.id) ?? []));
  const markers = visibleUnits.flatMap(({ guid, sample, positions, held }): MapSceneMarker[] => {
    const positionExclusions = realmExclusions.get(guid);
    if (positionExclusions?.length) {
      const segment = positionSegmentAt(positions, positionExclusions, cursorMs);
      if (!segment?.length) return [];
      positions = segment;
      const measured = replayPositionAt(segment, cursorMs, Boolean(props.context.instance.players?.[guid]));
      if (!measured) return [];
      sample = measured;
    }
    if (sample.mapId !== mapId) return [];
    if (sample.floor !== undefined && selectedFloorNumber !== null && sample.floor !== selectedFloorNumber) return [];
    const point = projectSample(sample);
    if (!point) return [];
    const player = props.context.instance.players?.[guid];
    const metadata = props.context.instance.units?.[guid];
    const ownerGuid = metadata?.owner?.toString();
    const owner = ownerGuid ? props.context.instance.players?.[ownerGuid] : undefined;
    const kind: MapMarkerKind = player ? "player" : owner ? "pet" : "hostile";
    return [{
      guid,
      sample,
      positions,
      positionExclusions,
      ...(held ? { held } : {}),
      point,
      color: player ? getClassColorVar(player.class) : kind === "pet" ? "#67e8f9" : "#fb7185",
      kind,
      muted: Boolean(player) && selectedPlayers.size > 0 && !selectedPlayers.has(guid),
      name: player?.name ?? metadata?.name ?? guid,
      health: null,
      bar: false,
      entry: metadata?.entry,
      ...(kind === "pet" && ownerGuid ? { owner: ownerGuid } : {}),
      icon: player ? `/c/icons/class_${player.class.toLowerCase().replace(/\s+/g, "")}.png` : null,
      healthFraction: null,
    }];
  });
  const playerGuids = new Set(markers.filter((marker) => marker.kind === "player").map((marker) => marker.guid));
  const bars = selectHealthBars(markers.map((marker) => marker.guid), encounter.healthByUnit, cursorMs, bossGuids, playerGuids);
  for (const marker of markers) {
    const debuffs = encounter.debuffsByUnit.get(marker.guid);
    if (debuffs) marker.debuffs = activeDebuffsAt(debuffs, cursorMs);
    const latest = latestHealthAt(encounter.healthByUnit.get(marker.guid) ?? [], cursorMs);
    if (latest && latest.max > 0) marker.healthFraction = Math.min(1, Math.max(0, latest.current / latest.max));
    if (latest?.maxPower && latest.power !== undefined) {
      marker.power = { fraction: Math.min(1, Math.max(0, latest.power / latest.maxPower)), color: POWER_COLORS[latest.powerType ?? ""] ?? "#767676" };
    }
    marker.bar = bars.has(marker.guid);
    if (latest) {
      marker.health = {
        current: latest.current,
        max: latest.max,
        absorb: latest.absorb,
        dead: isDeadAt(encounter.effects, marker.guid, cursorMs),
        healGain: deriveRecentHealGain(encounter.effects, marker.guid, cursorMs),
      };
    }
  }
  // The run's camera follows the party, so the bounds scan of the whole run is skipped.
  const focus = wholeRun ? null : cachedFocusBounds(
    encounter.positionsByUnit,
    `${mapId}|${projectionKey}|${[...bossGuids].join(",")}`,
    () => {
      const bounds = unitFocusBounds(encounter.positionsByUnit, mapId, projectSample, bossGuids);
      const centre = focusCentre(encounter.positionsByUnit, mapId, bossGuids);
      if (!bounds || !centre) return null;
      const centrePoint = centre.fromFocus ? projectSample(centre.sample) : null;
      return {
        bounds,
        autoFit: autoFitViewport(bounds, {
          minSpanYards: AUTO_FIT_MIN_SPAN_YARDS,
          scale: normalizedUIMap ? null : projectionScale(projectSample, centre.sample),
          centre: centrePoint,
        }),
        centre: centrePoint,
      };
    },
  );

  let followCentre: MapPoint | null = null;
  let followViewport: MapViewport | null = null;
  if (wholeRun) {
    const centre = groupCentre(markers.filter((marker) => marker.kind === "player").map((marker) => marker.point));
    const reference = markers.find((marker) => marker.kind === "player")?.sample;
    if (centre && reference) {
      const snap = (value: number) => Math.round(value / 100 / FOLLOW_GRID) * FOLLOW_GRID * 100;
      followCentre = { leftPercent: snap(centre.leftPercent), topPercent: snap(centre.topPercent) };
      followViewport = autoFitViewport(
        { minLeft: followCentre.leftPercent, maxLeft: followCentre.leftPercent, minTop: followCentre.topPercent, maxTop: followCentre.topPercent },
        { minSpanYards: FOLLOW_SPAN_YARDS, scale: normalizedUIMap ? null : projectionScale(projectSample, reference), centre: followCentre },
      );
    }
  }

  const tankGuids = cachedTankGuids(encounter.effects, props.context.instance.players ?? {});
  // The same units the markers show (players and bosses on this map and
  // floor), at any replay time, for the Director to look ahead in.
  const heightReference = positionOnly ? undefined : encounterHeightReference({
    datasetId: props.context.instance.datasetId,
    mapId,
    coordinateSpace: props.context.instance.positionCoordinateSpace,
    frame: mesh?.frame,
    wholeRun,
    selectedEncounterIds: props.context.selectedEncounterIds,
    activeEncounter: activeEncounter ? {
      id: activeEncounter.id,
      name: activeEncounter.name,
      mapId: activeEncounter.mapId,
      enemyEntries: (activeEncounter.enemies ?? []).flatMap((enemy) => {
        const entry = props.context.instance.units?.[enemy.id]?.entry;
        return entry === undefined ? [] : [entry];
      }),
    } : undefined,
  });
  const heightKey = `${props.context.instance.datasetId ?? "no-dataset"}|${heightReference?.id ?? "no-anchor"}`;
  const followKey = `${heightKey}|${realmKey}|${encounter.encounterId}|${encounter.startMs}|${mapId}|${selectedFloorNumber}|${projectionKey}|${wholeRun}|${[...bossGuids].join(",")}`;
  const followSource = cachedFollowSource(
    encounter,
    followKey,
    () => {
      const players = props.context.instance.players ?? {};
      return {
        key: followKey,
        heightReference,
        startMs: encounter.startMs,
        // Read live: the processor grows the encounter while the result streams in.
        get endMs() {
          return encounter.endMs;
        },
        unitsAt: (ms) => [...encounter.positionsByUnit.entries()].flatMap(([guid, positions]): MapSceneFollowUnit[] => {
          const player = Boolean(players[guid]);
          if (!player && !bossGuids.has(guid)) return [];
          const segment = positionSegmentAt(positions, realmExclusions.get(guid) ?? [], ms);
          if (!segment?.length) return [];
          const sample = replayPositionAt(segment, ms, player, wholeRun ? RUN_UNIT_STALE_MS : undefined);
          if (!sample || (wholeRun && isStaleRunSample(sample, ms))) return [];
          if (sample.mapId !== mapId) return [];
          if (sample.floor !== undefined && selectedFloorNumber !== null && sample.floor !== selectedFloorNumber) return [];
          const point = projectSample(sample);
          if (!point) return [];
          return [{ guid, point, z: positionOnly ? undefined : sample.z, player, boss: bossGuids.has(guid), dead: isDeadAt(encounter.effects, guid, ms) }];
        }),
        // Every unit the log gives no height, for the scene's walkable floors
        // (chronicle-1597); each unit's samples are projected when read.
        unitTracks: () => [...encounter.positionsByUnit.entries()].flatMap(([guid, positions]): MapSceneUnitTrack[] => {
          if (positions.some((sample) => sample.z !== undefined)) return [];
          return [{
            guid,
            exclusions: realmExclusions.get(guid),
            get samples() {
              const samples: MapSceneUnitTrack["samples"][number][] = [];
              let previousMs: number | undefined;
              const exclusions = realmExclusions.get(guid) ?? [];
              for (const sample of positions) {
                if (exclusions.some(interval => sample.timestampMs > interval.start && sample.timestampMs < interval.end)) continue;
                if (sample.mapId !== mapId) continue;
                if (sample.floor !== undefined && selectedFloorNumber !== null && sample.floor !== selectedFloorNumber) continue;
                const point = projectSample(sample);
                if (point) {
                  const breakBefore = previousMs !== undefined && exclusions.some(interval => previousMs! <= interval.start && sample.timestampMs >= interval.end);
                  samples.push({ ms: sample.timestampMs, point, breakBefore });
                  previousMs = sample.timestampMs;
                }
              }
              return samples;
            },
          }];
        }),
      };
    },
  );

  return {
    status: "ready",
    wholeRun,
    encounterId: encounter.encounterId,
    mapName: positionOnly ? "Empty world" : artwork?.kind === "zone" ? artwork.map.name : artwork?.instance.name ?? "Map",
    displayedMapId: !positionOnly && artwork?.kind === "instance" ? artwork.instance.mapID : mapId,
    floors: artwork?.kind === "instance" ? artwork.instance.floors.map((floor) => floor.floor) : [],
    selectedFloorNumber,
    setFloorNumber,
    manualFloorNumber,
    floorUncertain,    overlayAvailable: positionOnly || artwork?.kind !== "instance" || overlayAvailable,
    syncEnabled: Boolean(sync?.enabled),
    playing: preview ? preview.playing : Boolean(sync?.enabled && sync.isPlaying),
    playbackSpeed: preview ? previewSpeed(encounter.endMs - encounter.startMs, preview.maxSpeed) : sync?.playbackSpeed ?? 1,
    cursorMs,
    encounterStartMs: encounter.startMs,
    encounterEndMs: encounter.endMs,
    ground: {
      iconBaseUrl: iconBaseUrl ?? "",
      positionOnly,
      canvas,
      overlays: artwork?.kind === "zone" ? zoneSelection?.art.overlays : undefined,
    },
    mapSources: positionOnly ? [] : mapSources,
    mapSource: positionOnly ? null : availableFlatCanvas?.source ?? null,
    alignmentGround: !positionOnly && artwork?.kind === "instance" && availableFlatCanvas
      ? { iconBaseUrl: iconBaseUrl ?? "", canvas: availableFlatCanvas.canvas }
      : null,
    activePlayerGuids: encounter.activePlayerGuids,
    markers,
    debuffSpellIds: encounterDebuffSpellIds(encounter.debuffsByUnit),
    worldMapId: positionOnly ? mapId : artworkMapId ?? mapId,
    projectSample,
    focusBounds: focus?.bounds ?? null,
    autoFit: positionOnly ? { centerX: 0.5, centerY: 0.5, zoom: 1 } : wholeRun ? followViewport : focus?.autoFit ?? null,
    focusCentre: wholeRun ? followCentre : focus?.centre ?? null,
    mesh,
    meshCalibration: meshCalibration ? { id: meshCalibration.id, sha256: meshCalibration.meshSHA256 } : undefined,
    meshOnly,
    fitByDefault: positionOnly || (wholeRun
      ? followViewport !== null
      : props.context.selectedEncounterIds.length === 1 && Boolean(instanceEncounter?.boss)),
    runStartMs: wholeRun ? encounter.startMs : null,
    runEndMs: wholeRun ? encounter.endMs : null,
    effects: encounter.effects,
    followSource,
    bossGuids,
    tankGuids,
  };
}

