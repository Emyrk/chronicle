import { Trophy } from "lucide-react";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card/Card";
import { cn } from "@/lib/utils";
import { BoardMessage } from "./BoardMessage";
import { toPar, type Status, type Total } from "./rounds";
import { useResetScores, useTotalBoard } from "./scores";
import { clubPar, publishedCourses } from "./venue";

const everyCourse =
  publishedCourses.length === 2 ? "both courses" : "every course";

export function TotalStandings({ rows }: { rows: Total[] }) {
  return (
    <table className="w-full table-fixed border-t text-sm tabular-nums">
      <thead className="bg-muted text-left text-xs text-muted-foreground">
        <tr>
          <th className="w-10 py-2 text-center sm:w-14">#</th>
          <th>Player</th>
          <th className="w-14 text-right sm:w-20">Total</th>
          <th className="w-16 pr-4 text-right sm:w-20 sm:pr-6">Par</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.username}
            className={cn(
              "border-t hover:bg-muted/50",
              row.mine && "bg-primary/10",
            )}
          >
            <td
              className={cn(
                "py-2.5 text-center font-wow text-base",
                row.rank === 1 ? "text-amber-400" : "text-muted-foreground",
              )}
            >
              {row.rank}
            </td>
            <td className="py-2.5">
              <span className="block truncate font-medium" title={row.username}>
                {row.username}
                {row.mine && <span className="text-primary"> · You</span>}
              </span>
              <span className="block text-xs text-muted-foreground">
                {publishedCourses
                  .map((c) => c.name + " " + row.scores[c.version])
                  .join(" · ")}
              </span>
            </td>
            <td className="text-right text-base font-semibold">{row.score}</td>
            <td className="pr-4 text-right text-muted-foreground sm:pr-6">
              {toPar(row.score, clubPar)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Best round on each course, added together. */
export function TotalBoard({ status }: { status?: Status }) {
  const { data, isError } = useTotalBoard();
  const reset = useResetScores();
  const missing = publishedCourses.filter(
    (c) => status?.courses[c.version]?.best == null,
  );
  return (
    <Card className="min-w-0 gap-4 overflow-hidden pb-0">
      <CardHeader>
        <CardTitle>
          <h2 className="flex items-center gap-2 font-wow text-xl font-normal">
            <Trophy size={19} className="text-amber-400" aria-hidden="true" />
            Overall leaderboard
          </h2>
        </CardTitle>
        <CardDescription>
          Best ranked round on {everyCourse}, added together. Lowest total wins.
          {status && missing.length > 0 && (
            <span className="mt-1 block text-foreground">
              You have finished {publishedCourses.length - missing.length} of{" "}
              {publishedCourses.length} courses. Still to play:{" "}
              {missing.map((c) => c.name).join(", ")}.
            </span>
          )}
        </CardDescription>
      </CardHeader>
      {data?.length && !isError ? (
        <TotalStandings rows={data} />
      ) : (
        <BoardMessage
          error={isError ? "Could not load the leaderboard." : undefined}
          retry={reset}
          title={data ? "The title is unclaimed" : "Loading scores…"}
        >
          {data &&
            `Finish ranked rounds on ${everyCourse} to set the total to beat.`}
        </BoardMessage>
      )}
    </Card>
  );
}
