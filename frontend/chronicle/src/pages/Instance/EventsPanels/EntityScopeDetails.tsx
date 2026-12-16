import { Link2 } from "lucide-react";
import { otherFiltersLabel, type EntityFilterSides, type SidePart } from "./entityScope";

function SideParts({ parts }: { parts: readonly SidePart[] }) {
  return (
    <>
      {parts.map((part, index) =>
        typeof part === "string" ? (
          <span key={index}>{part}</span>
        ) : (
          <span key={index}>
            <span className="font-medium" style={{ color: `var(--color-class-${(part.className ?? "unknown").toLowerCase()})` }}>
              {part.name}
            </span>
            {part.withPets && <span className="text-zinc-500"> + pets</span>}
          </span>
        ),
      )}
    </>
  );
}

/** Tooltip body explaining who a series or panel counts, and whether it follows the selection. */
export function EntityScopeDetails({ label, color, sides, follows }: {
  label: string;
  color?: string;
  sides: EntityFilterSides;
  follows: boolean;
}) {
  return (
    <>
      <div className="flex items-center gap-1.5 font-medium text-zinc-100">
        {color && <span className="inline-block h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: color }} />}
        {label}
      </div>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[11px]">
        <dt className="text-zinc-500">From</dt>
        <dd className="text-zinc-200"><SideParts parts={sides.source} /></dd>
        <dt className="text-zinc-500">To</dt>
        <dd className="text-zinc-200"><SideParts parts={sides.target} /></dd>
      </dl>
      {sides.otherFilters > 0 && (
        <div className="mt-1 text-[11px] text-zinc-500">+{otherFiltersLabel(sides.otherFilters)}</div>
      )}
      {follows && (
        <div className="mt-1.5 flex items-center gap-1 border-t border-white/10 pt-1.5 text-[10px] text-sky-300">
          <Link2 className="h-3 w-3" />
          Follows your player/enemy selection
        </div>
      )}
    </>
  );
}

/** Small link chip shown when an active selection narrows what a series or panel counts. */
/** A blue link icon: the line follows the sidebar selection; `text` ("2 players") is its label. */
export function SelectionBadge({ text }: { text: string }) {
  return (
    <span role="img" aria-label={`Follows selection: ${text}`} className="inline-flex shrink-0 items-center text-sky-400">
      <Link2 className="h-3 w-3" />
    </span>
  );
}
