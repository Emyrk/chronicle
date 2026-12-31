import { ArrowRight, Lock, Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/Card/Card";
import { cn } from "@/lib/utils";
import { ClubNav } from "./ClubNav";
import { CourseDiagram } from "./CourseCard";
import { CourseIcon } from "./CourseIcon";
import { ResetTime } from "./DailyRounds";
import { PlayButton } from "./PlayButton";
import { Podium } from "./Podium";
import { prerequisite, type Lobby } from "./lobby";
import { toPar } from "./rounds";
import { useLeaders } from "./scores";
import {
  boardPath,
  clubPar,
  courseLength,
  coursePar,
  coursePath,
  publishedCourses,
  type Course,
} from "./venue";

function CourseTile({ course, lobby }: { course: Course; lobby: Lobby }) {
  const { data, isError } = useLeaders();
  const par = coursePar(course);
  const required = prerequisite(course, lobby.status);
  const today = lobby.status?.courses[course.version];
  return (
    <Card
      className="golf-glow group relative gap-0 overflow-hidden py-0 transition-colors hover:border-primary"
      data-course={course.key}
    >
      <div className="h-44 p-4 pb-0 sm:h-52">
        <CourseDiagram course={course} compact />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="flex items-center gap-2 font-wow text-2xl">
          <CourseIcon
            course={course}
            size={20}
            className="shrink-0 text-amber-400"
          />
          {/* The link covers the tile. The buttons sit above it. */}
          <Link
            to={coursePath(course)}
            className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {course.name}
          </Link>
        </h3>
        <p className="mt-1 font-serif text-sm italic text-muted-foreground">
          {course.tagline}
        </p>
        <p className="mt-3 text-sm tabular-nums text-muted-foreground">
          {course.holes.length} holes · Par {par} ·{" "}
          {Math.round(courseLength(course))} m
        </p>
        {required ? (
          <p className="mt-1 flex items-center gap-2 text-sm">
            <Lock size={14} className="shrink-0 text-amber-400" />
            Locked · Finish a ranked round on {required.name}
          </p>
        ) : (
          today && (
            <p className="mt-1 text-sm tabular-nums">
              {today.remaining} of 3 rounds left today
              {today.best !== null && (
                <span>
                  {" "}
                  · Your best {today.best} ({toPar(today.best, par)})
                </span>
              )}
            </p>
          )
        )}
        <div className="mt-auto pt-5">
          <h4 className="mb-2 flex items-center gap-2 text-sm font-medium">
            <Trophy size={15} className="text-amber-400" aria-hidden="true" />
            Top players
          </h4>
          <Podium
            label={"Top players on " + course.name}
            leaders={data && (data.courses[course.version] ?? [])}
            failed={isError}
            par={par}
          />
        </div>
        <div className="relative z-10 mt-4 flex flex-wrap gap-2">
          {!required && today?.attempts.some((a) => a.state === "active") ? (
            <PlayButton lobby={lobby} course={course} />
          ) : (
            <Button size="lg" className="flex-1" asChild>
              <Link to={coursePath(course)}>View course</Link>
            </Button>
          )}
          <Button variant="outline" size="lg" className="flex-1" asChild>
            <Link to={boardPath(course)}>
              <Trophy size={16} aria-hidden="true" />
              Full leaderboard
            </Link>
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function Clubhouse({ lobby }: { lobby: Lobby }) {
  const { status, guest, message } = lobby;
  const { data, isError } = useLeaders();
  return (
    <section className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      <ClubNav />
      <Card className="golf-glow grid gap-8 overflow-hidden p-5 sm:p-8 md:grid-cols-2 md:items-center lg:p-10">
        <div>
          <h1 className="font-wow text-4xl leading-tight sm:text-5xl lg:text-6xl">
            Azeroth Golf Club
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
            Start with Ragefire Chasm. Finish a ranked round to unlock the next
            course. Each course gives you three ranked rounds a day and
            unlimited practice.
          </p>
          <p className="mt-3 text-xs text-muted-foreground">
            <ResetTime status={status} />
          </p>
          {message && (
            <p role="alert" className="mt-4 text-sm">
              {message}
            </p>
          )}
          {guest && (
            <div className="mt-5 sm:max-w-xs">
              <PlayButton lobby={lobby} />
            </div>
          )}
        </div>
        <div className="rounded-lg border bg-background/80 p-4 sm:p-5">
          <h2 className="mb-1 flex items-center gap-2 font-wow text-xl">
            <Trophy size={19} className="text-amber-400" aria-hidden="true" />
            Overall top players
          </h2>
          <p className="mb-3 text-xs text-muted-foreground">
            Best ranked round on every course, added together.
          </p>
          <Podium
            label="Overall top players"
            leaders={data?.overall}
            failed={isError}
            par={clubPar}
          />
          <Button size="lg" className="mt-4 w-full" asChild>
            <Link to={boardPath()}>
              Overall leaderboard
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </Card>
      <div>
        <h2 className="mb-4 font-wow text-2xl">Courses</h2>
        <div
          className={cn(
            "grid gap-5 md:grid-cols-2",
            publishedCourses.length > 2 && "xl:grid-cols-3",
          )}
        >
          {publishedCourses.map((course) => (
            <CourseTile key={course.version} course={course} lobby={lobby} />
          ))}
        </div>
      </div>
    </section>
  );
}
