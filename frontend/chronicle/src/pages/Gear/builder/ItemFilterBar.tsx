import { useRef, useState } from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { Plus, X } from "lucide-react";
import { Checkbox } from "@/components/ui/Checkbox/Checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu/DropdownMenu";
import { usePortalContainer } from "@/components/ui/PortalContainerContext";
import { getQualityTextClass } from "@/pages/ArmoryPage/types";
import { cn } from "@/lib/utils";
import {
  activeItemFilters,
  addableItemFilters,
  initialItemFilterValue,
  itemFilterChipLabel,
  type ActiveItemFilter,
  type CeilingItemFilter,
  type ChoiceItemFilter,
  type ItemFilterContext,
  type ItemFilterId,
  type ItemFilterOverrides,
  type ItemFilterValue,
} from "./itemFilters";

interface ItemFilterBarProps {
  ctx: ItemFilterContext;
  overrides: ItemFilterOverrides;
  onChange: (overrides: ItemFilterOverrides) => void;
}

/**
 * The item picker's filter builder: one chip per active filter (click to
 * edit, × to remove) and an "add filter" menu for the rest. Which filters
 * exist, and which start active, comes from itemFilters.ts.
 */
export function ItemFilterBar({ ctx, overrides, onChange }: ItemFilterBarProps) {
  // The chip whose editor is open; adding a filter opens it straight away.
  const [openId, setOpenId] = useState<ItemFilterId | null>(null);
  // Set when the add menu picks a filter; the editor opens once the menu
  // has finished closing, so the menu's focus teardown cannot dismiss it.
  const pendingOpen = useRef<ItemFilterId | null>(null);
  const active = activeItemFilters(ctx, overrides);
  const addable = addableItemFilters(ctx, active);

  const set = (id: ItemFilterId, value: ItemFilterValue | null) =>
    onChange({ ...overrides, [id]: value });

  return (
    <>
      {active.map((filter) => (
        <FilterChip
          key={filter.def.id}
          filter={filter}
          ctx={ctx}
          open={openId === filter.def.id}
          onOpenChange={(open) => setOpenId(open ? filter.def.id : null)}
          onChange={(value) => set(filter.def.id, value)}
          onRemove={() => {
            setOpenId(null);
            set(filter.def.id, null);
          }}
        />
      ))}
      {addable.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-dashed border-zinc-600 px-2.5 text-xs text-zinc-400 transition-colors hover:border-zinc-400 hover:text-zinc-200"
            >
              <Plus className="h-3 w-3" />
              Filter
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            onCloseAutoFocus={(event) => {
              if (pendingOpen.current == null) return;
              // Focus goes to the new chip's editor, not back to this button.
              event.preventDefault();
              setOpenId(pendingOpen.current);
              pendingOpen.current = null;
            }}
          >
            {addable.map((def) => (
              <DropdownMenuItem
                key={def.id}
                className="text-xs"
                onSelect={() => {
                  set(def.id, initialItemFilterValue(def));
                  pendingOpen.current = def.id;
                }}
              >
                {def.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}

function FilterChip({
  filter,
  ctx,
  open,
  onOpenChange,
  onChange,
  onRemove,
}: {
  filter: ActiveItemFilter;
  ctx: ItemFilterContext;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (value: ItemFilterValue) => void;
  onRemove: () => void;
}) {
  const portalContainer = usePortalContainer();
  const { def, value } = filter;
  // An added-but-unset chip filters nothing yet; show it as pending.
  const unset = def.kind === "ceiling" ? !value : (value as string[]).length === 0;

  return (
    <span
      className={cn(
        "inline-flex h-7 items-center rounded-full border text-xs",
        unset
          ? "border-zinc-600 text-zinc-400"
          : "border-blue-500 bg-blue-500/10 text-white",
      )}
    >
      <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange}>
        <PopoverPrimitive.Trigger asChild>
          <button
            type="button"
            title={`Edit ${def.label.toLowerCase()} filter`}
            className="h-full cursor-pointer rounded-l-full pl-2.5 pr-1 outline-none hover:text-white focus-visible:underline"
          >
            {itemFilterChipLabel(filter, ctx)}
          </button>
        </PopoverPrimitive.Trigger>
        <PopoverPrimitive.Portal container={portalContainer}>
          <PopoverPrimitive.Content
            align="start"
            sideOffset={6}
            className="z-50 min-w-40 rounded-md border border-border bg-popover p-2 text-popover-foreground shadow-md outline-none"
          >
            {def.kind === "choice" ? (
              <ChoiceEditor
                def={def}
                ctx={ctx}
                value={value as readonly string[]}
                onChange={onChange}
              />
            ) : (
              <CeilingEditor
                def={def}
                ctx={ctx}
                value={value as number}
                onChange={onChange}
                onDone={() => onOpenChange(false)}
              />
            )}
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
      <button
        type="button"
        aria-label={`Remove ${def.label.toLowerCase()} filter`}
        onClick={onRemove}
        className="flex h-full cursor-pointer items-center rounded-r-full pl-0.5 pr-2 text-zinc-400 outline-none hover:text-white focus-visible:text-white"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

function ChoiceEditor({
  def,
  ctx,
  value,
  onChange,
}: {
  def: ChoiceItemFilter;
  ctx: ItemFilterContext;
  value: readonly string[];
  onChange: (value: ItemFilterValue) => void;
}) {
  const options = def.options(ctx);
  return (
    <div className="space-y-0.5 max-h-64 overflow-y-auto styled-scrollbar">
      <p className="px-1.5 pb-1 text-3xs uppercase tracking-wide text-zinc-500">
        {def.label}
      </p>
      {options.map((option) => {
        const checked = value.includes(option.value);
        return (
          <label
            key={option.value}
            className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-zinc-800/60"
          >
            <Checkbox
              checked={checked}
              onCheckedChange={(next) =>
                onChange(
                  // Keep option order so the chip label and query are stable.
                  options
                    .map((o) => o.value)
                    .filter((v) =>
                      v === option.value ? next === true : value.includes(v),
                    ),
                )
              }
            />
            <span
              className={
                option.quality != null
                  ? getQualityTextClass(option.quality)
                  : "text-zinc-200"
              }
            >
              {option.label}
            </span>
          </label>
        );
      })}
    </div>
  );
}

function CeilingEditor({
  def,
  ctx,
  value,
  onChange,
  onDone,
}: {
  def: CeilingItemFilter;
  ctx: ItemFilterContext;
  value: number;
  onChange: (value: ItemFilterValue) => void;
  onDone: () => void;
}) {
  const max = def.max(ctx);
  return (
    <label className="flex items-center gap-2 px-1 py-0.5 text-xs text-zinc-300">
      {def.prefix}
      <input
        autoFocus
        inputMode="numeric"
        placeholder="Any"
        aria-label={`Maximum ${def.label.toLowerCase()}`}
        value={value || ""}
        onChange={(event) => {
          const text = event.target.value;
          if (text === "") onChange(0);
          else if (/^[1-9]\d{0,3}$/.test(text)) onChange(Math.min(Number(text), max));
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") onDone();
        }}
        className="h-7 w-14 rounded border border-zinc-700 bg-zinc-900 px-1.5 font-mono text-white outline-none focus:border-blue-500"
      />
    </label>
  );
}
