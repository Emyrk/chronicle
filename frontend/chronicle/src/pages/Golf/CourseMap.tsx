import { venue } from "./venue";
import { useState } from "react";
import type { holes as defaults } from "./course";
import type { terrain } from "./terrain";

export type CourseArt = NonNullable<
  Awaited<ReturnType<typeof terrain>>["map"]
> & { terrainUrl?: string };

export function CourseMap({
  holes,
  edit,
  art,
  current,
  open,
  close,
}: {
  holes: typeof defaults;
  edit?: () => void;
  art: CourseArt;
  current: number;
  open: boolean;
  close: () => void;
}) {
  const [focus, setFocus] = useState(current);
  const selected = holes[focus];
  return (
    <div
      hidden={!open}
      className="course-map"
      role="dialog"
      aria-label={venue + " course map"}
    >
      <div className="atlas styled-scrollbar">
        <div
          className="plot"
          style={{ maxWidth: (92 * art.width) / art.height + "dvh" }}
        >
          <img
            src={art.url}
            alt={venue + " overhead map"}
            width={art.width}
            height={art.height}
          />
          <svg viewBox={`0 0 ${art.width} ${art.height}`}>
            {holes.map((h, i) => {
              const tee = art.point(h.tee),
                cup = art.point(h.cup);
              const prev = i > 0 ? art.point(holes[i - 1].cup) : null;
              return (
                <g key={i}>
                  {prev && (
                    <line
                      x1={prev.x}
                      y1={prev.y}
                      x2={tee.x}
                      y2={tee.y}
                      stroke="#ffdfa6"
                      strokeDasharray="13 13"
                      strokeWidth={5}
                      opacity={0.72}
                    />
                  )}
                  <line
                    x1={tee.x}
                    y1={tee.y}
                    x2={cup.x}
                    y2={cup.y}
                    stroke={focus === i ? "#ffbc55" : "#fff4d0"}
                    strokeWidth={12}
                  />
                  <circle
                    cx={cup.x}
                    cy={cup.y}
                    r={17}
                    fill="#ff4161"
                    stroke="white"
                    strokeWidth={5}
                  />
                </g>
              );
            })}
          </svg>
          {holes.map((h, i) => {
            const tee = art.point(h.tee);
            return (
              <button
                key={i}
                aria-pressed={focus === i}
                title={h.name}
                onClick={() => setFocus(i)}
                style={{
                  left: (tee.x / art.width) * 100 + "%",
                  top: (tee.y / art.height) * 100 + "%",
                }}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
        <div className="itinerary">
          <small>
            {holes.length} HOLES · PAR{" "}
            {holes.reduce((sum, h) => sum + h.par, 0)}
          </small>
          <h1>{venue}</h1>
          <p>Numbered tees · Red cups</p>
          {holes.map((h, i) => (
            <button
              key={i}
              onClick={() => setFocus(i)}
              aria-pressed={i === focus}
            >
              <span>
                {i + 1} · {h.name}
              </span>
              {h.tee.distanceTo(h.cup).toFixed(1)} m
            </button>
          ))}
          <p>
            {selected.name} · Par {selected.par} · {selected.club}
          </p>
          {edit && (
            <button className="back" onClick={edit}>
              Edit course
            </button>
          )}
          <button className="back" onClick={close}>
            Back to hole {current + 1}
          </button>
        </div>
      </div>
    </div>
  );
}
