import { useState } from "react";
import { ClipboardPaste, Plus } from "lucide-react";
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
  type QuickAddSentence,
  type QuickAddUnits,
} from "./timelineQuickAdd";

interface TimelineQuickAddProps {
  series: readonly TimelineSeriesConfig[];
  units: QuickAddUnits;
  onAdd: (series: TimelineSeriesConfig) => void;
}

/** Groups first, then each player and each enemy (typing a name jumps to it). */
function WhoOptions({ units }: { units: QuickAddUnits }) {
  return (
    <>
      {QUICK_ADD_WHO.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
      {units.players.length > 0 && (
        <optgroup label="Player">
          {units.players.map((p) => <option key={p.guid} value={`player:${p.guid}`}>{p.name}</option>)}
        </optgroup>
      )}
      {units.enemies.length > 0 && (
        <optgroup label="Enemy">
          {units.enemies.map((name) => <option key={name} value={`enemy:${name}`}>{name}</option>)}
        </optgroup>
      )}
    </>
  );
}

const SELECT_CLASS =
  "max-w-40 cursor-pointer rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-xs font-medium text-zinc-100 outline-none hover:border-zinc-500 focus:border-blue-500";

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

  const pick = (key: keyof QuickAddSentence, value: string) => setSentence((prev) => ({ ...prev, [key]: value }));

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
          className="z-50 w-[23rem] rounded-md border border-zinc-700 bg-zinc-950 p-3 text-xs text-zinc-200 shadow-lg outline-none"
          onMouseDown={(e) => e.stopPropagation()}
        >
          {missing.length > 0 && (
            <div className="mb-3">
              <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-zinc-500">Quick add</div>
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

          <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-zinc-500">Build a line</div>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 leading-6">
            <span>Show</span>
            <select aria-label="Metric" className={SELECT_CLASS} value={sentence.metric} onChange={(e) => pick("metric", e.target.value)}>
              {QUICK_ADD_METRICS.map((m) => <option key={m.value} value={m.value}>{m.label.toLowerCase()}</option>)}
            </select>
            <span>from</span>
            <select aria-label="From" className={SELECT_CLASS} value={sentence.from} onChange={(e) => pick("from", e.target.value)}>
              <WhoOptions units={units} />
            </select>
            <span>to</span>
            <select aria-label="To" className={SELECT_CLASS} value={sentence.to} onChange={(e) => pick("to", e.target.value)}>
              <WhoOptions units={units} />
            </select>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="truncate text-[11px] text-zinc-500">{known ? `= ${known.name}` : ""}</span>
            <button
              type="button"
              className="cursor-pointer rounded bg-blue-600 px-2 py-1 font-medium text-white hover:bg-blue-500"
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
