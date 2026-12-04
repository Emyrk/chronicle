import { Copy, Eye, EyeOff, MoreHorizontal, Pencil, UserRound, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu/DropdownMenu";

export interface LegendPlayer {
  guid: string;
  name: string;
  className?: string;
}

interface TimelineLegendMenuProps {
  label: string;
  hidden: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onToggle: () => void;
  onRemove: () => void;
  onCopy: () => void;
  onEdit: () => void;
  /** False for the last line (an empty chart would fall back to the default lines). */
  canRemove: boolean;
  /** Present when the line is pinned to a player; lists who it can switch to. */
  players?: readonly LegendPlayer[];
  currentPlayer?: string;
  onChangePlayer?: (guid: string) => void;
}

function classColor(className: string | undefined): string {
  return `var(--color-class-${(className ?? "unknown").toLowerCase()})`;
}

/** The "…" menu on a line chart legend row: edit, show/hide, change player, copy, remove. */
export function TimelineLegendMenu({
  label,
  hidden,
  open,
  onOpenChange,
  onToggle,
  onRemove,
  onCopy,
  onEdit,
  canRemove,
  players,
  currentPlayer,
  onChangePlayer,
}: TimelineLegendMenuProps) {
  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${label} options`}
          className="cursor-context-menu rounded p-0.5 text-zinc-400 transition-colors hover:bg-zinc-700/60 hover:text-zinc-100 group-hover:text-zinc-200 data-[state=open]:bg-zinc-700/60 data-[state=open]:text-zinc-100"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44 text-xs" onMouseDown={(e) => e.stopPropagation()}>
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil className="h-3.5 w-3.5" />
          Edit line
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onToggle}>
          {hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {hidden ? "Show line" : "Hide line"}
        </DropdownMenuItem>
        {players && players.length > 0 && onChangePlayer && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <UserRound className="h-3.5 w-3.5" />
              Change player
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="max-h-80 overflow-y-auto styled-scrollbar text-xs">
              {players.map((player) => (
                <DropdownMenuItem
                  key={player.guid}
                  disabled={player.guid === currentPlayer}
                  onSelect={() => onChangePlayer(player.guid)}
                >
                  <span style={{ color: classColor(player.className) }}>{player.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        <DropdownMenuItem onSelect={onCopy}>
          <Copy className="h-3.5 w-3.5" />
          Copy line
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!canRemove}
          onSelect={onRemove}
          className="text-red-300 focus:bg-red-500/15 focus:text-red-200"
        >
          <X className="h-3.5 w-3.5" />
          Remove line
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
