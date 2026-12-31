import { Flag } from "lucide-react";
import { AbortRound } from "./AbortRound";
import { Button } from "@/components/ui/button";
import type { CourseStatus, Status } from "./rounds";

export function ResetTime({ status }: { status?: Status }) {
  return status
    ? "Resets at " +
        new Date(status.reset_at).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }) +
        " your time"
    : "Resets at midnight UTC";
}

/** The day's three ranked attempts on one course. */
export function DailyRounds({
  status,
  today,
}: {
  status?: Status;
  today?: CourseStatus;
}) {
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-wow text-xl">Daily rounds</h2>
        <p className="text-xs text-muted-foreground">
          <ResetTime status={status} />
        </p>
      </div>
      <div
        className="grid grid-cols-3 gap-2"
        role="group"
        aria-label="Daily attempts"
      >
        {[0, 1, 2].map((i) => {
          const round = today?.attempts[i];
          return (
            <div key={i} className="golf-round" data-state={round?.state}>
              <Flag size={18} aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-xs text-muted-foreground">
                  Round {i + 1}
                </span>
                <span className="block text-sm font-medium capitalize">
                  {round?.state ?? (today ? "Open" : "—")}
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}

export function AbortButton({
  today,
  busy,
  onAborted,
}: {
  today?: CourseStatus;
  busy: boolean;
  onAborted: () => void;
}) {
  const active = today?.attempts.find((a) => a.state === "active");
  if (!active) return null;
  return (
    <AbortRound round={active} onAborted={onAborted}>
      <Button
        variant="ghost"
        size="sm"
        className="-ml-3 text-destructive"
        disabled={busy}
      >
        Abort round
      </Button>
    </AbortRound>
  );
}
