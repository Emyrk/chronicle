import { scoreShot, strokeLimit, type Club } from "./course";

export type Shot = {
  club: Club;
  power: number;
  aim: number;
  loft: number;
  result: "sunk" | "ready" | "lava" | "lost";
  end: number[];
};
export type Replay = { course: string; holes: Shot[][] };
export type Attempt = {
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
export type Standing = Entry | Pick<Entry, "username" | "score">;
/** One player's best scores added together, keyed by course version. */
export type Total = {
  rank: number;
  username: string;
  score: number;
  scores: Record<string, number>;
  mine: boolean;
};
/** A row on a preview. Ranks come from the server, so ties are shared. */
export type Leader = Pick<Total, "rank" | "username" | "score" | "mine">;
export type Leaders = {
  overall: Leader[];
  courses: Partial<Record<string, Leader[]>>;
};
/** One player's day on one course, and their best score there. */
export type CourseStatus = {
  remaining: number;
  attempts: Attempt[];
  best: number | null;
};
export type Status = {
  reset_at: string;
  courses: Partial<Record<string, CourseStatus>>;
};
export type Session =
  | { mode: "practice" }
  | { mode: "ranked"; round: Attempt; log: Replay }
  | {
      mode: "watch";
      username: string;
      log: Replay;
      hole: number;
      stroke: number;
      id: string;
    };
export function toPar(score: number, par: number) {
  if (score === par) return "Even";
  return score < par ? "−" + (par - score) : "+" + (score - par);
}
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
export function resume({ id, course }: Attempt): Replay {
  const stored = localStorage.getItem(storageKey(id));
  return stored ? JSON.parse(stored) : { course, holes: [] };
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
