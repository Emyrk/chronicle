import * as T from "three";
import {
  mapAssetUrl,
  mapManifestUrl,
  type WowMapManifest,
} from "../Technical/mapGallery";
import { replayDungeonMesh } from "../Instance/EventsPanels/Map/dungeonMeshes";

import type { Venue } from "./venue";

async function loadManifest(icons: string): Promise<WowMapManifest> {
  const response = await fetch(mapManifestUrl(icons));
  if (!response.ok) throw new Error("Could not load the replay map manifest.");
  return response.json();
}

// Turtle publishes the dungeon as UI map tiles. Its other Deadmines map
// covers the outdoor entrance on map 0, outside the playable mesh.
async function deadminesArt() {
  const base = "https://icons.chronicleclassic.com/turtle";
  const manifest = await loadManifest(base);
  const dungeon = manifest.maps.find((map) => map.id === 637);
  const region = dungeon?.assignments?.find((a) => a.mapID === 36)?.region;
  const layer = dungeon?.art?.[0]?.layers[0];
  if (!region || !layer?.tiles.length)
    throw Error("Deadmines map tiles are unavailable.");
  const [minX, minY, , maxX, maxY] = region;
  const { width, height, tileWidth, tileHeight } = layer;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Could not draw the Deadmines map.");
  await Promise.all(
    layer.tiles.map(async (tile) => {
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.src = mapAssetUrl(base, tile.path);
      await image.decode();
      ctx.drawImage(image, tile.column * tileWidth, tile.row * tileHeight);
    }),
  );
  return {
    url: canvas.toDataURL(),
    width,
    height,
    bounds: { minX, minY, maxX, maxY },
  };
}

// Share the calibration between the lobby, the editor and the 3D scene.
// Only the scene needs to load the mesh itself.
export async function courseMapData(course: Venue) {
  const icons = "https://icons.chronicleclassic.com/" + course.namespace;
  const manifest = await loadManifest(icons);
  const instance = manifest.instances?.find(
    (entry) => entry.mapID === course.mapId,
  );
  const mesh = instance && replayDungeonMesh(instance, undefined);
  if (!mesh) throw new Error(course.name + " is missing from the replay manifest.");
  // Keep saved Molten Core positions relative to the original tee near Ragnaros.
  const tee =
    course.key === "mc" ? new T.Vector3(10, -230, 138) : new T.Vector3();
  const yards = 1;
  const render = instance?.renders;
  const art =
    course.key === "deadmines"
      ? await deadminesArt()
      : render && { ...render, url: mapAssetUrl(icons, render.path) };
  const bounds = art?.bounds;
  const map =
    art && bounds
      ? {
          url: art.url,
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
