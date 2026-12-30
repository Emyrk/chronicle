import type { CourseArt } from "./CourseMap";
import { isDungeonSurfaceWalkable } from "../Instance/EventsPanels/Map/dungeonSurfaces";
import * as T from "three";

// Match the parchment's world rectangle so switching layers preserves zoom and clicks.
// Render before adding the cup, pins and ball. Hide non-walkable ceilings only here.
export function overheadMap(
  renderer: T.WebGLRenderer,
  world: T.Group,
  art: Pick<CourseArt, "width" | "height" | "location">,
) {
  const start = art.location(0, 0);
  const end = art.location(1, 1);
  const camera = new T.OrthographicCamera(
    start.x,
    end.x,
    -start.y,
    -end.y,
    1,
    600,
  );
  camera.position.y = 300;
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  const scene = new T.Scene();
  scene.background = new T.Color(0x17121c);
  const sun = new T.DirectionalLight(0xffeedd, 2);
  sun.position.set(-1, 2, -1);
  const model = world.clone();
  model.traverse((node) => {
    if (node instanceof T.Mesh && !isDungeonSurfaceWalkable(node, model))
      node.visible = false;
  });
  scene.add(model, sun, new T.HemisphereLight(0xffffff, 0xffcccc, 2.3));
  const size = renderer.getSize(new T.Vector2());
  const ratio = renderer.getPixelRatio();
  try {
    renderer.setDrawingBufferSize(art.width * 3, art.height * 3, 1);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/webp", 0.93);
  } finally {
    renderer.setDrawingBufferSize(size.x, size.y, ratio);
  }
}
