import * as T from "three";
import {
  mapAssetUrl,
  mapManifestUrl,
  type WowMapManifest,
} from "../Technical/mapGallery";
import { replayDungeonMesh } from "../Instance/EventsPanels/Map/dungeonMeshes";

import { molten, venue } from "./venue";
const icons =
  "https://icons.chronicleclassic.com/" + (molten ? "turtle" : "vanillaplus");

// Share the calibration between the lobby, the editor and the 3D scene.
// Only the scene needs to load the mesh itself.
export async function courseMapData() {
  const response = await fetch(mapManifestUrl(icons));
  if (!response.ok) throw new Error("Could not load the replay map manifest.");
  const manifest: WowMapManifest = await response.json();
  const instance = manifest.instances?.find(
    (entry) => entry.mapID === (molten ? 409 : 389),
  );
  const mesh = instance && replayDungeonMesh(instance, undefined);
  if (!mesh) throw new Error(venue + " is missing from the replay manifest.");
  // Keep saved Molten Core positions relative to the original tee near Ragnaros.
  const tee = molten ? new T.Vector3(10, -230, 138) : new T.Vector3();
  const yards = 1;
  const art = instance?.renders;
  const bounds = art?.bounds;
  const map =
    art && bounds
      ? {
          url: mapAssetUrl(icons, art.path),
          width: art.width,
          height: art.height,
          location(left: number, top: number) {
            const wy = bounds.maxY - left * (bounds.maxY - bounds.minY);
            const wx = bounds.maxX - top * (bounds.maxX - bounds.minX);
            return new T.Vector2(
              ((mesh.bounds.maxY + mesh.bounds.minY) / 2 - tee.x - wy) / yards,
              ((mesh.bounds.maxX + mesh.bounds.minX) / 2 - tee.z - wx) / yards,
            );
          },
          point(p: T.Vector2) {
            // Both world axes descend from the top left of the calibrated render.
            const wx =
              (mesh.bounds.maxX + mesh.bounds.minX) / 2 - tee.z - yards * p.y;
            const wy =
              (mesh.bounds.maxY + mesh.bounds.minY) / 2 - tee.x - yards * p.x;
            return {
              x: ((bounds.maxY - wy) / (bounds.maxY - bounds.minY)) * art.width,
              y:
                ((bounds.maxX - wx) / (bounds.maxX - bounds.minX)) * art.height,
            };
          },
        }
      : undefined;
  return { mesh, icons, tee, yards, map };
}
