import { describe, expect, it } from "vitest";
import { encounterMeshCalibration, dungeonMeshDigestMatches, type EncounterMeshCalibration, type EncounterMeshContext } from "./encounterMeshCalibration";
import { renderedDungeonMapPoint, uiMapDungeonMeshPoint } from "./mapModel";

const calibration: EncounterMeshCalibration = {
  id: "reviewed-ring-v1", datasetId: "dataset-uuid", mapID: 603, positionMapID: 530,
  floor: 3, encounterName: "Auriaya", enemyEntry: 33515,
  nativeBounds: { minX: -674.739990234375, maxX: 653.7210083007813, minY: 1679.0400390625, maxY: 2564.679931640625 },
  sourceMeshPath: "3d/shared-floor3.glb",
  mesh: { path: `3d/603-${"a".repeat(16)}-ring.glb`, bounds: { minX: 1400, maxX: 2300, minY: -500, maxY: 400 }, zMin: 100, zMax: 700, frame: "wow-yup-mirrored-x" },
  meshSHA256: "a".repeat(64), axes: { x: 1, y: -1 },
};
function context(): EncounterMeshContext {
  return { datasetId: "dataset-uuid", mapId: 603, positionMapId: 530, floor: 3,
    coordinateSpace: "ui-map-normalized", frame: "wow-yup-mirrored-x", wholeRun: false,
    selectedEncounterIds: ["encounter-uuid"], activeEncounter: { id: "encounter-uuid", name: "Auriaya", mapId: 603, enemyEntries: [33515] },
    nativeBounds: { ...calibration.nativeBounds }, sourceMesh: { ...calibration.mesh, path: calibration.sourceMeshPath },
  };
}

describe("encounter-only mesh registration", () => {
  it("selects one reviewed encounter without replacing the shared floor", () => {
    const input = context();
    expect(encounterMeshCalibration(input, [calibration])).toBe(calibration);
    expect(input.sourceMesh?.path).toBe(calibration.sourceMeshPath);
    expect(encounterMeshCalibration(input)).toBeUndefined(); // Synthetic datasets never select production calibration.
  });

  it("activates the published Auriaya asset only for its reviewed dataset and shared floor", () => {
    const input: EncounterMeshContext = {
      ...context(),
      datasetId: "e6606f7b-7e9e-4bc2-970b-bde8cd500a6b",
      sourceMesh: { ...calibration.mesh, path: "3d/603-floor-3-1fd7380c0e9a3216-mesh.glb" },
    };
    const selected = encounterMeshCalibration(input);
    expect(selected?.mesh.path).toBe("3d/603-ecffbdea7b6e66da-auriaya-source2-patrol-support.glb");
    expect(selected?.meshSHA256).toBe("ecffbdea7b6e66dac9b2d28198397293ec4a8d55aaad06f540bcc0608175d663");
    expect(selected?.axes).toEqual({ x: 1, y: -1 });
    expect(encounterMeshCalibration({ ...input, wholeRun: true })).toBeUndefined();
    expect(encounterMeshCalibration({ ...input, activeEncounter: { ...input.activeEncounter!, name: "Champion of Hodir" } })).toBeUndefined();
  });

  it("selects the reviewed Hodir mesh and raw axes without enabling unreviewed keepers", () => {
    const input: EncounterMeshContext = {
      ...context(),
      datasetId: "e6606f7b-7e9e-4bc2-970b-bde8cd500a6b",
      sourceMesh: { ...calibration.mesh, path: "3d/603-floor-3-1fd7380c0e9a3216-mesh.glb" },
      activeEncounter: { id: "encounter-uuid", name: "Hodir", mapId: 603, enemyEntries: [32845] },
    };
    const selected = encounterMeshCalibration(input);
    expect(selected?.mesh.path).toBe("3d/603-235503709b363fef-registered-source-2.glb");
    expect(selected?.meshSHA256).toBe("235503709b363fefd77561c44e9ef3206207aba5078d199061b9361675d86ff5");
    expect(selected?.axes).toEqual({ x: 1, y: 1 });
    expect(input.sourceMesh?.path).toBe("3d/603-floor-3-1fd7380c0e9a3216-mesh.glb");
    for (const [name, enemyEntry] of [["Freya", 32906]] as const) {
      expect(encounterMeshCalibration({ ...input, activeEncounter: { ...input.activeEncounter!, name, enemyEntries: [enemyEntry] } })).toBeUndefined();
    }
    expect(encounterMeshCalibration({ ...input, wholeRun: true })).toBeUndefined();
    expect(encounterMeshCalibration({ ...input, activeEncounter: { ...input.activeEncounter!, enemyEntries: [33515] } })).toBeUndefined();
    const sample = { timestampMs: 0, mapId: 530, floor: 3, x: 0.6580816, y: 0.621224 };
    const bounds = input.nativeBounds!;
    const raw = { ...sample, x: bounds.maxY - sample.y * (bounds.maxY - bounds.minY), y: bounds.maxX - sample.x * (bounds.maxX - bounds.minX) };
    expect(uiMapDungeonMeshPoint(sample, bounds, selected!.mesh.bounds, selected!.axes))
      .toEqual(renderedDungeonMapPoint(raw, selected!.mesh.bounds));
  });

  it("selects Thorim only for its reviewed identity and preserves Hodir and Auriaya", () => {
    const input: EncounterMeshContext = {
      ...context(),
      datasetId: "e6606f7b-7e9e-4bc2-970b-bde8cd500a6b",
      sourceMesh: { ...calibration.mesh, path: "3d/603-floor-3-1fd7380c0e9a3216-mesh.glb" },
      activeEncounter: { id: "encounter-uuid", name: "Thorim", mapId: 603, enemyEntries: [32865] },
    };
    const selected = encounterMeshCalibration(input);
    expect(selected?.id).toBe("chromie-ulduar-thorim-v1");
    expect(selected?.mesh.path).toBe("3d/603-235503709b363fef-registered-source-2.glb");
    expect(selected?.meshSHA256).toBe("235503709b363fefd77561c44e9ef3206207aba5078d199061b9361675d86ff5");
    expect(selected?.axes).toEqual({ x: 1, y: 1 });
    for (const [name, entry, expected] of [["Hodir", 32845, "chromie-ulduar-hodir-v1"], ["Auriaya", 33515, "chromie-ulduar-auriaya-patrol-v1"], ["Freya", 32906, undefined]] as const) {
      expect(encounterMeshCalibration({ ...input, activeEncounter: { ...input.activeEncounter!, name, enemyEntries: [entry] } })?.id).toBe(expected);
    }
    expect(encounterMeshCalibration({ ...input, activeEncounter: { ...input.activeEncounter!, enemyEntries: [32845] } })).toBeUndefined();
    expect(encounterMeshCalibration({ ...input, wholeRun: true })).toBeUndefined();
    expect(encounterMeshCalibration({ ...input, floor: 2 })).toBeUndefined();
    expect(encounterMeshCalibration({ ...input, datasetId: "other" })).toBeUndefined();
  });

  it.each([
    { datasetId: undefined }, { datasetId: "other" }, { mapId: 530 }, { positionMapId: 603 },
    { floor: 2 }, { coordinateSpace: "world" }, { frame: "other" }, { wholeRun: true },
    { selectedEncounterIds: [] }, { selectedEncounterIds: ["encounter-uuid", "other"] },
    { selectedEncounterIds: ["other"] }, { activeEncounter: undefined }, { nativeBounds: undefined },
    { nativeBounds: { ...calibration.nativeBounds, maxX: 654 } }, { sourceMesh: null },
    { sourceMesh: { ...calibration.mesh, path: "3d/new-shared-floor3.glb" } },
  ] satisfies Partial<EncounterMeshContext>[])("keeps shared placement for mismatched context %j", (invalid) => {
    expect(encounterMeshCalibration({ ...context(), ...invalid }, [calibration])).toBeUndefined();
  });

  it.each([
    { name: "Champion of Hodir" }, { enemyEntries: [34133] }, { mapId: 0 }, { id: "other" },
  ])("does not borrow the artwork anchor's identity: %j", (invalid) => {
    const input = context();
    expect(encounterMeshCalibration({ ...input, activeEncounter: { ...input.activeEncounter!, ...invalid } }, [calibration])).toBeUndefined();
  });

  it.each([
    { id: "" }, { datasetId: "" }, { meshSHA256: "invalid" }, { meshSHA256: "b".repeat(64) },
    { mesh: { ...calibration.mesh, frame: "other" } },
    { mesh: { ...calibration.mesh, bounds: { ...calibration.mesh.bounds, maxX: 0 } } },
  ])("rejects malformed or unpinned calibration %j", (invalid) => {
    expect(encounterMeshCalibration(context(), [{ ...calibration, ...invalid }])).toBeUndefined();
  });

  it("uses reviewed axes independently of the mesh crop and leaves ordinary projections unchanged", () => {
    const sample = { timestampMs: 0, mapId: 530, floor: 3, x: 0.5286, y: 0.75 };
    const x = calibration.nativeBounds.maxY - sample.y * (calibration.nativeBounds.maxY - calibration.nativeBounds.minY);
    const y = -(calibration.nativeBounds.maxX - sample.x * (calibration.nativeBounds.maxX - calibration.nativeBounds.minX));
    const expected = renderedDungeonMapPoint({ ...sample, x, y }, calibration.mesh.bounds);
    expect(uiMapDungeonMeshPoint(sample, calibration.nativeBounds, calibration.mesh.bounds, calibration.axes)).toEqual(expected);
    expect(uiMapDungeonMeshPoint(sample, calibration.nativeBounds, calibration.mesh.bounds)).not.toEqual(expected);
    expect(sample).toEqual({ timestampMs: 0, mapId: 530, floor: 3, x: 0.5286, y: 0.75 });
  });

  it("requires the exact parsed bytes for scoped meshes, including when hashing is unavailable", () => {
    expect(dungeonMeshDigestMatches(calibration.meshSHA256, calibration.meshSHA256)).toBe(true);
    expect(dungeonMeshDigestMatches(calibration.meshSHA256, "b".repeat(64))).toBe(false);
    expect(dungeonMeshDigestMatches(calibration.meshSHA256, undefined)).toBe(false);
    expect(dungeonMeshDigestMatches("", "")).toBe(false);
    expect(dungeonMeshDigestMatches(undefined, undefined)).toBe(true);
  });
});
