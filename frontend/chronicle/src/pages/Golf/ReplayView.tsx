import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import {
  ArrowLeft,
  CircleAlert,
  LandPlot,
  LoaderCircle,
  Lock,
  Play,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/Card/Card";
import { cn } from "@/lib/utils";
import { CourseRoute } from "./CourseCard";
import { CourseIcon } from "./CourseIcon";
import { Golf } from "./Golf";
import {
  GolfError,
  replayPath,
  replayTarget,
  request,
  type Replay,
} from "./rounds";
import { publishedCourse } from "./venue";
import type { GolfSound } from "./sound";

type Recording = { username: string; replay: Replay };

export function ReplayView({ id, sound }: { id: string; sound: GolfSound }) {
  const navigate = useNavigate();
  const location = useLocation();
  const action = useNavigationType();
  const [playing, setPlaying] = useState(
    action === "PUSH" && location.state?.watch === true,
  );
  const [recording, setRecording] = useState<Recording>();
  const valid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);
  const [error, setError] = useState(valid ? "" : "Invalid round link.");
  const [login, setLogin] = useState(false);
  useEffect(() => {
    let live = true;
    if (!valid) return;
    request<Recording>("rounds/" + id)
      .then((data) => {
        if (!live) return;
        if (!publishedCourse(data.replay.course))
          setError("This replay uses another course version.");
        else setRecording(data);
      })
      .catch((e) => {
        if (!live) return;
        if (e instanceof GolfError && e.status === 401) setLogin(true);
        else
          setError("This recording is unavailable or you don’t have access.");
      });
    return () => {
      live = false;
    };
  }, [id, valid]);
  useEffect(() => {
    if (error || login) sound.dispose();
  }, [error, login, sound]);
  const target = useMemo(() => {
    if (!recording) return null;
    const start = replayTarget(
      new URLSearchParams(location.search),
      recording.replay,
    );
    return (
      start && {
        mode: "watch" as const,
        id,
        username: recording.username,
        log: recording.replay,
        ...start,
      }
    );
  }, [id, recording, location]);
  function leave() {
    if (location.state?.watch) navigate(-1);
    else navigate("/golf", { replace: true });
  }
  const course = recording && publishedCourse(recording.replay.course);
  if (playing && course && target) {
    return (
      <Golf
        course={course}
        playerSound={sound}
        leave={leave}
        session={target}
        onSeek={(hole, stroke) =>
          navigate(
            replayPath(
              id,
              hole + 1,
              stroke === undefined ? undefined : stroke + 1,
            ),
            { replace: true, state: location.state },
          )
        }
      />
    );
  }
  return (
    <section className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
      <Card
        className="golf-glow grid gap-0 overflow-hidden py-0 md:grid-cols-[1fr_minmax(17rem,24rem)]"
        data-course={course?.key}
      >
        <div className="flex min-w-0 flex-col p-5 sm:p-8 lg:p-10">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-400">
            {course ? (
              <CourseIcon course={course} size={18} />
            ) : (
              <LandPlot size={18} aria-hidden="true" />
            )}
            Azeroth Golf Club
          </p>
          <h1 className="mt-3 font-wow text-4xl leading-tight sm:text-5xl lg:text-6xl">
            Golf replay
          </h1>
          <p className="mt-2 font-serif text-sm italic text-muted-foreground sm:text-base">
            {course?.name}
          </p>
          <div className="mt-7 flex max-w-lg flex-col gap-4 md:mt-auto md:pt-10">
            {login ? (
              <>
                <Notice icon={Lock} title="A round was shared with you">
                  <p>Sign in and you’ll come straight back to this shot.</p>
                </Notice>
                <Button size="lg" asChild>
                  <a
                    href={
                      "/login?from=" +
                      encodeURIComponent(location.pathname + location.search)
                    }
                  >
                    Sign in to watch this replay
                  </a>
                </Button>
              </>
            ) : error ? (
              <Notice icon={CircleAlert} title="Replay unavailable">
                <p role="alert">{error}</p>
              </Notice>
            ) : !recording ? (
              <Notice
                icon={LoaderCircle}
                iconClassName="motion-safe:animate-spin"
                title="Fetching the scorecard"
              >
                <p role="status">Loading replay…</p>
              </Notice>
            ) : !target ? (
              <>
                <Notice icon={CircleAlert} title="Shot not found">
                  <p role="alert">
                    This hole or shot doesn’t exist in this round.
                  </p>
                </Notice>
                <Button
                  size="lg"
                  onClick={() =>
                    navigate(replayPath(id), {
                      replace: true,
                      state: location.state,
                    })
                  }
                >
                  Go to round
                </Button>
              </>
            ) : (
              <>
                <dl className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
                  {[
                    ["Player", recording.username],
                    ["Hole", target.hole + 1],
                    ["Shot", target.stroke + 1],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="min-w-0 rounded-md border bg-background/80 px-3 py-2"
                    >
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd
                        className="truncate font-wow text-xl tabular-nums"
                        title={String(value)}
                      >
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <Button
                  size="lg"
                  onClick={() => {
                    sound.unlock();
                    setPlaying(true);
                  }}
                >
                  <Play size={18} aria-hidden="true" />
                  Play replay
                </Button>
              </>
            )}
            <Button variant="outline" size="lg" onClick={leave}>
              <ArrowLeft size={18} aria-hidden="true" />
              Back to golf
            </Button>
          </div>
        </div>
        {course && <CourseRoute course={course} />}
      </Card>
    </section>
  );
}

function Notice({
  icon: Icon,
  iconClassName,
  title,
  children,
}: {
  icon: LucideIcon;
  iconClassName?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3 rounded-md border bg-background/80 p-4">
      <Icon
        size={20}
        className={cn("mt-0.5 shrink-0 text-amber-400", iconClassName)}
        aria-hidden="true"
      />
      <div className="min-w-0">
        <h2 className="font-wow text-xl">{title}</h2>
        <div className="mt-1 text-sm text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}
