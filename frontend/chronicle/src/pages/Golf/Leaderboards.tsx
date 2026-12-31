import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ClubNav, CoursePicker } from "./ClubNav";
import { CourseBoard } from "./CourseBoard";
import { TotalBoard } from "./TotalBoard";
import { prerequisite, type Lobby } from "./lobby";
import { boardPath, coursePath, type Course } from "./venue";

/** Full standings, overall or for one course. */
export function Leaderboards({
  course,
  lobby: { status, busy, watch },
}: {
  course?: Course;
  lobby: Lobby;
}) {
  return (
    <section className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8 sm:py-8">
      <ClubNav />
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h1 className="font-wow text-4xl leading-tight sm:text-5xl">
          Leaderboards
        </h1>
        {course && (
          <Button variant="outline" asChild>
            <Link to={coursePath(course)}>
              {prerequisite(course, status) ? "View" : "Play"} {course.name}
            </Link>
          </Button>
        )}
      </div>
      <CoursePicker
        label="Leaderboard"
        course={course}
        path={boardPath}
        overall
      />
      {course ? (
        <CourseBoard
          course={course}
          signedIn={!!status}
          busy={busy}
          watch={watch}
        />
      ) : (
        <TotalBoard status={status} />
      )}
    </section>
  );
}
