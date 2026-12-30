import * as T from "three";
import { cupDepth, cupRadius, type Ground } from "./course";

export function markers(
  scene: T.Group,
  ground: Ground,
  tee: T.Vector2,
  cup: T.Vector2,
) {
  const lit = (color: number) =>
    new T.MeshBasicMaterial({ color, side: T.DoubleSide });
  const gold = lit(0xffdc75);
  function ring(r: number, width: number, x: number, z: number, m: T.Material) {
    const geo = new T.RingGeometry(r - width, r, 80).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, ground(x + pos.getX(i), z + pos.getZ(i)).height + 0.02);
    }
    const mark = new T.Mesh(geo, m);
    mark.position.set(x, 0, z);
    scene.add(mark);
  }
  ring(0.45, 0.025, tee.x, tee.y, gold);
  const height = ground(cup.x, cup.y).height;
  ring(cupRadius + 0.06, 0.06, cup.x, cup.y, gold);
  const liner = new T.CylinderGeometry(
    cupRadius,
    cupRadius,
    cupDepth,
    80,
    1,
    true,
  );
  const vertices = liner.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const top = ground(
      cup.x + vertices.getX(i),
      cup.y + vertices.getZ(i),
    ).height;
    vertices.setY(i, vertices.getY(i) > 0 ? top + 0.02 : height - cupDepth);
  }
  const wall = new T.Mesh(liner, lit(0x392129));
  const base = new T.Mesh(new T.CircleGeometry(cupRadius, 80), lit(0x0b0608));
  wall.position.set(cup.x, 0, cup.y);
  base.rotation.x = -Math.PI / 2;
  base.position.set(cup.x, height - cupDepth, cup.y);
  scene.add(wall, base);
  ring(0.65, 0.02, cup.x, cup.y, gold);
  const pole = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 3.2), gold);
  pole.position.set(cup.x, height + 1.6, cup.y);
  const flag = new T.Shape();
  flag.moveTo(0, 0);
  flag.lineTo(1.5, -0.48);
  flag.lineTo(0, -0.96);
  const banner = new T.Mesh(new T.ShapeGeometry(flag), lit(0xff3056));
  banner.position.set(cup.x, height + 3.2, cup.y);
  // Keep the pennant visible from the tee even on east-west shots.
  banner.rotation.y = Math.atan2(tee.x - cup.x, tee.y - cup.y);
  scene.add(pole, banner);
  return { top: banner.position, pole, banner };
}
