import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyWorldFixture } from "./fixtures/emptyWorldFixture";
import { loadMapFixture } from "./fixtures/mapFixture";
import { flatMapYardStep } from "./mapModel";
import { useMapScene, type MapScene } from "./useMapScene";

const query = vi.hoisted(() => ({ data: undefined as unknown, isLoading: false, error: null as Error | null }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => query }));
vi.mock("./useEncounterFloor", () => ({ useEncounterFloor: () => ({
  pending: false, selectedFloorNumber: null, manualFloorNumber: null, floorUncertain: false, setFloorNumber: () => {},
}) }));
vi.mock("../../SyncModeContext", () => ({ useSyncModeContextOptional: () => null }));

function sceneFor(props = loadMapFixture(emptyWorldFixture).props): MapScene {
  const capture = vi.fn<(scene: MapScene) => void>();
  function Probe() { capture(useMapScene(props)); return null; }
  renderToStaticMarkup(<Probe />);
  return capture.mock.calls[0][0];
}

beforeEach(() => { query.data = undefined; query.error = null; query.isLoading = false; });

describe("position-only replay", () => {
  it.each(["no CDN", "empty manifest", "manifest failure"])("replays positions with %s", (reason) => {
    const { props } = loadMapFixture(emptyWorldFixture);
    if (reason !== "no CDN") props.context.instance.iconBaseUrl = "https://example.test";
    if (reason === "empty manifest") query.data = emptyWorldFixture.manifest;
    if (reason === "manifest failure") query.error = new Error("offline");
    const scene = sceneFor(props);
    expect(scene.status).toBe("ready");
    if (scene.status !== "ready") return;
    expect(scene.mapName).toBe("Empty world");
    expect(scene.ground.positionOnly).toBe(true);
    expect(scene.markers).toHaveLength(2);
    expect(scene.mesh).toBeNull();
    expect(scene.autoFit).toEqual({ centerX: 0.5, centerY: 0.5, zoom: 1 });
    expect(scene.followSource.unitsAt(scene.cursorMs).every(unit => unit.z === undefined)).toBe(true);
    expect(flatMapYardStep(scene.projectSample, scene.markers[0].sample, true, undefined)).not.toBeNull();
  });

  it("does not fabricate units without positions, even after a manifest failure", () => {
    const { props } = loadMapFixture(emptyWorldFixture);
    props.result.encounters.clear();
    query.error = new Error("offline");
    expect(sceneFor(props)).toMatchObject({ status: "message", title: "No position telemetry" });
  });

  it("keeps normalized positions relative, with no yard calibration", () => {
    const { props } = loadMapFixture(emptyWorldFixture);
    props.context.instance.positionCoordinateSpace = "ui-map-normalized";
    for (const encounter of props.result.encounters.values()) {
      for (const positions of encounter.positionsByUnit.values()) {
        for (const sample of positions) { sample.x /= 1000; sample.y /= 1000; }
      }
    }
    const scene = sceneFor(props);
    expect(scene.status).toBe("ready");
    if (scene.status !== "ready") return;
    expect("bounds" in scene.ground.canvas).toBe(false);
    expect(flatMapYardStep(scene.projectSample, scene.markers[0].sample, false, undefined)).toBeNull();
  });

  it("falls back for a published floor without renderable artwork", () => {
    query.data = { ...emptyWorldFixture.manifest, instances: [{
      mapID: 99999, name: "No tiles", floors: [{ floor: 1, width: 100, height: 100,
        tileWidth: 100, tileHeight: 100, tiles: [],
      }],
    }] };
    expect(sceneFor()).toMatchObject({ status: "ready", mapName: "Empty world" });
  });

  it("does not show a grid when all positions are nonfinite", () => {
    const { props } = loadMapFixture(emptyWorldFixture);
    for (const encounter of props.result.encounters.values()) {
      for (const positions of encounter.positionsByUnit.values()) {
        for (const sample of positions) sample.x = NaN;
      }
    }
    expect(sceneFor(props)).toMatchObject({ status: "message", title: "No position telemetry" });
  });

  it("uses the telemetry map identity rather than unrelated encounter artwork metadata", () => {
    const { props } = loadMapFixture(emptyWorldFixture);
    for (const encounter of props.result.encounters.values()) {
      for (const positions of encounter.positionsByUnit.values()) {
        for (const sample of positions) sample.mapId = 12345;
      }
    }
    expect(sceneFor(props)).toMatchObject({ status: "ready", worldMapId: 12345, displayedMapId: 12345 });
  });

  it("prefers working published maps over the grid", () => {
    query.data = { ...emptyWorldFixture.manifest, instances: [{
      mapID: 99999, name: "Published map", floors: [{ floor: 1, width: 100, height: 100,
        tileWidth: 100, tileHeight: 100, tiles: [{ row: 0, column: 0, fileDataID: 1, path: "tile.png" }],
        bounds: { minX: 0, maxX: 500, minY: 0, maxY: 500 },
      }],
    }] };
    const { props } = loadMapFixture(emptyWorldFixture);
    props.context.instance.iconBaseUrl = "https://example.test";
    const scene = sceneFor(props);
    expect(scene).toMatchObject({ status: "ready", mapName: "Published map" });
    if (scene.status === "ready") expect(scene.ground.positionOnly).not.toBe(true);
  });
});
