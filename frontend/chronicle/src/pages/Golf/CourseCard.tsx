import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card/Card";
import { defaults } from "./venue";

const par = defaults.reduce((sum, hole) => sum + hole.par, 0);
const points = defaults.flatMap((hole) => [hole.tee, hole.cup]);
const xs = points.map((p) => p.x);
const ys = points.map((p) => p.y);
const margin = 28;
const left = Math.min(...xs) - margin;
const top = Math.min(...ys) - margin;
const viewBox = [
  left,
  top,
  Math.max(...xs) + margin - left,
  Math.max(...ys) + margin - top,
].join(" ");

/** The playable tees and cups, drawn to scale from the course layout. */
export function CourseRoute() {
  return (
    <div className="flex items-center justify-center px-6 pb-6 md:p-6">
      <svg
        viewBox={viewBox}
        className="h-72 w-full sm:h-80 md:h-[27rem]"
        role="img"
        aria-label={`Course route with ${defaults.length} numbered tees and their flags`}
      >
        {defaults.map((h, i) => (
          <line
            key={i}
            x1={h.tee.x}
            y1={h.tee.y}
            x2={h.cup.x}
            y2={h.cup.y}
            strokeWidth={24}
            strokeLinecap="round"
            className="stroke-orange-500/20"
          />
        ))}
        {defaults.slice(1).map((h, i) => (
          <line
            key={i}
            x1={defaults[i].cup.x}
            y1={defaults[i].cup.y}
            x2={h.tee.x}
            y2={h.tee.y}
            strokeWidth={1.5}
            strokeDasharray="1 5"
            strokeLinecap="round"
            className="stroke-foreground/40"
          />
        ))}
        {defaults.map((h, i) => (
          <g key={i}>
            <line
              x1={h.tee.x}
              y1={h.tee.y}
              x2={h.cup.x}
              y2={h.cup.y}
              strokeWidth={2}
              strokeDasharray="5 5"
              className="stroke-amber-400/70"
            />
            <circle
              cx={h.cup.x}
              cy={h.cup.y}
              r={3}
              className="fill-foreground"
            />
            <path
              d={`M${h.cup.x} ${h.cup.y}v-20l12 5-12 5`}
              strokeWidth={1.5}
              strokeLinejoin="round"
              className="fill-orange-500 stroke-foreground"
            />
          </g>
        ))}
        {defaults.map((h, i) => (
          <g key={i}>
            <circle
              cx={h.tee.x}
              cy={h.tee.y}
              r={11}
              strokeWidth={1.5}
              className="fill-card stroke-amber-400"
            />
            <text
              x={h.tee.x}
              y={h.tee.y + 4.5}
              textAnchor="middle"
              className="fill-foreground text-[13px] font-semibold"
            >
              {i + 1}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function Scorecard() {
  return (
    <Card className="gap-4 overflow-hidden pb-0">
      <CardHeader>
        <CardTitle>
          <h2 className="font-wow text-xl font-normal">The course</h2>
        </CardTitle>
        <CardDescription>Straight line from tee to cup</CardDescription>
      </CardHeader>
      <table className="w-full border-t text-sm tabular-nums">
        <thead className="bg-muted text-xs text-muted-foreground">
          <tr>
            <th className="py-2 pl-6 text-left">Hole</th>
            <th className="text-right">Length</th>
            <th className="w-20 pr-6 text-right">Par</th>
          </tr>
        </thead>
        <tbody>
          {defaults.map((h, i) => (
            <tr key={i} className="border-t">
              <td className="py-1.5 pl-6">{i + 1}</td>
              <td className="text-right text-muted-foreground">
                {Math.round(h.tee.distanceTo(h.cup))} m
              </td>
              <td className="pr-6 text-right">{h.par}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t font-semibold">
            <td className="py-2 pl-6">Total</td>
            <td />
            <td className="pr-6 text-right">{par}</td>
          </tr>
        </tfoot>
      </table>
    </Card>
  );
}
