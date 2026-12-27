import { describe, expect, it } from "vitest";
import type { AbsorbedProcessorEvent, DamageProcessorEvent, HealProcessorEvent, ProcessorContext, ProcessorEvent, ResourceChangeProcessorEvent, SlainProcessorEvent } from "../Instance/EventsPanels/processorTypes";
import { HitTypeCrit, HitTypeHit, HitTypePartialAbsorb, HitTypePeriodic } from "@/lib/hittype/hittype";
import { damageDoneProcessor } from "../Instance/EventsPanels/DamageDone/damageDone.processor";
import { instanceReportProcessor as processor } from "./instanceReport.processor";
import { selectReportAbilityRows, selectReportDeathRows, selectReportRows, selectReportSeries, selectReportSummary, selectReportTargetRows } from "./reportSelectors";
import type { InstanceReportResult, ReportAmountMetric, ReportFilters } from "./reportTypes";

const player = "0x0000000000000001";
const healer = "0x0000000000000002";
const pet = "0xF140000CE0000002";
const boss = "0xF130000CE0000001";
const add = "0xF130000CE0000003";
const meta = { index: 0, offsetMilli: 0, activity: [], activityCount: 0, isSynthetic: false };
function context(overrides: Partial<ProcessorContext> = {}): ProcessorContext {
  return {
    players: { [player]: { name: "Player", class: "WARRIOR" }, [healer]: { name: "Healer", class: "PRIEST" } },
    units: { [pet]: { name: "Pet", owner: player, entry: 1 }, [boss]: { name: "Boss", owner: null, entry: 2 }, [add]: { name: "Add", owner: null, entry: 3 } },
    selectedEncounterIds: new Set(["fight"]),
    entitySelection: { playerIds: new Set(), enemyIds: new Set() },
    capabilities: ["overheal"], ...overrides,
  };
}
function damage(overrides: Partial<DamageProcessorEvent> = {}): DamageProcessorEvent {
  return { ...meta, type: "damage", caster: player, target: boss, amount: 100, sourceName: "Strike", hitType: HitTypeHit,
    schools: [1], tailers: [], tailerCount: 0, spellId: 1, spellAttackOutcome: null, overkill: 0, ...overrides };
}
function heal(overrides: Partial<HealProcessorEvent> = {}): HealProcessorEvent {
  return { ...meta, type: "heal", caster: healer, target: player, sourceName: "Heal", amount: 100,
    overheal: 0, absorbed: 0, hitType: HitTypeHit, schools: [2], spellId: 2, spellAttackOutcome: null, ...overrides };
}
function resource(overrides: Partial<ResourceChangeProcessorEvent> = {}): ResourceChangeProcessorEvent {
  return { ...meta, type: "resource_change", caster: healer, target: player, sourceName: "Regeneration", amount: 50,
    overResource: 0, resourceType: "Health", spellId: 3, spellAttackOutcome: null, direction: "Gain", ...overrides };
}
function run(events: ProcessorEvent[], ctx = context(), result = processor.createState(), encounter = "fight") {
  for (const event of events) processor.processEvent(result, event, encounter, new Date(0), event.type, ctx);
  return result;
}
function parity(result: InstanceReportResult, metric: ReportAmountMetric, filters: ReportFilters = {}) {
  const total = selectReportRows(result, metric, filters).reduce((sum, row) => sum + row.amount, 0);
  for (const group of ["total", "actor", "ability"] as const) {
    expect(selectReportSeries(result, metric, filters, group).flatMap(series => series.points)
      .reduce((sum, point) => sum + point.amount, 0)).toBe(total);
  }
}

describe("instance report composition", () => {
  it("uses outgoing fixed filters, but includes environmental and friendly incoming damage", () => {
    const result = run([
      damage(), damage({ caster: boss, target: player, amount: 200 }),
      damage({ caster: healer, target: player, amount: 30 }), damage({ caster: "", target: player, amount: 40 }),
      damage({ caster: boss, target: add, amount: 999 }),
    ]);
    expect(selectReportSummary(result)).toMatchObject({ damage: 100, damageTaken: 270 });
    expect(selectReportRows(result, "damage-taken")[0]).toMatchObject({ id: player, amount: 270 });
    expect(selectReportTargetRows(result, "damage-taken", player, "Strike").map(row => [row.id, row.amount]))
      .toEqual([[boss, 200], ["", 40], [healer, 30]]);
    parity(result, "damage"); parity(result, "damage-taken");
  });

  it("matches child damage including absorbed tailers and overkill, independent of workspace options", () => {
    const event = damage({ amount: 100, overkill: 30, hitType: HitTypeCrit,
      tailers: [{ amount: 20, hitType: HitTypePartialAbsorb }], tailerCount: 1 });
    const child = damageDoneProcessor.createState();
    damageDoneProcessor.processEvent(child, event, "fight", new Date(0), "damage", context());
    const result = run([event], context({ panelOption: "exclude-unranked,g:class,p:individual" }));
    const row = selectReportRows(result, "damage")[0];
    expect(row).toMatchObject({ id: player, amount: 120, crits: 1 });
    expect(row.amount).toBe(child.ByAbility.get(player)?.get("Strike")?.Total);
    const incoming = run([damage({ ...event, caster: boss, target: player })]);
    expect(selectReportRows(incoming, "damage-taken")[0].amount).toBe(70);
    parity(result, "damage"); parity(incoming, "damage-taken");
  });

  it("merges outgoing pets into owners and keeps incoming pets as victims", () => {
    const result = run([damage({ caster: pet }), damage({ caster: boss, target: pet, amount: 25 }),
      heal({ caster: pet, amount: 60 })]);
    expect(selectReportRows(result, "damage")[0]).toMatchObject({ id: player, amount: 100 });
    expect(selectReportAbilityRows(result, "damage", player)[0].id).toBe("Strike (by pet Pet)");
    expect(selectReportRows(result, "damage-taken")[0]).toMatchObject({ id: pet, amount: 25 });
    expect(selectReportRows(result, "healing")[0]).toMatchObject({ id: player, amount: 60 });
    parity(result, "healing");
  });

  it("restricts ability-target rows and charts to the exact ability and actor", () => {
    const result = run([damage(), damage({ sourceName: "Other", target: add, amount: 500 }),
      damage({ target: add, amount: 40 }), damage({ caster: healer, amount: 900 })]);
    expect(selectReportTargetRows(result, "damage", player, "Strike").map(row => [row.id, row.amount]))
      .toEqual([[boss, 100], [add, 40]]);
    expect(selectReportRows(result, "damage", { actorGuid: player, ability: "Strike", targetGuid: add })[0].amount).toBe(40);
    parity(result, "damage", { actorGuid: player, ability: "Strike", targetGuid: add });
    expect(selectReportAbilityRows(result, "damage", player, { targetGuid: boss })[0]).toMatchObject({ spellId: 1, hits: 1 });
  });

  it("preserves full healing history before the interval and before actor filters", () => {
    const ctx = context({ capabilities: [], panelContext: { actorGuid: healer },
      compiledFilter: event => (event.globalOffsetMilli ?? event.offsetMilli) >= 1000 });
    const result = run([
      damage({ caster: boss, target: player, amount: 500 }),
      heal({ caster: player, amount: 100, offsetMilli: 100 }),
      resource({ direction: "Loss", amount: 50, offsetMilli: 200 }),
      resource({ amount: 75, offsetMilli: 300 }),
      heal({ amount: 500, offsetMilli: 1100 }),
    ], ctx);
    expect(selectReportSummary(result)).toMatchObject({ healing: 375, overheal: 125, damageTaken: 0 });
    expect(selectReportAbilityRows(result, "healing", healer)[0]).toMatchObject({ amount: 375, overheal: 125, hits: 1 });
    parity(result, "healing", { actorGuid: healer });
  });

  it("handles healing absorbs, periodic health gains and pet targets via child contributions", () => {
    const absorbed: AbsorbedProcessorEvent = { ...meta, type: "absorbed", attacker: boss, target: player,
      caster: healer, damageSpellId: 1, damageSpellName: "Strike", absorbSpellId: 5, absorbSpellName: "Shield",
      absorbSchools: [2], amount: 80, estimated: false };
    const result = run([absorbed, resource(), heal({ target: pet, amount: 70, overheal: 20, hitType: HitTypePeriodic })]);
    expect(selectReportSummary(result)).toMatchObject({ healing: 180, overheal: 20 });
    expect(selectReportAbilityRows(result, "healing", healer).map(row => row.id)).toEqual(["Shield", "Heal (HoT)", "Regeneration (HoT)"]);
    expect(selectReportTargetRows(result, "healing", healer, "Heal (HoT)")[0]).toMatchObject({ id: player, amount: 50 });
    parity(result, "healing");
  });

  it("honors global encounter offsets and resets deficits between encounters", () => {
    const ctx = context({ selectedEncounterIds: new Set(["fight", "fight2"]), capabilities: [],
      compiledFilter: event => (event.globalOffsetMilli ?? 0) >= 10000 });
    const result = run([damage({ caster: boss, target: player, amount: 500 })], ctx);
    run([heal({ globalOffsetMilli: 12000, offsetMilli: 0, amount: 100 }),
      damage({ globalOffsetMilli: 12500, offsetMilli: 500 })], ctx, result, "fight2");
    expect(selectReportSummary(result)).toMatchObject({ healing: 0, overheal: 100, damage: 100 });
    expect(selectReportSeries(result, "damage")[0].points).toEqual([{ offsetMs: 12000, amount: 100 }]);
    parity(result, "damage");
  });

  it("rebins all preceding cells consistently when a very long report requires coarsening", () => {
    const result = run([damage({ offsetMilli: 1500 }), damage({ offsetMilli: 5500, sourceName: "Other" }),
      damage({ offsetMilli: 9_000_000 })], context({ panelContext: { binMs: 1000 } }));
    expect(result.binMs).toBe(4000);
    expect(selectReportSeries(result, "damage")[0].points).toEqual([
      { offsetMs: 0, amount: 100 }, { offsetMs: 4000, amount: 100 }, { offsetMs: 9_000_000, amount: 100 },
    ]);
    for (const cell of result.metrics.damage.values()) expect(cell.bins.size).toBeLessThanOrEqual(4096);
    parity(result, "damage");
  });

  it("keeps only lightweight player death summaries and supports all encounters", () => {
    const death: SlainProcessorEvent = { ...meta, type: "slain", caster: boss, target: player, attribution: null };
    const result = run([death, { ...death, target: boss }, damage()], context({ selectedEncounterIds: new Set() }));
    expect(selectReportDeathRows(result)).toEqual([{ id: player, name: "Player", className: "WARRIOR", amount: 1 }]);
    expect(selectReportSummary(result)).toMatchObject({ damage: 100, deaths: 1 });
    expect(selectReportDeathRows(result, healer)).toEqual([]);
    expect(Object.keys(result)).toEqual(["metrics", "deaths", "binMs", "filters"]);
    // Worker transport must contain neither functions nor scratch deficit maps.
    expect(selectReportSummary(structuredClone(result))).toEqual(selectReportSummary(result));
  });

  it("applies context drilldowns identically to rows, summary and series", () => {
    const result = run([damage(), damage({ target: add, amount: 250 }),
      damage({ caster: healer, amount: 900 })], context({ panelContext: {
      reportMetric: "damage", actorGuid: player, ability: "Strike", targetGuid: boss, binMs: 500,
    } }));
    expect(result.binMs).toBe(500);
    expect(selectReportRows(result, "damage")[0].amount).toBe(100);
    expect(selectReportSummary(result).damage).toBe(100);
    expect(selectReportSeries(result, "damage")[0].points).toEqual([{ offsetMs: 0, amount: 100 }]);
    expect(selectReportSummary(result, {}).damage).toBe(1250);
    const snapshot = structuredClone(result);
    selectReportAbilityRows(result, "damage", player, {});
    selectReportTargetRows(result, "damage", player, "Strike", {});
    selectReportSeries(result, "damage", {}, "ability");
    expect(result).toEqual(snapshot);
  });

  it.each([0, -1, NaN, Infinity, 1])("uses safe bin defaults for %s", binMs => {
    const result = run([damage()], context({ panelContext: { binMs } }));
    expect(result.binMs).toBe(1000);
    parity(result, "damage");
  });

  it("does not retain pooled event references or share state across independent runs", () => {
    const event = damage();
    const result = run([event]);
    event.amount = 999;
    event.sourceName = "Changed";
    expect(selectReportSummary(result).damage).toBe(100);
    expect(selectReportAbilityRows(result, "damage", player)[0].name).toBe("Strike");
    expect(selectReportSummary(run([])).damage).toBe(0);
  });

  it("ignores unselected encounters and empty streams without contaminating results", () => {
    const result = run([damage()], context(), processor.createState(), "unselected");
    expect(selectReportSummary(result)).toEqual({ damage: 0, healing: 0, damageTaken: 0, overheal: 0, deaths: 0 });
    expect(selectReportSeries(result, "damage")).toEqual([]);
  });
});
