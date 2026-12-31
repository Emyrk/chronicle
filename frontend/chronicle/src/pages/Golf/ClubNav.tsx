import { LandPlot, Trophy } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { publishedCourses, type Course } from "./venue";

const focus =
  "outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";

/** The club's main pages. Sits above everything so scores are one tap away. */
export function ClubNav() {
  const { pathname } = useLocation();
  const scores = pathname.startsWith("/golf/leaderboards");
  const home = /^\/golf\/?$/.test(pathname);
  return (
    <nav aria-label="Golf club" className="flex gap-2">
      {(
        [
          ["/golf", "Clubhouse", LandPlot, home],
          ["/golf/leaderboards", "Leaderboards", Trophy, scores],
        ] as const
      ).map(([to, label, Icon, current]) => (
        <Link
          key={to}
          to={to}
          aria-current={current ? "page" : undefined}
          className={cn(
            focus,
            "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-medium sm:flex-none",
            current
              ? "border-amber-400/60 bg-amber-400/10 text-foreground"
              : "bg-card text-muted-foreground hover:border-amber-400/60 hover:text-foreground",
          )}
        >
          <Icon size={18} className="text-amber-400" aria-hidden="true" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** One link per course. Scrolls sideways on phones and wraps on wider screens. */
export function CoursePicker({
  label,
  course,
  path,
  overall,
}: {
  label: string;
  course?: Course;
  path: (course?: Course) => string;
  /** Adds a first link for all courses together. */
  overall?: boolean;
}) {
  return (
    <nav
      aria-label={label}
      className="styled-scrollbar -mx-1 flex gap-1 overflow-x-auto p-1 sm:flex-wrap"
    >
      {[...(overall ? [undefined] : []), ...publishedCourses].map((c) => (
        <Link
          key={c?.version ?? "overall"}
          to={path(c)}
          aria-current={c === course ? "page" : undefined}
          className={cn(
            focus,
            "flex min-h-10 shrink-0 items-center rounded-md px-3 text-sm font-medium",
            c === course
              ? "bg-muted text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {c?.name ?? "Overall"}
        </Link>
      ))}
    </nav>
  );
}
