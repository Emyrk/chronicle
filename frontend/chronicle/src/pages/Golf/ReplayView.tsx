import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Golf } from "./Golf";
import {
  GolfError,
  replayPath,
  replayTarget,
  request,
  version,
  type Replay,
} from "./rounds";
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
        if (data.replay.course !== version)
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
  if (playing && recording && target) {
    return (
      <Golf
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
    <div className="mx-auto flex min-h-80 max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="font-wow text-3xl">Golf replay</h1>
      {login ? (
        <Button asChild>
          <a
            href={
              "/login?from=" +
              encodeURIComponent(location.pathname + location.search)
            }
          >
            Sign in to watch this replay
          </a>
        </Button>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : !recording ? (
        <p role="status">Loading replay…</p>
      ) : !target ? (
        <>
          <p role="alert">This hole or shot doesn’t exist in this round.</p>
          <Button
            onClick={() =>
              navigate(replayPath(id), { replace: true, state: location.state })
            }
          >
            Go to round
          </Button>
        </>
      ) : (
        <>
          <p>
            {recording.username} · Hole {target.hole + 1} · Shot{" "}
            {target.stroke + 1}
          </p>
          <Button
            onClick={() => {
              sound.unlock();
              setPlaying(true);
            }}
          >
            Play replay
          </Button>
        </>
      )}
      <Button variant="outline" onClick={leave}>
        Back to golf
      </Button>
    </div>
  );
}
