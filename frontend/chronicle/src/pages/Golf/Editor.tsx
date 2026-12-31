import { useEffect, useRef, useState } from "react";
import { Vector2 } from "three";
import { courses, type Venue } from "./venue";
import { clubs, type Club } from "./course";
import type { CourseArt } from "./CourseMap";
import {
  draftKey,
  parseLayout,
  problem,
  serialize,
  validate,
  type Hole,
  type Layout,
} from "./layout";

export function Editor({
  course,
  initialCourse,
  art,
  open,
  close,
  play,
}: {
  course: Venue;
  initialCourse: Layout;
  art: CourseArt;
  open: boolean;
  close: () => void;
  play: (layout: Layout, fullCourse?: Layout | null) => void;
}) {
  // Keep the imported practice layout separate from the regular editor draft.
  const storageKey =
    draftKey + (initialCourse === course.holes ? course.draft : ".practice");
  const [draft, setDraft] = useState(() => {
    try {
      return parseLayout(localStorage.getItem(storageKey) ?? "");
    } catch {
      return initialCourse;
    }
  });
  const [parchment, setParchment] = useState(false);
  const [index, select] = useState(0);
  const [mode, setMode] = useState<"tee" | "cup">("tee");
  const [message, say] = useState("");
  const [saved, setSaved] = useState(true);
  const [history, setHistory] = useState<{ draft: Layout; index: number }[]>(
    [],
  );
  const file = useRef<HTMLInputElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, z: 1 });
  const drag = useRef<{
    x: number;
    y: number;
    view: typeof view;
    moved: boolean;
  } | null>(null);
  const mapRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !open) return;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      if (drag.current || !e.deltaY) return;
      const r = map!.getBoundingClientRect();
      const x = ((e.clientX - r.left) * art.width) / r.width;
      const y = ((e.clientY - r.top) * art.height) / r.height;
      const pixels =
        e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1);
      setView((old) => {
        const z = Math.min(32, Math.max(1, old.z * Math.exp(-pixels * 0.0025)));
        const shift = 1 / old.z - 1 / z;
        return {
          z,
          x: Math.max(0, Math.min(art.width * (1 - 1 / z), old.x + x * shift)),
          y: Math.max(0, Math.min(art.height * (1 - 1 / z), old.y + y * shift)),
        };
      });
    }
    map.addEventListener("wheel", wheel, { passive: false });
    return () => map.removeEventListener("wheel", wheel);
  }, [art, open]);
  const hole = draft[index];
  if (!open) return null;
  const { width: w, height: h } = art;
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
  function move(x: number, y: number, z: number) {
    setView({ x: clamp(x, w - w / z), y: clamp(y, h - h / z), z });
  }
  function zoom(z: number) {
    const p = art.point(hole[mode]);
    move(p.x - w / (2 * z), p.y - h / (2 * z), z);
  }
  function save(next: Layout, i = index, undo = false) {
    if (!undo) {
      setHistory([...history.slice(-49), { draft, index }]);
    }
    setDraft(next);
    select(i);
    say("");
    try {
      localStorage.setItem(storageKey, serialize(next));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }
  function patch(change: Partial<Hole>) {
    save(draft.map((a, i) => (i === index ? { ...a, ...change } : a)));
  }
  function choose(i: number) {
    select(i);
    say("");
    setMode("tee");
    const p = art.point(draft[i].tee);
    move(p.x - w / (2 * view.z), p.y - h / (2 * view.z), view.z);
  }
  const issue = validate(hole, art.ground);
  const invalid = draft.findIndex((a) => validate(a, art.ground));
  const elevation =
    art.ground(hole.cup.x, hole.cup.y).height -
    art.ground(hole.tee.x, hole.tee.y).height;
  const size = w / view.z / 46;
  function download() {
    const link = document.createElement("a");
    link.download = course.id + "-course.json";
    link.href = URL.createObjectURL(
      new Blob([serialize(draft)], { type: "application/json" }),
    );
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <div
      className="designer styled-scrollbar"
      role="dialog"
      aria-label="Course editor"
    >
      <div className="workbench">
        <div
          className="drawing"
          style={{ maxWidth: (80 * art.width) / art.height + "dvh" }}
        >
          <div className="tools">
            <strong>Course editor</strong>
            <select
              aria-label="Course map"
              value={course.key}
              disabled={!saved}
              onChange={(event) => {
                window.location.assign("?edit&course=" + event.target.value);
              }}
            >
              {courses.map(({ key, name }) => (
                <option key={key} value={key}>
                  {name}
                  {key === "original" && " (original)"}
                </option>
              ))}
            </select>
            {art.terrainUrl && (
              <select
                aria-label="Map layer"
                value={parchment ? "parchment" : "terrain"}
                onChange={(e) => setParchment(e.target.value === "parchment")}
              >
                <option value="terrain">Terrain</option>
                <option value="parchment">Parchment</option>
              </select>
            )}
            {[1, 2, 4, 8, 16].map((z) => (
              <button
                key={z}
                aria-pressed={view.z === z}
                onClick={() => zoom(z)}
              >
                {z}×
              </button>
            ))}
          </div>
          <svg
            ref={mapRef}
            aria-label={"Draw on " + course.name}
            viewBox={`${view.x} ${view.y} ${w / view.z} ${h / view.z}`}
            style={{ aspectRatio: w / h }}
            onPointerDown={(e) => {
              if (e.button !== 0 || drag.current) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const dx = e.clientX - d.x,
                dy = e.clientY - d.y;
              if (Math.hypot(dx, dy) < 5 && !d.moved) return;
              d.moved = true;
              const scale =
                w / e.currentTarget.getBoundingClientRect().width / d.view.z;
              move(d.view.x - dx * scale, d.view.y - dy * scale, d.view.z);
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              if (
                !d ||
                d.moved ||
                !e.currentTarget.hasPointerCapture(e.pointerId)
              )
                return;
              const r = e.currentTarget.getBoundingClientRect();
              const p = art.location(
                view.x / w + (e.clientX - r.left) / r.width / view.z,
                view.y / h + (e.clientY - r.top) / r.height / view.z,
              );
              const error = problem(p, art.ground);
              if (error) {
                say(error + " · Try a different spot");
                return;
              }
              patch({ [mode]: p });
              if (mode === "tee") setMode("cup");
            }}
          >
            <image
              href={parchment ? art.url : (art.terrainUrl ?? art.url)}
              width={w}
              height={h}
            />
            {[...draft.keys()]
              .sort((a, b) => Number(a === index) - Number(b === index))
              .map((i) => {
                const a = art.point(draft[i].tee),
                  b = art.point(draft[i].cup);
                return (
                  <g key={i} opacity={i === index ? 1 : 0.36}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="#ffcc77"
                      strokeWidth={size * 0.24}
                    />
                    <circle
                      cx={a.x}
                      cy={a.y}
                      r={size * 0.85}
                      fill="#162129"
                      stroke="#78f4ff"
                      strokeWidth={size * 0.13}
                    />
                    <text
                      x={a.x}
                      y={a.y}
                      dy=".35em"
                      fill="white"
                      fontSize={size}
                      fontWeight="bold"
                      textAnchor="middle"
                    >
                      {i + 1}
                    </text>
                    <circle
                      cx={b.x}
                      cy={b.y}
                      r={size * 0.43}
                      stroke="white"
                      strokeWidth={size * 0.12}
                      fill="#f43e55"
                    />
                  </g>
                );
              })}
          </svg>
          <div className="hint" role="status">
            {message ||
              issue ||
              `Tap rock to place the ${mode}. Scroll to zoom · Drag to pan`}
          </div>
        </div>
        <div className="inspector">
          <small>
            MY COURSE · {saved ? "SAVED LOCALLY" : "EXPORT TO SAVE"}
          </small>
          <div>
            <select
              aria-label="Select hole"
              value={index}
              onChange={(e) => choose(+e.target.value)}
            >
              {draft.map((a, i) => (
                <option value={i} key={i}>
                  {i + 1} · {a.name}
                </option>
              ))}
            </select>
            <button
              disabled={draft.length >= 9}
              onClick={() => {
                save(
                  [
                    ...draft,
                    {
                      ...hole,
                      name: "Hole " + (draft.length + 1),
                      wind: new Vector2(),
                    },
                  ],
                  draft.length,
                );
                setMode("tee");
              }}
            >
              Add
            </button>
            <button
              disabled={draft.length === 1}
              onClick={() =>
                save(
                  draft.filter((_, i) => i !== index),
                  Math.max(0, index - 1),
                )
              }
            >
              Remove
            </button>
          </div>
          <div>
            <input
              aria-label="Hole name"
              maxLength={32}
              value={hole.name}
              onChange={(e) => patch({ name: e.target.value })}
            />
            <select
              aria-label="Par"
              value={hole.par}
              onChange={(e) => patch({ par: +e.target.value })}
            >
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  Par {n}
                </option>
              ))}
            </select>
          </div>
          <div>
            <select
              aria-label="Starting club"
              value={hole.club}
              onChange={(e) => patch({ club: e.target.value as Club })}
            >
              {Object.keys(clubs).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <strong>
              {hole.tee.distanceTo(hole.cup).toFixed(1)} m ·{" "}
              {elevation >= 0 ? "↑" : "↓"} {Math.abs(elevation).toFixed(1)} m
            </strong>
          </div>
          <div>
            {(["tee", "cup"] as const).map((k) => (
              <button
                key={k}
                aria-pressed={mode === k}
                onClick={() => {
                  setMode(k);
                  say("");
                }}
              >
                {k === "tee" ? "Place tee" : "Place cup"}
              </button>
            ))}
            <button
              disabled={!history.length}
              onClick={() => {
                const item = history.at(-1);
                setHistory(history.slice(0, -1));
                if (item) save(item.draft, item.index, true);
              }}
            >
              Undo
            </button>
          </div>
          <div>
            <button
              className="primary"
              disabled={!!issue}
              onClick={() => play([hole], invalid < 0 ? draft : null)}
            >
              Test hole
            </button>
            <button disabled={invalid >= 0} onClick={() => play(draft)}>
              Play course
            </button>
          </div>
          {issue && <p role="alert">{issue}</p>}
          {invalid >= 0 && invalid !== index && (
            <p>Check hole {invalid + 1} before playing the course.</p>
          )}
          <div>
            <button
              onClick={() => {
                save([{ ...hole, name: "Hole 1", wind: new Vector2() }], 0);
                setMode("tee");
                zoom(1);
              }}
            >
              New course
            </button>
            <button onClick={download}>Export JSON</button>
            <button onClick={() => file.current?.click()}>Import JSON</button>
          </div>
          <input
            ref={file}
            type="file"
            hidden
            accept=".json"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                save(parseLayout(await f.text()), 0);
                zoom(1);
              } catch {
                say("Choose an exported course JSON file.");
              }
            }}
          />
          <div>
            <button
              onClick={() => {
                save(initialCourse, 0);
                zoom(1);
              }}
            >
              Reset draft
            </button>
            <button onClick={() => play(course.holes)}>Play original</button>
            <button onClick={close}>Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}
