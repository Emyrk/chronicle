/**
 * Event Log processor: the raw events behind the layout's line chart.
 *
 * Every visible line chart line (stream + filters) is matched against each
 * event; matching events become rows tagged with every line they match, so a
 * row stays visible while any of its lines is shown.
 * Rows are stored as number columns with interned GUIDs, spells and notes so
 * a whole raid fits in one result without paging.
 */

import { hitTypeNames } from "@/lib/hittype/hittype";
import { compileFilters, type FilterPredicate } from "../processors/filters";
import type {
  DamageProcessorEvent,
  ExtraAttackProcessorEvent,
  HealProcessorEvent,
  PanelProcessor,
  ProcessorContext,
  ResourceChangeProcessorEvent,
  SlainProcessorEvent,
} from "../processorTypes";
import { resolveStreamType, type TimelineSeriesConfig } from "../Timeline/timelineTypes";

export type EventLogProcessorEvent =
  | DamageProcessorEvent
  | HealProcessorEvent
  | ResourceChangeProcessorEvent
  | ExtraAttackProcessorEvent
  | SlainProcessorEvent;

export const EVENT_LOG_KINDS = ["damage", "heal", "resource", "extra_attack", "death"] as const;
export type EventLogKind = (typeof EVENT_LOG_KINDS)[number];

/** Lines past this many are not matched: a row's lines are a 32-bit mask. */
export const EVENT_LOG_MAX_LINES = 31;

/** More rows than this stop being useful in a list and start costing memory. */
export const EVENT_LOG_MAX_ROWS = 250_000;

export interface EventLogLine {
  id: string;
  name: string;
  color: string;
}

export interface EventLogResult {
  /** The lines rows were matched against, in line chart order. */
  lines: EventLogLine[];
  guids: string[];
  spells: { id: number | null; name: string }[];
  /** Mitigation and resource notes, e.g. "320 resisted". */
  notes: string[];
  // One entry per row, in time order.
  time: number[];
  /** Bit i set when line i counts the row. */
  lineMask: number[];
  kind: number[];
  source: number[];
  target: number[];
  spell: number[];
  amount: number[];
  /** Overheal for heals, overkill for damage, over-resource for resources. */
  over: number[];
  hitType: number[];
  school: number[];
  /** Index into `notes`, or -1. */
  note: number[];
  /** Matching events dropped after EVENT_LOG_MAX_ROWS. */
  truncated: number;
  _guidIndex: Map<string, number>;
  _spellIndex: Map<string, number>;
  _noteIndex: Map<string, number>;
  _predicates: Map<string, FilterPredicate>;
}

/** The visible line chart lines, as EventsPanel hands them over. */
export function eventLogLines(context: Pick<ProcessorContext, "panelContext">): TimelineSeriesConfig[] {
  const raw = context.panelContext?.lineSeries;
  return Array.isArray(raw) ? (raw as TimelineSeriesConfig[]) : [];
}

function intern(table: string[], index: Map<string, number>, value: string): number {
  let at = index.get(value);
  if (at === undefined) {
    at = table.length;
    table.push(value);
    index.set(value, at);
  }
  return at;
}

function internSpell(state: EventLogResult, id: number | null, name: string): number {
  const key = `${id ?? ""}|${name}`;
  let at = state._spellIndex.get(key);
  if (at === undefined) {
    at = state.spells.length;
    state.spells.push({ id, name });
    state._spellIndex.set(key, at);
  }
  return at;
}

function mitigationNote(event: DamageProcessorEvent | HealProcessorEvent): string | null {
  const parts: string[] = [];
  if (event.type === "damage") {
    for (let i = 0; i < event.tailerCount; i++) {
      const tailer = event.tailers[i];
      const label = hitTypeNames(tailer.hitType).filter((name) => name !== "None" && name !== "Hit").join(" ").toLowerCase();
      if (tailer.amount > 0 && label) parts.push(`${tailer.amount.toLocaleString()} ${label}`);
    }
  } else if (event.absorbed > 0) {
    parts.push(`${event.absorbed.toLocaleString()} absorbed`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

function pushRow(
  state: EventLogResult,
  event: EventLogProcessorEvent,
  lineMask: number,
  timeMs: number,
): void {
  const guid = (value: string | undefined) => (value ? intern(state.guids, state._guidIndex, value) : -1);
  let kind: EventLogKind;
  let source = -1;
  let target = -1;
  let spell = -1;
  let amount = 0;
  let over = 0;
  let hitType = 0;
  let school = 0;
  let note: string | null = null;

  switch (event.type) {
    case "damage":
      kind = "damage";
      source = guid(event.caster);
      target = guid(event.target);
      spell = internSpell(state, event.spellId, event.sourceName);
      amount = event.amount;
      over = event.overkill;
      hitType = event.hitType;
      school = event.schools[0] ?? 0;
      note = mitigationNote(event);
      break;
    case "heal":
      kind = "heal";
      source = guid(event.caster);
      target = guid(event.target);
      spell = internSpell(state, event.spellId, event.sourceName);
      amount = event.amount;
      over = event.overheal;
      hitType = event.hitType;
      school = event.schools[0] ?? 0;
      note = mitigationNote(event);
      break;
    case "resource_change":
      kind = "resource";
      source = guid(event.caster);
      target = guid(event.target);
      spell = internSpell(state, event.spellId, event.sourceName);
      amount = event.amount;
      over = event.overResource;
      note = event.resourceType || null;
      break;
    case "extra_attack":
      kind = "extra_attack";
      target = guid(event.target);
      spell = internSpell(state, event.spellId, event.sourceName);
      amount = event.amount;
      break;
    case "slain":
      kind = "death";
      source = guid(event.caster);
      target = guid(event.target);
      break;
    default:
      return;
  }

  state.time.push(timeMs);
  state.lineMask.push(lineMask);
  state.kind.push(EVENT_LOG_KINDS.indexOf(kind));
  state.source.push(source);
  state.target.push(target);
  state.spell.push(spell);
  state.amount.push(amount);
  state.over.push(over);
  state.hitType.push(hitType);
  state.school.push(school);
  state.note.push(note ? intern(state.notes, state._noteIndex, note) : -1);
}

export const eventLogProcessor: PanelProcessor<EventLogResult, EventLogProcessorEvent> = {
  id: "event_log",
  streams: ["damage", "heal", "resource_change", "extra_attack", "slain"],
  createState: () => ({
    lines: [],
    guids: [],
    spells: [],
    notes: [],
    time: [],
    lineMask: [],
    kind: [],
    source: [],
    target: [],
    spell: [],
    amount: [],
    over: [],
    hitType: [],
    school: [],
    note: [],
    truncated: 0,
    _guidIndex: new Map(),
    _spellIndex: new Map(),
    _noteIndex: new Map(),
    _predicates: new Map(),
  }),

  processEvent(state, event, encounterID, _firstTimestamp, streamType, context) {
    if (!context.selectedEncounterIds.has(encounterID)) return;
    const lines = eventLogLines(context).slice(0, EVENT_LOG_MAX_LINES);
    if (state.lines.length === 0 && lines.length > 0) {
      state.lines = lines.map(({ id, name, color }) => ({ id, name, color }));
    }

    let mask = 0;
    for (let i = 0; i < lines.length; i++) {
      const cfg = lines[i];
      if (resolveStreamType(cfg.stream) !== streamType) continue;
      let predicate = state._predicates.get(cfg.id);
      if (!predicate) {
        predicate = compileFilters(cfg.filters, context);
        state._predicates.set(cfg.id, predicate);
      }
      if (predicate(event)) mask |= 1 << i;
    }
    if (mask === 0) return;
    if (state.time.length >= EVENT_LOG_MAX_ROWS) {
      state.truncated++;
      return;
    }
    pushRow(state, event, mask, event.globalOffsetMilli ?? event.offsetMilli);
  },
};
