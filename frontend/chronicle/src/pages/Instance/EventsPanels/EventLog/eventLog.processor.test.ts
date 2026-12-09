import { describe, expect, it } from "vitest";
import { HitTypeCrit, HitTypeHit } from "@/lib/hittype/hittype";
import type { ProcessorContext } from "../processorTypes";
import type { TimelineSeriesConfig } from "../Timeline/timelineTypes";
import { eventLogProcessor, type EventLogProcessorEvent } from "./eventLog.processor";
import { formatLogTime, rowDetail, rowKind, rowLine, visibleRows } from "./eventLogView";

const PLAYER = "0x0000000000000001";
const HEALER = "0x0000000000000002";
const BOSS = "0xF130000000000001";
const ENCOUNTER = "encounter-1";
const START = new Date("2026-01-01T00:00:00Z");
const meta = { index: 1, activity: [], activityCount: 0, isSynthetic: false };

const LINES: TimelineSeriesConfig[] = [
  { id: "s0", name: "Damage Done", stream: "damage", aggregation: "rolling_avg", color: "#117ae4", filters: [
    { type: "source_type", value: "selected_players" },
    { type: "target_type", value: "selected_enemies", combinator: "and" },
  ] },
  { id: "s1", name: "Healing Taken", stream: "heal", aggregation: "rolling_avg", color: "#c1e194", filters: [
    { type: "source_type", value: ["player", "pet"] },
    { type: "target_type", value: "selected_players", combinator: "and" },
  ] },
];

function context(lines: TimelineSeriesConfig[]): ProcessorContext {
  return {
    players: { [PLAYER]: { name: "Fyros", class: "MAGE" }, [HEALER]: { name: "Rodent", class: "PRIEST" } } as ProcessorContext["players"],
    units: { [BOSS]: { name: "Moroes", owner: null, entry: 1 } } as unknown as ProcessorContext["units"],
    selectedEncounterIds: new Set([ENCOUNTER]),
    entitySelection: { playerIds: new Set(), enemyIds: new Set() },
    panelContext: { lineSeries: lines },
  };
}

const damage = (offsetMilli: number, caster: string, target: string, amount: number, hitType = HitTypeHit) => ({
  ...meta, offsetMilli, type: "damage" as const, caster, sourceName: "Frostbolt", target, hitType, amount,
  schools: [16], tailers: [{ amount: 120, hitType: 0x20 }], tailerCount: 0, spellId: 116, spellAttackOutcome: null, overkill: 0,
});
const heal = (offsetMilli: number, amount: number, overheal: number) => ({
  ...meta, offsetMilli, type: "heal" as const, caster: HEALER, sourceName: "Heal", target: PLAYER, hitType: HitTypeHit,
  amount, overheal, absorbed: 0, schools: [2], spellId: 2054, spellAttackOutcome: null,
});

function run(lines: TimelineSeriesConfig[], events: [EventLogProcessorEvent, "damage" | "heal"][]) {
  const ctx = context(lines);
  const state = eventLogProcessor.createState();
  for (const [event, stream] of events) eventLogProcessor.processEvent(state, event, ENCOUNTER, START, stream, ctx);
  return state;
}

describe("eventLogProcessor", () => {
  it("keeps only events a visible line counts, tagged with that line", () => {
    const state = run(LINES, [
      [damage(100, PLAYER, BOSS, 500, HitTypeCrit), "damage"],
      [damage(150, BOSS, PLAYER, 900), "damage"], // damage taken: no line counts it
      [heal(200, 800, 300), "heal"],
    ]);
    expect(state.lines.map((l) => l.name)).toEqual(["Damage Done", "Healing Taken"]);
    expect(state.time).toEqual([100, 200]);
    expect(state.lineMask).toEqual([0b01, 0b10]);
    expect(rowKind(state, 0)).toBe("damage");
    expect(state.guids[state.source[0]]).toBe(PLAYER);
    expect(state.spells[state.spell[1]]).toEqual({ id: 2054, name: "Heal" });
    expect(rowDetail(state, 1)).toBe("300 overheal");
  });

  it("shows a row while any line that counts it is shown", () => {
    const fyros: TimelineSeriesConfig = { id: "s2", name: "Fyros Damage Done", stream: "damage", aggregation: "rolling_avg", color: "#3fc7eb", filters: [
      { type: "source_type", value: [PLAYER] },
    ] };
    const state = run([LINES[0], fyros], [
      [damage(100, PLAYER, BOSS, 500), "damage"],
      [damage(200, HEALER, BOSS, 50), "damage"],
    ]);
    expect(state.time).toEqual([100, 200]);
    expect(state.lineMask).toEqual([0b11, 0b01]);
    const nameOf = () => "";
    expect(visibleRows(state, new Set([0]), "", nameOf)).toEqual([0]);
    expect(rowLine(state, 0, new Set([0]))).toBe(1);
    expect(rowLine(state, 0, new Set())).toBe(0);
    expect(visibleRows(state, new Set([0, 1]), "", nameOf)).toEqual([]);
  });

  it("follows the lines it is given", () => {
    expect(run([], [[damage(100, PLAYER, BOSS, 500), "damage"]]).time).toEqual([]);
  });
});

describe("event log view", () => {
  const state = run(LINES, [
    [damage(100, PLAYER, BOSS, 500), "damage"],
    [heal(65_300, 800, 0), "heal"],
  ]);
  const names: Record<string, string> = { [PLAYER]: "Fyros", [HEALER]: "Rodent", [BOSS]: "Moroes" };

  it("formats time like the line chart axis", () => {
    expect(formatLogTime(65_300)).toBe("1:05.3");
  });

  it("filters by line and by unit or ability name", () => {
    const nameOf = (guid: string) => names[guid] ?? "";
    expect(visibleRows(state, new Set(), "", nameOf)).toEqual([0, 1]);
    expect(visibleRows(state, new Set([0]), "", nameOf)).toEqual([1]);
    expect(visibleRows(state, new Set(), "moro", nameOf)).toEqual([0]);
    expect(visibleRows(state, new Set(), "heal", nameOf)).toEqual([1]);
  });
});
