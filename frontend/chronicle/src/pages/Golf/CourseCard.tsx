import { useQuery } from "@tanstack/react-query";
import { Maximize2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { courseMapData } from "./courseMapData";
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
const fallbackBox = [
  left,
  top,
  Math.max(...xs) + margin - left,
  Math.max(...ys) + margin - top,
].join(" ");

/** The playable tees and cups, drawn to scale from the course layout. */
export function CourseRoute() {
  const { data } = useQuery({
    queryKey: ["golf", "course-map", "rfc"],
    queryFn: courseMapData,
    staleTime: Infinity,
    retry: 1,
  });
  const map = data?.map;
  // Draw the picture in course coordinates, so markers and art zoom together.
  const start = map?.location(0, 0);
  const end = map?.location(1, 1);
  const image =
    map && start && end
      ? {
          x: start.x,
          y: start.y,
          width: end.x - start.x,
          height: end.y - start.y,
          href: map.url,
        }
      : undefined;
  const viewBox = image
    ? [image.x, image.y, image.width, image.height].join(" ")
    : fallbackBox;
  const diagram = (
    <svg
      viewBox={viewBox}
      className="h-full w-full"
      role="img"
      aria-label={`Course route with ${defaults.length} numbered tees and their flags`}
    >
      {image && <image {...image} preserveAspectRatio="none" opacity={0.86} />}
      {defaults.map((h, i) => (
        <line
          key={i}
          x1={h.tee.x}
          y1={h.tee.y}
          x2={h.cup.x}
          y2={h.cup.y}
          strokeWidth={image ? 6 : 24}
          strokeLinecap="round"
          className={image ? "stroke-black/65" : "stroke-orange-500/20"}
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
            className="stroke-amber-400"
          />
          <circle cx={h.cup.x} cy={h.cup.y} r={3} className="fill-foreground" />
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
  );
  return (
    <Dialog>
      <DialogTrigger
        className="relative mx-4 mb-4 h-80 cursor-zoom-in rounded-md focus-visible:ring-2 focus-visible:ring-ring md:my-4 md:h-[27rem]"
        aria-label="Expand course map"
      >
        {diagram}
        <Maximize2
          className="absolute right-2 top-2 size-4 text-muted-foreground"
          aria-hidden="true"
        />
      </DialogTrigger>
      <DialogContent
        className="max-w-[min(96vw,70dvh)] p-4"
        aria-describedby={undefined}
      >
        <DialogTitle className="font-wow text-xl">Ragefire Chasm</DialogTitle>
        <div className="h-[min(80dvh,118vw)]">{diagram}</div>
      </DialogContent>
    </Dialog>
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
