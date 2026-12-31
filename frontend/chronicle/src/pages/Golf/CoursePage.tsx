import { Lock } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/Card/Card";
import { ClubNav, CoursePicker } from "./ClubNav";
import { CourseBoard } from "./CourseBoard";
import { CourseRoute, Scorecard } from "./CourseCard";
import { CourseIcon } from "./CourseIcon";
import { AbortButton, DailyRounds } from "./DailyRounds";
import { PlayButton } from "./PlayButton";
import { prerequisite, type Lobby } from "./lobby";
import { toPar } from "./rounds";
import { courseLength, coursePar, coursePath, type Course } from "./venue";

export function CoursePage({
  course,
  lobby,
}: {
  course: Course;
  lobby: Lobby;
}) {
  const { status, busy, message, practice, watch, reset } = lobby;
  const required = prerequisite(course, status);
  const par = coursePar(course);
  const today = status?.courses[course.version];
  const best = today?.best ?? undefined;
  return (
    <section className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8 sm:py-8">
      <ClubNav />
      <CoursePicker
        label="Golf courses"
        course={course}
        path={(c) => (c ? coursePath(c) : "/golf")}
      />
      <Card
        className="golf-glow grid gap-0 overflow-hidden py-0 data-[course=deadmines]:md:grid-cols-2 md:grid-cols-[1fr_minmax(17rem,24rem)]"
        data-course={course.key}
      >
        <div className="flex min-w-0 flex-col p-5 sm:p-8 lg:p-10">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-400">
            <CourseIcon course={course} size={18} />
            Azeroth Golf Club
          </p>
          <h1 className="mt-3 font-wow text-4xl leading-tight sm:text-5xl lg:text-6xl">
            {course.name}
          </h1>
          <p className="mt-2 font-serif text-sm italic text-muted-foreground sm:text-base">
            {course.tagline} {course.holes.length} holes, par {par},{" "}
            {Math.round(courseLength(course))} m.
          </p>
          {best !== undefined && (
            <p className="mt-2 text-sm">
              Your best <strong>{best}</strong> ({toPar(best, par)})
            </p>
          )}
          <div className="mt-7 max-w-lg space-y-4 md:mt-auto md:pt-10">
            {required ? (
              <div className="flex items-start gap-2 rounded-md border bg-muted/50 p-3 text-sm">
                <Lock size={16} className="mt-0.5 shrink-0 text-amber-400" />
                <span>
                  Finish a ranked round on {required.name} to unlock{" "}
                  {course.name}.{" "}
                  <Link
                    className="text-primary underline"
                    to={coursePath(required)}
                  >
                    View {required.name}
                  </Link>
                </span>
              </div>
            ) : (
              <DailyRounds status={status} today={today} />
            )}
            {message && (
              <p role="alert" className="text-sm">
                {message}
              </p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <PlayButton lobby={lobby} course={course} />
              <Button
                variant="outline"
                size="lg"
                className="w-full sm:flex-1"
                disabled={busy || !!required}
                onClick={() => practice(course)}
              >
                Practice · Unlimited
              </Button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Every course has its own three ranked rounds a day. Save and
              resume in this browser before the reset. Aborting won’t refund an
              attempt. Other players can watch completed ranked rounds.
            </p>
            <AbortButton today={today} busy={busy} onAborted={reset} />
          </div>
        </div>
        <CourseRoute course={course} />
      </Card>
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_18rem]">
        <CourseBoard
          course={course}
          signedIn={!!status}
          busy={busy}
          watch={watch}
        />
        <Scorecard course={course} />
      </div>
    </section>
  );
}
