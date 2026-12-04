import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, ClipboardPaste, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover as PopoverPrimitive } from "radix-ui";
import { toast } from "sonner";
import type { TimelineSeriesConfig } from "./timelineTypes";
import {
  KNOWN_LINES,
  QUICK_ADD_METRICS,
  QUICK_ADD_WHO,
  buildSentenceSeries,
  getCopiedLine,
  knownLineFor,
  prepareSeriesForPaste,
  readCopiedLine,
  applySentence,
  sentenceFromSeries,
  whoLabel,
  type QuickAddSentence,
  type QuickAddUnits,
  type QuickAddWho,
} from "./timelineQuickAdd";

interface TimelineQuickAddProps {
  series: readonly TimelineSeriesConfig[];
  units: QuickAddUnits;
  onAdd: (series: TimelineSeriesConfig) => void;
}

function classColor(className: string | undefined): string {
  return `var(--color-class-${(className ?? "unknown").toLowerCase()})`;
}

interface WhoOption {
  value: QuickAddWho;
  label: string;
  group: "Any" | "Players" | "Enemies";
  color?: string;
}

function whoOptions(units: QuickAddUnits): WhoOption[] {
  return [
    ...QUICK_ADD_WHO.map((w) => ({ value: w.value, label: w.label, group: "Any" as const })),
    ...units.players.map((p) => ({ value: `player:${p.guid}` as const, label: p.name, group: "Players" as const, color: classColor(p.className) })),
    ...units.enemies.map((name) => ({ value: `enemy:${name}` as const, label: name, group: "Enemies" as const })),
  ];
}

/** The From/To combo box: type to search groups, players (in class color) and enemies. */
function WhoPicker({ label, value, units, onChange }: {
  label: string;
  value: QuickAddWho;
  units: QuickAddUnits;
  onChange: (value: QuickAddWho) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const options = useMemo(() => whoOptions(units), [units]);
  const q = query.trim().toLowerCase();
  const filtered = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  const current = options.find((o) => o.value === value);

  const choose = (option: WhoOption | undefined) => {
    if (!option) return;
    onChange(option.value);
    setOpen(false);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, Math.min(filtered.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
      setActive(next);
      listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(filtered[active]);
    }
  };

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setQuery("");
        setActive(0);
      }}
    >
      <PopoverPrimitive.Trigger asChild>
        <button type="button" role="combobox" aria-expanded={open} aria-label={label} className={cn(SELECT_CLASS, "flex items-center gap-1")}>
          <span className="truncate" style={current?.color ? { color: current.color } : undefined}>
            {whoLabel(value, units)}
          </span>
          <ChevronDown className="h-3 w-3 shrink-0 text-zinc-400" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          className="z-50 w-56 rounded-md border border-zinc-700 bg-zinc-950 text-xs text-zinc-200 shadow-lg outline-none"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1.5 border-b border-white/10 px-2 py-1.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            <input
              autoFocus
              value={query}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              onKeyDown={onKeyDown}
              placeholder="Search players and enemies…"
              aria-label={`Search ${label.toLowerCase()}`}
              className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-zinc-500"
            />
          </div>
          <div ref={listRef} role="listbox" className="max-h-72 overflow-y-auto p-1 styled-scrollbar">
            {filtered.length === 0 && <div className="px-2 py-3 text-center text-zinc-500">No matches</div>}
            {filtered.map((option, index) => (
              <div key={option.value}>
                {(index === 0 || filtered[index - 1].group !== option.group) && option.group !== "Any" && (
                  <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-500">{option.group}</div>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  data-index={index}
                  className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-2 rounded px-2 py-1 text-left",
                    index === active && "bg-zinc-800",
                  )}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(option)}
                >
                  <span className="truncate" style={option.color ? { color: option.color } : undefined}>{option.label}</span>
                  {option.value === value && <Check className="h-3 w-3 shrink-0 text-zinc-400" />}
                </button>
              </div>
            ))}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

const SELECT_CLASS =
  "max-w-full cursor-pointer rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-xs font-medium text-zinc-100 outline-none hover:border-zinc-500 focus:border-blue-500";

/** Show <metric> / from <who> / to <whom>, one per line. */
function SentenceFields({ sentence, units, onChange }: {
  sentence: QuickAddSentence;
  units: QuickAddUnits;
  onChange: (sentence: QuickAddSentence) => void;
}) {
  const pick = (key: keyof QuickAddSentence, value: string) => onChange({ ...sentence, [key]: value });
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 [&>*:nth-child(even)]:justify-self-start">
      <span className="text-zinc-400">Show</span>
      <select aria-label="Metric" className={SELECT_CLASS} value={sentence.metric} onChange={(e) => pick("metric", e.target.value)}>
        {QUICK_ADD_METRICS.map((m) => <option key={m.value} value={m.value}>{m.label.toLowerCase()}</option>)}
      </select>
      <span className="text-zinc-400">from</span>
      <WhoPicker label="From" value={sentence.from} units={units} onChange={(v) => pick("from", v)} />
      <span className="text-zinc-400">to</span>
      <WhoPicker label="To" value={sentence.to} units={units} onChange={(v) => pick("to", v)} />
    </div>
  );
}

const POPOVER_CLASS = "z-50 w-80 rounded-md border border-zinc-700 bg-zinc-950 p-3 text-xs text-zinc-200 shadow-lg outline-none";
const SECTION_LABEL_CLASS = "mb-1.5 text-[10px] font-medium uppercase tracking-wide text-zinc-500";
const PRIMARY_BUTTON_CLASS = "cursor-pointer rounded bg-blue-600 px-2 py-1 font-medium text-white hover:bg-blue-500";

interface TimelineLineEditorProps {
  line: TimelineSeriesConfig;
  /** The chart's other lines, so a new class color avoids theirs. */
  others: readonly TimelineSeriesConfig[];
  units: QuickAddUnits;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (line: TimelineSeriesConfig) => void;
  /** Opens the full series editor, for lines a sentence cannot describe. */
  onOpenSettings?: () => void;
  /** The legend row the editor hangs from. */
  children: React.ReactNode;
}

/** "Edit line" from a legend row's ⋯ menu: rename it and change its sentence. */
export function TimelineLineEditor({ line, others, units, open, onOpenChange, onSave, onOpenSettings, children }: TimelineLineEditorProps) {
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <PopoverPrimitive.Anchor asChild>{children}</PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={4}
          className={POPOVER_CLASS}
          onMouseDown={(e) => e.stopPropagation()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          // The ⋯ menu hands focus back to its button as it closes; only a click outside closes the editor.
          onFocusOutside={(e) => e.preventDefault()}
        >
          {open && (
            <LineEditorBody
              line={line}
              others={others}
              units={units}
              onSave={(next) => { onSave(next); onOpenChange(false); }}
              onOpenSettings={onOpenSettings ? () => { onOpenChange(false); onOpenSettings(); } : undefined}
            />
          )}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

function LineEditorBody({ line, others, units, onSave, onOpenSettings }: {
  line: TimelineSeriesConfig;
  others: readonly TimelineSeriesConfig[];
  units: QuickAddUnits;
  onSave: (line: TimelineSeriesConfig) => void;
  onOpenSettings?: () => void;
}) {
  const [original] = useState(() => sentenceFromSeries(line, units));
  const [sentence, setSentence] = useState(original);
  const [name, setName] = useState<string | null>(null);
  const changed = Boolean(original && sentence && JSON.stringify(original) !== JSON.stringify(sentence));
  const rebuilt = changed && sentence ? applySentence(line, sentence, others, units) : line;
  const next = { ...rebuilt, name: name?.trim() || rebuilt.name };

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(next); }}>
      <div className={SECTION_LABEL_CLASS}>Edit line</div>
      <div className="mb-2 flex items-center gap-2">
        <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: next.color }} />
        <input
          aria-label="Line name"
          value={name ?? rebuilt.name}
          onChange={(e) => setName(e.target.value)}
          className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-xs text-zinc-100 outline-none hover:border-zinc-500 focus:border-blue-500"
        />
      </div>
      {sentence ? (
        <SentenceFields sentence={sentence} units={units} onChange={setSentence} />
      ) : (
        <p className="text-[11px] leading-4 text-zinc-400">
          This line has filters a sentence can&apos;t describe.
          {onOpenSettings && (
            <>
              {" "}
              <button type="button" className="cursor-pointer text-sky-400 hover:underline" onClick={onOpenSettings}>
                Open line settings
              </button>
            </>
          )}
        </p>
      )}
      <div className="mt-2 flex justify-end">
        <button type="submit" className={PRIMARY_BUTTON_CLASS}>Save</button>
      </div>
    </form>
  );
}

/** "+ Add" on the line chart legend: one-click built-in lines, a sentence builder, and paste. */
export function TimelineQuickAdd({ series, units, onAdd }: TimelineQuickAddProps) {
  const [open, setOpen] = useState(false);
  const [sentence, setSentence] = useState<QuickAddSentence>(KNOWN_LINES[0].sentence);
  const [copied, setCopied] = useState<TimelineSeriesConfig | null>(null);

  const names = new Set(series.map((s) => s.name));
  const missing = KNOWN_LINES.filter((line) => !names.has(line.name));
  const known = knownLineFor(sentence);

  const add = (next: TimelineSeriesConfig) => {
    onAdd(next);
    setOpen(false);
  };

  const paste = async () => {
    const line = await readCopiedLine();
    if (!line) {
      toast.error("No copied line. Use a line's ⋯ menu → Copy line first.");
      return;
    }
    add(prepareSeriesForPaste(line, series));
  };

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setCopied(getCopiedLine());
      }}
    >
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          title="Add a line"
          aria-label="Add a line"
          className="pointer-events-auto flex cursor-pointer items-center gap-0.5 rounded px-1 text-[10px] text-zinc-400 hover:bg-zinc-700/60 hover:text-zinc-100 data-[state=open]:bg-zinc-700/60 data-[state=open]:text-zinc-100"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <Plus className="h-3 w-3" />
          Add
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={4}
          className={POPOVER_CLASS}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {missing.length > 0 && (
            <div className="mb-3">
              <div className={SECTION_LABEL_CLASS}>Quick add</div>
              <div className="flex flex-wrap gap-1">
                {missing.map((line) => (
                  <button
                    key={line.name}
                    type="button"
                    className="flex cursor-pointer items-center gap-1.5 rounded border border-zinc-700 px-1.5 py-0.5 hover:border-zinc-500 hover:bg-zinc-800"
                    onClick={() => add(buildSentenceSeries(line.sentence, series))}
                  >
                    <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: line.color }} />
                    {line.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className={SECTION_LABEL_CLASS}>Build a line</div>
          <SentenceFields sentence={sentence} units={units} onChange={setSentence} />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="truncate text-[11px] text-zinc-500">{known ? `= ${known.name}` : ""}</span>
            <button
              type="button"
              className={PRIMARY_BUTTON_CLASS}
              onClick={() => add(buildSentenceSeries(sentence, series, units))}
            >
              Add line
            </button>
          </div>

          <div className="mt-3 border-t border-white/10 pt-2">
            <button
              type="button"
              className="flex w-full cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-left hover:bg-zinc-800"
              onClick={() => void paste()}
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-zinc-400" />
              {copied ? (
                <span className="flex min-w-0 items-center gap-1.5">
                  Paste
                  <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: copied.color }} />
                  <span className="truncate">{copied.name}</span>
                </span>
              ) : (
                "Paste copied line"
              )}
            </button>
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
