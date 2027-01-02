import { useNavigate, useParams } from "react-router-dom";
import { ReplayView } from "./ReplayView";
import { GolfSound } from "./sound";
import { AbortRound } from "./AbortRound";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState, useEffect } from "react";
import { Flame, Trophy, Play, Flag, CirclePlay } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/Card/Card";
import { cn } from "@/lib/utils";
import { BallPicker } from "./BallPicker";
import type { Ball } from "./course";
import { Golf } from "./Golf";
import { CourseRoute, Scorecard } from "./CourseCard";
import { defaults } from "./venue";
import {
  request,
  version,
  GolfError,
  resume,
  type Attempt,
  type Entry,
  replayPath,
  type Session,
} from "./rounds";
import "./player.css";

type Standing = Entry | Pick<Entry, "username" | "score">;

type Status = {
  slippery_unlocked: boolean;
  remaining: number;
  reset_at: string;
  attempts: Attempt[];
  course: string;
};
const par = defaults.reduce((sum, hole) => sum + hole.par, 0);
const length = defaults.reduce((sum, h) => sum + h.tee.distanceTo(h.cup), 0);
function toPar(score: number) {
  if (score === par) return "Even";
  return score < par ? "−" + (par - score) : "+" + (score - par);
}
export default function PlayerGolf() {
  const { game_uuid: id } = useParams();
  const navigate = useNavigate();
  const [sound] = useState(() => new GolfSound());
  useEffect(() => () => sound.dispose(), [sound]);
  useEffect(() => {
    if (!id) sound.dispose();
  }, [sound, id]);
  const [session, setSession] = useState<Session>();
  const [status, setStatus] = useState<Status>();
  const [selection, setSelection] = useState<Ball>("standard");
  const ball = status?.slippery_unlocked ? selection : "standard";
  const [view, setView] = useState("all");
  const personal = view === "mine";
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [board, setBoard] = useState<Standing[]>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [resultsError, setResultsError] = useState("");
  const [guest, setGuest] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const active = status?.attempts.find((a) => a.state === "active");
  useEffect(() => {
    if (session || id) return;
    document.title = "Ragefire Chasm • Chronicle Golf";
    let live = true;
    setStatus(undefined);
    setGuest(false);
    setMessage("");
    request<Status>("status")
      .then((data) => {
        if (live) setStatus(data);
      })
      .catch((e) => {
        if (!live) return;
        if (e.status === 401) {
          setGuest(true);
          setView("all");
        } else
          setMessage(
            e.status === 403
              ? "Ranked play is suspended. Practice is available."
              : "Could not load today’s rounds.",
          );
      });
    return () => {
      live = false;
    };
  }, [id, session, refresh]);
  useEffect(() => {
    if (session || id) return;
    let live = true;
    setBoard(undefined);
    setResultsError("");
    const results = personal
      ? request<{ rounds: Entry[]; more: boolean }>("results?page=" + page)
      : request<Standing[]>("leaderboard").then((rounds) => ({
          rounds,
          more: false,
        }));
    results
      .then((data) => {
        if (live) {
          setBoard(data.rounds);
          setMore(data.more);
        }
      })
      .catch((e) => {
        if (live && (!personal || e.status !== 401))
          setResultsError(
            personal
              ? "Could not load your results."
              : "Could not load the leaderboard.",
          );
      });
    return () => {
      live = false;
    };
  }, [id, session, refresh, personal, page]);
  useEffect(() => {
    if (!status || session || id) return;
    const timer = setTimeout(
      () => setRefresh((n) => n + 1),
      Math.max(1000, Date.parse(status.reset_at) - Date.now() + 500),
    );
    return () => clearTimeout(timer);
  }, [status, session, id]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (e) {
      sound.dispose();
      setMessage(
        e instanceof GolfError
          ? e.message
          : "Could not complete that action. Please retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  function leave() {
    sound.dispose();
    if (session?.mode === "ranked") {
      setView("all");
      setPage(1);
    }
    setSession(undefined);
    setStatus(undefined);
  }
  if (id) return <ReplayView key={id} id={id} sound={sound} />;
  if (session)
    return <Golf playerSound={sound} session={session} leave={leave} />;
  return (
    <section className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8 sm:py-8">
      <Card className="golf-lobby grid gap-0 overflow-hidden py-0 md:grid-cols-[1fr_minmax(17rem,24rem)]">
        <div className="flex flex-col p-5 sm:p-8 lg:p-10">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-400">
            <Flame size={18} aria-hidden="true" />
            Chronicle Golf
          </p>
          <h1 className="mt-3 font-wow text-4xl leading-tight sm:text-5xl lg:text-6xl">
            Ragefire Chasm
          </h1>
          <p className="mt-2 font-serif text-sm italic text-muted-foreground sm:text-base">
            Mind the lava. {defaults.length} holes, par {par},{" "}
            {Math.round(length)} m.
          </p>
          <div className="mt-7 max-w-lg space-y-4 md:mt-auto md:pt-10">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="font-wow text-xl">Daily rounds</h2>
              <p className="text-xs text-muted-foreground">
                {status
                  ? "Resets at " +
                    new Date(status.reset_at).toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    }) +
                    " your time"
                  : "Three a day. Resets at midnight UTC."}
              </p>
            </div>
            <div
              className="grid grid-cols-3 gap-2"
              role="group"
              aria-label="Daily attempts"
            >
              {[1, 2, 3].map((i) => {
                const state = status?.attempts[i - 1]?.state;
                return (
                  <div key={i} className="golf-round" data-state={state}>
                    <Flag size={18} aria-hidden="true" />
                    <span>
                      <span className="block text-xs text-muted-foreground">
                        Round {i}
                      </span>
                      <span className="block text-sm font-medium capitalize">
                        {state ?? (status ? "Open" : "—")}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
            <BallPicker
              value={ball}
              onChange={setSelection}
              unlocked={!!status?.slippery_unlocked}
              busy={busy}
              active={active?.ball}
            />
            <div className="flex flex-col gap-2 sm:flex-row">
              {guest ? (
                <Button size="lg" className="w-full sm:flex-1" asChild>
                  <a href="/login?from=/golf">Sign in to play ranked</a>
                </Button>
              ) : (
                <Button
                  size="lg"
                  className="w-full sm:flex-1"
                  disabled={
                    busy ||
                    !status ||
                    status.course !== version ||
                    (!active && !status.remaining)
                  }
                  onClick={() =>
                    run(async () => {
                      const round =
                        active ??
                        (await request<Attempt>(
                          ball === "slippery"
                            ? "rounds?ball=slippery"
                            : "rounds",
                          true,
                        ));
                      if (round.course !== version)
                        throw new GolfError(
                          400,
                          "This course has changed. Reload to update it.",
                        );
                      setSession({
                        mode: "ranked",
                        round,
                        log: resume(round.id, round.ball),
                        unlocksSlippery: !status?.slippery_unlocked,
                      });
                    })
                  }
                >
                  <Play size={18} />
                  {active
                    ? "Resume round " + active.attempt
                    : status?.remaining === 0
                      ? "All rounds played"
                      : "Play ranked"}
                </Button>
              )}
              <Button
                variant="outline"
                size="lg"
                className="w-full sm:flex-1"
                disabled={busy}
                onClick={() => setSession({ mode: "practice", ball })}
              >
                Practice · Unlimited
              </Button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Save and resume in this browser before the reset. Aborting won’t
              refund an attempt. Other players can watch completed ranked
              rounds.
            </p>
            {active && (
              <AbortRound
                round={active}
                onAborted={() => {
                  setStatus(undefined);
                  setRefresh((n) => n + 1);
                }}
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className="-ml-3 text-destructive"
                  disabled={busy}
                >
                  Abort round
                </Button>
              </AbortRound>
            )}
          </div>
        </div>
        <CourseRoute />
      </Card>
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_18rem]">
        <Card className="min-w-0 gap-4 overflow-hidden pb-0">
          <Tabs
            value={view}
            onValueChange={(value) => {
              setView(value);
              setPage(1);
              setBoard(undefined);
            }}
          >
            <CardHeader>
              <CardTitle>
                <h2 className="flex items-center gap-2 font-wow text-xl font-normal">
                  <Trophy
                    size={19}
                    className="text-amber-400"
                    aria-hidden="true"
                  />
                  Leaderboard
                </h2>
              </CardTitle>
              <CardDescription>
                {personal
                  ? "Completed ranked rounds · Newest first · UTC"
                  : "Top 100 players · Best round per player"}
              </CardDescription>
              <TabsList aria-label="Golf standings">
                <TabsTrigger value="all">All time</TabsTrigger>
                {status && <TabsTrigger value="mine">My results</TabsTrigger>}
              </TabsList>
            </CardHeader>
            <TabsContent value={view}>
              {(message || resultsError) && (
                <p role="alert" className="border-t px-6 py-4 text-sm">
                  {message || resultsError}{" "}
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => setRefresh((n) => n + 1)}
                  >
                    Refresh
                  </Button>
                </p>
              )}
              {!board?.length && !(message || resultsError) && (
                <div className="golf-empty border-t px-6 py-10 text-center">
                  <Flag
                    size={32}
                    strokeWidth={1.5}
                    className="mx-auto text-amber-400"
                    aria-hidden="true"
                  />
                  <p className="mt-3 font-wow text-xl">
                    {board
                      ? personal
                        ? "No completed rounds yet"
                        : "The top spot is open"
                      : "Loading scores…"}
                  </p>
                  {board && (
                    <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                      {personal
                        ? "Finish a ranked round to see your score and replay here."
                        : `No scores yet. Finish all ${defaults.length} holes to set the score to beat.`}
                    </p>
                  )}
                </div>
              )}
              {!!board?.length && (
                <table className="w-full table-fixed border-t text-sm tabular-nums">
                  <thead className="bg-muted text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="w-10 py-2 text-center sm:w-14">
                        {personal ? "Run" : "#"}
                      </th>
                      <th>{personal ? "Date" : "Player"}</th>
                      <th className="w-14 text-right">Strokes</th>
                      <th className="hidden w-16 text-right sm:table-cell">
                        Par
                      </th>
                      {"id" in board[0] && (
                        <th
                          className={cn(
                            "pr-4 text-right",
                            personal ? "w-24" : "w-32 sm:w-40",
                          )}
                        >
                          Replay
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {board.map((entry) => {
                      const rank =
                        board.findIndex((row) => row.score === entry.score) + 1;
                      const round = "id" in entry ? entry : undefined;
                      const mine = personal || round?.mine;
                      return (
                        <tr
                          key={round?.id ?? entry.username}
                          className={cn(
                            "border-t hover:bg-muted/50",
                            !personal && mine && "bg-primary/10",
                          )}
                        >
                          <td
                            className={cn(
                              "text-center font-wow text-base",
                              !personal && rank === 1
                                ? "text-amber-400"
                                : "text-muted-foreground",
                            )}
                          >
                            {personal ? round?.attempt : rank}
                          </td>
                          <td
                            className="truncate font-medium"
                            title={personal ? round?.play_day : entry.username}
                          >
                            {personal ? (
                              <time
                                className="text-xs sm:text-sm"
                                dateTime={round?.play_day}
                              >
                                {round?.play_day}
                              </time>
                            ) : (
                              entry.username
                            )}
                            {!personal && mine && (
                              <span className="text-primary"> · You</span>
                            )}
                          </td>
                          <td className="text-right text-base font-semibold">
                            {entry.score}
                          </td>
                          <td className="hidden text-right text-muted-foreground sm:table-cell">
                            {toPar(entry.score)}
                          </td>
                          {round && (
                            <td>
                              <div className="flex items-center justify-end gap-1 py-1 pr-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title={"Watch " + entry.username}
                                  disabled={busy}
                                  onClick={() => {
                                    sound.unlock();
                                    navigate(replayPath(round.id, 1), {
                                      state: { watch: true },
                                    });
                                  }}
                                >
                                  <CirclePlay size={18} /> Watch
                                </Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {personal && board && (page > 1 || more) && (
                <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Newer
                  </Button>
                  Page {page}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!more}
                    onClick={() => setPage(page + 1)}
                  >
                    Older
                  </Button>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </Card>
        <Scorecard />
      </div>
    </section>
  );
}
