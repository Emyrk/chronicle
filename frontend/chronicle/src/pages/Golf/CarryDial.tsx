import { type Ball, type Club } from "./course";
import { carryChart } from "./rangefinder";

// Higher shots sit above lower shots, matching the vertical drag direction.
function point(angle: number, radius: number) {
  const t = ((angle - 40) * Math.PI) / 70;
  return { x: 22 + radius * Math.cos(t), y: 156 - radius * Math.sin(t) };
}

export function CarryDial({
  ball,
  club,
  loft,
}: {
  ball: Ball;
  club: Club;
  loft: number;
}) {
  const { byAngle, peak } = carryChart(club, ball);
  const cursor = point(loft, 106);
  const best = point(peak, 106);
  const direction = loft < peak ? "↑" : loft > peak ? "↓" : "✓";
  return (
    <svg
      className="carry-dial"
      viewBox="0 0 256 350"
      role="img"
      aria-label={`Launch ${loft}°, flat carry ${byAngle[loft].carry.toFixed(1)} metres. Maximum at ${peak}°.`}
    >
      <path
        d="M22 262 A106 106 0 0 0 22 50"
        fill="none"
        stroke="#695244"
        strokeWidth="5"
      />
      {Array.from({ length: 15 }, (_, i) => {
        const a = 5 + i * 5;
        const from = point(a, 95),
          to = point(a, 104);
        return (
          <line
            key={a}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            stroke="#efd3ad"
            strokeWidth="1.5"
          />
        );
      })}
      {[75, 60, 50, 40, 30, 20, 5].map((a) => {
        const pos = point(a, 125);
        return (
          <text
            key={a}
            x={pos.x + 10}
            y={pos.y + 5}
            fontSize="15"
            fill={Math.abs(a - loft) <= 2 ? "#ffba58" : "#fff2df"}
          >
            {a}°
            <tspan dx="7" fill="#ffd398">
              {byAngle[a].carry.toFixed(1)} m
            </tspan>
          </text>
        );
      })}
      <circle cx={best.x} cy={best.y} r="5" fill="#77e6dd" />
      <circle
        cx={cursor.x}
        cy={cursor.y}
        r="8"
        fill="#ffb34d"
        stroke="#fff2d2"
        strokeWidth="2"
      />
      <g fill="#fff3df">
        <text x="16" y="125" fontSize="12" letterSpacing="1">
          {club.toUpperCase()}
        </text>
        <text x="16" y="160" fontSize="32" fill="#ffc069">
          {loft}°
        </text>
        <text x="16" y="183" fontSize="18">
          {byAngle[loft].carry.toFixed(1)} m
        </text>
        <text x="16" y="203" fontSize="11" letterSpacing="1">
          FLAT CARRY
        </text>
      </g>
      <path d="M15 298H241" stroke="#ffcf9255" />
      <text x="16" y="328" fontSize="15" fill="#77e6dd">
        {direction} Max at {peak}° · {byAngle[peak].carry.toFixed(1)} m
      </text>
    </svg>
  );
}
