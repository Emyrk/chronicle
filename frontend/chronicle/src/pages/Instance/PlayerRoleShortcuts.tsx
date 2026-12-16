import type { PanelContext } from "./EventsPanels/types";
import { useInferredRoles } from "./EventsPanels/Roles/useInferredRoles";
import { cn } from "@/lib/utils";

/**
 * Tanks / Healers / DPS buttons for the unit picker. Roles come from the Roles
 * panel's inference over the selected fights; mount this only while the picker
 * is open so the aggregations don't run otherwise.
 */
export function PlayerRoleShortcuts({
  context,
  isSelected,
  onTogglePlayers,
}: {
  context: PanelContext;
  isSelected: (guid: string) => boolean;
  onTogglePlayers: (guids: string[]) => void;
}) {
  const { summary, loading, processing } = useInferredRoles(context);
  const groups = [
    { label: "Tanks", players: summary.tanks },
    { label: "Healers", players: summary.healers },
    { label: "DPS", players: summary.dps },
  ];
  const busy = loading || processing;

  return (
    <div className="flex items-center gap-1.5">
      <span className="text-2xs text-muted-foreground">Roles:</span>
      {groups.map(({ label, players }) => {
        // Inference also sees pets and NPCs; only the log's players are selectable.
        const guids = players.map((p) => p.playerID).filter((guid) => guid in (context.instance.players ?? {}));
        const allSelected = guids.length > 0 && guids.every(isSelected);
        return (
          <button
            key={label}
            type="button"
            disabled={busy || guids.length === 0}
            onClick={() => onTogglePlayers(guids)}
            className={cn(
              "rounded border border-border bg-muted/40 px-2 py-0.5 text-xs transition-colors hover:bg-muted disabled:opacity-50",
              allSelected && "border-primary/60 bg-primary/15 text-primary",
            )}
          >
            {label}
            <span className="ml-1 text-muted-foreground">{busy ? "…" : guids.length}</span>
          </button>
        );
      })}
    </div>
  );
}
