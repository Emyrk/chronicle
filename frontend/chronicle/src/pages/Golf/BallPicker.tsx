import { Check, Flag, LockKeyhole } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Ball } from "./course";

const balls = [
  {
    id: "standard",
    name: "Standard",
    benefit: "Steady roll",
    tradeoff: "Less break on slopes",
  },
  {
    id: "slippery",
    name: "Slippery",
    benefit: "20% longer flat putts",
    tradeoff: "More break on slopes",
  },
] as const;

export function BallPicker({
  value,
  unlocked,
  busy,
  onChange,
  active,
}: {
  value: Ball;
  unlocked: boolean;
  busy: boolean;
  onChange: (ball: Ball) => void;
  active?: Ball;
}) {
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-2">
      <legend className="font-wow text-xl">
        {active ? "Practice ball" : "Choose your ball"}
      </legend>
      <div className="grid grid-cols-2 gap-2">
        {balls.map(({ id, name, benefit, tradeoff }) => {
          const locked = id === "slippery" && !unlocked;
          const selected = value === id;
          return (
            <button
              type="button"
              key={id}
              aria-label={name}
              aria-pressed={selected}
              aria-describedby={
                `golf-ball-${id}` + (locked ? " golf-ball-unlock" : "")
              }
              disabled={locked}
              onClick={() => onChange(id)}
              data-ball={id}
              data-locked={locked || undefined}
              className="golf-ball-card"
            >
              <span className="golf-ball-heading flex items-center gap-2 sm:gap-3">
                <span className="golf-ball" aria-hidden="true" />
                <span className="golf-ball-name min-w-0 flex-1 font-wow text-base leading-tight sm:text-lg">
                  {name}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "golf-ball-mark",
                    !selected && !locked && "opacity-40",
                  )}
                >
                  {locked ? (
                    <LockKeyhole size={12} />
                  ) : (
                    selected && <Check size={13} strokeWidth={3} />
                  )}
                </span>
              </span>
              <span
                id={`golf-ball-${id}`}
                className="mt-2 block text-xs leading-snug"
              >
                <span className="golf-ball-benefit block font-medium">
                  {benefit}
                </span>{" "}
                <span className="block text-muted-foreground">{tradeoff}</span>
              </span>
            </button>
          );
        })}
      </div>
      {active && (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <Flag
            size={13}
            className="mt-[3px] shrink-0 text-amber-400"
            aria-hidden="true"
          />
          <span>
            Your ranked round stays on{" "}
            <strong className="font-medium text-foreground">
              {active === "slippery" ? "Slippery" : "Standard"}
            </strong>
            .
          </span>
        </p>
      )}
      {!unlocked && (
        <p
          id="golf-ball-unlock"
          className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"
        >
          <LockKeyhole
            size={13}
            className="mt-[3px] shrink-0 text-cyan-300"
            aria-hidden="true"
          />
          <span>Finish a ranked Ragefire Chasm round to unlock Slippery.</span>
        </p>
      )}
    </fieldset>
  );
}
