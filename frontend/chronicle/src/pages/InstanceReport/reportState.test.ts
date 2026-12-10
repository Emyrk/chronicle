import { describe, expect, it } from "vitest";
import {
  DEFAULT_REPORT_STATE, REPORT_METRICS, parseReportState,
  serializeReportState, transitionReportState, type ReportState,
} from "./reportState";

const parse = (query: string) => parseReportState(new URLSearchParams(query));
const damage: ReportState = {
  ...DEFAULT_REPORT_STATE, metric: "damage", encounterIds: ["fight-1"],
  actorGuid: "0x0000000000000001", targetGuid: "0xF130000000000001",
  ability: "Holy Fire (Rank 1)", interval: { startMs: 0, endMs: 1234.5 },
};

describe("report URL state", () => {
  it("defaults to summary and all encounters without writing defaults", () => {
    expect(parse("")).toEqual(DEFAULT_REPORT_STATE);
    expect(serializeReportState(DEFAULT_REPORT_STATE).toString()).toBe("");
    expect(parse("metric=unknown&actor=+&encounter=&ability=Fire&death=1")).toEqual(DEFAULT_REPORT_STATE);
  });

  it.each(REPORT_METRICS)("round-trips canonical %s links", metric => {
    const state: ReportState = {
      ...damage, metric,
      ability: metric === "summary" || metric === "deaths" ? null : damage.ability,
      targetGuid: metric === "summary" || metric === "deaths" ? null : damage.targetGuid,
      deathId: metric === "deaths" ? "fight-1:death:123" : null,
    };
    expect(parseReportState(serializeReportState(state))).toEqual(state);
  });

  it("canonicalizes encounter sets and preserves opaque identifiers and spell keys", () => {
    const state = { ...damage, encounterIds: ["b", "a,/: &", "b", ""] };
    const query = serializeReportState(state);
    expect(query.getAll("encounter")).toEqual(["a,/: &", "b"]);
    expect(parseReportState(query)).toEqual({ ...state, encounterIds: ["a,/: &", "b"] });
  });

  it.each([
    "start=&end=3", "start=0", "end=3", "start=-1&end=3",
    "start=3&end=3", "start=4&end=3", "start=NaN&end=3",
    "start=0&end=Infinity", "start=0&end=1e999", "start=0x1&end=3",
    "start=1ms&end=3", "start=+&end=3",
  ])("rejects invalid intervals: %s", query => {
    expect(parse(query).interval).toBeNull();
  });

  it.each([1e-7, 1e22, 123.5])("round-trips finite interval values %s", endMs => {
    const state = { ...damage, interval: { startMs: 0, endMs } };
    expect(parseReportState(serializeReportState(state))).toEqual(state);
  });

  it("normalizes invalid numeric state during serialization and transitions", () => {
    for (const startMs of [-1, NaN, Infinity]) {
      const state = { ...damage, interval: { startMs, endMs: 100 } };
      expect(serializeReportState(state).has("start")).toBe(false);
      expect(transitionReportState(damage, { type: "interval", interval: state.interval }).interval).toBeNull();
    }
  });

  it("preserves unrelated parameters without mutating inputs and replaces duplicate owned keys", () => {
    const existing = new URLSearchParams("utm=x&utm=y&metric=deaths&metric=healing&death=old&start=1&end=5");
    const before = existing.toString();
    const result = serializeReportState(damage, existing);
    expect(existing.toString()).toBe(before);
    expect(result.getAll("utm")).toEqual(["x", "y"]);
    expect(result.getAll("metric")).toEqual(["damage"]);
    expect(result.has("death")).toBe(false);
    expect(serializeReportState(parseReportState(result), result).toString()).toBe(result.toString());
  });
});

describe("report transitions", () => {
  it.each(REPORT_METRICS.filter(metric => metric !== "damage"))("preserves actor/time but clears incompatible drilldowns on %s", metric => {
    expect(transitionReportState(damage, { type: "metric", metric })).toEqual({
      ...damage, metric, ability: null, targetGuid: null, deathId: null,
    });
    expect(transitionReportState(damage, { type: "metric", metric: "damage" })).toEqual(damage);
  });

  it("clears death when leaving deaths and prevents incompatible drilldowns", () => {
    const state: ReportState = { ...damage, metric: "deaths", ability: null, targetGuid: null, deathId: "d1" };
    expect(transitionReportState(state, { type: "metric", metric: "damage" }).deathId).toBeNull();
    expect(transitionReportState(state, { type: "ability", ability: "Fire" }).ability).toBeNull();
    expect(transitionReportState(state, { type: "target", targetGuid: "target" }).targetGuid).toBeNull();
    expect(transitionReportState(damage, { type: "death", deathId: "d1" }).deathId).toBeNull();
    expect(transitionReportState(state, { type: "death", deathId: "d2" }).deathId).toBe("d2");
  });

  it("resets encounter-local state only when the encounter set changes", () => {
    const state: ReportState = { ...damage, metric: "deaths", targetGuid: null, ability: null, deathId: "d1" };
    expect(transitionReportState(state, { type: "encounters", encounterIds: [] })).toEqual({
      ...state, encounterIds: [], interval: null, deathId: null,
    });
    expect(transitionReportState(state, { type: "encounters", encounterIds: ["fight-1", "fight-1"] })).toEqual(state);
    const multiple = { ...state, encounterIds: ["a", "b"] };
    expect(transitionReportState(multiple, { type: "encounters", encounterIds: ["b", "a"] })).toEqual(multiple);
  });

  it("changes actor, target and ability without mutating the original state", () => {
    const original = structuredClone(damage);
    expect(transitionReportState(damage, { type: "actor", actorGuid: "new" })).toEqual({
      ...damage, actorGuid: "new", targetGuid: null, ability: null,
    });
    expect(transitionReportState(damage, { type: "target", targetGuid: "new" }).targetGuid).toBe("new");
    expect(transitionReportState(damage, { type: "ability", ability: null }).ability).toBeNull();
    expect(damage).toEqual(original);
  });

  it("clears stale death on actor and time selection", () => {
    const state: ReportState = { ...DEFAULT_REPORT_STATE, metric: "deaths", deathId: "d1" };
    expect(transitionReportState(state, { type: "actor", actorGuid: "new" }).deathId).toBeNull();
    expect(transitionReportState(state, { type: "interval", interval: { startMs: 1, endMs: 2 } })).toEqual({
      ...state, interval: { startMs: 1, endMs: 2 }, deathId: null,
    });
  });

  it("restores a shared or back-navigation URL without applying transition resets", () => {
    const previous = serializeReportState(damage);
    const next = serializeReportState(transitionReportState(damage, { type: "metric", metric: "healing" }));
    expect(parseReportState(next).ability).toBeNull();
    expect(parseReportState(previous)).toEqual(damage);
  });
});


describe("ability drilldown parent transitions", () => {
  it("clears the dependent target when changing or clearing an ability", () => {
    const state = { ...DEFAULT_REPORT_STATE, metric: "damage" as const, actorGuid: "player", ability: "Fireball", targetGuid: "enemy" };
    expect(transitionReportState(state, { type: "ability", ability: null }).targetGuid).toBeNull();
    expect(transitionReportState(state, { type: "ability", ability: "Frostbolt" }).targetGuid).toBeNull();
    expect(transitionReportState(state, { type: "ability", ability: "Fireball" }).targetGuid).toBe("enemy");
  });
});
