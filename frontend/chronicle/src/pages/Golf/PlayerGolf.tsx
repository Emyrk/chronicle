import { useState, useEffect } from "react";
import { Flame, Trophy, Play, Flag, CirclePlay } from "lucide-react";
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
    <main className="golf-lobby styled-scrollbar">
      <div className="golf-grid">
        <div>
          <div className="ember">
            <Flame /> Chronicle Golf
          </div>
          <h1>
            Ragefire
            <br />
            Chasm
          </h1>
          <p>8 holes · Par 27 · Solo</p>
          <div className="tickets" aria-label="Daily attempts">
            {[1, 2, 3].map((i) => (
              <span key={i} data-state={status?.attempts[i - 1]?.state}>
                <Flag size={16} />{" "}
                {status?.attempts[i - 1]?.state ?? (status ? "Open" : "—")}
              </span>
            ))}
          </div>
          {guest ? (
            <a href="/login?from=/golf">Sign in to play ranked</a>
          ) : (
            <button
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
                  setSession({ mode: "ranked", round, log: resume(round.id) });
                })
              }
            >
              <Play size={18} />
              {active
                ? "Resume round " + active.attempt
                : status?.remaining === 0
                  ? "All rounds played"
                  : "Play ranked"}
            </button>
          )}
          <button
            className="secondary"
            disabled={busy}
            onClick={() => setSession({ mode: "practice" })}
          >
            Practice · Unlimited
          </button>
          {active && (
            <button
              className="plain"
              disabled={busy}
              onClick={() => abort(active)}
            >
              Abort round
            </button>
          )}
          <p className="note">
            Three starts a day. Resume in this browser. Aborting uses an
            attempt. Finish before midnight UTC. Ranked scores and replays are
            visible to other players.
          </p>
        </div>
        <div className="golf-board">
          <h2>
            <Trophy /> Daily leaderboard
          </h2>
          <div className="ember">Today · UTC · Lowest score wins</div>
          {message && (
            <p role="alert">
              {message}{" "}
              <button onClick={() => setRefresh((n) => n + 1)}>Refresh</button>
            </p>
          )}
          {!board.length && (
            <p>
              {guest
                ? "Sign in to watch ranked rounds."
                : status
                  ? "No scores yet. Set today’s pace."
                  : "Waiting for scores…"}
            </p>
          )}
          {board.map((entry, i) => (
            <div className="standing" key={entry.id}>
              <b>{board.findIndex((row) => row.score === entry.score) + 1}</b>
              <span>
                {entry.username}
                {status?.attempts.some((a) => a.id === entry.id)
                  ? " · You"
                  : ""}
              </span>
              <strong>{entry.score}</strong>
              <button
                title={"Watch " + entry.username}
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const { replay } = await request<{ replay: Replay }>(
                      "rounds/" + entry.id,
                    );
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
              </button>
              {!status?.attempts.some((a) => a.id === entry.id) && (
                <button
                  title="Report suspicious round"
                  aria-label={"Report round " + (i + 1)}
                  disabled={busy || reported.includes(entry.id)}
                  onClick={() => {
                    if (confirm("Flag this round for admin review?"))
                      void run(async () => {
                        await request("rounds/" + entry.id + "/report", true);
                        setReported((ids) => [...ids, entry.id]);
                      });
                  }}
                >
                  {reported.includes(entry.id) ? "Sent" : <Flag size={14} />}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
