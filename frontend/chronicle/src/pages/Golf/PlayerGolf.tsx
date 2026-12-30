import { useState, useEffect } from "react";
import { Flame, Trophy, Play, Flag, CirclePlay } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/Card/Card";
import { Golf } from "./Golf";
import {
  request,
  version,
  GolfError,
  resume,
  storageKey,
  type Attempt,
  type Entry,
  type Replay,
  type Session,
} from "./rounds";
import "./player.css";

type Status = {
  remaining: number;
  reset_at: string;
  attempts: Attempt[];
  course: string;
};
export default function PlayerGolf() {
  const [session, setSession] = useState<Session>();
  const [status, setStatus] = useState<Status>();
  const [board, setBoard] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [guest, setGuest] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [reported, setReported] = useState<string[]>([]);
  const active = status?.attempts.find((a) => a.state === "active");
  useEffect(() => {
    if (session) return;
    document.title = "Ragefire Chasm • Chronicle Golf";
    let live = true;
    setStatus(undefined);
    setBoard([]);
    setGuest(false);
    setMessage("");
    request<Status>("status")
      .then((data) => {
        if (live) setStatus(data);
      })
      .catch((e) => {
        if (!live) return;
        if (e.status === 401) setGuest(true);
        else
          setMessage(
            e.status === 403
              ? "Ranked play is suspended. Practice is available."
              : "Could not load today’s rounds.",
          );
      });
    request<Entry[]>("leaderboard")
      .then((data) => {
        if (live) setBoard(data);
      })
      .catch((e) => {
        if (live && e.status !== 401)
          setMessage("Could not load today’s leaderboard.");
      });
    return () => {
      live = false;
    };
  }, [session, refresh]);
  useEffect(() => {
    if (!status || session) return;
    const timer = setTimeout(
      () => setRefresh((n) => n + 1),
      Math.max(1000, Date.parse(status.reset_at) - Date.now() + 500),
    );
    return () => clearTimeout(timer);
  }, [status, session]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (e) {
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
    setSession(undefined);
    setStatus(undefined);
  }
  if (session) return <Golf session={session} leave={leave} />;
  function abort(round: Attempt) {
    if (!confirm("Abort this round? The attempt stays spent.")) return;
    void run(async () => {
      await request("rounds/" + round.id + "/abort", true);
      localStorage.removeItem(storageKey(round.id));
      setRefresh((n) => n + 1);
    });
  }
  return (
    <section className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-8">
      <header className="text-center">
        <div
          className="flex items-end justify-center gap-3 text-amber-400"
          aria-hidden="true"
        >
          <span className="h-px w-20 bg-gradient-to-l from-amber-400/50" />
          <Flame size={36} strokeWidth={1.5} />
          <span className="h-px w-20 bg-gradient-to-r from-amber-400/50" />
        </div>
        <h1 className="mt-3 font-wow text-4xl sm:text-5xl">Chronicle Golf</h1>
        <p className="mt-2 font-serif text-sm italic text-muted-foreground">
          Ragefire Chasm · 8 holes · Par 27
        </p>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[21rem_1fr]">
        <Card className="gap-4">
          <CardHeader>
            <CardTitle className="font-wow text-xl font-normal">
              Daily rounds
            </CardTitle>
            <CardDescription>
              Three ranked starts per day. Resets at midnight UTC.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-3 gap-2" aria-label="Daily attempts">
              {[1, 2, 3].map((i) => (
                <span
                  key={i}
                  className="flex items-center justify-center gap-1 rounded-md border bg-background py-2 text-xs capitalize text-muted-foreground data-[state=active]:border-primary data-[state=active]:text-foreground data-[state=finished]:text-emerald-400"
                  data-state={status?.attempts[i - 1]?.state}
                >
                  <Flag size={13} />
                  {status?.attempts[i - 1]?.state ?? (status ? "Open" : "—")}
                </span>
              ))}
            </div>
            {guest ? (
              <Button className="w-full" asChild>
                <a href="/login?from=/golf">Sign in to play ranked</a>
              </Button>
            ) : (
              <Button
                className="w-full"
                disabled={
                  busy ||
                  !status ||
                  status.course !== version ||
                  (!active && !status.remaining)
                }
                onClick={() =>
                  run(async () => {
                    const round =
                      active ?? (await request<Attempt>("rounds", true));
                    if (round.course !== version)
                      throw new GolfError(
                        400,
                        "This course has changed. Reload to update it.",
                      );
                    setSession({
                      mode: "ranked",
                      round,
                      log: resume(round.id),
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
              className="w-full"
              disabled={busy}
              onClick={() => setSession({ mode: "practice" })}
            >
              Practice · Unlimited
            </Button>
            {active && (
              <Button
                variant="ghost"
                className="w-full text-destructive"
                disabled={busy}
                onClick={() => abort(active)}
              >
                Abort round
              </Button>
            )}
            <p className="text-xs leading-relaxed text-muted-foreground">
              Resume in this browser before the reset. Aborting uses an attempt.
              Other players can watch completed ranked rounds.
            </p>
          </CardContent>
        </Card>
        <Card className="gap-4 overflow-hidden pb-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-wow text-xl font-normal">
              <Trophy size={19} className="text-amber-400" />
              Daily leaderboard
            </CardTitle>
            <CardDescription>
              Top 100 rounds today · Lowest score wins
            </CardDescription>
          </CardHeader>
          {message && (
            <p role="alert" className="px-6 text-sm">
              {message}{" "}
              <Button
                variant="link"
                size="sm"
                onClick={() => setRefresh((n) => n + 1)}
              >
                Refresh
              </Button>
            </p>
          )}
          {!board.length && !message && (
            <p className="border-t bg-muted/30 px-4 py-10 text-center text-sm text-muted-foreground">
              {guest
                ? "Sign in to watch ranked rounds."
                : status
                  ? "No scores yet. Set today’s pace."
                  : "Waiting for scores…"}
            </p>
          )}
          {board.length > 0 && (
            <table className="w-full table-fixed border-t text-sm tabular-nums">
              <thead className="bg-muted text-left text-xs text-muted-foreground">
                <tr>
                  <th className="w-10 py-2 text-center sm:w-14">#</th>
                  <th>Player</th>
                  <th className="w-14 text-right">Strokes</th>
                  <th className="w-32 pr-4 text-right sm:w-40">Replay</th>
                </tr>
              </thead>
              <tbody>
                {board.map((entry, i) => (
                  <tr className="border-t hover:bg-muted/50" key={entry.id}>
                    <td className="text-center text-muted-foreground">
                      {board.findIndex((row) => row.score === entry.score) + 1}
                    </td>
                    <td className="truncate font-medium" title={entry.username}>
                      {entry.username}
                      {status?.attempts.some((a) => a.id === entry.id)
                        ? " · You"
                        : ""}
                    </td>
                    <td className="text-right font-semibold">{entry.score}</td>
                    <td>
                      <div className="flex items-center justify-end gap-1 py-1 pr-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          title={"Watch " + entry.username}
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              const { replay } = await request<{
                                replay: Replay;
                              }>("rounds/" + entry.id);
                              if (replay.course !== version)
                                throw new GolfError(
                                  400,
                                  "This replay uses another course version.",
                                );
                              setSession({ mode: "watch", log: replay, entry });
                            })
                          }
                        >
                          <CirclePlay size={18} /> Watch
                        </Button>
                        {!status?.attempts.some((a) => a.id === entry.id) && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground"
                            title="Report suspicious round"
                            aria-label={"Report round " + (i + 1)}
                            disabled={busy || reported.includes(entry.id)}
                            onClick={() => {
                              if (confirm("Flag this round for admin review?"))
                                void run(async () => {
                                  await request(
                                    "rounds/" + entry.id + "/report",
                                    true,
                                  );
                                  setReported((ids) => [...ids, entry.id]);
                                });
                            }}
                          >
                            {reported.includes(entry.id) ? (
                              "Sent"
                            ) : (
                              <Flag size={14} />
                            )}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </section>
  );
}
