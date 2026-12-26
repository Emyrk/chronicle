/**
 * EventsPanel - Container component for event aggregation panels
 */

import { lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import ReactDOM from "react-dom";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { cn } from "@/lib/utils";
import { HelpCircle, Construction, Filter, EllipsisVertical, Copy, ClipboardPaste, ExternalLink, Undo2, TrendingUp, X } from "lucide-react";
import { EntityActionScope, type EntityActionProvider } from "@/components/EntityMenu/EntityMenu";
import { LineChartLinkContext, buildRowSeries, rowSeriesId, unitWithPets } from "./lineChartLink";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/DropdownMenu/DropdownMenu";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/Card/Card";
import { PortalContainerProvider, usePortalContainer } from "@/components/ui/PortalContainerContext";
import { BreakoutHoverProvider } from "@/components/ui/AbilityBreakout";
import { Switch } from "@/components/ui/Switch/Switch";
import { HintTooltip, TooltipTrigger, TooltipContent } from "@/components/ui/Tooltip/tooltip";
import { useIsMobile } from "@/hooks/useIsMobile";
import { PanelCard } from "./PanelCard";
import { PanelFilterEditor } from "./PanelFilterEditor";
import type { PanelFilter, PanelFilterType } from "./processors/filters";
import { usePanelAggregation } from "./usePanelAggregation";
import { usePanelTiming } from "./PanelTimingContext";
import { useSyncModeContextOptional } from "../SyncModeContext";
import { useTimeRangeContextOptional } from "../TimeRangeContext";
import { EXCLUDE_UNRANKED_DAMAGE_OPTION } from "./DamageDone/damageDone.processor";
import { getTimeRangeDurationMs, rankedSelection } from "./panelDuration";
import type { PanelDefinition, PanelContext } from "./types";
import { PanelSelector } from "./PanelSelector";
import { hasExplainer } from "./explainers";
import type { PlayerMetricChartData } from "@/components/ui/PlayerMetricChart/PlayerMetricChart";
import { useChartDataActions } from "./ChartDataRegistry";
import { openPanelPopup, syncPopupAppearance, type PanelPopup } from "./panelPopup";
import { hasRequiredPanelCapabilities } from "./panelAvailability";
import { useRegisterInstanceKeybinds, type InstanceKeybind } from "../InstanceKeybinds";

import { isCustomPanelRef, type CustomPanelRef } from "./custom/pluginTypes";
import { isLuaPanelRef, type LuaPanelRef } from "./LuaPanel/luaPanelRegistry";

// Import panel definitions
import { createDamageDonePanel } from "./DamageDone/DamageDone";
import { assemblyDamageDoneProcessor } from "./DamageDone/assemblyDamageDone.processor";
import { eventLogProcessor } from "./EventLog/eventLog.processor";
import type { TimelineSeriesConfig } from "./Timeline/timelineTypes";

import { createVulnerabilityEffectPanel } from "./VulnerabilityEffect/VulnerabilityEffect";
import { createDamageTakenPanel } from "./DamageTaken/DamageTaken";
import { createHealingDonePanel } from "./HealingDone/HealingDone";
import { createExtraAttacksPanel } from "./ExtraAttacks/ExtraAttacks";
import { createConsumablesPanel } from "./Consumables/Consumables";
import { createConsumablesLedgerPanel } from "./Consumables/ConsumablesLedger";
import { createHealingTakenPanel } from "./HealingTaken/HealingTaken";
import { createDeathsPanel } from "./Deaths/Deaths";
import { createDeathLogPanel } from "./Deaths/DeathLog";
import { AllActivityPanel } from "./AllActivityDebug";
import { createMitigationPanel } from "./Mitigation/Mitigation";
import { createRolesPanel } from "./Roles/Roles";
import { createEmptyPanel } from "./Empty/Empty";
import { createLeaderboardPanel } from "./LeaderboardPanel/LeaderboardPanel";
import { createResourceRegenPanel } from "./ResourceRegen/ResourceRegen";
import { createInnervatePanel } from "./Innervate/Innervate";
import { createFaerieFirePanel } from "./FaerieFire/FaerieFire";
import { createSunderPanel } from "./Sunder/Sunder";
import { createJudgementPanel } from "./Judgement/Judgement";
import { createAuraUptimePanel } from "./AuraUptime/AuraUptime";
import { createUnitAurasPanel } from "./UnitAuras/UnitAuras";
import { createMetricsPanel } from "./Metrics/Metrics";
import { PeriodsPanel } from "./PeriodsPanel/PeriodsPanel";
import { createPossessionPanel } from "./PossessionPanel/PossessionPanel";
import { createVehiclePanel } from "./VehiclePanel/VehiclePanel";
import { createComparisonPanel } from "./ComparisonPanel/ComparisonPanel";
import { createTimelinePanel } from "./Timeline/Timeline";
import { createRotationsPanel } from "./Rotations/Rotations";
import { createStatusPanel } from "./Status/Status";
import { createHealerCastsPanel } from "./HealerCasts/HealerCasts";
import { createSpellCountPanel } from "./SpellCount/SpellCount";
import { createCooldownUsagePanel } from "./CooldownUsage/CooldownUsage";
import { createUnitLookupPanel } from "./UnitLookup/UnitLookup";
import { createEquipmentPanel } from "./Equipment/Equipment";
import { createLootPanel } from "./LootPanel/LootPanel";
import { createRankingRecordsPanel } from "./RankingRecords/RankingRecords";
import { createRatingEvidencePanel } from "./RatingEvidence/RatingEvidence";
import { createLoggingMetadataPanel } from "./LoggingMetadata/LoggingMetadata";
import { createRaidCompositionPanel } from "./RaidComposition/RaidComposition";
import { createMapPanel } from "./Map/Map";
import { createFriendlyClassBuffsPanel } from "./FriendlyClassBuffs/FriendlyClassBuffs";
import { createRaidFramesPanel } from "./RaidFrames/RaidFrames";
import { createActivityLogPanel } from "./ActivityLog/ActivityLog";
import { createEventLogPanel } from "./EventLog/EventLog";

import { createDispelsDonePanel, createDispelsReceivedPanel } from "./Dispel/Dispel";
import { createInterruptsPanel } from "./Interrupt/Interrupt";
import { createInterruptLogPanel } from "./Interrupt/InterruptLog";
import { createAbsorbedDamagePanel } from "./AbsorbedDamage/AbsorbedDamage";
import { createResistsPanel } from "./ResistsPanel/Resists";
import { createDispelLogPanel } from "./Dispel/DispelLog";
import { createGuildsPanel } from "./Guilds/Guilds";
import { createCompanionStatsPanel } from "./CompanionStats/CompanionStats";
import { createPlayerTimelinePanel } from "./PlayerTimeline/PlayerTimeline";
import { createPullsAndCleanupPanel } from "./PullsAndCleanup/PullsAndCleanup";
import { describeEntityFilterSides, resolveEntityScope, selectionBadge } from "./entityScope";
import { EntityScopeDetails } from "./EntityScopeDetails";
import { EntityScopeContext } from "./entityScopeContext";

const EMPTY_LINES: readonly TimelineSeriesConfig[] = [];
// TODO: Avoidance panel requires spell school data which isn't available yet
// import { createAvoidancePanel } from "./Avoidance/Avoidance";

const NO_KEYBINDS: readonly InstanceKeybind[] = [];

// Registry of all available panels
// Using `any` here to allow different result types per panel.
// Type safety is maintained within each panel definition.
const BUILTIN_PANELS = {
  damage_done: createDamageDonePanel("players"),
  vulnerability_effect: createVulnerabilityEffectPanel(),
  enemy_damage_done: createDamageDonePanel("enemies"),
  pet_damage_done: createDamageDonePanel("pets"),
  damage_done_friendly_fire: createDamageDonePanel("friendly_fire"),
  damage_taken: createDamageTakenPanel("players"),
  enemy_damage_taken: createDamageTakenPanel("enemies"),
  healing_done: createHealingDonePanel("players"),
  healing_taken: createHealingTakenPanel("players"),
  extra_attacks: createExtraAttacksPanel(),
  consumables: createConsumablesPanel(),
  consumables_ledger: createConsumablesLedgerPanel(),
  deaths: createDeathsPanel(),
  death_log: createDeathLogPanel(),
  mitigation: createMitigationPanel(),
  // TODO: Avoidance panel requires spell school data which isn't available yet
  // avoidance: createAvoidancePanel(),
  resource_regen: createResourceRegenPanel(),
  roles: createRolesPanel(),
  all_activity: AllActivityPanel,
  empty: createEmptyPanel(),
  leaderboard: createLeaderboardPanel(),
  // Class: Druid
  innervate: createInnervatePanel(),
  faerie_fire: createFaerieFirePanel(),
  // Class: Warrior
  sunder: createSunderPanel(),
  // Class: Paladin
  judgement: createJudgementPanel(),
  // Aura tracking
  aura_uptime: createAuraUptimePanel(),
  unit_auras: createUnitAurasPanel(),
  friendly_class_buffs: createFriendlyClassBuffsPanel(),
  // Debug/Analysis
  metrics: createMetricsPanel(),
  periods: PeriodsPanel,
  // Cross-panel comparison
  comparison: createComparisonPanel(),
  // Charts
  timeline: createTimelinePanel(),
  // Replay
  map: createMapPanel(),
  mini_map: createMapPanel({ mini: true }),
  raid_frames: createRaidFramesPanel(),
  activity_log: createActivityLogPanel(),
  event_log: createEventLogPanel(),
  status: createStatusPanel(),
  healer_casts: createHealerCastsPanel(),
  spell_count: createSpellCountPanel(),
  cooldown_usage: createCooldownUsagePanel(),
  // Rotations
  rotations: createRotationsPanel(),
  // Control timelines
  possession: createPossessionPanel(),
  vehicle: createVehiclePanel(),
  // Unit lookup
  unit_lookup: createUnitLookupPanel(),
  equipment: createEquipmentPanel(),
  // Dispels
  dispels_done: createDispelsDonePanel(),
  dispels_received: createDispelsReceivedPanel(),
  dispel_log: createDispelLogPanel(),
  // Interrupts
  interrupts: createInterruptsPanel(),
  interrupt_log: createInterruptLogPanel(),
  loot: createLootPanel(),
  ranking_records: createRankingRecordsPanel(),
  rating_evidence: createRatingEvidencePanel(),
  logging_metadata: createLoggingMetadataPanel(),
  raid_composition: createRaidCompositionPanel(),
  absorbed_damage: createAbsorbedDamagePanel(),
  resists: createResistsPanel(),
  guilds: createGuildsPanel(),
  companion_stats: createCompanionStatsPanel(),
  player_timeline: createPlayerTimelinePanel(),
  pulls_and_cleanup: createPullsAndCleanupPanel(),
} satisfies Record<string, PanelDefinition<any, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any

// Keep string indexing for custom-panel call sites while deriving built-in keys
// from the exact registry above.
export const PANELS: typeof BUILTIN_PANELS & Record<string, PanelDefinition<any, any>> = BUILTIN_PANELS; // eslint-disable-line @typescript-eslint/no-explicit-any

// eslint-disable-next-line react-refresh/only-export-components
export function isBuiltinPanelType(panelType: string): panelType is BuiltinPanelType {
  return Object.prototype.hasOwnProperty.call(PANELS, panelType);
}

const ASSEMBLY_ENCOUNTER_NAME = "Assembly of Iron";
const ASSEMBLY_DAMAGE_DONE_PANEL = createDamageDonePanel("players", assemblyDamageDoneProcessor);

export type BuiltinPanelType = keyof typeof BUILTIN_PANELS;
export type EventsPanelType = BuiltinPanelType | CustomPanelRef | LuaPanelRef;

const LazyCustomEventsPanel = lazy(() => import("./custom/CustomEventsPanel"));
const LazyLuaEventsPanel = lazy(() => import("./LuaPanel/LuaEventsPanel"));

/**
 * Get localStorage key for a panel's toggle state.
 * Each panel type has its own independent toggle state.
 */
function getToggleStorageKey(panelType: string): string {
  return `panel-toggle:${panelType}`;
}

function parsePanelOptionTokens(option: string | null | undefined): string[] {
  if (!option) return [];
  return option
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
}

function buildPanelOptionFromTokens(tokens: string[]): string | null {
  if (tokens.length === 0) {
    return null;
  }
  return tokens.join(",");
}

// ---------------------------------------------------------------------------
// Filter summary for tooltip
// ---------------------------------------------------------------------------

const PANEL_CLIPBOARD_KEY = "panel-clipboard";

const FILTER_TYPE_LABELS: Record<PanelFilterType, string> = {
  ability_name: "Ability Name",
  consume_effect: "Consume Effect",
  ability_id: "Ability ID",
  ability_school: "School",
  ability_hittype: "Hit Type",
  source_type: "Source",
  target_type: "Target",
  shield_caster: "Shield Caster",
  players: "Players",
  enemies: "Enemies",
  time_range: "Time Range",
  event_value: "Event Value",
  has_excluded: "Has Excluded",
  event_type: "Event Type",
};

function buildFilterGroups(filters: PanelFilter[]): PanelFilter[][] {
  const groups: PanelFilter[][] = [];
  let current: PanelFilter[] = [];
  for (let i = 0; i < filters.length; i++) {
    if (i > 0 && filters[i].combinator === "or") {
      current.push(filters[i]);
    } else {
      if (current.length) groups.push(current);
      current = [filters[i]];
    }
  }
  if (current.length) groups.push(current);
  return groups;
}

function FilterRow({ filter }: { filter: PanelFilter }) {
  const val = Array.isArray(filter.value) ? filter.value.join(", ") : filter.value;
  if (filter.type !== "has_excluded" && (!val || (Array.isArray(filter.value) && filter.value.length === 0))) return null;
  return (
    <div className="flex items-center gap-1.5 text-xs">
      {filter.negate && (
        <span className="text-red-400 font-semibold text-[10px]">NOT</span>
      )}
      <span className="text-muted-foreground">
        {FILTER_TYPE_LABELS[filter.type] ?? filter.type}{filter.type === "has_excluded" ? "" : ":"}
      </span>
      {filter.type !== "has_excluded" && <span className="font-medium truncate">{val}</span>}
    </div>
  );
}

function FilterSummaryCard({ filters }: { filters: PanelFilter[] }) {
  const active = filters.filter((f) => {
    if (f.type === "has_excluded") return true;
    const v = f.value;
    return Array.isArray(v) ? v.length > 0 : String(v).trim() !== "";
  });

  if (active.length === 0) {
    return <span className="text-muted-foreground text-xs">Custom filters active</span>;
  }

  const groups = buildFilterGroups(active);

  return (
    <div className="space-y-1.5 max-w-xs">
      <div className="font-medium text-xs border-b border-border pb-1">
        Active Filters ({active.length})
      </div>
      {groups.map((group, gi) => (
        <div key={gi}>
          {gi > 0 && (
            <div className="text-[10px] text-muted-foreground uppercase my-1">and</div>
          )}
          {group.length === 1 ? (
            <FilterRow filter={group[0]} />
          ) : (
            <div className="border-l-2 border-emerald-500/40 pl-2 space-y-0.5">
              {group.map((f, fi) => (
                <div key={fi}>
                  {fi > 0 && (
                    <span className="text-[10px] text-emerald-400 uppercase">or</span>
                  )}
                  <FilterRow filter={f} />
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      <p className="text-[10px] text-muted-foreground pt-1 border-t border-border">
        Click for menu actions
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Filter context menu (right-click)
// ---------------------------------------------------------------------------

function FilterContextMenu({
  position,
  onReset,
  onEdit,
  onClose,
  hasCustomFilters,
}: {
  position: { x: number; y: number };
  onReset: () => void;
  onEdit: () => void;
  onClose: () => void;
  hasCustomFilters: boolean;
}) {
  const portalContainer = usePortalContainer();
  const portalDocument = portalContainer?.ownerDocument;
  const portalWindow = portalDocument?.defaultView;

  useEffect(() => {
    if (!portalDocument || !portalWindow) return;
    const handler = () => onClose();
    // Defer so the opening contextmenu event doesn't immediately close the menu
    const frame = portalWindow.requestAnimationFrame(() => {
      portalDocument.addEventListener("click", handler);
      portalDocument.addEventListener("contextmenu", handler);
    });
    return () => {
      portalWindow.cancelAnimationFrame(frame);
      portalDocument.removeEventListener("click", handler);
      portalDocument.removeEventListener("contextmenu", handler);
    };
  }, [onClose, portalDocument, portalWindow]);

  if (!portalContainer) return null;

  return ReactDOM.createPortal(
    <div
      className="fixed z-50 min-w-[160px] rounded-md border bg-popover p-1 text-popover-foreground shadow-md animate-in fade-in-0 zoom-in-95"
      style={{ left: position.x, top: position.y }}
    >
      <button
        className="relative flex w-full cursor-pointer select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground"
        onClick={onEdit}
      >
        Edit filters
      </button>
      {hasCustomFilters && (
        <button
          className="relative flex w-full cursor-pointer select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground"
          onClick={onReset}
        >
          Reset filters
        </button>
      )}
    </div>,
    portalContainer,
  );
}

// ---------------------------------------------------------------------------
// Panel option token helpers for borderColor / customTitle
// ---------------------------------------------------------------------------

function extractBorderColorFromTokens(tokens: string[]): string | null {
  const token = tokens.find((t) => t.startsWith("bc:"));
  return token ? token.slice(3) : null;
}

function extractCustomTitleFromTokens(tokens: string[]): string | null {
  const token = tokens.find((t) => t.startsWith("t:"));
  return token ? token.slice(2) : null;
}

function extractGroupingFromTokens(tokens: string[]): string | null {
  const token = tokens.find((t) => t.startsWith("g:"));
  return token ? token.slice(2) : null;
}

function extractPetModeFromTokens(tokens: string[]): string | null {
  const token = tokens.find((t) => t.startsWith("p:"));
  return token ? token.slice(2) : null;
}

function buildTokensWithMeta(
  baseTokens: string[],
  borderColor: string | null,
  customTitle: string | null,
  grouping: string | null,
  petMode: string | null,
): string[] {
  const filtered = baseTokens.filter((t) => !t.startsWith("bc:") && !t.startsWith("t:") && !t.startsWith("g:") && !t.startsWith("p:"));
  if (borderColor) filtered.push(`bc:${borderColor}`);
  if (customTitle) filtered.push(`t:${customTitle}`);
  if (grouping) filtered.push(`g:${grouping}`);
  if (petMode) filtered.push(`p:${petMode}`);
  return filtered;
}

export interface EventsPanelProps {
  panelType: EventsPanelType;
  onPanelTypeChange: (type: EventsPanelType) => void;
  durationMs: number;
  context: PanelContext;
  /** Unique index for timing tracking (0-3 for 4 panels) */
  panelIndex: number;
  /** Stable layout item ID (e.g. "panel-1") */
  panelId?: string;
  /** Callback when user clicks the explainer button (? icon) */
  onExplainerClick?: (panelType: EventsPanelType, panelOption?: string | null) => void;
  /** Whether to show helpful hints (explainer button). Defaults to true. */
  showHints?: boolean;
  /** Panel-specific option (e.g., selected aura name) */
  panelOption?: string | null;
  /** Callback to update panel option */
  onPanelOptionChange?: (option: string | null) => void;
  /** Filters to seed when a shared layout is imported. Bumping the version re-applies. */
  seedFilters?: PanelFilter[];
  /** Incremented each time seedFilters should be (re-)applied. */
  seedFiltersVersion?: number;
  /** Called when user-defined filters change (for persistence in shared layouts) */
  onFiltersChange?: (filters: PanelFilter[]) => void;
}

function BuiltinEventsPanel({
  panelType,
  onPanelTypeChange,
  durationMs,
  context,
  panelIndex,
  panelId,
  onExplainerClick,
  showHints = true,
  panelOption,
  onPanelOptionChange,
  seedFilters,
  seedFiltersVersion,
  onFiltersChange,
}: EventsPanelProps) {
  const isMobile = useIsMobile();
  const inheritedPortalContainer = usePortalContainer();
  const assemblyEncounterIds = useMemo(
    () => context.instance.encounters
      .filter((encounter) => encounter.name === ASSEMBLY_ENCOUNTER_NAME)
      .map((encounter) => encounter.id),
    [context.instance.encounters],
  );
  // Ulduar uses the Assembly-aware processor behind the ordinary Damage Done UI.
  // The panel type remains stable, so switching replay on or off does not remount it.
  const rawPanel = panelType === "damage_done" && assemblyEncounterIds.length > 0
    ? ASSEMBLY_DAMAGE_DONE_PANEL
    // Fall back to the empty panel for types that no longer exist (e.g. a
    // saved layout or share link referencing a removed panel).
    : PANELS[panelType] ?? PANELS.empty;

  // Inject a default time_range controller filter for all panels that support filtering,
  // unless the panel already defines its own time_range default.
  const panel = useMemo(() => {
    if (!rawPanel.supportsFiltering) return rawPanel;
    const existing = rawPanel.defaultFilters ?? [];
    if (existing.some((f) => f.type === "time_range")) return rawPanel;
    return {
      ...rawPanel,
      defaultFilters: [...existing],
    };
  }, [rawPanel]);
  useRegisterInstanceKeybinds(
    `panel:${panelId ?? panelIndex}`,
    panel.label,
    panel.keybinds === "dynamic" ? NO_KEYBINDS : panel.keybinds,
  );
  const panelAvailable = hasRequiredPanelCapabilities(
    panel,
    context.instance.capabilities ?? [],
  );

  // Determine checkbox label first (needed for storage key)
  const checkboxLabel = panel.checkboxLabel || "Per second";
  const showCheckbox = panel.supportsPerSecond || panel.checkboxLabel;
  const perSecondToggle = Boolean(panel.supportsPerSecond);

  // "Per second" toggles stay local-only by design.
  const [perSecondChecked, setPerSecondChecked] = useLocalStorage(
    getToggleStorageKey(panelType),
    false,
  );

  // Custom checkbox panels (e.g. Sunder "Show targets") serialize checkbox state in panelOption.
  const customToggleTokens = useMemo(() => parsePanelOptionTokens(panelOption), [panelOption]);
  const checkboxChecked = perSecondToggle
    ? perSecondChecked
    : customToggleTokens.includes("cb");

  const setCheckboxChecked = useCallback((checked: boolean) => {
    if (perSecondToggle) {
      setPerSecondChecked(checked);
      return;
    }

    if (!onPanelOptionChange) {
      return;
    }

    const nextTokens = customToggleTokens.filter((token) => token !== "cb");
    if (checked) {
      nextTokens.unshift("cb");
    }

    onPanelOptionChange(buildPanelOptionFromTokens(nextTokens));
  }, [customToggleTokens, onPanelOptionChange, perSecondToggle, setPerSecondChecked]);
  
  // Panel-scoped context for processor/render options (e.g., vulnerability school mask).
  const [panelContext, setPanelContext] = useState<Record<string, unknown> | null>(null);
  const [panelContextVersion, setPanelContextVersion] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [openedCardBackPanelType, setOpenedCardBackPanelType] = useState<string | null>(null);
  const hasOpenedCardBack = openedCardBackPanelType === panelType;
  // Panels portal their own controls into the title row (PanelRenderProps.headerSlot).
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);
  const [filterContextMenu, setFilterContextMenu] = useState<{ x: number; y: number } | null>(null);
  // Buffer filter edits while the card is flipped; apply on flip-back.
  const [pendingFilters, setPendingFilters] = useState<PanelFilter[] | null>(null);

  const customFilters = useMemo(() => (panelContext?.filters as PanelFilter[] | undefined) ?? null, [panelContext]);
  const syncMode = useSyncModeContextOptional();
  const timeRange = useTimeRangeContextOptional();
  const isSyncActive = syncMode?.enabled === true;
  // Applied filters keep working during Sync (full-data panels still run them in
  // the worker); only editing is paused while playback drives the panels.
  const filteringSupported = panel.supportsFiltering === true && !isSyncActive;
  const fixedFilters = useMemo(() => panel.fixedFilters ?? [], [panel.fixedFilters]);
  const userFilters = useMemo(() => customFilters ?? [], [customFilters]);

  const hasCustomFilters = filteringSupported && customFilters !== null &&
    JSON.stringify(customFilters) !== JSON.stringify(panel.defaultFilters ?? []);

  // Border color, custom title, grouping, and pet mode derived from panelOption tokens.
  // When no explicit token is set, fall back to the panel's first grouping/pet option
  // so the processor default matches the UI default.
  const borderColor = useMemo(() => extractBorderColorFromTokens(customToggleTokens), [customToggleTokens]);
  const customTitle = useMemo(() => extractCustomTitleFromTokens(customToggleTokens), [customToggleTokens]);
  const grouping = useMemo(() => extractGroupingFromTokens(customToggleTokens) ?? panel.groupingOptions?.[0]?.value ?? null, [customToggleTokens, panel.groupingOptions]);
  const petMode = useMemo(() => extractPetModeFromTokens(customToggleTokens) ?? panel.petOptions?.[0]?.value ?? null, [customToggleTokens, panel.petOptions]);

  const setBorderColor = useCallback((color: string | null) => {
    if (!onPanelOptionChange) return;
    const tokens = buildTokensWithMeta(customToggleTokens, color, customTitle, grouping, petMode);
    onPanelOptionChange(buildPanelOptionFromTokens(tokens));
  }, [customToggleTokens, customTitle, grouping, petMode, onPanelOptionChange]);

  const setCustomTitle = useCallback((title: string | null) => {
    if (!onPanelOptionChange) return;
    const tokens = buildTokensWithMeta(customToggleTokens, borderColor, title, grouping, petMode);
    onPanelOptionChange(buildPanelOptionFromTokens(tokens));
  }, [customToggleTokens, borderColor, grouping, petMode, onPanelOptionChange]);

  const setGrouping = useCallback((g: string | null) => {
    if (!onPanelOptionChange) return;
    const tokens = buildTokensWithMeta(customToggleTokens, borderColor, customTitle, g, petMode);
    onPanelOptionChange(buildPanelOptionFromTokens(tokens));
  }, [customToggleTokens, borderColor, customTitle, petMode, onPanelOptionChange]);

  const setPetMode = useCallback((p: string | null) => {
    if (!onPanelOptionChange) return;
    const tokens = buildTokensWithMeta(customToggleTokens, borderColor, customTitle, grouping, p);
    onPanelOptionChange(buildPanelOptionFromTokens(tokens));
  }, [customToggleTokens, borderColor, customTitle, grouping, onPanelOptionChange]);

  // Effective panelOption with grouping/pet defaults injected so the processor
  // sees the same defaults as the UI (first option in groupingOptions/petOptions).
  const effectivePanelOption = useMemo(() => {
    const tokens = [...customToggleTokens];
    if (grouping && !tokens.some((t) => t.startsWith("g:"))) tokens.push(`g:${grouping}`);
    if (petMode && !tokens.some((t) => t.startsWith("p:"))) tokens.push(`p:${petMode}`);
    return buildPanelOptionFromTokens(tokens);
  }, [customToggleTokens, grouping, petMode]);

  // Aggregation only sees tokens that can change processing. Render-only
  // tokens (declared per panel, e.g. a selected-player token) are stripped so
  // flipping them reuses the cached worker result instead of re-processing.
  const aggregationPanelOption = useMemo(() => {
    const renderOnly = panel.renderOnlyOptionTokens;
    if (!renderOnly || renderOnly.length === 0) return effectivePanelOption;
    const tokens = parsePanelOptionTokens(effectivePanelOption).filter(
      (token) => !renderOnly.some((entry) => entry.endsWith(":") ? token.startsWith(entry) : token === entry),
    );
    return buildPanelOptionFromTokens(tokens);
  }, [effectivePanelOption, panel.renderOnlyOptionTokens]);

  // -- ChartDataRegistry: register/unregister for cross-panel comparison ------
  const { register: chartRegister, unregister: chartUnregister } = useChartDataActions();

  const effectivePanelId = panelId ?? `panel-${panelIndex}`;

  const [panelPopup, setPanelPopup] = useState<PanelPopup | null>(null);
  const panelPopupRef = useRef<PanelPopup | null>(null);
  const popupTitle = `${customTitle || panel.label} — Chronicle`;

  const dockPanel = useCallback(() => {
    const popup = panelPopupRef.current;
    panelPopupRef.current = null;
    setPanelPopup(null);
    if (popup && !popup.window.closed) {
      popup.window.close();
    }
  }, []);

  const popOutPanel = useCallback(() => {
    const existing = panelPopupRef.current;
    if (existing && !existing.window.closed) {
      existing.window.focus();
      return;
    }

    const ownerWindow = inheritedPortalContainer?.ownerDocument.defaultView ?? window;
    const popup = openPanelPopup(ownerWindow, effectivePanelId, popupTitle);
    if (!popup) {
      toast.error("The panel popup was blocked. Allow popups for Chronicle and try again.");
      return;
    }

    panelPopupRef.current = popup;
    setPanelPopup(popup);
    popup.window.focus();
  }, [effectivePanelId, inheritedPortalContainer, popupTitle]);

  useEffect(() => {
    if (!panelPopup) return;

    const popupWindow = panelPopup.window;
    const handlePopupClose = () => {
      if (panelPopupRef.current?.window === popupWindow) {
        panelPopupRef.current = null;
        setPanelPopup(null);
      }
    };
    const syncAppearance = () => {
      if (!popupWindow.closed) {
        syncPopupAppearance(document, popupWindow.document);
        popupWindow.document.title = popupTitle;
      }
    };

    syncAppearance();
    popupWindow.addEventListener("beforeunload", handlePopupClose);
    const appearanceObserver = new MutationObserver(syncAppearance);
    appearanceObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "style"],
    });
    appearanceObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => {
      popupWindow.removeEventListener("beforeunload", handlePopupClose);
      appearanceObserver.disconnect();
    };
  }, [panelPopup, popupTitle]);

  useEffect(() => () => {
    const popup = panelPopupRef.current;
    panelPopupRef.current = null;
    if (popup && !popup.window.closed) {
      popup.window.close();
    }
  }, []);

  const registerChartData = useCallback(
    (data: PlayerMetricChartData[]) => {
      chartRegister({
        panelId: effectivePanelId,
        panelIndex,
        panelType: panelType as EventsPanelType,
        label: customTitle || panel.label,
        borderColor,
        data,
      });
    },
    [chartRegister, effectivePanelId, panelIndex, panelType, customTitle, panel.label, borderColor],
  );

  // Unregister when panel unmounts or panel type changes
  useEffect(() => {
    return () => {
      chartUnregister(effectivePanelId);
    };
  }, [chartUnregister, effectivePanelId, panelType]);

  const setPanelContextWithKey = useCallback((nextContext: Record<string, unknown> | null) => {
    setPanelContext(nextContext);
    setPanelContextVersion((version) => version + 1);
  }, []);

  const applyFilters = useCallback((filters: PanelFilter[]) => {
    setPanelContext((previous) => {
      const base = previous ?? {};
      if (filters.length === 0) {
        const rest = { ...base };
        delete rest.filters;
        return Object.keys(rest).length > 0 ? rest : null;
      }
      return { ...base, filters };
    });
    setPanelContextVersion((version) => version + 1);
    onFiltersChange?.(filters);
  }, [onFiltersChange]);

  const setFilters = useCallback((filters: PanelFilter[]) => {
    // Buffer edits while the filter editor is open; applied on flip-back.
    setPendingFilters(filters);
    // Eagerly notify parent so layout save always has the latest filters,
    // even while the card is still flipped.
    onFiltersChange?.(filters);
  }, [onFiltersChange]);

  const resetFilters = useCallback(() => {
    const defaults = panel.defaultFilters ?? [];
    applyFilters(defaults);
    setPendingFilters(null);
    setBorderColor(null);
    setCustomTitle(null);
  }, [applyFilters, panel.defaultFilters, setBorderColor, setCustomTitle]);

  // Panel copy/paste via sessionStorage

  const handleCopyPanel = useCallback(() => {
    const data = {
      panelType,
      panelOption: panelOption ?? null,
      filters: userFilters,
    };
    const json = JSON.stringify(data);
    navigator.clipboard.writeText(json).then(() => {
      toast.success("Panel copied to clipboard");
    }).catch(() => {
      // Fallback to sessionStorage if clipboard access is denied
      sessionStorage.setItem(PANEL_CLIPBOARD_KEY, json);
    });
  }, [panelType, panelOption, userFilters]);

  const handlePastePanel = useCallback(async () => {
    let raw: string | null = null;
    try {
      raw = await navigator.clipboard.readText();
    } catch {
      // Fallback to sessionStorage if clipboard access is denied
      raw = sessionStorage.getItem(PANEL_CLIPBOARD_KEY);
    }
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as {
        panelType: EventsPanelType;
        panelOption: string | null;
        filters: PanelFilter[];
      };
      if (!parsed.panelType || (!(parsed.panelType in PANELS) && !isCustomPanelRef(parsed.panelType) && !isLuaPanelRef(parsed.panelType))) return;
      onPanelTypeChange(parsed.panelType);
      onPanelOptionChange?.(parsed.panelOption);
      if (parsed.filters && parsed.filters.length > 0) {
        applyFilters(parsed.filters);
      } else {
        applyFilters(isCustomPanelRef(parsed.panelType) || isLuaPanelRef(parsed.panelType) ? [] : (PANELS[parsed.panelType].defaultFilters ?? []));
      }
      setPendingFilters(null);
    } catch {
      // Ignore malformed clipboard data
    }
  }, [onPanelTypeChange, onPanelOptionChange, applyFilters]);

  const flipCard = useCallback(() => {
    if (flipped) {
      // Flipping back — apply buffered filters (only for standard panels;
      // panels with renderCardBack manage their own panelContext updates)
      if (!panel.renderCardBack && pendingFilters !== null) {
        applyFilters(pendingFilters);
        setPendingFilters(null);
      }
    } else {
      // Flipping open — mount the settings face and seed the filter buffer.
      setOpenedCardBackPanelType(panelType);
      if (!panel.renderCardBack) {
        setPendingFilters(userFilters);
      }
    }
    setFlipped(!flipped);
  }, [flipped, pendingFilters, applyFilters, userFilters, panel.renderCardBack, panelType]);

  const closeFilterEditor = useCallback(() => {
    if (!panel.renderCardBack && pendingFilters !== null) {
      applyFilters(pendingFilters);
      setPendingFilters(null);
    }
    setFlipped(false);
  }, [pendingFilters, applyFilters, panel.renderCardBack]);

  const onPanelMouseDown = useCallback((event: MouseEvent<HTMLDivElement>) => {
    if (event.shiftKey && event.button === 0 && !isSyncActive && !panel.disableCardFlip) {
      event.preventDefault();
      flipCard();
    }
  }, [isSyncActive, panel.disableCardFlip, flipCard]);

  // Reset panel context when panel type changes to avoid leaking options across panel types.
  // Seed default filters if the panel defines them.
  useEffect(() => {
    const defaults = panel.defaultFilters;
    if (defaults && defaults.length > 0) {
      setPanelContext({ filters: defaults });
    } else {
      // Allow panels with hydrateContext to restore their own context from panelOption
      const hydrated = panel.hydrateContext && panelOption ? panel.hydrateContext(panelOption) : null;
      setPanelContext(hydrated);
    }
    setPanelContextVersion((version) => version + 1);
    setFlipped(false);
    setOpenedCardBackPanelType(null);
    setPendingFilters(null);
    // NOTE: We intentionally do NOT call onFiltersChange here. The parent owns
    // panelFiltersByID and sets default filters itself when the panel type changes.
    // Calling onFiltersChange from this effect would clobber saved filters that
    // the parent loaded from a layout book / shared view.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only reset on panelType change
  }, [panelType]);

  // Seed filters from shared layout / layout book. Only re-applies when the
  // parent bumps seedFiltersVersion (import / cast), NOT on every reference change.
  // Also re-hydrates panel context from panelOption (e.g. timeline series config).
  const appliedSeedVersion = useRef(-1);
  useEffect(() => {
    if (seedFiltersVersion == null || seedFiltersVersion === appliedSeedVersion.current) return;
    appliedSeedVersion.current = seedFiltersVersion;
    if (seedFilters && seedFilters.length > 0) {
      setPanelContext((prev) => ({ ...(prev ?? {}), filters: seedFilters }));
      setPanelContextVersion((v) => v + 1);
    }
    // Re-hydrate context from panelOption (e.g. preset layout changing timeline series)
    if (panel.hydrateContext && panelOption) {
      const hydrated = panel.hydrateContext(panelOption);
      if (hydrated) {
        setPanelContext((prev) => ({ ...(prev ?? {}), ...hydrated }));
        setPanelContextVersion((v) => v + 1);
      }
    }
  }, [seedFiltersVersion, seedFilters, panel, panelOption]);

  // Only show explainer button on desktop, if hints are enabled, and if panel has an explainer
  const showExplainerButton = showHints && !isMobile && hasExplainer(panelType) && onExplainerClick;

  const lineChartLink = useContext(LineChartLinkContext);
  // The Event Log lists the events behind the layout's visible line chart lines.
  const eventLogLines = useMemo(
    () => (panel.id === eventLogProcessor.id ? lineChartLink?.visibleLines ?? EMPTY_LINES : null),
    [panel.id, lineChartLink],
  );
  const eventLogLinesKey = eventLogLines ? JSON.stringify(eventLogLines.map(({ id, stream, filters }) => [id, stream, filters])) : "";
  const ranked = useMemo(() => panelType === "damage_done" && customToggleTokens.includes(EXCLUDE_UNRANKED_DAMAGE_OPTION)
    ? rankedSelection(context.instance.encounters, context.selectedEncounterIds)
    : null, [panelType, customToggleTokens, context.instance.encounters, context.selectedEncounterIds]);
  const aggregationPanelContext = useMemo(() => {
    if (eventLogLines) return { ...(panelContext ?? {}), lineSeries: eventLogLines };
    const damageContext = ranked ? { ...panelContext, rankingWindows: ranked.windows } : panelContext;
    if (panel.id !== assemblyDamageDoneProcessor.id) return damageContext;
    return {
      ...(damageContext ?? {}),
      assemblyEncounterIds,
      assemblyStaticMode: !isSyncActive,
    };
  }, [assemblyEncounterIds, isSyncActive, panel.id, panelContext, eventLogLines, ranked]);
  const aggregationPanelContextKey = panel.id === assemblyDamageDoneProcessor.id
    ? `${panelContextVersion}:${isSyncActive ? "replay" : "static"}`
    : eventLogLines ? `${panelContextVersion}:${eventLogLinesKey}` : panelContextVersion;

  // Only run aggregation if panel doesn't manage its own
  const {
    loading,
    processing,
    error,
    result,
    totalEvents,
    processingTimeMs,
    panelContextKey: aggregationContextKey,
  } = usePanelAggregation({
    panel,
    context,
    panelOption: aggregationPanelOption,
    panelContext: aggregationPanelContext,
    panelContextKey: aggregationPanelContextKey,
    panelIndex,
    enabled: panelAvailable && !panel.selfManagesAggregation,
  });
  
  // Report timing when panel finishes loading
  // For self-managed panels, we can't track timing this way (they manage their own)
  const isDone = panel.selfManagesAggregation || processingTimeMs !== null;
  usePanelTiming(`panel-${panelIndex}`, isDone);

  const appliedFilters = useMemo(() => [...fixedFilters, ...userFilters], [fixedFilters, userFilters]);
  const entityScope = useMemo(() => resolveEntityScope(context), [context]);
  const panelSelectionBadge = selectionBadge(appliedFilters, entityScope);

  // Alt+click a row → add that unit as a line on the layout's line chart.
  const lineChartRow = panel.lineChartRow;
  const units = context.instance.units;
  const lineChartActions = useMemo<EntityActionProvider | null>(() => {
    if (!lineChartLink || !lineChartRow) return null;
    return (entity) => {
      if (entity.kind !== "character") return [];
      const id = rowSeriesId(panelType, entity.guid);
      const onChart = lineChartLink.seriesIds.has(id);
      return [{
        id: "line-chart",
        label: onChart ? "Remove from line chart" : "Add to line chart",
        icon: onChart ? X : TrendingUp,
        tone: onChart ? "danger" as const : undefined,
        onSelect: () => lineChartLink.toggle(buildRowSeries({
          id,
          name: `${entity.name} ${panel.label}`,
          spec: lineChartRow,
          panelFilters: appliedFilters,
          guids: unitWithPets(entity.guid, units),
          className: entity.className,
          usedColors: lineChartLink.usedColors,
        })),
      }];
    };
  }, [lineChartLink, lineChartRow, units, panelType, panel.label, appliedFilters]);

  const effectiveDurationMs = useMemo(() => {
    // Full-data panels aggregate the whole encounter even during Sync.
    const elapsedMs = syncMode?.enabled && panel.syncDataMode !== "full" && syncMode.currentTimestamp && syncMode.encounterBounds
      ? syncMode.currentTimestamp.getTime() - syncMode.encounterBounds.start.getTime()
      : undefined;
    return getTimeRangeDurationMs(
      [...fixedFilters, ...userFilters],
      timeRange,
      durationMs,
      ranked?.intervals,
      elapsedMs,
    ) ?? (elapsedMs == null ? durationMs : Math.max(elapsedMs, 1));
  }, [
    durationMs,
    ranked,
    fixedFilters,
    panel.syncDataMode,
    syncMode?.enabled,
    syncMode?.currentTimestamp,
    syncMode?.encounterBounds,
    timeRange,
    userFilters,
  ]);

  // Full-bleed panels (the mini map) float their title row over the content, shown on hover.
  const hoverHeader = panel.hoverHeader?.(effectivePanelOption) ?? false;

  const renderedPanel = (
      <PanelCard
        flipped={flipped}
        onMouseDown={onPanelMouseDown}
        underConstruction={panel.underConstruction}
        borderColor={borderColor}
        bleed={hoverHeader || panel.contentBleed}
        contentHeight={panel.heightMode === "content"}
        front={(
          <>
            {/* hoverHeader: a thin strip along the top edge reveals the title row; once shown it
                stays while the cursor is on it. Hidden, it lets clicks through to the content. */}
            {hoverHeader && <div aria-hidden className="peer/header-trigger absolute inset-x-0 top-0 z-50 h-3" />}
            {!panel.hideHeader && <div
              data-hover-header={hoverHeader || undefined}
              className={cn(
                "flex items-center justify-between",
                hoverHeader
                  ? "pointer-events-none absolute inset-x-0 top-0 z-50 bg-[linear-gradient(to_bottom,rgb(0_0_0/0.92)_0%,rgb(0_0_0/0.92)_70%,transparent_100%)] px-3 pb-4 pt-2 opacity-0 transition-opacity hover:pointer-events-auto hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 peer-hover/header-trigger:pointer-events-auto peer-hover/header-trigger:opacity-100"
                  : "mb-1",
              )}
            >
              <h3 className="text-sm font-medium flex items-center gap-2">
                {customTitle ? (
                  <>
                    <span className="truncate max-w-[160px]">{customTitle}</span>
                    <span className="text-xs text-muted-foreground shrink-0">
                      <PanelSelector
                        value={panelType}
                        onChange={onPanelTypeChange}
                      />
                    </span>
                  </>
                ) : (
                  <PanelSelector
                    value={panelType}
                    onChange={onPanelTypeChange}
                  />
                )}
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <span className="text-muted-foreground hover:text-foreground cursor-pointer">
                      <EllipsisVertical className="h-3.5 w-3.5" />
                    </span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="min-w-[120px]">
                    <DropdownMenuItem onClick={handleCopyPanel}>
                      <Copy className="h-3.5 w-3.5 mr-2" />
                      Copy
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={handlePastePanel}>
                      <ClipboardPaste className="h-3.5 w-3.5 mr-2" />
                      Paste
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={panelPopup ? dockPanel : popOutPanel}
                      disabled={isMobile}
                    >
                      {panelPopup ? (
                        <Undo2 className="h-3.5 w-3.5 mr-2" />
                      ) : (
                        <ExternalLink className="h-3.5 w-3.5 mr-2" />
                      )}
                      {panelPopup ? "Dock panel" : "Pop out"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                {!panel.disableCardFlip && <HintTooltip delayDuration={panelSelectionBadge ? 120 : undefined}>
                  <TooltipTrigger asChild>
                    <span
                      className={cn(
                        "relative cursor-pointer",
                        hasCustomFilters ? "text-emerald-500" : panelSelectionBadge ? "text-sky-400" : "text-muted-foreground",
                      )}
                      onClick={(e) => {
                        setFilterContextMenu({ x: e.clientX, y: e.clientY });
                      }}
                      data-lesson-target="filters"
                      data-selection-scope={panelSelectionBadge ?? undefined}
                    >
                      <Filter className="h-3.5 w-3.5" />
                      {hasCustomFilters && panelSelectionBadge && (
                        <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-sky-400 ring-1 ring-card" />
                      )}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="top" hideArrow className="max-w-80 p-3 bg-card text-card-foreground border border-border">
                    {panelSelectionBadge && (
                      <EntityScopeDetails
                        label={`${customTitle || panel.label} · ${panelSelectionBadge}`}
                        sides={describeEntityFilterSides(appliedFilters, entityScope)}
                        follows
                      />
                    )}
                    {hasCustomFilters ? (
                      <div className={panelSelectionBadge ? "mt-2 border-t border-border pt-2" : undefined}>
                        <FilterSummaryCard filters={customFilters ?? []} />
                      </div>
                    ) : !panelSelectionBadge && (
                      <span className="text-xs text-muted-foreground">No custom filters</span>
                    )}
                  </TooltipContent>
                </HintTooltip>}
                {!panel.disableCardFlip && filterContextMenu && (
                  <FilterContextMenu
                    position={filterContextMenu}
                    onReset={() => { resetFilters(); setFilterContextMenu(null); }}
                    onEdit={() => { flipCard(); setFilterContextMenu(null); }}
                    onClose={() => setFilterContextMenu(null)}
                    hasCustomFilters={hasCustomFilters}
                  />
                )}
                {showExplainerButton && (
                  <HintTooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                        onClick={() => onExplainerClick(panelType, panelOption)}
                        data-help-panel-explainer
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                        <span className="sr-only">Learn about this panel</span>
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top">Learn about this panel</TooltipContent>
                  </HintTooltip>
                )}
                {panel.underConstruction && (
                  <HintTooltip>
                    <TooltipTrigger asChild>
                      <span className="text-yellow-500 cursor-help">
                        <Construction className="h-3.5 w-3.5" />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="max-w-[250px]">
                      <p className="text-xs">
                        This panel is under construction. Accuracy is not guaranteed and it may look different in the future. Ask in Discord for limitations.
                      </p>
                    </TooltipContent>
                  </HintTooltip>
                )}
              </h3>
              <div ref={setHeaderSlot} className="flex min-w-0 flex-1 items-center justify-end" />
              {showCheckbox && (
                <label
                  className="flex items-center gap-1.5 cursor-pointer text-xs text-muted-foreground hover:text-foreground pr-2"
                  data-per-second-toggle
                  data-help-per-second-toggle
                  data-lesson-target={perSecondToggle ? "total-vs-dps" : undefined}
                >
                  {checkboxLabel}
                  <Switch
                    size="sm"
                    checked={checkboxChecked}
                    onCheckedChange={setCheckboxChecked}
                  />
                </label>
              )}
            </div>}

            <div className={cn(panel.heightMode !== "content" && "flex-1 min-h-0")}>
              {wrapLineChartActions(lineChartActions, panel.render({
                result,
                totalEvents,
                processingTimeMs,
                durationMs: effectiveDurationMs,
                perSecond: checkboxChecked,
                checkboxChecked,
                loading,
                processing,
                error,
                context,
                panelOption: effectivePanelOption,
                setPanelOption: onPanelOptionChange,
                panelContext,
                panelContextVersion: `${panelContextVersion}|${aggregationContextKey}`,
                setPanelContext: setPanelContextWithKey,
                panelIndex,
                panelId: effectivePanelId,
                registerChartData,
                hasCustomFilters,
                flipCard,
                headerSlot,
              }))}
            </div>
          </>
        )}
        mountBack={hasOpenedCardBack}
        back={!hasOpenedCardBack || panel.disableCardFlip ? null : panel.renderCardBack
          ? panel.renderCardBack({
              panelContext,
              setPanelContext: setPanelContextWithKey,
              onClose: closeFilterEditor,
              onReset: resetFilters,
              panelLabel: panel.label,
              panelIcon: panel.icon,
              borderColor,
              onBorderColorChange: onPanelOptionChange ? setBorderColor : undefined,
              customTitle,
              onCustomTitleChange: onPanelOptionChange ? setCustomTitle : undefined,
              panelOption: effectivePanelOption,
              setPanelOption: onPanelOptionChange ?? undefined,
            })
          : (
          <PanelFilterEditor
            panelLabel={panel.label}
            panelIcon={panel.icon}
            fixedFilters={fixedFilters}
            filters={pendingFilters ?? userFilters}
            onChange={setFilters}
            onReset={resetFilters}
            onClose={closeFilterEditor}
            filteringSupported={filteringSupported}
            borderColor={borderColor}
            onBorderColorChange={onPanelOptionChange ? setBorderColor : undefined}
            customTitle={customTitle}
            onCustomTitleChange={onPanelOptionChange ? setCustomTitle : undefined}
            groupingOptions={panel.groupingOptions}
            grouping={grouping}
            onGroupingChange={onPanelOptionChange ? setGrouping : undefined}
            petOptions={panel.petOptions}
            petMode={petMode}
            onPetModeChange={onPanelOptionChange ? setPetMode : undefined}
          />
        )}
      />
  );

  const panelPortalContainer = panelPopup?.container ?? inheritedPortalContainer;

  return (
    <PortalContainerProvider container={panelPortalContainer}>
      <EntityScopeContext.Provider value={entityScope}>
      <BreakoutHoverProvider>
        {panelPopup ? (
        <>
          <Card className="h-full mb-0 p-4 flex items-center justify-center text-center gap-3">
            <ExternalLink className="h-6 w-6 text-muted-foreground" />
            <div>
              <p className="text-sm font-medium">{customTitle || panel.label} is popped out</p>
              <p className="text-xs text-muted-foreground mt-1">
                It remains synced with this window.
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => panelPopup.window.focus()}>
                Focus window
              </Button>
              <Button size="sm" onClick={dockPanel}>
                <Undo2 className="h-3.5 w-3.5 mr-1.5" />
                Dock panel
              </Button>
            </div>
          </Card>
          {ReactDOM.createPortal(
            <div className="h-full bg-background text-foreground p-2">
              {renderedPanel}
            </div>,
            panelPopup.container,
          )}
        </>
        ) : renderedPanel}
      </BreakoutHoverProvider>
      </EntityScopeContext.Provider>
    </PortalContainerProvider>
  );
}

export function EventsPanel(props: EventsPanelProps) {
  if (isLuaPanelRef(props.panelType)) {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("safe") === "1") {
      return <Card className="h-full p-4 text-sm text-muted-foreground">Addons are disabled by ?safe=1.</Card>;
    }
    return <Suspense fallback={<Card className="h-full p-4">Loading addon...</Card>}><LazyLuaEventsPanel {...props} /></Suspense>;
  }
  if (isCustomPanelRef(props.panelType)) {
    return (
      <Suspense fallback={<Card className="h-full p-4 text-sm text-muted-foreground">Loading developer panel runtime...</Card>}>
        <LazyCustomEventsPanel {...props} />
      </Suspense>
    );
  }
  return <BuiltinEventsPanel {...props} />;
}

function wrapLineChartActions(actions: EntityActionProvider | null, content: React.ReactNode): React.ReactNode {
  return actions ? <EntityActionScope actions={actions}>{content}</EntityActionScope> : content;
}
