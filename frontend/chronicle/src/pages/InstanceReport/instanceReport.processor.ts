import type { PanelProcessor, ProcessorContext, ProcessorEvent } from "../Instance/EventsPanels/processorTypes";
import { damageDoneProcessor } from "../Instance/EventsPanels/DamageDone/damageDone.processor";
import { damageDoneFixedFilters } from "../Instance/EventsPanels/DamageDone/damageDoneFilters";
import { damageTakenProcessor } from "../Instance/EventsPanels/DamageTaken/damageTaken.processor";
import { unifiedHealingProcessor } from "../Instance/EventsPanels/processors/healing.processor";
import { deathsSummaryProcessor } from "../Instance/EventsPanels/Deaths/deathsSummary.processor";
import { compileFilters } from "../Instance/EventsPanels/processors/filters";
import type { DamageAbilityBreakout } from "../Instance/EventsPanels/processors/abilityBreakout";
import type { InstanceReportResult, ReportAmountMetric, ReportInputs, ReportRow } from "./reportTypes";
export type { InstanceReportResult, ReportRow, ReportSeries, ReportInputs } from "./reportTypes";

const MIN_BIN_MS = 100;
const MAX_BINS = 4096;
const metricKeys: ReportAmountMetric[] = ["damage", "healing", "damage-taken"];

function createRuntime(context: ProcessorContext) {
  // Never inherit workspace grouping, pet options or panel UI state.
  const childContext = { ...context, panelOption: undefined };
  return {
    context: childContext,
    damageFilter: compileFilters(damageDoneFixedFilters("players"), childContext),
    incomingFilter: compileFilters([{ type: "target_type", value: ["player", "pet"] }], childContext),
    damage: damageDoneProcessor.createState(),
    incoming: damageTakenProcessor.createState(),
    healing: unifiedHealingProcessor.createState(),
  };
}

// Scratch state and compiled functions never cross the worker boundary. Weak keys
// release history when an aggregation is abandoned. The worker owns each result
// for its complete event pass; serialized results are read-only selector inputs.
const runtimes = new WeakMap<InstanceReportResult, ReturnType<typeof createRuntime>>();

/** Drain output maps only, retaining the healing deficit state and GUID caches. */
function clearOutputs(state: object): void {
  for (const [key, value] of Object.entries(state)) {
    if (value instanceof Map && key !== "HealthDeficits" && key !== "GuidCache") value.clear();
  }
}

function nameRow(id: string, context: ProcessorContext): ReportRow {
  return {
    id, name: context.players[id]?.name ?? context.units?.[id]?.name ?? (id === "__other__" ? "Other" : id || "Unknown"),
    className: context.players[id]?.class, amount: 0,
  };
}

function ensureBinWidth(result: InstanceReportResult, offset: number): void {
  const old = result.binMs;
  while (offset / result.binMs >= MAX_BINS) result.binMs *= 2;
  if (old === result.binMs) return;
  for (const metric of metricKeys) {
    for (const cell of result.metrics[metric].values()) {
      const bins = new Map<number, number>();
      for (const [start, amount] of cell.bins) {
        const next = Math.floor(start / result.binMs) * result.binMs;
        bins.set(next, (bins.get(next) ?? 0) + amount);
      }
      cell.bins = bins;
    }
  }
}

function collect(
  result: InstanceReportResult, metric: ReportAmountMetric,
  abilities: Map<string, Map<string, DamageAbilityBreakout>>,
  effective: Map<string, Map<string, DamageAbilityBreakout>> | null,
  overheal: Map<string, Map<string, DamageAbilityBreakout>> | null,
  targetId: string, event: ProcessorEvent, context: ProcessorContext,
): void {
  if (!abilities.size) return;
  const rawOffset = event.globalOffsetMilli ?? event.offsetMilli;
  const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0;
  ensureBinWidth(result, offset);
  const bin = Math.floor(offset / result.binMs) * result.binMs;
  // Scratch maps contain at most this event's actor/ability. No raid-row scan.
  for (const [actorId, entries] of abilities) {
    for (const [ability, stats] of entries) {
      const amount = effective ? effective.get(actorId)?.get(ability)?.Total ?? 0 : stats.Total;
      const over = overheal?.get(actorId)?.get(ability)?.Total ?? 0;
      const key = JSON.stringify([actorId, ability, targetId]);
      let cell = result.metrics[metric].get(key);
      if (!cell) {
        cell = {
          actor: nameRow(actorId, context), target: nameRow(targetId, context), ability,
          stats: { id: ability, name: ability, amount: 0, hits: 0, crits: 0, misses: 0, overheal: 0 },
          bins: new Map(),
        };
        result.metrics[metric].set(key, cell);
      }
      cell.stats.amount += amount;
      cell.stats.hits! += stats.Hits;
      cell.stats.crits! += stats.Crits;
      cell.stats.misses! += stats.Misses;
      cell.stats.overheal! += over;
      if ("spellId" in event && event.spellId != null) cell.stats.spellId ??= event.spellId;
      if (event.type === "absorbed" && event.absorbSpellId != null) cell.stats.spellId ??= event.absorbSpellId;
      cell.bins.set(bin, (cell.bins.get(bin) ?? 0) + amount);
    }
  }
}

export const instanceReportProcessor: PanelProcessor<InstanceReportResult> = {
  id: "instance_report",
  streams: ["damage", "heal", "resource_change", "absorbed", "slain"],
  processAllEvents: true,
  createState: () => ({
    metrics: { damage: new Map(), healing: new Map(), "damage-taken": new Map() },
    deaths: deathsSummaryProcessor.createState(), binMs: 1000, filters: {},
  }),
  processEvent(result, event, encounterId, firstTimestamp, stream, context) {
    if (context.selectedEncounterIds.size && !context.selectedEncounterIds.has(encounterId)) return;
    let runtime = runtimes.get(result);
    if (!runtime) {
      runtime = createRuntime(context);
      runtimes.set(result, runtime);
      const inputs = (context.panelContext ?? {}) as ReportInputs;
      result.binMs = Number.isFinite(inputs.binMs) && inputs.binMs! >= MIN_BIN_MS ? inputs.binMs! : 1000;
      result.filters = { actorGuid: inputs.actorGuid, ability: inputs.ability, targetGuid: inputs.targetGuid };
    }
    // Child breakouts require explicit membership even when empty means all.
    const childContext = runtime.context;
    if (!context.selectedEncounterIds.size) childContext.selectedEncounterIds = new Set([encounterId]);
    const passes = !context.compiledFilter || context.compiledFilter(event);

    if (event.type === "damage" && stream === "damage") {
      if (passes && runtime.damageFilter(event)) {
        damageDoneProcessor.processEvent(runtime.damage, event, encounterId, firstTimestamp, stream, childContext);
        collect(result, "damage", runtime.damage.ByAbility, null, null, event.target, event, childContext);
        clearOutputs(runtime.damage);
      }
      if (passes && runtime.incomingFilter(event)) {
        damageTakenProcessor.processEvent(runtime.incoming, event, encounterId, firstTimestamp, stream, childContext);
        collect(result, "damage-taken", runtime.incoming.ByAbility, null, null, event.caster, event, childContext);
        clearOutputs(runtime.incoming);
      }
    }

    if ((event.type === "damage" || event.type === "heal" || event.type === "resource_change" || event.type === "absorbed")
      && unifiedHealingProcessor.streams.includes(stream)) {
      // Always forward complete history. Unified healing applies compiledFilter
      // AFTER updating deficits, including pre-window heals and health gains.
      unifiedHealingProcessor.processEvent(runtime.healing, event, encounterId, firstTimestamp, stream, childContext);
      const healer = runtime.healing.EncounterHealingByHealer.get(encounterId)?.values().next().value;
      const target = healer?.target.keys().next().value ?? event.target;
      collect(result, "healing", runtime.healing.HealerByAbilityTotal,
        runtime.healing.HealerByAbility, runtime.healing.HealerByAbilityOverheal,
        target, event, childContext);
      clearOutputs(runtime.healing);
    }
    if (event.type === "slain" && stream === "slain" && passes) {
      deathsSummaryProcessor.processEvent(result.deaths, event, encounterId, firstTimestamp, stream, childContext);
    }
  },
};
