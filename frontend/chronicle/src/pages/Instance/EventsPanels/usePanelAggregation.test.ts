import { describe, it, expect } from "vitest";
import type { PanelContext } from "./types";
import type { ProcessorContext } from "./processorTypes";
import { resolveAggregationResultForPanel, toSerializableContext, usesIncrementalSyncProcessing } from "./usePanelAggregation";
import { UnitState } from "./processors/unitState";
import { resolveEntity } from "./processors/resolveEntity";

// Older vehicle-only reports can have an empty roster despite named controllers.
function vehicleOnlyContext(players: PanelContext["instance"]["players"] = {}): PanelContext {
  return {
    instance: {
      id: "vehicle-only",
      name: "Ulduar",
      startTime: "2026-12-02T02:19:20.714Z",
      encounters: [],
      capabilities: [],
      players,
      units: {},
      vehicleControlIntervals: {
        intervals: [
          { vehicle_guid: "0xF1500081550005BB", controller_guid: "0x00000000000A4C65", controller_name: "Choomba", assigned_ordinal: 1, assigned_at_ms: 1000, released_at_ms: 2000 },
          { vehicle_guid: "0xF1500081550005BB", controller_guid: "0x000000000007B480", controller_name: "Djchuckles", assigned_ordinal: 1, assigned_at_ms: 2000, released_at_ms: 3000 },
          { vehicle_guid: "0xF1500081550005AF", controller_guid: "0x0000000000000000", controller_name: "Invalid", assigned_ordinal: 1, assigned_at_ms: 1000 },
          { vehicle_guid: "0xF1500081550005A0", controller_guid: "0xF130008173000297", controller_name: "NPC", assigned_ordinal: 1, assigned_at_ms: 1000 },
          { vehicle_guid: "0xF1500081550005A1", controller_guid: "0x0000000000000001", assigned_ordinal: 1, assigned_at_ms: 1000 },
        ],
      },
    },
    selectedEncounterIds: ["encounter"],
    entitySelection: { enemyIds: new Set(), playerIds: new Set() },
  };
}

describe("vehicle-only report identities", () => {
  it("uses named controller metadata without changing temporal ownership", () => {
    const ctx = vehicleOnlyContext();
    const serialized = toSerializableContext(ctx, null, null);
    const unitState = new UnitState(serialized.units ?? {}, serialized.vehicleControlIntervals);
    const processorContext: ProcessorContext = {
      ...serialized,
      selectedEncounterIds: new Set(serialized.selectedEncounterIds),
      entitySelection: { enemyIds: new Set(), playerIds: new Set() },
      unitState,
    };
    unitState.setCurrentTimestamp(1500);
    expect(resolveEntity("0xF1500081550005BB", processorContext)).toEqual({
      id: "0x00000000000A4C65", name: "Choomba", class: "UNKNOWN",
    });
    unitState.setCurrentTimestamp(2000);
    expect(resolveEntity("0xF1500081550005BB", processorContext)).toEqual({
      id: "0x000000000007B480", name: "Djchuckles", class: "UNKNOWN",
    });
    unitState.setCurrentTimestamp(3000);
    expect(unitState.getOwner("0xF1500081550005BB")).toBeNull();
    expect(Object.keys(serialized.players)).toHaveLength(2);
    expect(ctx.instance.players).toEqual({});
  });

  it("preserves canonical roster names and classes", () => {
    const ctx = vehicleOnlyContext({
      "0x00000000000A4C65": { name: "Canonical", class: "MAGE", level: 80, race: "Human", realm_id: null },
    });
    const serialized = toSerializableContext(ctx, null, null);
    expect(serialized.players["0x00000000000A4C65"]).toEqual({
      name: "Canonical", class: "MAGE", level: 80,
    });
  });
});

describe("resolveAggregationResultForPanel", () => {
  it("returns cached result when panel id matches", () => {
    const previous = { marker: "damage_done" };

    const result = resolveAggregationResultForPanel(
      { panelId: "damage_done", result: previous },
      "damage_done",
      () => ({ marker: "new" }),
    );

    expect(result).toBe(previous);
  });

  it("returns fresh createState result when panel id changes", () => {
    const result = resolveAggregationResultForPanel(
      { panelId: "healing_done", result: { marker: "healing" } },
      "damage_taken",
      () => ({ marker: "damage_taken" }),
    );

    expect(result).toEqual({ marker: "damage_taken" });
  });
});

describe("usesIncrementalSyncProcessing", () => {
  it("keeps incremental panels on main-thread sync processing", () => {
    expect(usesIncrementalSyncProcessing(true, undefined)).toBe(true);
    expect(usesIncrementalSyncProcessing(true, "incremental")).toBe(true);
  });

  it("keeps full-data panels in worker mode during Sync", () => {
    expect(usesIncrementalSyncProcessing(true, "full")).toBe(false);
  });

  it("never uses sync processing when Sync is disabled", () => {
    expect(usesIncrementalSyncProcessing(false, undefined)).toBe(false);
    expect(usesIncrementalSyncProcessing(false, "full")).toBe(false);
  });
});
