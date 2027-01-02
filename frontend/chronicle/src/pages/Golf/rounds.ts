import { scoreShot, strokeLimit, type Ball, type Club } from "./course";

export type Shot = {
  club: Club;
  power: number;
  aim: number;
  loft: number;
  result: "sunk" | "ready" | "lava" | "lost";
  end: number[];
};
export type Replay = { ball?: Ball; course: string; holes: Shot[][] };
export type Attempt = {
  ball: Ball;
  id: string;
  state: string;
  attempt: number;
  course: string;
};
export type Entry = {
  id: string;
  username: string;
  score: number;
  play_day: string;
  mine?: boolean;
  attempt: number;
};
export type Session =
  | { mode: "practice"; ball: Ball }
  | { mode: "ranked"; round: Attempt; log: Replay; unlocksSlippery: boolean }
  | {
      mode: "watch";
      username: string;
      log: Replay;
      hole: number;
      stroke: number;
      id: string;
    };
export const version = "rfc-v1";
export function progress(log: Replay) {
  const scores: number[] = [];
  for (const shots of log.holes) {
    let strokes = 0;
    for (const shot of shots) strokes = scoreShot(strokes, shot.result).strokes;
    if (shots.at(-1)?.result !== "sunk" && strokes < strokeLimit) break;
    scores.push(strokes);
  }
  return scores;
}
export function storageKey(id: string) {
  return "golf.ranked." + id;
}
export function resume(id: string, ball: Ball = "standard"): Replay {
  const stored = localStorage.getItem(storageKey(id));
  if (!stored) return { course: version, ball, holes: [] };
  const log: Replay = JSON.parse(stored);
  if ((log.ball ?? "standard") !== ball) {
    throw new GolfError(400, "This saved round uses a different ball.");
  }
  return log;
}
export class GolfError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export async function request<T>(
  path: string,
  post = false,
  body?: Replay,
): Promise<T> {
  const response = await fetch("/api/v1/golf/" + path, {
    method: post ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body && JSON.stringify(body),
  });
  if (!response.ok)
    throw new GolfError(
      response.status,
      (await response.json().catch(() => null))?.message ||
        "Golf is unavailable. Please try again.",
    );
  return response.status === 204 ? (undefined as T) : response.json();
}

export function replayPath(id: string, hole?: number, stroke?: number) {
  const base = "/golf/view/" + id;
  return hole
    ? base + "?hole=" + hole + (stroke ? "&stroke=" + stroke : "")
    : base;
}

// Links count recorded swings, not the score (which includes penalties).
export function replayTarget(params: URLSearchParams, log: Replay) {
  function index(name: string) {
    const values = params.getAll(name);
    if (!values.length) return 0;
    return values.length === 1 && /^[1-9]\d*$/.test(values[0])
      ? Number(values[0]) - 1
      : -1;
  }
  const hole = index("hole");
  const stroke = index("stroke");
  if (
    (params.has("stroke") && !params.has("hole")) ||
    !log.holes[hole]?.[stroke]
  )
    return null;
  return { hole, stroke };
}
