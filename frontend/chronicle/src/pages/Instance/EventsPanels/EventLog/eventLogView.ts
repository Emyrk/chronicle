/** Pure helpers for the Event Log view: time, outcome text and row search. */

import { hitTypeNames } from "@/lib/hittype/hittype";
import { EVENT_LOG_KINDS, type EventLogKind, type EventLogResult } from "./eventLog.processor";

/** "1:05.3" from milliseconds on the line chart's axis. */
export function formatLogTime(ms: number): string {
  const tenths = Math.max(0, Math.floor(ms / 100));
  const seconds = Math.floor(tenths / 10);
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, "0")}.${tenths % 10}`;
}

export function rowKind(result: EventLogResult, row: number): EventLogKind {
  return EVENT_LOG_KINDS[result.kind[row]] ?? "damage";
}

/** Outcome words worth showing: "Crit", "Glancing", "Dodge"… (plain hits and weapon hands say nothing). */
export function outcomeLabels(hitType: number): string[] {
  return hitTypeNames(hitType).filter((name) => name !== "None" && name !== "Hit" && name !== "Main-Hand" && name !== "Off-Hand");
}

/** Overheal / overkill / over-resource and mitigation notes, e.g. "320 overheal · 50 absorbed". */
export function rowDetail(result: EventLogResult, row: number): string {
  const parts: string[] = [];
  const over = result.over[row];
  if (over > 0) {
    const kind = rowKind(result, row);
    const label = kind === "heal" ? "overheal" : kind === "damage" ? "overkill" : kind === "resource" ? "wasted" : "";
    if (label) parts.push(`${over.toLocaleString()} ${label}`);
  }
  const note = result.note[row];
  if (note >= 0 && rowKind(result, row) !== "resource") parts.push(result.notes[note]);
  return parts.join(" · ");
}

/**
 * Row indexes to show: rows of the shown lines whose source, target or ability
 * name contains the search text.
 */
export function visibleRows(
  result: EventLogResult,
  hiddenLines: ReadonlySet<number>,
  search: string,
  nameOf: (guid: string) => string,
): number[] {
  const query = search.trim().toLowerCase();
  const guidMatches = query ? result.guids.map((guid) => nameOf(guid).toLowerCase().includes(query)) : null;
  const spellMatches = query ? result.spells.map((spell) => spell.name.toLowerCase().includes(query)) : null;
  const out: number[] = [];
  for (let row = 0; row < result.time.length; row++) {
    if (hiddenLines.has(result.line[row])) continue;
    if (guidMatches && spellMatches) {
      const source = result.source[row];
      const target = result.target[row];
      const spell = result.spell[row];
      const hit = (source >= 0 && guidMatches[source]) || (target >= 0 && guidMatches[target]) || (spell >= 0 && spellMatches[spell]);
      if (!hit) continue;
    }
    out.push(row);
  }
  return out;
}
