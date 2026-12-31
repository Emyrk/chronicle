import { cn } from "@/lib/utils";
import { toPar, type Leader } from "./rounds";

/** The best three players. Always three rows, so the page holds still. */
export function Podium({
  label,
  leaders,
  failed,
  par,
}: {
  label: string;
  leaders?: Leader[];
  failed: boolean;
  par: number;
}) {
  return (
    <ol aria-label={label} className="text-sm tabular-nums">
      {[0, 1, 2].map((i) => {
        const row = failed ? undefined : leaders?.[i];
        return (
          <li
            key={i}
            className={cn(
              "flex h-9 items-center gap-3 border-t px-2",
              row?.mine && "bg-primary/10",
            )}
          >
            <span
              className={cn(
                "w-4 shrink-0 text-center font-wow text-base",
                row?.rank === 1 ? "text-amber-400" : "text-muted-foreground",
              )}
            >
              {row?.rank ?? i + 1}
            </span>
            {row ? (
              <>
                <span
                  className="min-w-0 flex-1 truncate font-medium"
                  title={row.username}
                >
                  {row.username}
                  {row.mine && <span className="text-primary"> · You</span>}
                </span>
                <span className="font-semibold">{row.score}</span>
                <span className="w-9 text-right text-muted-foreground">
                  {toPar(row.score, par)}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">
                {failed
                  ? i === 0 && "Scores unavailable"
                  : leaders
                    ? "Open"
                    : "…"}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
