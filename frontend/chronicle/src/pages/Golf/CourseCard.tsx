import { useQuery } from "@tanstack/react-query";
import { Maximize2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { courseMapData } from "./courseMapData";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card/Card";
import { courseLength, coursePar, type Venue } from "./venue";

const margin = 28;

/** The playable tees and cups, drawn to scale from the course layout. */
export function CourseDiagram({
  course,
  compact,
}: {
  course: Venue;
  compact?: boolean;
}) {
  const { holes } = course;
  const { data } = useQuery({
    queryKey: ["golf", "course-map", course.key],
    queryFn: () => courseMapData(course),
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
  const points = holes.flatMap((hole) => [hole.tee, hole.cup]);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const left = Math.min(...xs) - margin;
  const top = Math.min(...ys) - margin;
  const box = image ?? {
    x: left,
    y: top,
    width: Math.max(...xs) + margin - left,
    height: Math.max(...ys) + margin - top,
  };
  // Courses differ in size. Keep markers readable at the same drawn size.
  const unit = compact ? box.height / 330 : Math.max(1, box.width / 480);
  return (
    <svg
      viewBox={[box.x, box.y, box.width, box.height].join(" ")}
      className="h-full w-full"
      role="img"
      aria-label={`${course.name} route with ${holes.length} numbered tees and their flags`}
    >
      {image && <image {...image} preserveAspectRatio="none" opacity={0.86} />}
      {holes.map((h, i) => (
        <line
          key={i}
          x1={h.tee.x}
          y1={h.tee.y}
          x2={h.cup.x}
          y2={h.cup.y}
          strokeWidth={unit * (image ? 6 : 24)}
          strokeLinecap="round"
          className={image ? "stroke-black/65" : "stroke-orange-500/20"}
        />
      ))}
      {holes.slice(1).map((h, i) => (
        <line
          key={i}
          x1={holes[i].cup.x}
          y1={holes[i].cup.y}
          x2={h.tee.x}
          y2={h.tee.y}
          strokeWidth={1.5 * unit}
          strokeDasharray={`${unit} ${5 * unit}`}
          strokeLinecap="round"
          className="stroke-foreground/40"
        />
      ))}
      {holes.map((h, i) => (
        <g key={i}>
          <line
            x1={h.tee.x}
            y1={h.tee.y}
            x2={h.cup.x}
            y2={h.cup.y}
            strokeWidth={2 * unit}
            strokeDasharray={5 * unit}
            className="stroke-amber-400"
          />
          <circle cx={h.cup.x} cy={h.cup.y} r={3 * unit} className="fill-foreground" />
          <path
            d={`M${h.cup.x} ${h.cup.y}v${-20 * unit}l${12 * unit} ${5 * unit} ${-12 * unit} ${5 * unit}`}
            strokeWidth={1.5 * unit}
            strokeLinejoin="round"
            className="fill-orange-500 stroke-foreground"
          />
        </g>
      ))}
      {holes.map((h, i) => (
        <g key={i}>
          <circle
            cx={h.tee.x}
            cy={h.tee.y}
            r={11 * unit}
            strokeWidth={1.5 * unit}
            className="fill-card stroke-amber-400"
          />
          <text
            x={h.tee.x}
            y={h.tee.y + 4.5 * unit}
            fontSize={13 * unit}
            textAnchor="middle"
            className="fill-foreground font-semibold"
          >
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function CourseRoute({ course }: { course: Venue }) {
  return (
    <Dialog>
      <DialogTrigger
        className={cn(
          "relative mx-4 mb-4 cursor-zoom-in rounded-md focus-visible:ring-2 focus-visible:ring-ring md:my-4 md:h-[27rem]",
          course.key === "deadmines" ? "h-56 sm:h-80" : "h-80",
        )}
        aria-label="Expand course map"
      >
        <CourseDiagram course={course} />
        <Maximize2
          className="absolute right-2 top-2 size-4 text-muted-foreground"
          aria-hidden="true"
        />
      </DialogTrigger>
      <DialogContent
        className="w-auto max-w-[96vw] p-4 sm:max-w-[min(96vw,60rem)]"
        aria-describedby={undefined}
      >
        <DialogTitle className="font-wow text-xl">
          {course.name}
        </DialogTitle>
        <div className="h-[min(80dvh,118vw)]"><CourseDiagram course={course} /></div>
      </DialogContent>
    </Dialog>
  );
}

export function Scorecard({ course }: { course: Venue }) {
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
          {course.holes.map((h, i) => (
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
            <td className="text-right font-normal text-muted-foreground">
              {Math.round(courseLength(course))} m
            </td>
            <td className="pr-6 text-right">{coursePar(course)}</td>
          </tr>
        </tfoot>
      </table>
    </Card>
  );
}
