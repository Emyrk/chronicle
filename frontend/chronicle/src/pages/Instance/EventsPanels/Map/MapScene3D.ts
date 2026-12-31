import { dungeonMeshDigestMatches } from "./encounterMeshCalibration";
import { unitFloorPlacement } from "./unitFloorPlacement";
import { dungeonMeshSHA256, encounterReferenceY, type EncounterHeightReference } from "./encounterHeightCalibration";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { MeshBVH } from "three-mesh-bvh";
import { loopingWhelpStand } from "./whelpAnimation";
import { mapAssetUrl, type WowMapFloorBounds, type WowMapLayer, type WowMapMeshLiquid } from "@/pages/Technical/mapGallery";
import type { MapCameraPose } from "./cameraPath";
import type { DroneProbe } from "./droneCamera";
import { CAPSULE_AVATAR, WALK_AVATAR_CLIPS, walkAvatarUrl, type WalkAvatarState } from "./walkAvatars";
import {
  AIM_AHEAD_FRACTION,
  BOSS_ENGAGE_YARDS,
  CINEMATIC_ELEVATION_DEG,
  CINEMATIC_ELEVATION_STEP_DEG,
  directorFrame,
  DISTANCE_DEAD_ZONE,
  DISTANCE_SMOOTH_SECONDS,
  exceedsDeadZone,
  frameDistance,
  MAX_CINEMATIC_ELEVATION_DEG,
  MIN_FRAME_RADIUS_YARDS,
  smoothDamp,
  snapDampedValue,
  STRAGGLER_CUTOFF_YARDS,
  STRAGGLER_RELEASE_YARDS,
  TARGET_DEAD_ZONE_FRACTION,
  TARGET_SMOOTH_SECONDS,
  type DampedValue,
  type DirectorUnit,
} from "./cameraDirector";
import { participantHue, participantLabel, type LiveMapPresence } from "../../liveSessionProtocol";
import { actionForKey, cameraAngles, cameraCollisionDistance, cameraOffset, clampMobileMapInput, DEFAULT_AD_STRAFE, easeAngleToward, freeCamTravelSpeed, IDLE_MOBILE_MAP_INPUT, lookDrag, planarStep, pointerLossEndsDrag, rightDragWalkAxes, setWalkMouseButton, shouldFollowWalkCamera, walkCameraSettling, walkDragButton, walkMovementYaw, walkMouseControl, WALK_TOGGLE_KEY, wheelZoomDistance, type MapControlAction, type MobileMapInput } from "./mapControls";
import { unwrapCompassRadians } from "./mapCompassModel";
import { climbElevations, createShotHold, directorPullIn, fallbackShot, FOLLOW_CENTRE_WINDOW_MS, FOLLOW_SHOT_CHECK_MS, FOLLOW_STEEP_ELEVATION_DEG, releaseSteepShot, shotCheckDue, steepPullIn, FOLLOW_SIGHT_STRIDE, FOLLOW_STEEP_MIN_DISTANCE_YARDS, seesFraming, sightPicks, type ShotAnswer, FOLLOW_SLICE_MS, followSprings, followYawStep, handOverFollowSpring, handOverFollowYaw, startFollowTrackBuild, wrapAngle, type FollowTrackBuild, followKeyAt, glideDurationMs, glidePoseAt, glideTurnMs, unwrapNear, holdShot, isReplayJump, type FollowKey, type FollowTrack, type FollowYawProbe, type GlidePose } from "./followCamera";
import { BOSS_SPIRE, bossSpireCastGlow, CAST_ARC_TEXTURE_STEPS, DEAD_RING, DEBUFF_PLANE, DISPEL_COLORS, DROP_LINE, drawUnitPlate, ENEMY_RED, guardianWell, HALO_COLORS, MARKS_SCALE, OWNER_LINE, TARGET_LINE, TRAIL_LINE, UNIT_PLATE, unitPlateSize, type UnitPlateInfo, TOKEN_LAYOUT, type DispelKind, type HaloKind } from "./unitTokenArt";
import { UnitTokenTextures } from "./unitTokens";
import type { PlanInput, PlanItem, PlanMarkerIcon, PlanPoint } from "./plan/mapPlan";
import { raidTargetMarkerImage } from "./plan/planArt";
import { PlanLayer, type PlanSurface } from "./plan/planLayer";
import { BAR_ABSORB, BAR_BACKGROUND, BAR_DEAD, BAR_HEAL, CAST_ARC_OPACITY, COOLDOWN_ICON_COLOR, COOLDOWN_ICON_SCALE, CUT_ARC_COLOR, CUT_TICK_COLOR, DEAD_COLOR, INTERRUPT_LABEL_COLOR, WALK_AVATAR_COLOR, WALK_AVATAR_EMISSIVE } from "./mapPalette";
import {
  clampToRadius,
  corsTextureUrl,
  dungeonMeshBytes,
  dungeonMeshPlacement,
  dungeonFloorProbeHeight,
  floorBelow,
  releaseDungeonMeshBytes,
  FloorHeightCache,
  AIRBORNE_YARDS,
  LOGGED_Z_CLEARANCE_YARDS,
  medianHeight,
} from "./dungeonMeshes";
import { MAP_CURSOR, MAP_HOSTILE_CURSOR, MAP_UNIT_CURSOR } from "./mapCursors";
import { isDungeonSurfaceWalkable } from "./dungeonSurfaces";
import { FLOOR_SLICE_MS, FLOOR_TRACK_TOLERANCE_YARDS, floorTrackAt, startFloorTrackBuild, type FloorTrackBuild, type FloorTracks } from "./walkableFloors";
import { flatArtworkUnitScale, FOCUS_RADIUS_YARDS, FULL_MAP_VIEWPORT, healthBarColor, interpolateViewport, mapPointToScene, MAX_HEALTH_BARS, MAX_PLAYER_HEALTH_BARS, PLAYER_BAR_SCALE, topDownMapDistance, type MapPoint, type MapViewport } from "./mapModel";
import { deepBreathPathForPrimarySpell, ONYXIA_DEEP_BREATH_RADIUS_YARDS } from "./deepBreathLanes";
import { projectMapDebugPoints, type MapDebugOverlay } from "./mapDebugOverlays";
import {
  DEFAULT_EFFECT_OPTIONS,
  DEEP_BREATH_POINT_LINGER_MS,
  deriveActiveRadialEffects,
  deriveActiveDeepBreaths,
  deriveActiveEffects,
  deriveCastIcons,
  deriveCombatText,
  deriveRecentHealGain,
  deriveLastHitTargets,
  deriveUnitCasts,
  deathStartedAt,
  INTERRUPTED_ICON_MS,
  INTERRUPTED_PLAYER_ICON_MS,
  MAX_EFFECT_PRIMITIVES,
  schoolColor,
  type ActiveRadialEffect,
  type ActiveDeepBreath,
  type ActiveEffect,
  type CastIcon,
  type CombatText,
  type DeriveEffectsOptions,
  type EncounterEffects,
  type ReplayEffectKind,
  type UnitCast,
} from "./replayEffects";
import { deadUnitVisualState } from "./mapDeathVisibility";
import type { MapMarkerKind, MapSceneGround, MapUnitHealth } from "./useMapScene";
import { publishedModelGeometryScale, publishedModelGroupScale } from "./modelSizing";
import { standingModelBounds } from "./modelBounds";
import { cachedModelAsset, modelAnimationState, modelAnimationTimeSeconds, selectModelAnimation, usesStaticDeathFallback, type ModelLocomotion } from "./modelAnimation";
import { setMaterialEmissive, type MapBodyMaterial } from "./mapMaterials";

/** Ground plane width in scene units; depth follows the artwork's aspect. */
export const GROUND_WIDTH = 100;
const MUTED_OPACITY = TOKEN_LAYOUT.mutedOpacity;
const LABEL_HEIGHT = 5;
// The hovered unit's nameplate is this many screen pixels per canvas pixel (at 1x),
// at every zoom: about 135 px wide.
const PLATE_SCREEN_SCALE = 0.8;
/** Primitive pool size for each effect kind; also the derivation cap's ceiling. */
export { MAX_EFFECT_PRIMITIVES };
// Never run the effect clock further ahead of the last replay tick (real time).
const MAX_EXTRAPOLATE_MS = 250;
const BEAM_HEIGHT = 1.5;
const BOLT_WIDTH = 0.18;
const DEBUG_PATH_SEGMENT_YARDS = 4;
const MAX_DEEP_BREATH_POINTS = 20;
const MAX_RADIAL_EFFECTS = 8;
const RADIAL_GROUND_LIFT = 0.1;
const DEEP_BREATH_AREA_OPACITY = 0.12;
const DEEP_BREATH_POINT_SIZE_PX = 7;
const DEEP_BREATH_GROUND_LIFT = 0.12;
// How far a melee attacker steps toward its target, at most.
const LUNGE_DISTANCE = 1.2;
const SLASH_HEIGHT = 1.2;
const SLASH_RADIUS = 1.8;
// Health bars sit between the body and the hover label.
const BAR_HEIGHT = 3.9;
const BAR_WIDTH = 2.6;
const BAR_THICKNESS = 0.36;
const BAR_PADDING = 0.14;
// The power strip under the health bar, and the gap between them.
const POWER_STRIP_THICKNESS = 0.16;
const POWER_STRIP_GAP = 0.05;
// Quads per bar: backing, health, healed, absorb, power.
const BAR_QUADS = 5;
const BAR_POOL_SIZE = (MAX_HEALTH_BARS + MAX_PLAYER_HEALTH_BARS) * BAR_QUADS;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const MAX_COMBAT_TEXT = 8;
const COMBAT_TEXT_HEIGHT = 1.8;
// Rendered label textures kept for reuse (spell name + colour).
const MAX_LABEL_TEXTURES = 128;
// Spell icons above casters: pooled sprites over the bars and combat text.
const MAX_CAST_ICONS = 12;
// About 26 px at the constant on-screen size.
const CAST_ICON_SIZE = 2.6;
// Gap between a caster's health bar and the bottom of its icons.
const CAST_ICON_BAR_GAP = 0.55;
// Gap above the icons for combat text and the hover label.
const CAST_ICON_TOP_GAP = 0.3;
// Above this many icons, all draw at CAST_ICON_CROWDED_SCALE.
const CAST_ICON_CROWDED = 8;
const CAST_ICON_CROWDED_SCALE = 0.8;
// A cast grows in from CAST_ICON_GROW_FROM over this long (replay time).
const CAST_ICON_GROW_MS = 150;
const CAST_ICON_GROW_FROM = 0.75;
// A cast going off pops to CAST_ICON_POP_SCALE and back over this long.
const CAST_ICON_POP_MS = 180;
const CAST_ICON_POP_SCALE = 1.35;
// A white ring flashes around the icon as the cast goes off.
const CAST_ICON_FLASH_MS = 120;
// An interrupted icon (times from the interrupt): a quick impact bump, drains
// to grey and dims, wiggles 3 times by up to +-8 degrees (decaying), then
// fades and shrinks over its last INTERRUPT_FADE_MS. Enemies also float
// "Interrupted" above the icon.
const INTERRUPT_IMPACT_MS = 80;
const INTERRUPT_IMPACT_SCALE = 1.15;
const INTERRUPT_GREY_MS = 150;
const INTERRUPT_BRIGHTNESS = 0.7;
const INTERRUPT_WIGGLE_MS = 240;
const INTERRUPT_WIGGLE = (8 * Math.PI) / 180;
const INTERRUPT_FADE_MS = 300;
const INTERRUPT_SHRINK = 0.85;
const INTERRUPT_LABEL_MS = 550;
const INTERRUPT_LABEL_HEIGHT = 1.6;
// The cast progress outline around an icon, in 5 % steps.
const CAST_ARC_STEPS = 20;
const CAST_ARC_SIZE = 1.25;
// Loaded icon textures kept for reuse, keyed by URL.
const MAX_ICON_TEXTURES = 128;
// A failed icon load is retried after this long (real time).
const ICON_RETRY_MS = 30_000;
// Published tabletop models have a 1-unit footprint; modelSizing scales them
// a little wider than the 1.8-unit hostile box so they read at boss-fight zoom.
// The minis face +z (glTF front); the facing cone and WoW facing use -z.
const BOSS_MINI_YAW = Math.PI;
// Gap between the top of a boss mini and its health bar.
const BOSS_MINI_BAR_GAP = 0.6;
// Lift that keeps a dead (lying) primitive body above the ground.
const DEAD_LIFT = 0.9;
// Default camera directions from the target.
const ANGLED_OFFSET = new THREE.Vector3(0, 0.85, 0.75);
const TOP_DOWN_OFFSET = new THREE.Vector3(0, 1, 0);
const TILES_MAX_DISTANCE = 400;
// Flat artwork has no yard scale. Keep token geometry fixed in map space so
// zooming in makes units larger with the artwork instead of shrinking them.
// How far the orbit camera may tilt from straight down. On the flat artwork it
// stays 30 degrees above the horizon, where the token faces still show; on
// the mesh it may go down to the floor.
const TILES_MAX_POLAR = Math.PI / 3;
const MESH_MAX_POLAR = Math.PI / 2 - 0.05;

// --- Dungeon mesh mode (the real cave as the ground, see dungeonMeshes.ts) ---
// On the mesh, units start from true scale: a player capsule stands this tall.
const MESH_PLAYER_HEIGHT_YARDS = 2;
// The player capsule's geometry height (CapsuleGeometry radius 0.9, length 1.2).
const PLAYER_GEOMETRY_HEIGHT = 3;
// On calibrated flat artwork the disc represents a character's footprint, not
// their standing height. Keeping that distinction makes close fight framing
// readable even on physically small dungeon floors.
const FLAT_PLAYER_TOKEN_DIAMETER_YARDS = 1.25;
// Zoomed out, units never shrink below this fraction of their tiles-mode
// (constant on-screen) size, so the raid stays visible without being giants
// at Fit.
const MESH_MIN_SCREEN_SCALE = 0.5;
// Legacy fallback for published models without a client-derived world height.
// Guardians (pets, totems) keep a player's scale: they stand on their chip.
const MESH_BOSS_SCALE = 2.5;
// A guardian's model is grown to at least this tall (geometry units; a
// player capsule is 3), so a totem published at its true, tiny size reads.
const MIN_GUARDIAN_MODEL_HEIGHT = 1.2;
// With a fight focused, the camera can back off to this multiple of the Fit
// distance, and the target can pan this far (yards) from the focus centre.
const MESH_MAX_DISTANCE_FACTOR = 2.5;
const MESH_PAN_RADIUS_YARDS = FOCUS_RADIUS_YARDS;
// Without a focus (full map) the camera can back off to this multiple of the
// mesh's bounding radius.
const MESH_FULL_MAP_DISTANCE_FACTOR = 3;
// The camera stays at least this far (scene units) above the floor beneath it.
const MESH_CAMERA_CLEARANCE = 0.3;
// A face steeper than this is a wall, not a floor a unit without a logged height can stand on.
const FLOOR_MAX_SLOPE_DEG = 50;
const FLOOR_MIN_UP = Math.cos((FLOOR_MAX_SLOPE_DEG * Math.PI) / 180);
// The camera direction the mesh starts from: steeper than ANGLED_OFFSET so
// the rock between the camera and a sunken chamber hides less of the fight.
const MESH_ANGLED_OFFSET = new THREE.Vector3(0, 1.6, 0.75);

// --- Navigation feel (chronicle-1079, chronicle-1514) ---
// The mouse and keys move the free cam 1:1 with no inertia, as walk mode
// does; OrbitControls keeps touch (with damping on the mobile layout) and
// the middle-drag pan.
const ORBIT_ROTATE_SPEED = 0.6;
const ORBIT_ZOOM_SPEED = 0.9;
const MOBILE_ORBIT_DAMPING = 0.22;
const MOBILE_ORBIT_ROTATE_SPEED = 0.35;
const MOBILE_ORBIT_ZOOM_SPEED = 0.5;
// A short two-finger swipe should cover useful ground on a small screen.
const MOBILE_ORBIT_PAN_SPEED = 1;
const ORBIT_PAN_SPEED = 0.8;
// Free cam travel (W/S, strafes, Space/Z) as a fraction of the camera
// distance per second, so it feels the same zoomed in or out; the mobile
// pitch stick in radians per second.
const KEY_PAN_SPEED = 0.6;
const KEY_ROTATE_SPEED = 1.6;
// The free cam looks no closer to straight down than this (pitch, radians);
// the bottom limit is OrbitControls' maxPolarAngle for the mode.
const FREE_CAM_MAX_PITCH = Math.PI / 2 - 0.01;
// A dropped frame never jumps the camera further than this.
const KEY_MAX_STEP_S = 0.1;

// --- Live session presence: everyone's camera or walking character ---
/** Your presence goes out at most this often while it changes... */
const PRESENCE_SEND_MS = 100;
/** ...and others' ease toward each update at this rate (per second). */
const PRESENCE_EASE_PER_S = 12;
/** A camera glyph is this long next to a player (geometry units, as PLAYER_GEOMETRY_HEIGHT). */
const PRESENCE_CAMERA_LENGTH = 3;
/** Name tags keep one size on screen (their height, in view heights), near or far. */
const PRESENCE_LABEL_HEIGHT = 0.03;

// --- Unit tokens: flat discs on the ground (geometry units, as PLAYER_GEOMETRY_HEIGHT) ---
// Sizes come from unitTokenArt, which the map legend page lays its art out with too.
// WoW raid target markers use the same authored art and token-relative scale as map-plan markers.
const RAID_TARGET_MARKER_SIZE = 3.2;
const RAID_TARGET_MARKER_LIFT = 0.25;
const TOKEN_RADIUS: Record<MapMarkerKind, number> = TOKEN_LAYOUT.radius;
const BOSS_TOKEN_RADIUS = TOKEN_LAYOUT.bossRadius;
const MINI_TOKEN_RADIUS = TOKEN_LAYOUT.miniRadius;
// Heights: the shadow and the disc's underside sit just off the floor; the
// rest stack above the disc's face (its underside plus its thickness).
const TOKEN_GROUND = { shadow: 0.12, underside: 0.15 };
const TOKEN_LIFT = { marks: 0.02, debuff: 0.035, arc: 0.05, halo: 0.07 };
const TOKEN_THICKNESS = TOKEN_LAYOUT.thickness;
/** A boss sigil lies flat, at the height a player's disc face would be. */
const SIGIL_FACE = 0.45;
const TOKEN_PLANE = TOKEN_LAYOUT.plane;
const SIGIL_SPIN = TOKEN_LAYOUT.sigilSpin;
// Target lines: ribbon width (geometry units), lift above the floor, and dash period and speed.
const TARGET_LINE_WIDTH = TARGET_LINE.width;
const TARGETS_TARGET_LINE_WIDTH = TARGET_LINE.targetsTargetWidth;
const TARGET_LINE_LIFT = 0.25;
const MAX_OWNER_LINES = 256;
// Movement trail segments drawn at once (every unit's together).
const MAX_TRAIL_SEGMENTS = 8192;
const TARGET_LINE_DASH = TARGET_LINE.dash;
const TARGET_LINE_SPEED = TARGET_LINE.speed;

const ORBIT_NEAR = 0.5;
const ORBIT_FAR = 2000;
// Camera collision (chronicle-1513): a wall between the pivot and the camera
// pulls the camera in this far short of it (orbit in scene units, walk in
// yards), past the near plane's reach, and it eases back out at this rate.
const ORBIT_COLLISION_PADDING = ORBIT_NEAR * 1.5;
const WALK_COLLISION_PADDING_YARDS = 0.3;
const CAMERA_COLLISION_RETURN_RATE = 6;

// --- Walk mode ("join the fight"): a WoW-style character on the mesh floor ---
// Speeds and sizes in yards (seconds), scaled by the mesh's scene units per yard.
const WALK_RUN_YPS = 14;
const WALK_BACK_YPS = 9;
const WALK_TURN_RADIANS_PER_S = Math.PI;
/** Camera follow strength during ordinary movement (~95% aligned after two seconds). */
const WALK_CAMERA_FOLLOW_RATE = 1.5;
/** Keyboard turns keep the camera much tighter behind the character (~95% in 0.4 s). */
const WALK_CAMERA_TURN_FOLLOW_RATE = 8;
const WALK_JUMP_YPS = 8;
const WALK_FLY_YPS = 14;
const WALK_GRAVITY_YPS2 = 19.3;
/** The floor is looked for from this far above the feet, so steps and ramps are climbed and walls walked through. */
const WALK_STEP_YARDS = 1.2;
const WALK_EYE_YARDS = 1.7;
const WALK_START_DISTANCE_YARDS = 10;
const WALK_MAX_DISTANCE_YARDS = 45;
/** Zoomed in closer than this, the camera is the character's eyes. */
const WALK_FIRST_PERSON_YARDS = 0.8;
const WALK_PITCH_LIMIT = 1.35;
const WALK_START_PITCH = 0.35;
const WALK_EXIT_DISTANCE_YARDS = 30;
// The orbit camera's near plane (0.5 scene units, several yards on the mesh)
// would clip the floor at your feet, leaving the bottom of the view black, so
// walking pulls it in close and the far plane with it, for depth precision.
const WALK_NEAR_YARDS = 0.1;
const WALK_FAR_YARDS = 3000;
// A click inspects a unit unless the pointer moved this far (a drag) or a
// double-click follows within this long.
const UNIT_CLICK_SLOP_PX = 5;
const UNIT_CLICK_DELAY_MS = 250;
// A double-click eases the camera to what was clicked over this long.
const DOUBLE_CLICK_MS = 450;
// It halves the distance, but never dives closer than this (yards, mesh mode).
const MIN_DOUBLE_CLICK_DISTANCE_YARDS = 10;
// Shift+double-click pulls back instead.
const DOUBLE_CLICK_OUT_FACTOR = 2;
// A Director spring is settled once it is within this fraction of its goal.
const DIRECTOR_SETTLED = 1e-3;
// The yaw counts as settled within this (radians).
const DIRECTOR_SETTLED_YAW = 1e-3;
// The longest step the Director's springs take, so a stalled tab does not jump.
const DIRECTOR_MAX_STEP_SECONDS = 0.1;
// With even the highest elevation blocked, the shot comes this much closer.
const CLEAR_SHOT_SHORTEN = 0.75;
// The elevations the Director's line of sight climbs through.
const DIRECTOR_CLIMB = climbElevations(CINEMATIC_ELEVATION_DEG, CINEMATIC_ELEVATION_STEP_DEG, MAX_CINEMATIC_ELEVATION_DEG);
// A wall pulls the Director's camera in over about this long (seconds) instead
// of in one frame; it eases back out at the distance spring's pace.
const DIRECTOR_COLLISION_IN_SECONDS = 0.25;
// A user's jump (cutDirector) cuts when the replay jumps within this long of it.
const DIRECTOR_CUT_WINDOW_MS = 1_000;

export type DungeonMeshState = "loading" | "ready" | "failed";

export interface DungeonMeshRequest {
  url: string;
  /** Only reviewed encounter overrides require exact asset integrity. */
  expectedSHA256?: string;
  /** Hide unmeasured units without validated track support instead of guessing. */
  strictFloorSupport?: boolean;
  /** The mesh entry's world-axis bounds: the ground the units project onto, which places the mesh under them. */
  bounds: WowMapFloorBounds;
  /** Tint for the `liquid_*` planes (lava); null keeps the GLB's own water. */
  liquid?: WowMapMeshLiquid | null;
}

/**
 * The cinematic camera is on (mesh mode only): it keeps the boss and the group
 * framed itself, so viewport requests only re-engage it. Null hands the camera
 * back to the viewport framing.
 */
export interface MapScene3DOptions {
  /**
   * A video capture scene: renders at exactly this size (not the container's),
   * keeps its drawing buffer for the encoder, takes no input, and only draws
   * through captureFrame.
   */
  capture?: { width: number; height: number } | null;
}

/** What the drone camera needs from the scene: its yard scale, unit placement and mesh probe. */
export interface MapSceneDroneInput {
  /** Scene units per yard. */
  scale: number;
  /** An artwork point in scene units (x, z), as units are placed. */
  toPlane: (point: MapPoint) => { x: number; z: number };
  probe: DroneProbe;
}

export interface MapSceneDirector {
  /** The hostile units that count as the fight's boss. */
  bossGuids: ReadonlySet<string>;
}

/** A unit as the follow track reads it at one replay time: an artwork point and what it is. */
export interface MapSceneFollowUnit {
  guid: string;
  point: MapPoint;
  /** Logged world height (yards), when the log has one: the yaw probe finds the floor below it. */
  z?: number;
  player: boolean;
  boss: boolean;
  dead: boolean;
}

/**
 * The recorded replay the Director looks ahead in: the units (players and
 * bosses) at any replay time. Keep the object stable while the data is the
 * same; a new one rebuilds the track.
 */
export interface MapSceneFollowSource {
  /** Candidate only: the loaded mesh digest must authorize it before inference. */
  heightReference?: EncounterHeightReference;
  /** What the data is, apart from how far it has streamed: a new key rebuilds the track; growth alone does not. */
  key: string;
  startMs: number;
  /** How far the data reaches now; it may grow while the result streams in. */
  readonly endMs: number;
  unitsAt: (ms: number) => readonly MapSceneFollowUnit[];
  /**
   * Every recorded sample of the units the log gives no height, on this map
   * and floor: their floors on the mesh are chosen from these up front
   * (walkableFloors). Leave it out when every unit has a logged height.
   */
  unitTracks?: () => readonly MapSceneUnitTrack[];
}

/** A unit's recorded samples (artwork points at replay times), in replay order. */
export interface MapSceneUnitTrack {
  guid: string;
  samples: readonly { ms: number; point: MapPoint; breakBefore?: boolean }[];
  exclusions?: readonly { start: number; end: number }[];
}

/** What the no-Z floor tracks were built for. */
interface FloorTrackInputs {
  key: string;
  aspect: number;
  url: string;
  endMs: number;
}

/** What a follow track was built for. */
interface FollowTrackInputs {
  key: string;
  subject: string | null;
  aspect: number;
  scale: number;
  speed: number;
  endMs: number;
  /** The no-Z floor tracks the yaw probe read units' heights from (null before they land: their arrival rebuilds the track). */
  floors: FloorTracks | null;
}

/** The fight the mesh camera is locked to: its centre (artwork point) and Fit zoom. */
export interface MapSceneFocus {
  centre: MapPoint;
  zoom: number;
}

interface DungeonMeshCave {
  /** Decorative ceilings still block the camera, but never support units. */
  walkable: boolean;
  mesh: THREE.Mesh;
  bvh: MeshBVH;
  /** World -> mesh-local, for floor probes. */
  inverse: THREE.Matrix4;
}

interface DungeonMesh {
  requestKey: string;
  strictFloorSupport: boolean;
  sha256?: string;
  url: string;
  /** The entry's world bounds: the plan layer's world <-> scene transform. */
  bounds: WowMapFloorBounds;
  group: THREE.Group;
  /** Solid geometry, including non-walkable decorations (but not water planes). */
  caves: DungeonMeshCave[];
  /** Water (and other liquid) planes: units stand on them, but they never block the camera. */
  liquids: DungeonMeshCave[];
  /** Scene units per yard. */
  scale: number;
  /** Bounding-sphere radius, for the full-map zoom limit. */
  radius: number;
  /** Top-down probe origin above the transformed geometry, in scene units. */
  floorProbeHeight: number;
}

export interface MapUnitCallout {
  title: string;
  subtitle: string;
  color: string;
  marker: PlanMarkerIcon;
}

export interface MapScene3DUnit {
  guid: string;
  /** WoW raid target marker above a featured character in an authored reconstruction. */
  callout?: MapUnitCallout;
  point: MapPoint;
  /** Radians; undefined when the log does not record facing (no notch is drawn). */
  facing?: number;
  /** Original world coordinates, used to choose fixed encounter geometry. */
  worldX: number;
  worldY: number;
  color: string;
  kind: MapMarkerKind;
  muted: boolean;
  name: string;
  /** Health at the cursor (for its bar and nameplate), or null when unknown or bars are off. */
  health: MapUnitHealth | null;
  /** Draw its health bar: picked by the declutter (selectHealthBars). A unit with a nameplate shows its health there instead. */
  bar?: boolean;
  /** Published model URL from the shared miniature manifest. */
  miniatureUrl: string | undefined;
  /** Optional lazy animation-pack URL for an original game model. */
  animationUrl?: string;
  /** The published model is an original game model. */
  gameModel?: boolean;
  /** Movement state derived from replay positions. */
  locomotion?: ModelLocomotion;
  /** Replay the original Rookery Whelp's Stand clip for continuous wing flaps. */
  flapWings?: boolean;
  /** Manual size multiplier configured in the Miniature Foundry. */
  mapScale?: number;
  /** Client-derived standing height in world yards. */
  worldHeight?: number;
  /** Logged world height (yards), when the log has one; picks the floor on the mesh. */
  z?: number;
  /** The replay time of the sample `point` comes from (interpolated or held): without `z`, it reads the unit's floor track. */
  atMs?: number;
  /** The token's icon (a player's class, a pet's paw), or null for none. */
  icon?: string | null;
  /** A boss: a sigil instead of a disc. */
  boss?: boolean;
  /** Health at the cursor (0-1), for the nameplate; null when unknown. */
  healthFraction?: number | null;
  /** A guardian's owning player: an owner line runs between them. */
  owner?: string;
  /** A debuffed player's dispel type (magic, curse, disease, poison), tinting its token. */
  dispel?: DispelKind | null;
  /** Power (0-1) and its colour, drawn as a thin strip under the health bar. */
  power?: { fraction: number; color: string } | null;
  /** Where the unit was lately, newest (now) first, for its movement trail. */
  trail?: MapScene3DTrailPoint[];
}

/** One point of a unit's movement trail: where it was, and its logged height then. */
export interface MapScene3DTrailPoint {
  point: MapPoint;
  z?: number;
}


/** Who the map's target frames show, for the token halos and target lines. */
export interface MapUnitRoles {
  selected: string | null;
  target: string | null;
  targetsTarget: string | null;
  pinned: ReadonlySet<string>;
}

// The flat token parts around a unit's body (the disc itself, until a model replaces it).
interface UnitToken {
  /** Disc radius in geometry units (PLAYER_GEOMETRY_HEIGHT is a player's height). */
  radius: number;
  /** Height of the disc's face (or the sigil) above the floor. */
  face: number;
  /** The disc's edge: its ring colour, darkening toward the ground. */
  edge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  shadow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  pin: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  arc: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** A debuffed player's tint and glow, in the dispel type's colour. */
  debuff: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** Bosses: the turning tick ring, the sigil under a model, and the crystal while there is none. */
  ticks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  sigil: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  /** A guardian with a model stands on this: its disc's face (paw, ring). */
  chip: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  bossSpire: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> | null;
}

interface BossMini {
  geometry: THREE.BufferGeometry;
  /** The model's own materials when every primitive has a base-colour texture; cloned per unit. */
  materials: THREE.MeshStandardMaterial[] | null;
  /** Health bar height, above the model's bounding box. */
  barHeight: number;
  /** Hover label height, the same distance above the bar as for primitives. */
  labelHeight: number;
  /** Lift that keeps the model above the ground while it lies dead. */
  deadLift: number;
}

interface AnimatedGameModel {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  clips: Map<string, THREE.AnimationClip>;
  animationUrl: string;
  packRequested: boolean;
  packLoaded: boolean;
  packFailed: boolean;
  stateKey: string | null;
  clipName: string | null;
}

interface AnimatedGameModelTemplate extends WalkAvatarTemplate {
  box: THREE.Box3;
}

interface FlappingWhelp {
  mixer: THREE.AnimationMixer;
  root: THREE.Object3D;
  clipDuration: number;
  phaseSeconds: number;
}

interface UnitObject {
  group: THREE.Group;
  body: THREE.Mesh;
  calloutMarker: THREE.Sprite | null;
  calloutKey: string;
  // Lambert with the unit's tint, or a textured model's cloned lit/unlit materials.
  bodyMaterial: MapBodyMaterial;
  bodyMaterials: MapBodyMaterial[];
  textured: boolean;
  /** The facing notch (diamonds too, for bosses), turning with the unit. */
  coneMaterial: THREE.MeshBasicMaterial;
  cone: THREE.Mesh;
  token: UnitToken;
  icon: string | null;
  boss: boolean;
  /** The body shows a loaded model rather than the flat disc. */
  mini: boolean;
  healthFraction: number | null;
  powerLevel: { fraction: number; color: string } | null;
  owner: string | undefined;
  /** The log records which way it faces; otherwise enemies face whoever they last hit. */
  loggedFacing: boolean;
  /** An enemy's facing toward the unit it last hit, while the log has none. */
  hitFacing: number | undefined;
  kind: MapMarkerKind;
  name: string;
  color: string;
  dead: boolean;
  /** Replayed position; lunges offset `group.position` from it. */
  base: THREE.Vector3;
  /** The floor under `base`; below it while the unit is in the air. */
  floorY: number;
  /** In the air: the line from the token down to its shadow on the floor (null until first airborne). */
  drop: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  /** Logged world position, retained for encounter-specific fixed geometry. */
  worldX: number;
  worldY: number;
  /** Logged world height (yards), or undefined when the log has none. */
  loggedZ: number | undefined;
  /** The replay time of the drawn sample (MapScene3DUnit.atMs). */
  sampleMs: number | undefined;
  /** `floorY` came from the unit's floor track (no logged height), not a probe. */
  floorTracked: boolean;
  floorSupported: boolean;
  deathVisible: boolean;
  health: MapUnitHealth | null;
  /** The declutter gives it a health bar (hidden while it has a nameplate). */
  bar: boolean;
  /** Published miniature or original-model URL; the primitive shows until it loads. */
  miniatureUrl: string | undefined;
  animationUrl: string | undefined;
  gameModel: boolean;
  locomotion: ModelLocomotion;
  animatedGameModel: AnimatedGameModel | null;
  flapWings: boolean;
  flappingWhelp: FlappingWhelp | null;
  mapScale: number;
  /** Client-derived standing height in world yards. */
  worldHeight: number | undefined;
  barHeight: number;
  labelHeight: number;
  deadLift: number;
  /** Height the model stands at: the floor, or a guardian's chip. */
  modelBase: number;
  /** Its movement trail (MapScene3DUnit.trail), or null for none. */
  trail: MapScene3DTrailPoint[] | null;
  muted: boolean;
}

export interface MapScene3DEffects {
  /** Active server world map, used to gate encounter-specific effects. */
  mapId: number | undefined;
  fx: EncounterEffects | null;
  /** `visibleGuids` is ignored: the scene limits effects to its own units. */
  options: DeriveEffectsOptions;
  /** Resolves effect colours, which may be CSS custom properties. */
  resolveColor: (color: string) => string;
  /** Casters whose recent hits float their spell name; null for none. */
  combatTextGuids: ReadonlySet<string> | null;
  /** Casters whose hits float no spell name (their cast icon shows it); null for none. */
  suppressNameGuids: ReadonlySet<string> | null;
  /** Casters whose casts show a spell icon above them; null for none. */
  castIcons: {
    guids: ReadonlySet<string>;
    /** Casters whose icons are kept first when over the cap (bosses). */
    priorityGuids: ReadonlySet<string> | null;
    /** Enemy casters, whose interrupted casts linger longer and are labelled. */
    enemyGuids: ReadonlySet<string> | null;
    /** The spell's icon URL (a question mark when unknown). */
    iconUrl: (spellId: number) => string;
    /** Shown until a spell's icon loads, or when it fails to. */
    placeholderUrl: string;
    /** Procs (instant, off the GCD): no icon. */
    isProc?: (spellId: number) => boolean;
    /** Major cooldowns: a larger, gold-framed icon that stays up longer. */
    isCooldown?: (spellId: number) => boolean;
  } | null;
  /** Units whose heals (cast or received) float their amount; null for none. */
  healTextGuids: ReadonlySet<string> | null;
  /** A cast spell's school colour from its spell data (CSS), for casts whose events carry no school. */
  castSchoolColor?: (spellId: number) => string | null;
}

/** The spell effect under the pointer, for an HTML tooltip. */
export interface MapScene3DEffectHover {
  eventKind: ReplayEffectKind;
  spellId: number | null;
  spellName: string;
  amount: number;
  /** Container-relative pixels of the effect's target. */
  x: number;
  y: number;
}

interface RemotePresence {
  presence: LiveMapPresence;
  seeded: boolean;
  /** Eased toward the goal each frame. */
  position: THREE.Vector3;
  target: THREE.Vector3;
  goalPosition: THREE.Vector3;
  goalTarget: THREE.Vector3;
  group: THREE.Group;
  /** Placed and turned as a whole; holds the walker and the camera glyph. */
  body: THREE.Group;
  walker: THREE.Mesh;
  camera: THREE.Mesh;
  cameraGeometry: THREE.BufferGeometry;
  material: THREE.MeshBasicMaterial;
  label: THREE.Sprite;
}

// Someone else in the live session: a capsule in their colour while they
// walk, a camera (a four-sided cone opening toward what it looks at) while
// they orbit, and their name above.
function createRemotePresence(participantId: string, playerGeometry: THREE.BufferGeometry): RemotePresence {
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(participantHue(participantId) / 360, 0.8, 0.6), transparent: true, opacity: 0.9 });
  const walker = new THREE.Mesh(playerGeometry, material);
  // Apex at the camera, opening along +z, which lookAt turns toward the target.
  const cameraGeometry = new THREE.ConeGeometry(PRESENCE_CAMERA_LENGTH * 0.45, PRESENCE_CAMERA_LENGTH, 4)
    .rotateX(-Math.PI / 2)
    .translate(0, 0, PRESENCE_CAMERA_LENGTH / 2);
  const camera = new THREE.Mesh(cameraGeometry, material);
  const body = new THREE.Group();
  body.add(walker, camera);
  const label = createLabelSprite(participantLabel(participantId));
  label.material.sizeAttenuation = false;
  label.scale.multiplyScalar(PRESENCE_LABEL_HEIGHT / label.scale.y);
  const group = new THREE.Group();
  group.add(body, label);
  return {
    presence: { ground: "", mode: "camera", position: [0, 0, 0], target: [0, 0, 1] },
    seeded: false,
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
    goalPosition: new THREE.Vector3(),
    goalTarget: new THREE.Vector3(),
    group,
    body,
    walker,
    camera,
    cameraGeometry,
    material,
    label,
  };
}

interface WalkState {
  /** Feet, in scene units. */
  position: THREE.Vector3;
  /** The character's facing (rotation about y; -z is ahead at 0). */
  yaw: number;
  vy: number;
  grounded: boolean;
  camYaw: number;
  /** The camera is still easing behind the character after a turn (walkCameraSettling). */
  camSettling: boolean;
  /** Camera elevation above the head, radians. */
  camPitch: number;
  /** Camera distance from the head, yards; 0 is first person. */
  camDistance: number;
  /** The distance the camera actually sits at, yards: `camDistance`, or closer while a wall is in the way. */
  camShown: number;
  lastMs: number;
  /** Held left/right mouse buttons (`PointerEvent.buttons`) and the last drag point. */
  drag: { buttons: number; x: number; y: number } | null;
  avatar: THREE.Group;
  /** The gold capsule: shown while the chosen monster loads, or for good without one. */
  capsule: THREE.Mesh;
  model: WalkAvatarModel | null;
  /** The body's turn from `yaw` toward a strafe (radians, + is left); eases toward its target. */
  bodyTurn: number;
}

// You, in walk mode: a gold player capsule (no facing cone; the camera shows the way).
function createAvatar(geometries: Record<MapMarkerKind | "cone", THREE.BufferGeometry>): THREE.Group {
  const material = new THREE.MeshStandardMaterial({ color: WALK_AVATAR_COLOR, emissive: WALK_AVATAR_EMISSIVE, roughness: 0.5 });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geometries.player, material));
  return group;
}

/** Seconds to cross-fade between a monster's idle, walk, run and in-air clips. */
const WALK_AVATAR_FADE_S = 0.2;
/** How fast the body turns into and out of a strafe (1/s; ~95% of the way in 0.25 s). */
const WALK_BODY_TURN_RATE = 12;

// A chosen monster in walk mode: its clone of the loaded model, and its clips.
interface WalkAvatarModel {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Record<WalkAvatarState, THREE.AnimationAction | null>;
  state: WalkAvatarState | null;
}

interface WalkAvatarTemplate {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
}

/** A creature keeps its own height in yards, within these (a chicken stays visible, a gryphon out of the camera). */
const WALK_AVATAR_MIN_YARDS = 1.5;
const WALK_AVATAR_MAX_YARDS = 3.5;

// Each creature's glTF, loaded once and cloned for every walk. Never disposed
// (like the dungeon meshes); a failed load is forgotten so it can be retried.
const walkAvatarTemplates = new Map<string, Promise<WalkAvatarTemplate>>();
function loadWalkAvatar(url: string): Promise<WalkAvatarTemplate> {
  let template = walkAvatarTemplates.get(url);
  if (!template) {
    template = gltfLoader().then((loader) => loader.loadAsync(url)).then((gltf) => {
      // Feet on the ground at the creature's height in yards (the avatar group's
      // PLAYER_GEOMETRY_HEIGHT is a MESH_PLAYER_HEIGHT_YARDS tall player), turned
      // to face -z (glTF models face +z).
      const height = new THREE.Box3().setFromObject(gltf.scene).max.y;
      const yards = Math.min(WALK_AVATAR_MAX_YARDS, Math.max(WALK_AVATAR_MIN_YARDS, height));
      if (height > 0) gltf.scene.scale.multiplyScalar((yards * PLAYER_GEOMETRY_HEIGHT) / (MESH_PLAYER_HEIGHT_YARDS * height));
      gltf.scene.rotation.y = Math.PI;
      return { scene: gltf.scene, clips: gltf.animations };
    });
    template.catch(() => walkAvatarTemplates.delete(url));
    walkAvatarTemplates.set(url, template);
  }
  return template;
}

// Keep the skinned source separate from the flattened static model cache. All
// visible Rookery Whelps share these assets but need their own skeleton pose.
const flappingWhelpTemplates = new Map<string, Promise<WalkAvatarTemplate>>();
function loadFlappingWhelp(url: string): Promise<WalkAvatarTemplate> {
  let template = flappingWhelpTemplates.get(url);
  if (!template) {
    template = gltfLoader().then((loader) => loader.loadAsync(url)).then((gltf) => ({ scene: gltf.scene, clips: gltf.animations }));
    template.catch(() => flappingWhelpTemplates.delete(url));
    flappingWhelpTemplates.set(url, template);
  }
  return template;
}

// Original game models retain their skinned base hierarchy. Animation packs are
// fetched separately after a visible unit has attached the base model.
const animatedGameModelTemplates = new Map<string, Promise<AnimatedGameModelTemplate>>();
const gameModelAnimationPacks = new Map<string, Promise<THREE.AnimationClip[]>>();

function loadAnimatedGameModel(url: string): Promise<AnimatedGameModelTemplate> {
  return cachedModelAsset(animatedGameModelTemplates, url, () =>
    gltfLoader().then((loader) => loader.loadAsync(url)).then((gltf) => ({
      scene: gltf.scene,
      clips: gltf.animations,
      box: standingModelBounds(gltf.scene, gltf.animations),
    })),
  );
}

function loadGameModelAnimationPack(url: string): Promise<THREE.AnimationClip[]> {
  return cachedModelAsset(gameModelAnimationPacks, url, () =>
    gltfLoader().then((loader) => loader.loadAsync(url)).then((gltf) => gltf.animations),
  );
}

function createWalkAvatarModel(template: WalkAvatarTemplate): WalkAvatarModel {
  const root = cloneSkinned(template.scene);
  // Geometry and materials are the template's: disposeAvatar leaves them be.
  root.traverse((child) => { child.userData.sharedAsset = true; });
  const mixer = new THREE.AnimationMixer(root);
  const clipFor = (names: readonly string[]) => names.map((name) => template.clips.find((clip) => clip.name === name)).find((clip) => clip) ?? null;
  const actions = {} as Record<WalkAvatarState, THREE.AnimationAction | null>;
  for (const state of Object.keys(WALK_AVATAR_CLIPS) as WalkAvatarState[]) {
    const clip = clipFor(WALK_AVATAR_CLIPS[state]);
    actions[state] = clip ? mixer.clipAction(clip) : null;
  }
  return { root, mixer, actions, state: null };
}

function playWalkAvatarState(model: WalkAvatarModel, state: WalkAvatarState) {
  if (model.state === state) return;
  const previous = model.state ? model.actions[model.state] : null;
  const next = model.actions[state];
  model.state = state;
  // States can share a clip (a blob runs with its walk).
  if (!next || next === previous) return;
  next.reset().setEffectiveWeight(1).fadeIn(WALK_AVATAR_FADE_S).play();
  previous?.fadeOut(WALK_AVATAR_FADE_S);
}

function createUnitGeometries(): Record<MapMarkerKind | "cone", THREE.BufferGeometry> {
  // Bodies stand on the ground plane; the cone sits in front of the body and
  // points along -z, which a rotation of `facing` about y turns to the unit's
  // heading (WoW facing is counter-clockwise from world north = artwork up).
  const player = new THREE.CapsuleGeometry(0.9, 1.2, 4, 12).translate(0, 1.5, 0);
  const hostile = new THREE.BoxGeometry(1.8, 1.8, 1.8).translate(0, 0.9, 0);
  const pet = new THREE.CylinderGeometry(0.6, 0.6, 1.2, 12).translate(0, 0.6, 0);
  const cone = new THREE.ConeGeometry(0.55, 1.3, 10).rotateX(-Math.PI / 2).translate(0, 0.6, -1.9);
  return { player, hostile, pet, cone };
}

/**
 * Imperative three.js scene for the Map panel's 3D view: the artwork as a
 * textured ground plane and units as primitives. Owned by MapView3D through a
 * ref; React never reconciles three objects. Renders on demand.
 */
export class MapScene3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(45, 1, ORBIT_NEAR, ORBIT_FAR);
  private readonly controls: OrbitControls;
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly geometries = createUnitGeometries();
  private readonly groundGroup = new THREE.Group();
  private alignmentOverlay = false;
  private readonly debugOverlayGroup = new THREE.Group();
  private debugOverlays: readonly MapDebugOverlay[] = [];
  private readonly unitsGroup = new THREE.Group();
  private readonly units = new Map<string, UnitObject>();
  private readonly textureLoader = new THREE.TextureLoader();
  // Unit miniatures by candidate-URL key: null while loading or after all candidates fail.
  private readonly bossMinis = new Map<string, BossMini | null>();
  // The real dungeon mesh while "3D map" is on; `dungeonMeshRequest` is the
  // load in flight (a later request or toggle-off abandons it).
  private dungeonMesh: DungeonMesh | null = null;
  private conservativeFloorPlacement = false;
  // On the flat artwork: the map-percent step of one yard along world x and
  // world y (setFlatYards), for walking there.
  private flatYards: { x: MapPoint; y: MapPoint } | null = null;
  private dungeonMeshRequest: { url: string; key: string } | null = null;
  private readonly meshLight = new THREE.HemisphereLight(0xfff4e0, 0x6b5a48, 1.2);
  private focus: MapSceneFocus | null = null;
  // Scene point of `focus` at its floor height while the mesh is on.
  private focusCentre: THREE.Vector3 | null = null;
  private readonly floorHeights = new FloorHeightCache((x, z, ceiling) => this.sampleFloor(x, z, ceiling));
  private readonly unitFloorHeights = new FloorHeightCache((x, z, ceiling) => this.sampleFloor(x, z, ceiling));
  private readonly floorRay = new THREE.Ray();
  private constraining = false;
  // Nameplates (drawUnitPlate) over the hovered unit, the selected unit, its
  // target, their target and pinned units; each redrawn when what it shows changes.
  private readonly plates = new Map<string, { sprite: THREE.Sprite; canvas: HTMLCanvasElement; key: string }>();
  private hoveredGuid: string | null = null;
  // A click on a unit (inspect it); held briefly so a double-click (zoom) cancels it.
  private onUnitClick: ((guid: string) => void) | null = null;
  private pointerDownAt: { x: number; y: number } | null = null;
  // A free-cam mouse drag, walk mode's left/right buttons; once it moves past
  // a click (or both buttons are down) it hides the cursor and looks around.
  private orbitDrag: { buttons: number; x: number; y: number; dragging: boolean } | null = null;
  // The free cam's pivot (controls.target) rides this far (scene units)
  // above the floor below it: Space/Z fly it up and down.
  private pivotLift = 0;
  // Shift is held: the free cam travels faster.
  private fastTravel = false;
  private unitClickTimer = 0;
  private groundKey = "";
  private aspect = 1;
  private viewport: MapViewport = FULL_MAP_VIEWPORT;
  // A re-framing easing the camera from `from` to `this.viewport`.
  private viewAnimation: { from: MapViewport; direction: THREE.Vector3; start: number; duration: number } | null = null;
  // The camera's viewport when the user's current gesture began.
  private gestureStart: MapViewport | null = null;
  private unitScale = 1;
  /** Scene units per world yard, when the active map is calibrated. */
  private worldUnitScale: number | null = null;
  private chipScale = 1;
  private frame = 0;
  private disposed = false;
  private readonly capture: { width: number; height: number } | null;
  // Boss minis still loading, and whether the caller still has asset data in flight (spell icons).
  private bossMinisLoading = 0;
  private externalPending = false;

  // --- Cinematic camera, "the Director" (chronicle-1079) ---
  // On while the mesh shows and the framing is the default one: every frame it
  // springs the camera toward a shot holding the boss and the group.
  private director: MapSceneDirector | null = null;
  // The user took the camera; a viewport request (Follow, encounter jump,
  // selection) hands it back.
  private directorPaused = false;
  // The unit the shot follows instead of the group (double-clicked, or a
  // unit frame's Follow); changes are reported through onFollowChange.
  private subject: string | null = null;
  private onFollowChange: (guid: string | null) => void = () => {};
  private get directorSubject(): string | null {
    return this.subject;
  }
  private set directorSubject(guid: string | null) {
    if (guid === this.subject) return;
    this.subject = guid;
    this.onFollowChange(guid);
  }
  // The springs are seeded and following; a re-engage while this is set is a
  // no-op, so the whole run's per-tick follow requests do not restart them.
  private directorRunning = false;
  // The first valid shot after the dungeon mesh loads should be visible immediately;
  // later Director changes keep their cinematic spring.
  private directorSnapPending = false;
  // Springs: the aim point, the distance and the elevation above the horizon.
  private readonly directorX: DampedValue = { value: 0, velocity: 0 };
  private readonly directorZ: DampedValue = { value: 0, velocity: 0 };
  private readonly directorDistance: DampedValue = { value: 0, velocity: 0 };
  private readonly directorElevation: DampedValue = { value: CINEMATIC_ELEVATION_DEG, velocity: 0 };
  // The goal the springs chase; it only moves when the fit leaves the dead zone.
  private readonly directorGoal = { x: 0, z: 0, distance: 0, seeded: false };
  private directorAt = 0;
  // Scratch for the Director's own maths; the effect layer owns `vector`.
  private readonly directorVector = new THREE.Vector3();
  private readonly directorFrom = new THREE.Vector3();
  private readonly directorTo = new THREE.Vector3();
  private readonly directorAim = new THREE.Vector3();
  private readonly directorEye = new THREE.Vector3();
  // Camera collision scratch, and the orbit distance the user wants (the
  // camera may sit closer while a wall is in the way) and the one last set.
  private readonly collisionEye = new THREE.Vector3();
  private readonly collisionPoint = new THREE.Vector3();
  private readonly collisionBefore = new THREE.Vector3();
  private readonly collisionFrom = new THREE.Vector3();
  private readonly collisionDirection = new THREE.Vector3();
  private orbitWantDistance: number | null = null;
  private orbitShownDistance: number | null = null;
  private collisionLastMs = 0;
  // Who the last frame held, for the straggler hysteresis.
  private readonly directorInFrame = new Set<string>();
  // The look-ahead (chronicle-1579): the recorded replay, the framing track
  // built from it off the frame loop, and what that track was built for.
  private followSource: MapSceneFollowSource | null = null;
  // The last finished build and what it was for; its track is null when
  // nobody (or the followed unit) was ever there to frame, which is cached
  // too, so an empty floor is not rebuilt every frame.
  private followTrack: FollowTrack | null = null;
  private followTrackFor: FollowTrackInputs | null = null;
  // The build in flight, a slice per timer tick so a long run never blocks a frame.
  private followBuild: { build: FollowTrackBuild; inputs: FollowTrackInputs; timer: ReturnType<typeof setTimeout> } | null = null;
  // Floors for the units the log gives no height (chronicle-1597), chosen up
  // front from the follow source's unit tracks, built off the frame loop like
  // the follow track; the last finished build, what it was for, and the build in flight.
  private floorTracks: FloorTracks | null = null;
  private floorTracksFor: FloorTrackInputs | null = null;
  private floorBuild: { build: FloorTrackBuild; inputs: FloorTrackInputs; timer: ReturnType<typeof setTimeout> } | null = null;
  // How far past the pan radius the Director left the camera: the user's
  // pan limit grows by this on handover (and only shrinks), so grabbing the
  // camera never snaps it back toward the focus in one step.
  private panSlack = 0;
  // Whether the replay was playing at the Director's last frame: a pause or
  // resume re-anchors the jump check rather than reading as a jump.
  private directorReplayPlaying = false;
  // The track where the group is, and the position and distance springs' goals (sampled ahead by their trails).
  private readonly followKey: FollowKey = { x: 0, z: 0, radius: 0, yaw: 0 };
  private readonly followLedKey: FollowKey = { x: 0, z: 0, radius: 0, yaw: 0 };
  private readonly followSizedKey: FollowKey = { x: 0, z: 0, radius: 0, yaw: 0 };
  private readonly followYawKey: FollowKey = { x: 0, z: 0, radius: 0, yaw: 0 };
  // The replay time the Director last framed, and when, to spot a jump.
  private directorReplayMs: number | null = null;
  private directorReplayAt = 0;
  // Until when a replay jump cuts instead of gliding (a jump the user asked for).
  private directorCutUntil = 0;
  // Line-of-sight hysteresis, so the shot cannot flip frame to frame.
  private readonly shotHold = createShotHold();
  // The last line-of-sight answer, and when it may be asked again (FOLLOW_SHOT_CHECK_MS).
  private shotRaw: ShotAnswer | null = null;
  private shotCheckAt = 0;
  // A wall pulled the steep camera in close: the next answer that is not steep replaces the held one.
  private shotRelease = false;
  // The last answer that was not steep: a release falls back to it when the answer is steep.
  private shotShallow: ShotAnswer | null = null;
  // The camera's actual target for the steep check (clearShot), and scratch vectors for it.
  private readonly shotPose = { x: 0, z: 0, floor: 0 };
  private readonly directorPoseAim = new THREE.Vector3();
  private readonly directorPoseEye = new THREE.Vector3();
  // The framed units the line-of-sight answer keeps in sight (sightPicks), at player height.
  private readonly sightFramed: string[] = [];
  private readonly sightPicked: number[] = [];
  private readonly sightTargets: THREE.Vector3[] = [];
  private readonly sightBoss: boolean[] = [];
  private sightCount = 0;
  // The glide across a replay jump, from the pose the camera had.
  // The yaw turns on its own clock, `turn` ms, when a big turn needs longer than the move.
  private directorGlide: { start: number; duration: number; turn: number } | null = null;
  private readonly glideFrom: GlidePose = { x: 0, z: 0, distance: 0, elevationDeg: 0 };
  private readonly glideTo: GlidePose = { x: 0, z: 0, distance: 0, elevationDeg: 0 };
  private readonly glidePose: GlidePose = { x: 0, z: 0, distance: 0, elevationDeg: 0 };
  // The yaw the Director shoots from while it follows a track (chronicle-1724),
  // unwrapped; without a track it keeps the camera's yaw.
  private readonly directorYaw: DampedValue = { value: 0, velocity: 0 };
  // The Director's collision: the distance it wants (the collision ray's
  // length), what the last ray allowed, and the eased reach between them.
  private directorWant: number | null = null;
  private directorAllowed: number | null = null;
  private readonly directorReach: DampedValue = { value: 0, velocity: 0 };
  // Refilled per frame so the Director allocates nothing while it runs.
  private readonly directorUnits: DirectorUnit[] = [];
  // A double-click easing the camera to the point (and distance) clicked.
  private cameraMove: {
    from: THREE.Vector3;
    to: THREE.Vector3;
    fromDistance: number;
    toDistance: number;
    direction: THREE.Vector3;
    start: number;
  } | null = null;

  // Effects layer: pooled primitives, re-derived from the effect clock on
  // every rendered frame. Nothing here is allocated per frame.
  private effects: MapScene3DEffects | null = null;
  private clock = { ms: 0, at: 0, playing: false, speed: 1 };
  // The effect clock's time at the last updateEffects, for the bars' heal chunk.
  private effectCursorMs = 0;
  private readonly activeEffects: ActiveEffect[] = [];
  private readonly activeRadialEffects: ActiveRadialEffect[] = [];
  private readonly activeDeepBreaths: ActiveDeepBreath[] = [];
  // The server path being drawn, fixed when it starts: Onyxia keeps flying and
  // turning afterwards, but the ground-target sequence stays in room space.
  private deepBreathPathLock: { primarySpellId: number; startMs: number } | null = null;
  private readonly deepBreathAreaPositions: THREE.Vector3[] = [];
  private readonly deepBreathAreas: THREE.InstancedMesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly deepBreathLine: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly deepBreathPoints: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly effectOptions: DeriveEffectsOptions = { ...DEFAULT_EFFECT_OPTIONS };
  private readonly visibleUnits = { has: (guid: string) => this.units.has(guid) };
  private readonly effectColors = new Map<string, THREE.Color>();
  private readonly wobbling: UnitObject[] = [];
  private readonly lunging: UnitObject[] = [];
  private readonly beamPositions = new Float32Array(MAX_EFFECT_PRIMITIVES * 6);
  private readonly beamColors = new Float32Array(MAX_EFFECT_PRIMITIVES * 6);
  private readonly beams: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly rings: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly radialSpheres: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly radialRings: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly bolts: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly slashes: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  // Background, fill, heal chunk and absorb quads per bar.
  private readonly bars: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly matrix = new THREE.Matrix4();
  private readonly color = new THREE.Color();
  private readonly vector = new THREE.Vector3();
  private readonly vectorB = new THREE.Vector3();
  private readonly vectorC = new THREE.Vector3();
  private readonly scaleVector = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  // Index into activeEffects of each pooled primitive, for hover picking.
  private readonly beamEffects = new Int16Array(MAX_EFFECT_PRIMITIVES);
  private readonly boltEffects = new Int16Array(MAX_EFFECT_PRIMITIVES);
  private readonly slashEffects = new Int16Array(MAX_EFFECT_PRIMITIVES);
  private readonly ringEffects = new Int16Array(MAX_EFFECT_PRIMITIVES);
  private pointerInside = false;
  // The window the map lives in: a popped-out panel has its own.
  private readonly keyWindow: Window;
  private readonly heldActions = new Set<MapControlAction>();
  private mobileInput: MobileMapInput = IDLE_MOBILE_MAP_INPUT;
  private walkCaptureActive = false;
  private walkCaptureElapsedMs: number | null = null;
  private walk: WalkState | null = null;
  private walkAvatarId = CAPSULE_AVATAR;
  private adStrafe = DEFAULT_AD_STRAFE;
  private readonly tokenTextures = new UnitTokenTextures(() => this.requestRender());
  // The raid plan drawn on the floor (see plan/), and the drawing input while a tool is active.
  private readonly planLayer = new PlanLayer(this.tokenTextures);
  private planItems: readonly PlanItem[] = [];
  private planSelected: string | null = null;
  private planSurface: PlanSurface | null = null;
  private planInput: PlanInput | null = null;
  private planPointer: number | null = null;
  // A flat plane (radius 1) lying on the ground, shared by every token part.
  private readonly tokenPlane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private readonly columnBox = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  // An open cylinder (radius 1, height 1) hanging below y = 0: a disc's edge.
  private readonly tokenEdge = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, -0.5, 0);
  // A boss's crystal while it has no model (radius 1), its tip at y = 0.
  private readonly bossSpire = new THREE.LatheGeometry(BOSS_SPIRE.profile.map(([x, y]) => new THREE.Vector2(x, y)), BOSS_SPIRE.sides);
  private roles: MapUnitRoles = { selected: null, target: null, targetsTarget: null, pinned: new Set() };
  private readonly unitCasts = new Map<string, UnitCast>();
  private readonly lastHitTargets = new Map<string, string>();
  // Enemies on the map without a logged facing.
  private readonly hitFacingSources = {
    has: (guid: string) => {
      const object = this.units.get(guid);
      return object !== undefined && object.kind === "hostile" && !object.loggedFacing;
    },
  };
  private readonly targetLines: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  // Owner lines (guardian -> owner), one segment each, rewritten every frame.
  private readonly ownerLinePositions = new Float32Array(MAX_OWNER_LINES * 6);
  private readonly ownerLineColors = new Float32Array(MAX_OWNER_LINES * 6);
  private readonly ownerLines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  // Movement trails, every unit's segments in one buffer; colours carry alpha for the fade.
  private readonly trailPositions = new Float32Array(MAX_TRAIL_SEGMENTS * 6);
  private readonly trailColors = new Float32Array(MAX_TRAIL_SEGMENTS * 8);
  private readonly trailLines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private tokenAt = 0;
  private onPresence: ((presence: LiveMapPresence | null) => void) | null = null;
  private lastPresence: { json: string; at: number } | null = null;
  private presenceTimer = 0;
  private readonly remotePresences = new Map<string, RemotePresence>();
  private presenceAt = 0;
  private onWalkChange: (walking: boolean) => void = () => {};
  private readonly walkHead = new THREE.Vector3();
  private keyMoveLastMs = 0;
  private hoveredEffectKey = "";
  private readonly onEffectHover: (hover: MapScene3DEffectHover | null) => void;
  private readonly combatText: CombatText[] = [];
  private readonly combatSprites: THREE.Sprite[] = [];
  private readonly labelTextures = new Map<string, { texture: THREE.CanvasTexture; aspect: number }>();
  private readonly castIcons: CastIcon[] = [];
  private readonly castSprites: THREE.Sprite[] = [];
  // Progress outlines and go flashes, one per icon sprite.
  private readonly castArcs: THREE.Sprite[] = [];
  // "Interrupted" labels, one per icon sprite.
  private readonly castLabels: THREE.Sprite[] = [];
  // Outline textures by step (index CAST_ARC_STEPS is the full ring), made on
  // first use; cut outlines (grey, red tick) likewise.
  private readonly arcTextures: (THREE.CanvasTexture | undefined)[] = [];
  private readonly cutArcTextures: (THREE.CanvasTexture | undefined)[] = [];
  // Index into castIcons of each shown icon sprite, for hover picking.
  private readonly castSpriteIcons = new Int16Array(MAX_CAST_ICONS);
  // Top of each caster's icons (unscaled height), for text and the hover label.
  private readonly castIconTops = new Map<string, number>();
  private readonly castIconCast = { caster: "", spellId: 0, spellName: "", phase: "casting" as CastIcon["phase"] };
  // Icon textures by URL, in least-recently-used order; a number is the time a load failed.
  private readonly iconTextures = new Map<string, THREE.Texture | "loading" | number>();

  private readonly container: HTMLElement;
  private readonly onContextLost: () => void;
  private readonly onUserViewport: (viewport: MapViewport) => void;
  private readonly onDungeonMesh: (state: DungeonMeshState) => void;
  private readonly onCompassYaw: (yaw: number) => void;
  private lastCompassYaw = Number.NaN;

  constructor(
    container: HTMLElement,
    onContextLost: () => void,
    onEffectHover: (hover: MapScene3DEffectHover | null) => void = () => {},
    onUserViewport: (viewport: MapViewport) => void = () => {},
    onDungeonMesh: (state: DungeonMeshState) => void = () => {},
    onCompassYaw: (yaw: number) => void = () => {},
    options: MapScene3DOptions = {},
  ) {
    this.capture = options.capture ?? null;
    this.container = container;
    this.keyWindow = container.ownerDocument.defaultView ?? window;
    this.onContextLost = onContextLost;
    this.onEffectHover = onEffectHover;
    this.onUserViewport = onUserViewport;
    this.onDungeonMesh = onDungeonMesh;
    this.onCompassYaw = onCompassYaw;
    // Throws when WebGL is unavailable; the caller falls back to 2D.
    // A capture scene keeps its drawing buffer so the video encoder can read
    // each frame, and renders at exactly the output size.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: this.capture !== null });
    this.renderer.setPixelRatio(this.capture ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x11100d);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.cursor = MAP_CURSOR;
    this.renderer.domElement.addEventListener("webglcontextlost", this.handleContextLost);
    container.appendChild(this.renderer.domElement);
    if (this.capture) {
      // Not interactive: no pointer, keys or orbit controls.
      this.renderer.domElement.style.pointerEvents = "none";
    } else {
      this.renderer.domElement.addEventListener("pointermove", this.handlePointerMove);
      this.renderer.domElement.addEventListener("pointerleave", this.handlePointerLeave);
      this.renderer.domElement.addEventListener("dblclick", this.handleDoubleClick);
      this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
      this.renderer.domElement.addEventListener("pointerup", this.handlePointerUp);
      this.renderer.domElement.addEventListener("pointercancel", this.handlePointerLoss);
      this.renderer.domElement.addEventListener("lostpointercapture", this.handlePointerLoss);
      this.renderer.domElement.addEventListener("wheel", this.handleWheel, { passive: false });
      this.renderer.domElement.addEventListener("contextmenu", this.handleWalkContextMenu);
      // Capture, so walk mode's Esc is handled before the page's own Esc (focus mode) sees it.
      this.keyWindow.addEventListener("keydown", this.handleKeyDown, { capture: true });
      this.keyWindow.addEventListener("keyup", this.handleKeyUp);
      this.keyWindow.addEventListener("blur", this.releaseKeys);
    }

    this.textureLoader.setCrossOrigin("anonymous");
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(-30, 80, 40);
    this.scene.add(sun);
    // Lifts the cave's albedo textures (roughness 1, no vertex colour) while the mesh is on.
    this.meshLight.visible = false;
    this.scene.add(this.meshLight);
    this.scene.add(this.groundGroup, this.debugOverlayGroup, this.unitsGroup, this.planLayer.group);

    const beamGeometry = new THREE.BufferGeometry();
    beamGeometry.setAttribute("position", new THREE.BufferAttribute(this.beamPositions, 3).setUsage(THREE.DynamicDrawUsage));
    beamGeometry.setAttribute("color", new THREE.BufferAttribute(this.beamColors, 3).setUsage(THREE.DynamicDrawUsage));
    beamGeometry.setDrawRange(0, 0);
    this.beams = new THREE.LineSegments(beamGeometry, new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.beams.frustumCulled = false;
    const ownerGeometry = new THREE.BufferGeometry();
    ownerGeometry.setAttribute("position", new THREE.BufferAttribute(this.ownerLinePositions, 3).setUsage(THREE.DynamicDrawUsage));
    ownerGeometry.setAttribute("color", new THREE.BufferAttribute(this.ownerLineColors, 3).setUsage(THREE.DynamicDrawUsage));
    ownerGeometry.setDrawRange(0, 0);
    this.ownerLines = new THREE.LineSegments(ownerGeometry, new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: OWNER_LINE.opacity,
      depthWrite: false,
    }));
    this.ownerLines.frustumCulled = false;
    this.scene.add(this.ownerLines);
    const trailGeometry = new THREE.BufferGeometry();
    trailGeometry.setAttribute("position", new THREE.BufferAttribute(this.trailPositions, 3).setUsage(THREE.DynamicDrawUsage));
    trailGeometry.setAttribute("color", new THREE.BufferAttribute(this.trailColors, 4).setUsage(THREE.DynamicDrawUsage));
    trailGeometry.setDrawRange(0, 0);
    this.trailLines = new THREE.LineSegments(trailGeometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
    this.trailLines.frustumCulled = false;
    this.scene.add(this.trailLines);
    const glow = () => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.rings = this.createPool(new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2), glow(), MAX_EFFECT_PRIMITIVES);
    this.radialSpheres = this.createPool(
      new THREE.SphereGeometry(1, 32, 16),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      MAX_RADIAL_EFFECTS,
    );
    this.radialSpheres.renderOrder = 2;
    this.radialRings = this.createPool(new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2), glow(), MAX_RADIAL_EFFECTS);
    this.radialRings.frustumCulled = false;
    this.radialRings.renderOrder = 2;
    // Spell bolts: unit boxes stretched along the source -> target segment.
    this.bolts = this.createPool(new THREE.BoxGeometry(1, 1, 1), glow(), MAX_EFFECT_PRIMITIVES);
    // Melee slashes: a third of a ring, centred on +x before rotation.
    this.slashes = this.createPool(
      new THREE.RingGeometry(0.75, 1, 16, 1, -Math.PI / 3, (Math.PI * 2) / 3).rotateX(-Math.PI / 2),
      glow(),
      MAX_EFFECT_PRIMITIVES,
    );
    this.deepBreathAreas = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xff6a00,
        transparent: true,
        opacity: DEEP_BREATH_AREA_OPACITY,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      MAX_DEEP_BREATH_POINTS,
    );
    this.deepBreathAreas.count = 0;
    this.deepBreathAreas.visible = false;
    this.deepBreathAreas.frustumCulled = false;
    this.deepBreathAreas.renderOrder = 1;
    this.deepBreathAreas.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.deepBreathLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: 0xff6a00,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.deepBreathLine.visible = false;
    this.deepBreathLine.frustumCulled = false;
    this.deepBreathLine.renderOrder = 2;
    this.deepBreathPoints = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({
        color: 0xffa040,
        size: DEEP_BREATH_POINT_SIZE_PX,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.deepBreathPoints.visible = false;
    this.deepBreathPoints.frustumCulled = false;
    this.deepBreathPoints.renderOrder = 3;
    // Health bars: camera-facing quads drawn over everything, in instance order.
    this.bars = this.createPool(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92, depthTest: false, depthWrite: false }),
      BAR_POOL_SIZE,
    );
    this.bars.renderOrder = 9;
    this.scene.add(
      this.beams,
      this.rings,
      this.radialSpheres,
      this.radialRings,
      this.bolts,
      this.slashes,
      this.deepBreathAreas,
      this.deepBreathLine,
      this.deepBreathPoints,
      this.bars,
    );
    for (let index = 0; index < MAX_COMBAT_TEXT; index++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
      sprite.center.set(0.5, 0);
      sprite.renderOrder = 10;
      sprite.visible = false;
      this.combatSprites.push(sprite);
      this.scene.add(sprite);
    }
    for (let index = 0; index < MAX_CAST_ICONS; index++) {
      const sprite = new THREE.Sprite(createIconMaterial());
      sprite.renderOrder = 11;
      sprite.visible = false;
      this.castSprites.push(sprite);
      const arc = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, depthWrite: false, transparent: true }));
      arc.renderOrder = 12;
      arc.visible = false;
      this.castArcs.push(arc);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
      label.center.set(0.5, 0);
      label.renderOrder = 12;
      label.visible = false;
      this.castLabels.push(label);
      this.scene.add(sprite, arc, label);
    }

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.maxPolarAngle = TILES_MAX_POLAR;
    this.controls.minDistance = 1;
    this.controls.maxDistance = TILES_MAX_DISTANCE;
    // The free cam's left/right drags, keys and wheel are our own, walk
    // mode's (chronicle-1514); OrbitControls keeps touch and the middle-drag
    // pan. No inertia, except on the mobile layout (setMobileInput).
    this.controls.enableDamping = false;
    this.controls.dampingFactor = MOBILE_ORBIT_DAMPING;
    this.controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: null };
    this.controls.rotateSpeed = ORBIT_ROTATE_SPEED;
    this.controls.zoomSpeed = ORBIT_ZOOM_SPEED;
    this.controls.panSpeed = ORBIT_PAN_SPEED;
    this.controls.addEventListener("change", this.handleControlsChange);
    this.controls.addEventListener("start", this.handleControlsStart);
    this.controls.addEventListener("end", this.handleControlsEnd);
    if (this.capture) {
      this.controls.enabled = false;
      this.controls.enableDamping = false;
    }

    this.resizeObserver = new ResizeObserver(this.resize);
    this.resizeObserver.observe(container);
    this.resize();
    this.resetCamera(false);
  }

  setGround(ground: MapSceneGround) {
    const { canvas, overlays, iconBaseUrl } = ground;
    const rendered = "source" in canvas;
    const key = `${ground.positionOnly ?? false}|${iconBaseUrl}|${canvas.width}x${canvas.height}|${rendered ? canvas.path : canvas.tiles.map((tile) => tile.fileDataID).join(",")}|${overlays?.map((overlay) => overlay.id).join(",") ?? ""}`;
    if (key === this.groundKey) return;
    const aspectChanged = this.groundKey === "" || canvas.height / canvas.width !== this.aspect;
    this.groundKey = key;
    this.aspect = canvas.height / canvas.width;
    this.clearGround();

    const depth = GROUND_WIDTH * this.aspect;
    const backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(GROUND_WIDTH, depth).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: ground.positionOnly ? 0x151a20 : 0x11100d }),
    );
    backdrop.position.y = -0.02;
    this.groundGroup.add(backdrop);
    if (ground.positionOnly) {
      // Decorative flat grid only. It deliberately has no yard markings.
      for (let i = 0; i <= 20; i++) {
        for (const vertical of [false, true]) {
          const line = new THREE.Mesh(
            new THREE.PlaneGeometry(vertical ? 0.025 : GROUND_WIDTH, vertical ? depth : 0.025).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: 0x30363d }),
          );
          line.position.set(vertical ? (i / 20 - 0.5) * GROUND_WIDTH : 0, -0.01, vertical ? 0 : (i / 20 - 0.5) * depth);
          this.groundGroup.add(line);
        }
      }
    }


    // Same fractions as tilePlacement / overlayTilePlacement in mapGallery.
    const addTile = (path: string, left: number, top: number, width: number, height: number, y: number) => {
      // The 2D view clips tiles that overhang the canvas; crop them the same way.
      const croppedWidth = Math.min(width, 1 - left);
      const croppedHeight = Math.min(height, 1 - top);
      if (croppedWidth <= 0 || croppedHeight <= 0) return;
      const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(croppedWidth * GROUND_WIDTH, croppedHeight * depth).rotateX(-Math.PI / 2),
        material,
      );
      mesh.position.set(
        (left + croppedWidth / 2 - 0.5) * GROUND_WIDTH,
        y,
        (top + croppedHeight / 2 - 0.5) * depth,
      );
      // The ground draws first (base tiles, then overlays): sorted by distance
      // like the tokens, a tile nearer the camera would paint over their faces.
      mesh.renderOrder = y > 0 ? -1 : -2;
      // Hidden until textured so pending or failed tiles show the backdrop.
      mesh.visible = false;
      this.groundGroup.add(mesh);
      this.textureLoader.load(mapAssetUrl(iconBaseUrl, path), (texture) => {
        if (this.disposed || mesh.parent !== this.groundGroup) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.repeat.set(croppedWidth / width, croppedHeight / height);
        texture.offset.set(0, 1 - croppedHeight / height);
        material.map = texture;
        material.needsUpdate = true;
        mesh.visible = true;
        this.requestRender();
      });
    };

    if (rendered) {
      // A rendered instance map is one image covering the whole canvas.
      addTile(canvas.path, 0, 0, 1, 1, 0);
    } else {
      for (const tile of canvas.tiles) {
        addTile(
          tile.path,
          tile.column * canvas.tileWidth / canvas.width,
          tile.row * canvas.tileHeight / canvas.height,
          canvas.tileWidth / canvas.width,
          canvas.tileHeight / canvas.height,
          0,
        );
      }
      const layer = canvas as WowMapLayer;
      for (const overlay of overlays ?? []) {
        for (const tile of overlay.tiles) {
          addTile(
            tile.path,
            (overlay.offsetX + tile.column * 256) / layer.width,
            (overlay.offsetY + tile.row * 256) / layer.height,
            256 / layer.width,
            256 / layer.height,
            0.01,
          );
        }
      }
    }
    if (aspectChanged) {
      this.setViewport(this.viewport);
      // The plan's world <-> scene transform uses the aspect.
      this.updatePlanSurface();
    }
    this.requestRender();
  }

  /** Keeps the camera and DOM artwork on the same exact top-down projection. */
  setAlignmentOverlay(enabled: boolean) {
    if (enabled === this.alignmentOverlay) return;
    this.alignmentOverlay = enabled;
    this.controls.enableRotate = !enabled;
    // Looking straight down makes the normal +Y up vector degenerate. In
    // alignment mode artwork top is scene -Z, so use that as screen up.
    this.camera.up.set(0, enabled ? 0 : 1, enabled ? -1 : 0);
    if (enabled) this.resetCamera(true);
    else if (this.director && this.dungeonMesh) this.engageDirector(true);
    else this.resetCamera(false);
  }

  setUnits(units: MapScene3DUnit[]) {
    this.ensureFloorTracks();
    const seen = new Set<string>();
    for (const unit of units) {
      seen.add(unit.guid);
      let object = this.units.get(unit.guid);
      const calloutKey = unit.callout ? `${unit.callout.title}|${unit.callout.subtitle}|${unit.callout.marker}` : "";
      if (object && (object.kind !== unit.kind || object.miniatureUrl !== unit.miniatureUrl || object.animationUrl !== unit.animationUrl || object.gameModel !== Boolean(unit.gameModel) || object.mapScale !== (unit.mapScale ?? 1) || object.worldHeight !== unit.worldHeight || object.calloutKey !== calloutKey || object.flapWings !== Boolean(unit.flapWings))) {
        this.removeUnit(unit.guid);
        object = undefined;
      }
      if (!object) object = this.addUnit(unit);
      object.name = unit.name;
      object.health = unit.health;
      object.bar = Boolean(unit.bar);
      object.worldX = unit.worldX;
      object.worldY = unit.worldY;
      object.loggedZ = unit.z;
      object.sampleMs = unit.atMs;
      object.locomotion = unit.locomotion ?? "Stand";
      object.healthFraction = unit.healthFraction ?? null;
      object.powerLevel = unit.power ?? null;
      object.owner = unit.owner;
      object.trail = unit.trail && unit.trail.length > 1 ? unit.trail : null;
      object.muted = unit.muted;
      if (object.color !== unit.color || object.icon !== (unit.icon ?? null)) {
        object.color = unit.color;
        object.icon = unit.icon ?? null;
        this.applyTokenFace(object);
      }
      const { x, z } = mapPointToScene(unit.point, this.aspect, GROUND_WIDTH);
      this.placeUnit(unit.guid, object, x, z);
      object.loggedFacing = unit.facing !== undefined;
      const dispel = object.dead ? null : unit.dispel ?? null;
      object.token.debuff.visible = dispel !== null;
      if (dispel) object.token.debuff.material.color.set(DISPEL_COLORS[dispel]);
      // Without a logged facing an enemy keeps facing whoever it last hit (updateTokens).
      this.applyFacing(object, unit.facing ?? (unit.kind === "hostile" ? object.hitFacing : undefined));
      object.group.scale.setScalar(this.scaleOf(object));
      this.layoutDrop(object);
      const opacity = unit.muted ? MUTED_OPACITY : 1;
      for (const material of object.bodyMaterials) {
        material.opacity = opacity;
        material.depthWrite = !unit.muted && object.mini;
      }
      object.coneMaterial.opacity = opacity;
      object.token.shadow.material.opacity = opacity;
      object.token.edge.material.opacity = opacity;
      if (object.token.chip) object.token.chip.material.opacity = opacity;
      setBodyColor(object);
    }
    for (const guid of [...this.units.keys()]) {
      if (!seen.has(guid)) this.removeUnit(guid);
    }
    this.updatePlates();
    this.requestRender();
  }

  /** Sets the combat events to draw, or turns effects off with `null`. */
  setEffects(effects: MapScene3DEffects | null) {
    this.effects = effects?.fx ? effects : null;
    if (this.effects) Object.assign(this.effectOptions, this.effects.options, { visibleGuids: this.visibleUnits });
    this.effectColors.clear();
    this.requestRender();
  }

  /** Persistent map diagnostics, independent of replay combat effects. */
  setDebugOverlays(overlays: readonly MapDebugOverlay[]) {
    this.debugOverlays = overlays;
    this.rebuildDebugOverlays();
    this.requestRender();
  }

  private clearDebugOverlays() {
    for (const child of [...this.debugOverlayGroup.children]) {
      this.debugOverlayGroup.remove(child);
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) for (const material of mesh.material) material.dispose();
      else mesh.material?.dispose();
    }
  }

  private rebuildDebugOverlays() {
    this.clearDebugOverlays();
    const dungeon = this.dungeonMesh;
    if (!dungeon) return;
    for (const overlay of this.debugOverlays) {
      if (overlay.kind !== "path") continue;
      const projected = projectMapDebugPoints(overlay.points, overlay.mapId, dungeon.bounds, this.aspect, GROUND_WIDTH);
      if (projected.length < 2) continue;
      // Independently height-probe short strips along every polyline segment so
      // non-straight server paths follow both their exact centerline and the mesh.
      let stripIndex = 0;
      for (let pointIndex = 1; pointIndex < projected.length; pointIndex++) {
        const from = projected[pointIndex - 1];
        const to = projected[pointIndex];
        const dx = to.x - from.x;
        const dz = to.z - from.z;
        const length = Math.hypot(dx, dz);
        if (length <= 1e-4) continue;
        const directionX = dx / length;
        const directionZ = dz / length;
        const stripCount = Math.max(1, Math.ceil(length / (DEBUG_PATH_SEGMENT_YARDS * dungeon.scale)));
        const stripLength = length / stripCount;
        const yaw = Math.atan2(-directionX, -directionZ);
        for (let index = 0; index < stripCount; index++, stripIndex++) {
          const distance = stripLength * (index + 0.5);
          const x = from.x + directionX * distance;
          const z = from.z + directionZ * distance;
          const floor = this.floorHeights.heightAt(`debug-overlay-${overlay.id}-${stripIndex}`, x, z);
          const material = new THREE.MeshBasicMaterial({
            color: overlay.color,
            transparent: true,
            opacity: overlay.opacity,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          const path = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
          path.position.set(x, floor + DEEP_BREATH_GROUND_LIFT * dungeon.scale, z);
          path.rotation.y = yaw;
          path.scale.set(overlay.widthYards * dungeon.scale, 1, stripLength * 1.05);
          path.renderOrder = 2;
          path.userData.debugOverlayId = overlay.id;
          this.debugOverlayGroup.add(path);
        }
      }
    }
  }

  /**
   * Anchors the effect clock on a replay tick. While playing, frames run
   * ahead of the last tick at `speed` (up to MAX_EXTRAPOLATE_MS) so short
   * effects animate smoothly between the coarse ticks.
   */
  setEffectClock(cursorMs: number, playing: boolean, speed: number) {
    this.clock.ms = cursorMs;
    this.clock.at = performance.now();
    this.clock.playing = playing;
    this.clock.speed = speed;
    this.requestRender();
  }

  /**
   * Swaps the tiles for the real dungeon mesh (`request`), loading it on first
   * use, or back to the tiles with `null`. Reports loading / ready / failed
   * through `onDungeonMesh`; a failed load leaves the tiles showing.
   */
  setDungeonMesh(request: DungeonMeshRequest | null) {
    const current = this.dungeonMesh?.requestKey ?? this.dungeonMeshRequest?.key ?? null;
    const key = request ? JSON.stringify(request) : null;
    const strictSupport = request?.strictFloorSupport === true;
    const strictChanged = this.conservativeFloorPlacement !== strictSupport;
    this.conservativeFloorPlacement = strictSupport;
    if (key === current && !strictChanged) return;
    this.dungeonMeshRequest = null;
    this.directorRunning = false;
    this.directorSubject = null;
    if (this.dungeonMesh) {
      // The parsed mesh is shared with other scenes (see parsedDungeonMesh): just let go of this copy.
      this.scene.remove(this.dungeonMesh.group);
      this.dungeonMesh = null;
    }
    if (!request) {
      this.applyGroundMode();
      this.viewAnimation = null;
      this.placeCamera(this.viewport, ANGLED_OFFSET.clone().normalize());
      return;
    }
    const pending = { url: request.url, key: key! };
    this.dungeonMeshRequest = pending;
    if (strictSupport) for (const [guid, object] of this.units) this.placeUnit(guid, object, object.base.x, object.base.z);
    this.onDungeonMesh("loading");
    void this.loadDungeonMesh(request).then((mesh) => {
      if (this.disposed || this.dungeonMeshRequest !== pending) return;
      this.dungeonMeshRequest = null;
      if (!mesh) {
        this.onDungeonMesh("failed");
        return;
      }
      this.dungeonMesh = mesh;
      this.scene.add(mesh.group);
      this.applyGroundMode();
      this.viewAnimation = null;
      this.placeCamera(this.viewport, (this.alignmentOverlay ? TOP_DOWN_OFFSET : MESH_ANGLED_OFFSET).clone().normalize());
      // Start on the first valid cinematic shot immediately. The mesh already
      // had an asynchronous load; making the camera spend another few seconds
      // springing in from the overview makes the replay feel unnecessarily slow.
      this.directorRunning = false;
      if (this.director && !this.alignmentOverlay) this.engageDirector(true);
      this.onDungeonMesh("ready");
    });
  }

  /**
   * The fight the mesh camera stays on (null for the whole map): zoom is
   * capped at a multiple of its Fit distance and panning at
   * MESH_PAN_RADIUS_YARDS from its centre. Ignored while the tiles show.
   */
  setFocus(focus: MapSceneFocus | null) {
    this.focus = focus;
    this.updateCameraLimits();
  }

  /**
   * Turns the cinematic camera on (the default framing) or off (the user
   * pinned a viewport). It only drives the camera while the dungeon mesh
   * shows; the tiles keep the viewport framing either way.
   */
  setDirector(director: MapSceneDirector | null) {
    this.director = director;
    if (!director || this.alignmentOverlay) {
      this.directorRunning = false;
      this.directorSnapPending = false;
      return;
    }
    this.engageDirector();
    this.requestRender();
  }

  /** Cuts the Director straight to its next shot (the replay jumped), instead of springing there from the old one. */
  cutDirector() {
    if (!this.director) return;
    // A replay jump that lands a frame or two later still cuts, not glides.
    this.directorCutUntil = performance.now() + DIRECTOR_CUT_WINDOW_MS;
    this.directorGoal.seeded = false;
    this.directorInFrame.clear();
    this.engageDirector(true);
    this.requestRender();
  }

  // Hands the camera back to the Director, springing from wherever it is now.
  // The first shot after an asynchronous mesh load can opt to snap into place.
  // Already following: nothing to seed, or the springs would stutter.
  private engageDirector(snap = false) {
    this.directorPaused = false;
    this.cameraMove = null;
    if (snap) this.directorSnapPending = true;
    if (this.directorRunning) return;
    this.directorRunning = true;
    this.directorGoal.seeded = false;
    this.directorInFrame.clear();
    this.directorAt = 0;
    const { target } = this.controls;
    this.directorX.value = target.x;
    this.directorZ.value = target.z;
    this.directorX.velocity = 0;
    this.directorZ.velocity = 0;
    this.directorDistance.value = this.camera.position.distanceTo(target);
    this.directorDistance.velocity = 0;
    this.directorElevation.value = this.cameraElevationDeg();
    this.directorElevation.velocity = 0;
    this.directorYaw.value = this.cameraYaw();
    this.directorYaw.velocity = 0;
    this.directorReach.value = this.directorDistance.value;
    this.directorReach.velocity = 0;
    this.directorWant = null;
    this.directorAllowed = null;
    this.directorReplayMs = null;
    this.directorGlide = null;
    Object.assign(this.shotHold, createShotHold());
    this.shotRaw = null;
    this.shotRelease = false;
    this.shotShallow = null;
  }

  /**
   * The recorded replay the Director looks ahead in (null: it frames each
   * frame as it comes). The framing track is built from it off the frame loop.
   */
  setFollowSource(source: MapSceneFollowSource | null) {
    if (source === this.followSource) return;
    this.followSource = source;
    this.ensureFloorTracks();
    this.requestRender();
  }

  // The replay time the effects show at `now` (the effect clock, run ahead while playing).
  private replayNow(now: number): number {
    const { clock } = this;
    return clock.playing ? clock.ms + Math.min(now - clock.at, MAX_EXTRAPOLATE_MS) * clock.speed : clock.ms;
  }

  // The framing track for the current source and followed unit, or null
  // while none fits (or the last build found nobody to frame: the per-frame
  // path then frames). A missing track is built in slices off the frame loop;
  // one for another speed, or one the data has grown past, still serves until
  // its replacement is ready. Growth only rebuilds once the replay nears the
  // old track's end, so a streaming result does not rebuild on every chunk.
  private currentFollowTrack(replayMs: number): FollowTrack | null {
    const mesh = this.dungeonMesh;
    const source = this.followSource;
    if (!mesh || !source) return null;
    const subject = this.directorSubject;
    const speed = Math.max(1, this.clock.speed);
    const built = this.followTrackFor;
    const fits = this.followInputsMatch(built, source.key, subject, mesh.scale);
    const stale = !fits
      || built!.speed !== speed
      // Not the (capped) centre window: the margin stays 3 s of real time at any speed, longer than a sliced rebuild takes.
      || (source.endMs > built!.endMs && replayMs > built!.endMs - FOLLOW_CENTRE_WINDOW_MS * speed)
      // Built before the no-Z floor tracks landed (a slower build): the yaw
      // probe reads units' heights from them. Later changes to them (growth)
      // are picked up by the next rebuild.
      || (built!.floors === null && this.floorTracks !== null);
    const pending = this.followBuild?.inputs ?? null;
    if (stale && !(this.followInputsMatch(pending, source.key, subject, mesh.scale) && pending!.speed === speed && (pending!.floors !== null || this.floorTracks === null))) {
      this.startFollowBuild(source, { key: source.key, subject, aspect: this.aspect, scale: mesh.scale, speed, endMs: source.endMs, floors: this.floorTracks });
    }
    return fits ? this.followTrack : null;
  }

  // Whether `inputs` is a build of the same data, followed unit and placement.
  private followInputsMatch(inputs: FollowTrackInputs | null, key: string, subject: string | null, scale: number): boolean {
    return inputs !== null && inputs.key === key && inputs.subject === subject && inputs.aspect === this.aspect && inputs.scale === scale;
  }

  // Starts (or restarts) the sliced follow-track build for `inputs`.
  private startFollowBuild(source: MapSceneFollowSource, inputs: FollowTrackInputs) {
    if (this.followBuild) clearTimeout(this.followBuild.timer);
    const { aspect } = inputs;
    const build = startFollowTrackBuild({
      startMs: source.startMs,
      endMs: inputs.endMs,
      scale: inputs.scale,
      subjectGuid: inputs.subject,
      speed: inputs.speed,
      initialYaw: this.cameraYaw(),
      probe: this.followYawProbe(inputs.scale),
      unitsAt: (ms) => source.unitsAt(ms).flatMap((unit): DirectorUnit[] => {
        const { x, z } = mapPointToScene(unit.point, aspect, GROUND_WIDTH);
        // The sample's own height: logged, or the unit's floor track then (no-Z logs).
        const track = unit.z === undefined ? inputs.floors?.units.get(unit.guid) : undefined;
        const floor = track ? floorTrackAt(track, ms, x, z, FLOOR_TRACK_TOLERANCE_YARDS * inputs.scale, this.dungeonMesh?.strictFloorSupport) : null;
        const height = unit.z ?? (floor === null ? undefined : floor / inputs.scale);
        if (this.dungeonMesh?.strictFloorSupport && height === undefined) return [];
        return [{ guid: unit.guid, x, z, player: unit.player, boss: unit.boss, dead: unit.dead, height }];
      }),
    });
    const slice = () => {
      const current = this.followBuild;
      if (this.disposed || !current || current.build !== build) return;
      if (!build.step(FOLLOW_SLICE_MS)) {
        current.timer = setTimeout(slice, 0);
        return;
      }
      this.followBuild = null;
      this.followTrack = build.result;
      this.followTrackFor = inputs;
      this.requestRender();
    };
    this.followBuild = { build, inputs, timer: setTimeout(slice, 0) };
  }

  /** Whether the Director is the one moving the camera right now. */
  private directing(): boolean {
    return this.director !== null && this.dungeonMesh !== null && !this.directorPaused && this.cameraMove === null && this.walk === null;
  }

  /** Captures the exact orbit-camera pose for camera marks and authored paths. */
  captureCameraPose(): MapCameraPose {
    return {
      position: this.camera.position.toArray(),
      target: this.controls.target.toArray(),
      fov: this.camera.fov,
      near: this.camera.near,
      far: this.camera.far,
    };
  }

  /**
   * Draws one video frame now, synchronously: the camera at `pose` and every
   * time-driven animation at `nowMs` (the frame's own clock, not the wall
   * clock), so the same inputs always give the same image. Capture scenes only.
   */
  captureFrame(pose: MapCameraPose, nowMs: number) {
    if (!this.capture || this.disposed) return;
    this.applyCameraPose(pose);
    this.renderFrame(nowMs);
  }

  /**
   * How many things a frame could still be missing: textures, icons, boss
   * minis, the dungeon mesh, or data the caller says is in flight.
   */
  pendingAssets(): number {
    let pending = this.tokenTextures.pendingCount() + this.bossMinisLoading + (this.dungeonMeshRequest ? 1 : 0) + (this.externalPending ? 1 : 0);
    for (const texture of this.iconTextures.values()) if (texture === "loading") pending++;
    return pending;
  }

  /** Marks asset data the caller is still fetching (spell icons' metadata) as pending. */
  setExternalPending(pending: boolean) {
    this.externalPending = pending;
  }

  /** The drone camera's view of the scene, once the dungeon mesh shows; null before. */
  droneInput(): MapSceneDroneInput | null {
    const mesh = this.dungeonMesh;
    if (!mesh) return null;
    return {
      scale: mesh.scale,
      toPlane: (point) => mapPointToScene(point, this.aspect, GROUND_WIDTH),
      probe: {
        floorAt: (x, z) => this.floorHeights.heightAt("drone", x, z, this.cameraCeiling()),
        clearShot: (x, z, distance, yaw) => this.droneClearShot(x, z, distance, yaw),
      },
    };
  }

  /** Applies an authored orbit-camera pose and takes control from automated camera modes. */
  applyCameraPose(pose: MapCameraPose, options: { pauseDirector?: boolean; constrain?: boolean } = {}) {
    if (this.walk) this.stopWalk();
    if (options.pauseDirector !== false) {
      this.directorPaused = true;
      this.directorRunning = false;
    }
    this.cameraMove = null;
    this.viewAnimation = null;
    this.camera.position.fromArray(pose.position);
    this.controls.target.fromArray(pose.target);
    this.pivotLift = Math.max(0, pose.target[1] - this.pivotFloor(pose.target[0], pose.target[2]));
    if (pose.fov !== undefined) this.camera.fov = pose.fov;
    if (pose.near !== undefined) this.camera.near = pose.near;
    if (pose.far !== undefined) this.camera.far = pose.far;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    if (options.constrain !== false) this.constrainCamera();
    this.updateUnitScale();
    this.requestRender();
  }

  /**
   * Frames `viewport` (artwork fractions) from the current viewing angle,
   * easing there over `durationMs` when it is above zero. While the Director
   * has the camera the request only re-engages it: Follow, an encounter jump
   * and a new selection all come through here.
   */
  setViewport(viewport: MapViewport, durationMs = 0) {
    // Walking, the character has the camera: a new framing (another
    // encounter, Follow) moves the character to its centre instead.
    if (this.walk) {
      this.viewport = viewport;
      this.moveWalkTo(viewport);
      return;
    }
    if (this.director && this.dungeonMesh && !this.alignmentOverlay) {
      this.viewport = viewport;
      this.viewAnimation = null;
      // Back to the group: Follow and encounter jumps drop a followed unit.
      this.directorSubject = null;
      this.engageDirector();
      this.requestRender();
      return;
    }
    const offset = this.camera.position.clone().sub(this.controls.target);
    const direction = offset.lengthSq() > 0 ? offset.normalize() : ANGLED_OFFSET.clone().normalize();
    const from = this.cameraViewport();
    this.viewport = viewport;
    if (durationMs > 0) {
      this.viewAnimation = { from, direction, start: performance.now(), duration: durationMs };
      this.requestRender();
      return;
    }
    this.viewAnimation = null;
    this.placeCamera(viewport, direction);
  }

  /** Re-frames the current viewport straight down (`topDown`) or angled. */
  resetCamera(topDown: boolean) {
    if (this.walk) this.stopWalk();
    this.viewAnimation = null;
    // Asking for top-down takes the camera from the Director, as a drag does;
    // Follow (a new viewport request) hands it back.
    if (topDown) {
      this.directorPaused = true;
      this.directorRunning = false;
      this.cameraMove = null;
    }
    this.placeCamera(this.viewport, (topDown ? TOP_DOWN_OFFSET : ANGLED_OFFSET).clone().normalize());
  }

  // The full map at zoom 1 sits at the default angled distance; zoom moves
  // the camera proportionally closer along `direction`.
  private placeCamera(viewport: MapViewport, direction: THREE.Vector3) {
    const { x, z } = mapPointToScene(
      { leftPercent: viewport.centerX * 100, topPercent: viewport.centerY * 100 },
      this.aspect,
      GROUND_WIDTH,
    );
    this.pivotLift = 0;
    this.controls.target.set(x, this.pivotFloor(x, z), z);
    this.camera.position.copy(direction).multiplyScalar(this.baseDistance() / viewport.zoom).add(this.controls.target);
    this.controls.update();
    this.updateUnitScale();
    this.requestRender();
  }

  // The inverse of placeCamera: the viewport the camera shows now.
  private cameraViewport(): MapViewport {
    const target = this.controls.target;
    return {
      centerX: target.x / GROUND_WIDTH + 0.5,
      centerY: target.z / (GROUND_WIDTH * this.aspect) + 0.5,
      zoom: this.baseDistance() / Math.max(1e-6, this.camera.position.distanceTo(target)),
    };
  }

  // Steps a running re-framing; returns whether it needs another frame.
  private updateViewAnimation(now: number): boolean {
    const animation = this.viewAnimation;
    if (!animation) return false;
    const t = Math.min(1, Math.max(0, (now - animation.start) / animation.duration));
    this.placeCamera(interpolateViewport(animation.from, this.viewport, 1 - (1 - t) ** 3), animation.direction.clone());
    if (t < 1) return true;
    this.viewAnimation = null;
    return false;
  }

  private baseDistance(): number {
    if (this.alignmentOverlay) {
      return topDownMapDistance(
        GROUND_WIDTH,
        GROUND_WIDTH * this.aspect,
        this.camera.aspect,
        THREE.MathUtils.degToRad(this.camera.fov),
      );
    }
    return Math.max(GROUND_WIDTH, GROUND_WIDTH * this.aspect) * ANGLED_OFFSET.length();
  }

  // Where the ground has yards, units hold their physical size against the map
  // as it zooms. Mesh capsules use standing player height, while flat discs use
  // a smaller character-footprint diameter. Without yards, flat artwork keeps
  // native token geometry instead.
  private updateUnitScale(force = false) {
    const screenScale = this.camera.position.distanceTo(this.controls.target) / this.baseDistance();
    const yards = this.yardScale();
    const trueScale = yards === null ? null : this.dungeonMesh
      ? (MESH_PLAYER_HEIGHT_YARDS * yards) / PLAYER_GEOMETRY_HEIGHT
      : (FLAT_PLAYER_TOKEN_DIAMETER_YARDS * yards) / (2 * TOKEN_RADIUS.player);
    const baseScale = trueScale === null ? flatArtworkUnitScale()
      : this.dungeonMesh ? Math.max(trueScale, MESH_MIN_SCREEN_SCALE * screenScale)
      : trueScale;
    const scale = baseScale * this.chipScale;
    const worldScale = yards === null ? null : yards * this.chipScale;
    if (scale === this.unitScale && worldScale === this.worldUnitScale && !force) return;
    this.unitScale = scale;
    this.worldUnitScale = worldScale;
    for (const object of this.units.values()) {
      object.group.scale.setScalar(this.scaleOf(object));
      this.layoutDrop(object);
    }
    this.planLayer.setUnitScale(scale);
    this.updatePlates();
  }

  // Client-sized models use true world yards on calibrated maps. On artwork
  // without yard calibration, keep the old readable baseline instead.
  private scaleOf(object: UnitObject): number {
    if (object.worldHeight !== undefined) return publishedModelGroupScale(object.worldHeight, this.worldUnitScale, this.unitScale);
    return this.dungeonMesh && object.miniatureUrl && object.kind !== "pet" ? this.unitScale * MESH_BOSS_SCALE : this.unitScale;
  }

  // Puts the unit at (x, z) on the mesh floor while it shows, else at 0. A
  // logged height (`loggedZ`, yards) picks the floor nearest below it, and
  // lifts the unit off it when well above (a knock-up, a fall). Without one,
  // the unit's floor track picks a floor it can walk to (until the track is
  // built, or off it, the highest floor as before).
  private placeUnit(guid: string, object: UnitObject, x: number, z: number) {
    const mesh = this.dungeonMesh;
    const loggedZ = object.loggedZ;
    const tracked = mesh && loggedZ === undefined ? this.trackedFloor(guid, object, x, z, mesh.scale) : null;
    const floor = !mesh ? (this.conservativeFloorPlacement ? null : 0) : unitFloorPlacement(tracked, mesh.strictFloorSupport && loggedZ === undefined,
      () => this.unitFloorHeights.heightAt(guid, x, z, this.probeCeiling(loggedZ, mesh.scale)));
    object.floorSupported = floor !== null;
    object.group.visible = object.floorSupported && object.deathVisible;
    if (floor === null) {
      object.floorTracked = false;
      // Retain the current horizontal sample while hidden so completing the
      // track can look it up at the same point, not at the previous position.
      object.base.x = x;
      object.base.z = z;
      return;
    }
    object.floorTracked = tracked !== null;
    const logged = mesh && loggedZ !== undefined ? loggedZ * mesh.scale : null;
    const y = mesh && logged !== null && logged - floor > AIRBORNE_YARDS * mesh.scale ? logged : floor;
    object.floorY = floor;
    object.base.set(x, y, z);
    object.group.position.copy(object.base);
    this.layoutDrop(object);
  }

  // In the air, the shadow stays on the floor and a thin line joins it to
  // the token; both sit in the token's group, so in its (scaled) units.
  private layoutDrop(object: UnitObject) {
    const scale = object.group.scale.y || 1;
    const drop = (object.base.y - object.floorY) / scale;
    object.token.shadow.position.y = TOKEN_GROUND.shadow - drop;
    if (drop <= 0) {
      if (object.drop) object.drop.visible = false;
      return;
    }
    if (!object.drop) {
      object.drop = new THREE.Mesh(this.columnBox, new THREE.MeshBasicMaterial({
        color: DROP_LINE.color, transparent: true, opacity: DROP_LINE.opacity, depthWrite: false,
      }));
      object.group.add(object.drop);
    }
    object.drop.visible = true;
    object.drop.scale.set(DROP_LINE.width, drop + TOKEN_GROUND.underside - TOKEN_GROUND.shadow, DROP_LINE.width);
    object.drop.position.y = TOKEN_GROUND.shadow - drop;
  }

  // Where a probe for a logged height starts (scene units): just above the
  // unit's feet, so the roof or canopy over it is not hit.
  private probeCeiling(loggedZ: number | undefined, scale: number): number | undefined {
    return loggedZ === undefined ? undefined : (loggedZ + LOGGED_Z_CLEARANCE_YARDS) * scale;
  }

  // The probe start for the camera's aim point: from the median logged height
  // (or, without one, tracked floor) of the units the Director frames (every
  // unit otherwise), so the camera does not aim at a canopy above the party.
  // Undefined without either.
  private cameraCeiling(): number | undefined {
    const mesh = this.dungeonMesh;
    if (!mesh) return undefined;
    const framed = this.directing() && this.directorInFrame.size > 0 ? this.directorInFrame : null;
    const heights: (number | undefined)[] = [];
    for (const [guid, object] of this.units) {
      if (!framed || framed.has(guid)) heights.push(object.loggedZ ?? (object.floorTracked ? object.floorY / mesh.scale : undefined));
    }
    return this.probeCeiling(medianHeight(heights), mesh.scale);
  }

  // The floor below the free cam's pivot at (x, z), before its lift.
  private pivotFloor(x: number, z: number): number {
    return this.floorHeights.heightAt("camera-target", x, z, this.cameraCeiling());
  }

  // The cave floor below (x, z) in scene units: the first surface below
  // `ceiling` when given and hit, else the highest; null when every probe
  // misses the mesh (or the tiles show).
  private sampleFloor(x: number, z: number, ceiling: number | undefined): number | null {
    return floorBelow((fromY) => this.castFloor(x, z, fromY), this.dungeonMesh?.floorProbeHeight ?? dungeonFloorProbeHeight(undefined), ceiling);
  }

  // The highest cave or water surface below (x, fromY, z), or null for none:
  // a unit swimming near the surface stands on the water, not the lake bed.
  private castFloor(x: number, z: number, fromY: number): number | null {
    const mesh = this.dungeonMesh;
    // The flat artwork is the floor everywhere.
    if (!mesh) return 0;
    let best: number | null = null;
    for (const cave of mesh.caves) {
      if (cave.walkable) best = this.highestHit(cave, x, z, fromY, THREE.FrontSide, best);
    }
    // Liquid planes may be wound either way up.
    for (const liquid of mesh.liquids) best = this.highestHit(liquid, x, z, fromY, THREE.DoubleSide, best);
    return best;
  }

  // The unit's floor from its track (no logged height), or null while there
  // is none for it here (not built yet, other data, no floor on its path).
  private trackedFloor(guid: string, object: UnitObject, x: number, z: number, scale: number): number | null {
    const track = this.floorTracks?.units.get(guid);
    if (!track || object.sampleMs === undefined) return null;
    return floorTrackAt(track, object.sampleMs, x, z, FLOOR_TRACK_TOLERANCE_YARDS * scale, this.dungeonMesh?.strictFloorSupport);
  }

  // Keeps the no-Z floor tracks current: a new source, aspect or mesh drops
  // the old tracks and builds new ones; more streamed data rebuilds once the
  // build in flight (if any) is done, the old tracks serving meanwhile.
  private ensureFloorTracks() {
    const mesh = this.dungeonMesh;
    const source = this.followSource;
    if (!mesh || !source?.unitTracks) {
      if (this.floorBuild) clearTimeout(this.floorBuild.timer);
      this.floorBuild = null;
      this.floorTracks = null;
      this.floorTracksFor = null;
      return;
    }
    const inputs: FloorTrackInputs = { key: source.key, aspect: this.aspect, url: mesh.url, endMs: source.endMs };
    const same = (other: FloorTrackInputs | null | undefined) => other !== null && other !== undefined
      && other.key === inputs.key && other.aspect === inputs.aspect && other.url === inputs.url;
    const built = this.floorTracksFor;
    if (same(built) && built!.endMs >= inputs.endMs) return;
    if (!same(built)) {
      this.floorTracks = null;
      this.floorTracksFor = null;
    }
    if (same(this.floorBuild?.inputs)) return;
    this.startFloorBuild(source, inputs);
  }

  // Starts (or restarts) the sliced floor-track build for `inputs`; when it
  // is done, every unit is placed again on its tracked floor.
  private startFloorBuild(source: MapSceneFollowSource, inputs: FloorTrackInputs) {
    if (this.floorBuild) clearTimeout(this.floorBuild.timer);
    const mesh = this.dungeonMesh!;
    const { aspect } = inputs;
    const build = startFloorTrackBuild({
      // Projected per unit as the build reaches it, not all up front.
      units: (source.unitTracks?.() ?? []).map((unit) => ({
        guid: unit.guid,
        exclusions: unit.exclusions,
        get samples() {
          return unit.samples.map(({ ms, point, breakBefore }) => ({ ms, breakBefore, ...mapPointToScene(point, aspect, GROUND_WIDTH) }));
        },
      })),
      scale: mesh.scale,
      referenceY: encounterReferenceY(source.heightReference, mesh.sha256, mesh.scale),
      candidatesAt: (x, z) => this.floorCandidates(x, z),
    });
    const slice = () => {
      const current = this.floorBuild;
      if (this.disposed || !current || current.build !== build) return;
      if (this.dungeonMesh?.url !== inputs.url) {
        this.floorBuild = null;
        return;
      }
      if (!build.step(FLOOR_SLICE_MS)) {
        current.timer = setTimeout(slice, 0);
        return;
      }
      this.floorBuild = null;
      this.floorTracks = build.result;
      this.floorTracksFor = inputs;
      for (const [guid, object] of this.units) this.placeUnit(guid, object, object.base.x, object.base.z);
      this.requestRender();
      // Data that streamed in meanwhile gets its own build.
      this.ensureFloorTracks();
    };
    this.floorBuild = { build, inputs, timer: setTimeout(slice, 0) };
  }

  // Every walkable surface under (x, z) in scene units, highest first: the
  // cave faces a downward probe meets (walls, steeper than FLOOR_MAX_SLOPE_DEG,
  // left out) and the water planes.
  private floorCandidates(x: number, z: number): number[] {
    const mesh = this.dungeonMesh;
    if (!mesh) return [];
    const floors: number[] = [];
    for (const cave of mesh.caves) {
      if (cave.walkable) this.collectFloors(cave, x, z, THREE.FrontSide, floors);
    }
    for (const liquid of mesh.liquids) this.collectFloors(liquid, x, z, THREE.DoubleSide, floors);
    return floors.sort((a, b) => b - a);
  }

  // Adds to `floors` every walkable surface a downward probe through (x, z) hits on `cave`.
  private collectFloors(cave: DungeonMeshCave, x: number, z: number, side: THREE.Side, floors: number[]) {
    this.floorRay.origin.set(x, this.dungeonMesh!.floorProbeHeight, z);
    this.floorRay.direction.set(0, -1, 0);
    this.floorRay.applyMatrix4(cave.inverse);
    for (const hit of cave.bvh.raycast(this.floorRay, side)) {
      if (!hit.face || Math.abs(this.vector.copy(hit.face.normal).transformDirection(cave.mesh.matrixWorld).y) < FLOOR_MIN_UP) continue;
      floors.push(this.vector.copy(hit.point).applyMatrix4(cave.mesh.matrixWorld).y);
    }
  }

  // The higher of `best` and the surface a downward probe from (x, fromY, z) hits on `cave`.
  private highestHit(cave: DungeonMeshCave, x: number, z: number, fromY: number, side: THREE.Side, best: number | null): number | null {
    this.floorRay.origin.set(x, fromY, z);
    this.floorRay.direction.set(0, -1, 0);
    this.floorRay.applyMatrix4(cave.inverse);
    const hit = cave.bvh.raycastFirst(this.floorRay, side);
    if (!hit) return best;
    const y = this.vector.copy(hit.point).applyMatrix4(cave.mesh.matrixWorld).y;
    return best === null || y > best ? y : best;
  }

  // Loads the mesh, zeroes its centring node translations so it sits in raw
  // WoW coordinates, places it under the artwork projection and builds a BVH
  // per cave mesh for floor probes. Resolves null on any failure.
  // The parsed mesh is shared (see parsedDungeonMesh); this scene draws its own
  // copy of the node tree, which shares the parsed geometry and materials.
  private async loadDungeonMesh(request: DungeonMeshRequest): Promise<DungeonMesh | null> {
    const parsed = await parsedDungeonMesh(request);
    if (!parsed || !dungeonMeshDigestMatches(request.expectedSHA256, parsed.sha256)) return null;
    return { requestKey: JSON.stringify(request), strictFloorSupport: request.strictFloorSupport === true, url: request.url, sha256: parsed.sha256, bounds: request.bounds, group: parsed.template.clone(), caves: parsed.caves, liquids: parsed.liquids, scale: parsed.scale, radius: parsed.radius, floorProbeHeight: parsed.floorProbeHeight };
  }

  // Shows the mesh or the tiles, re-grounds every unit and re-applies the
  // scale and camera limits for the mode.
  private applyGroundMode() {
    this.updatePlanSurface();
    const mesh = this.dungeonMesh !== null;
    this.groundGroup.visible = !mesh;
    this.meshLight.visible = mesh;
    this.floorHeights.clear();
    this.unitFloorHeights.clear();
    this.ensureFloorTracks();
    for (const [guid, object] of this.units) this.placeUnit(guid, object, object.base.x, object.base.z);
    this.updateCameraLimits();
    this.updateUnitScale(true);
    this.rebuildDebugOverlays();
    this.requestRender();
  }

  // Zoom and pan limits for the mode and focus; re-targets the floor.
  private updateCameraLimits() {
    const mesh = this.dungeonMesh;
    if (!mesh) {
      this.focusCentre = null;
      this.controls.maxDistance = TILES_MAX_DISTANCE;
      this.controls.maxPolarAngle = TILES_MAX_POLAR;
      // Back onto the flat ground, camera and target together.
      this.camera.position.y -= this.controls.target.y;
      this.controls.target.y = 0;
      this.pivotLift = 0;
    } else if (this.focus) {
      this.controls.maxPolarAngle = MESH_MAX_POLAR;
      const { x, z } = mapPointToScene(this.focus.centre, this.aspect, GROUND_WIDTH);
      this.focusCentre ??= new THREE.Vector3();
      this.focusCentre.set(x, this.floorHeights.heightAt("focus", x, z), z);
      this.controls.maxDistance = (MESH_MAX_DISTANCE_FACTOR * this.baseDistance()) / this.focus.zoom;
    } else {
      this.focusCentre = null;
      this.controls.maxPolarAngle = MESH_MAX_POLAR;
      this.controls.maxDistance = MESH_FULL_MAP_DISTANCE_FACTOR * mesh.radius;
    }
    this.constrainCamera();
    this.controls.update();
    this.updateUnitScale();
    this.requestRender();
  }

  // On the mesh: keeps the target within the pan radius of the focus and on
  // the floor (plus the free cam's lift), and the camera above the floor
  // beneath it, moving the camera with the target so the view does not swing.
  private constrainCamera(dt = 0): boolean {
    const mesh = this.dungeonMesh;
    if (this.constraining) return false;
    if (!mesh || this.walk) {
      this.orbitWantDistance = this.orbitShownDistance = null;
      return false;
    }
    const { target } = this.controls;
    const { position } = this.camera;
    // Measured before this pass's own clamps, so only a change something else
    // made (a zoom, a new shot) counts as a new distance to come back out to.
    const arrived = position.distanceTo(target);
    let moved = false;
    // The pan limit is for the user's camera: the Director's shot follows the
    // recorded group, and clamping it to the (grid-snapped, per-tick) follow
    // centre would step it.
    // Handing over, the limit is re-based to where the Director left the
    // camera (panSlack), so grabbing it never snaps it back in one step.
    if (this.focusCentre) {
      const panRadius = MESH_PAN_RADIUS_YARDS * mesh.scale;
      const beyond = () => Math.max(0, Math.hypot(target.x - this.focusCentre!.x, target.z - this.focusCentre!.z) - panRadius);
      if (this.directing()) {
        this.panSlack = beyond();
      } else {
        const clamped = clampToRadius(target, this.focusCentre, panRadius + this.panSlack);
        if (clamped !== target) {
          position.x += clamped.x - target.x;
          position.z += clamped.z - target.z;
          target.x = clamped.x;
          target.z = clamped.z;
          moved = true;
        }
        // Only shrinks: panning back toward the focus gives the slack up.
        this.panSlack = Math.min(this.panSlack, beyond());
      }
    }
    const floor = this.pivotFloor(target.x, target.z) + this.pivotLift;
    if (floor !== target.y) {
      position.y += floor - target.y;
      target.y = floor;
      moved = true;
    }
    // Only the floor below the camera lifts it: the highest surface over its
    // spot may be a wall top, a ledge or a roof, and lifting the camera onto
    // that tips the view straight down. Walls between the camera and the
    // target are the collision pass's job.
    const below = this.castFloor(position.x, position.z, position.y + MESH_CAMERA_CLEARANCE);
    if (below !== null && position.y < below + MESH_CAMERA_CLEARANCE) {
      position.y = below + MESH_CAMERA_CLEARANCE;
      moved = true;
    }
    const before = this.collisionBefore.copy(position);
    const easing = this.collideOrbitCamera(dt, arrived);
    if (!position.equals(before)) moved = true;
    if (moved) {
      this.constraining = true;
      this.controls.update();
      this.constraining = false;
    }
    this.orbitShownDistance = position.distanceTo(target);
    return easing;
  }

  // The camera's elevation above the horizon, in degrees.
  private cameraElevationDeg(): number {
    const offset = this.directorVector.copy(this.camera.position).sub(this.controls.target);
    return (Math.atan2(offset.y, Math.hypot(offset.x, offset.z)) * 180) / Math.PI;
  }

  // The compass direction the camera looks from; the Director keeps whatever
  // the user last orbited to.
  private cameraYaw(): number {
    const offset = this.directorVector.copy(this.camera.position).sub(this.controls.target);
    return Math.abs(offset.x) + Math.abs(offset.z) < 1e-6 ? 0 : Math.atan2(offset.x, offset.z);
  }

  private emitCompassYaw() {
    const yaw = unwrapCompassRadians(this.lastCompassYaw, this.cameraYaw());
    if (Number.isFinite(this.lastCompassYaw) && Math.abs(yaw - this.lastCompassYaw) < Math.PI / 360) return;
    this.lastCompassYaw = yaw;
    this.onCompassYaw(yaw);
  }

  // Puts the camera `distance` from (x, z) on the floor, `elevationDeg` above
  // the horizon along `yaw`, and re-applies the mesh's floor and pan limits.
  private placeDirectorCamera(x: number, z: number, distance: number, elevationDeg: number, yaw: number) {
    const floor = this.pivotFloor(x, z);
    this.pivotLift = 0;
    this.controls.target.set(x, floor, z);
    const offset = cameraOffset(yaw, (elevationDeg * Math.PI) / 180, distance);
    this.camera.position.set(x + offset.x, floor + offset.y, z + offset.z);
    this.controls.update();
    this.constrainCamera();
    this.updateUnitScale();
  }

  // Whether the cave stands between the two points (the camera's line to the fight).
  private meshBlocks(from: THREE.Vector3, to: THREE.Vector3): boolean {
    return this.meshHitDistance(from, to) !== null;
  }

  // How far (scene units) from `from` toward `to` the first walkable cave
  // surface is, or null when the segment is clear. Walls count from either
  // side; non-walkable ceilings (chronicleWalkable: false) are skipped so
  // the overhead orbit/director camera can pass through back-face-culled roofs.
  private meshHitDistance(from: THREE.Vector3, to: THREE.Vector3): number | null {
    const mesh = this.dungeonMesh;
    if (!mesh) return null;
    let nearest: number | null = null;
    for (const cave of mesh.caves) {
      if (!cave.walkable) continue;
      const origin = this.directorFrom.copy(from).applyMatrix4(cave.inverse);
      const end = this.directorTo.copy(to).applyMatrix4(cave.inverse);
      const length = origin.distanceTo(end);
      if (length <= 1e-6) continue;
      this.floorRay.origin.copy(origin);
      this.floorRay.direction.copy(end).sub(origin).divideScalar(length);
      const hit = cave.bvh.raycastFirst(this.floorRay, THREE.DoubleSide);
      if (!hit || hit.distance >= length) continue;
      const distance = from.distanceTo(this.collisionPoint.copy(hit.point).applyMatrix4(cave.mesh.matrixWorld));
      if (nearest === null || distance < nearest) nearest = distance;
    }
    return nearest;
  }

  // Keeps the cave from standing between the orbit target and the camera: a
  // wall pulls the camera in along its line of sight, and once clear it eases
  // back out to the distance the user (or the Director) chose. `arrived` is
  // the distance before this constrain pass: when it differs from the one the
  // last pass left, something else moved the camera (a zoom, a new shot) and
  // that becomes the new choice. True while it is still easing out.
  private collideOrbitCamera(dt: number, arrived: number): boolean {
    const { target } = this.controls;
    const { position } = this.camera;
    const shown = position.distanceTo(target);
    const mesh = this.dungeonMesh;
    if (!mesh || shown <= 1e-6) return false;
    // From the fight's height, as clearShot does: the target sits on the
    // floor, which a ray from it would graze at once.
    const from = this.collisionFrom.copy(target);
    from.y += MESH_PLAYER_HEIGHT_YARDS * mesh.scale;
    const direction = this.collisionDirection.copy(position).sub(target).divideScalar(shown);
    // The Director eases its own camera in from a wall (updateDirector reads
    // what this ray allows), so a cave wall is not a one-frame pull-in.
    if (this.directing() && this.directorWant !== null) {
      const want = this.directorWant;
      const hit = want > 0 ? this.meshHitDistance(from, this.collisionEye.copy(direction).multiplyScalar(want).add(from)) : null;
      this.directorAllowed = directorPullIn(want, hit, ORBIT_COLLISION_PADDING, this.controls.minDistance);
      this.orbitWantDistance = shown;
      return false;
    }
    const last = this.orbitShownDistance;
    if (last === null || this.orbitWantDistance === null || Math.abs(arrived - last) > 1e-4 * Math.max(1, arrived)) this.orbitWantDistance = arrived;
    const want = this.orbitWantDistance;
    const { distance: next, easing } = this.collideCamera(from, direction, shown, want, ORBIT_COLLISION_PADDING, Math.min(want, this.controls.minDistance), dt);
    if (next !== shown) position.sub(target).multiplyScalar(next / shown).add(target);
    return easing;
  }

  // Camera collision for both modes (chronicle-1513): how far out from
  // `from` along `direction` (a unit vector) the camera may sit this frame,
  // having been `shown` away and wanting to be `want` away (scene units).
  // `easing` is true while it is still easing back out from a wall that is gone.
  private collideCamera(from: THREE.Vector3, direction: THREE.Vector3, shown: number, want: number, padding: number, min: number, dt: number): { distance: number; easing: boolean } {
    const hit = want > 0 ? this.meshHitDistance(from, this.collisionEye.copy(direction).multiplyScalar(want).add(from)) : null;
    const distance = cameraCollisionDistance(shown, want, hit, padding, min, CAMERA_COLLISION_RETURN_RATE, dt);
    return { distance, easing: distance < want && (hit === null || hit - padding > distance) };
  }

  // The line-of-sight answer at `yaw` (the track has already turned it to a
  // clear side where it could): the lowest cinematic elevation whose camera
  // is clear of the cave toward the aim point and sees the framed units,
  // climbing in steps; the shot shortens only if no climb does (fallbackShot).
  // `floor` is the floor below (x, z).
  // With a `pose` (where the camera's spring actually holds its target, and
  // the floor there), a steep shot must also stay clear of a wall closer than
  // FOLLOW_STEEP_MIN_DISTANCE_YARDS from there: its line from the goal can be
  // clear while the camera's own is not (the led spring, floor differences),
  // and a wall that pulls a steep camera in shows only the floor.
  private clearShot(x: number, floor: number, z: number, distance: number, yaw: number, pose: { x: number; z: number; floor: number } | null = null): ShotAnswer {
    const lift = MESH_PLAYER_HEIGHT_YARDS * (this.dungeonMesh?.scale ?? 1);
    const steepMin = FOLLOW_STEEP_MIN_DISTANCE_YARDS * (this.dungeonMesh?.scale ?? 1);
    return fallbackShot(DIRECTOR_CLIMB, (elevationDeg, shortened) => {
      // From the fight's own height, not the floor the ray would graze.
      const aim = this.directorAim.set(x, floor + lift, z);
      const out = shortened ? this.shortenedShot(distance) : distance;
      const elevation = (elevationDeg * Math.PI) / 180;
      const eye = this.directorEye.set(
        x + Math.sin(yaw) * Math.cos(elevation) * out,
        floor + Math.sin(elevation) * out,
        z + Math.cos(yaw) * Math.cos(elevation) * out,
      );
      // A wall on the aim line would pull the camera in: not this shot.
      if (this.meshBlocks(aim, eye)) return false;
      if (pose && elevationDeg > FOLLOW_STEEP_ELEVATION_DEG) {
        const from = this.directorPoseAim.set(pose.x, pose.floor + lift, pose.z);
        const to = this.directorPoseEye.set(
          pose.x + Math.sin(yaw) * Math.cos(elevation) * out,
          pose.floor + Math.sin(elevation) * out,
          pose.z + Math.cos(yaw) * Math.cos(elevation) * out,
        );
        const hit = this.meshHitDistance(from, to);
        if (hit !== null && hit - ORBIT_COLLISION_PADDING < steepMin) return false;
      }
      return seesFraming(this.sightCount, (k) => this.sightBoss[k]!, (k) => !this.meshBlocks(eye, this.sightTargets[k]!)) || "aim";
    });
  }

  // The video drone's line of sight (unchanged by chronicle-1725): the lowest
  // cinematic elevation with a clear line to the aim point, climbing in steps;
  // the shot shortens only if even the highest one is blocked.
  private droneClearShot(x: number, z: number, distance: number, yaw: number): { elevation: number; distance: number } {
    const floor = this.floorHeights.heightAt("director-shot", x, z, this.cameraCeiling());
    const aim = this.directorAim.set(x, floor + MESH_PLAYER_HEIGHT_YARDS * (this.dungeonMesh?.scale ?? 1), z);
    for (const elevationDeg of DIRECTOR_CLIMB) {
      const elevation = (elevationDeg * Math.PI) / 180;
      const eye = this.directorEye.set(
        x + Math.sin(yaw) * Math.cos(elevation) * distance,
        floor + Math.sin(elevation) * distance,
        z + Math.cos(yaw) * Math.cos(elevation) * distance,
      );
      if (!this.meshBlocks(aim, eye)) return { elevation: elevationDeg, distance };
    }
    // Still blocked overhead: come in closer instead.
    return { elevation: MAX_CINEMATIC_ELEVATION_DEG, distance: this.shortenedShot(distance) };
  }

  // Re-reads the framed units the line of sight checks: the boss and up to
  // FOLLOW_SIGHT_MAX_PLAYERS players, at player height above where they stand.
  private readSightTargets(bossGuids: ReadonlySet<string>, scale: number) {
    const framed = this.sightFramed;
    framed.length = 0;
    for (const guid of this.directorInFrame) if (this.units.has(guid)) framed.push(guid);
    const picked = sightPicks(framed.length, (k) => bossGuids.has(framed[k]!), this.sightPicked);
    for (let j = 0; j < picked.length; j++) {
      const guid = framed[picked[j]!]!;
      const { base } = this.units.get(guid)!;
      (this.sightTargets[j] ??= new THREE.Vector3()).set(base.x, base.y + MESH_PLAYER_HEIGHT_YARDS * scale, base.z);
      this.sightBoss[j] = bossGuids.has(guid);
    }
    this.sightCount = picked.length;
  }

  // The follow track's yaw probe: per sample, the floor below the framing
  // (found once, below that sample's units) and the base shot's distance;
  // per yaw, the line from the framing to where updateDirector puts the
  // camera at the base elevation (the aim point sits AIM_AHEAD_FRACTION of
  // the radius past the framing, away from it).
  private followYawProbe(scale: number): FollowYawProbe {
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    const elevation = (CINEMATIC_ELEVATION_DEG * Math.PI) / 180;
    const lift = MESH_PLAYER_HEIGHT_YARDS * scale;
    const targets: THREE.Vector3[] = [];
    const boss: boolean[] = [];
    let count = 0;
    let out = 0;
    let up = 0;
    return {
      sample: (x, z, radius, height, framed) => {
        if (!this.dungeonMesh) return false;
        // No floor below (a chasm, off the mesh): skip the sample rather than cast from y = 0.
        const floor = this.sampleFloor(x, z, this.probeCeiling(height, scale));
        if (floor === null) return false;
        from.set(x, floor + lift, z);
        // The framed units at player height: over their own logged or tracked
        // height, else over the framing's floor (no extra floor rays).
        count = framed.length / FOLLOW_SIGHT_STRIDE;
        for (let k = 0; k < count; k++) {
          const at = k * FOLLOW_SIGHT_STRIDE;
          const own = framed[at + 2]!;
          (targets[k] ??= new THREE.Vector3()).set(framed[at]!, (Number.isNaN(own) ? floor : own * scale) + lift, framed[at + 1]!);
          boss[k] = framed[at + 3] === 1;
        }
        const distance = frameDistance(radius, {
          verticalFov: (this.camera.fov * Math.PI) / 180,
          aspect: this.camera.aspect,
          elevationDeg: CINEMATIC_ELEVATION_DEG,
          scale,
        });
        out = Math.cos(elevation) * distance - AIM_AHEAD_FRACTION * Math.max(radius, MIN_FRAME_RADIUS_YARDS * scale);
        up = floor + Math.sin(elevation) * distance;
        return true;
      },
      clearYaw: (yaw) => {
        if (!this.dungeonMesh) return true;
        to.set(from.x + Math.sin(yaw) * out, up, from.z + Math.cos(yaw) * out);
        if (this.meshBlocks(from, to)) return false;
        return seesFraming(count, (k) => boss[k]!, (k) => !this.meshBlocks(to, targets[k]!)) || "aim";
      },
    };
  }

  // How close a shot blocked even from overhead comes in.
  private shortenedShot(distance: number): number {
    return Math.max(MIN_DOUBLE_CLICK_DISTANCE_YARDS * (this.dungeonMesh?.scale ?? 1), distance * CLEAR_SHOT_SHORTEN);
  }

  // Re-fills the pooled unit list the framing rule reads.
  private readDirectorUnits(bossGuids: ReadonlySet<string>): DirectorUnit[] {
    const units = this.directorUnits;
    let count = 0;
    for (const [guid, object] of this.units) {
      const slot = (units[count] ??= { guid: "", x: 0, z: 0, player: false, boss: false, dead: false });
      slot.guid = guid;
      slot.x = object.base.x;
      slot.z = object.base.z;
      slot.player = object.kind === "player";
      slot.boss = bossGuids.has(guid);
      slot.dead = object.dead || object.health?.dead === true;
      count++;
    }
    units.length = count;
    return units;
  }

  /**
   * One Director step: works out the shot that holds the boss and the group
   * and springs the camera toward it. With a follow source the shot comes
   * from the look-ahead track at the replay time (continuous, so the springs
   * only smooth what is left); without one, from this frame's framing, moved
   * only when it leaves the dead zones. A replay jump glides (or cuts, when
   * the user asked for it). Returns whether the camera needs another frame.
   */
  private updateDirector(now: number): boolean {
    const mesh = this.dungeonMesh;
    const director = this.director;
    if (!mesh || !director || !this.directing()) return false;
    const frame = directorFrame(this.readDirectorUnits(director.bossGuids), this.directorInFrame, {
      stragglerCutoff: STRAGGLER_CUTOFF_YARDS * mesh.scale,
      stragglerRelease: STRAGGLER_RELEASE_YARDS * mesh.scale,
      bossEngageDistance: BOSS_ENGAGE_YARDS * mesh.scale,
      subjectGuid: this.directorSubject,
    });
    const dt = this.directorAt === 0 ? 1 / 60 : Math.min(DIRECTOR_MAX_STEP_SECONDS, (now - this.directorAt) / 1000);
    this.directorAt = now;
    this.directorInFrame.clear();
    if (frame) for (const guid of frame.guids) this.directorInFrame.add(guid);
    const replayMs = this.replayNow(now);
    const track = this.currentFollowTrack(replayMs);
    if (!frame && !track) return false;

    // A replay jump: the clock moved by more than playback explains. A pause
    // or resume since the last frame re-anchors instead (the paused time is
    // not playback it missed).
    const previousMs = this.clock.playing === this.directorReplayPlaying ? this.directorReplayMs : null;
    const expectedMs = this.clock.playing ? (now - this.directorReplayAt) * this.clock.speed : 0;
    const jumped = previousMs !== null && isReplayJump(previousMs, replayMs, expectedMs, this.clock.speed, this.clock.playing);
    this.directorReplayMs = replayMs;
    this.directorReplayAt = now;
    this.directorReplayPlaying = this.clock.playing;

    // Where the group is, and the springs' goals: sampled ahead by each
    // spring's trail, which the spring then takes back.
    const springs = track ? followSprings(this.clock.speed, this.clock.playing) : null;
    const key = track ? followKeyAt(track, replayMs, this.followKey) : null;
    const led = track ? followKeyAt(track, replayMs + springs!.leadMs, this.followLedKey) : null;
    const sized = track ? followKeyAt(track, replayMs + springs!.distanceLeadMs, this.followSizedKey) : null;
    const centreX = key ? key.x : frame!.x;
    const centreZ = key ? key.z : frame!.z;
    const frameRadius = sized ? sized.radius : frame!.radius;
    const radius = Math.max(frameRadius, MIN_FRAME_RADIUS_YARDS * mesh.scale);
    // The yaw: the track's where it has one (where the group is, and led for
    // the spring, as the position); otherwise whatever the user last orbited to.
    const yawLed = track ? followKeyAt(track, replayMs + springs!.yawLeadMs, this.followYawKey).yaw : null;
    const yaw = key ? key.yaw : this.cameraYaw();
    // The yaw the camera actually sits at: the spring's (rate-capped, so up to
    // half a turn off the track's for a few seconds after Follow or a new
    // track), or the track's on a cut. The aim offset and the line of sight
    // use it; glide and cut targets use the track's.
    const cutting = this.directorSnapPending || (jumped && now < this.directorCutUntil);
    const placedYaw = key && !cutting ? this.directorYaw.value : yaw;
    // The aim point sits past the fight, away from the camera, so the fight
    // reads below the centre line with the room above it.
    const ahead = AIM_AHEAD_FRACTION * radius;
    const aimX = centreX - Math.sin(placedYaw) * ahead;
    const aimZ = centreZ - Math.cos(placedYaw) * ahead;
    const fitted = frameDistance(frameRadius, {
      verticalFov: (this.camera.fov * Math.PI) / 180,
      aspect: this.camera.aspect,
      elevationDeg: this.directorElevation.value,
      scale: mesh.scale,
    });
    const goal = this.directorGoal;
    if (!goal.seeded || key) {
      // The track is already smooth: the goal follows it exactly.
      goal.x = aimX;
      goal.z = aimZ;
      goal.distance = fitted;
      goal.seeded = true;
    } else {
      // Dead zones: a fight that stays put keeps the camera still.
      if (Math.hypot(aimX - goal.x, aimZ - goal.z) > TARGET_DEAD_ZONE_FRACTION * radius) {
        goal.x = aimX;
        goal.z = aimZ;
      }
      if (exceedsDeadZone(goal.distance, fitted, DISTANCE_DEAD_ZONE)) goal.distance = fitted;
    }
    // The position spring chases the led aim point; the line of sight, a
    // glide and a cut use the goal (where the group is).
    const springX = led ? led.x - Math.sin(placedYaw) * ahead : goal.x;
    const springZ = led ? led.z - Math.cos(placedYaw) * ahead : goal.z;
    // While the held shot is steep, a wall that pulled the camera in close
    // (last frame's collision) releases it for the next answer that is not;
    // steep answers then cannot win straight back (releaseSteepShot).
    if (this.shotHold.elevationDeg <= FOLLOW_STEEP_ELEVATION_DEG) this.shotRelease = false;
    else if (steepPullIn(this.directorElevation.value, this.directorAllowed, FOLLOW_STEEP_MIN_DISTANCE_YARDS * mesh.scale)) this.shotRelease = true;
    // Asked again every FOLLOW_SHOT_CHECK_MS, and at once on a cut or a jump.
    if (shotCheckDue(now, this.shotCheckAt, this.shotRaw !== null, cutting || jumped)) {
      this.readSightTargets(director.bossGuids, mesh.scale);
      // Gliding (from the jump's frame on), the shot lands at the track's yaw
      // where the group is: check there, not at the yaw the camera turns
      // through. Otherwise, where the camera is headed, steep shots also
      // checked from where its spring actually holds it.
      const gliding = key !== null && (jumped || this.directorGlide !== null);
      const checkYaw = gliding ? yaw : placedYaw;
      const checkX = gliding ? centreX - Math.sin(yaw) * ahead : goal.x;
      const checkZ = gliding ? centreZ - Math.cos(yaw) * ahead : goal.z;
      const floor = this.floorHeights.heightAt("director-shot", checkX, checkZ, this.cameraCeiling());
      let pose: { x: number; z: number; floor: number } | null = null;
      if (!gliding && !cutting) {
        pose = this.shotPose;
        pose.x = this.directorX.value;
        pose.z = this.directorZ.value;
        pose.floor = this.pivotFloor(pose.x, pose.z);
      }
      this.shotRaw = this.clearShot(checkX, floor, checkZ, goal.distance, checkYaw, pose);
      this.shotCheckAt = now + FOLLOW_SHOT_CHECK_MS;
      if (this.shotRaw.elevationDeg <= FOLLOW_STEEP_ELEVATION_DEG) this.shotShallow = this.shotRaw;
      if (this.shotRelease && releaseSteepShot(this.shotHold, this.shotRaw, now, this.shotShallow)) this.shotRelease = false;
    }
    const hold = holdShot(this.shotHold, this.shotRaw!.elevationDeg, this.shotRaw!.shortened, now);
    const shotElevation = hold.elevationDeg;
    const shotDistance = hold.shortened ? this.shortenedShot(goal.distance) : goal.distance;

    if (jumped) {
      if (now < this.directorCutUntil) {
        this.directorCutUntil = 0;
        this.directorSnapPending = true;
      } else if (!this.directorSnapPending) {
        const from = this.glideFrom;
        from.x = this.directorX.value;
        from.z = this.directorZ.value;
        from.distance = this.directorDistance.value;
        from.elevationDeg = this.directorElevation.value;
        from.vx = this.directorX.velocity;
        from.vz = this.directorZ.velocity;
        from.yaw = this.directorYaw.value;
        from.vyaw = this.directorYaw.velocity;
        // The turn's direction is fixed here (the short way now), and a track
        // lost mid-glide keeps this target rather than swinging back.
        this.glideTo.yaw = key ? unwrapNear(yaw, from.yaw) : from.yaw;
        const duration = glideDurationMs(Math.hypot(goal.x - from.x, goal.z - from.z), mesh.scale);
        // Started a frame back, so this frame already moves (no one-frame stall).
        this.directorGlide = { start: now - dt * 1000, duration, turn: glideTurnMs(this.glideTo.yaw - from.yaw, duration) };
      }
    }

    if (this.directorSnapPending) {
      this.directorSnapPending = false;
      this.directorGlide = null;
      // On the group, already moving with it, so the led spring has nothing to take back.
      const x = springs ? handOverFollowSpring(this.directorX, goal.x, springX, springs).value : snapDampedValue(this.directorX, goal.x);
      const z = springs ? handOverFollowSpring(this.directorZ, goal.z, springZ, springs).value : snapDampedValue(this.directorZ, goal.z);
      const distance = snapDampedValue(this.directorDistance, shotDistance);
      const elevation = snapDampedValue(this.directorElevation, shotElevation);
      const shotYaw = springs ? handOverFollowYaw(this.directorYaw, yaw, yawLed!, springs).value : snapDampedValue(this.directorYaw, yaw);
      this.placeDirectorCamera(x, z, this.directorReachFor(distance, dt, true), elevation, shotYaw);
      return false;
    }

    const glide = this.directorGlide;
    if (glide) {
      const to = this.glideTo;
      // Landing where the group is, at the track's yaw (not the yaw the camera is still turning from).
      to.x = key ? centreX - Math.sin(yaw) * ahead : goal.x;
      to.z = key ? centreZ - Math.cos(yaw) * ahead : goal.z;
      to.distance = shotDistance;
      to.elevationDeg = shotElevation;
      // The target follows the track near where it was (never flipping the
      // turn); without a track it keeps the yaw it was heading for.
      if (key) to.yaw = unwrapNear(yaw, to.yaw!);
      const t = Math.min(1, (now - glide.start) / glide.duration);
      const turnT = Math.min(1, (now - glide.start) / glide.turn);
      const lastX = this.directorX.value;
      const lastZ = this.directorZ.value;
      const lastYaw = this.directorYaw.value;
      const pose = glidePoseAt(this.glideFrom, to, t, this.glidePose, glide.duration, turnT, glide.turn);
      // The springs ride along (velocity too), so the springs, or another
      // jump's glide, carry on from here without a corner.
      snapDampedValue(this.directorX, pose.x);
      snapDampedValue(this.directorZ, pose.z);
      this.directorX.velocity = (pose.x - lastX) / dt;
      this.directorZ.velocity = (pose.z - lastZ) / dt;
      snapDampedValue(this.directorDistance, pose.distance);
      snapDampedValue(this.directorElevation, pose.elevationDeg);
      snapDampedValue(this.directorYaw, pose.yaw!);
      this.directorYaw.velocity = (pose.yaw! - lastYaw) / dt;
      if (t >= 1 && turnT >= 1) this.directorGlide = null;
      this.placeDirectorCamera(pose.x, pose.z, this.directorReachFor(pose.distance, dt, false), pose.elevationDeg, pose.yaw!);
      return true;
    }

    const smooth = springs ? springs.position : TARGET_SMOOTH_SECONDS;
    const x = smoothDamp(this.directorX, springX, smooth, dt);
    const z = smoothDamp(this.directorZ, springZ, smooth, dt);
    const distance = smoothDamp(this.directorDistance, shotDistance, springs ? springs.distance : DISTANCE_SMOOTH_SECONDS, dt);
    const elevation = smoothDamp(this.directorElevation, shotElevation, TARGET_SMOOTH_SECONDS, dt);
    const shotYaw = springs ? followYawStep(this.directorYaw, yawLed!, springs.yaw, dt) : snapDampedValue(this.directorYaw, yaw);
    const reach = this.directorReachFor(distance, dt, false);
    this.placeDirectorCamera(x, z, reach, elevation, shotYaw);
    const settled = Math.hypot(x - goal.x, z - goal.z) <= DIRECTOR_SETTLED * mesh.scale
      && Math.abs(distance - shotDistance) <= DIRECTOR_SETTLED * mesh.scale
      && Math.abs(reach - Math.min(distance, this.directorAllowed ?? distance)) <= DIRECTOR_SETTLED * mesh.scale
      && Math.abs(elevation - shotElevation) <= DIRECTOR_SETTLED
      && Math.abs(wrapAngle(shotYaw - yaw)) <= DIRECTOR_SETTLED_YAW;
    // Playing, the track keeps moving; paused, the line-of-sight hold may still release.
    return !settled || (key !== null && this.clock.playing) || this.shotHold.lowerSinceMs !== null;
  }

  // The distance the Director's camera sits at: `distance`, or nearer while
  // the last collision ray found a wall, easing in over
  // DIRECTOR_COLLISION_IN_SECONDS rather than in one frame.
  private directorReachFor(distance: number, dt: number, snap: boolean): number {
    const previous = this.directorWant;
    // Not held in by a wall last frame: the reach is just the distance.
    const free = previous === null || this.directorReach.value >= previous - 1e-4 * Math.max(1, previous);
    this.directorWant = distance;
    const allowed = Math.min(distance, this.directorAllowed ?? distance);
    if (snap || (free && allowed >= distance)) return snapDampedValue(this.directorReach, allowed);
    const smooth = allowed < this.directorReach.value ? DIRECTOR_COLLISION_IN_SECONDS : DISTANCE_SMOOTH_SECONDS;
    return Math.min(distance, smoothDamp(this.directorReach, allowed, smooth, dt));
  }

  // Steps a double-click move; returns whether it needs another frame.
  private updateCameraMove(now: number): boolean {
    const move = this.cameraMove;
    if (!move) return false;
    const t = Math.min(1, Math.max(0, (now - move.start) / DOUBLE_CLICK_MS));
    // easeInOutCubic.
    const eased = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    const target = this.controls.target.copy(move.from).lerp(move.to, eased);
    const distance = move.fromDistance + (move.toDistance - move.fromDistance) * eased;
    this.camera.position.copy(move.direction).multiplyScalar(distance).add(target);
    this.controls.update();
    this.constrainCamera();
    this.updateUnitScale();
    if (t < 1) return true;
    this.cameraMove = null;
    return false;
  }

  // The scene point under the pointer: a unit's body, else the mesh floor or
  // the ground plane. Null when the ray misses everything.
  private pickScenePoint(event: MouseEvent): { point: THREE.Vector3; guid: string | null } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const unitHit = this.raycaster.intersectObjects([...this.units.values()].filter((unit) => unit.floorSupported).map((unit) => unit.body), false)[0];
    if (unitHit) {
      const guid = (unitHit.object.userData.guid as string | undefined) ?? null;
      const object = guid ? this.units.get(guid) : undefined;
      return { point: (object?.base ?? unitHit.point).clone(), guid };
    }
    const mesh = this.dungeonMesh;
    if (mesh) {
      const hit = this.raycaster.intersectObject(mesh.group, true)[0];
      return hit ? { point: hit.point.clone(), guid: null } : null;
    }
    // Tiles: the ground is the y = 0 plane.
    const { origin, direction } = this.raycaster.ray;
    if (direction.y >= -1e-6) return null;
    const along = -origin.y / direction.y;
    const point = new THREE.Vector3().copy(direction).multiplyScalar(along).add(origin);
    const halfWidth = GROUND_WIDTH / 2;
    const halfDepth = (GROUND_WIDTH * this.aspect) / 2;
    if (Math.abs(point.x) > halfWidth || Math.abs(point.z) > halfDepth) return null;
    return { point, guid: null };
  }

  /**
   * Double-click: zoom in on what was clicked, keeping the current orbit
   * direction. A unit hands the shot to the Director, which then follows it;
   * the floor eases the camera there and leaves it to the user. Shift pulls
   * back instead, and empty sky does nothing.
   */
  private readonly handleDoubleClick = (event: MouseEvent) => {
    if (this.walk) return;
    clearTimeout(this.unitClickTimer);
    const hit = this.pickScenePoint(event);
    if (!hit) return;
    event.preventDefault();
    if (hit.guid && this.director && this.dungeonMesh) {
      this.directorSubject = hit.guid;
      this.engageDirector();
      this.requestRender();
      return;
    }
    const { target } = this.controls;
    const current = this.camera.position.distanceTo(target);
    const closest = this.dungeonMesh
      ? MIN_DOUBLE_CLICK_DISTANCE_YARDS * this.dungeonMesh.scale
      : this.controls.minDistance;
    const wanted = event.shiftKey ? current * DOUBLE_CLICK_OUT_FACTOR : Math.max(closest, current / 2);
    this.directorPaused = true;
    this.directorRunning = false;
    this.viewAnimation = null;
    this.cameraMove = {
      from: target.clone(),
      to: hit.point.clone(),
      fromDistance: current,
      toDistance: Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, wanted)),
      direction: this.camera.position.clone().sub(target).normalize(),
      start: performance.now(),
    };
    this.requestRender();
  };

  dispose() {
    this.disposed = true;
    if (this.followBuild) clearTimeout(this.followBuild.timer);
    if (this.floorBuild) clearTimeout(this.floorBuild.timer);
    this.unlockPointer();
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.controls.removeEventListener("change", this.handleControlsChange);
    this.controls.removeEventListener("start", this.handleControlsStart);
    this.controls.removeEventListener("end", this.handleControlsEnd);
    this.controls.dispose();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("webglcontextlost", this.handleContextLost);
    canvas.removeEventListener("pointermove", this.handlePointerMove);
    canvas.removeEventListener("pointerleave", this.handlePointerLeave);
    canvas.removeEventListener("dblclick", this.handleDoubleClick);
    canvas.removeEventListener("pointerdown", this.handlePointerDown);
    canvas.removeEventListener("pointerup", this.handlePointerUp);
    canvas.removeEventListener("pointercancel", this.handlePointerLoss);
    canvas.removeEventListener("lostpointercapture", this.handlePointerLoss);
    canvas.removeEventListener("wheel", this.handleWheel);
    canvas.removeEventListener("contextmenu", this.handleWalkContextMenu);
    if (this.walk) this.disposeAvatar(this.walk.avatar);
    this.walk = null;
    clearTimeout(this.presenceTimer);
    for (const line of this.targetLines) {
      line.geometry.dispose();
      line.material.map?.dispose();
      line.material.dispose();
    }
    this.planLayer.dispose();
    this.tokenTextures.dispose();
    this.tokenPlane.dispose();
    this.columnBox.dispose();
    this.tokenEdge.dispose();
    this.bossSpire.dispose();
    for (const presence of this.remotePresences.values()) this.disposeRemotePresence(presence);
    this.remotePresences.clear();
    clearTimeout(this.unitClickTimer);
    this.keyWindow.removeEventListener("keydown", this.handleKeyDown, { capture: true });
    this.keyWindow.removeEventListener("keyup", this.handleKeyUp);
    this.keyWindow.removeEventListener("blur", this.releaseKeys);
    for (const guid of [...this.units.keys()]) this.removeUnit(guid);
    this.clearDebugOverlays();
    for (const guid of [...this.plates.keys()]) this.removePlate(guid);
    this.clearGround();
    this.dungeonMeshRequest = null;
    // The renderer's disposal frees this scene's GPU copy of the (shared) mesh.
    this.dungeonMesh = null;
    for (const geometry of Object.values(this.geometries)) geometry.dispose();
    for (const mini of this.bossMinis.values()) {
      mini?.geometry.dispose();
      for (const material of new Set(mini?.materials ?? [])) {
        material.map?.dispose();
        material.dispose();
      }
    }
    this.beams.geometry.dispose();
    this.beams.material.dispose();
    this.ownerLines.geometry.dispose();
    this.ownerLines.material.dispose();
    this.trailLines.geometry.dispose();
    this.trailLines.material.dispose();
    this.deepBreathAreas.geometry.dispose();
    this.deepBreathAreas.material.dispose();
    this.deepBreathAreas.dispose();
    this.deepBreathLine.geometry.dispose();
    this.deepBreathLine.material.dispose();
    this.deepBreathPoints.geometry.dispose();
    this.deepBreathPoints.material.dispose();
    for (const pool of [this.rings, this.bolts, this.slashes, this.bars]) {
      pool.geometry.dispose();
      pool.material.dispose();
      pool.dispose();
    }
    for (const sprite of this.combatSprites) sprite.material.dispose();
    for (const { texture } of this.labelTextures.values()) texture.dispose();
    for (const sprite of [...this.castSprites, ...this.castArcs, ...this.castLabels]) sprite.material.dispose();
    for (const texture of [...this.arcTextures, ...this.cutArcTextures]) texture?.dispose();
    for (const texture of this.iconTextures.values()) {
      if (typeof texture === "object") texture.dispose();
    }
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }

  private addUnit(unit: MapScene3DUnit): UnitObject {
    const boss = unit.boss === true;
    const radius = boss ? BOSS_TOKEN_RADIUS : TOKEN_RADIUS[unit.kind];
    const overlay = (map: THREE.Texture | null, size: number, lift: number, opacity = 1) => {
      const mesh = new THREE.Mesh(this.tokenPlane, new THREE.MeshBasicMaterial({
        map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      }));
      mesh.scale.setScalar(size);
      mesh.position.y = lift;
      return mesh;
    };
    // The body is the disc (a flat plane) until a model loads into it.
    const bodyMaterial = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const body = new THREE.Mesh(this.tokenPlane, bodyMaterial);
    body.scale.setScalar(boss ? radius * TOKEN_PLANE.sigil : radius);
    const face = boss ? SIGIL_FACE : TOKEN_GROUND.underside + radius * TOKEN_THICKNESS;
    body.position.y = face;
    const edge = new THREE.Mesh(this.tokenEdge, new THREE.MeshBasicMaterial({ map: this.tokenTextures.edge(), transparent: true }));
    edge.scale.set(radius, face - TOKEN_GROUND.underside, radius);
    edge.position.y = face;
    edge.visible = !boss;
    const cone = overlay(null, radius * MARKS_SCALE, face + TOKEN_LIFT.marks);
    const coneMaterial = cone.material;
    const shadow = overlay(this.tokenTextures.shadow(), radius * TOKEN_PLANE.shadow, TOKEN_GROUND.shadow);
    const halo = overlay(null, radius * TOKEN_PLANE.halo, face + TOKEN_LIFT.halo);
    const pin = overlay(this.tokenTextures.halo("pinned"), radius * TOKEN_PLANE.pin, face + TOKEN_LIFT.halo);
    pin.material.color.setHex(HALO_COLORS.pinned);
    const arc = overlay(null, radius * TOKEN_PLANE.arc, face + TOKEN_LIFT.arc);
    const debuff = overlay(this.tokenTextures.debuffTint(), radius * DEBUFF_PLANE, face + TOKEN_LIFT.debuff);
    debuff.visible = false;
    const ticks = boss ? overlay(this.tokenTextures.sigilTicks(), radius * TOKEN_PLANE.ticks * TOKEN_PLANE.sigil, face + TOKEN_LIFT.marks) : null;
    let bossSpire: UnitToken["bossSpire"] = null;
    if (boss) {
      bossSpire = new THREE.Mesh(this.bossSpire, new THREE.MeshLambertMaterial({ color: ENEMY_RED, emissive: BOSS_SPIRE.glow, flatShading: true }));
      bossSpire.scale.setScalar(radius);
      bossSpire.position.y = face;
    }
    const group = new THREE.Group();
    group.userData.guid = unit.guid;
    body.userData.guid = unit.guid;
    group.add(shadow, edge, body, cone, debuff, arc, halo, pin);
    if (ticks) group.add(ticks);
    if (bossSpire) group.add(bossSpire);
    this.unitsGroup.add(group);
    const calloutMarker = unit.callout ? createUnitCalloutMarker(unit.callout, () => this.requestRender()) : null;
    if (calloutMarker) this.scene.add(calloutMarker);
    const object: UnitObject = {
      group,
      body,
      calloutMarker,
      calloutKey: unit.callout ? `${unit.callout.title}|${unit.callout.subtitle}|${unit.callout.marker}` : "",
      bodyMaterial,
      bodyMaterials: [bodyMaterial],
      coneMaterial,
      cone,
      token: { radius, face, edge, shadow, halo, pin, arc, debuff, ticks, sigil: null, chip: null, bossSpire },
      icon: unit.icon ?? null,
      boss,
      mini: false,
      healthFraction: unit.healthFraction ?? null,
      powerLevel: unit.power ?? null,
      owner: unit.owner,
      loggedFacing: unit.facing !== undefined,
      hitFacing: undefined,
      kind: unit.kind,
      name: unit.name,
      color: unit.color,
      textured: false,
      dead: false,
      base: new THREE.Vector3(),
      floorY: 0,
      drop: null,
      worldX: unit.worldX,
      worldY: unit.worldY,
      loggedZ: unit.z,
      sampleMs: unit.atMs,
      floorTracked: false,
      floorSupported: true,
      deathVisible: true,
      health: unit.health,
      bar: Boolean(unit.bar),
      miniatureUrl: unit.miniatureUrl,
      animationUrl: unit.animationUrl,
      gameModel: Boolean(unit.gameModel),
      locomotion: unit.locomotion ?? "Stand",
      animatedGameModel: null,
      flapWings: Boolean(unit.flapWings),
      flappingWhelp: null,
      mapScale: unit.mapScale ?? 1,
      worldHeight: unit.worldHeight,
      barHeight: BAR_HEIGHT,
      labelHeight: LABEL_HEIGHT,
      deadLift: DEAD_LIFT,
      modelBase: 0,
      trail: null,
      muted: unit.muted,
    };
    this.applyTokenFace(object);
    group.scale.setScalar(this.scaleOf(object));
    this.units.set(unit.guid, object);
    if (object.miniatureUrl && object.gameModel && object.animationUrl) {
      this.requestAnimatedGameModel(object);
    } else if (object.miniatureUrl) {
      const mini = this.requestBossMini(object.miniatureUrl, object.gameModel, object.mapScale, object.worldHeight);
      if (mini) this.applyBossMini(object, mini);
    }
    return object;
  }

  // Turns the unit (`facing` radians, or undefined for no known facing). The
  // disc's icon and the cast arc keep north up; the notch turns, and shows
  // only when the facing is known.
  private applyFacing(object: UnitObject, facing: number | undefined) {
    const angle = facing ?? 0;
    object.group.rotation.y = angle;
    if (!object.mini) object.body.rotation.y = -angle;
    object.token.arc.rotation.y = -angle;
    object.token.pin.rotation.y = -angle;
    object.cone.visible = facing !== undefined && (object.boss || !object.mini);
  }

  // Enemies with no logged facing turn toward whoever they last hit (kept
  // after the hit, so they do not snap back to north).
  private updateHitFacings() {
    const fx = this.effects?.fx;
    if (!fx) return;
    deriveLastHitTargets(fx, this.effectCursorMs, this.hitFacingSources, this.lastHitTargets);
    for (const [guid, targetGuid] of this.lastHitTargets) {
      const object = this.units.get(guid);
      const target = this.units.get(targetGuid);
      if (!object || !target || object.loggedFacing || object.dead) continue;
      const dx = target.base.x - object.base.x;
      const dz = target.base.z - object.base.z;
      if (dx * dx + dz * dz < 1e-8) continue;
      // Rotating -z (the notch) by θ about y gives (-sin θ, 0, -cos θ).
      object.hitFacing = Math.atan2(-dx, -dz);
      this.applyFacing(object, object.hitFacing);
    }
  }

  // The disc's face and the notch for the unit's colour, icon and death.
  private applyTokenFace(object: UnitObject) {
    const ring = object.dead ? DEAD_RING : object.color;
    object.coneMaterial.map = this.tokenTextures.facingMarks(object.boss ? ENEMY_RED : ring, object.boss);
    object.coneMaterial.color.setHex(object.dead && object.boss ? 0x777777 : 0xffffff);
    object.coneMaterial.needsUpdate = true;
    object.token.edge.material.color.set(ring);
    if (object.token.chip) {
      const chipMap = this.tokenTextures.disc(null, ring, object.dead, guardianWell(object.name));
      if (object.token.chip.material.map !== chipMap) {
        object.token.chip.material.map = chipMap;
        object.token.chip.material.needsUpdate = true;
      }
    }
    if (object.mini) return;
    const map = object.boss
      ? this.tokenTextures.sigil()
      : this.tokenTextures.disc(object.icon, ring, object.dead, object.kind === "hostile" ? "enemy" : object.kind === "pet" ? guardianWell(object.name) : null);
    if (object.bodyMaterial.map !== map) {
      object.bodyMaterial.map = map;
      object.bodyMaterial.needsUpdate = true;
    }
    object.bodyMaterial.color.setHex(object.boss && object.dead ? 0x777777 : 0xffffff);
  }

  private requestAnimatedGameModel(object: UnitObject) {
    const url = object.miniatureUrl;
    const animationUrl = object.animationUrl;
    if (!url || !animationUrl || object.animatedGameModel) return;
    const guid = object.group.userData.guid as string;
    this.bossMinisLoading++;
    void loadAnimatedGameModel(url).then((template) => {
      if (this.disposed || this.units.get(guid) !== object || object.miniatureUrl !== url || object.animationUrl !== animationUrl) return;
      const root = cloneSkinned(template.scene);
      const nativeHeight = Math.max(1e-3, template.box.max.y - template.box.min.y);
      let scale = publishedModelGeometryScale(true, nativeHeight, object.mapScale, object.worldHeight);
      const guardian = !object.boss && object.kind === "pet";
      if (guardian) scale *= Math.max(1, MIN_GUARDIAN_MODEL_HEIGHT / (nativeHeight * scale));
      root.scale.setScalar(scale);
      root.rotation.y = BOSS_MINI_YAW;
      const materials: MapBodyMaterial[] = [];
      root.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const clone = (source: THREE.Material) => {
          const material = source.clone() as MapBodyMaterial;
          material.transparent = true;
          materials.push(material);
          return material;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(clone) : clone(mesh.material);
      });
      for (const material of object.bodyMaterials) material.dispose();
      const hidden = new THREE.MeshLambertMaterial({ visible: false });
      object.body.material = hidden;
      object.bodyMaterial = materials[0] ?? hidden;
      object.bodyMaterials = [hidden, ...materials];
      object.textured = true;
      object.mini = true;
      object.body.scale.setScalar(1);
      object.body.position.y = 0;
      object.body.rotation.set(0, 0, 0);
      object.modelBase = guardian ? object.token.face : 0;
      root.position.y = object.modelBase - template.box.min.y * scale;
      object.body.add(root);
      this.applyRetainedModelLayout(object, template.box, scale);
      const clips = new Map(template.clips.map((clip) => [clip.name, clip]));
      object.animatedGameModel = {
        root,
        mixer: new THREE.AnimationMixer(root),
        clips,
        animationUrl,
        packRequested: false,
        packLoaded: false,
        packFailed: false,
        stateKey: null,
        clipName: null,
      };
      setBodyColor(object);
      this.applyTokenFace(object);
      this.requestRender();
    }).catch((error) => console.error("Failed to load animated game model", url, error)).finally(() => {
      this.bossMinisLoading--;
      this.requestRender();
    });
  }

  private applyRetainedModelLayout(object: UnitObject, nativeBox: THREE.Box3, scale: number) {
    const { token } = object;
    const guardian = !object.boss && object.kind === "pet";
    if (guardian) {
      if (!token.chip) {
        token.chip = new THREE.Mesh(this.tokenPlane, new THREE.MeshBasicMaterial({
          transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
        }));
        token.chip.scale.setScalar(token.radius);
        token.chip.position.y = token.face;
        object.group.add(token.chip);
      }
    } else {
      token.radius = MINI_TOKEN_RADIUS;
      token.edge.visible = false;
      token.face = TOKEN_GROUND.underside;
      token.halo.position.y = token.pin.position.y = token.face + TOKEN_LIFT.halo;
      token.arc.position.y = token.face + TOKEN_LIFT.arc;
      token.debuff.position.y = token.face + TOKEN_LIFT.debuff;
      token.debuff.scale.setScalar(MINI_TOKEN_RADIUS * DEBUFF_PLANE);
      object.cone.position.y = token.face + TOKEN_LIFT.marks;
      if (token.ticks) token.ticks.position.y = token.face + TOKEN_LIFT.marks;
      for (const [part, size] of [[token.halo, TOKEN_PLANE.halo], [token.pin, TOKEN_PLANE.pin], [token.arc, TOKEN_PLANE.arc], [token.shadow, TOKEN_PLANE.shadow]] as const) {
        part.scale.setScalar(MINI_TOKEN_RADIUS * size);
      }
      if (token.bossSpire) token.bossSpire.visible = false;
      if (object.boss && !token.sigil) {
        token.sigil = new THREE.Mesh(this.tokenPlane, new THREE.MeshBasicMaterial({
          map: this.tokenTextures.sigil(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        }));
        token.sigil.scale.setScalar(MINI_TOKEN_RADIUS * TOKEN_PLANE.sigil);
        token.sigil.position.y = token.face;
        token.ticks?.scale.setScalar(MINI_TOKEN_RADIUS * TOKEN_PLANE.sigil);
        object.group.add(token.sigil);
      }
      if (object.boss) object.cone.scale.setScalar(MINI_TOKEN_RADIUS * MARKS_SCALE);
      else object.cone.visible = false;
    }
    const top = object.modelBase + (nativeBox.max.y - nativeBox.min.y) * scale;
    object.barHeight = Math.max(BAR_HEIGHT, top + BOSS_MINI_BAR_GAP);
    object.labelHeight = object.barHeight + LABEL_HEIGHT - BAR_HEIGHT;
    // Static death fallback rotates -z into +y, so lift the back of the model
    // to the floor when a source Death clip is unavailable.
    object.deadLift = object.modelBase - nativeBox.min.z * scale;
  }

  private requestGameModelAnimationPack(object: UnitObject, model: AnimatedGameModel) {
    if (model.packRequested || model.packFailed) return;
    model.packRequested = true;
    const guid = object.group.userData.guid as string;
    this.bossMinisLoading++;
    void loadGameModelAnimationPack(model.animationUrl).then((clips) => {
      if (this.disposed || this.units.get(guid) !== object || object.animatedGameModel !== model) return;
      for (const clip of clips) model.clips.set(clip.name, clip);
      model.packLoaded = true;
      model.stateKey = null;
      this.requestRender();
    }).catch((error) => {
      // Do not retry every render frame. Changing the manifest URL recreates
      // the unit and permits a fresh request.
      model.packFailed = true;
      console.error("Failed to load game-model animation pack", model.animationUrl, error);
    }).finally(() => {
      this.bossMinisLoading--;
      this.requestRender();
    });
  }

  // Returns the published unit model if loaded, starting its load on first use.
  private requestBossMini(url: string, gameModel: boolean, mapScale: number, worldHeight?: number): BossMini | null {
    const cacheKey = `${gameModel ? "game" : "miniature"}:${worldHeight ?? "baseline"}:${mapScale}:${url}`;
    if (this.bossMinis.has(cacheKey)) return this.bossMinis.get(cacheKey) ?? null;
    this.bossMinis.set(cacheKey, null);
    this.bossMinisLoading++;
    void this.loadBossMiniCandidate(url, gameModel, mapScale, worldHeight).then((mini) => {
      this.bossMinisLoading--;
      if (!mini) return;
      if (this.disposed) {
        mini.geometry.dispose();
        for (const material of new Set(mini.materials ?? [])) {
          material.map?.dispose();
          material.dispose();
        }
        return;
      }
      this.bossMinis.set(cacheKey, mini);
      for (const object of this.units.values()) {
        if (object.miniatureUrl === url && object.gameModel === gameModel && object.mapScale === mapScale && object.worldHeight === worldHeight) this.applyBossMini(object, mini);
      }
      this.updatePlates();
      this.requestRender();
    });
    return null;
  }

  // Loads every primitive in a published model as plain float geometry, sized
  // and turned to face -z. Original models commonly split their creature skin
  // across several materials, so preserve a material group for each primitive.
  private async loadBossMiniCandidate(url: string, gameModel: boolean, mapScale: number, worldHeight?: number): Promise<BossMini | null> {
    const sourceMaterials: THREE.Material[] = [];
    try {
      const gltf = await (await gltfLoader()).loadAsync(url);
      // Legacy originals have no lazy animation pack, but still need their
      // Stand pose before baking. Flamewaker bind poses point the tail upward.
      if (gameModel) standingModelBounds(gltf.scene, gltf.animations);
      gltf.scene.updateMatrixWorld(true);
      const geometries: THREE.BufferGeometry[] = [];
      const sourceGeometries = new Set<THREE.BufferGeometry>();
      let allTextured = true;
      gltf.scene.traverse((child) => {
        const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;
        if (!mesh.isMesh) return;
        geometries.push(bakedGeometry(mesh));
        sourceGeometries.add(mesh.geometry);
        const source = Array.isArray(mesh.material) ? null : mesh.material;
        sourceMaterials.push(...(Array.isArray(mesh.material) ? mesh.material : [mesh.material]));
        if (!(source instanceof THREE.MeshStandardMaterial) || !source.map) allTextured = false;
      });
      for (const geometry of sourceGeometries) geometry.dispose();
      if (geometries.length === 0) {
        disposeModelMaterials(sourceMaterials);
        return null;
      }
      const mini = mergeGeometries(geometries, allTextured);
      for (const geometry of geometries) geometry.dispose();
      if (!mini) {
        disposeModelMaterials(sourceMaterials);
        return null;
      }
      const materials = allTextured
        ? sourceMaterials.map((material) => material as THREE.MeshStandardMaterial)
        : null;
      if (materials) {
        for (const material of new Set(materials)) material.map!.colorSpace = THREE.SRGBColorSpace;
      } else {
        disposeModelMaterials(sourceMaterials);
        sourceMaterials.length = 0;
      }
      mini.rotateY(BOSS_MINI_YAW);
      mini.computeBoundingBox();
      const nativeBox = mini.boundingBox!;
      const nativeHeight = Math.max(1e-3, nativeBox.max.y - nativeBox.min.y);
      const modelScale = publishedModelGeometryScale(gameModel, nativeHeight, mapScale, worldHeight);
      mini.scale(modelScale, modelScale, modelScale);
      mini.computeBoundingBox();
      if (gameModel) {
        mini.translate(0, -mini.boundingBox!.min.y, 0);
        mini.computeBoundingBox();
      }
      mini.computeBoundingSphere();
      const box = mini.boundingBox!;
      const barHeight = Math.max(BAR_HEIGHT, box.max.y + BOSS_MINI_BAR_GAP);
      const result = {
        geometry: mini,
        materials,
        barHeight,
        labelHeight: barHeight + LABEL_HEIGHT - BAR_HEIGHT,
        // Lying down turns -z into +y, so the back of the model rests on the ground.
        deadLift: -box.min.z,
      };
      sourceMaterials.length = 0;
      return result;
    } catch (error) {
      disposeModelMaterials(sourceMaterials);
      console.error("Failed to load published unit model", url, error);
      return null;
    }
  }

  private requestFlappingWhelp(object: UnitObject) {
    if (!object.flapWings || !object.miniatureUrl || object.flappingWhelp) return;
    const guid = object.group.userData.guid as string;
    const url = object.miniatureUrl;
    void loadFlappingWhelp(url).then((template) => {
      if (this.disposed || this.units.get(guid) !== object || object.miniatureUrl !== url) return;
      const stand = template.clips.find((clip) => clip.name === "Stand");
      if (!stand || stand.duration <= 0) return; // Keep the static model if the clip is absent.
      const wingLoop = loopingWhelpStand(stand);
      const root = cloneSkinned(template.scene);
      const box = new THREE.Box3().setFromObject(template.scene);
      const height = Math.max(1e-3, box.max.y - box.min.y);
      const scale = publishedModelGeometryScale(true, height, object.mapScale, object.worldHeight);
      root.scale.setScalar(scale);
      root.position.y = -box.min.y * scale;
      root.rotation.y = BOSS_MINI_YAW;
      const materials: MapBodyMaterial[] = [];
      root.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const clone = (source: THREE.Material) => {
          const material = source.clone() as MapBodyMaterial;
          material.transparent = true;
          materials.push(material);
          return material;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(clone) : clone(mesh.material);
      });
      for (const material of object.bodyMaterials) material.dispose();
      const hidden = new THREE.MeshLambertMaterial({ visible: false });
      object.body.material = hidden;
      object.bodyMaterial = materials[0] ?? hidden;
      object.bodyMaterials = [hidden, ...materials];
      object.textured = true;
      object.body.add(root);
      const mixer = new THREE.AnimationMixer(root);
      mixer.clipAction(wingLoop).play();
      object.flappingWhelp = { root, mixer, clipDuration: wingLoop.duration, phaseSeconds: parseInt(guid.slice(-4), 16) * 0.071 };
      setBodyColor(object);
      this.requestRender();
    }).catch((error) => console.error("Failed to animate Rookery Whelp", url, error));
  }

  private applyUnitModelMaterials(object: UnitObject, mini: BossMini) {
    const opacity = object.bodyMaterial.opacity;
    if (!mini.materials) {
      const material = object.bodyMaterial;
      material.map = null;
      material.depthWrite = opacity >= 1;
      material.polygonOffset = false;
      material.needsUpdate = true;
      object.body.material = material;
      object.bodyMaterials = [material];
      object.textured = false;
      return;
    }
    const materials = mini.materials.map((source) => {
      const material = source.clone();
      material.transparent = true;
      material.opacity = opacity;
      material.depthWrite = opacity >= 1;
      return material;
    });
    for (const material of object.bodyMaterials) material.dispose();
    object.body.material = materials.length === 1 ? materials[0]! : materials;
    object.bodyMaterial = materials[0]!;
    object.bodyMaterials = materials;
    object.textured = true;
  }

  private applyBossMini(object: UnitObject, mini: BossMini) {
    if (!object.boss && object.kind === "pet") {
      this.applyGuardianMini(object, mini);
      return;
    }
    object.mini = true;
    object.body.geometry = mini.geometry;
    object.body.scale.setScalar(1);
    object.body.position.y = 0;
    object.body.rotation.set(0, 0, 0);
    this.applyUnitModelMaterials(object, mini);
    const { token } = object;
    token.radius = MINI_TOKEN_RADIUS;
    token.edge.visible = false;
    // A model stands on the floor; its rings lie there too.
    token.face = TOKEN_GROUND.underside;
    token.halo.position.y = token.pin.position.y = token.face + TOKEN_LIFT.halo;
    token.arc.position.y = token.face + TOKEN_LIFT.arc;
    token.debuff.position.y = token.face + TOKEN_LIFT.debuff;
    token.debuff.scale.setScalar(MINI_TOKEN_RADIUS * DEBUFF_PLANE);
    object.cone.position.y = token.face + TOKEN_LIFT.marks;
    if (token.ticks) token.ticks.position.y = token.face + TOKEN_LIFT.marks;
    for (const [part, size] of [[token.halo, TOKEN_PLANE.halo], [token.pin, TOKEN_PLANE.pin], [token.arc, TOKEN_PLANE.arc], [token.shadow, TOKEN_PLANE.shadow]] as const) {
      part.scale.setScalar(MINI_TOKEN_RADIUS * size);
    }
    if (token.bossSpire) token.bossSpire.visible = false;
    if (object.boss && !token.sigil) {
      // The model stands on the sigil.
      token.sigil = new THREE.Mesh(this.tokenPlane, new THREE.MeshBasicMaterial({
        map: this.tokenTextures.sigil(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      }));
      token.sigil.scale.setScalar(MINI_TOKEN_RADIUS * TOKEN_PLANE.sigil);
      token.sigil.position.y = token.face;
      token.ticks?.scale.setScalar(MINI_TOKEN_RADIUS * TOKEN_PLANE.sigil);
      object.group.add(token.sigil);
    }
    if (object.boss) object.cone.scale.setScalar(MINI_TOKEN_RADIUS * MARKS_SCALE);
    else object.cone.visible = false;
    setBodyColor(object);
    object.barHeight = mini.barHeight;
    object.labelHeight = mini.labelHeight;
    object.deadLift = mini.deadLift;
    object.modelBase = 0;
    if (object.dead) object.body.position.y = mini.deadLift;
    this.requestFlappingWhelp(object);
  }

  // A guardian's model (a totem, a pet) keeps the guardian's disc as a chip
  // to stand on, with its ring, facing notch, halos and shadow at disc size;
  // a tiny model is grown to MIN_GUARDIAN_MODEL_HEIGHT.
  private applyGuardianMini(object: UnitObject, mini: BossMini) {
    const { token } = object;
    const box = mini.geometry.boundingBox!;
    const scale = Math.max(1, MIN_GUARDIAN_MODEL_HEIGHT / Math.max(1e-3, box.max.y - box.min.y));
    if (!token.chip) {
      token.chip = new THREE.Mesh(this.tokenPlane, new THREE.MeshBasicMaterial({
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      }));
      token.chip.scale.setScalar(token.radius);
      token.chip.position.y = token.face;
      object.group.add(token.chip);
    }
    object.mini = true;
    object.body.geometry = mini.geometry;
    object.body.scale.setScalar(scale);
    object.body.rotation.set(0, 0, 0);
    object.modelBase = token.face;
    object.deadLift = token.face + mini.deadLift * scale;
    object.body.position.y = object.dead ? object.deadLift : object.modelBase;
    if (object.dead) object.body.rotation.x = -Math.PI / 2;
    this.applyUnitModelMaterials(object, mini);
    setBodyColor(object);
    this.applyTokenFace(object);
    object.barHeight = Math.max(BAR_HEIGHT, token.face + box.max.y * scale + BOSS_MINI_BAR_GAP);
    object.labelHeight = object.barHeight + LABEL_HEIGHT - BAR_HEIGHT;
  }

  private removeUnit(guid: string) {
    const object = this.units.get(guid);
    if (!object) return;
    this.unitsGroup.remove(object.group);
    if (object.calloutMarker) {
      this.scene.remove(object.calloutMarker);
      object.calloutMarker.material.map?.dispose();
      object.calloutMarker.material.dispose();
    }
    if (object.animatedGameModel) {
      object.animatedGameModel.mixer.stopAllAction();
      object.animatedGameModel.mixer.uncacheRoot(object.animatedGameModel.root);
    }
    if (object.flappingWhelp) {
      object.flappingWhelp.mixer.stopAllAction();
      object.flappingWhelp.mixer.uncacheRoot(object.flappingWhelp.root);
    }
    for (const material of object.bodyMaterials) material.dispose();
    object.coneMaterial.dispose();
    const { token } = object;
    for (const part of [token.shadow, token.edge, token.halo, token.pin, token.arc, token.debuff, token.ticks, token.sigil, token.chip]) part?.material.dispose();
    token.bossSpire?.material.dispose();
    object.drop?.material.dispose();
    this.units.delete(guid);
    this.floorHeights.delete(guid);
    this.unitFloorHeights.delete(guid);
    const wobbling = this.wobbling.indexOf(object);
    if (wobbling >= 0) this.wobbling.splice(wobbling, 1);
    const lunging = this.lunging.indexOf(object);
    if (lunging >= 0) this.lunging.splice(lunging, 1);
    if (this.hoveredGuid === guid) {
      this.hoveredGuid = null;
      this.updateCursor();
    }
  }

  private updateRadialEffects(fx: EncounterEffects | null, cursorMs: number) {
    const radials = fx
      ? deriveActiveRadialEffects(fx, cursorMs, this.activeRadialEffects)
      : this.activeRadialEffects;
    if (!fx) radials.length = 0;
    const yardScale = this.yardScale();
    if (yardScale === null) {
      this.commitPool(this.radialRings, 0);
      this.commitPool(this.radialSpheres, 0);
      return;
    }

    let ringCount = 0;
    let sphereCount = 0;
    const filterGuids = this.effectOptions.filterGuids;
    for (const radial of radials) {
      const source = this.units.get(radial.source);
      if ((filterGuids && !filterGuids.has(radial.source)) || !source || !source.group.visible) continue;
      const radius = radial.radiusYards * yardScale * radial.progress;
      if (radius <= 0) continue;
      if (radial.shape === "sphere") {
        if (sphereCount >= MAX_RADIAL_EFFECTS) continue;
        this.matrix.makeScale(radius, radius, radius).setPosition(
          source.base.x,
          source.base.y + BEAM_HEIGHT * this.unitScale,
          source.base.z,
        );
        this.radialSpheres.setMatrixAt(sphereCount, this.matrix);
        this.radialSpheres.setColorAt(sphereCount, this.color.set(radial.color).multiplyScalar(1 - radial.progress));
        sphereCount++;
        continue;
      }
      if (ringCount >= MAX_RADIAL_EFFECTS) continue;
      this.matrix.makeScale(radius, 1, radius).setPosition(
        source.base.x,
        source.base.y + RADIAL_GROUND_LIFT * this.unitScale,
        source.base.z,
      );
      this.radialRings.setMatrixAt(ringCount, this.matrix);
      this.radialRings.setColorAt(ringCount, this.color.set(radial.color).multiplyScalar(1 - radial.progress));
      ringCount++;
    }
    this.commitPool(this.radialRings, ringCount);
    this.commitPool(this.radialSpheres, sphereCount);
  }

  private hideDeepBreath() {
    this.deepBreathAreas.count = 0;
    this.deepBreathAreas.visible = false;
    this.deepBreathLine.visible = false;
    this.deepBreathPoints.visible = false;
    this.deepBreathPathLock = null;
  }

  // Projects the authoritative ordered server targets into room space. Onyxia's
  // current position and facing never alter this fixed geometry.
  private setDeepBreathPath(primarySpellId: number, startMs: number): boolean {
    const mesh = this.dungeonMesh;
    const path = deepBreathPathForPrimarySpell(primarySpellId);
    if (!mesh || !path) return false;
    const projected = projectMapDebugPoints(path.points, path.mapId, mesh.bounds, this.aspect, GROUND_WIDTH);
    if (projected.length !== path.points.length || projected.length > MAX_DEEP_BREATH_POINTS) return false;

    const positions = new Float32Array(projected.length * 3);
    this.deepBreathAreaPositions.length = 0;
    for (let index = 0; index < projected.length; index++) {
      const point = projected[index];
      const floor = this.floorHeights.heightAt(`deep-breath-${path.key}-${index}`, point.x, point.z);
      const floorY = floor + DEEP_BREATH_GROUND_LIFT * mesh.scale;
      positions[index * 3] = point.x;
      positions[index * 3 + 1] = floorY;
      positions[index * 3 + 2] = point.z;
      this.deepBreathAreaPositions.push(new THREE.Vector3(point.x, floorY, point.z));
    }
    this.deepBreathLine.geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.deepBreathPoints.geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.deepBreathPathLock = { primarySpellId, startMs };
    return true;
  }

  /**
   * Keeps the complete server centerline visible while the chain advances, but
   * only shows the 30-yard damage circle for the ground spell resolving now.
   */
  private updateDeepBreath(fx: EncounterEffects | null, cursorMs: number) {
    if (this.effects?.mapId !== 249) {
      this.hideDeepBreath();
      return;
    }
    const breaths = fx
      ? deriveActiveDeepBreaths(fx, cursorMs, this.activeDeepBreaths, this.effects?.mapId)
      : this.activeDeepBreaths;
    if (!fx) breaths.length = 0;
    const breath = breaths[0];
    const yardScale = this.yardScale();
    if (!breath || yardScale === null) {
      this.hideDeepBreath();
      return;
    }

    const lock = this.deepBreathPathLock;
    if (!lock || lock.primarySpellId !== breath.routeSpellId || lock.startMs !== breath.startMs) {
      if (!this.setDeepBreathPath(breath.routeSpellId, breath.startMs)) {
        this.hideDeepBreath();
        return;
      }
    }
    const point = this.deepBreathAreaPositions[breath.pointIndex];
    if (!point) {
      this.hideDeepBreath();
      return;
    }
    const radius = ONYXIA_DEEP_BREATH_RADIUS_YARDS * yardScale;
    this.matrix.makeScale(radius, radius, radius);
    this.matrix.setPosition(point);
    this.deepBreathAreas.setMatrixAt(0, this.matrix);
    this.deepBreathAreas.count = 1;
    this.deepBreathAreas.instanceMatrix.needsUpdate = true;
    this.deepBreathAreas.material.opacity = DEEP_BREATH_AREA_OPACITY
      * Math.max(0, 1 - (cursorMs - breath.pointStartedMs) / DEEP_BREATH_POINT_LINGER_MS);
    this.deepBreathAreas.visible = true;
    this.deepBreathLine.visible = true;
    this.deepBreathPoints.visible = true;
  }

  // The whelps' Stand clip flaps even if the replay/video is paused. Their
  // skeletons are independent; the source geometry and textures are shared.
  private updateWhelpAnimations(now: number): boolean {
    let active = false;
    for (const object of this.units.values()) {
      const wing = object.flappingWhelp;
      if (!wing || object.dead || !object.group.visible) continue;
      wing.mixer.setTime((now / 1000 + wing.phaseSeconds) % wing.clipDuration);
      active = true;
    }
    return active;
  }

  private updateGameModelAnimations(fx: EncounterEffects | null, cursorMs: number): boolean {
    let visible = false;
    for (const object of this.units.values()) {
      const model = object.animatedGameModel;
      if (!model || !object.group.visible) continue;
      visible = true;
      const guid = object.group.userData.guid as string;
      const deadSinceMs = fx ? deathStartedAt(fx, guid, cursorMs) : null;
      const state = modelAnimationState(fx, guid, cursorMs, object.locomotion, this.unitCasts.has(guid), deadSinceMs);
      const clipName = selectModelAnimation(model.clips, state.candidates);
      const needsPack = state.candidates.some((candidate) => candidate !== "Stand")
        && (!clipName || !state.candidates.includes(clipName) || clipName === "Stand");
      if (needsPack) this.requestGameModelAnimationPack(object, model);
      const deathFallback = usesStaticDeathFallback(deadSinceMs, clipName, model.packLoaded || model.packFailed);
      object.body.rotation.x = deathFallback ? -Math.PI / 2 : 0;
      object.body.position.y = deathFallback ? object.deadLift : object.modelBase;
      if (!clipName) continue;
      const clip = model.clips.get(clipName);
      if (!clip || clip.duration <= 0) continue;
      if (model.stateKey !== state.key || model.clipName !== clipName) {
        model.mixer.stopAllAction();
        const action = model.mixer.clipAction(clip);
        action.reset();
        action.clampWhenFinished = !state.loop;
        action.setLoop(state.loop ? THREE.LoopRepeat : THREE.LoopOnce, state.loop ? Infinity : 1);
        action.play();
        model.stateKey = state.key;
        model.clipName = clipName;
      }
      const action = model.mixer.clipAction(clip);
      action.time = modelAnimationTimeSeconds(cursorMs, state.startedAtMs, clip.duration, state.loop);
      model.mixer.update(0);
    }
    return visible && this.clock.playing;
  }

  // Applies the effects at the effect clock's current time. Returns whether
  // another frame is needed to keep them animating.
  private updateEffects(now: number): boolean {
    for (const object of this.wobbling) {
      object.body.rotation.z = 0;
      for (const material of object.bodyMaterials) setMaterialEmissive(material, null);
    }
    this.wobbling.length = 0;
    for (const object of this.lunging) object.group.position.copy(object.base);
    this.lunging.length = 0;
    const fx = this.effects?.fx ?? null;
    const { clock } = this;
    const cursorMs = clock.playing ? clock.ms + Math.min(now - clock.at, MAX_EXTRAPOLATE_MS) * clock.speed : clock.ms;
    this.effectCursorMs = cursorMs;

    for (const object of this.units.values()) {
      const guid = object.group.userData.guid as string;
      const deadSinceMs = fx ? deathStartedAt(fx, guid, cursorMs) : null;
      this.setDead(object, deadSinceMs !== null);
      this.updateDeadUnitVisibility(object, deadSinceMs, cursorMs);
    }
    if (fx) deriveUnitCasts(fx, cursorMs, this.unitCasts);
    else this.unitCasts.clear();
    this.updateHitFacings();
    this.updateRadialEffects(fx, cursorMs);
    this.updateDeepBreath(fx, cursorMs);

    let beamCount = 0;
    let ringCount = 0;
    let boltCount = 0;
    let slashCount = 0;
    const active = fx ? deriveActiveEffects(fx, cursorMs, this.effectOptions, this.activeEffects) : this.activeEffects;
    if (!fx) active.length = 0;
    for (let index = 0; index < active.length; index++) {
      const effect = active[index];
      const target = this.units.get(effect.target);
      if (!target || !target.floorSupported) continue;
      const sourceUnit = effect.source ? this.units.get(effect.source) : undefined;
      if (sourceUnit && !sourceUnit.floorSupported) continue;
      const color = this.effectColor(effect.color);
      const fade = 1 - effect.progress;
      if (effect.type === "beam" || effect.type === "streak") {
        const source = effect.source ? this.units.get(effect.source) : undefined;
        if (!source) continue;
        // A short streak travelling from the source to the target: spells as
        // a thick bolt (thicker on crits), ranged autos as a thin line.
        const head = Math.min(1, effect.progress * 1.5);
        const tail = Math.max(0, head - 0.4);
        const from = source.base;
        const to = target.base;
        const lift = BEAM_HEIGHT * this.unitScale;
        const brightness = Math.min(1.5, fade * (0.6 + 0.4 * effect.intensity));
        const tailPoint = this.vector.set(from.x + (to.x - from.x) * tail, from.y + (to.y - from.y) * tail + lift, from.z + (to.z - from.z) * tail);
        const headPoint = this.vectorB.set(from.x + (to.x - from.x) * head, from.y + (to.y - from.y) * head + lift, from.z + (to.z - from.z) * head);
        if (effect.type === "beam") {
          const length = tailPoint.distanceTo(headPoint);
          if (boltCount >= MAX_EFFECT_PRIMITIVES || length <= 0) continue;
          const width = BOLT_WIDTH * (1 + 0.8 * (effect.intensity - 1)) * this.unitScale;
          this.quaternion.setFromUnitVectors(Z_AXIS, headPoint.sub(tailPoint).divideScalar(length));
          tailPoint.addScaledVector(headPoint, length / 2);
          this.matrix.compose(tailPoint, this.quaternion, this.scaleVector.set(width, width, length));
          this.bolts.setMatrixAt(boltCount, this.matrix);
          this.bolts.setColorAt(boltCount, this.color.copy(color).multiplyScalar(brightness));
          this.boltEffects[boltCount] = index;
          boltCount++;
          continue;
        }
        if (beamCount >= MAX_EFFECT_PRIMITIVES) continue;
        const offset = beamCount * 6;
        this.beamPositions[offset] = tailPoint.x;
        this.beamPositions[offset + 1] = tailPoint.y;
        this.beamPositions[offset + 2] = tailPoint.z;
        this.beamPositions[offset + 3] = headPoint.x;
        this.beamPositions[offset + 4] = headPoint.y;
        this.beamPositions[offset + 5] = headPoint.z;
        this.beamColors[offset] = color.r * brightness * 0.3;
        this.beamColors[offset + 1] = color.g * brightness * 0.3;
        this.beamColors[offset + 2] = color.b * brightness * 0.3;
        this.beamColors[offset + 3] = color.r * brightness;
        this.beamColors[offset + 4] = color.g * brightness;
        this.beamColors[offset + 5] = color.b * brightness;
        this.beamEffects[beamCount] = index;
        beamCount++;
      } else if (effect.type === "lunge") {
        // The attacker steps toward its target and back.
        const source = effect.source ? this.units.get(effect.source) : undefined;
        if (!source || source.dead || this.lunging.includes(source)) continue;
        const toward = this.vector.subVectors(target.base, source.base).setY(0);
        const distance = toward.length();
        if (distance <= 0) continue;
        const step = Math.sin(effect.progress * Math.PI) * Math.min(LUNGE_DISTANCE * this.unitScale, distance * 0.4);
        source.group.position.copy(source.base).addScaledVector(toward, step / distance);
        this.lunging.push(source);
      } else if (effect.type === "slash") {
        // An arc on the attacker's side of the target, sweeping across it.
        const source = effect.source ? this.units.get(effect.source) : undefined;
        if (!source || slashCount >= MAX_EFFECT_PRIMITIVES) continue;
        const angle = Math.atan2(-(source.base.z - target.base.z), source.base.x - target.base.x) + (effect.progress - 0.5) * 1.4;
        const radius = SLASH_RADIUS * (0.8 + 0.3 * effect.progress) * this.unitScale;
        this.matrix.makeRotationY(angle).scale(this.scaleVector.set(radius, 1, radius))
          .setPosition(target.base.x, target.base.y + SLASH_HEIGHT * this.unitScale, target.base.z);
        this.slashes.setMatrixAt(slashCount, this.matrix);
        this.slashes.setColorAt(slashCount, this.color.copy(color).multiplyScalar(fade * Math.min(2, 0.7 + 0.5 * effect.intensity)));
        this.slashEffects[slashCount] = index;
        slashCount++;
      } else if (effect.type === "hit") {
        if (target.dead) continue;
        // Damped shake about the unit's facing axis plus an emissive flash.
        target.body.rotation.z = Math.sin(effect.progress * Math.PI * 6) * 0.3 * fade * Math.min(2, effect.intensity);
        for (const material of target.bodyMaterials) {
          setMaterialEmissive(material, color, fade * 0.6 * Math.min(2, effect.intensity));
        }
        if (!this.wobbling.includes(target)) this.wobbling.push(target);
      } else if (ringCount < MAX_EFFECT_PRIMITIVES) {
        // "impact": a small quick burst under a melee ability's target;
        // "heal": a ring rising up the healed target, sized by the healing
        // (bigger and gold on crits).
        const radius = (effect.type === "heal"
          ? (0.9 + 0.4 * effect.progress) * (0.5 + 0.5 * effect.intensity)
          : 0.6 + 1.8 * effect.progress) * this.unitScale;
        const brightness = fade * (effect.type === "impact" ? 1.2 : 1);
        const position = target.base;
        const y = position.y + (effect.type === "heal" ? (0.2 + 2.4 * effect.progress) * this.unitScale : 0.05);
        this.matrix.makeScale(radius, 1, radius).setPosition(position.x, y, position.z);
        this.rings.setMatrixAt(ringCount, this.matrix);
        this.rings.setColorAt(ringCount, this.color.copy(color).multiplyScalar(brightness));
        this.ringEffects[ringCount] = index;
        ringCount++;
      }
    }

    this.beams.geometry.setDrawRange(0, beamCount * 2);
    this.beams.geometry.attributes.position.needsUpdate = beamCount > 0;
    this.beams.geometry.attributes.color.needsUpdate = beamCount > 0;
    // Raycasts compute bounds lazily; they change every frame.
    this.beams.geometry.boundingSphere = null;
    this.commitPool(this.rings, ringCount);
    this.commitPool(this.bolts, boltCount);
    this.commitPool(this.slashes, slashCount);
    // Icons first: combat text on a unit with icons floats above them.
    this.updateCastIcons(fx, cursorMs);
    this.updateCombatText(fx, cursorMs);
    const modelsAnimating = this.updateGameModelAnimations(fx, cursorMs);
    return (fx !== null && clock.playing) || modelsAnimating;
  }

  private updateCombatText(fx: EncounterEffects | null, cursorMs: number) {
    const sources = this.effects?.combatTextGuids ?? null;
    const healGuids = this.effects?.healTextGuids ?? null;
    const any = Boolean(fx && ((sources && sources.size > 0) || (healGuids && healGuids.size > 0)));
    const texts = any
      ? deriveCombatText(fx!, cursorMs, sources, healGuids, this.effects?.suppressNameGuids ?? null, this.effectOptions, MAX_COMBAT_TEXT, this.combatText)
      : this.combatText;
    if (!any) texts.length = 0;
    let shown = 0;
    for (const text of texts) {
      const target = this.units.get(text.target);
      if (!target || !target.group.visible) continue;
      const sprite = this.combatSprites[shown];
      const label = this.labelTexture(text.text, this.effects!.resolveColor(text.color), text.crit);
      if (sprite.material.map !== label.texture) {
        sprite.material.map = label.texture;
        sprite.material.needsUpdate = true;
      }
      sprite.material.opacity = 1 - text.progress * text.progress;
      const height = COMBAT_TEXT_HEIGHT * (text.crit ? 1.25 : 1) * this.unitScale;
      sprite.scale.set(height * label.aspect, height, 1);
      // Float up from above the bar (or the unit's cast icons); stagger
      // labels on the same target.
      const iconTop = this.castIconTops.get(text.target);
      const start = iconTop !== undefined ? iconTop + CAST_ICON_TOP_GAP : target.labelHeight + 0.5;
      const lift = (start + 2 * text.progress + (shown % 3) * 1.2) * this.scaleOf(target);
      sprite.position.set(target.base.x, target.base.y + lift, target.base.z);
      sprite.visible = true;
      shown++;
    }
    for (let index = shown; index < MAX_COMBAT_TEXT; index++) this.combatSprites[index].visible = false;
  }

  private updateCastIcons(fx: EncounterEffects | null, cursorMs: number) {
    const castIcons = this.effects?.castIcons;
    const on = Boolean(fx && castIcons && castIcons.guids.size > 0);
    const icons = on
      ? deriveCastIcons(fx!, cursorMs, castIcons!.guids, Math.min(MAX_CAST_ICONS, this.effectOptions.maxEffects), this.castIcons, {
        priorityGuids: castIcons!.priorityGuids,
        enemyGuids: castIcons!.enemyGuids,
        filterGuids: this.effectOptions.filterGuids,
        isProc: castIcons!.isProc,
        isCooldown: castIcons!.isCooldown,
      })
      : this.castIcons;
    if (!on) icons.length = 0;
    const right = this.vectorB.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    let visible = 0;
    for (const icon of icons) {
      if (this.units.get(icon.caster)?.group.visible) visible++;
    }
    const baseSize = CAST_ICON_SIZE * (visible > CAST_ICON_CROWDED ? CAST_ICON_CROWDED_SCALE : 1);
    this.castIconTops.clear();
    // Every pooled sprite starts each frame in colour, upright and untinted,
    // so scrubbing back before an interrupt shows the colour icon again.
    for (const sprite of this.castSprites) {
      sprite.material.userData.saturation.value = 1;
      sprite.material.rotation = 0;
      sprite.material.color.setHex(0xffffff);
    }
    let shown = 0;
    for (let index = 0; index < icons.length; index++) {
      const icon = icons[index];
      const caster = this.units.get(icon.caster);
      if (!caster || !caster.group.visible) continue;
      // The question mark stands in while the icon loads or after it failed.
      const texture = this.iconTexture(castIcons!.iconUrl(icon.spellId)) ?? this.iconTexture(castIcons!.placeholderUrl);
      if (!texture) continue;
      const sprite = this.castSprites[shown];
      const arc = this.castArcs[shown];
      const material = sprite.material;
      if (material.map !== texture) {
        material.map = texture;
        material.needsUpdate = true;
      }
      let scale = 1;
      let opacity = 1;
      let rotation = 0;
      let arcTexture: THREE.CanvasTexture | null = null;
      let arcOpacity = 0;
      let flash = false;
      let label = false;
      if (icon.phase === "casting") {
        // Grows in, then holds while the outline sweeps round with the cast.
        scale = icon.elapsedMs < CAST_ICON_GROW_MS
          ? CAST_ICON_GROW_FROM + (1 - CAST_ICON_GROW_FROM) * easeOutCubic(icon.elapsedMs / CAST_ICON_GROW_MS)
          : 1;
        const step = Math.floor(icon.progress * CAST_ARC_STEPS);
        if (step > 0) {
          arcTexture = this.arcTexture(step, false);
          arcOpacity = CAST_ARC_OPACITY;
        }
      } else if (icon.phase === "instant") {
        // Pops as the cast goes off with a white ring flash, then fades.
        const pop = icon.elapsedMs / CAST_ICON_POP_MS;
        if (pop < 0.35) scale = 1 + (CAST_ICON_POP_SCALE - 1) * easeOutCubic(pop / 0.35);
        else if (pop < 1) scale = CAST_ICON_POP_SCALE - (CAST_ICON_POP_SCALE - 1) * easeOutBack((pop - 0.35) / 0.65, 1.7);
        opacity = 1 - icon.progress * icon.progress;
        if (icon.elapsedMs < CAST_ICON_FLASH_MS) {
          arcTexture = this.arcTexture(CAST_ARC_STEPS, false);
          arcOpacity = 1 - icon.elapsedMs / CAST_ICON_FLASH_MS;
          flash = true;
        }
      } else {
        // Interrupted: the icon bumps, drains to grey and wiggles; the
        // outline freezes where the cast was cut, then everything fades.
        const elapsed = icon.elapsedMs;
        const lingerMs = icon.enemy ? INTERRUPTED_ICON_MS : INTERRUPTED_PLAYER_ICON_MS;
        if (elapsed < INTERRUPT_IMPACT_MS) {
          const impact = elapsed / INTERRUPT_IMPACT_MS;
          scale = impact < 0.5
            ? 1 + (INTERRUPT_IMPACT_SCALE - 1) * easeOutCubic(impact / 0.5)
            : INTERRUPT_IMPACT_SCALE - (INTERRUPT_IMPACT_SCALE - 1) * easeOutBack((impact - 0.5) / 0.5, 1.7);
        }
        const grey = 1 - (1 - Math.min(1, elapsed / INTERRUPT_GREY_MS)) ** 2;
        material.userData.saturation.value = 1 - grey;
        material.color.setScalar(1 - (1 - INTERRUPT_BRIGHTNESS) * grey);
        if (elapsed < INTERRUPT_WIGGLE_MS) {
          const wiggle = elapsed / INTERRUPT_WIGGLE_MS;
          rotation = Math.sin(wiggle * Math.PI * 6) * INTERRUPT_WIGGLE * (1 - wiggle);
        }
        const fadeFrom = lingerMs - INTERRUPT_FADE_MS;
        if (elapsed > fadeFrom) {
          const fade = ((elapsed - fadeFrom) / INTERRUPT_FADE_MS) ** 2;
          opacity = 1 - fade;
          scale *= 1 - (1 - INTERRUPT_SHRINK) * fade;
        }
        const step = Math.floor(icon.cutProgress * CAST_ARC_STEPS);
        if (step > 0) {
          arcTexture = this.arcTexture(step, true);
          arcOpacity = 1;
        }
        label = icon.enemy && elapsed < INTERRUPT_LABEL_MS;
      }
      if (icon.cooldown && !arcTexture) {
        arcTexture = this.arcTexture(CAST_ARC_STEPS, false);
        arcOpacity = 1;
      }
      material.opacity = opacity;
      material.rotation = rotation;
      const iconSize = baseSize * (icon.cooldown ? COOLDOWN_ICON_SCALE : 1);
      const size = iconSize * scale * this.unitScale;
      sprite.scale.set(size, size, 1);
      // Directly above the health bar; the newest icon on a caster is
      // centred and an older one sits to its right.
      let slot = 0;
      for (let previous = 0; previous < index; previous++) {
        if (icons[previous].caster === icon.caster) slot++;
      }
      const bottom = caster.barHeight + CAST_ICON_BAR_GAP;
      const casterScale = this.scaleOf(caster);
      sprite.position.set(caster.base.x, caster.base.y + (bottom + iconSize / 2) * casterScale, caster.base.z)
        .addScaledVector(right, slot * baseSize * 1.1 * this.unitScale);
      sprite.visible = true;
      if (arcTexture) {
        const arcMaterial = arc.material;
        if (arcMaterial.map !== arcTexture) {
          arcMaterial.map = arcTexture;
          arcMaterial.needsUpdate = true;
        }
        const blending = flash ? THREE.AdditiveBlending : THREE.NormalBlending;
        if (arcMaterial.blending !== blending) {
          arcMaterial.blending = blending;
          arcMaterial.needsUpdate = true;
        }
        arcMaterial.opacity = arcOpacity * opacity;
        // A cooldown's ring is gold; the cut-off part of an interrupt keeps its own colours.
        arcMaterial.color.set(icon.cooldown && icon.phase !== "interrupted" ? COOLDOWN_ICON_COLOR : "#ffffff");
        arc.scale.set(size * CAST_ARC_SIZE, size * CAST_ARC_SIZE, 1);
        arc.position.copy(sprite.position);
        arc.visible = true;
      } else {
        arc.visible = false;
      }
      let top = bottom + iconSize;
      const labelSprite = this.castLabels[shown];
      if (label) {
        const text = this.labelTexture("Interrupted", INTERRUPT_LABEL_COLOR, false);
        if (labelSprite.material.map !== text.texture) {
          labelSprite.material.map = text.texture;
          labelSprite.material.needsUpdate = true;
        }
        labelSprite.material.opacity = opacity;
        const height = INTERRUPT_LABEL_HEIGHT * this.unitScale;
        labelSprite.scale.set(height * text.aspect, height, 1);
        labelSprite.position.copy(sprite.position).setY(caster.base.y + (top + 0.1) * casterScale);
        labelSprite.visible = true;
        top += 0.1 + INTERRUPT_LABEL_HEIGHT;
      } else {
        labelSprite.visible = false;
      }
      this.castIconTops.set(icon.caster, Math.max(this.castIconTops.get(icon.caster) ?? 0, top));
      this.castSpriteIcons[shown] = index;
      shown++;
    }
    for (let index = shown; index < MAX_CAST_ICONS; index++) {
      this.castSprites[index].visible = false;
      this.castArcs[index].visible = false;
      this.castLabels[index].visible = false;
    }
    // Nameplates sit above their unit's icons.
    this.updatePlates();
  }

  // The cast outline traced `step / CAST_ARC_STEPS` of the way round,
  // clockwise from 12 o'clock (grey with a red tick at the end when `cut`);
  // created on first use and kept.
  private arcTexture(step: number, cut: boolean): THREE.CanvasTexture {
    const textures = cut ? this.cutArcTextures : this.arcTextures;
    let texture = textures[step];
    if (!texture) {
      texture = createArcTexture(step / CAST_ARC_STEPS, cut);
      textures[step] = texture;
    }
    return texture;
  }

  /** Starts loading cast icons ahead of their first draw, through the same cache as iconTexture. */
  preloadIcons(urls: readonly string[]) {
    // Newest insert is most recently used, so walk backwards: the earliest
    // urls end up freshest and are the last to be evicted.
    for (let i = Math.min(urls.length, MAX_ICON_TEXTURES) - 1; i >= 0; i--) {
      if (this.disposed) return;
      this.iconTexture(urls[i]!);
    }
  }

  // The icon's texture once loaded, starting the load on first use; null
  // while loading or after a failed load (retried after ICON_RETRY_MS).
  private iconTexture(url: string): THREE.Texture | null {
    const cached = this.iconTextures.get(url);
    if (cached !== undefined && !(typeof cached === "number" && performance.now() - cached >= ICON_RETRY_MS)) {
      // Re-insert to keep the cache in least-recently-used order.
      this.iconTextures.delete(url);
      this.iconTextures.set(url, cached);
      return typeof cached === "object" ? cached : null;
    }
    this.iconTextures.delete(url);
    this.iconTextures.set(url, "loading");
    this.textureLoader.load(corsTextureUrl(url), (texture) => {
      if (this.disposed || this.iconTextures.get(url) !== "loading") {
        texture.dispose();
        return;
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      this.iconTextures.set(url, texture);
      this.requestRender();
    }, undefined, () => {
      if (this.disposed || this.iconTextures.get(url) !== "loading") return;
      this.iconTextures.set(url, performance.now());
      this.requestRender();
    });
    if (this.iconTextures.size > MAX_ICON_TEXTURES) {
      // Evict the least recently used icon that is not on screen.
      for (const [oldestUrl, oldest] of this.iconTextures) {
        if (typeof oldest === "object" && this.castSprites.some((sprite) => sprite.visible && sprite.material.map === oldest)) continue;
        if (typeof oldest === "object") oldest.dispose();
        this.iconTextures.delete(oldestUrl);
        break;
      }
    }
    return null;
  }

  private labelTexture(text: string, color: string, crit: boolean) {
    const key = `${text}|${color}|${crit}`;
    let label = this.labelTextures.get(key);
    if (label) {
      // Re-insert to keep the cache in least-recently-used order.
      this.labelTextures.delete(key);
      this.labelTextures.set(key, label);
      return label;
    }
    label = createTextTexture(crit ? `${text}!` : text, color);
    this.labelTextures.set(key, label);
    if (this.labelTextures.size > MAX_LABEL_TEXTURES) {
      const [oldestKey, oldest] = this.labelTextures.entries().next().value!;
      // Still drawn this frame by another sprite? Keep it one more round.
      if (![...this.combatSprites, ...this.castLabels].some((sprite) => sprite.material.map === oldest.texture)) {
        oldest.texture.dispose();
        this.labelTextures.delete(oldestKey);
      }
    }
    return label;
  }

  // Reports the spell effect under the pointer when it changes.
  private updateEffectHover() {
    let hit: { effect: ActiveEffect | null; key: string } | null = null;
    let iconSprite: THREE.Sprite | null = null;
    if (this.pointerInside && this.effects) {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      // Cast icons draw over everything, so they are picked first.
      for (let index = 0; index < MAX_CAST_ICONS; index++) {
        const sprite = this.castSprites[index];
        if (!sprite.visible || this.raycaster.intersectObject(sprite, false).length === 0) continue;
        const icon = this.castIcons[this.castSpriteIcons[index]];
        if (!icon) continue;
        Object.assign(this.castIconCast, { caster: icon.caster, spellId: icon.spellId, spellName: icon.spellName, phase: icon.phase });
        hit = { effect: null, key: `icon|${icon.caster}|${icon.spellId}` };
        iconSprite = sprite;
        break;
      }
    }
    if (!hit && this.pointerInside && this.effects) {
      this.raycaster.params.Line.threshold = 0.4 * this.unitScale;
      const pools: [THREE.Object3D, Int16Array][] = [
        [this.bolts, this.boltEffects],
        [this.beams, this.beamEffects],
        [this.slashes, this.slashEffects],
        [this.rings, this.ringEffects],
      ];
      for (const [object, effects] of pools) {
        const intersection = this.raycaster.intersectObject(object, false)[0];
        if (!intersection) continue;
        const primitive = intersection.instanceId ?? Math.floor((intersection.index ?? 0) / 2);
        const effect = this.activeEffects[effects[primitive]];
        if (!effect || (effect.spellId == null && !effect.spellName)) continue;
        hit = { effect, key: `${effect.type}|${effect.source}|${effect.target}|${effect.eventMs}` };
        break;
      }
    }
    if ((hit?.key ?? "") === this.hoveredEffectKey) return;
    this.hoveredEffectKey = hit?.key ?? "";
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (hit && !hit.effect && iconSprite) {
      const projected = this.vector.copy(iconSprite.position).project(this.camera);
      const cast = this.castIconCast;
      this.onEffectHover({
        eventKind: cast.phase === "casting" ? "cast_start" : cast.phase === "interrupted" ? "interrupt" : "cast_go",
        spellId: cast.spellId,
        spellName: cast.spellName,
        amount: 0,
        x: (projected.x + 1) / 2 * rect.width,
        y: (1 - projected.y) / 2 * rect.height,
      });
      return;
    }
    const target = hit?.effect ? this.units.get(hit.effect.target) : undefined;
    if (!hit?.effect || !target) {
      this.onEffectHover(null);
      return;
    }
    const projected = this.vector.copy(target.base).setY(target.base.y + BEAM_HEIGHT * this.unitScale).project(this.camera);
    this.onEffectHover({
      eventKind: hit.effect.eventKind,
      spellId: hit.effect.spellId,
      spellName: hit.effect.spellName,
      amount: hit.effect.amount,
      x: (projected.x + 1) / 2 * rect.width,
      y: (1 - projected.y) / 2 * rect.height,
    });
  }

  private createPool(geometry: THREE.BufferGeometry, material: THREE.MeshBasicMaterial, size: number) {
    const pool = new THREE.InstancedMesh(geometry, material, size);
    pool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Allocate the colour buffer once, up front.
    for (let index = 0; index < size; index++) pool.setColorAt(index, this.color.setRGB(0, 0, 0));
    pool.count = 0;
    pool.frustumCulled = false;
    return pool;
  }

  private commitPool(pool: THREE.InstancedMesh, count: number) {
    pool.count = count;
    pool.boundingSphere = null;
    if (count === 0) return;
    pool.instanceMatrix.needsUpdate = true;
    pool.instanceColor!.needsUpdate = true;
  }

  // Health bars above the units, facing the camera at a constant screen size,
  // with a thin power strip under the health while the unit is alive and has
  // power, over the declutter's picks; players' are smaller. Units with a nameplate (hovered,
  // selected, its target chain, pinned) show their health there instead.
  private updateBars() {
    // Sizes for the bar being drawn: players' are smaller.
    let width = 0;
    let thickness = 0;
    let padding = 0;
    let strip = 0;
    let stripGap = 0;
    const right = this.vectorB.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = this.vectorC.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    let count = 0;
    // The bar's lift above the unit's base, in scene units.
    let barLift = BAR_HEIGHT;
    const fx = this.effects?.fx ?? null;
    // `down`: how far below the health bar's centre, across the screen.
    const quad = (base: THREE.Vector3, from: number, to: number, quadWidth: number, quadHeight: number, color: THREE.Color | number, down = 0) => {
      const center = this.vector.copy(base).setY(base.y + barLift).addScaledVector(right, ((from + to) / 2 - 0.5) * width).addScaledVector(up, -down);
      this.matrix.compose(center, this.camera.quaternion, this.scaleVector.set(quadWidth, quadHeight, 1));
      this.bars.setMatrixAt(count, this.matrix);
      this.bars.setColorAt(count, typeof color === "number" ? this.color.setHex(color) : color);
      count++;
    };
    // A unit with a nameplate shows its health and power there instead.
    const plated = this.plateGuids();
    for (const [guid, object] of this.units) {
      const { health } = object;
      if (!object.bar || plated.has(guid) || !object.group.visible || !health || count + BAR_QUADS > BAR_POOL_SIZE) continue;
      const dead = health.dead || object.dead;
      barLift = object.barHeight * this.scaleOf(object);
      const size = this.unitScale * (object.kind === "player" ? PLAYER_BAR_SCALE : 1);
      width = BAR_WIDTH * size;
      thickness = BAR_THICKNESS * size;
      padding = BAR_PADDING * size;
      strip = POWER_STRIP_THICKNESS * size;
      stripGap = POWER_STRIP_GAP * size;
      const fraction = health.max > 0 ? Math.min(1, Math.max(0, health.current / health.max)) : 0;
      const absorb = health.max > 0 ? Math.min(1 - fraction, Math.max(0, health.absorb / health.max)) : 0;
      // From the effect clock while effects run, so the chunk shrinks
      // smoothly between replay ticks; the tick's value otherwise.
      const gain = fx ? deriveRecentHealGain(fx, object.group.userData.guid as string, this.effectCursorMs) : health.healGain ?? 0;
      const healed = health.max > 0 ? Math.min(fraction, Math.max(0, gain / health.max)) : 0;
      const power = dead ? null : object.powerLevel;
      // The backing grows down to hold the power strip.
      const below = power ? stripGap + strip : 0;
      quad(object.base, 0, 1, width + padding, thickness + padding + below, dead ? BAR_DEAD : BAR_BACKGROUND, below / 2);
      if (dead) continue;
      if (fraction > 0) quad(object.base, 0, fraction, width * fraction, thickness, this.color.setStyle(healthBarColor(fraction)));
      if (healed > 0) quad(object.base, fraction - healed, fraction, width * healed, thickness, BAR_HEAL);
      if (absorb > 0) quad(object.base, fraction, fraction + absorb, width * absorb, thickness, BAR_ABSORB);
      if (power && power.fraction > 0) {
        quad(object.base, 0, power.fraction, width * power.fraction, strip, this.color.setStyle(power.color), (thickness + strip) / 2 + stripGap);
      }
    }
    this.commitPool(this.bars, count);
  }

  // Slain totems disappear immediately. Dead non-boss enemies leave their
  // ground frame behind while the loaded 3D model and its shadow fade together.
  // Boss corpses stay fully visible.
  private updateDeadUnitVisibility(object: UnitObject, deadSinceMs: number | null, cursorMs: number) {
    const hostileModel = object.mini && object.kind === "hostile";
    const state = deadUnitVisualState(deadSinceMs, cursorMs, {
      boss: object.boss,
      hostileModel,
      totem: object.kind === "pet" && guardianWell(object.name) === "totem",
    });
    object.deathVisible = state.unitVisible;
    object.group.visible = state.unitVisible && object.floorSupported;
    if (!hostileModel) return;
    object.body.visible = state.modelOpacity > 0;
    for (const material of object.bodyMaterials) {
      material.opacity = state.modelOpacity;
      material.depthWrite = state.modelOpacity >= 1;
    }
    object.token.shadow.material.opacity = state.shadowOpacity;
  }

  // Slain units: a model lies down, grey; a disc greys with a skull. Until resurrected.
  private setDead(object: UnitObject, dead: boolean) {
    if (object.dead === dead) return;
    object.dead = dead;
    if (object.mini) {
      // Retained skinned models use their source Death clip; static flattened
      // models still lie down because they have no skeleton to pose.
      if (!object.animatedGameModel) {
        object.body.rotation.x = dead ? -Math.PI / 2 : 0;
        object.body.position.y = dead ? object.deadLift : object.modelBase;
      }
      setBodyColor(object);
    }
    this.applyTokenFace(object);
  }

  private effectColor(css: string): THREE.Color {
    let color = this.effectColors.get(css);
    if (!color) {
      color = new THREE.Color(this.effects?.resolveColor(css) ?? css);
      this.effectColors.set(css, color);
    }
    return color;
  }

  private clearGround() {
    for (const child of [...this.groundGroup.children]) {
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
      this.groundGroup.remove(mesh);
    }
  }

  // The units with a nameplate: the hovered unit, the selected unit, its
  // target, their target and pinned units.
  private plateGuids(): Set<string> {
    const { roles } = this;
    const guids = new Set<string>(roles.pinned);
    for (const guid of [roles.selected, roles.target, roles.targetsTarget, this.hoveredGuid]) {
      if (guid) guids.add(guid);
    }
    return guids;
  }

  // Nameplates: name, health, power and cast, live, at a fixed screen size.
  private updatePlates() {
    const wanted = this.plateGuids();
    for (const guid of [...this.plates.keys()]) {
      const object = this.units.get(guid);
      if (!wanted.has(guid) || !object || !object.group.visible) this.removePlate(guid);
    }
    for (const guid of wanted) {
      const object = this.units.get(guid);
      if (object?.group.visible) this.updatePlate(guid, object);
    }
  }

  private updatePlate(guid: string, object: UnitObject) {
    let plate = this.plates.get(guid);
    if (!plate) {
      const canvas = document.createElement("canvas");
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
      sprite.center.set(0.5, 0);
      this.scene.add(sprite);
      plate = { sprite, canvas, key: "" };
      this.plates.set(guid, plate);
    }
    // The hovered unit's plate draws over the others.
    plate.sprite.renderOrder = guid === this.hoveredGuid ? 11 : 10;
    const info = this.plateInfo(guid, object);
    const size = unitPlateSize(info);
    // Redraw only when something it shows changes (to the percent).
    const key = JSON.stringify(info, (_key, value: unknown) => (typeof value === "number" ? Math.round(value * 100) / 100 : value));
    if (key !== plate.key) {
      plate.key = key;
      if (plate.canvas.width !== size.width * UNIT_PLATE.scale || plate.canvas.height !== size.height * UNIT_PLATE.scale) {
        plate.canvas.width = size.width * UNIT_PLATE.scale;
        plate.canvas.height = size.height * UNIT_PLATE.scale;
        plate.sprite.material.map?.dispose();
        const texture = new THREE.CanvasTexture(plate.canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        plate.sprite.material.map = texture;
        plate.sprite.material.needsUpdate = true;
      }
      drawUnitPlate(plate.canvas.getContext("2d")!, info);
      plate.sprite.material.map!.needsUpdate = true;
    }
    // Above the unit's cast icons while it has any.
    const iconTop = this.castIconTops.get(guid);
    const height = iconTop !== undefined ? iconTop + CAST_ICON_TOP_GAP : object.labelHeight;
    const { position } = object.group;
    plate.sprite.position.set(position.x, position.y + height * this.scaleOf(object), position.z);
    // A fixed size on screen, like a game's nameplate, however close the camera is.
    const viewportHeight = this.renderer.domElement.clientHeight || 1;
    const worldPerPixel = (2 * this.camera.position.distanceTo(plate.sprite.position) * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)) / viewportHeight;
    plate.sprite.scale.set(size.width * PLATE_SCREEN_SCALE * worldPerPixel, size.height * PLATE_SCREEN_SCALE * worldPerPixel, 1);
  }

  // What a unit's nameplate shows, from what the scene already has.
  private plateInfo(guid: string, object: UnitObject): UnitPlateInfo {
    const health = object.healthFraction ?? (object.health && object.health.max > 0 ? object.health.current / object.health.max : null);
    const cast = this.unitCasts.get(guid);
    return {
      name: object.name,
      nameColor: object.kind === "hostile" ? ENEMY_RED : object.color,
      owner: object.owner ? this.units.get(object.owner)?.name ?? null : null,
      health: health === null ? null : {
        fraction: health,
        color: healthBarColor(health),
        text: object.health && object.health.max > 0 ? `${shortNumber(object.health.current)} / ${shortNumber(object.health.max)}` : null,
      },
      power: object.powerLevel,
      cast: cast ? { name: cast.spellName || "Casting", progress: cast.progress, color: `#${this.castColor(cast).getHexString()}` } : null,
      dead: object.dead,
    };
  }

  private removePlate(guid: string) {
    const plate = this.plates.get(guid);
    if (!plate) return;
    this.scene.remove(plate.sprite);
    plate.sprite.material.map?.dispose();
    plate.sprite.material.dispose();
    this.plates.delete(guid);
  }

  private readonly handlePointerMove = (event: PointerEvent) => {
    const orbitDrag = this.orbitDrag;
    if (orbitDrag && !this.walk) {
      if (orbitDrag.dragging) {
        // Looks around the pivot exactly as walk mode looks around the head.
        // With the cursor locked (hidden), clientX/Y stand still and only movement reports the drag.
        const locked = document.pointerLockElement === this.renderer.domElement;
        this.lookFreeCam(locked ? event.movementX : event.clientX - orbitDrag.x, locked ? event.movementY : event.clientY - orbitDrag.y);
        orbitDrag.x = event.clientX;
        orbitDrag.y = event.clientY;
        return;
      }
      if (Math.hypot(event.clientX - orbitDrag.x, event.clientY - orbitDrag.y) > UNIT_CLICK_SLOP_PX) {
        orbitDrag.x = event.clientX;
        orbitDrag.y = event.clientY;
        this.beginFreeCamDrag(orbitDrag);
      }
    }
    if (this.planInput && !this.walk) this.planInput.move(this.planPointAt(event), event, this.planPointer === event.pointerId);
    const drag = this.walk?.drag;
    if (this.walk && drag) {
      // Drag looks around the character; right-drag also turns it to face the view.
      // With the cursor locked (hidden), clientX/Y stand still and only movement reports the drag.
      const locked = document.pointerLockElement === this.renderer.domElement;
      const dx = locked ? event.movementX : event.clientX - drag.x;
      const dy = locked ? event.movementY : event.clientY - drag.y;
      const look = lookDrag(this.walk.camYaw, this.walk.camPitch, dx, dy, -WALK_PITCH_LIMIT, WALK_PITCH_LIMIT);
      this.walk.camYaw = look.yaw;
      this.walk.camPitch = look.pitch;
      if (walkMouseControl(drag.buttons).steering) this.walk.yaw = this.walk.camYaw;
      drag.x = event.clientX;
      drag.y = event.clientY;
      this.requestRender();
    }
    if (event.pointerType !== "mouse") {
      // Touch is camera input, not hover input. Avoid a full scene raycast and
      // label/effect picking on every finger move while OrbitControls rotates.
      this.pointerInside = true;
      return;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects([...this.units.values()].filter((unit) => unit.floorSupported).map((unit) => unit.body), false)[0];
    const guid = (hit?.object.userData.guid as string | undefined) ?? null;
    this.pointerInside = true;
    // The next frame re-picks the effect under the pointer.
    if (this.effects) this.requestRender();
    if (guid === this.hoveredGuid) return;
    this.hoveredGuid = guid;
    this.updateCursor();
    this.updatePlates();
    this.requestRender();
  };

  // WoW's cursors: the sword over an enemy, the gauntlet elsewhere; a
  // drawing tool's crosshair wins over both.
  private updateCursor() {
    const kind = this.hoveredGuid ? this.units.get(this.hoveredGuid)?.kind : undefined;
    this.renderer.domElement.style.cursor = this.planInput
      ? "crosshair"
      : kind === "hostile" ? MAP_HOSTILE_CURSOR : kind ? MAP_UNIT_CURSOR : MAP_CURSOR;
  }

  /** Called with a unit's guid when it is clicked (not dragged, not double-clicked). */
  setOnUnitClick(callback: ((guid: string) => void) | null) {
    this.onUnitClick = callback;
  }

  private readonly handlePointerDown = (event: PointerEvent) => {
    if (this.planInput && event.button === 0 && !this.walk) {
      // A drawing tool has the left button (the camera keeps right-drag and the wheel).
      this.pointerDownAt = null;
      this.planPointer = event.pointerId;
      this.renderer.domElement.setPointerCapture(event.pointerId);
      this.planInput.down(this.planPointAt(event), event);
      return;
    }
    // Touch is exclusively camera input on mobile. It should not turn the end
    // of a drag or pinch into a unit click.
    this.pointerDownAt = event.pointerType === "mouse" && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
    if (!this.walk && event.pointerType === "mouse" && (event.button === 0 || event.button === 2)) {
      // OrbitControls owns touch gestures. The custom pointer-lock drag is only
      // for a mouse; trying to lock a touch pointer makes mobile orbiting jump.
      const buttons = setWalkMouseButton(this.orbitDrag?.buttons ?? 0, event.button, true);
      this.orbitDrag = { buttons, x: event.clientX, y: event.clientY, dragging: this.orbitDrag?.dragging ?? false };
      // Both buttons move forward at once, as in walk mode, without waiting for a drag.
      if (walkMouseControl(buttons).movingForward) this.beginFreeCamDrag(this.orbitDrag);
    }
    const walkButton = walkDragButton(event.pointerType, event.button);
    if (this.walk && (walkButton === 0 || walkButton === 2)) {
      const buttons = setWalkMouseButton(this.walk.drag?.buttons ?? 0, walkButton, true);
      this.walk.drag = { buttons, x: event.clientX, y: event.clientY };
      this.renderer.domElement.setPointerCapture(event.pointerId);
      // Hide a mouse cursor while dragging; touch keeps its real coordinates.
      if (event.pointerType === "mouse") this.lockPointer();
    }
  };

  // A free-cam press became a drag (past a click, or both buttons): it takes
  // the camera from the Director and hides the cursor, as WoW does.
  private beginFreeCamDrag(drag: NonNullable<MapScene3D["orbitDrag"]>) {
    if (drag.dragging) return;
    drag.dragging = true;
    this.pointerDownAt = null;
    this.lockPointer();
    this.handleControlsStart();
    this.requestRender();
  }

  // The free cam's yaw and pitch around its pivot, as walk mode's
  // camYaw/camPitch around the head; the distance stays.
  private freeCamAngles(): { yaw: number; pitch: number; distance: number } {
    return cameraAngles(this.directorVector.copy(this.camera.position).sub(this.controls.target));
  }

  // Places the free cam at yaw/pitch/distance from its pivot, walk mode's way,
  // within the mode's tilt limit.
  private placeFreeCam(yaw: number, pitch: number, distance: number) {
    const clamped = Math.max(this.freeCamMinPitch(), Math.min(FREE_CAM_MAX_PITCH, pitch));
    const offset = cameraOffset(yaw, clamped, distance);
    this.camera.position.copy(this.controls.target).add(this.directorVector.set(offset.x, offset.y, offset.z));
    this.controls.update();
  }

  // The lowest the free cam may look from: OrbitControls' polar limit (on the
  // flat artwork the camera stays above the horizon so token faces show).
  private freeCamMinPitch(): number {
    return Math.PI / 2 - this.controls.maxPolarAngle;
  }

  // A mouse-look drag of (dx, dy) pixels on the free cam.
  private lookFreeCam(dx: number, dy: number) {
    if (!dx && !dy) return;
    const { yaw, pitch, distance } = this.freeCamAngles();
    const look = lookDrag(yaw, pitch, dx, dy, this.freeCamMinPitch(), FREE_CAM_MAX_PITCH);
    this.placeFreeCam(look.yaw, look.pitch, distance);
    this.requestRender();
  }

  // A press and release without moving (a drag looks around) on a unit.
  private readonly handlePointerUp = (event: PointerEvent) => {
    if (this.planInput && this.planPointer === event.pointerId) {
      this.planPointer = null;
      this.planInput.up(this.planPointAt(event), event);
      return;
    }
    const walkButton = walkDragButton(event.pointerType, event.button);
    if (this.walk?.drag && (walkButton === 0 || walkButton === 2)) {
      const buttons = setWalkMouseButton(this.walk.drag.buttons, walkButton, false);
      if (buttons) {
        this.walk.drag = { buttons, x: event.clientX, y: event.clientY };
      } else {
        this.walk.drag = null;
        this.unlockPointer();
      }
    }
    if (this.orbitDrag && (event.button === 0 || event.button === 2)) {
      const buttons = setWalkMouseButton(this.orbitDrag.buttons, event.button, false);
      if (buttons) {
        this.orbitDrag.buttons = buttons;
      } else {
        const dragged = this.orbitDrag.dragging;
        this.orbitDrag = null;
        this.unlockPointer();
        if (dragged) this.handleControlsEnd();
      }
    }
    const down = this.pointerDownAt;
    this.pointerDownAt = null;
    if (!down || event.button !== 0 || !this.onUnitClick) return;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > UNIT_CLICK_SLOP_PX) return;
    const guid = this.pickScenePoint(event)?.guid;
    clearTimeout(this.unitClickTimer);
    if (!guid) return;
    this.unitClickTimer = window.setTimeout(() => this.onUnitClick?.(guid), UNIT_CLICK_DELAY_MS);
  };

  // A cancelled touch (a system gesture, an edge swipe) never sends its
  // pointerup: end the drag here as pointerup would, so the camera follows again.
  private readonly handlePointerLoss = (event: PointerEvent) => {
    if (!pointerLossEndsDrag(event.type, event.pointerType)) return;
    if (this.walk?.drag) {
      this.walk.drag = null;
      this.unlockPointer();
    }
    if (this.orbitDrag) {
      const dragged = this.orbitDrag.dragging;
      this.orbitDrag = null;
      this.unlockPointer();
      if (dragged) this.handleControlsEnd();
    }
  };

  private readonly handlePointerLeave = () => {
    this.pointerInside = false;
    this.requestRender();
    if (!this.hoveredGuid) return;
    this.hoveredGuid = null;
    this.updatePlates();
    this.requestRender();
  };

  private readonly handleControlsChange = () => {
    this.constrainCamera();
    this.updateUnitScale();
    this.requestRender();
  };

  // The user took the camera: stop any re-framing in progress and pause the
  // Director until a viewport request (Follow, a jump, a new selection)
  // hands the camera back.
  private readonly handleControlsStart = () => {
    this.viewAnimation = null;
    this.cameraMove = null;
    this.directorPaused = true;
    this.directorRunning = false;
    this.directorSubject = null;
    this.gestureStart = this.cameraViewport();
  };

  // The user panned or zoomed: remember and report where they left it. A
  // click or a pure orbit leaves the framing as it was.
  private readonly handleControlsEnd = () => {
    const viewport = this.cameraViewport();
    const start = this.gestureStart;
    this.gestureStart = null;
    if (start && Math.abs(viewport.centerX - start.centerX) < 1e-6 && Math.abs(viewport.centerY - start.centerY) < 1e-6
      && Math.abs(viewport.zoom / start.zoom - 1) < 1e-6) return;
    this.viewport = viewport;
    this.onUserViewport(viewport);
  };

  // Map keys act while the pointer is over the map (or while walking), never
  // while typing. Modified presses (e.g. Shift+F for focus mode) belong to the
  // page, except Shift with a movement key: the free cam travels faster.
  private readonly handleKeyDown = (event: KeyboardEvent) => {
    this.fastTravel = event.shiftKey;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (event.code === WALK_TOGGLE_KEY && !event.shiftKey && (this.pointerInside || this.walk)) {
      event.preventDefault();
      if (!event.repeat) this.setWalking(!this.walk);
      return;
    }
    if (event.key === "Escape" && !event.shiftKey && this.walk) {
      // Handled here, so focus mode's Esc (which skips handled presses) stays put.
      event.preventDefault();
      this.setWalking(false);
      return;
    }
    if (!this.pointerInside && !this.walk) return;
    const action = actionForKey(event.code, this.adStrafe);
    if (!action) return;
    event.preventDefault();
    if (this.heldActions.has(action)) return;
    // The first orbit key takes the camera like a drag does: the Director pauses.
    if (!this.walk && this.heldActions.size === 0) {
      this.handleControlsStart();
      this.keyMoveLastMs = 0;
    }
    this.heldActions.add(action);
    this.requestRender();
  };

  private readonly handleKeyUp = (event: KeyboardEvent) => {
    this.fastTravel = event.shiftKey;
    const action = actionForKey(event.code, this.adStrafe);
    if (!action || !this.heldActions.delete(action)) return;
    if (!this.walk && this.heldActions.size === 0) this.handleControlsEnd();
  };

  // Focus left the window mid-press: the keyup never arrives.
  private readonly releaseKeys = () => {
    this.fastTravel = false;
    if (this.heldActions.size === 0) return;
    this.heldActions.clear();
    if (!this.walk) this.handleControlsEnd();
  };

  /** Continuous input from the fullscreen mobile d-pad and look joystick. */
  setMobileInput(input: MobileMapInput | null) {
    const mobile = input !== null;
    // Touch keeps its own inertia on the mobile layout; the mouse never coasts.
    this.controls.enableDamping = mobile;
    this.controls.rotateSpeed = mobile ? MOBILE_ORBIT_ROTATE_SPEED : ORBIT_ROTATE_SPEED;
    this.controls.zoomSpeed = mobile ? MOBILE_ORBIT_ZOOM_SPEED : ORBIT_ZOOM_SPEED;
    this.controls.panSpeed = mobile ? MOBILE_ORBIT_PAN_SPEED : ORBIT_PAN_SPEED;
    // Phone gestures should be predictable: one finger orbits, while two
    // fingers pinch and pan together. Zoom-to-finger stays off so the orbit
    // target does not lurch toward either touch point.
    this.controls.enablePan = true;
    this.controls.touches.ONE = THREE.TOUCH.ROTATE;
    this.controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    const next = clampMobileMapInput(input ?? IDLE_MOBILE_MAP_INPUT);
    const wasActive = Object.values(this.mobileInput).some((value) => value !== 0);
    const active = Object.values(next).some((value) => value !== 0);
    if (!this.walk && !wasActive && active) {
      this.handleControlsStart();
      this.keyMoveLastMs = 0;
    }
    this.mobileInput = next;
    if (!this.walk && wasActive && !active) this.handleControlsEnd();
    if (active) this.requestRender();
  }

  // Moves the free cam for held keys, both mouse buttons or the mobile
  // controls, walk mode's way with a hidden character: W/S travel along the
  // camera's facing, A/D turn (strafe while right-dragging), Space/Z fly the
  // pivot up and down, with no gravity. True while any of them is active.
  private updateKeyboardCamera(now: number): boolean {
    const mobile = this.mobileInput;
    const mobileActive = Object.values(mobile).some((value) => value !== 0);
    const mouse = walkMouseControl(this.orbitDrag?.dragging ? this.orbitDrag.buttons : 0);
    if (this.walk || (this.heldActions.size === 0 && !mobileActive && !mouse.movingForward)) {
      this.keyMoveLastMs = 0;
      return false;
    }
    const dt = this.keyMoveLastMs ? Math.min(KEY_MAX_STEP_S, (now - this.keyMoveLastMs) / 1000) : 0;
    this.keyMoveLastMs = now;
    if (dt <= 0) return true;
    const held = this.heldActions;
    const axis = (positive: MapControlAction, negative: MapControlAction) => (held.has(positive) ? 1 : 0) - (held.has(negative) ? 1 : 0);
    const clamp = (value: number) => Math.max(-1, Math.min(1, value));
    const target = this.controls.target;
    const angles = this.freeCamAngles();
    const distance = angles.distance;
    let { yaw, pitch } = angles;

    const axes = rightDragWalkAxes(axis("turn_left", "turn_right"), axis("strafe_right", "strafe_left"), mouse.steering);
    const turn = clamp(axes.turn - mobile.turn);
    const strafe = clamp(axes.strafe + mobile.strafe);
    const forward = clamp(axis("forward", "back") + (mouse.movingForward ? 1 : 0) + mobile.forward);
    if (turn) yaw += turn * WALK_TURN_RADIANS_PER_S * dt;
    // Stick up raises the camera, as walk mode's camPitch does.
    if (mobile.pitch) pitch += mobile.pitch * KEY_ROTATE_SPEED * dt;

    // Travel scales with the zoom the user chose (not a wall's pull-in).
    const speed = freeCamTravelSpeed(this.orbitWantDistance ?? distance, KEY_PAN_SPEED, this.fastTravel);
    const step = planarStep(yaw, forward, strafe, speed * dt);
    target.x += step.x;
    target.z += step.z;
    const rise = clamp(axis("up", "down") + (mobile.jump ? 1 : 0));
    if (rise) this.pivotLift = Math.max(0, this.pivotLift + rise * speed * dt);
    // The pivot rides the floor below it, like walk mode's feet, plus the lift.
    target.y = this.pivotFloor(target.x, target.z) + this.pivotLift;

    this.placeFreeCam(yaw, pitch, distance);
    return true;
  }

  /** Scales units and their attached markers relative to the map's normal size. */
  setChipScale(scale: number) {
    if (scale === this.chipScale) return;
    this.chipScale = scale;
    this.updateUnitScale(true);
    this.requestRender();
  }

  /** The target frames' units: halos for the selected chain and pins, and the chain's target lines. */
  setUnitRoles(roles: MapUnitRoles) {
    this.roles = roles;
    this.requestRender();
  }

  /** Called with where you are on the mesh (throttled), for a live session; null once you are not. */
  setOnPresence(callback: ((presence: LiveMapPresence | null) => void) | null) {
    this.onPresence = callback;
    this.lastPresence = null;
    if (callback) this.emitPresence(true);
  }

  // Your camera, or your character while walking; null off the mesh.
  private currentPresence(): LiveMapPresence | null {
    const mesh = this.dungeonMesh;
    if (!mesh) return null;
    const round = (value: number) => Math.round(value * 1000) / 1000;
    const vector = (value: THREE.Vector3): [number, number, number] => [round(value.x), round(value.y), round(value.z)];
    const walk = this.walk;
    if (walk) {
      const ahead = walk.position.clone().add(new THREE.Vector3(-Math.sin(walk.yaw), 0, -Math.cos(walk.yaw)).multiplyScalar(mesh.scale));
      return { ground: mesh.url, mode: "walk", position: vector(walk.position), target: vector(ahead) };
    }
    return { ground: mesh.url, mode: "camera", position: vector(this.camera.position), target: vector(this.controls.target) };
  }

  /**
   * Sends your presence when it changed (at most every PRESENCE_SEND_MS, the
   * last change always going out), or regardless with `force` (the heartbeat).
   */
  emitPresence(force = false) {
    const send = this.onPresence;
    if (!send || this.disposed) return;
    const presence = this.currentPresence();
    const json = JSON.stringify(presence);
    const last = this.lastPresence;
    const now = performance.now();
    if (!force && last) {
      if (json === last.json) return;
      const wait = PRESENCE_SEND_MS - (now - last.at);
      if (wait > 0) {
        if (!this.presenceTimer) {
          this.presenceTimer = window.setTimeout(() => {
            this.presenceTimer = 0;
            this.emitPresence();
          }, wait);
        }
        return;
      }
    }
    clearTimeout(this.presenceTimer);
    this.presenceTimer = 0;
    this.lastPresence = { json, at: now };
    send(presence);
  }

  /** Everyone else's presence in the live session, drawn where it is on the same mesh. */
  setRemotePresences(presences: ReadonlyMap<string, LiveMapPresence>) {
    for (const [participantId, object] of this.remotePresences) {
      if (presences.has(participantId)) continue;
      this.disposeRemotePresence(object);
      this.remotePresences.delete(participantId);
    }
    for (const [participantId, presence] of presences) {
      let object = this.remotePresences.get(participantId);
      if (!object) {
        object = createRemotePresence(participantId, this.geometries.player);
        this.scene.add(object.group);
        this.remotePresences.set(participantId, object);
      }
      // A change of mode jumps rather than gliding from the sky to the floor.
      const jump = !object.seeded || object.presence.mode !== presence.mode;
      object.presence = presence;
      object.goalPosition.fromArray(presence.position);
      object.goalTarget.fromArray(presence.target);
      if (jump) {
        object.position.copy(object.goalPosition);
        object.target.copy(object.goalTarget);
        object.seeded = true;
      }
    }
    this.requestRender();
  }

  // Eases others' presences toward their latest update; true while any moves.
  private updateRemotePresences(now: number): boolean {
    const dt = this.presenceAt ? Math.min(KEY_MAX_STEP_S, (now - this.presenceAt) / 1000) : 0;
    this.presenceAt = now;
    if (this.remotePresences.size === 0) return false;
    const mesh = this.dungeonMesh;
    const ease = 1 - Math.exp(-PRESENCE_EASE_PER_S * dt);
    let moving = false;
    for (const object of this.remotePresences.values()) {
      const shown = mesh !== null && object.presence.ground === mesh.url;
      object.group.visible = shown;
      if (!shown) continue;
      object.position.lerp(object.goalPosition, ease);
      object.target.lerp(object.goalTarget, ease);
      const settle = 1e-4;
      if (object.position.distanceToSquared(object.goalPosition) > settle * settle
        || object.target.distanceToSquared(object.goalTarget) > settle * settle) {
        moving = true;
      }
      const walking = object.presence.mode === "walk";
      object.walker.visible = walking;
      object.camera.visible = !walking;
      object.body.position.copy(object.position);
      object.body.scale.setScalar(this.unitScale);
      if (walking) {
        object.body.rotation.set(0, Math.atan2(object.position.x - object.target.x, object.position.z - object.target.z), 0);
      } else {
        object.body.lookAt(object.target);
      }
      const labelHeight = walking ? PLAYER_GEOMETRY_HEIGHT + 0.2 : 1.6;
      object.label.position.set(object.position.x, object.position.y + labelHeight * this.unitScale, object.position.z);
    }
    return moving;
  }

  // The token parts that follow the replay: cast arcs, halos for the
  // selected chain and pins, the boss sigils' turn, and
  // the chain's target lines.
  private updateTokens(now: number) {
    const dt = this.tokenAt ? Math.min(KEY_MAX_STEP_S, (now - this.tokenAt) / 1000) : 0;
    this.tokenAt = now;
    const { roles } = this;
    for (const [guid, object] of this.units) {
      const { token } = object;
      const cast = object.dead ? undefined : this.unitCasts.get(guid);
      const castColor = cast ? this.castColor(cast) : null;
      token.arc.visible = Boolean(cast);
      if (cast && castColor) {
        const map = this.tokenTextures.castArc(Math.min(CAST_ARC_TEXTURE_STEPS, Math.floor(cast.progress * CAST_ARC_TEXTURE_STEPS)));
        if (token.arc.material.map !== map) {
          token.arc.material.map = map;
          token.arc.material.needsUpdate = true;
        }
        token.arc.material.color.copy(castColor);
      }
      const kind: HaloKind | null = guid === roles.selected ? "selected"
        : guid === roles.target ? "target"
          : guid === roles.targetsTarget ? "targetsTarget" : null;
      token.halo.visible = kind !== null;
      if (kind) {
        const map = this.tokenTextures.halo(kind);
        if (token.halo.material.map !== map) {
          token.halo.material.map = map;
          token.halo.material.needsUpdate = true;
        }
        token.halo.material.color.setHex(HALO_COLORS[kind]);
      }
      token.pin.visible = roles.pinned.has(guid);
      token.pin.material.color.setHex(HALO_COLORS.pinned);
      if (object.calloutMarker) {
        const unitScale = this.scaleOf(object);
        object.calloutMarker.visible = object.group.visible;
        object.calloutMarker.position.set(
          object.group.position.x,
          object.group.position.y + (object.barHeight + RAID_TARGET_MARKER_LIFT) * unitScale,
          object.group.position.z,
        );
        object.calloutMarker.scale.setScalar(RAID_TARGET_MARKER_SIZE * unitScale);
      }
      if (token.ticks) token.ticks.rotation.y = (now / 1000) * SIGIL_SPIN - object.group.rotation.y;
      if (token.bossSpire) {
        const { material } = token.bossSpire;
        token.bossSpire.rotation.y = (now / 1000) * BOSS_SPIRE.spin - object.group.rotation.y;
        material.color.set(object.dead ? BOSS_SPIRE.dead : ENEMY_RED);
        material.emissive.setHex(object.dead ? 0x000000 : BOSS_SPIRE.glow);
        // While casting, it turns and glows in the spell's colour, building as the cast fills.
        if (cast && castColor) {
          const glow = bossSpireCastGlow(cast.progress, now / 1000);
          material.color.lerp(castColor, glow);
          material.emissive.lerp(castColor, glow / 2);
        }
      }
    }
    this.updateTargetLines(dt);
    this.updateOwnerLines();
    this.updateTrails();
  }

  // Each living unit's movement trail, in its colour, fading from the unit
  // back to nothing; dimmer for muted units. It starts at the unit; older
  // points stand at their logged height on the mesh, never below the unit's
  // floor (a swimmer's log sits under the surface), on the flat artwork at 0.
  private updateTrails() {
    const mesh = this.dungeonMesh;
    const lift = OWNER_LINE.lift * this.unitScale;
    let count = 0;
    for (const object of this.units.values()) {
      const trail = object.trail;
      if (!trail || object.dead || !object.floorSupported) continue;
      // Trail points carry no replay timestamps, so a reviewed no-Z track
      // cannot authorize their height. Do not paint guessed trails across gaps.
      if (mesh?.strictFloorSupport && object.loggedZ === undefined) continue;
      this.color.set(object.color);
      const opacity = TRAIL_LINE.opacity * (object.muted ? TRAIL_LINE.mutedFactor : 1);
      const last = trail.length - 1;
      for (let index = 0; index < last && count < MAX_TRAIL_SEGMENTS; index++) {
        for (const [slot, at] of [[0, index], [1, index + 1]] as const) {
          const { point, z } = trail[at];
          const scene = mapPointToScene(point, this.aspect, GROUND_WIDTH);
          const y = !mesh ? 0 : at === 0 || z === undefined ? object.base.y : Math.max(z * mesh.scale, object.floorY);
          this.trailPositions.set([scene.x, y + lift, scene.z], count * 6 + slot * 3);
          this.trailColors.set([this.color.r, this.color.g, this.color.b, opacity * (1 - at / last)], count * 8 + slot * 4);
        }
        count++;
      }
    }
    const geometry = this.trailLines.geometry;
    geometry.setDrawRange(0, count * 2);
    geometry.attributes.position.needsUpdate = count > 0;
    geometry.attributes.color.needsUpdate = count > 0;
  }

  // A thin line from each guardian to its owner, in the owner's colour: dim,
  // bright when either end is selected, a target in the chain, or pinned.
  private updateOwnerLines() {
    const { roles } = this;
    const lit = (guid: string) => guid === roles.selected || guid === roles.target || guid === roles.targetsTarget || roles.pinned.has(guid);
    let count = 0;
    const lift = OWNER_LINE.lift * this.unitScale;
    for (const [guid, guardian] of this.units) {
      if (!guardian.owner || count >= MAX_OWNER_LINES) continue;
      const owner = this.units.get(guardian.owner);
      if (!owner || owner.dead || guardian.dead || !owner.floorSupported || !guardian.floorSupported) continue;
      const offset = count * 6;
      const from = guardian.group.position;
      const to = owner.group.position;
      this.ownerLinePositions.set([from.x, from.y + lift, from.z, to.x, to.y + lift, to.z], offset);
      const brightness = lit(guid) || lit(guardian.owner) ? 1 : OWNER_LINE.dim;
      this.color.set(owner.color).multiplyScalar(brightness);
      this.ownerLineColors.set([this.color.r, this.color.g, this.color.b, this.color.r, this.color.g, this.color.b], offset);
      count++;
    }
    const geometry = this.ownerLines.geometry;
    geometry.setDrawRange(0, count * 2);
    geometry.attributes.position.needsUpdate = count > 0;
    geometry.attributes.color.needsUpdate = count > 0;
  }

  // A cast's colour: its event's school, else its spell's (cast starts carry none).
  private castColor(cast: UnitCast): THREE.Color {
    const css = cast.school ? schoolColor(cast.school) : (cast.spellId ? this.effects?.castSchoolColor?.(cast.spellId) : null) ?? schoolColor(0);
    return this.effectColor(css);
  }

  // Selected -> its target (dashes in the cast's school colour while casting,
  // the unit's colour otherwise) and target -> target's target (purple dots).
  private updateTargetLines(dt: number) {
    const { roles } = this;
    const shown = (object: UnitObject | undefined) => object?.group.visible ? object : undefined;
    const selected = shown(roles.selected ? this.units.get(roles.selected) : undefined);
    const target = shown(roles.target ? this.units.get(roles.target) : undefined);
    const targetsTarget = shown(roles.targetsTarget ? this.units.get(roles.targetsTarget) : undefined);
    const cast = roles.selected && selected && !selected.dead ? this.unitCasts.get(roles.selected) : undefined;
    const lines: [UnitObject | undefined, UnitObject | undefined, THREE.Color, boolean][] = [
      [selected && !selected.dead ? selected : undefined, target, cast ? this.castColor(cast) : this.color.set(selected?.color ?? "#ffffff").clone(), false],
      [target, targetsTarget && roles.targetsTarget !== roles.selected ? targetsTarget : undefined, new THREE.Color(HALO_COLORS.targetsTarget), true],
    ];
    lines.forEach(([from, to, color, dotted], index) => {
      let line = this.targetLines[index];
      if (!line) {
        const map = this.tokenTextures.dash(dotted).clone();
        map.needsUpdate = true;
        line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
        line.renderOrder = 5;
        this.targetLines[index] = line;
        this.scene.add(line);
      }
      line.visible = Boolean(from && to);
      if (!from || !to) return;
      const lift = TARGET_LINE_LIFT * this.unitScale;
      const start = this.vector.copy(from.group.position).setY(from.group.position.y + lift);
      const end = this.vectorB.copy(to.group.position).setY(to.group.position.y + lift);
      const along = end.clone().sub(start);
      const length = along.length();
      if (length < 1e-6) {
        line.visible = false;
        return;
      }
      along.divideScalar(length);
      // A ribbon along the line, turned to face the camera about its own axis.
      const toCamera = this.camera.position.clone().sub(start);
      const normal = toCamera.sub(along.clone().multiplyScalar(toCamera.dot(along))).normalize();
      const side = new THREE.Vector3().crossVectors(normal, along).normalize();
      this.matrix.makeBasis(along, side, normal);
      line.quaternion.setFromRotationMatrix(this.matrix);
      line.position.copy(start).add(end).multiplyScalar(0.5);
      const width = (dotted ? TARGETS_TARGET_LINE_WIDTH : TARGET_LINE_WIDTH) * this.unitScale;
      line.scale.set(length, width, 1);
      const map = line.material.map!;
      const period = TARGET_LINE_DASH * this.unitScale * (dotted ? 0.6 : 1);
      map.repeat.x = length / period;
      map.offset.x -= (dt * TARGET_LINE_SPEED) / (dotted ? 0.6 : 1);
      line.material.color.copy(color);
      line.material.opacity = dotted ? TARGET_LINE.targetsTargetOpacity : TARGET_LINE.opacity;
    });
  }

  private disposeRemotePresence(object: RemotePresence) {
    this.scene.remove(object.group);
    object.material.dispose();
    object.cameraGeometry.dispose();
    object.label.material.map?.dispose();
    object.label.material.dispose();
  }

  /** The plan items to draw (the current step's, plus any being drawn), and the selected one. */
  setPlanItems(items: readonly PlanItem[], selectedId: string | null) {
    this.planItems = items;
    this.planSelected = selectedId;
    this.planLayer.setItems(items, selectedId, this.planSurface);
    this.requestRender();
  }

  /**
   * A drawing tool's pointer handlers (null: none). While set, the left
   * button draws instead of looking around; points are world plan points on the
   * dungeon floor (null off the mesh).
   */
  setPlanInput(input: PlanInput | null) {
    this.planInput = input;
    this.planPointer = null;
    this.updateCursor();
  }

  /** Whether plans can be drawn: they need the dungeon mesh's floor. */
  canPlan(): boolean {
    return this.planSurface !== null;
  }

  // The dungeon floor under the pointer, as a world plan point.
  private planPointAt(event: MouseEvent): PlanPoint | null {
    const mesh = this.dungeonMesh;
    if (!mesh) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObject(mesh.group, true)[0];
    return hit ? this.sceneToPlan(hit.point) : null;
  }

  // World (yards) <-> scene on the mesh: the projection markers use there
  // (renderedDungeonMapPoint), with heights in yards above the mesh origin.
  private sceneToPlan(point: THREE.Vector3): PlanPoint {
    const { bounds, scale } = this.dungeonMesh!;
    const left = point.x / GROUND_WIDTH + 0.5;
    const top = point.z / (GROUND_WIDTH * this.aspect) + 0.5;
    return {
      x: bounds.maxX - top * (bounds.maxX - bounds.minX),
      y: bounds.maxY - left * (bounds.maxY - bounds.minY),
      z: point.y / scale,
    };
  }

  private planToScene(point: PlanPoint): { x: number; z: number } {
    const { bounds } = this.dungeonMesh!;
    return mapPointToScene({
      leftPercent: ((bounds.maxY - point.y) / (bounds.maxY - bounds.minY)) * 100,
      topPercent: ((bounds.maxX - point.x) / (bounds.maxX - bounds.minX)) * 100,
    }, this.aspect, GROUND_WIDTH);
  }

  // The plan layer's surface for the loaded mesh (rebuilt per mesh), or null without one.
  private updatePlanSurface() {
    const mesh = this.dungeonMesh;
    this.planSurface = mesh ? {
      scale: mesh.scale,
      toScene: (point) => this.planToScene(point),
      floorAt: (x, z, hintY) => this.castFloor(x, z, (hintY ?? this.cameraCeiling() ?? mesh.floorProbeHeight) + WALK_STEP_YARDS * mesh.scale) ?? hintY ?? 0,
    } : null;
    this.planLayer.setItems(this.planItems, this.planSelected, this.planSurface);
  }

  /** Called when the followed unit changes: Follow, a double-click, or the user taking the camera (null). */
  setOnFollowChange(callback: ((guid: string | null) => void) | null) {
    this.onFollowChange = callback ?? (() => {});
  }

  /**
   * The cinematic camera follows `guid` (null: back to the group). Needs the
   * dungeon mesh and the Director; leaves walk mode.
   */
  followUnit(guid: string | null) {
    if (guid === this.subject) return;
    if (guid && (!this.director || !this.dungeonMesh || !this.units.has(guid))) {
      this.onFollowChange(this.subject);
      return;
    }
    if (guid && this.walk) this.stopWalk();
    this.directorSubject = guid;
    this.engageDirector();
    this.requestRender();
  }

  /** Use A/D to strafe instead of turning. */
  setAdStrafe(on: boolean) {
    if (on === this.adStrafe) return;
    // A held key would be released as the other action.
    this.releaseKeys();
    this.adStrafe = on;
  }

  /** Called when walk mode starts or ends (G, Esc, the button, or losing the mesh). */
  setOnWalkChange(callback: ((walking: boolean) => void) | null) {
    this.onWalkChange = callback ?? (() => {});
  }

  /** Walk mode needs yards: the dungeon mesh's, or the flat artwork's (setFlatYards). */
  canWalk(): boolean {
    return this.yardScale() !== null;
  }

  /**
   * The flat artwork's scale for walking on it: the map-percent step of one
   * yard along world x and along world y, from the same projection as the
   * units; null when the artwork has no world mapping.
   */
  setFlatYards(perYard: { x: MapPoint; y: MapPoint } | null) {
    this.flatYards = perYard;
    this.updateUnitScale();
  }

  // Scene units per yard: the mesh's, else the flat artwork's.
  private yardScale(): number | null {
    if (this.dungeonMesh) return this.dungeonMesh.scale;
    const perYard = this.flatYards;
    if (!perYard) return null;
    const length = (step: MapPoint) => Math.hypot((step.leftPercent / 100) * GROUND_WIDTH, (step.topPercent / 100) * GROUND_WIDTH * this.aspect);
    const scale = (length(perYard.x) + length(perYard.y)) / 2;
    return Number.isFinite(scale) && scale > 0 ? scale : null;
  }

  setWalking(on: boolean) {
    this.walkCaptureActive = false;
    this.walkCaptureElapsedMs = null;
    if (on === (this.walk !== null)) return;
    if (on) this.startWalk();
    else this.stopWalk();
  }

  // The character starts where the camera looks, facing away from it.
  private startWalk() {
    const scale = this.yardScale();
    if (scale === null) {
      this.onWalkChange(false);
      return;
    }
    this.releaseKeys();
    // A free-cam drag in progress ends here; walk mode starts its own on the next press.
    if (this.orbitDrag) {
      this.orbitDrag = null;
      this.unlockPointer();
    }
    this.viewAnimation = null;
    this.cameraMove = null;
    this.directorPaused = true;
    this.directorRunning = false;
    this.directorSubject = null;
    const target = this.controls.target;
    const offset = new THREE.Vector3().copy(this.camera.position).sub(target);
    const position = target.clone();
    position.y = this.castFloor(position.x, position.z, position.y + WALK_STEP_YARDS * scale) ?? position.y;
    const camYaw = cameraAngles(offset).yaw;
    const avatar = createAvatar(this.geometries);
    avatar.scale.setScalar((MESH_PLAYER_HEIGHT_YARDS * scale) / PLAYER_GEOMETRY_HEIGHT);
    this.scene.add(avatar);
    this.walk = {
      position,
      yaw: camYaw,
      vy: 0,
      grounded: true,
      camYaw,
      camSettling: false,
      camPitch: WALK_START_PITCH,
      camDistance: WALK_START_DISTANCE_YARDS,
      camShown: WALK_START_DISTANCE_YARDS,
      lastMs: 0,
      drag: null,
      avatar,
      capsule: avatar.children[0] as THREE.Mesh,
      model: null,
      bodyTurn: 0,
    };
    this.dressAvatar(this.walk);
    this.controls.enabled = false;
    this.camera.near = WALK_NEAR_YARDS * scale;
    this.camera.far = WALK_FAR_YARDS * scale;
    this.camera.updateProjectionMatrix();
    this.onWalkChange(true);
    this.requestRender();
  }

  // Puts the character down at the centre of `viewport` (the new fight's
  // framing), on the floor there, keeping the camera's angle and zoom.
  private moveWalkTo(viewport: MapViewport) {
    const walk = this.walk;
    if (!walk || this.yardScale() === null) return;
    // The full map's centre is nowhere in particular: then the fight's focus.
    const whole = viewport.zoom <= FULL_MAP_VIEWPORT.zoom && this.focus;
    const point = whole && this.focus ? this.focus.centre : { leftPercent: viewport.centerX * 100, topPercent: viewport.centerY * 100 };
    const { x, z } = mapPointToScene(point, this.aspect, GROUND_WIDTH);
    walk.position.set(x, this.floorHeights.heightAt("walk", x, z, this.cameraCeiling()), z);
    walk.vy = 0;
    walk.grounded = true;
    this.requestRender();
  }

  // Back to the orbit camera, centred where the character stood.
  private stopWalk() {
    const walk = this.walk;
    if (!walk) return;
    this.walk = null;
    this.heldActions.clear();
    this.unlockPointer();
    walk.model?.mixer.stopAllAction();
    this.disposeAvatar(walk.avatar);
    // The free cam picks up behind and above where the character stood, its
    // pivot at the character's feet (still in the air if they were flying).
    const distance = Math.max(walk.camDistance, WALK_EXIT_DISTANCE_YARDS) * (this.yardScale() ?? 1);
    const pitch = Math.max(walk.camPitch, WALK_START_PITCH);
    this.controls.target.copy(walk.position);
    this.pivotLift = Math.max(0, walk.position.y - this.pivotFloor(walk.position.x, walk.position.z));
    const offset = cameraOffset(walk.camYaw, pitch, distance);
    this.camera.position.set(walk.position.x + offset.x, walk.position.y + offset.y, walk.position.z + offset.z);
    this.controls.enabled = true;
    this.camera.near = ORBIT_NEAR;
    this.camera.far = ORBIT_FAR;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.constrainCamera();
    this.updateUnitScale();
    this.onWalkChange(false);
    this.requestRender();
  }

  /** Deterministically advances first-person walking for frame-by-frame capture. */
  setWalkCaptureFrame(elapsedMs: number, input: MobileMapInput, startGuid?: string, lookAtGuid?: string, preRollMs = 0, preRollInput: MobileMapInput = IDLE_MOBILE_MAP_INPUT) {
    const restart = this.walk === null || this.walkCaptureElapsedMs === null || elapsedMs < this.walkCaptureElapsedMs;
    if (restart) {
      if (this.walk) this.stopWalk();
      this.startWalk();
      const walk = this.walk;
      const start = startGuid ? this.units.get(startGuid) : null;
      const lookAt = lookAtGuid ? this.units.get(lookAtGuid) : null;
      const scale = this.yardScale();
      if (walk && start && lookAt && scale !== null) {
        const away = new THREE.Vector3().copy(start.base).sub(lookAt.base).setY(0);
        if (away.lengthSq() > 1e-6) away.normalize().multiplyScalar(1.5 * scale);
        walk.position.copy(start.base).add(away);
        walk.position.y = this.floorHeights.heightAt("walk-capture", walk.position.x, walk.position.z, this.cameraCeiling());
        const dx = lookAt.base.x - walk.position.x;
        const dz = lookAt.base.z - walk.position.z;
        walk.yaw = Math.atan2(-dx, -dz);
        walk.camYaw = walk.yaw;
      }
      this.walkCaptureElapsedMs = 0;
      if (this.walk) {
        this.mobileInput = clampMobileMapInput(preRollInput);
        this.walk.lastMs = 1;
        for (let at = 101; at <= preRollMs + 1; at += 100) this.updateWalk(at);
        this.walk.lastMs = elapsedMs + 1;
      }
    }
    const walk = this.walk;
    if (!walk) return;
    this.walkCaptureActive = true;
    this.mobileInput = clampMobileMapInput(input);
    walk.camDistance = 0;
    walk.camPitch = 0;
    this.updateWalk(elapsedMs + 1);
    this.walkCaptureElapsedMs = elapsedMs;
    this.requestRender();
  }

  /** The character to walk as: "capsule" or a monster from walkAvatars. */
  setWalkAvatar(id: string) {
    if (id === this.walkAvatarId) return;
    this.walkAvatarId = id;
    if (this.walk) this.dressAvatar(this.walk);
  }

  // Swaps the walking character's model for the chosen one. The capsule
  // stands in while it loads, and stays if it fails to.
  private dressAvatar(walk: WalkState) {
    if (walk.model) {
      walk.model.mixer.stopAllAction();
      walk.avatar.remove(walk.model.root);
      walk.model = null;
    }
    walk.capsule.visible = true;
    const id = this.walkAvatarId;
    const url = walkAvatarUrl(id);
    if (!url) return;
    loadWalkAvatar(url).then((template) => {
      if (this.disposed || this.walk !== walk || this.walkAvatarId !== id || walk.model) return;
      walk.model = createWalkAvatarModel(template);
      walk.avatar.add(walk.model.root);
      walk.capsule.visible = false;
      this.requestRender();
    }).catch(() => {});
  }

  private disposeAvatar(avatar: THREE.Group) {
    this.scene.remove(avatar);
    avatar.traverse((child) => {
      if (child.userData.sharedAsset) return;
      const material = (child as THREE.Mesh).material as THREE.Material | undefined;
      material?.dispose();
    });
  }

  // Moves the character for the held keys, applies gravity or flight and the
  // floor, and eases the camera behind it while moving forward; true while walking.
  private updateWalk(now: number): boolean {
    const walk = this.walk;
    if (!walk) return false;
    const scale = this.yardScale();
    if (scale === null) {
      this.stopWalk();
      return false;
    }
    const dt = walk.lastMs ? Math.min(KEY_MAX_STEP_S, (now - walk.lastMs) / 1000) : 0;
    walk.lastMs = now;
    const held = this.heldActions;
    const axis = (positive: MapControlAction, negative: MapControlAction) => (held.has(positive) ? 1 : 0) - (held.has(negative) ? 1 : 0);

    const mouse = walkMouseControl(walk.drag?.buttons ?? 0);
    // Right-click owns facing in WoW: the character faces away from the camera,
    // and every movement axis is therefore relative to the camera direction.
    walk.yaw = walkMovementYaw(walk.yaw, walk.camYaw, mouse.steering);
    const axes = rightDragWalkAxes(
      axis("turn_left", "turn_right"),
      axis("strafe_right", "strafe_left"),
      mouse.steering,
    );
    const turn = Math.max(-1, Math.min(1, axes.turn - this.mobileInput.turn));
    const strafe = Math.max(-1, Math.min(1, axes.strafe + this.mobileInput.strafe));
    if (turn) {
      walk.yaw += turn * WALK_TURN_RADIANS_PER_S * dt;
    }
    const forward = Math.max(-1, Math.min(1, axis("forward", "back") + (mouse.movingForward ? 1 : 0) + this.mobileInput.forward));
    // Any planar movement brings a free-look camera back behind the character.
    // Turning (keys or the look stick) moves the target yaw first, so the camera
    // trails the turn, and keeps settling at the turn rate once the turn stops.
    walk.camSettling = walkCameraSettling(walk.camSettling, turn, walk.drag !== null, walk.camYaw, walk.yaw);
    if (shouldFollowWalkCamera(forward, strafe, turn, walk.drag !== null, walk.camSettling)) {
      const followRate = turn || walk.camSettling ? WALK_CAMERA_TURN_FOLLOW_RATE : WALK_CAMERA_FOLLOW_RATE;
      walk.camYaw = easeAngleToward(walk.camYaw, walk.yaw, followRate, dt);
    }
    if (this.mobileInput.pitch) {
      walk.camPitch = Math.max(-WALK_PITCH_LIMIT, Math.min(WALK_PITCH_LIMIT, walk.camPitch + this.mobileInput.pitch * KEY_ROTATE_SPEED * dt));
    }
    if (forward || strafe) {
      // Facing (yaw) points along -z turned by yaw, as a unit's facing cone does.
      const step = planarStep(walk.yaw, forward, strafe, (forward < 0 ? WALK_BACK_YPS : WALK_RUN_YPS) * scale * dt);
      walk.position.x += step.x;
      walk.position.z += step.z;
    }

    // Space jumps from the ground and, held, keeps flying up; Z flies down.
    if (held.has("up") || this.mobileInput.jump) {
      walk.vy = walk.grounded ? WALK_JUMP_YPS * scale : Math.max(walk.vy, WALK_FLY_YPS * scale);
      walk.grounded = false;
    } else if (held.has("down") && !walk.grounded) {
      walk.vy = Math.min(walk.vy, -WALK_FLY_YPS * scale);
    }
    if (!walk.grounded) walk.vy -= WALK_GRAVITY_YPS2 * scale * dt;
    const ceiling = walk.position.y + WALK_STEP_YARDS * scale;
    walk.position.y += walk.vy * dt;
    const floor = this.castFloor(walk.position.x, walk.position.z, ceiling);
    if (floor !== null) {
      const stepping = walk.grounded && walk.vy <= 0 && walk.position.y - floor <= WALK_STEP_YARDS * scale;
      if (walk.position.y <= floor || stepping) {
        walk.position.y = floor;
        walk.vy = 0;
        walk.grounded = true;
      } else {
        walk.grounded = false;
      }
    } else if (walk.grounded) {
      // Off the mesh: stay level rather than fall forever.
      walk.vy = 0;
    }

    if (walk.model) {
      playWalkAvatarState(walk.model, !walk.grounded ? "air" : !forward && !strafe ? "idle" : forward < 0 ? "walk" : "run");
      walk.model.mixer.update(dt);
    }
    // Strafing turns the body toward where it goes, as in WoW: 45° running
    // diagonally, 90° sideways, and backing away diagonally while backpedalling.
    // Only the model turns; movement and the camera keep the facing.
    const bodyTurn = !strafe ? 0 : forward < 0 ? Math.atan2(strafe, -forward) : -Math.atan2(strafe, forward);
    walk.bodyTurn += (bodyTurn - walk.bodyTurn) * (1 - Math.exp(-WALK_BODY_TURN_RATE * dt));
    walk.avatar.position.copy(walk.position);
    walk.avatar.rotation.y = walk.yaw + walk.bodyTurn;
    const head = this.walkHead.set(walk.position.x, walk.position.y + WALK_EYE_YARDS * scale, walk.position.z);
    // The camera sits as the free cam's does around its pivot (cameraOffset).
    const direction = cameraOffset(walk.camYaw, walk.camPitch, 1);
    // A wall between the head and the camera pulls the camera in front of it,
    // down to first person, so the character stays in view (chronicle-1513).
    const collision = this.collideCamera(
      head,
      this.collisionDirection.set(direction.x, direction.y, direction.z),
      walk.camShown * scale,
      walk.camDistance * scale,
      WALK_COLLISION_PADDING_YARDS * scale,
      0,
      dt,
    );
    walk.camShown = collision.distance / scale;
    const firstPerson = walk.camShown <= WALK_FIRST_PERSON_YARDS;
    walk.avatar.visible = !firstPerson;
    if (firstPerson) {
      this.camera.position.copy(head);
      this.camera.lookAt(head.x - direction.x, head.y - direction.y, head.z - direction.z);
    } else {
      const distance = walk.camShown * scale;
      this.camera.position.set(head.x + direction.x * distance, head.y + direction.y * distance, head.z + direction.z * distance);
      this.camera.lookAt(head);
    }
    this.controls.target.copy(head);
    this.updateUnitScale();
    return true;
  }

  // The wheel zooms the camera toward its pivot, the same in both modes:
  // walking, down to first person; on the free cam, down to the closest the
  // orbit camera goes. Registered before OrbitControls, which never sees it.
  private readonly handleWheel = (event: WheelEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    const walk = this.walk;
    if (!walk) {
      if (!this.controls.enabled) return;
      // From the distance the user chose, not where a wall pulled the camera in.
      const { yaw, pitch, distance } = this.freeCamAngles();
      const next = wheelZoomDistance(this.orbitWantDistance ?? distance, event.deltaY, this.controls.minDistance, this.controls.maxDistance);
      this.handleControlsStart();
      this.placeFreeCam(yaw, pitch, next);
      this.handleControlsEnd();
      this.requestRender();
      return;
    }
    const zoomingIn = event.deltaY < 0;
    if (walk.camDistance === 0 && !zoomingIn) {
      walk.camDistance = WALK_FIRST_PERSON_YARDS * 1.5;
    } else {
      const next = wheelZoomDistance(walk.camDistance, event.deltaY, 0, WALK_MAX_DISTANCE_YARDS);
      walk.camDistance = zoomingIn && next <= WALK_FIRST_PERSON_YARDS ? 0 : next;
    }
    this.requestRender();
  };

  // Right-drag turns the character, so no context menu while walking.
  private lockPointer() {
    const canvas = this.renderer.domElement;
    if (document.pointerLockElement === canvas || !canvas.requestPointerLock) return;
    // A refused lock (no user gesture, unsupported) just leaves the cursor shown.
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  }

  private unlockPointer() {
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
  }

  private readonly handleWalkContextMenu = (event: MouseEvent) => {
    if (this.walk) event.preventDefault();
  };

  private readonly handleContextLost = (event: Event) => {
    event.preventDefault();
    this.onContextLost();
  };

  private readonly resize = () => {
    const viewport = this.alignmentOverlay ? this.cameraViewport() : null;
    const width = this.capture?.width ?? Math.max(1, this.container.clientWidth);
    const height = this.capture?.height ?? Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (viewport) this.placeCamera(viewport, TOP_DOWN_OFFSET);
    else this.requestRender();
  };

  // A capture scene draws only when asked (captureFrame), at the frame's own time.
  private readonly requestRender = () => {
    if (this.disposed || this.frame || this.capture) return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      if (this.disposed) return;
      // Only keeps a frame loop running while something moves (playback
      // effects, a re-framing, the Director, coasting damping); otherwise
      // rendering stays on demand.
      if (this.renderFrame(now)) this.requestRender();
    });
  };

  // One frame of the render loop at `now` (ms). Returns whether something is
  // still moving and needs another frame.
  private renderFrame(now: number): boolean {
    const reframing = this.updateViewAnimation(now);
    const moving = this.updateCameraMove(now);
    const directing = this.updateDirector(now);
    const keyMoving = this.updateKeyboardCamera(now);
    const walking = this.walkCaptureActive ? this.walk !== null : this.updateWalk(now);
    const presencesMoving = this.updateRemotePresences(now);
    // Damping coasts the camera to a stop after a gesture; update() reports
    // whether it is still moving, so the loop idles again once it settles.
    // Walking, the character places the camera; OrbitControls would clamp it back.
    const damping = !walking && this.controls.update();
    const collisionDt = this.collisionLastMs ? Math.min(KEY_MAX_STEP_S, (now - this.collisionLastMs) / 1000) : 0;
    this.collisionLastMs = now;
    // A camera pulled in by a wall eases back out once the wall is gone.
    const uncolliding = !walking && this.constrainCamera(collisionDt);
    if (!uncolliding && !damping) this.collisionLastMs = 0;
    const effectsAnimating = this.updateEffects(now);
    const whelpsAnimating = this.updateWhelpAnimations(now);
    const animating = effectsAnimating || whelpsAnimating || reframing || moving || directing || keyMoving || (!this.walkCaptureActive && walking) || presencesMoving || damping || uncolliding;
    this.updateTokens(now);
    this.updateBars();
    this.updateEffectHover();
    this.emitCompassYaw();
    // Nameplates keep their screen size as the camera moves.
    this.updatePlates();
    this.renderer.render(this.scene, this.camera);
    this.emitPresence();
    return animating;
  }
}

// Untextured bodies take the unit's colour; textured minis keep their texture
// (white multiply). Both turn grey when dead.
function setBodyColor(object: UnitObject) {
  if (!object.mini) return;
  for (const material of object.bodyMaterials) {
    material.color.set(object.dead ? DEAD_COLOR : object.textured ? 0xffffff : object.color);
  }
}

// Loaded on first use so the glTF loader and meshopt decoder stay out of the
// 3D chunk until a boss mini is needed. The minis use EXT_meshopt_compression.
// One glTF loader (and meshopt decoder) for every scene.
let sharedGltfLoader: Promise<GLTFLoader> | null = null;
function gltfLoader(): Promise<GLTFLoader> {
  sharedGltfLoader ??= createGltfLoader();
  return sharedGltfLoader;
}

// A dungeon mesh parsed and placed once, with its floor-probe trees: scenes
// clone `template` (sharing geometry and materials), so a remounted view (a
// layout change, focus mode, the panel's help page) skips the download, the
// parse and the BVH build. Never disposed by a scene; a scene's renderer
// frees its own GPU copies when it is disposed.
interface ParsedDungeonMesh {
  sha256?: string;
  template: THREE.Group;
  caves: DungeonMeshCave[];
  /** Water (and other liquid) planes: units stand on them, but they never block the camera. */
  liquids: DungeonMeshCave[];
  scale: number;
  radius: number;
  /** Top-down probe origin above the transformed geometry, in scene units. */
  floorProbeHeight: number;
}
const parsedDungeonMeshes = new Map<string, Promise<ParsedDungeonMesh | null>>();
const MAX_PARSED_DUNGEON_MESHES = 2;

export function parsedDungeonMesh(request: DungeonMeshRequest): Promise<ParsedDungeonMesh | null> {
  const key = JSON.stringify(request);
  let parsed = parsedDungeonMeshes.get(key);
  if (!parsed) {
    parsed = parseDungeonMesh(request);
    parsedDungeonMeshes.set(key, parsed);
    void parsed.then((result) => {
      if (!result) parsedDungeonMeshes.delete(key);
    });
    for (const oldest of parsedDungeonMeshes.keys()) {
      if (parsedDungeonMeshes.size <= MAX_PARSED_DUNGEON_MESHES) break;
      parsedDungeonMeshes.delete(oldest);
    }
  }
  return parsed;
}

async function parseDungeonMesh(request: DungeonMeshRequest): Promise<ParsedDungeonMesh | null> {
  try {
    // The bytes may already be on their way: the map prefetches them while the encounter processes.
    const [loader, { MeshBVH }, bytes] = await Promise.all([gltfLoader(), import("three-mesh-bvh"), dungeonMeshBytes(request.url)]);
    // Hash the exact buffer before parsing/releasing it; cache provenance with geometry.
    const sha256 = await dungeonMeshSHA256(bytes);
    const gltf = await loader.parseAsync(bytes, THREE.LoaderUtils.extractUrlBase(request.url));
    releaseDungeonMeshBytes(request.url);
    for (const node of gltf.scene.children) node.position.set(0, 0, 0);
    const placement = dungeonMeshPlacement(request.bounds, GROUND_WIDTH);
    const template = new THREE.Group();
    template.rotation.y = placement.rotationY;
    template.scale.setScalar(placement.scale);
    template.position.set(placement.x, 0, placement.z);
    template.add(gltf.scene);
    template.updateMatrixWorld(true);
    const caves: DungeonMeshCave[] = [];
    const liquids: DungeonMeshCave[] = [];
    gltf.scene.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (isLiquid(mesh, gltf.scene)) {
        // Water planes: translucent, drawn after the cave without writing
        // depth; tinted when the entry says the liquid is not water.
        for (const material of materials) {
          material.transparent = true;
          material.depthWrite = false;
          if (request.liquid && "color" in material && material.color instanceof THREE.Color) {
            material.color.set(request.liquid.color);
            material.opacity = request.liquid.opacity;
          }
        }
        mesh.renderOrder = 1;
        liquids.push({ walkable: true, mesh, bvh: new MeshBVH(mesh.geometry), inverse: mesh.matrixWorld.clone().invert() });
        return;
      }
      // Probes use the template's fixed transforms, which every clone shares.
      caves.push({ walkable: isDungeonSurfaceWalkable(mesh, gltf.scene), mesh, bvh: new MeshBVH(mesh.geometry), inverse: mesh.matrixWorld.clone().invert() });
    });
    if (caves.length === 0) return null;
    const bounds = new THREE.Box3().setFromObject(template);
    const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius;
    const floorProbeHeight = dungeonFloorProbeHeight(bounds.max.y);
    return { template, caves, liquids, scale: placement.scale, radius, sha256, floorProbeHeight };
  } catch (error) {
    console.warn("Dungeon mesh unavailable, keeping the map tiles", request.url, error);
    return null;
  }
}

async function createGltfLoader(): Promise<GLTFLoader> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
}

function disposeModelMaterials(materials: readonly THREE.Material[]) {
  for (const material of new Set(materials)) {
    const map = (material as THREE.MeshStandardMaterial).map;
    map?.dispose();
    material.dispose();
  }
}

// The minis' positions are quantized (KHR_mesh_quantization) with the scale in
// the node transform; bake that into float positions, float UVs and fresh
// normals.
function bakedGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
  const source = mesh.geometry.getAttribute("position");
  const positions = new Float32Array(source.count * 3);
  const vertex = new THREE.Vector3();
  const skinned = mesh instanceof THREE.SkinnedMesh ? mesh : null;
  skinned?.skeleton.update();
  for (let index = 0; index < source.count; index++) {
    vertex.fromBufferAttribute(source, index);
    skinned?.applyBoneTransform(index, vertex);
    vertex.applyMatrix4(mesh.matrixWorld).toArray(positions, index * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const uv = mesh.geometry.getAttribute("uv");
  if (uv) {
    const uvs = new Float32Array(uv.count * 2);
    for (let index = 0; index < uv.count; index++) {
      uvs[index * 2] = uv.getX(index);
      uvs[index * 2 + 1] = uv.getY(index);
    }
    geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  }
  const index = mesh.geometry.getIndex();
  if (index) geometry.setIndex(new THREE.BufferAttribute(index.array.slice(), 1));
  geometry.computeVertexNormals();
  return geometry;
}

// The mesh's water planes are the `liquid_*` nodes (a multi-primitive node
// becomes a group of meshes, so check the ancestors too).
function isLiquid(object: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let node: THREE.Object3D | null = object; node && node !== root; node = node.parent) {
    if (/^liquid/i.test(node.name)) return true;
  }
  return false;
}

// 16800 -> "16.8k", 1250000 -> "1.25M", 950 -> "950".
function shortNumber(value: number): string {
  if (value >= 1_000_000) return `${+(value / 1_000_000).toFixed(2)}M`;
  if (value >= 10_000) return `${+(value / 1000).toFixed(1)}k`;
  return String(Math.round(value));
}

function createUnitCalloutMarker(callout: MapUnitCallout, onLoad: () => void): THREE.Sprite {
  const texture = new THREE.TextureLoader().load(raidTargetMarkerImage(callout.marker), onLoad);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.center.set(0.5, 0);
  sprite.visible = false;
  sprite.renderOrder = 6;
  return sprite;
}

function createLabelSprite(text: string): THREE.Sprite {
  const scale = 2;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const font = `500 ${11 * scale}px ui-sans-serif, system-ui, sans-serif`;
  context.font = font;
  const paddingX = 6 * scale;
  canvas.width = Math.ceil(context.measureText(text).width + paddingX * 2);
  canvas.height = 18 * scale;
  context.font = font;
  context.fillStyle = "rgba(0, 0, 0, 0.85)";
  context.beginPath();
  context.roundRect(0, 0, canvas.width, canvas.height, 4 * scale);
  context.fill();
  context.fillStyle = "#ffffff";
  context.textBaseline = "middle";
  context.fillText(text, paddingX, canvas.height / 2 + scale);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
  const worldHeight = 2.4;
  sprite.scale.set(worldHeight * canvas.width / canvas.height, worldHeight, 1);
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 10;
  sprite.userData.text = text;
  return sprite;
}

// Combat text: coloured, outlined, no background.
function createTextTexture(text: string, color: string): { texture: THREE.CanvasTexture; aspect: number } {
  const scale = 2;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const font = `600 ${11 * scale}px ui-sans-serif, system-ui, sans-serif`;
  context.font = font;
  const padding = 3 * scale;
  canvas.width = Math.ceil(context.measureText(text).width + padding * 2);
  canvas.height = 16 * scale;
  context.font = font;
  context.textBaseline = "middle";
  context.lineJoin = "round";
  context.lineWidth = 3 * scale;
  context.strokeStyle = "rgba(0, 0, 0, 0.9)";
  context.strokeText(text, padding, canvas.height / 2 + scale);
  context.fillStyle = color;
  context.fillText(text, padding, canvas.height / 2 + scale);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, aspect: canvas.width / canvas.height };
}

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

// Overshoots past 1 by an amount set by `overshoot`, then settles at 1.
function easeOutBack(t: number, overshoot: number): number {
  const x = t - 1;
  return 1 + (overshoot + 1) * x ** 3 + overshoot * x ** 2;
}

// A white outline round a square icon, traced `fraction` of the way round
// clockwise from 12 o'clock. Drawn on a canvas CAST_ARC_SIZE times the icon,
// about 2 px wide at the icon's on-screen size. A `cut` outline is grey with
// a red tick across its end.
function createArcTexture(fraction: number, cut: boolean): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d")!;
  const inset = (size * (1 - 1 / CAST_ARC_SIZE)) / 2 - 6;
  const far = size - inset;
  const middle = size / 2;
  const points: [number, number][] = [[middle, inset], [far, inset], [far, far], [inset, far], [inset, inset], [middle, inset]];
  let remaining = fraction * 4 * (far - inset);
  let endX = points[0][0];
  let endY = points[0][1];
  let alongX = 1;
  let alongY = 0;
  context.strokeStyle = cut ? CUT_ARC_COLOR : "#ffffff";
  context.lineWidth = 8;
  context.lineCap = "butt";
  context.lineJoin = "miter";
  context.beginPath();
  context.moveTo(...points[0]);
  for (let index = 1; index < points.length && remaining > 0; index++) {
    const [fromX, fromY] = points[index - 1];
    const [toX, toY] = points[index];
    const length = Math.hypot(toX - fromX, toY - fromY);
    const part = Math.min(1, remaining / length);
    endX = fromX + (toX - fromX) * part;
    endY = fromY + (toY - fromY) * part;
    alongX = (toX - fromX) / length;
    alongY = (toY - fromY) / length;
    context.lineTo(endX, endY);
    remaining -= length;
  }
  context.stroke();
  if (cut) {
    // Across the outline, sticking out a little on both sides.
    context.strokeStyle = CUT_TICK_COLOR;
    context.lineWidth = 6;
    context.beginPath();
    context.moveTo(endX - alongY * 12, endY + alongX * 12);
    context.lineTo(endX + alongY * 12, endY - alongX * 12);
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// A sprite material whose `userData.saturation.value` (1 = colour, 0 = grey)
// mixes the texel towards its luminance. Every icon sprite has its own
// material and uniform; the shared cache key compiles one program for all.
function createIconMaterial(): THREE.SpriteMaterial {
  const material = new THREE.SpriteMaterial({ depthTest: false, transparent: true });
  const saturation = { value: 1 };
  material.userData.saturation = saturation;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSaturation = saturation;
    shader.fragmentShader = `uniform float uSaturation;\n${shader.fragmentShader}`.replace(
      "#include <map_fragment>",
      "#include <map_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, uSaturation);",
    );
  };
  material.customProgramCacheKey = () => "cast-icon-saturation";
  return material;
}
