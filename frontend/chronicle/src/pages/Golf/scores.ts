import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GolfError,
  request,
  type Entry,
  type Leaders,
  type Standing,
  type Status,
  type Total,
} from "./rounds";

const scores = ["golf", "scores"];

/** Drop scores and round state once a round or the daily allowance changes. */
export function useResetScores() {
  const client = useQueryClient();
  return () => void client.resetQueries({ queryKey: scores });
}

export function useStatus(enabled: boolean) {
  const query = useQuery({
    queryKey: [...scores, "status"],
    queryFn: () => request<Status>("status"),
    retry: false,
    enabled,
  });
  const code = query.error instanceof GolfError ? query.error.status : 0;
  return {
    // A failed refresh must not leave stale rounds on offer.
    status: query.isError ? undefined : query.data,
    guest: code === 401,
    problem: !query.isError || code === 401
      ? ""
      : code === 403
        ? "Ranked play is suspended. Practice is available."
        : "Could not load today’s rounds.",
  };
}

export function useCourseBoard(version: string, personal: boolean, page: number) {
  const course = "course=" + encodeURIComponent(version);
  return useQuery({
    queryKey: [...scores, version, personal ? page : "all"],
    queryFn: () =>
      personal
        ? request<{ rounds: Entry[]; more: boolean }>(
            `results?${course}&page=${page}`,
          )
        : request<Standing[]>("leaderboard?" + course).then((rounds) => ({
            rounds,
            more: false,
          })),
    retry: false,
  });
}

/** The top three on every board, in one request. */
export function useLeaders() {
  return useQuery({
    queryKey: [...scores, "top"],
    queryFn: () => request<Leaders>("leaderboard/top"),
    retry: false,
  });
}

export function useTotalBoard() {
  return useQuery({
    queryKey: [...scores, "total"],
    queryFn: () => request<Total[]>("leaderboard/total"),
    retry: false,
  });
}
