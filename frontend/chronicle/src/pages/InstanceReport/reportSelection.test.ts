import { describe, expect, it } from "vitest";
import type { Encounter } from "../Instance/InstancePage";
import { DEFAULT_REPORT_STATE } from "./reportState";
import { resolveReportSelection } from "./reportSelection";
const encounter = (id: string, start: number, end: number): Encounter => ({ id, name: id, boss: true, mapId: 1, kill_type: "clean", start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString(), difficulty: "" });
const encounters = [encounter("a", 10000, 20000), encounter("b", 40000, 60000)];

describe("report selection axis", () => {
  it("includes gaps consistently in all-encounter graph and rate time", () => {
    const selection = resolveReportSelection(encounters, DEFAULT_REPORT_STATE);
    expect(selection.startMs).toBe(10000);
    expect(selection.durationMs).toBe(50000);
    expect(selection.rateDurationMs).toBe(50000);
    expect(selection.encounterIds).toEqual(["a", "b"]);
  });
  it("uses the selected encounter origin, not report origin", () => {
    const selection = resolveReportSelection(encounters, { ...DEFAULT_REPORT_STATE, encounterIds: ["b"], interval: { startMs: 5000, endMs: 12000 } });
    expect(selection.startMs).toBe(40000);
    expect(selection.durationMs).toBe(20000);
    expect(selection.rateDurationMs).toBe(7000);
  });
  it("never turns unknown encounter IDs into an all-encounter selection", () => {
    const selection = resolveReportSelection(encounters, { ...DEFAULT_REPORT_STATE, encounterIds: ["unknown"] });
    expect(selection.encounterIds).toEqual([]);
    expect(selection.invalidEncounterIds).toEqual(["unknown"]);
    expect(selection.durationMs).toBe(0);
  });
  it("flags out-of-bounds links and never yields negative rate durations", () => {
    const selection = resolveReportSelection(encounters, { ...DEFAULT_REPORT_STATE, interval: { startMs: 60000, endMs: 70000 } });
    expect(selection.intervalOutOfBounds).toBe(true);
    expect(selection.rateDurationMs).toBe(0);
  });
  it("handles empty reports and bounds chart detail", () => {
    expect(resolveReportSelection([], DEFAULT_REPORT_STATE).durationMs).toBe(0);
    const selection = resolveReportSelection([encounter("long", 0, 24 * 60 * 60 * 1000)], DEFAULT_REPORT_STATE);
    expect(selection.durationMs / selection.binMs).toBeLessThanOrEqual(300);
  });
});
