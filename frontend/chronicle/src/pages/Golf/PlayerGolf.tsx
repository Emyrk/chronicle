import { useEffect, useState } from "react";
import {
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { Clubhouse } from "./Clubhouse";
import { CoursePage } from "./CoursePage";
import { Leaderboards } from "./Leaderboards";
import { ReplayView } from "./ReplayView";
import { Golf } from "./Golf";
import type { Lobby } from "./lobby";
import {
  GolfError,
  request,
  resume,
  type Attempt,
  replayPath,
  type Session,
} from "./rounds";
import { useResetScores, useStatus } from "./scores";
import { GolfSound } from "./sound";
import { boardPath, coursePath, publishedCourses, type Course } from "./venue";
import "./player.css";

export default function PlayerGolf() {
  const { pathname } = useLocation();
  const { course: slug, game_uuid: id } = useParams();
  const board = pathname.startsWith("/golf/leaderboards");
  const [sound] = useState(() => new GolfSound());
  useEffect(() => () => sound.dispose(), [sound]);
  useEffect(() => {
    if (!id) sound.dispose();
  }, [sound, id]);
  if (id) return <ReplayView key={id} id={id} sound={sound} />;
  const course = publishedCourses.find((c) => c.slug === slug);
  if (slug && !course)
    return <Navigate to={board ? boardPath() : "/golf"} replace />;
  // Leaving a page ends its session. A ranked round stays resumable.
  return <Club sound={sound} key={pathname} course={course} board={board} />;
}

function Club({
  course,
  board,
  sound,
}: {
  course?: Course;
  board: boolean;
  sound: GolfSound;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [game, setGame] = useState<{ course: Course; session: Session }>();
  const { status, guest, problem } = useStatus(!game);
  const reset = useResetScores();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!game)
      document.title = board
        ? (course?.name ?? "Overall") + " leaderboard • Azeroth Golf Club"
        : course
          ? course.name + " • Azeroth Golf Club"
          : "Azeroth Golf Club • Chronicle";
  }, [game, course, board]);
  const resetAt = status?.reset_at;
  useEffect(() => {
    if (!resetAt || game) return;
    const timer = setTimeout(
      reset,
      Math.max(1000, Date.parse(resetAt) - Date.now() + 500),
    );
    return () => clearTimeout(timer);
  }, [resetAt, game, reset]);

  function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    void action()
      .catch((e) => {
        sound.dispose();
        setMessage(
          e instanceof GolfError
            ? e.message
            : "Could not complete that action. Please retry.",
        );
      })
      .finally(() => setBusy(false));
  }
  function leave(path: string) {
    sound.dispose();
    reset();
    setGame(undefined);
    if (path !== pathname) navigate(path);
  }
  if (game)
    return (
      <Golf
        course={game.course}
        playerSound={sound}
        session={game.session}
        leave={() => leave(coursePath(game.course))}
        openBoard={() => leave(boardPath(game.course))}
      />
    );
  const lobby: Lobby = {
    status,
    guest,
    busy,
    message: message || problem,
    reset,
    practice: (course) => setGame({ course, session: { mode: "practice" } }),
    play: (course) =>
      run(async () => {
        const round =
          status?.courses[course.version]?.attempts.find(
            (a) => a.state === "active",
          ) ??
          (await request<Attempt>("rounds?course=" + course.version, true));
        setGame({
          course,
          session: { mode: "ranked", round, log: resume(round) },
        });
      }),
    watch: (entry) => {
      sound.unlock();
      navigate(replayPath(entry.id, 1), { state: { watch: true } });
    },
  };
  if (board) return <Leaderboards course={course} lobby={lobby} />;
  return course ? (
    <CoursePage course={course} lobby={lobby} />
  ) : (
    <Clubhouse lobby={lobby} />
  );
}
