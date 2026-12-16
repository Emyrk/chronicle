import type { WowMapFloorBounds, WowMapMeshInstance } from "@/pages/Technical/mapGallery";
import type { EncounterHeightContext } from "./encounterHeightCalibration";

/** A reviewed exception for one encounter, never a replacement for its shared floor. */
export interface EncounterMeshCalibration {
  id: string;
  datasetId: string;
  mapID: number;
  positionMapID: number;
  floor: number;
  encounterName: string;
  enemyEntry: number;
  nativeBounds: WowMapFloorBounds;
  sourceMeshPath: string;
  mesh: WowMapMeshInstance;
  meshSHA256: string;
  axes: { x: 1 | -1; y: 1 | -1 };
}

export interface EncounterMeshContext extends EncounterHeightContext {
  positionMapId: number | null;
  floor: number | null;
  nativeBounds?: WowMapFloorBounds;
  sourceMesh: WowMapMeshInstance | null;
}

// Reviewed encounter-specific previews and real raid tracks; preserve shared-floor placement.
const calibrations: readonly EncounterMeshCalibration[] = [
  {
    // Source3 whole-triangle Z360 cutaway: arena upward vertices end at340.9214,
    // overhead upward vertices begin at368.8107. Shared Vezax geometry is unchanged.
    "id": "chromie-ulduar-yogg-v1",
    "datasetId": "e6606f7b-7e9e-4bc2-970b-bde8cd500a6b",
    "mapID": 603,
    "positionMapID": 530,
    "floor": 4,
    "encounterName": "Yogg-Saron",
    "enemyEntry": 33288,
    "nativeBounds": {
      "minX": -315.75,
      "maxX": 594.75,
      "minY": 1612,
      "maxY": 2219
    },
    "sourceMeshPath": "3d/603-floor-4-c919d984f89cc257-mesh.glb",
    "mesh": {
      "path": "3d/603-e6a60c6b139ee12f-yogg-noq.glb",
      "bounds": {
        "minX": 1731.1053466796875,
        "maxX": 2184.12158203125,
        "minY": -130.78109741210938,
        "maxY": 374.1086120605469
      },
      "zMin": 307.0513000488281,
      "zMax": 359.99707590148665,
      "frame": "wow-yup-mirrored-x"
    },
    "meshSHA256": "e6a60c6b139ee12f04a5675a5c836f0e0ae3fe90f6e09171408b827813dfd623",
    "axes": {
      "x": 1,
      "y": 1
    }
  },
  // Registered source3 and raw axes; the shared native floor4 remains unchanged.
  {
    "id": "chromie-ulduar-vezax-v1",
    "datasetId": "e6606f7b-7e9e-4bc2-970b-bde8cd500a6b",
    "mapID": 603,
    "positionMapID": 530,
    "floor": 4,
    "encounterName": "General Vezax",
    "enemyEntry": 33271,
    "nativeBounds": {
      "minX": -315.75,
      "maxX": 594.75,
      "minY": 1612,
      "maxY": 2219
    },
    "sourceMeshPath": "3d/603-floor-4-c919d984f89cc257-mesh.glb",
    "mesh": {
      "path": "3d/603-695d995f7621740d-registered-source-3.glb",
      "bounds": {
        "minX": 1731.1053466796875,
        "maxX": 2184.12158203125,
        "minY": -130.78109741210938,
        "maxY": 374.1086120605469
      },
      "zMin": 307.0513000488281,
      "zMax": 485.30108642578125,
      "frame": "wow-yup-mirrored-x"
    },
    "meshSHA256": "695d995f7621740d01ea41c47189bc00662bd3b46efda449cd6a9c373d4131e7",
    "axes": {
      "x": 1,
      "y": 1
    }
  },
  // Operator-approved static Opened pose; elevator phase changes are not replayed.
  {
    "id": "chromie-ulduar-mimiron-static-opened-v1",
    "datasetId": "e6606f7b-7e9e-4bc2-970b-bde8cd500a6b",
    "mapID": 603,
    "positionMapID": 530,
    "floor": 5,
    "encounterName": "Mimiron",
    "enemyEntry": 33432,
    "nativeBounds": {
      "minX": 1684.989990234375,
      "maxX": 3254.449951171875,
      "minY": 2122.530029296875,
      "maxY": 3168.830078125
    },
    "sourceMeshPath": "3d/603-floor-5-fa4376f9a6c6606f-mesh.glb",
    "mesh": {
      "path": "3d/603-5706525acfca5bd0-mimiron-opened-textured-noq.glb",
      "bounds": {
        "minX": 2670.0702168376474,
        "maxX": 2818.604718641272,
        "minY": 2490.575557820874,
        "maxY": 2649.9389716275
      },
      "zMin": 340.4610900878906,
      "zMax": 391.4937744140625,
      "frame": "wow-yup-mirrored-x"
    },
    "meshSHA256": "5706525acfca5bd0ffe4eae01fdc56fe20c7bc9c3667ede998edd9e889428514",
    "axes": {
      "x": 1,
      "y": 1
    }
  },
  {
    "id": "chromie-ulduar-auriaya-patrol-v1",
    "datasetId": "e6606f7b-7e9e-4bc2-970b-bde8cd500a6b",
    "mapID": 603,
    "positionMapID": 530,
    "floor": 3,
    "encounterName": "Auriaya",
    "enemyEntry": 33515,
    "nativeBounds": {
      "minX": -674.739990234375,
      "maxX": 653.7210083007813,
      "minY": 1679.0400390625,
      "maxY": 2564.679931640625
    },
    "sourceMeshPath": "3d/603-floor-3-1fd7380c0e9a3216-mesh.glb",
    "mesh": {
      "path": "3d/603-ecffbdea7b6e66da-auriaya-source2-patrol-support.glb",
      "bounds": {
        "minX": 1411.2215576171875,
        "maxX": 2260.505615234375,
        "minY": -465.2095031738281,
        "maxY": 399.60089111328125
      },
      "zMin": 108.33589935302734,
      "zMax": 712.6275024414063,
      "frame": "wow-yup-mirrored-x"
    },
    "meshSHA256": "ecffbdea7b6e66dac9b2d28198397293ec4a8d55aaad06f540bcc0608175d663",
    "axes": {
      "x": 1,
      "y": -1
    }
  },
  {
    "id": "chromie-ulduar-hodir-v1",
    "datasetId": "e6606f7b-7e9e-4bc2-970b-bde8cd500a6b",
    "mapID": 603,
    "positionMapID": 530,
    "floor": 3,
    "encounterName": "Hodir",
    "enemyEntry": 32845,
    "nativeBounds": {
      "minX": -674.739990234375,
      "maxX": 653.7210083007813,
      "minY": 1679.0400390625,
      "maxY": 2564.679931640625
    },
    "sourceMeshPath": "3d/603-floor-3-1fd7380c0e9a3216-mesh.glb",
    "mesh": {
      "path": "3d/603-235503709b363fef-registered-source-2.glb",
      "bounds": {
        "minX": 1411.2215576171875,
        "maxX": 2260.505615234375,
        "minY": -465.2095031738281,
        "maxY": 399.60089111328125
      },
      "zMin": 108.33589935302734,
      "zMax": 712.6275024414063,
      "frame": "wow-yup-mirrored-x"
    },
    "meshSHA256": "235503709b363fefd77561c44e9ef3206207aba5078d199061b9361675d86ff5",
    "axes": {
      "x": 1,
      "y": 1
    }
  },
  {
    "id": "chromie-ulduar-thorim-v1",
    "datasetId": "e6606f7b-7e9e-4bc2-970b-bde8cd500a6b",
    "mapID": 603,
    "positionMapID": 530,
    "floor": 3,
    "encounterName": "Thorim",
    "enemyEntry": 32865,
    "nativeBounds": {
      "minX": -674.739990234375,
      "maxX": 653.7210083007813,
      "minY": 1679.0400390625,
      "maxY": 2564.679931640625
    },
    "sourceMeshPath": "3d/603-floor-3-1fd7380c0e9a3216-mesh.glb",
    "mesh": {
      "path": "3d/603-235503709b363fef-registered-source-2.glb",
      "bounds": {
        "minX": 1411.2215576171875,
        "maxX": 2260.505615234375,
        "minY": -465.2095031738281,
        "maxY": 399.60089111328125
      },
      "zMin": 108.33589935302734,
      "zMax": 712.6275024414063,
      "frame": "wow-yup-mirrored-x"
    },
    "meshSHA256": "235503709b363fefd77561c44e9ef3206207aba5078d199061b9361675d86ff5",
    "axes": {
      "x": 1,
      "y": 1
    }
  },
  {
    "id": "chromie-ulduar-freya-v1",
    "datasetId": "e6606f7b-7e9e-4bc2-970b-bde8cd500a6b",
    "mapID": 603,
    "positionMapID": 530,
    "floor": 3,
    "encounterName": "Freya",
    "enemyEntry": 32906,
    "nativeBounds": {
      "minX": -674.739990234375,
      "maxX": 653.7210083007813,
      "minY": 1679.0400390625,
      "maxY": 2564.679931640625
    },
    "sourceMeshPath": "3d/603-floor-3-1fd7380c0e9a3216-mesh.glb",
    "mesh": {
      "path": "3d/603-e37118d4e78c65da-freya-noq.glb",
      "bounds": {
        "minX": 2199.999755859375,
        "maxX": 2466.6669921875,
        "minY": -133.3332977294922,
        "maxY": 100
      },
      "zMin": 413.8612976074219,
      "zMax": 513.2471923828125,
      "frame": "wow-yup-mirrored-x"
    },
    "meshSHA256": "e37118d4e78c65daf26ed2c320756040c4fb02b6afdf5ce8f78836a01622ff65",
    "axes": {
      "x": 1,
      "y": 1
    }
  },
];

export function encounterMeshCalibration(
  context: EncounterMeshContext,
  candidates: readonly EncounterMeshCalibration[] = calibrations,
): EncounterMeshCalibration | undefined {
  const active = context.activeEncounter;
  if (context.wholeRun || context.coordinateSpace !== "ui-map-normalized"
    || context.selectedEncounterIds.length !== 1
    || context.selectedEncounterIds[0] !== active?.id
    || context.frame !== "wow-yup-mirrored-x") return undefined;
  return candidates.find((calibration) => {
    const bounds = context.nativeBounds;
    return Boolean(calibration.id && calibration.datasetId
      && context.datasetId === calibration.datasetId
      && context.mapId === calibration.mapID && active?.mapId === calibration.mapID
      && context.positionMapId === calibration.positionMapID && context.floor === calibration.floor
      && active?.name === calibration.encounterName && active.enemyEntries.includes(calibration.enemyEntry)
      && context.sourceMesh?.path === calibration.sourceMeshPath
      && bounds && (["minX", "maxX", "minY", "maxY"] as const)
        .every((key) => bounds[key] === calibration.nativeBounds[key])
      && calibration.mesh.frame === context.frame
      && Object.values(calibration.mesh.bounds).every(Number.isFinite)
      && Number.isFinite(calibration.mesh.zMin) && Number.isFinite(calibration.mesh.zMax)
      && calibration.mesh.zMax > calibration.mesh.zMin
      && calibration.mesh.bounds.maxX > calibration.mesh.bounds.minX
      && calibration.mesh.bounds.maxY > calibration.mesh.bounds.minY
      && /^[a-f0-9]{64}$/.test(calibration.meshSHA256)
      && calibration.mesh.path.includes(calibration.meshSHA256.slice(0, 16))
      && [1, -1].includes(calibration.axes.x) && [1, -1].includes(calibration.axes.y));
  });
}

/** An unavailable digest must fail closed for a mesh with reviewed registration. */
export function dungeonMeshDigestMatches(expected: string | undefined, actual: string | undefined): boolean {
  return expected === undefined || (/^[a-f0-9]{64}$/.test(expected) && expected === actual);
}
