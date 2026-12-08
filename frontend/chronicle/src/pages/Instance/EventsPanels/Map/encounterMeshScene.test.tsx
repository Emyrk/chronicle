import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { EncounterMeshCalibration, EncounterMeshContext } from "./encounterMeshCalibration";
import { emptyWorldFixture } from "./fixtures/emptyWorldFixture";
import { loadMapFixture } from "./fixtures/mapFixture";
import { useMapScene, type MapScene } from "./useMapScene";
import { uiMapDungeonMeshPoint, uiMapPoint } from "./mapModel";

const state = vi.hoisted(() => ({ data: undefined as unknown, candidates: [] as EncounterMeshCalibration[] }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: state.data, isLoading: false }) }));
vi.mock("./useEncounterFloor", () => ({ useEncounterFloor: () => ({
  pending: false, selectedFloorNumber: 3, manualFloorNumber: null, floorUncertain: false, setFloorNumber: () => {},
}) }));
vi.mock("../../SyncModeContext", () => ({ useSyncModeContextOptional: () => null }));
vi.mock("./encounterMeshCalibration", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./encounterMeshCalibration")>();
  return { ...actual, encounterMeshCalibration: (context: EncounterMeshContext) => actual.encounterMeshCalibration(context, state.candidates) };
});

function setup() {
  const nativeBounds = { minX: -674.739990234375, maxX: 653.7210083007813, minY: 1679.0400390625, maxY: 2564.679931640625 };
  const mesh = { path: "3d/shared.glb", bounds: { minX: 1400, maxX: 2300, minY: -500, maxY: 400 }, zMin: 100, zMax: 700, frame: "wow-yup-mirrored-x" };
  const reviewed: EncounterMeshCalibration = {
    id: "reviewed-ring", datasetId: "dataset", mapID: 603, positionMapID: 530, floor: 3,
    encounterName: "Auriaya", enemyEntry: 33515, nativeBounds, sourceMeshPath: mesh.path,
    mesh: { ...mesh, path: `3d/603-${"a".repeat(16)}-ring.glb` }, meshSHA256: "a".repeat(64), axes: { x: 1, y: -1 },
  };
  const loaded = loadMapFixture({ ...emptyWorldFixture,
    instance: { ...emptyWorldFixture.instance, name: "Ulduar", iconBaseUrl: "https://example.test", datasetId: "dataset", positionCoordinateSpace: "ui-map-normalized" },
    encounter: { ...emptyWorldFixture.encounter, name: "Auriaya", mapId: 603, boss: true, enemies: [{ id: "boss", name: "Auriaya", boss: true }] },
    units: { boss: { name: "Auriaya", entry: 33515 } },
    events: [["p", 0, 0, 0.5286, 0.75, null, 530, 0], ["p", 1000, 0, 0.5287, 0.7501, null, 530, 0]],
    manifest: { ...emptyWorldFixture.manifest, instances: [{ mapID: 603, name: "Ulduar", instanceType: 2, directory: "ulduar", floors: [{
      floor: 3, width: 1002, height: 668, tileWidth: 256, tileHeight: 256,
      bounds: nativeBounds, tiles: [{ row: 0, column: 0, fileDataID: 1, path: "tile.webp" }], mesh,
    }] }] },
  });
  for (const encounter of loaded.props.result.encounters.values()) for (const samples of encounter.positionsByUnit.values()) {
    for (const sample of samples) sample.floor = 3;
  }
  state.data = loaded.manifest;
  state.candidates = [reviewed];
  return { ...loaded, reviewed, mesh, nativeBounds };
}

function sceneFor(props: ReturnType<typeof setup>["props"], rawDungeonProjection: boolean): Extract<MapScene, { status: "ready" }> {
  const capture = vi.fn<(scene: MapScene) => void>();
  function Probe() { capture(useMapScene(props, { rawDungeonProjection })); return null; }
  renderToStaticMarkup(<Probe />);
  const captured = capture.mock.calls[0][0];
  expect(captured.status).toBe("ready");
  return captured as Extract<MapScene, { status: "ready" }>;
}

describe("encounter mesh integration", () => {
  it("uses one calibration for markers and all replay/follow samples, but keeps native 2D unchanged", () => {
    const { props, reviewed, nativeBounds } = setup();
    const meshScene = sceneFor(props, true);
    expect(meshScene.mesh).toBe(reviewed.mesh);
    expect(meshScene.meshCalibration).toEqual({ id: reviewed.id, sha256: reviewed.meshSHA256 });
    const marker = meshScene.markers[0];
    expect(marker.point).toEqual(uiMapDungeonMeshPoint(marker.sample, nativeBounds, reviewed.mesh.bounds, reviewed.axes));
    expect(meshScene.followSource.unitsAt(meshScene.cursorMs)[0].point).toEqual(marker.point);
    expect(meshScene.followSource.unitTracks!()[0].samples.at(-1)?.point).toEqual(marker.point);
    const flatScene = sceneFor(props, false);
    expect(flatScene.markers[0].point).toEqual(uiMapPoint(marker.sample));
    expect(flatScene.followSource.key).not.toEqual(meshScene.followSource.key);
  });

  it("does not activate for another encounter on the same floor or leak cached mirrored tracks", () => {
    const { props, mesh, nativeBounds } = setup();
    const calibrated = sceneFor(props, true);
    props.context.instance.encounters[0].name = "Champion of Hodir";
    const ordinary = sceneFor(props, true);
    expect(ordinary.mesh).toBe(mesh);
    expect(ordinary.meshCalibration).toBeUndefined();
    expect(ordinary.followSource.key).not.toBe(calibrated.followSource.key);
    const marker = ordinary.markers[0];
    expect(marker.point).toEqual(uiMapDungeonMeshPoint(marker.sample, nativeBounds, mesh.bounds));
    expect(ordinary.followSource.unitsAt(ordinary.cursorMs)[0].point).toEqual(marker.point);
  });
});
