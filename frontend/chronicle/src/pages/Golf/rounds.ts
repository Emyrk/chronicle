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
export type Session =
  | { mode: "practice" }
  | { mode: "ranked"; round: Attempt; log: Replay }
  | { mode: "watch"; entry: Entry; log: Replay };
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
export function resume(id: string): Replay {
  const stored = localStorage.getItem(storageKey(id));
  return stored ? JSON.parse(stored) : { course: version, holes: [] };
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
