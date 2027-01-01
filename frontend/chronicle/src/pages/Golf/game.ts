import type { GolfSound } from "./sound";
import type { Shot } from "./rounds";
import { overheadMap } from "./overheadMap";
import { course, defaults } from "./venue";
import * as T from "three";
import { measure } from "./rangefinder";
import { markers } from "./markers";
import {
  type Ground,
  type Ball,
  type Club,
  clubs,
  simulate,
  playRadius,
  scoreShot,
  radius,
  cupRadius,
  step,
} from "./course";

export type Score = {
  strokes: number;
  phase: "ready" | "rolling" | "lost" | "lava" | "sunk" | "limit";
  distance: number;
  reading?: ReturnType<typeof measure>;
  custom?: boolean;
  remaining?: number;
  windAngle: number;
  recap: string;
  club: Club;
  loft: number;
  tilting: boolean;
  walking: boolean;
};
// The middle of the sphere UV map wraps around its equator, so the
// stripe rotates with the ball and stays continuous at the seam.
function stripedBallTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "#1262ef";
  ctx.fillRect(0, 29, 64, 6);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function game(
  canvas: HTMLCanvasElement,
  label: HTMLSpanElement,
  angleLabel: HTMLSpanElement,
  report: (score: Score) => void,
  sound: GolfSound,
  ballType: Ball,
) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  let resolution = Math.min(1.5, devicePixelRatio);
  renderer.setPixelRatio(resolution);
  let slowFrames = 0;
  const scene = new T.Scene();
  scene.background = new T.Color(0x291620);
  scene.fog = new T.FogExp2(0x451c1e, 0.012);
  scene.add(new T.HemisphereLight(0xffedda, 0xff8030, 2.4));
  let ground: Ground;
  let cameraFraction: (ball: T.Vector3, eye: T.Vector3) => number;
  let holes = defaults;
  let { cup, tee } = holes[0];
  let holeIndex = 0;
  let recap = "";
  let club: Club = holes[0].club;
  let flag: ReturnType<typeof markers>;
  const cupCenter = new T.Vector3();
  const materials = new Map<T.Material, T.Material>();
  const projected = new T.Vector3();
  const pins = new T.Group();
  scene.add(pins);
  let disposed = false;
  let paused = false;
  let walking = false;
  const scout = new T.Vector3();
  const keys = new Set<string>();
  let yaw = 0,
    tilt = 0;
  function releaseKeys() {
    keys.clear();
  }
  function releaseKey(e: KeyboardEvent) {
    keys.delete(e.code);
  }
  window.addEventListener("blur", releaseKeys);
  window.addEventListener("keyup", releaseKey);
  function walk(dt: number) {
    const forward = Number(keys.has("KeyW")) - Number(keys.has("KeyS"));
    const sideways = Number(keys.has("KeyD")) - Number(keys.has("KeyA"));
    const stride =
      (dt * (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 20 : 6)) /
      Math.max(1, Math.hypot(forward, sideways));
    const x =
      scout.x + stride * (forward * Math.sin(yaw) + sideways * Math.cos(yaw));
    const z =
      scout.z + stride * (-forward * Math.cos(yaw) + sideways * Math.sin(yaw));
    const height = ground(x, z, scout.y - 1.8).height;
    // Cross gaps at the last known elevation. Scouting never changes the ball.
    scout.set(x, Number.isFinite(height) ? height + 1.8 : scout.y, z);
    camera.position.copy(scout);
    camera.rotation.set(tilt, -yaw, 0, "YXZ");
  }
  let locked = false;
  let tilting = false;
  let resized = false;
  function disposeMesh(obj: T.Object3D) {
    if (obj instanceof T.Mesh || obj instanceof T.Points) {
      obj.geometry.dispose();
      obj.material.map?.dispose();
      obj.material.dispose();
    }
  }
  let shot: ReturnType<typeof simulate> | undefined;
  let frame = 0;
  let impactIndex = 0;
  let floor = 0;
  let lieHeight = 0;
  let world: T.Group | undefined;
  const camera = new T.PerspectiveCamera(70, 1, 0.03, 95);
  const stripe = ballType === "slippery" ? stripedBallTexture() : null;
  const ball = new T.Mesh(
    new T.SphereGeometry(radius, 32, 24),
    new T.MeshStandardMaterial({
      map: stripe,
      emissive: 0x515969,
      emissiveMap: stripe,
    }),
  );
  const shadow = new T.Mesh(
    new T.CircleGeometry(0.22, 32),
    new T.MeshBasicMaterial({
      color: 0x09141d,
      transparent: true,
      opacity: 0.55,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  // A short launch vector, independent of power and the eventual landing spot.
  const guideLength = 3.6;
  const guideTip = new T.Vector3();
  const dots = new T.InstancedMesh(
    new T.SphereGeometry(0.052, 10, 8),
    new T.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: false,
      depthWrite: false,
    }),
    12,
  );
  for (let i = 0; i < dots.count; i++) {
    const tip = i === dots.count - 1;
    const offset = (guideLength * (i + 1)) / dots.count;
    const size = tip ? 1.65 : 1;
    dots.setMatrixAt(
      i,
      new T.Matrix4().makeScale(size, size, size).setPosition(0, 0, -offset),
    );
    dots.setColorAt(i, new T.Color(tip ? 0xffbb57 : 0xffffff));
  }
  dots.renderOrder = 9;
  scene.add(ball, shadow, dots);
  const spot = new T.Mesh(
    new T.TorusGeometry(0.32, 0.035, 8, 40),
    new T.MeshBasicMaterial({
      color: 0x79faff,
      depthTest: false,
      depthWrite: false,
    }),
  );
  spot.rotation.x = -Math.PI / 2;
  spot.renderOrder = 8;
  spot.visible = false;
  scene.add(spot);
  let reading: Score["reading"];
  function range(to?: T.Vector2) {
    spot.visible = !!to;
    if (to) spot.position.set(to.x, ground(to.x, to.y).height + 0.06, to.y);
    reading = measure(position, to ?? cup, ground, lieHeight, ballType);
    notify();
  }
  const position = tee.clone(),
    last = position.clone();
  const restingPitch = 0.58;
  let angle = 0,
    pitch = restingPitch,
    strokes = 0,
    phase: Score["phase"] = "ready",
    overview = false;
  let elapsed = 0,
    previous = performance.now();
  function update() {
    elapsed = 0;
    dots.visible = phase === "ready";
    if (world && phase === "ready") range();
    else {
      spot.visible = false;
      notify();
    }
  }
  // Tilting toward the horizon raises the launch angle relative to club loft.
  // Four pixels of vertical drag give one degree at the default sensitivity.
  const pitchPerDegree = 0.005;
  function launchAngle() {
    if (club === "Putter") return 0;
    return Math.round(
      clubs[club].loft + (restingPitch - pitch) / pitchPerDegree,
    );
  }
  function notify() {
    report({
      phase,
      strokes,
      distance: position.distanceTo(cup),
      reading,
      custom: spot.visible,
      remaining: spot.visible
        ? Math.hypot(spot.position.x - cup.x, spot.position.z - cup.y)
        : undefined,
      recap,
      windAngle:
        Math.atan2(holes[holeIndex].wind.x, -holes[holeIndex].wind.y) -
        (overview ? 0 : angle),
      club,
      loft: launchAngle(),
      tilting,
      walking,
    });
  }
  function aim() {
    angle = Math.atan2(cup.x - position.x, position.y - cup.y);
  }
  function shoot(strength: number, recorded?: Shot): Shot | undefined {
    if (phase !== "ready" || !ground) return;
    locked = false;
    if (recorded) {
      club = recorded.club;
      pitch =
        restingPitch + (clubs[club].loft - recorded.loft) * pitchPerDegree;
      angle = recorded.aim;
    }
    angle %= Math.PI * 2;
    shot = simulate(
      position,
      angle,
      strength,
      club,
      ground,
      cup,
      holes[holeIndex].wind,
      tee,
      launchAngle(),
      lieHeight,
      {
        ball: ballType,
        recordedLoss: recorded?.result === "lost" ? recorded.end : undefined,
      },
    );
    impactIndex = 0;
    sound.strike(club, strength);
    last.copy(position);
    frame = 0;
    recap = "";
    phase = "rolling";

    update();
    return {
      club,
      power: strength,
      aim: angle,
      loft: launchAngle(),
      result: shot.result,
      end: shot.frames.at(-1)!.toArray(),
    };
  }
  function startHole(index: number, layout = holes, history: Shot[] = []) {
    walking = false;
    releaseKeys();
    tilting = false;
    holes = layout;
    const hole = holes[index];
    holeIndex = index;
    recap = "";
    tee = hole.tee;
    cup = hole.cup;
    club = hole.club;
    pins.traverse(disposeMesh);
    pins.clear();
    flag = markers(pins, ground, tee, cup);
    cupCenter.set(cup.x, ground(cup.x, cup.y).height, cup.y);
    position.copy(tee);
    lieHeight = ground(tee.x, tee.y).height;
    locked = false;
    pitch = restingPitch;
    overview = false;
    strokes = 0;
    for (const entry of history) {
      strokes = scoreShot(strokes, entry.result).strokes;
      if (entry.result === "ready") {
        const [x, y, z] = entry.end;
        position.set(x, z);
        lieHeight = y;
      }
    }
    aim();
    if (stripe) ball.rotation.set(0, -angle, Math.PI / 6, "YXZ");
    phase = "ready";
    update();
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    resized = true;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  update();
  let drag: { id: number; x: number; y: number; moved: boolean } | undefined;
  let zoom = 1;
  let targetZoom = 1;
  function zoomBall(event: WheelEvent) {
    if (
      paused ||
      locked ||
      walking ||
      overview ||
      event.ctrlKey ||
      !event.deltaY
    )
      return;
    event.preventDefault();
    const unit =
      event.deltaMode === 1
        ? 16
        : event.deltaMode === 2
          ? canvas.clientHeight
          : 1;
    targetZoom = T.MathUtils.clamp(
      targetZoom * Math.exp(event.deltaY * unit * 0.0015),
      0.45,
      3.5,
    );
  }
  canvas.addEventListener("wheel", zoomBall, { passive: false });
  let pinch: { id: number; x: number; y: number; scale: number } | undefined;
  canvas.onpointerdown = (e) => {
    if (locked || phase !== "ready") return;
    if (drag) {
      if (walking || overview || pinch || e.pointerType !== "touch") return;
      canvas.setPointerCapture(e.pointerId);
      drag.moved = true; // Neither finger should place a range marker.
      const distance = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
      pinch = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        scale: targetZoom * Math.max(1, distance),
      };
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  };
  canvas.onpointermove = (e) => {
    if (locked || !drag || phase !== "ready") return;
    if (pinch) {
      const finger =
        e.pointerId === drag.id
          ? drag
          : e.pointerId === pinch.id
            ? pinch
            : undefined;
      if (!finger) return;
      finger.x = e.clientX;
      finger.y = e.clientY;
      const distance = Math.hypot(pinch.x - drag.x, pinch.y - drag.y);
      targetZoom = T.MathUtils.clamp(
        pinch.scale / Math.max(1, distance),
        0.45,
        3.5,
      );
      return;
    }
    if (drag.id !== e.pointerId) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5)
      return;
    drag.moved = true;
    if (walking) {
      yaw += (e.clientX - drag.x) * 0.005;
      tilt = T.MathUtils.clamp(tilt - (e.clientY - drag.y) * 0.005, -1.5, 1.5);
      drag.x = e.clientX;
      drag.y = e.clientY;
      return;
    }
    angle += (e.clientX - drag.x) * 0.005;
    if (!overview) {
      const dy = e.clientY - drag.y;
      if (club === "Putter") {
        pitch = T.MathUtils.clamp(pitch + dy * 0.004, 0.22, 1.25);
      } else {
        if (dy) tilting = true;
        const base = restingPitch + clubs[club].loft * pitchPerDegree;
        pitch = T.MathUtils.clamp(
          pitch + (dy * pitchPerDegree) / 4,
          base - 75 * pitchPerDegree,
          base - 5 * pitchPerDegree,
        );
      }
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
    notify();
  };
  canvas.onpointerup = (e) => {
    if (
      walking ||
      !world ||
      locked ||
      phase !== "ready" ||
      drag?.id !== e.pointerId ||
      drag.moved
    )
      return;
    const rect = canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      ),
      camera,
    );
    const hit = ray.intersectObject(world, true)[0];
    if (!hit) return;
    const { x, z } = hit.point;
    if (
      Math.hypot(x - cup.x, z - cup.y) <= playRadius(tee, cup) &&
      Number.isFinite(ground(x, z).height)
    )
      range(new T.Vector2(x, z));
  };
  canvas.onlostpointercapture = (e) => {
    if (drag?.id !== e.pointerId && pinch?.id !== e.pointerId) return;
    drag = undefined;
    pinch = undefined;
    if (tilting) {
      tilting = false;
      notify();
    }
  };
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.25, Math.max(0, (now - previous) / 1000));
    previous = now;
    // The scene is stationary during the timing challenge. Leave the GPU
    // available for the meter, including on software WebGL.
    if (paused || (locked && !resized)) return;
    resized = false;
    // Keep input responsive on software WebGL and high-density displays.
    slowFrames = dt > 0.055 ? slowFrames + 1 : 0;
    if (slowFrames >= 5 && resolution > 0.55) {
      resolution = Math.max(0.55, resolution * 0.75);
      renderer.setPixelRatio(resolution);
      slowFrames = 0;
    }
    elapsed += dt;
    if (!ground) return;
    if (phase === "rolling" && shot) {
      const { frames, result } = shot;
      frame = Math.min(frames.length - 1, Math.floor(elapsed / step));
      // A slow render can advance across several physics frames.
      while (
        impactIndex < shot.impacts.length &&
        shot.impacts[impactIndex].frame <= frame
      ) {
        sound.bounce(shot.impacts[impactIndex++].speed);
      }
      if (frame === frames.length - 1) sound.finish(result);
      const p = frames[frame];
      const delta = new T.Vector3(p.x - position.x, 0, p.z - position.y);
      ball.rotateOnWorldAxis(
        new T.Vector3(delta.z, 0, -delta.x).normalize(),
        delta.length() / radius,
      );
      position.set(p.x, p.z);
      if (frame === frames.length - 1) {
        const score = scoreShot(strokes, result);
        strokes = score.strokes;
        phase = score.capped ? "limit" : result;
        recap =
          result === "lava"
            ? "Lava · +1 penalty"
            : result === "lost"
              ? "Out of bounds · +1 penalty"
              : (shot.carry ? shot.carry.toFixed(1) + " m carry · " : "") +
                shot.distance.toFixed(1) +
                " m total";
        if (phase === "ready") {
          lieHeight = p.y;
          pitch = restingPitch;
          club =
            measure(position, cup, ground, lieHeight, ballType).pick ??
            "Driver";
          aim();
        }
        update();
      }
    } else if ((phase === "lava" || phase === "lost") && elapsed > 1.2) {
      position.copy(last);
      recap = "";
      pitch = restingPitch;
      phase = "ready";
      update();
    }
    const { x, y: z } = position;
    const fall = phase === "lava" ? elapsed * elapsed * 6 : 0;
    const surface = ground(
      x,
      z,
      phase === "rolling" && shot ? shot.frames[frame].y : lieHeight,
    );
    const nearCup = position.distanceTo(cup) < cupRadius;
    const ballFloor =
      (phase === "rolling" ||
        phase === "sunk" ||
        !Number.isFinite(surface.height)) &&
      shot
        ? shot.frames[frame].y
        : surface.height;
    floor = nearCup ? Math.max(ballFloor, surface.height) : ballFloor;
    ball.position.set(x, ballFloor + radius - fall, z);
    flag.pole.visible = flag.banner.visible =
      overview || position.distanceTo(cup) > 1.3;
    dots.position.copy(ball.position);
    const loft = launchAngle();
    dots.rotation.set(T.MathUtils.degToRad(loft), -angle, 0, "YXZ");
    dots.scale.setScalar(club === "Putter" ? 0.7 : 1);
    shadow.visible =
      Number.isFinite(surface.height) && !nearCup && !fall && !surface.lava;
    if (shadow.visible) shadow.position.set(x, surface.height + 0.03, z);
    zoom = T.MathUtils.damp(zoom, targetZoom, 15, dt);
    if (Math.abs(zoom - targetZoom) < 0.001) zoom = targetZoom;
    // A small lens adjustment keeps zoom responsive even against a cave wall.
    const lens = walking || overview ? 1 : Math.pow(zoom, -0.3);
    if (camera.zoom !== lens) {
      camera.zoom = lens;
      camera.updateProjectionMatrix();
    }
    if (walking) walk(dt);
    else if (overview) {
      const cx = (position.x + cup.x) / 2,
        cz = (position.y + cup.y) / 2;
      const span = Math.max(
        26,
        Math.abs(position.y - cup.y) + 14,
        (Math.abs(position.x - cup.x) + 12) / camera.aspect,
      );
      camera.position.set(
        cx,
        Math.max(surface.height, cupCenter.y) + span * 1.1,
        cz + 1,
      );
      camera.lookAt(cx, cupCenter.y, cz);
    } else {
      const lofted = club !== "Putter";
      const range = (lofted ? 9 : 5.8) * Math.pow(zoom, 0.7);
      const d = range * Math.cos(pitch);
      const dx = Math.sin(angle),
        dz = -Math.cos(angle);
      camera.position.set(
        x - dx * d,
        floor + range * Math.sin(pitch),
        z - dz * d,
      );
      const fraction =
        nearCup || fall ? 1 : cameraFraction(ball.position, camera.position);
      camera.position.lerp(ball.position, 1 - fraction);
      if (lofted) dots.scale.setScalar(Math.min(1, fraction * 2.5 * zoom));
      // Keep the ball centered above the controls through tilt and wall avoidance.
      camera.lookAt(x, floor + radius, z);
      const offset = T.MathUtils.clamp(
        0.38 - 140 / canvas.clientHeight,
        0.06,
        0.24,
      );
      camera.rotateX(
        Math.atan(
          2 *
            offset *
            Math.tan(T.MathUtils.degToRad(camera.getEffectiveFOV() / 2)),
        ),
      );
    }
    if (scene.fog instanceof T.FogExp2)
      scene.fog.density = overview ? 0.002 : 0.007;

    renderer.render(scene, camera);
    angleLabel.hidden = !dots.visible || overview || club === "Putter";
    if (!angleLabel.hidden) {
      guideTip
        .set(0, 0, -guideLength)
        .applyMatrix4(dots.matrixWorld)
        .project(camera);
      angleLabel.style.left = (guideTip.x + 1) * 50 + "%";
      angleLabel.style.top = (1 - guideTip.y) * 50 + "%";
    }
    projected.copy(flag.top).project(camera);
    label.hidden =
      !flag.pole.visible ||
      phase === "sunk" ||
      phase === "limit" ||
      Math.abs(projected.z) > 1 ||
      Math.abs(projected.x) > 1 ||
      Math.abs(projected.y) > 1;
    if (!label.hidden) {
      label.style.left = (projected.x + 1) * 50 + "%";
      label.style.top = "max(40px, " + (1 - projected.y) * 50 + "%)";
      const text = position.distanceTo(cup).toFixed(1) + " m";
      if (label.textContent !== text) label.textContent = text;
    }
  });
  return {
    async load() {
      const { terrain } = await import("./terrain");
      const site = await terrain();
      if (disposed) return;
      world = site.world;
      const terrainUrl =
        course.key === "deadmines" && site.map
          ? overheadMap(renderer, world, site.map)
          : undefined;
      ground = site.ground;
      cameraFraction = site.cameraFraction;
      // Cut the opening only in this view. Replay geometry and textures are shared.
      const cutCup = (source: T.Material) => {
        const existing = materials.get(source);
        if (existing) return existing;
        const material = source.clone();
        material.onBeforeCompile = (shader) => {
          shader.uniforms.cupCenter = { value: cupCenter };
          shader.vertexShader =
            "varying vec3 golfPosition;\n" +
            shader.vertexShader.replace(
              "#include <project_vertex>",
              "#include <project_vertex>\ngolfPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;",
            );
          shader.fragmentShader =
            "varying vec3 golfPosition; uniform vec3 cupCenter;\n" +
            shader.fragmentShader.replace(
              "#include <clipping_planes_fragment>",
              `#include <clipping_planes_fragment>
            vec3 offsetToCup = golfPosition - cupCenter;
            if (abs(offsetToCup.y) < 1.0 && length(offsetToCup.xz) < ${cupRadius}) discard;`,
            );
        };
        materials.set(source, material);
        return material;
      };
      world.traverse((obj) => {
        if (obj instanceof T.Mesh)
          obj.material = Array.isArray(obj.material)
            ? obj.material.map(cutCup)
            : cutCup(obj.material);
      });
      startHole(0);
      scene.add(world);
      camera.far = 2500;
      camera.updateProjectionMatrix();
      return site.map && { ...site.map, terrainUrl };
    },
    toggleWalk() {
      if (locked || phase !== "ready" || !ground) return;
      walking = !walking;
      tilting = false;
      drag = undefined;
      pinch = undefined;
      releaseKeys();
      overview = false;
      dots.visible = !walking;
      if (walking) {
        scout.set(position.x, lieHeight + 1.8, position.y);
        yaw = angle;
        tilt = -0.1;
      }
      notify();
    },
    walkKey(code: string) {
      if (walking) keys.add(code);
    },
    pause(value: boolean) {
      paused = value;
    },
    shoot,
    startHole,
    lock(value: boolean) {
      locked = value;
      tilting = false;
      drag = undefined;
      pinch = undefined;
    },
    nudge(direction: number) {
      if (!locked && phase === "ready") {
        angle += direction * 0.005;
        notify();
      }
    },
    range: () => range(),
    aim() {
      pitch = restingPitch;
      aim();
      range();
    },
    setClub(value: Club) {
      if (club !== value) pitch = restingPitch;
      club = value;

      notify();
    },
    toggle() {
      overview = !overview;
      notify();
      return overview;
    },
    dispose() {
      disposed = true;
      window.removeEventListener("blur", releaseKeys);
      window.removeEventListener("keyup", releaseKey);
      canvas.removeEventListener("wheel", zoomBall);
      observer.disconnect();
      renderer.setAnimationLoop(null);
      canvas.onpointerdown =
        canvas.onpointerup =
        canvas.onpointermove =
        canvas.onlostpointercapture =
          null;
      if (world) scene.remove(world);
      materials.forEach((material) => material.dispose());
      scene.traverse(disposeMesh);
      dots.dispose();
      renderer.dispose();
    },
  };
}
