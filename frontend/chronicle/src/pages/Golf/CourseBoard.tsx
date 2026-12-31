import { useState } from "react";
import { CirclePlay, Trophy } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card/Card";
import { cn } from "@/lib/utils";
import { BoardMessage } from "./BoardMessage";
import { toPar, type Entry } from "./rounds";
import { useCourseBoard, useResetScores } from "./scores";
import { coursePar, type Course } from "./venue";

export function CourseBoard({
  course,
  signedIn,
  busy,
  watch,
}: {
  course: Course;
  signedIn: boolean;
  busy: boolean;
  watch: (entry: Entry) => void;
}) {
  const [tab, setTab] = useState("all");
  const [page, setPage] = useState(1);
  const view = signedIn ? tab : "all";
  const personal = view === "mine";
  const { data, isError } = useCourseBoard(course.version, personal, page);
  const reset = useResetScores();
  const board = isError ? undefined : data?.rounds;
  const par = coursePar(course);
  return (
    <Card className="min-w-0 gap-4 overflow-hidden pb-0">
      <Tabs
        value={view}
        onValueChange={(value) => {
          setTab(value);
          setPage(1);
        }}
      >
        <CardHeader>
          <CardTitle>
            <h2 className="flex items-center gap-2 font-wow text-xl font-normal">
              <Trophy size={19} className="text-amber-400" aria-hidden="true" />
              {course.name} leaderboard
            </h2>
          </CardTitle>
          <CardDescription>
            {personal
              ? "Completed ranked rounds · Newest first · UTC"
              : "Top 100 players · Best round per player"}
          </CardDescription>
          <TabsList aria-label="Golf standings">
            <TabsTrigger value="all">All time</TabsTrigger>
            {signedIn && <TabsTrigger value="mine">My results</TabsTrigger>}
          </TabsList>
        </CardHeader>
        <TabsContent value={view}>
          {!board?.length && (
            <BoardMessage
              error={
                !isError
                  ? undefined
                  : personal
                    ? "Could not load your results."
                    : "Could not load the leaderboard."
              }
              retry={reset}
              title={
                !board
                  ? "Loading scores…"
                  : personal
                    ? "No completed rounds yet"
                    : "The top spot is open"
              }
            >
              {board &&
                (personal
                  ? "Finish a ranked round to see your score and replay here."
                  : `No scores yet. Finish all ${course.holes.length} holes to set the score to beat.`)}
            </BoardMessage>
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
                  <th className="hidden w-16 text-right sm:table-cell">Par</th>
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
                        {toPar(entry.score, par)}
                      </td>
                      {round && (
                        <td>
                          <div className="flex items-center justify-end gap-1 py-1 pr-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              title={"Watch " + entry.username}
                              disabled={busy}
                              onClick={() => watch(round)}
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
          {personal && data && (page > 1 || data.more) && (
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
                disabled={!data.more}
                onClick={() => setPage(page + 1)}
              >
                Older
              </Button>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </Card>
  );
}
