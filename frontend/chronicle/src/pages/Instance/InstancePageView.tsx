import { EncounterVariantMark } from "@/components/EncounterDifficulty/EncounterVariant";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo, useEffect, useCallback, useRef, useDeferredValue, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useSearchParams, Link } from "react-router-dom";
import { useSession, useCreateShare, fetchInstanceSpeedrun, fetchSharedView, toastError, type UserPanelLayout } from "@/api/queries";
import { buildUIUsagePayload, createPanelChoiceBatcher, reportUIUsage, uiUsageSignature } from "@/api/uiUsage";
import { Skull, Check, CheckCircle, AlertTriangle, ChevronDown, ChevronRight, Clock, PanelLeftClose, PanelLeft, Users, Crown, List, FolderTree, LayoutPanelTop, X, HelpCircle, Copy, Share2, BookOpen, ExternalLink, Hourglass, ClockArrowUp, ClockArrowDown, RotateCcw, Maximize2, Minimize2, LockKeyhole, Pencil, LayoutDashboard, Search, UserCheck, UserMinus, LayoutGrid, Swords, Shield, HeartPulse, Sparkles, Ban, ChartGantt, FlaskConical, Gem, ChartColumn, Map as MapIcon, type LucideIcon } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { toast } from "sonner";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useHelpfulHints } from "@/hooks/useHelpfulHints";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useInstanceDefaultsCache } from "@/hooks/useInstanceDefaultsCache";
import { useConfirmLinkNavigation } from "@/hooks/useConfirmLinkNavigation";
import { type LayoutType, type PanelType } from "@/hooks/useUrlState";
import { useTimeRangeContextOptional } from "./TimeRangeContext";
import { setActionBarAdSuppression, shouldSuppressMobileAdForActionBar } from "./actionBarAdSuppression";
import type { GridEditorItem } from "@/components/layout/GridLayoutEditor";
import { buildLayoutSections, type LayoutSection } from "@/components/layout/layoutGroups";
import type { ActivityPeriod, InstancePlayer } from "@/api/typesGenerated";
import { PeriodMomentDisplay } from "@/components/PeriodMomentDisplay";
import { Card } from "@/components/ui/Card/Card";
import { PortalContainerProvider } from "@/components/ui/PortalContainerContext";
import { Checkbox } from "@/components/ui/Checkbox/Checkbox";
import { Button } from "@/components/ui/button";
import { FloatingActionButton } from "@/components/ui/FloatingActionButton";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/Collapsible/Collapsible";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Tooltip, TooltipTrigger, TooltipContent, HintTooltip } from "@/components/ui/Tooltip/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu/DropdownMenu";
import { cn } from "@/lib/utils";
import { entityAttributes, type EntityRef } from "@/components/EntityMenu/entity";
import { EntityActionScope, type EntityAction, type EntityActionProvider } from "@/components/EntityMenu/EntityMenu";
import { PlayerRoleShortcuts } from "./PlayerRoleShortcuts";
import { pullDurationMs } from "./encounterKillTimes";
import { getArmoryUrl, instanceEntityAttributes, instanceGuildEntity } from "@/components/ui/PlayerMetricChart/instanceEntity";
import { SeamlessLayoutContext } from "./EventsPanels/SeamlessLayoutContext";
import { LineChartLinkProvider } from "./EventsPanels/LineChartLinkProvider";
import { useFocusMode } from "@/hooks/useFocusMode";
import type { Instance, Encounter, EnemyUnit } from "./InstancePage";
import { EncounterPhaseStrip } from "./EncounterPhaseStrip";
import { groupTrashEncounters, type TrashGroup } from "./trashGroups";
import {
  activePhaseForTimeRange,
  formatDurationMs,
  phaseTimeRangeSelection,
  phaseWidthPercent,
  rangeStartPercent,
  rankingWindowActiveForTimeRange,
  type EncounterOffsetRange,
} from "./phaseTimeRange";
import { EventsPanel, type EventsPanelType, type PanelContext, type EntitySelection } from "./EventsPanels";
import type { PanelFilter } from "./EventsPanels/processors/filters";
import { listSelectableCustomPanels, useCustomPanelRegistry } from "./EventsPanels/custom/pluginRegistry";
import { isLuaPanelRef, luaPanelRef, useLuaPanelCatalog } from "./EventsPanels/LuaPanel/luaPanelRegistry";
import { canonicalizeCustomPanelRef, isCustomPanelRef } from "./EventsPanels/custom/pluginTypes";
import { PANELS, type BuiltinPanelType } from "./EventsPanels/EventsPanel";
import { isQueryablePanelType, PANEL_AI_DESCRIPTIONS } from "./EventsPanels/panelCatalog";
import { Strip } from "./EventsPanels/Strips/Strip";
import { STRIPS, resolveStripType } from "./EventsPanels/Strips/strips";
import type { StripType } from "./EventsPanels/Strips/types";
import { PanelTimingProvider, PanelTimingDisplay, PanelTimingResetter } from "./EventsPanels/PanelTimingContext";
import { ChartDataRegistryProvider } from "./EventsPanels/ChartDataRegistry";
import { InstanceInferenceCapability } from "./inference/InstanceInferenceCapability";
import { LayoutEditorCanvas } from "@/features/layoutEditor/LayoutEditorCanvas";
import { LayoutEditToolbar } from "@/features/layoutEditor/LayoutEditToolbar";
import { SaveLayoutSheet } from "@/features/layoutBook/SaveLayoutSheet";
import { layoutDraftToExport, normalizeLayoutDraftItems, type LayoutDraft } from "@/features/layoutEditor/layoutDraft";
import { useLayoutDraft, type LayoutDraftController } from "@/features/layoutEditor/useLayoutDraft";
import type { InstanceUIState } from "./inference/instanceInferenceTools";
import { PanelExplainerView } from "./PanelExplainer";
import { PANEL_GRID_ROW_HEIGHT_PX, panelGridTemplateRows } from "./panelGridRows";
import { playerTimelinePanelOptionFromPageState } from "./Pages/PlayerTimelinePage/playerTimelineState";
import { PlayerTimelineHelp } from "./Pages/PlayerTimelinePage/help/PlayerTimelineHelp";
import { PLAYER_TIMELINE_HELP } from "./Pages/PlayerTimelinePage/help/callouts";
import { RandomTip } from "@/components/RandomTip";
import { InstanceActionBar } from "@/components/InstanceActionBar/InstanceActionBar";
import { InstanceHelpSheet } from "@/components/HelpSheet";
import { ENCOUNTER_TIPS, ENTITY_TIPS, CLASS_TOGGLE_TIPS } from "@/constants/tips";
import { PartialInvalidBadge } from "./PartialInvalidBadge";
import { InstanceMenu } from "./InstanceMenu";
import { InstanceContentPage, type PageStateBinding } from "./Pages/InstanceContentPage";
import {
  readSharedFocus,
  readSharedPageLayout,
  readSharedTimeRange,
  sameEncounterSelection,
  validateSharedViewPayload,
} from "./sharedViewImport";
import { samePageState } from "./pageStateSync";
import { partialRankingWindow } from "./EventsPanels/panelDuration";
import { EXCLUDE_UNRANKED_DAMAGE_OPTION } from "./EventsPanels/DamageDone/damageDone.processor";
import { updatePanelOptionState } from "./panelOptionState";
import { InstanceHeader } from "./InstanceHeader";
import { InstanceViewModeSwitch } from "./InstanceViewMode";
import { isInstanceOverviewEnabled, parseInstanceViewMode, withInstanceViewMode, type InstanceViewMode } from "./instanceViewModeState";
import { InstanceOverview } from "./Overview/InstanceOverview";
import { LiveSessionButton } from "./LiveSessionButton";
import { LivePanelViewboxes, useAutoJoinLiveSession, useLiveSession } from "./LiveSessionContext";

import { showDebugDesktopControls } from "./debugFeatureGate";
import { ClearParseBadge, KillParseTooltip } from "./EncounterKillParse";
import { OwnerAdFreeBadge } from "@/components/Ads/OwnerAdFreeBadge";
import { useInstanceTimeParses } from "./Overview/overviewQueries";
import { bossKillParsesByEncounter, killParseEdgeStyle, scopedClearParses, scopedKillParsesByEncounter } from "./Overview/encounterKillTimePopulation";
import { EncounterDifficultyMark } from "@/components/EncounterDifficulty/EncounterDifficultyMark";
import { AdSlot } from "@/components/Ads/AdSlot";
import { isHeroic } from "@/lib/wowUtils";
import { DuplicatesBadge } from "./DuplicatesBadge";
import { DungeonInstanceSetSwitcher } from "./LogInstanceSwitcher";
import { getInstanceBackground } from "@/pages/Logs/utils/instanceImages";
import { formatClassLabel, formatRaceLabel } from "../ArmoryPage/characterDisplay";
import type { LayoutActionBarSlots } from "@/features/layoutBook/layoutBookStore";
import { fromActionBarResponse } from "@/features/layoutBook/actionBarSlots";
import { parsePanelLayout, readLayoutAppearance, type LayoutAppearance, type LayoutLabExportV1 } from "@/features/layoutBook/parseLayout";
import {
  ALTERNATE_INSTANCE_LAYOUT_ITEMS,
  DEFAULT_INSTANCE_PANEL_FILTERS,
  defaultInstanceLayout,
} from "./viewDefaults";
import {
  getAvailablePresetLayouts,
  isPanelPresetLayout,
  presetLayoutById,
  resizeMapPresetForViewport,
  PRESET_LAYOUTS,
  PRESET_LAYOUTS_BY_ID,
  DEFAULT_PRESET_ID,
  type InstancePageType,
  type PresetLayout,
} from "./presetLayouts";
import { openLayoutPopup, syncPopupAppearance, type LayoutPopup } from "./EventsPanels/panelPopup";
import { InstanceKeybindProvider, useRegisterInstanceKeybinds } from "./InstanceKeybinds";
import { shouldShowEncounterSidebarAd } from "./encounterSidebarAd";
import { instanceNavigationWarning } from "./instanceNavigationGuard";

function useViewportHeight(targetWindow: Window | null): number {
  const [height, setHeight] = useState(() => targetWindow?.innerHeight ?? 1080);

  useEffect(() => {
    if (!targetWindow) return;
    const updateHeight = () => setHeight(targetWindow.innerHeight);
    updateHeight();
    targetWindow.addEventListener("resize", updateHeight, { passive: true });
    return () => targetWindow.removeEventListener("resize", updateHeight);
  }, [targetWindow]);

  return height;
}

// ============================================================================
// Encounter selector localStorage helpers (7-day expiry)
// ============================================================================

const ENCOUNTER_SELECTOR_SEEN_KEY = "encounter-selector-seen";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function hasSeenEncounterSelector(): boolean {
  try {
    const stored = localStorage.getItem(ENCOUNTER_SELECTOR_SEEN_KEY);
    if (!stored) return false;
    const { expiresAt } = JSON.parse(stored);
    return Date.now() < expiresAt;
  } catch {
    return false;
  }
}

function markEncounterSelectorSeen(): void {
  localStorage.setItem(
    ENCOUNTER_SELECTOR_SEEN_KEY,
    JSON.stringify({ expiresAt: Date.now() + SEVEN_DAYS_MS })
  );
}

type LocalInstanceViewState = {
  encounters: string[];
  enemies: Set<string>;
  players: Set<string>;
  panels: PanelType[];
  panelOptions: Array<string | null>;
  layout: LayoutType;
  includeWipes: boolean;
};

const LEGACY_PANEL_CODE_TO_TYPE: Record<string, PanelType> = {
  dd: "damage_done",
  ve: "vulnerability_effect",
  edd: "enemy_damage_done",
  pdd: "pet_damage_done",
  ff: "damage_done_friendly_fire",
  dt: "damage_taken",
  edt: "enemy_damage_taken",
  hd: "healing_done",
  ht: "healing_taken",
  xa: "extra_attacks",
  d: "deaths",
  dl: "death_log",
  mit: "mitigation",
  rr: "resource_regen",
  r: "roles",
  aa: "all_activity",
  e: "empty",
  inn: "innervate",
  sun: "sunder",
  jdg: "judgement",
  au: "aura_uptime",
  met: "metrics",
  per: "periods",
};

function parseLegacyPanelCode(encoded: string): { code: string; option: string | null } {
  const bracketIdx = encoded.indexOf("[");
  if (bracketIdx === -1) {
    return { code: encoded, option: null };
  }

  const code = encoded.slice(0, bracketIdx);
  const closeBracket = encoded.indexOf("]", bracketIdx);
  const option = closeBracket > bracketIdx
    ? encoded.slice(bracketIdx + 1, closeBracket)
    : encoded.slice(bracketIdx + 1);

  return { code, option: option || null };
}
// ============================================================================
// Formatting helpers
// ============================================================================

// WoW combat log format: "1/2 15:04:05.000" (month/day without leading zeros)
function formatAsLogTime(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  const month = d.getMonth() + 1; // 0-indexed
  const day = d.getDate();
  const hours = d.getHours().toString().padStart(2, "0");
  const minutes = d.getMinutes().toString().padStart(2, "0");
  const seconds = d.getSeconds().toString().padStart(2, "0");
  const ms = d.getMilliseconds().toString().padStart(3, "0");
  return `${month}/${day} ${hours}:${minutes}:${seconds}.${ms}`;
}

async function copyEncounterTimes(startTime: string, endTime: string) {
  const start = formatAsLogTime(startTime);
  const end = formatAsLogTime(endTime);
  const text = `${start} - ${end}`;
  await navigator.clipboard.writeText(text);
  toast.success("Copied encounter times", { description: text });
}

function formatTimestamp(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function formatDuration(startTime: string, endTime: string): string {
  const start = new Date(startTime);
  const end = new Date(endTime);
  return formatDurationMs(end.getTime() - start.getTime());
}

function formatTime(timestamp: string): string {
  return new Date(timestamp).toLocaleString();
}

function computePeriodDuration(period: ActivityPeriod): number | null {
  if (!period.start || !period.end) return null;
  const startMs = new Date(period.start.timestamp).getTime();
  const endMs = new Date(period.end.timestamp).getTime();
  return endMs - startMs;
}

function formatPeriodsTooltip(guid: string, periods: readonly ActivityPeriod[]): React.ReactNode {
  if (!periods || periods.length === 0) {
    return (
      <div className="space-y-2 max-w-xs">
        <span className="text-muted-foreground">No activity data</span>
      </div>
    );
  }

  // Calculate total duration across all periods
  const totalDuration = periods.reduce((sum, period) => {
    const duration = computePeriodDuration(period);
    return sum + (duration ?? 0);
  }, 0);

  return (
    <div className="space-y-2 max-w-xs">
      <div className="font-medium border-b border-border pb-1">
        Activity: {formatDurationMs(totalDuration)}
      </div>
      {periods.map((period, idx) => {
        const duration = computePeriodDuration(period);
        return (
          <div key={idx} className="text-xs space-y-0.5">
            <div className="font-medium text-foreground/80 flex items-center gap-2">
              <span>Period {idx + 1}</span>
              {duration !== null && (
                <span className="text-muted-foreground font-normal">
                  ({formatDurationMs(duration)})
                </span>
              )}
              <span className={period.end_state === "slain" ? "text-green-400" : "text-red-400"}>
                {period.end_state === "slain" ? "✓" : "✗"}
              </span>
            </div>
          </div>
        );
      })}
      
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
          Debug
        </summary>
        <div className="mt-2 space-y-2 font-mono text-[10px] text-muted-foreground">
          <div>GUID: <span className="break-all">{guid}</span></div>
          {periods.map((period, idx) => (
            <div key={idx} className="border-l border-border pl-2 space-y-2">
              <PeriodMomentDisplay moment={period.start} label="Start" />
              <PeriodMomentDisplay moment={period.end} label="End" />
              <PeriodMomentDisplay moment={period.last_active} label="Last Active" />
              <div>End State: {period.end_state ?? "active"}</div>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

/** Encounter-length track highlighting the interval scored for boss rankings. */
function RankingWindowStrip({
  encounter,
  window,
  active,
  onSelect,
}: {
  encounter: Encounter;
  window: EncounterOffsetRange;
  active: boolean;
  onSelect: () => void;
}) {
  const rankedMs = window.end_offset_ms - window.start_offset_ms;
  const encounterMs = new Date(encounter.end_time).getTime() - new Date(encounter.start_time).getTime();
  return (
    <div className="px-2 pb-2">
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onSelect}
            aria-label={`Filter to ranked window: ${formatDurationMs(rankedMs)}`}
            aria-pressed={active}
            className={cn(
              "relative flex h-6 w-full cursor-pointer items-center justify-between overflow-hidden rounded border px-2 text-[11px] font-semibold transition-all duration-150",
              "hover:-translate-y-px hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? "border-emerald-400/80 text-emerald-50" : "border-emerald-400/40 text-emerald-200",
            )}
          >
            <span
              aria-hidden
              className={cn("absolute inset-y-0", active ? "bg-emerald-500/35" : "bg-emerald-500/15")}
              style={{
                left: `${rangeStartPercent(window, encounter)}%`,
                width: `${phaseWidthPercent(window, encounter)}%`,
              }}
            />
            <span className="relative">Ranked</span>
            <span className="relative font-mono font-normal">{formatDurationMs(rankedMs)}</span>
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          sideOffset={8}
          hideArrow
          className="w-[260px] rounded-lg border border-border/80 bg-popover p-3.5 text-foreground shadow-2xl"
        >
          <div className="flex items-center justify-between gap-4">
            <p className="whitespace-nowrap text-sm font-semibold">Ranked window</p>
            <span className="shrink-0 font-mono text-xs text-muted-foreground">
              {formatDurationMs(rankedMs)} of {formatDurationMs(encounterMs)}
            </span>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Boss DPS rankings use this interval: from the first boss engaging to the last boss dying.
          </p>
          <p className="mt-2 border-t border-border/70 pt-2 text-[11px] font-medium text-amber-500">
            Click to filter this window <span aria-hidden>→</span>
          </p>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

// ============================================================================
// Enemy merging
// ============================================================================

interface MergedEnemy extends Omit<EnemyUnit, 'periods'> {
  killed: boolean;
  periods: ActivityPeriod[];
}

const ENTITY_TAB_TRIGGER = "border-border bg-muted/40 text-foreground shadow-sm hover:border-zinc-500 hover:bg-muted dark:text-foreground data-[state=active]:bg-muted/40 dark:data-[state=active]:border-border dark:data-[state=active]:bg-muted/40 data-[picker-open]:border-primary/70! data-[picker-open]:bg-primary/15! data-[picker-open]:text-primary-foreground cursor-pointer";
// Mobile selector row: three equal two-line buttons (what it is, then what is selected).
const MOBILE_SELECTOR_BUTTON = "flex h-auto min-w-0 flex-col items-start justify-center gap-0.5 rounded-md border px-2.5 py-1.5 text-left shadow-sm transition-colors";
const MOBILE_SELECTOR_LABEL = "flex items-center gap-1 text-[11px] font-normal leading-none text-muted-foreground";
const MOBILE_SELECTOR_VALUE = "w-full truncate text-sm font-semibold leading-tight text-foreground";

/** How many layout tabs sit beside the Layouts gallery button on a phone. */
const MOBILE_INLINE_PRESETS = 3;

/**
 * The first few layouts. When the active one is not among them it takes the second slot,
 * which stays visible on the narrowest phones (the last slot is dropped there).
 */
function mobileInlinePresets(presets: PresetLayout[], activeId: string | null | undefined): PresetLayout[] {
  const inline = presets.slice(0, MOBILE_INLINE_PRESETS);
  const active = presets.find((preset) => preset.id === activeId);
  if (active && !inline.includes(active)) return [inline[0], active, ...inline.slice(1, -1)];
  return inline;
}

const PRESET_ICONS: Record<string, LucideIcon> = {
  summary: LayoutDashboard,
  damage: Swords,
  damage_taken: Shield,
  healing: HeartPulse,
  dispels: Sparkles,
  interrupts: Ban,
  deaths: Skull,
  player_timeline: ChartGantt,
  map: MapIcon,
  consumes_cooldowns: FlaskConical,
  loot: Gem,
  meta: ChartColumn,
};

/** "All 43" when nothing narrows the list, otherwise "3 of 43". */
function selectionSummary(selected: number, total: number): string {
  return selected > 0 ? `${selected} of ${total}` : `All ${total}`;
}

function mergeEnemies(encounters: Encounter[]): MergedEnemy[] {
  const enemyMap = new Map<string, MergedEnemy>();
  const remainingSet = new Set<string>();
  for (const encounter of encounters) {
    if (encounter.remaining) {
      for (const guid of encounter.remaining) {
        remainingSet.add(guid);
      }
    }
  }

  for (const encounter of encounters) {
    const enemies = encounter.enemies;
    if (!enemies) continue;

    for (const enemy of enemies) {
      const existing = enemyMap.get(enemy.id);
      
      if (existing) {
        existing.damageTaken += enemy.damageTaken;
        existing.damageDone += enemy.damageDone;
        existing.periods = [...existing.periods, ...enemy.periods];
      } else {
        enemyMap.set(enemy.id, {
          ...enemy,
          periods: [...enemy.periods],
          killed: !remainingSet.has(enemy.id),
        });
      }
    }
  }

  return Array.from(enemyMap.values()).sort((a, b) => b.damageTaken - a.damageTaken);
}

/**
 * Merge enemies sorted by GUID for stable URL indexing.
 * GUID sort ensures indices don't change when damage values update.
 */
function mergeEnemiesByGuid(encounters: Encounter[]): MergedEnemy[] {
  const enemies = mergeEnemies(encounters);
  // Sort by GUID (id) for stable ordering - indices won't change if damage changes
  return enemies.sort((a, b) => a.id.localeCompare(b.id));
}

// ============================================================================
// Enemy status helpers (killed / reset / alive)
// ============================================================================

type EnemyStatus = "killed" | "reset" | "alive";

function getEnemyStatus(enemy: MergedEnemy): EnemyStatus {
  const lastPeriod = enemy.periods[enemy.periods.length - 1];
  if (lastPeriod?.end_state === "reset") return "reset";
  if (enemy.killed) return "killed";
  return "alive";
}

function getGroupStatus(enemies: MergedEnemy[]): EnemyStatus {
  const statuses = enemies.map(getEnemyStatus);
  if (statuses.every(s => s === "killed")) return "killed";
  if (statuses.some(s => s === "reset") && statuses.every(s => s !== "alive")) return "reset";
  return "alive";
}

const statusColors = {
  killed: { bg: "bg-green-500/15", border: "border-green-500/30", dot: "bg-green-500", bgLight: "bg-green-500/10", borderLight: "border-green-500/20" },
  reset:  { bg: "bg-yellow-500/15", border: "border-yellow-500/30", dot: "bg-yellow-500", bgLight: "bg-yellow-500/10", borderLight: "border-yellow-500/20" },
  alive:  { bg: "bg-red-500/15", border: "border-red-500/30", dot: "bg-red-500", bgLight: "bg-red-500/10", borderLight: "border-red-500/20" },
} as const;

// ============================================================================
type EncounterTimeDisplay = "duration" | "start_time" | "end_time";

// EncounterSidebar component
// ============================================================================

export function EncounterSidebar({
  encounters,
  trashGroups,
  selectedIds,
  activePhaseId,
  rankingWindowActive,
  rankedDamage,
  onSelect,
  onSelectMany,
  onSelectPhase,
  onCollapse,
  isMobile,
  showHints,
  includeWipes,
  onIncludeWipesChange,
  instanceStartTime,
  instanceId,
  raidInstance,
  onShowOverview,
  showRankings,
  hideAd = false,
  className,
}: {
  encounters: Encounter[];
  trashGroups: TrashGroup[];
  selectedIds: string[];
  activePhaseId: string | null;
  rankingWindowActive: boolean;
  rankedDamage?: boolean;
  onSelect: (id: string, mode: 'single' | 'toggle') => void;
  onSelectMany: (ids: string[]) => void;
  onSelectPhase: (range: EncounterOffsetRange, encounterId: string) => void;
  onCollapse: () => void;
  isMobile: boolean;
  showHints: boolean;
  includeWipes: boolean;
  onIncludeWipesChange: (value: boolean) => void;
  instanceStartTime: string;
  instanceId: string;
  /** The raid, carried by encounters added to compare. */
  raidInstance: Pick<Instance, "name" | "difficultyName" | "maxPlayers">;
  /** Switches the page to its Overview; omitted when the log has none. */
  onShowOverview?: () => void;
  showRankings: boolean;
  hideAd?: boolean;
  className?: string;
}) {
  const timeParsesQuery = useInstanceTimeParses(showRankings ? instanceId : undefined);
  const killParses = bossKillParsesByEncounter(timeParsesQuery.data);
  const scopedKillParses = scopedKillParsesByEncounter(timeParsesQuery.data);
  const lookbackDays = timeParsesQuery.data?.lookback_days;
  const nonWipeFilter = (e: Encounter) => {
    return includeWipes || (e.kill_type !== "wipe" && e.kill_type !== "reset");
  };
  const bossEncounters = encounters
    .filter((e) => e.boss)
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
  const trashEncounterIds = trashGroups.flatMap(g => g.encounters.map(e => e.id));
  const totalTrash = trashGroups.reduce((sum, g) => sum + g.encounters.length, 0);

  const groupsWithSelectedTrash = trashGroups
    .filter(g => g.encounters.some(e => selectedIds.includes(e.id)))
    .map(g => g.name);
  const hasSelectedTrash = groupsWithSelectedTrash.length > 0;

  const multipleEncountersSelected = selectedIds.length > 1;

  const [trashOpen, setTrashOpen] = useState(false);
  const [manualExpandedGroup, setManualExpandedGroup] = useState<string | null>(null);
  const [showChronological, setShowChronological] = useState(false);
  const [timeDisplay, setTimeDisplay] = useState<EncounterTimeDisplay>("duration");
  const instanceStartMs = useMemo(() => new Date(instanceStartTime).getTime(), [instanceStartTime]);
  const formatEncounterTime = useCallback((encounter: Encounter) => {
    if (timeDisplay === "start_time") return formatTimestamp(new Date(encounter.start_time).getTime() - instanceStartMs);
    if (timeDisplay === "end_time") return formatTimestamp(new Date(encounter.end_time).getTime() - instanceStartMs);
    return formatDuration(encounter.start_time, encounter.end_time);
  }, [timeDisplay, instanceStartMs]);
  const [searchParams] = useSearchParams();
  const isDebug = searchParams.get("debug") === "true";

  const effectiveTrashOpen = trashOpen || hasSelectedTrash;
  const showEncounterAd = !hideAd && shouldShowEncounterSidebarAd({
    isMobile,
    showChronological,
    trashOpen: effectiveTrashOpen,
    totalTrash,
  });
  
  // Sort encounters by start time for chronological view
  const chronologicalEncounters = useMemo(() => 
    [...encounters].sort((a, b) => 
      new Date(a.start_time).getTime() - new Date(b.start_time).getTime()
    ),
    [encounters]
  );
  
  const isGroupExpanded = (groupName: string) => 
    manualExpandedGroup === groupName || groupsWithSelectedTrash.includes(groupName);

  const handleClick = (id: string, e: React.MouseEvent | React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey) {
      onSelect(id, 'toggle');
    } else {
      onSelect(id, 'single');
    }
  };

  // Alt+click a boss to add it to compare (its kill times show in the tray) or jump to the overview.
  const encounterActions = (entity: EntityRef): EntityAction[] =>
    entity.kind === "encounter" && onShowOverview
      ? [{ id: "overview", label: "Go to overview", icon: LayoutDashboard, onSelect: onShowOverview }]
      : [];
  const encounterEntity = (encounter: Encounter) =>
    encounter.boss
      ? entityAttributes({
          kind: "encounter",
          id: encounter.id,
          name: encounter.name,
          logId: instanceId,
          instanceName: raidInstance.name,
          difficultyName: encounter.difficulty,
          maxPlayers: raidInstance.maxPlayers,
          killType: encounter.kill_type,
          durationMs: pullDurationMs(encounter),
          startTime: encounter.start_time,
        })
      : undefined;

  return (
    <EntityActionScope actions={encounterActions}>
    <div 
      data-help-encounter-sidebar
      className={cn(
        "pt-1 w-[267px] shrink-0 border-r pr-4 overflow-y-auto styled-scrollbar",
        // Desktop: sticky sidebar that scrolls independently
        !isMobile && "sticky top-4 max-h-[calc(100vh-2rem)]",
        // Mobile: fixed overlay with background
        isMobile && "fixed inset-y-0 left-0 z-50 bg-background border-r shadow-lg pl-4 pt-4",
        className,
      )}
    >
      <div className="mb-3 flex items-start justify-between">
        <div>
          <h3 className="text-sm font-medium text-muted-foreground flex items-center gap-1">
            Encounters
            {!isMobile && showHints && (
              <HintTooltip>
                <TooltipTrigger asChild>
                  <button className="text-muted-foreground/50 hover:text-muted-foreground">
                    <HelpCircle className="h-3 w-3" />
                    <span className="sr-only">Tips</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" className="max-w-[200px]">
                  <RandomTip id="encounters" tips={ENCOUNTER_TIPS} />
                </TooltipContent>
              </HintTooltip>
            )}
            {selectedIds.length > 1 && (
              <span className="text-xs">({selectedIds.length})</span>
            )}
          </h3>
          <div className="flex gap-1 mt-1.5" data-help-quick-select>
            <Button
              variant="outline"
              size="sm"
              className="h-5 px-1.5 text-xs"
              onClick={() => onSelectMany(encounters.filter(nonWipeFilter).map(e => e.id))}
              title="Select all encounters"
            >
              All
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-5 px-1.5 text-xs"
              onClick={() => onSelectMany(bossEncounters.filter(nonWipeFilter).map(e => e.id))}
              disabled={bossEncounters.length === 0}
              title="Select boss encounters only"
            >
              Bosses
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-5 px-1.5 text-xs"
              onClick={() => onSelectMany(trashGroups.flatMap(g => g.encounters.filter(nonWipeFilter).map(e => e.id)))}
              disabled={trashEncounterIds.length === 0}
              title="Select trash encounters only"
            >
              Trash
            </Button>
          </div>
          <label className="flex items-center gap-1.5 mt-1.5 text-xs text-muted-foreground cursor-pointer select-none">
            <Checkbox
              checked={includeWipes}
              onCheckedChange={(checked) => onIncludeWipesChange(checked === true)}
              className="size-3.5"
            />
            Include wipes
          </label>
        </div>
        <div className="flex items-start gap-1 -mt-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                title={timeDisplay === "duration" ? "Showing duration" : timeDisplay === "start_time" ? "Showing start time" : "Showing end time"}
              >
                {timeDisplay === "duration"
                  ? <Hourglass className="h-3.5 w-3.5" />
                  : timeDisplay === "start_time"
                    ? <ClockArrowUp className="h-3.5 w-3.5" />
                    : <ClockArrowDown className="h-3.5 w-3.5" />
                }
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className={cn(timeDisplay === "duration" && "font-semibold")}
                onClick={() => setTimeDisplay("duration")}
              >
                Duration
              </DropdownMenuItem>
              <DropdownMenuItem
                className={cn(timeDisplay === "start_time" && "font-semibold")}
                onClick={() => setTimeDisplay("start_time")}
              >
                Start time
              </DropdownMenuItem>
              <DropdownMenuItem
                className={cn(timeDisplay === "end_time" && "font-semibold")}
                onClick={() => setTimeDisplay("end_time")}
              >
                End time
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={showChronological ? "default" : "ghost"}
                size="icon"
                className="h-6 w-6"
                onClick={() => setShowChronological(!showChronological)}
                data-help-view-toggle
              >
                {showChronological ? (
                  <List className="h-4 w-4" />
                ) : (
                  <FolderTree className="h-4 w-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {showChronological ? "Showing chronologically" : "Showing grouped by type"}
            </TooltipContent>
          </Tooltip>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 -mr-1"
            onClick={onCollapse}
            title="Hide sidebar"
            data-help-collapse-toggle
          >
            {isMobile ? <X className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </Button>
        </div>
      </div>
      
      {/* Chronological view - all encounters sorted by time */}
      {showChronological ? (
        <div className="space-y-1">
          {chronologicalEncounters.map((encounter) => {
            const isSelected = selectedIds.includes(encounter.id);
            const isWipeOrReset = encounter.kill_type === "wipe" || encounter.kill_type === "reset";
            const killParse = encounter.kill_type === "clean" && encounter.boss ? killParses?.get(encounter.id) : undefined;
            
            return (
              <KillParseTooltip key={encounter.id} parses={killParse ? scopedKillParses?.get(encounter.id) : undefined} lookbackDays={lookbackDays}>
              <div
                role="button"
                tabIndex={0}
                {...encounterEntity(encounter)}
                onClick={(e) => handleClick(encounter.id, e)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleClick(encounter.id, e);
                  }
                }}
                className={cn(
                  "w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm text-left transition-all duration-150 cursor-pointer",
                  isSelected
                    ? "bg-primary-darker text-primary-foreground border-l-3 border-l-primary-foreground/70 shadow-sm"
                    : "hover:bg-accent/50 hover:translate-x-0.5",
                  isWipeOrReset && !isSelected && "opacity-60",
                  !encounter.boss && !isSelected && "text-muted-foreground"
                )}
                style={killParseEdgeStyle(killParse, isSelected)}
              >
                {encounter.kill_type === "clean" ? (
                  <CheckCircle className={cn("h-4 w-4 shrink-0", encounter.boss ? "text-green-500" : "text-green-500/60")} />
                ) : encounter.kill_type === "partial" ? (
                  <AlertTriangle className={cn("h-4 w-4 shrink-0", encounter.boss ? "text-yellow-500" : "text-yellow-500/60")} />
                ) : encounter.kill_type === "reset" ? (
                  <RotateCcw className={cn("h-4 w-4 shrink-0", encounter.boss ? "text-orange-500" : "text-orange-500/60")} />
                ) : (
                  <Skull className={cn("h-4 w-4 shrink-0", encounter.boss ? "text-red-500" : "text-red-500/60")} />
                )}
                <span className="truncate flex-1">
                  {encounter.boss ? encounter.name : <span className="italic">{encounter.name}</span>}
                </span>
                {encounter.boss && <><EncounterDifficultyMark difficulty={encounter.difficulty} /><EncounterVariantMark variant={encounter.encounter_variant} tooltip={encounter.encounter_variant_tooltip} tooltipData={encounter.encounter_variant_tooltip_data} /></>}
                <span className={cn("text-xs shrink-0 font-mono", isSelected ? "opacity-70" : "text-muted-foreground")}>
                  {formatEncounterTime(encounter)}
                </span>
                {isDebug && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      copyEncounterTimes(encounter.start_time, encounter.end_time);
                    }}
                    className="p-1 hover:bg-accent rounded"
                    title="Copy encounter times"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                )}
              </div>
              </KillParseTooltip>
            );
          })}
        </div>
      ) : (
      <>
      {/* Boss encounters */}
      <div className="space-y-1">
        {bossEncounters.map((encounter) => {
          const isSelected = selectedIds.includes(encounter.id);
          const isWipeOrReset = encounter.kill_type === "wipe" || encounter.kill_type === "reset";
          const killParse = encounter.kill_type === "clean" ? killParses?.get(encounter.id) : undefined;
          const phases = [...(encounter.phases ?? [])].sort((a, b) => a.order - b.order);
          const partial = rankedDamage && isSelected && multipleEncountersSelected ? partialRankingWindow(encounter) : undefined;
          const rankedPhase = partial && phases.find(p => p.start_offset_ms === partial.start_offset_ms && p.end_offset_ms === partial.end_offset_ms);
          const showExpandedPhases = isSelected && phases.length > 0 && !multipleEncountersSelected;
          const rankingWindow = isSelected && !multipleEncountersSelected ? encounter.ranking_window : undefined;

          return (
            <div
              key={encounter.id}
              className={cn(
                "rounded-md transition-all duration-150",
                isSelected && "bg-primary-darker text-primary-foreground border-l-3 border-l-primary-foreground/70 shadow-sm",
              )}
              style={killParseEdgeStyle(killParse, isSelected)}
            >
              <KillParseTooltip parses={killParse ? scopedKillParses?.get(encounter.id) : undefined} lookbackDays={lookbackDays}>
              <div
                role="button"
                tabIndex={0}
                {...encounterEntity(encounter)}
                onClick={(e) => handleClick(encounter.id, e)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleClick(encounter.id, e);
                  }
                }}
                className={cn(
                  "w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm text-left transition-all duration-150 cursor-pointer",
                  !isSelected && "hover:bg-accent/50 hover:translate-x-0.5",
                  isWipeOrReset && !isSelected && "opacity-60",
                )}
              >
                {encounter.kill_type === "clean" ? (
                  <CheckCircle className="h-4 w-4 shrink-0 text-green-500" />
                ) : encounter.kill_type === "partial" ? (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-yellow-500" />
                ) : encounter.kill_type === "reset" ? (
                  <RotateCcw className="h-4 w-4 shrink-0 text-orange-500" />
                ) : (
                  <Skull className="h-4 w-4 shrink-0 text-red-500" />
                )}
                <span className={cn("truncate flex-1", isSelected && "font-semibold")}>{encounter.name}</span>
                <EncounterDifficultyMark difficulty={encounter.difficulty} />
                <EncounterVariantMark variant={encounter.encounter_variant} tooltip={encounter.encounter_variant_tooltip} tooltipData={encounter.encounter_variant_tooltip_data} />
                <span className={cn("text-xs shrink-0 font-mono", isSelected ? "opacity-70" : "text-muted-foreground")}>
                  {formatEncounterTime(encounter)}
                </span>
                {isDebug && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      copyEncounterTimes(encounter.start_time, encounter.end_time);
                    }}
                    className="p-1 hover:bg-accent rounded"
                    title="Copy encounter times"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                )}
              </div>
              </KillParseTooltip>

              {partial && (
                <div className="flex items-center justify-between gap-1 pl-9 pr-3 pb-2 text-xs font-medium text-[color:var(--tertiary)]">
                  <span>Ranked: {rankedPhase ? `P${rankedPhase.order + 1} only` : "Partial"}</span>
                  <span className="font-mono">{formatDurationMs(partial.end_offset_ms - partial.start_offset_ms)}</span>
                </div>
              )}
              {showExpandedPhases && (
                <EncounterPhaseStrip
                  encounter={encounter}
                  phases={phases}
                  activePhaseId={activePhaseId}
                  onSelectPhase={onSelectPhase}
                />
              )}

              {rankingWindow && (
                <RankingWindowStrip
                  encounter={encounter}
                  window={rankingWindow}
                  active={rankingWindowActive}
                  onSelect={() => onSelectPhase(rankingWindow, encounter.id)}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Trash section */}
      {totalTrash > 0 && (
        <Collapsible open={effectiveTrashOpen} onOpenChange={setTrashOpen} className="mt-4">
          <CollapsibleTrigger asChild>
            <button className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm text-left hover:bg-muted opacity-60">
              {effectiveTrashOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
              <span>Trash</span>
              <span className="text-muted-foreground">({totalTrash})</span>
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="ml-2 mt-1 space-y-1">
              {trashGroups.map((group) => {
                const expanded = isGroupExpanded(group.name);
                return (
                <Collapsible
                  key={group.name}
                  open={expanded}
                  onOpenChange={(open) => setManualExpandedGroup(open ? group.name : null)}
                >
                  <CollapsibleTrigger asChild>
                    <button className="w-full flex items-center gap-2 px-3 py-1.5 rounded text-xs text-left hover:bg-muted opacity-70">
                      {expanded ? (
                        <ChevronDown className="h-3 w-3" />
                      ) : (
                        <ChevronRight className="h-3 w-3" />
                      )}
                      <span className="truncate">{group.name}</span>
                      <span className="text-muted-foreground">
                        x{group.encounters.length}
                        {group.wipes > 0 && ` (${group.wipes}💀)`}
                      </span>
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="ml-4 space-y-0.5">
                      {group.encounters.map((encounter, idx) => {
                        const isSelected = selectedIds.includes(encounter.id);
                        return (
                          <div
                            role="button"
                            tabIndex={0}
                            key={encounter.id}
                            onClick={(e) => handleClick(encounter.id, e)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleClick(encounter.id, e);
                              }
                            }}
                            className={cn(
                              "w-full flex items-center gap-2 px-2 py-1 rounded text-xs text-left transition-all duration-150 cursor-pointer",
                              isSelected
                                ? "bg-primary-darker text-primary-foreground border-l-2 border-l-primary-foreground/70"
                                : "hover:bg-accent/50 hover:translate-x-0.5 opacity-60"
                            )}
                          >
                            {encounter.kill_type === "clean" ? (
                              <CheckCircle className="h-3 w-3 text-green-500" />
                            ) : encounter.kill_type === "partial" ? (
                              <AlertTriangle className="h-3 w-3 text-yellow-500" />
                            ) : encounter.kill_type === "reset" ? (
                              <RotateCcw className="h-3 w-3 text-orange-500" />
                            ) : (
                              <Skull className="h-3 w-3 text-red-500" />
                            )}
                            <span className="flex-1">#{idx + 1}</span>
                            <span className={cn("shrink-0 font-mono", isSelected ? "opacity-70" : "text-muted-foreground")}>
                              {formatEncounterTime(encounter)}
                            </span>
                            {isDebug && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyEncounterTimes(encounter.start_time, encounter.end_time);
                                }}
                                className="p-1 hover:bg-accent rounded"
                                title="Copy encounter times"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              );
              })}
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
      </>
      )}
      {showEncounterAd && (
        <AdSlot placement="instance-encounter-sidebar" format="sidebar" className="mt-5" />
      )}
    </div>
    </EntityActionScope>
  );
}

export interface SharedViewPayload {
  version: number;
  instanceId?: string;
  instance_id?: string;
  layoutId?: string;
  layout?: {
    kind?: "panels" | "page";
    presetId?: string;
    pageType?: InstancePageType;
    pageState?: unknown;
    items?: GridEditorItem[];
    panelTypesById?: Record<string, EventsPanelType>;
    /** No gaps or rounding between items. */
    seamless?: boolean;
    /** In focus mode, stretch panel rows to fill the screen. */
    fit?: boolean;
  };
  // Legacy v1 compatibility (flattened fields)
  items?: GridEditorItem[];
  panelTypesById?: Record<string, EventsPanelType>;
  view?: {
    encounters: string;
    enemies?: number[];
    players?: number[];
    panelOptions?: Record<string, unknown>;
    panelFilters?: Record<string, PanelFilter[]>;
    /** Logical presentation focus; browser fullscreen remains local. */
    focused?: boolean;
    includeWipes?: boolean;
    /** Time range selection in ms offsets from encounter start. */
    timeRange?: { startMs: number; endMs: number };
  };
}

const EMPTY_LAYOUT_DRAFT: LayoutDraft = {
  items: [],
  panelTypesById: {},
  panelOptionsById: {},
  panelFiltersById: {},
  appearance: {},
};
function orderLayoutItems(items: GridEditorItem[]): GridEditorItem[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
}

function normalizeLayoutItems(items: GridEditorItem[]): GridEditorItem[] {
  return normalizeLayoutDraftItems(items);
}

interface LayoutSnapshot {
  layoutItems: GridEditorItem[];
  panelTypesById: Record<string, EventsPanelType>;
  panelOptionsById: Record<string, string | null>;
  panelFiltersById: Record<string, PanelFilter[]>;
  activePresetId: string | null;
  appearance: LayoutAppearance;
  /** View state of the page being popped out, if a page preset was active. */
  pageState?: unknown;
}

interface LayoutPopupSession extends LayoutPopup {
  sessionId: number;
  snapshot: LayoutSnapshot;
}

interface EventsPanelGridProps {
  layoutItems: GridEditorItem[];
  panelTypesById: Record<string, EventsPanelType>;
  panelOptionsById: Record<string, string | null>;
  seedFiltersByID: Record<string, PanelFilter[]>;
  seedFiltersVersion: number;
  durationMs: number;
  context: PanelContext;
  showHints: boolean;
  isMobile: boolean;
  onPanelTypeChange: (itemID: string, type: EventsPanelType) => void;
  onStripTypeChange: (itemID: string, type: StripType) => void;
  onPanelOptionChange: (itemID: string, option: string | null) => void;
  onPanelFiltersChange: (itemID: string, filters: PanelFilter[]) => void;
  onExplainerClick: (panelType: EventsPanelType) => void;
  /** No gaps or rounding between items (the layout's `seamless`). */
  seamless?: boolean;
  /** Fill the container's height: panel rows stretch, strip-only rows keep their size (the layout's `fit`, in focus mode). */
  fit?: boolean;
  /** Stable timing slots when the grid is split into grouped sections. */
  panelIndexById?: ReadonlyMap<string, number>;
}

function renderableLayoutItems(items: readonly GridEditorItem[]): GridEditorItem[] {
  return items.filter((item) => item.kind !== "group");
}

function EventsPanelGrid({
  layoutItems,
  panelTypesById,
  panelOptionsById,
  seedFiltersByID,
  seedFiltersVersion,
  durationMs,
  context,
  showHints,
  isMobile,
  onPanelTypeChange,
  onStripTypeChange,
  onPanelOptionChange,
  onPanelFiltersChange,
  onExplainerClick,
  seamless = false,
  fit = false,
  panelIndexById,
}: EventsPanelGridProps) {
  const sections = useMemo(() => buildLayoutSections(layoutItems), [layoutItems]);
  const groupSignature = useMemo(
    () => layoutItems
      .filter((item) => item.kind === "group")
      .map((item) => `${item.id}:${item.title}:${item.collapsedByDefault === true}`)
      .join("|"),
    [layoutItems],
  );
  const [groupState, setGroupState] = useState<{
    signature: string;
    open: Record<string, boolean>;
    opened: Record<string, boolean>;
  }>({ signature: "", open: {}, opened: {} });
  const activeGroupState = groupState.signature === groupSignature
    ? groupState
    : { signature: groupSignature, open: {}, opened: {} };
  const stablePanelIndexes = useMemo(
    () => panelIndexById ?? new Map(renderableLayoutItems(layoutItems).map((item, index) => [item.id, index])),
    [layoutItems, panelIndexById],
  );

  if (sections.some((section) => section.group)) {
    return (
      <SeamlessLayoutContext.Provider value={seamless}>
        <div className={cn(
          fit && !isMobile ? "flex h-full flex-col gap-3" : "space-y-3",
          seamless && (fit && !isMobile ? "gap-0" : "space-y-0"),
        )}>
          {sections.map((section: LayoutSection) => {
            const group = section.group;
            const sectionHasPanel = section.items.some((item) => item.kind !== "strip");
            if (!group) {
              return (
                <div key={section.id} className={cn(fit && !isMobile && sectionHasPanel && "min-h-0 flex-1")}>
                  <EventsPanelGrid
                    layoutItems={section.items}
                    panelTypesById={panelTypesById}
                    panelOptionsById={panelOptionsById}
                    seedFiltersByID={seedFiltersByID}
                    seedFiltersVersion={seedFiltersVersion}
                    durationMs={durationMs}
                    context={context}
                    showHints={showHints}
                    isMobile={isMobile}
                    onPanelTypeChange={onPanelTypeChange}
                    onStripTypeChange={onStripTypeChange}
                    onPanelOptionChange={onPanelOptionChange}
                    onPanelFiltersChange={onPanelFiltersChange}
                    onExplainerClick={onExplainerClick}
                    seamless={seamless}
                    fit={fit && sectionHasPanel}
                    panelIndexById={stablePanelIndexes}
                  />
                </div>
              );
            }

            const isOpen = activeGroupState.open[group.id] ?? !group.collapsedByDefault;
            const hasOpened = activeGroupState.opened[group.id] ?? !group.collapsedByDefault;
            const accent = group.accentColor || "var(--primary)";
            return (
              <section
                key={section.id}
                className={cn(
                  "overflow-hidden border bg-card/40",
                  seamless ? "rounded-none" : "rounded-lg",
                  fit && !isMobile && sectionHasPanel && "min-h-0 flex flex-1 flex-col",
                )}
                style={{ borderColor: `color-mix(in oklab, ${accent} 40%, var(--border))` }}
              >
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-muted-foreground transition-[filter] hover:brightness-125 hover:text-foreground"
                  style={{
                    backgroundColor: `color-mix(in oklab, ${accent} 14%, transparent)`,
                    boxShadow: `inset 3px 0 0 ${accent}`,
                  }}
                  aria-expanded={isOpen}
                  onClick={() => {
                    setGroupState((previous) => {
                      const current = previous.signature === groupSignature
                        ? previous
                        : { signature: groupSignature, open: {}, opened: {} };
                      return {
                        signature: groupSignature,
                        open: { ...current.open, [group.id]: !isOpen },
                        opened: { ...current.opened, [group.id]: true },
                      };
                    });
                  }}
                >
                  {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                  <LayoutPanelTop className="size-3.5" style={{ color: accent }} />
                  <span className="font-semibold" style={{ color: accent }}>{group.title}</span>
                  {group.description ? <span className="min-w-0 truncate">{group.description}</span> : null}
                  <span className="ml-auto shrink-0">{section.items.length} item{section.items.length === 1 ? "" : "s"}</span>
                </button>
                {hasOpened ? (
                  <div className={cn(
                    seamless ? "" : "border-t border-border p-3",
                    !isOpen && "hidden",
                    fit && !isMobile && sectionHasPanel && "min-h-0 flex-1",
                  )}>
                    <EventsPanelGrid
                      layoutItems={section.items}
                      panelTypesById={panelTypesById}
                      panelOptionsById={panelOptionsById}
                      seedFiltersByID={seedFiltersByID}
                      seedFiltersVersion={seedFiltersVersion}
                      durationMs={durationMs}
                      context={context}
                      showHints={showHints}
                      isMobile={isMobile}
                      onPanelTypeChange={onPanelTypeChange}
                      onStripTypeChange={onStripTypeChange}
                      onPanelOptionChange={onPanelOptionChange}
                      onPanelFiltersChange={onPanelFiltersChange}
                      onExplainerClick={onExplainerClick}
                      seamless={seamless}
                      fit={fit && sectionHasPanel}
                      panelIndexById={stablePanelIndexes}
                    />
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      </SeamlessLayoutContext.Provider>
    );
  }

  const contentHeightItemIds = new Set(
    layoutItems
      .filter((item) => item.kind !== "strip" && PANELS[panelTypesById[item.id]]?.heightMode === "content")
      .map((item) => item.id),
  );
  const gridRows = panelGridTemplateRows(layoutItems, contentHeightItemIds, fit && !isMobile);
  return (
    <SeamlessLayoutContext.Provider value={seamless}>
    <div
      className={cn("grid grid-cols-1 sm:grid-cols-12", seamless ? "gap-0" : "gap-3", fit && !isMobile && "h-full")}
      style={gridRows ? { gridTemplateRows: gridRows } : { gridAutoRows: `${PANEL_GRID_ROW_HEIGHT_PX}px` }}
    >
      {layoutItems.map((item, index) => {
        const panelType = panelTypesById[item.id] ?? "empty";
        const stripType = item.kind === "strip" ? resolveStripType(item.stripType) : null;
        const isStrip = stripType !== null;
        const isContentHeight = !isStrip && contentHeightItemIds.has(item.id);
        return (
          <div
            data-live-panel-viewport={item.id}
            data-live-cursor-surface={`panel:${item.id}`}
            key={item.id}
            className={cn("relative", !isContentHeight && "min-h-0")}
            style={{
              gridColumn: isMobile ? "1 / -1" : `${item.x + 1} / span ${item.w}`,
              gridRow: isMobile
                ? isContentHeight
                  ? "auto"
                  : `auto / span ${!isStrip && panelType === "timeline" && context.selectedEncounterIds.length > 1 ? 1 : item.h}`
                : isContentHeight
                  ? `${item.y + 1}`
                  : `${item.y + 1} / span ${item.h}`,
            }}
          >
            {isStrip ? (
              <Strip
                stripType={stripType}
                orientation={item.orientation ?? "horizontal"}
                durationMs={durationMs}
                context={context}
                stripIndex={stablePanelIndexes.get(item.id) ?? index}
                stripId={item.id}
                onStripTypeChange={(nextType) => onStripTypeChange(item.id, nextType)}
                panelOption={panelOptionsById[item.id] ?? null}
                onPanelOptionChange={(nextOption) => onPanelOptionChange(item.id, nextOption)}
                seedFilters={seedFiltersByID[item.id]}
                seedFiltersVersion={seedFiltersVersion}
                onFiltersChange={(filters) => onPanelFiltersChange(item.id, filters)}
              />
            ) : (
              <EventsPanel
                panelType={panelType}
                onPanelTypeChange={(nextType) => onPanelTypeChange(item.id, nextType)}
                durationMs={durationMs}
                context={context}
                panelIndex={stablePanelIndexes.get(item.id) ?? index}
                panelId={item.id}
                onExplainerClick={onExplainerClick}
                showHints={showHints}
                panelOption={panelOptionsById[item.id] ?? null}
                onPanelOptionChange={(nextOption) => onPanelOptionChange(item.id, nextOption)}
                seedFilters={seedFiltersByID[item.id]}
                seedFiltersVersion={seedFiltersVersion}
                onFiltersChange={(filters) => onPanelFiltersChange(item.id, filters)}
              />
            )}
            <LivePanelViewboxes panelId={item.id} />
          </div>
        );
      })}
    </div>
    </SeamlessLayoutContext.Provider>
  );
}

interface PoppedOutLayoutContentProps {
  session: LayoutPopupSession;
  durationMs: number;
  context: PanelContext;
  showHints: boolean;
  actionBarSlots: LayoutActionBarSlots;
  layouts: readonly UserPanelLayout[];
  onExplainerClick: (panelType: EventsPanelType) => void;
}

function PoppedOutLayoutContent({
  session,
  durationMs,
  context,
  showHints,
  actionBarSlots,
  layouts,
  onExplainerClick,
}: PoppedOutLayoutContentProps) {
  const availablePresetLayouts = getAvailablePresetLayouts(context.instance.capabilities ?? []);
  const [layoutItems, setLayoutItems] = useState(() => session.snapshot.layoutItems);
  const [panelTypesById, setPanelTypesById] = useState(() => session.snapshot.panelTypesById);
  const [panelOptionsById, setPanelOptionsById] = useState(() => session.snapshot.panelOptionsById);
  const [seedFiltersById, setSeedFiltersById] = useState(() => session.snapshot.panelFiltersById);
  const [seedFiltersVersion, setSeedFiltersVersion] = useState(1);
  const [activePresetId, setActivePresetId] = useState(session.snapshot.activePresetId);
  const [appearance, setAppearance] = useState(session.snapshot.appearance);
  const viewportHeight = useViewportHeight(session.window);
  const visibleLayoutItems = useMemo(
    () => activePresetId === "map" ? resizeMapPresetForViewport(layoutItems, viewportHeight) : layoutItems,
    [activePresetId, layoutItems, viewportHeight],
  );


  const capabilities = context.instance.capabilities;
  const applyPreset = useCallback((presetId: string) => {
    const preset = presetLayoutById(presetId, capabilities ?? []);
    if (!preset) return;
    if (!isPanelPresetLayout(preset)) {
      // Pages keep the popup's panel layout around for switching back.
      setActivePresetId(presetId);
      return;
    }

    const items = orderLayoutItems(normalizeLayoutItems(preset.layoutItems));
    setLayoutItems(items);
    setPanelTypesById(Object.fromEntries(
      items.map((item) => [item.id, preset.panelTypes[item.id] ?? "empty"]),
    ));
    setPanelOptionsById(Object.fromEntries(
      items.map((item) => [item.id, preset.panelOptions[item.id] ?? null]),
    ));
    setSeedFiltersById({ ...preset.panelFilters });
    setSeedFiltersVersion((version) => version + 1);
    setActivePresetId(presetId);
    setAppearance(readLayoutAppearance(preset));
  }, [capabilities]);

  const castLayout = useCallback((layout: UserPanelLayout) => {
    try {
      const parsed = parsePanelLayout(layout);
      const items = orderLayoutItems(normalizeLayoutItems(parsed.items));
      setLayoutItems(items);
      setPanelTypesById(Object.fromEntries(
        items.map((item) => {
          const candidate = parsed.panelTypesById[item.id] ?? "empty";
          return [item.id, candidate in PANELS || isCustomPanelRef(candidate) || isLuaPanelRef(candidate) ? candidate : "empty"];
        }),
      ));
      setPanelOptionsById(Object.fromEntries(
        items.map((item) => [item.id, parsed.panelOptionsById?.[item.id] ?? null]),
      ));
      const filters = parsed.panelFiltersById ?? {};
      setSeedFiltersById({ ...filters });
      setSeedFiltersVersion((version) => version + 1);
      setActivePresetId(null);
      setAppearance(readLayoutAppearance(parsed));
      toast.success("Cast layout", { description: layout.title });
    } catch {
      toast.error("Failed to cast layout", { description: "Layout payload is invalid." });
    }
  }, []);

  const layoutsById = useMemo(
    () => new Map(layouts.map((layout) => [layout.id, layout])),
    [layouts],
  );

  useEffect(() => {
    const popupWindow = session.window;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.key < "0" || event.key > "9") return;

      const layoutId = actionBarSlots[event.key as keyof LayoutActionBarSlots];
      const layout = layoutId ? layoutsById.get(layoutId) : null;
      if (!layout) return;

      event.preventDefault();
      castLayout(layout);
    };

    popupWindow.addEventListener("keydown", handleKeyDown);
    return () => popupWindow.removeEventListener("keydown", handleKeyDown);
  }, [actionBarSlots, castLayout, layoutsById, session.window]);

  const handlePanelTypeChange = useCallback((itemID: string, type: EventsPanelType) => {
    setPanelTypesById((previous) => ({ ...previous, [itemID]: type }));
    setPanelOptionsById((previous) => ({ ...previous, [itemID]: null }));
    const defaults = PANELS[type]?.defaultFilters ?? [];
    setSeedFiltersById((previous) => ({ ...previous, [itemID]: defaults }));
    setSeedFiltersVersion((version) => version + 1);
    setActivePresetId(null);
  }, []);

  const handleStripTypeChange = useCallback((itemID: string, type: StripType) => {
    setLayoutItems((previous) => previous.map((item) =>
      item.id === itemID && item.kind === "strip"
        ? { ...item, stripType: type, title: STRIPS[type].label }
        : item,
    ));
    setSeedFiltersById((previous) => ({ ...previous, [itemID]: STRIPS[type].defaultFilters ?? [] }));
    setSeedFiltersVersion((version) => version + 1);
    setActivePresetId(null);
  }, []);

  const handlePanelOptionChange = useCallback((itemID: string, option: string | null) => {
    setPanelOptionsById((previous) => ({ ...previous, [itemID]: option }));
    setActivePresetId(null);
  }, []);

  const handlePanelFiltersChange = useCallback(() => {
    setActivePresetId(null);
  }, []);

  // A page in the popup starts from the main window's page state, then runs on
  // its own; its changes are not reported back.
  const popupPreset = activePresetId ? PRESET_LAYOUTS_BY_ID[activePresetId] : null;
  const popupPageType = popupPreset?.kind === "page" ? popupPreset.pageType : null;
  const popupPageState = useMemo(
    () => ({ initial: session.snapshot.pageState, onChange: () => {} }),
    [session.snapshot.pageState],
  );

  return (
    <PortalContainerProvider container={session.container}>
      <div className="min-h-screen bg-background text-foreground p-3">
        <div className="sticky top-0 z-40 mb-3 border-b border-border bg-background/95 pb-2 pt-1 backdrop-blur">
          <div className="flex gap-1 overflow-x-auto styled-scrollbar">
            {availablePresetLayouts.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={cn(
                  "px-3 py-1.5 text-sm font-medium rounded-md whitespace-nowrap transition-colors",
                  activePresetId === preset.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted",
                )}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        {popupPageType ? (
          <InstanceContentPage pageType={popupPageType} context={context} durationMs={durationMs} pageState={popupPageState} />
        ) : (
          <PanelTimingProvider panelCount={renderableLayoutItems(visibleLayoutItems).length}>
            <ChartDataRegistryProvider>
              <EventsPanelGrid
                layoutItems={visibleLayoutItems}
                panelTypesById={panelTypesById}
                panelOptionsById={panelOptionsById}
                seedFiltersByID={seedFiltersById}
                seedFiltersVersion={seedFiltersVersion}
                durationMs={durationMs}
                context={context}
                showHints={showHints}
                isMobile={false}
                onPanelTypeChange={handlePanelTypeChange}
                onStripTypeChange={handleStripTypeChange}
                onPanelOptionChange={handlePanelOptionChange}
                onPanelFiltersChange={handlePanelFiltersChange}
                onExplainerClick={onExplainerClick}
                seamless={appearance.seamless}
              />
            </ChartDataRegistryProvider>
          </PanelTimingProvider>
        )}
      </div>
    </PortalContainerProvider>
  );
}

// ============================================================================
// EncounterDetail component
// ============================================================================

interface EncounterDetailProps {
  instance: Instance;
  encounters: Encounter[];
  players: Record<string, InstancePlayer>;
  canInvalidateRankings?: boolean;
  entitySelection: EntitySelection;
  layoutItems: GridEditorItem[];
  panelTypesById: Record<string, EventsPanelType>;
  panelOptionsById: Record<string, string | null>;
  seedFiltersByID: Record<string, PanelFilter[]>;
  seedFiltersVersion: number;
  onPanelTypeChange: (itemID: string, type: EventsPanelType) => void;
  onStripTypeChange: (itemID: string, type: StripType) => void;
  onPanelOptionChange: (itemID: string, option: string | null) => void;
  onPanelFiltersChange: (itemID: string, filters: PanelFilter[]) => void;
  onToggleEnemy: (enemyId: string) => void;
  onSelectEnemies: (enemyIds: string[]) => void;
  onTogglePlayer: (playerId: string) => void;
  onTogglePlayers: (playerIds: string[]) => void;
  onClearSelection: () => void;
  onSelectEncounters: (encounterIds: string[]) => void;
  /** Callback when user clicks the explainer button on a panel */
  onExplainerClick: (panelType: EventsPanelType) => void;
  /** Whether to show helpful hints (tooltips, help icons) */
  showHints: boolean;
  isMobile: boolean;
  /** Currently active preset ID (null if custom layout) */
  activePresetId: string | null;
  layoutAppearance: LayoutAppearance;
  /** Focus mode: only the preset row and the layout, filling the screen. */
  focused: boolean;
  onFocusedChange: (focused: boolean) => void;
  /** Extra actions shown left of Exit focus while focused. */
  focusActions?: React.ReactNode;
  /** Opens the Replay controls (desktop), e.g. from the mini map. */
  onOpenReplay?: () => void;
  /** Reopen the encounter sidebar without reserving a layout column. */
  onShowSidebar?: () => void;
  /** Mobile: opens the encounter list from the selector bar, where people look first. */
  onOpenEncounters?: () => void;
  /** Full-page content owned by the active layout, or null for a panel grid. */
  pageType: InstancePageType | null;
  /** Share-link and live-session state binding for the active page. */
  pageState: PageStateBinding;
  /** Callback when user clicks a preset tab */
  onPresetChange: (presetId: string) => void;
  /** Popup hosting the complete panel grid, when the layout is popped out. */
  layoutPopup: LayoutPopupSession | null;
  actionBarSlots: LayoutActionBarSlots;
  layouts: readonly UserPanelLayout[];
  /** Enters layout Edit Mode; omitted when the layout can't be edited here. */
  onEditLayout?: () => void;
  /** Present while in layout Edit Mode: the grid is replaced by the editor. */
  layoutEditor?: {
    controller: LayoutDraftController;
    dirty: boolean;
    onCancel: () => void;
    onDone: () => void;
    onSave: () => void;
  };
}

/** Short class label for the unit picker; Warlock gets LOK so it doesn't collide with Warrior's WAR. */
function classAbbreviation(className: string): string {
  return className === "WARLOCK" ? "LOK" : className.slice(0, 3);
}

function EncounterDetail({
  instance,
  encounters,
  players,
  canInvalidateRankings,
  entitySelection,
  layoutItems,
  panelTypesById,
  panelOptionsById,
  seedFiltersByID,
  seedFiltersVersion,
  onPanelTypeChange,
  onStripTypeChange,
  onPanelOptionChange,
  onPanelFiltersChange,
  onToggleEnemy,
  onSelectEnemies,
  onTogglePlayer,
  onTogglePlayers,
  onClearSelection,
  onSelectEncounters,
  onExplainerClick,
  showHints,
  isMobile,
  activePresetId,
  layoutAppearance,
  focused,
  onFocusedChange,
  focusActions,
  onOpenReplay,
  onShowSidebar,
  onOpenEncounters,
  pageType,
  pageState,
  onPresetChange,
  layoutPopup,
  actionBarSlots,
  layouts,
  onEditLayout,
  layoutEditor,
}: EncounterDetailProps) {
  const availablePresetLayouts = getAvailablePresetLayouts(instance.capabilities ?? [], isMobile);
  const viewportHeight = useViewportHeight(typeof window === "undefined" ? null : window);
  const visibleLayoutItems = useMemo(
    () => activePresetId === "map" && !isMobile
      ? resizeMapPresetForViewport(layoutItems, viewportHeight)
      : layoutItems,
    [activePresetId, isMobile, layoutItems, viewportHeight],
  );
  // Active tab and collapsible state
  const [activeTab, setActiveTab] = useState<'enemies' | 'players'>('enemies');
  const [isEntityPanelOpen, setIsEntityPanelOpenState] = useState(false);
  const [layoutGalleryOpen, setLayoutGalleryOpen] = useState(false);
  const [unitQuery, setUnitQuery] = useState("");
  const entityAnchorRef = useRef<HTMLDivElement>(null);
  const setIsEntityPanelOpen = useCallback((open: boolean) => {
    setIsEntityPanelOpenState(open);
    if (!open) setUnitQuery("");
  }, []);
  // Clicking a tab opens the picker on it; clicking the open tab again closes it.
  const handleEntityTabClick = (tab: 'enemies' | 'players') => {
    if (tab === activeTab && isEntityPanelOpen) {
      setIsEntityPanelOpen(false);
      return;
    }
    setActiveTab(tab);
    setIsEntityPanelOpen(true);
  };
  // Merge enemies across all selected encounters
  const mergedEnemies = mergeEnemies(encounters);

  // Group enemies by name for compact display
  interface EnemyGroup {
    name: string;
    boss: boolean;
    killed: boolean;
    totalDamageTaken: number;
    enemies: MergedEnemy[];
  }

  const enemyGroups = useMemo((): EnemyGroup[] => {
    const groupMap = new Map<string, EnemyGroup>();
    for (const enemy of mergedEnemies) {
      const existing = groupMap.get(enemy.name);
      if (existing) {
        existing.enemies.push(enemy);
        existing.totalDamageTaken += enemy.damageTaken;
        existing.killed = existing.killed && enemy.killed;
        existing.boss = existing.boss || enemy.boss;
      } else {
        groupMap.set(enemy.name, {
          name: enemy.name,
          boss: enemy.boss,
          killed: enemy.killed,
          totalDamageTaken: enemy.damageTaken,
          enemies: [enemy],
        });
      }
    }
    return Array.from(groupMap.values()).sort((a, b) => {
      // Bosses first, then by damage taken
      if (a.boss !== b.boss) return a.boss ? -1 : 1;
      return b.totalDamageTaken - a.totalDamageTaken;
    });
  }, [mergedEnemies]);

  const toggleEnemyGroup = useCallback((groupEnemyIds: string[]) => {
    const currentEnemies = entitySelection.enemyIds;
    const allSelected = groupEnemyIds.every(id => currentEnemies.has(id));
    if (allSelected) {
      // Remove all group members from selection
      const next = new Set(currentEnemies);
      for (const id of groupEnemyIds) next.delete(id);
      onSelectEnemies(Array.from(next));
    } else {
      // Add all group members to selection
      const next = new Set(currentEnemies);
      for (const id of groupEnemyIds) next.add(id);
      onSelectEnemies(Array.from(next));
    }
  }, [entitySelection.enemyIds, onSelectEnemies]);


  
  const totalDurationMs = useMemo(() => {
    return encounters.reduce((acc, enc) => {
      const start = new Date(enc.start_time).getTime();
      const end = new Date(enc.end_time).getTime();
      return acc + (end - start);
    }, 0);
  }, [encounters]);
  
  // Compute elapsed time (from first encounter start to last encounter end)
  const elapsedTimeMs = useMemo(() => {
    if (encounters.length <= 1) return null;
    const startTimes = encounters.map(e => new Date(e.start_time).getTime());
    const endTimes = encounters.map(e => new Date(e.end_time).getTime());
    return Math.max(...endTimes) - Math.min(...startTimes);
  }, [encounters]);
  
  const selectedEncounterIDs = useMemo(() => encounters.map((e) => e.id), [encounters]);

  // Defer entity selection for panels so the chip UI updates immediately
  const deferredEntitySelection = useDeferredValue(entitySelection);

  // Build PanelContext for EventsPanels (uses deferred selection)
  const panelContext: PanelContext = useMemo(
    () => ({
      instance,
      canInvalidateRankings,
      selectedEncounterIds: selectedEncounterIDs,
      entitySelection: deferredEntitySelection,
      onSelectEncounters,
      onApplyPreset: onPresetChange,
      onOpenReplay,
      onTogglePlayer,
      onTogglePlayers,
    }),
    [
      instance,
      canInvalidateRankings,
      selectedEncounterIDs,
      deferredEntitySelection,
      onSelectEncounters,
      onPresetChange,
      onOpenReplay,
      onTogglePlayer,
      onTogglePlayers,
    ],
  );
  
  // Helper to check if an enemy is selected
  const isEnemySelected = (id: string) => entitySelection.enemyIds.has(id);
  
  // Helper to check if a player is selected
  const isPlayerSelected = (id: string) => entitySelection.playerIds.has(id);
  
  // Class display order (roughly by armor type / role)
  const CLASS_ORDER = [
    "WARRIOR", "ROGUE", "HUNTER", 
    "MAGE", "WARLOCK", "DEATHKNIGHT", 
    "PRIEST", "DRUID", "SHAMAN", "PALADIN",
    "UNKNOWN"
  ];
  
  // Build player list and group by class
  const playerList = Object.entries(players).map(([guid, player]) => ({
    guid,
    ...player,
  }));
  
  // Group players by class
  const playersByClass = useMemo(() => {
    const byClass = new Map<string, typeof playerList>();
    for (const player of playerList) {
      const cls = player.class.toUpperCase();
      if (!byClass.has(cls)) {
        byClass.set(cls, []);
      }
      byClass.get(cls)!.push(player);
    }
    // Sort players within each class alphabetically
    for (const players of byClass.values()) {
      players.sort((a, b) => a.name.localeCompare(b.name));
    }
    // Return classes in predefined order
    return CLASS_ORDER
      .filter(cls => byClass.has(cls))
      .map(cls => ({ className: cls, players: byClass.get(cls)! }));
  }, [playerList]);
  
  // Has any selection
  const hasSelection = entitySelection.enemyIds.size > 0 || entitySelection.playerIds.size > 0;
  
  // Selection counts for display
  const selectedEnemyCount = entitySelection.enemyIds.size;
  const selectedPlayerCount = entitySelection.playerIds.size;
  const totalSelectionCount = selectedEnemyCount + selectedPlayerCount;

  const normalizedQuery = unitQuery.trim().toLowerCase();
  const visibleEnemyGroups = normalizedQuery
    ? enemyGroups.filter((group) => group.name.toLowerCase().includes(normalizedQuery))
    : enemyGroups;
  const visiblePlayersByClass = normalizedQuery
    ? playersByClass
        .map(({ className, players: classPlayers }) => ({
          className,
          players: classPlayers.filter((p) => p.name.toLowerCase().includes(normalizedQuery)),
        }))
        .filter(({ players: classPlayers }) => classPlayers.length > 0)
    : playersByClass;
  // Enter in the search box toggles the match when there is exactly one.
  const toggleOnlyMatch = () => {
    if (activeTab === "players") {
      const matches = visiblePlayersByClass.flatMap((c) => c.players);
      if (matches.length === 1) onTogglePlayer(matches[0].guid);
    } else if (visibleEnemyGroups.length === 1) {
      const group = visibleEnemyGroups[0];
      if (group.enemies.length === 1) onToggleEnemy(group.enemies[0].id);
      else toggleEnemyGroup(group.enemies.map((e) => e.id));
    }
  };

  // Select/deselect any player from its entity menu (Alt+click or a row's ⋯), anywhere on the page.
  const selectPlayerActions: EntityActionProvider = (entity) => {
    if (entity.kind !== "character" || !players[entity.guid]) return [];
    const selected = entitySelection.playerIds.has(entity.guid);
    return [{
      id: "select-unit",
      label: selected ? `Deselect ${entity.name}` : `Select ${entity.name}`,
      icon: selected ? UserMinus : UserCheck,
      onSelect: () => onTogglePlayer(entity.guid),
    }];
  };

  const pickerDone = (
    <PopoverPrimitive.Close asChild>
      <Button size="sm" className="ml-auto h-7 shrink-0 gap-1 px-3">
        <Check className="h-3.5 w-3.5" />
        Done
      </Button>
    </PopoverPrimitive.Close>
  );

  // Selected encounters are shown in the sidebar; only durations are surfaced here.
  const durations = (
    <div className={cn("flex items-center whitespace-nowrap text-muted-foreground", isMobile ? "gap-3 text-xs" : "gap-4 text-sm")}>
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="flex items-center gap-1.5">
                <Clock className="h-4 w-4" />
                <span>{formatDurationMs(totalDurationMs)}</span>
                {elapsedTimeMs !== null && <span className="text-xs opacity-60">combat</span>}
              </div>
            </TooltipTrigger>
            <TooltipContent
              className="pointer-events-none !border-white/10 !bg-zinc-950 !text-zinc-100 shadow-xl"
              sideOffset={6}
              hideArrow
            >
              {elapsedTimeMs !== null
                ? "Sum of all encounter durations (active combat time)"
                : "Encounter duration"
              }
            </TooltipContent>
          </Tooltip>
          {elapsedTimeMs !== null && (
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1.5">
                  <Clock className="h-4 w-4" />
                  <span>{formatDurationMs(elapsedTimeMs)}</span>
                  <span className="text-xs opacity-60">elapsed</span>
                </div>
              </TooltipTrigger>
              <TooltipContent
                className="pointer-events-none !border-white/10 !bg-zinc-950 !text-zinc-100 shadow-xl"
                sideOffset={6}
                hideArrow
              >
                Total time from first encounter start to last encounter end
              </TooltipContent>
            </Tooltip>
          )}
    </div>
  );

  return (
    <EntityActionScope actions={selectPlayerActions}>
    <div className={cn("flex-1 min-w-0", focused && "flex min-h-0 flex-col")}>
      {!focused && (<>
      {/* Entity selection - Enemies and Players tabs; the lists open in a popover over the page. */}
      <Tabs value={activeTab} onValueChange={() => {}} className="mb-3 flex-row items-start gap-3">
        {!focused && onShowSidebar && (
          <Button
            variant="outline"
            size="icon"
            onClick={onShowSidebar}
            title="Show encounter sidebar"
            aria-label="Show encounter sidebar"
            className={cn("shrink-0 bg-card text-foreground shadow-sm hover:text-foreground", isMobile ? "mt-[13px]" : "mt-[17px]")}
          >
            <PanelLeft className="h-5 w-5" />
          </Button>
        )}
        <PopoverPrimitive.Root open={isEntityPanelOpen} onOpenChange={setIsEntityPanelOpen}>
          <PopoverPrimitive.Anchor asChild>
          <Card ref={entityAnchorRef} className={cn("min-w-0 flex-1", isMobile ? "p-3 gap-2" : "p-4")} data-help-entity-panel>
            <div className="flex items-center justify-between gap-3">
              <div className={cn("flex items-center gap-3", isMobile && "min-w-0 flex-1")}>
                <TabsList className={cn("h-auto gap-2 bg-transparent p-0", isMobile && "grid w-full grid-cols-3 items-stretch")}>
                  {isMobile && onOpenEncounters && (
                    <button type="button" onClick={onOpenEncounters} className={cn(MOBILE_SELECTOR_BUTTON, "border-primary/50 bg-primary-darker hover:bg-primary-darker/90")}>
                      <span className={cn(MOBILE_SELECTOR_LABEL, "text-primary-foreground/75")}><List className="h-4 w-4" />Encounters</span>
                      <span className={MOBILE_SELECTOR_VALUE}>
                        {encounters.length === 1 ? encounters[0].name : selectionSummary(encounters.length === instance.encounters.length ? 0 : encounters.length, instance.encounters.length)}
                      </span>
                    </button>
                  )}
                  <TabsTrigger
                    value="enemies"
                    className={cn(ENTITY_TAB_TRIGGER, isMobile ? MOBILE_SELECTOR_BUTTON : "h-8 gap-1.5 px-3")}
                    data-picker-open={isEntityPanelOpen && activeTab === "enemies" ? "" : undefined}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleEntityTabClick("enemies")}
                  >
                    {isMobile ? (<>
                      <span className={MOBILE_SELECTOR_LABEL}><Skull className="h-4 w-4" />Enemies</span>
                      <span className={cn(MOBILE_SELECTOR_VALUE, selectedEnemyCount > 0 && "text-primary")}>{selectionSummary(selectedEnemyCount, mergedEnemies.length)}</span>
                    </>) : (<>
                    <Skull className="h-4 w-4" />
                    Enemies ({mergedEnemies.length})
                    {selectedEnemyCount > 0 && (
                      <span className="ml-1 px-1.5 py-0.5 text-xs bg-primary/20 text-primary rounded-full">
                        {selectedEnemyCount}
                      </span>
                    )}
                  <ChevronDown className={cn("ml-0.5 h-3.5 w-3.5 text-muted-foreground transition-transform duration-200", isEntityPanelOpen && activeTab === "enemies" && "rotate-180 text-primary")} />
                    </>)}
                  </TabsTrigger>
                  <TabsTrigger
                    value="players"
                    className={cn(ENTITY_TAB_TRIGGER, isMobile ? MOBILE_SELECTOR_BUTTON : "h-8 gap-1.5 px-3")}
                    data-picker-open={isEntityPanelOpen && activeTab === "players" ? "" : undefined}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleEntityTabClick("players")}
                  >
                    {isMobile ? (<>
                      <span className={MOBILE_SELECTOR_LABEL}><Users className="h-4 w-4" />Players</span>
                      <span className={cn(MOBILE_SELECTOR_VALUE, selectedPlayerCount > 0 && "text-primary")}>{selectionSummary(selectedPlayerCount, playerList.length)}</span>
                    </>) : (<>
                    <Users className="h-4 w-4" />
                    Players ({playerList.length})
                    {selectedPlayerCount > 0 && (
                      <span className="ml-1 px-1.5 py-0.5 text-xs bg-primary/20 text-primary rounded-full">
                        {selectedPlayerCount}
                      </span>
                    )}
                  <ChevronDown className={cn("ml-0.5 h-3.5 w-3.5 text-muted-foreground transition-transform duration-200", isEntityPanelOpen && activeTab === "players" && "rotate-180 text-primary")} />
                    </>)}
                  </TabsTrigger>
                </TabsList>
                {showHints && !isMobile && (
                  <HintTooltip>
                    <TooltipTrigger asChild>
                      <button className="text-muted-foreground/50 hover:text-muted-foreground">
                        <HelpCircle className="h-3.5 w-3.5" />
                        <span className="sr-only">Entity filtering tips</span>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="max-w-[200px]">
                      <RandomTip id="entity-panel" tips={ENTITY_TIPS} />
                    </TooltipContent>
                  </HintTooltip>
                )}
                {hasSelection && !isMobile && (
                  <button
                    onClick={onClearSelection}
                    className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-destructive border border-destructive/40 bg-destructive/10 hover:text-destructive-foreground hover:bg-destructive/90 transition-colors"
                  >
                    Clear ({totalSelectionCount})
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                {!isMobile && durations}
              </div>
            </div>
            {/* Mobile: the header already shows the whole raid's durations, so only repeat them for a narrower selection. */}
            {isMobile && (encounters.length < instance.encounters.length || hasSelection) && (
              <div className="flex items-center justify-between gap-2">
                {encounters.length < instance.encounters.length ? durations : <span />}
                {hasSelection && (
                  <button
                    onClick={onClearSelection}
                    className="rounded border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive"
                  >
                    Clear ({totalSelectionCount})
                  </button>
                )}
              </div>
            )}
          </Card>
          </PopoverPrimitive.Anchor>

          <PopoverPrimitive.Portal>
            <PopoverPrimitive.Content
              side="bottom"
              align="start"
              sideOffset={6}
              collisionPadding={16}
              style={{ width: "var(--radix-popper-anchor-width)" }}
              onOpenAutoFocus={(e) => {
                if (isMobile) e.preventDefault();
              }}
              onInteractOutside={(e) => {
                // The tab bar drives the picker itself; clicks there must not dismiss it first.
                if (entityAnchorRef.current?.contains(e.target as Node)) e.preventDefault();
              }}
              className={cn(
                "z-40 flex max-h-[min(60vh,32rem)] flex-col overflow-hidden rounded-lg border border-primary/50 bg-[oklch(0.315_0_0)] text-card-foreground shadow-[0_18px_50px_-8px_rgba(0,0,0,0.75)] ring-1 ring-black/40",
                "animate-in fade-in-0 slide-in-from-top-1",
                "data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
              )}
            >
            <EntityActionScope actions={selectPlayerActions}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-black/15 px-3 py-2">
                <label className={cn("flex flex-1 items-center gap-2 rounded-md border border-border bg-background/60 px-2 py-1 focus-within:border-primary/60", isMobile ? "min-w-0" : "min-w-48")}>
                  <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <input
                    value={unitQuery}
                    onChange={(e) => setUnitQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") toggleOnlyMatch();
                    }}
                    placeholder={activeTab === "players" ? "Search players…" : "Search enemies…"}
                    className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                  />
                  {unitQuery && (
                    <button onClick={() => setUnitQuery("")} aria-label="Clear search" className="text-muted-foreground hover:text-foreground">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </label>
                {/* Mobile: Done sits beside the search so it never wraps onto a line of its own. */}
                {isMobile && pickerDone}
                {isMobile && <div className="basis-full" />}
                {activeTab === "players" ? (
                  <PlayerRoleShortcuts context={panelContext} isSelected={isPlayerSelected} onTogglePlayers={onTogglePlayers} />
                ) : (
                  mergedEnemies.some(e => e.boss) && (
                    <button
                      onClick={() => onSelectEnemies(mergedEnemies.filter(e => e.boss).map(e => e.id))}
                      className="flex items-center gap-1 rounded border border-border bg-muted/40 px-2 py-0.5 text-xs transition-colors hover:bg-muted"
                    >
                      <Crown className="h-3 w-3 text-yellow-500" />
                      Select Bosses
                    </button>
                  )
                )}
                {!isMobile && pickerDone}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto styled-scrollbar p-3">
                <TabsContent value="enemies" className="mt-0">
                  <div className="flex flex-wrap gap-2">
                    {visibleEnemyGroups.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        {normalizedQuery ? "No enemies match" : "No enemies in this encounter"}
                      </p>
                    ) : (
                      visibleEnemyGroups.map((group) => {
                        // Single enemy — render as before, no grouping chrome
                        if (group.enemies.length === 1) {
                          const enemy = group.enemies[0];
                          const isSelected = isEnemySelected(enemy.id);
                          const colors = statusColors[getEnemyStatus(enemy)];
                          const btn = (
                            <button
                              key={enemy.id}
                              onClick={() => onToggleEnemy(enemy.id)}
                              className={cn(
                                "flex items-center gap-1.5 px-2 py-1 rounded text-xs cursor-pointer transition-all",
                                `${colors.bg} border ${colors.border}`,
                                isSelected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                                hasSelection && !isSelected && "opacity-50"
                              )}
                            >
                              <span className={cn(
                                "w-1.5 h-1.5 rounded-full flex-shrink-0",
                                colors.dot
                              )} />
                              {enemy.boss && (
                                <Crown className="h-3 w-3 text-yellow-500 flex-shrink-0" />
                              )}
                              <span className="font-medium">{enemy.name}</span>
                            </button>
                          );
                          if (isMobile) return btn;
                          return (
                            <HintTooltip key={enemy.id}>
                              <TooltipTrigger asChild>
                                {btn}
                              </TooltipTrigger>
                              <TooltipContent side="bottom" hideArrow className="p-3 bg-card text-card-foreground border border-border">
                                {formatPeriodsTooltip(enemy.id, enemy.periods)}
                              </TooltipContent>
                            </HintTooltip>
                          );
                        }

                        // Multi-enemy group — popover to expand individuals
                        const groupIds = group.enemies.map(e => e.id);
                        const allSelected = groupIds.every(id => isEnemySelected(id));
                        const someSelected = !allSelected && groupIds.some(id => isEnemySelected(id));
                        const selectedCount = groupIds.filter(id => isEnemySelected(id)).length;
                        const grpColors = statusColors[getGroupStatus(group.enemies)];
                        return (
                          <PopoverPrimitive.Root key={group.name}>
                            <PopoverPrimitive.Trigger asChild>
                              <button
                                className={cn(
                                  "flex items-center gap-1.5 px-2 py-1 rounded text-xs cursor-pointer transition-all",
                                  `${grpColors.bg} border ${grpColors.border}`,
                                  allSelected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                                  someSelected && "ring-2 ring-primary/50 ring-offset-1 ring-offset-background",
                                  hasSelection && !allSelected && !someSelected && "opacity-50"
                                )}
                              >
                                <span className={cn(
                                  "w-1.5 h-1.5 rounded-full flex-shrink-0",
                                  grpColors.dot
                                )} />
                                {group.boss && (
                                  <Crown className="h-3 w-3 text-yellow-500 flex-shrink-0" />
                                )}
                                <span className="font-medium">{group.name}</span>
                                <span className="text-muted-foreground ml-0.5">
                                  {someSelected ? `${selectedCount}/` : "×"}{group.enemies.length}
                                </span>
                              </button>
                            </PopoverPrimitive.Trigger>
                            <PopoverPrimitive.Portal>
                              <PopoverPrimitive.Content
                                side="bottom"
                                align="start"
                                sideOffset={4}
                                avoidCollisions
                                collisionPadding={16}
                                className={cn(
                                  "z-50 rounded-lg border-2 border-border/80 bg-card text-card-foreground shadow-xl overflow-y-auto styled-scrollbar p-2",
                                  "animate-in fade-in-0 zoom-in-95",
                                  "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
                                  isMobile
                                    ? "max-w-[calc(100vw-2rem)] max-h-[50vh]"
                                    : "w-64 max-h-72"
                                )}
                              >
                                <div className="flex items-center justify-between mb-2 px-1">
                                  <span className="text-xs font-semibold">{group.name}</span>
                                  <div className="flex items-center gap-2">
                                    <button
                                      onClick={() => toggleEnemyGroup(groupIds)}
                                      className="text-2xs text-muted-foreground hover:text-foreground transition-colors"
                                    >
                                      {allSelected ? "Deselect all" : "Select all"}
                                    </button>
                                    <PopoverPrimitive.Close asChild>
                                      <button className="text-2xs text-red-400 hover:text-red-300 transition-colors">
                                        Close
                                      </button>
                                    </PopoverPrimitive.Close>
                                  </div>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {group.enemies.map((enemy, idx) => {
                                    const isSelected = isEnemySelected(enemy.id);
                                    const eColors = statusColors[getEnemyStatus(enemy)];
                                    const btn = (
                                      <button
                                        key={enemy.id}
                                        onClick={() => onToggleEnemy(enemy.id)}
                                        className={cn(
                                          "flex items-center gap-1.5 px-2 py-1 rounded text-xs cursor-pointer transition-all",
                                          `${eColors.bgLight} border ${eColors.borderLight}`,
                                          isSelected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                                          hasSelection && !isSelected && "opacity-50"
                                        )}
                                      >
                                        <span className={cn(
                                          "w-1.5 h-1.5 rounded-full flex-shrink-0",
                                          eColors.dot
                                        )} />
                                        <span className="font-medium">{enemy.name} #{idx + 1}</span>
                                      </button>
                                    );
                                    if (isMobile) return btn;
                                    return (
                                      <HintTooltip key={enemy.id}>
                                        <TooltipTrigger asChild>
                                          {btn}
                                        </TooltipTrigger>
                                        <TooltipContent side="bottom" hideArrow className="p-3 bg-card text-card-foreground border border-border">
                                          {formatPeriodsTooltip(enemy.id, enemy.periods)}
                                        </TooltipContent>
                                      </HintTooltip>
                                    );
                                  })}
                                </div>
                              </PopoverPrimitive.Content>
                            </PopoverPrimitive.Portal>
                          </PopoverPrimitive.Root>
                        );
                      })
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="players" className="mt-0">
                  {visiblePlayersByClass.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {normalizedQuery ? "No players match" : "No players in this instance"}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-x-3 gap-y-2">
                      {visiblePlayersByClass.map(({ className, players: classPlayers }) => (
                        <div key={className} className="flex items-center gap-1">
                          {showHints ? (
                            <HintTooltip>
                              <TooltipTrigger asChild>
                                <span 
                                  className="text-2xs font-medium cursor-pointer hover:underline"
                                  style={{ color: `var(--color-class-${className.toLowerCase()})` }}
                                  onClick={() => onTogglePlayers(classPlayers.map(p => p.guid))}
                                >
                                  {classAbbreviation(className)}:
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="max-w-[180px]">
                                <RandomTip id={`class-${className}`} tips={CLASS_TOGGLE_TIPS} />
                              </TooltipContent>
                            </HintTooltip>
                          ) : (
                            <span 
                              className="text-2xs font-medium cursor-pointer hover:underline"
                              style={{ color: `var(--color-class-${className.toLowerCase()})` }}
                              onClick={() => onTogglePlayers(classPlayers.map(p => p.guid))}
                              title={`Toggle all ${className.toLowerCase()}s`}
                            >
                              {classAbbreviation(className)}:
                            </span>
                          )}
                          {classPlayers.map((player) => {
                            const isSelected = isPlayerSelected(player.guid);
                            return (
                              <HintTooltip key={player.guid}>
                                <TooltipTrigger asChild>
                                  <button
                                    {...instanceEntityAttributes(instance, player.guid)}
                                    onClick={() => onTogglePlayer(player.guid)}
                                    className={cn(
                                      "flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer transition-all",
                                      "bg-muted/50 border border-border hover:bg-muted",
                                      isSelected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                                      hasSelection && !isSelected && "opacity-50"
                                    )}
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full flex-shrink-0"
                                      style={{ backgroundColor: `var(--color-class-${player.class.toLowerCase()})` }}
                                    />
                                    <span
                                      className="font-medium"
                                      style={{ color: `var(--color-class-${player.class.toLowerCase()})` }}
                                    >
                                      {player.name}
                                    </span>
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent side="bottom" hideArrow className="p-3 bg-card text-card-foreground border">
                                  <div className="space-y-2 max-w-xs">
                                    <div className="font-medium border-b border-border pb-1 flex items-center gap-2">
                                      <span
                                        className="w-2 h-2 rounded-full flex-shrink-0"
                                        style={{ backgroundColor: `var(--color-class-${player.class.toLowerCase()})` }}
                                      />
                                      <span
                                        {...instanceEntityAttributes(instance, player.guid)}
                                        style={{ color: `var(--color-class-${player.class.toLowerCase()})` }}
                                      >
                                        {player.name}
                                      </span>
                                      <span className="text-muted-foreground text-xs font-normal">
                                        {formatRaceLabel(player.race)} {formatClassLabel(player.class)}
                                      </span>
                                    </div>
                                    {getArmoryUrl(instance, player.guid) && (
                                      <Link
                                        to={getArmoryUrl(instance, player.guid)!}
                                        className="text-xs text-primary hover:underline flex items-center gap-1"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <ExternalLink className="h-3 w-3" />
                                        View Armory
                                      </Link>
                                    )}
                                    <details className="text-xs text-muted-foreground">
                                      <summary className="cursor-pointer hover:text-foreground">Debug</summary>
                                      <div className="font-mono mt-1">{player.guid}</div>
                                    </details>
                                  </div>
                                </TooltipContent>
                              </HintTooltip>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>
              </div>
            </EntityActionScope>
            </PopoverPrimitive.Content>
          </PopoverPrimitive.Portal>
        </PopoverPrimitive.Root>
      </Tabs>
      </>)}

      {/* Preset layout tabs */}
      <div className={cn("@container flex shrink-0 items-start gap-1 pb-1 pt-1", focused ? "mb-2" : "mb-3")}>
        <div className={cn("flex min-w-0 flex-1 gap-1", !isMobile && "flex-wrap")}>
        {focused && onShowSidebar && (
          <button
            type="button"
            onClick={onShowSidebar}
            title="Show sidebar"
            className="flex shrink-0 items-center rounded-md px-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <PanelLeft className="h-4 w-4" />
            <span className="sr-only">Show sidebar</span>
          </button>
        )}
        {/* Mobile: a few layouts as equal tabs and every layout in the Layouts gallery, so nothing scrolls off screen. */}
        {(isMobile ? mobileInlinePresets(availablePresetLayouts, activePresetId) : availablePresetLayouts).map((preset, index) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onPresetChange(preset.id)}
            disabled={Boolean(layoutEditor)}
            title={layoutEditor ? "Finish editing the layout to switch presets" : undefined}
            className={cn(
              "py-1.5 text-sm font-medium rounded-md whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50",
              // Mobile: only the active tab may shrink (long names); the last one drops on very narrow phones.
              isMobile ? cn("px-2.5", activePresetId === preset.id ? "min-w-0 truncate" : "shrink-0", index === MOBILE_INLINE_PRESETS - 1 && "@max-[21rem]:hidden") : "px-3",
              activePresetId === preset.id
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-muted",
            )}
          >
            {preset.label}
          </button>
        ))}
        {isMobile && availablePresetLayouts.length > MOBILE_INLINE_PRESETS && (
          <PopoverPrimitive.Root open={layoutGalleryOpen} onOpenChange={setLayoutGalleryOpen}>
            <PopoverPrimitive.Trigger asChild>
              <Button size="sm" disabled={Boolean(layoutEditor)} title="All layouts" aria-label="All layouts" className="ml-auto h-auto shrink-0 gap-1 border border-primary/50 px-2.5 py-1.5">
                <LayoutGrid className="h-4 w-4" />
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", layoutGalleryOpen && "rotate-180")} />
              </Button>
            </PopoverPrimitive.Trigger>
            <PopoverPrimitive.Portal>
              <PopoverPrimitive.Content
                align="end"
                sideOffset={6}
                collisionPadding={16}
                className="z-40 w-[calc(100vw-2rem)] max-w-md rounded-lg border border-primary/50 bg-[oklch(0.315_0_0)] p-2 text-card-foreground shadow-[0_18px_50px_-8px_rgba(0,0,0,0.75)]"
              >
                <div className="grid grid-cols-3 gap-2">
                  {availablePresetLayouts.map((preset) => {
                    const Icon = PRESET_ICONS[preset.id] ?? LayoutPanelTop;
                    const active = preset.id === activePresetId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onPresetChange(preset.id);
                          setLayoutGalleryOpen(false);
                        }}
                        className={cn(
                          "flex h-20 flex-col items-center justify-center gap-1.5 rounded-md border px-1 text-center text-xs font-medium leading-tight transition-colors",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-muted/40 text-foreground active:bg-muted",
                        )}
                      >
                        <Icon className={cn("h-6 w-6 shrink-0", !active && "text-muted-foreground")} />
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </PopoverPrimitive.Content>
            </PopoverPrimitive.Portal>
          </PopoverPrimitive.Root>
        )}
        </div>
        {pageType && <PageModeIndicator presets={availablePresetLayouts} onPresetChange={onPresetChange} />}
        {!isMobile && (
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {focused && focusActions}
          {onEditLayout && !layoutEditor && (
            <button
              type="button"
              onClick={onEditLayout}
              title="Edit layout: move, resize, add, and remove panels (Shift+E)"
              className="flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Pencil className="h-4 w-4" />
              <span className="hidden @min-[70rem]:inline">Edit layout</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onFocusedChange(!focused)}
            title={focused ? "Exit focus (Esc)" : "Focus: hide everything but the encounters and the layout (Shift+F; Ctrl+Shift+F for fullscreen too)"}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              focused
                ? "text-red-400 hover:bg-red-500/10 hover:text-red-300"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {focused ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            <span className="hidden @min-[70rem]:inline">{focused ? "Exit focus" : "Focus"}</span>
          </button>
          </div>
        )}
      </div>

      {pageType ? (
        <InstanceContentPage pageType={pageType} context={panelContext} durationMs={totalDurationMs} pageState={pageState} />
      ) : (
        <PanelTimingProvider panelCount={renderableLayoutItems(visibleLayoutItems).length}>
          <PanelTimingResetter encounters={encounters} />

          <PortalContainerProvider container={typeof document === "undefined" ? null : document.body}>
            {layoutEditor ? (
              <div className={cn("space-y-3", focused && "min-h-0 flex-1 overflow-auto styled-scrollbar")}>
                <LayoutEditToolbar
                  controller={layoutEditor.controller}
                  dirty={layoutEditor.dirty}
                  onCancel={layoutEditor.onCancel}
                  onDone={layoutEditor.onDone}
                  onSave={layoutEditor.onSave}
                  className="sticky top-0 z-40 backdrop-blur"
                />
                <LayoutEditorCanvas
                  controller={layoutEditor.controller}
                  renderTile={(item) => {
                    const { controller } = layoutEditor;
                    const stripType = item.kind === "strip" ? resolveStripType(item.stripType) : null;
                    const index = renderableLayoutItems(controller.draft.items).findIndex((candidate) => candidate.id === item.id);
                    return stripType ? (
                      <Strip
                        stripType={stripType}
                        orientation={item.orientation ?? "horizontal"}
                        durationMs={totalDurationMs}
                        context={panelContext}
                        stripIndex={index}
                        stripId={item.id}
                        onStripTypeChange={(nextType) => controller.setStripType(item.id, nextType)}
                        panelOption={controller.draft.panelOptionsById[item.id] ?? null}
                        onPanelOptionChange={(nextOption) => controller.setPanelOption(item.id, nextOption)}
                        seedFilters={controller.seedFiltersById[item.id]}
                        seedFiltersVersion={controller.seedFiltersVersion}
                        onFiltersChange={(filters) => controller.setPanelFilters(item.id, filters)}
                      />
                    ) : (
                      <EventsPanel
                        panelType={controller.draft.panelTypesById[item.id] ?? "empty"}
                        onPanelTypeChange={(nextType) => controller.setPanelType(item.id, nextType)}
                        durationMs={totalDurationMs}
                        context={panelContext}
                        panelIndex={index}
                        panelId={item.id}
                        showHints={false}
                        panelOption={controller.draft.panelOptionsById[item.id] ?? null}
                        onPanelOptionChange={(nextOption) => controller.setPanelOption(item.id, nextOption)}
                        seedFilters={controller.seedFiltersById[item.id]}
                        seedFiltersVersion={controller.seedFiltersVersion}
                        onFiltersChange={(filters) => controller.setPanelFilters(item.id, filters)}
                      />
                    );
                  }}
                />
              </div>
            ) : (
            <div className={cn(focused && "min-h-0 flex-1 overflow-auto styled-scrollbar")}>
            <LineChartLinkProvider
              itemIds={renderableLayoutItems(visibleLayoutItems).map((item) => item.id)}
              panelTypesById={panelTypesById}
              panelOptionsById={panelOptionsById}
              onPanelOptionChange={onPanelOptionChange}
            >
            <EventsPanelGrid
              layoutItems={visibleLayoutItems}
              panelTypesById={panelTypesById}
              panelOptionsById={panelOptionsById}
              seedFiltersByID={seedFiltersByID}
              seedFiltersVersion={seedFiltersVersion}
              durationMs={totalDurationMs}
              context={panelContext}
              showHints={showHints}
              isMobile={isMobile}
              onPanelTypeChange={onPanelTypeChange}
              onStripTypeChange={onStripTypeChange}
              onPanelOptionChange={onPanelOptionChange}
              onPanelFiltersChange={onPanelFiltersChange}
              onExplainerClick={onExplainerClick}
              seamless={layoutAppearance.seamless}
              fit={focused && layoutAppearance.fit}
            />
            </LineChartLinkProvider>
            </div>
            )}
          </PortalContainerProvider>

          {!focused && (
            <div className="mt-4 flex justify-end">
              <PanelTimingDisplay />
            </div>
          )}
        </PanelTimingProvider>
      )}

      {/* Outside the page/grid switch so the popout survives switching to a page. */}
      {layoutPopup && createPortal(
        <PoppedOutLayoutContent
          key={layoutPopup.sessionId}
          session={layoutPopup}
          durationMs={totalDurationMs}
          context={panelContext}
          showHints={showHints}
          actionBarSlots={actionBarSlots}
          layouts={layouts}
          onExplainerClick={onExplainerClick}
        />,
        layoutPopup.container,
      )}
    </div>
    </EntityActionScope>
  );
}

// ============================================================================
// InstancePageView component (main export)
// ============================================================================

export interface InstancePageViewProps {
  instance: Instance;
  selectedEncounterIds?: string[];
  onSelectEncounters?: (encounterIds: string[]) => void;
  /** Optional button to show YouTube video overlay */
  youtubeButton?: React.ReactNode;
  /** Extra actions shown left of Exit focus while in focus mode */
  focusActions?: React.ReactNode;
  /** Opens the Replay controls (desktop), e.g. from the mini map. */
  onOpenReplay?: () => void;
  /** URL to log detail page (shown only if user can manage the log, desktop only) */
  logDetailUrl?: string;
  /** Callback to open the time range controller overlay */
  onOpenTimeRange?: () => void;
  /** Whether user has admin_logs permission */
  canAdminLogs?: boolean;
  /** Whether user has invalidate_logs permission */
  canInvalidateLogs?: boolean;
  /** Duplicate group ID if this instance is part of a group */
  duplicateGroupId?: string;
  /** Hide the action bar (spellbook) - e.g. while the replay overlay occupies the same space */
  suppressActionBar?: boolean;
  /** Enable the real Instance page's Encounters/Overview mode switch. */
  supportsOverview?: boolean;
  /** Static cinematic reconstruction: no rankings or persisted-instance actions. */
  reconstruction?: boolean;
}

const INSTANCE_PAGE_KEYBINDS = [
  { keys: "0–9", action: "Apply the layout assigned to that action bar slot" },
  { keys: "Shift + F", action: "Toggle focus mode" },
  { keys: "Ctrl/Cmd + Shift + F", action: "Toggle focus mode with browser fullscreen" },
  { keys: "Esc", action: "Leave focus mode when no dialog or menu is open" },
  { keys: "Shift + E", action: "Edit the layout, or finish editing and apply it" },
  { keys: "Esc (while editing)", action: "Cancel layout editing" },
  { keys: "Shift + click panel", action: "Edit that panel's options" },
  { keys: "Click metric row", action: "Open its breakout" },
  { keys: "Hold Alt / Option", action: "Outline every player, guild, boss and raid you can inspect" },
  { keys: "Alt/Option + click a name, boss or raid", action: "Open its menu: focus, armory, history, add to compare" },
  { keys: "Press and hold (touch)", action: "Open a name or boss's menu" },
  { keys: "Shift + click a name in Compare", action: "Hide it from the comparison" },
] as const;

export function InstancePageView(props: InstancePageViewProps) {
  return (
    <InstanceKeybindProvider>
      <ChartDataRegistryProvider>
        <InstancePageViewContent {...props} />
      </ChartDataRegistryProvider>
    </InstanceKeybindProvider>
  );
}

function InstancePageViewContent({
  instance,
  selectedEncounterIds: _selectedEncounterIds,
  onSelectEncounters,
  youtubeButton,
  focusActions,
  onOpenReplay,
  logDetailUrl,
  onOpenTimeRange,
  canAdminLogs,
  canInvalidateLogs,
  duplicateGroupId,
  suppressActionBar,
  supportsOverview = false,
  reconstruction = false,
}: InstancePageViewProps) {
  useRegisterInstanceKeybinds("instance-page", "Instance page", INSTANCE_PAGE_KEYBINDS);
  const timeRange = useTimeRangeContextOptional();

  const instanceTimeParsesQuery = useInstanceTimeParses(instance.unlisted || reconstruction ? undefined : instance.id);
  const { data: instanceSpeedrun } = useQuery({
    queryKey: ["instance-speedrun", instance.id],
    queryFn: () => fetchInstanceSpeedrun(instance.id),
    staleTime: Infinity,
    retry: false,
    enabled: !instance.unlisted && !reconstruction,
  });

  // URL state for explainer mode (simple ?explain=panel_type)
  const [searchParams, setSearchParams] = useSearchParams();
  const importCode = searchParams.get("import");
  const overviewEnabled = isInstanceOverviewEnabled(supportsOverview) && !instance.unlisted && !reconstruction;
  const requestedViewMode = parseInstanceViewMode(searchParams.get("view"));
  const viewMode: InstanceViewMode = overviewEnabled ? requestedViewMode : "encounters";
  const isEncounterView = viewMode === "encounters";
  const setViewMode = useCallback((mode: InstanceViewMode) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (mode === "overview") {
        next.set("view", "overview");
      } else {
        next.delete("view");
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const explainerPanelType = searchParams.get("explain") as EventsPanelType | null;
  
  // URL state for help panel (?help=1)
  const helpOpen = searchParams.get("help") === "1";
  const setHelpOpen = useCallback((open: boolean) => {
    setSearchParams(prev => {
      if (open) {
        prev.set("help", "1");
      } else {
        prev.delete("help");
      }
      return prev;
    });
  }, [setSearchParams]);
  
  const handleExplainerClick = useCallback((panelType: EventsPanelType, panelOption?: string | null) => {
    setSearchParams(prev => {
      prev.set("explain", panelType);
      // Carry the source panel's configuration (e.g. timeline series) so the
      // explainer's live panel matches what the user was looking at.
      if (panelOption) prev.set("explainOpt", panelOption);
      else prev.delete("explainOpt");
      return prev;
    });
  }, [setSearchParams]);
  
  const handleExplainerExit = useCallback(() => {
    setSearchParams(prev => {
      prev.delete("explain");
      prev.delete("explainOpt");
      prev.delete("lesson");
      return prev;
    });
  }, [setSearchParams]);
  
  // Get user preference for showing helpful hints
  const showHints = useHelpfulHints();
  
  // Track first-time visit to highlight Help button
  const [hasSeenHelp, setHasSeenHelp] = useLocalStorage("instance-help-seen", false);
  
  // Dismiss highlight when help opens (via click or URL)
  useEffect(() => {
    if (helpOpen && !hasSeenHelp) {
      setHasSeenHelp(true);
    }
  }, [helpOpen, hasSeenHelp, setHasSeenHelp]);
  
  // Compute all enemies from all encounters (GUID-sorted for stable URL indexing)
  const allMergedEnemies = useMemo(
    () => mergeEnemiesByGuid(instance.encounters),
    [instance.encounters]
  );

  const isMobile = useIsMobile();
  const guildEntity = instanceGuildEntity(instance);
  // The raid name opens the raid's clear times, with this log's qualified clear marked.
  const clearMs = instanceSpeedrun?.qualified ? instanceSpeedrun.ranked_duration_ms || instanceSpeedrun.duration_ms : undefined;
  const raidEntityAttributes = entityAttributes({
    kind: "raid",
    id: instance.id,
    name: instance.name,
    difficultyName: instance.difficultyName,
    maxPlayers: instance.maxPlayers,
    logId: instance.id,
    clearMs: clearMs && clearMs > 0 ? clearMs : undefined,
    startTime: instance.startTime,
    guildName: instance.guild?.name,
  });

  const liveSession = useLiveSession();
  const canEditSharedView = liveSession.canEditSharedView;
  // Read by keyboard handlers declared before the layout edit state below.
  const layoutEditActiveRef = useRef(false);
  const [focusParam, setFocusParam] = useFocusMode();
  const focused = focusParam && isEncounterView && !isMobile;
  // Leaving focus also leaves browser fullscreen, if Ctrl+Shift+F entered it.
  const applyFocused = useCallback((next: boolean) => {
    setFocusParam(next);
    if (!next && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, [setFocusParam]);
  const setFocused = useCallback((next: boolean) => {
    if (!canEditSharedView) return;
    applyFocused(next);
  }, [applyFocused, canEditSharedView]);

  // Shift+F toggles focus, Ctrl/Cmd+Shift+F toggles focus with browser
  // fullscreen, and Esc leaves focus. Never while typing, and Esc is left to
  // an open dialog or menu (in fullscreen the browser takes Esc itself).
  useEffect(() => {
    if (!isEncounterView || isMobile) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.defaultPrevented || (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)))) return;
      if (event.code === "KeyF" && event.shiftKey && !event.altKey && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        if (focused && document.fullscreenElement) {
          setFocused(false);
        } else {
          setFocused(true);
          // The whole page goes fullscreen so portalled tooltips and menus still show.
          void document.documentElement.requestFullscreen?.().catch(() => undefined);
        }
      } else if (event.code === "KeyF" && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        setFocused(!focused);
      } else if (event.key === "Escape" && focused && !layoutEditActiveRef.current && !document.querySelector("[role=dialog], [role=menu], [role=listbox]")) {
        setFocused(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [focused, isEncounterView, isMobile, setFocused]);
  const showLiveSessionControls = showDebugDesktopControls(searchParams, isMobile);
  const { data: session } = useSession();
  const isLoggedIn = !!session?.user_id;
  const { publishView: publishLiveView, registerViewApplier } = liveSession;
  useAutoJoinLiveSession(instance.id, showLiveSessionControls && !reconstruction);
  const createShare = useCreateShare();
  const instanceDefaults = useInstanceDefaultsCache(isLoggedIn);

  const cachedDefaultLayout = useMemo(() => {
    if (reconstruction) return null;
    const layout = isMobile
      ? instanceDefaults?.default_mobile_layout
      : instanceDefaults?.default_desktop_layout;
    if (!layout) {
      return null;
    }

    return parsePanelLayout(layout);
  }, [instanceDefaults?.default_desktop_layout, instanceDefaults?.default_mobile_layout, isMobile, reconstruction]);

  const defaultLayoutId = reconstruction ? null : isMobile
    ? instanceDefaults?.default_mobile_layout?.id ?? null
    : instanceDefaults?.default_desktop_layout?.id ?? null;

  const reconstructionPreset = useMemo(() =>
    reconstruction ? presetLayoutById("map", instance.capabilities ?? [], isMobile) : undefined,
  [instance.capabilities, isMobile, reconstruction]);

  // The reconstruction opens in the same Map preset users can choose elsewhere.
  const builtInDefaultLayout = useMemo(() => {
    if (reconstructionPreset && isPanelPresetLayout(reconstructionPreset)) {
      return {
        items: reconstructionPreset.layoutItems,
        panelTypes: reconstructionPreset.panelTypes,
        panelOptions: reconstructionPreset.panelOptions,
      };
    }
    return defaultInstanceLayout(instance.capabilities ?? [], isMobile);
  }, [instance.capabilities, isMobile, reconstructionPreset]);

  const standardOrderedLayoutItems = useMemo(
    () => orderLayoutItems(normalizeLayoutItems(cachedDefaultLayout?.items ?? builtInDefaultLayout.items)),
    [builtInDefaultLayout.items, cachedDefaultLayout?.items],
  );

  const alternateOrderedLayoutItems = useMemo(
    () => orderLayoutItems(normalizeLayoutItems(ALTERNATE_INSTANCE_LAYOUT_ITEMS)),
    [],
  );

  const defaultPanelTypesByID = cachedDefaultLayout?.panelTypesById ?? builtInDefaultLayout.panelTypes;

  const defaultOrderedPanels = useMemo<PanelType[]>(
    () =>
      standardOrderedLayoutItems.map(
        (item) => (defaultPanelTypesByID[item.id] ?? "empty") as PanelType,
      ),
    [defaultPanelTypesByID, standardOrderedLayoutItems],
  );

  const defaultEncounterIDs = useMemo(
    () => instance.encounters.map((e) => e.id),
    [instance.encounters],
  );

  const [layoutPopup, setLayoutPopup] = useState<LayoutPopupSession | null>(null);
  const layoutPopupRef = useRef<LayoutPopupSession | null>(null);

  useEffect(() => {
    if (canEditSharedView) return;
    const popup = layoutPopupRef.current;
    layoutPopupRef.current = null;
    if (popup && !popup.window.closed) popup.window.close();
    setLayoutPopup(null);
  }, [canEditSharedView]);

  const [importedLayoutItems, setImportedLayoutItems] = useState<GridEditorItem[] | null>(() =>
    reconstructionPreset && isPanelPresetLayout(reconstructionPreset)
      ? orderLayoutItems(normalizeLayoutItems(reconstructionPreset.layoutItems))
      : null,
  );
  // The imported layout's appearance; the default layout carries its own.
  const [importedLayoutAppearance, setImportedLayoutAppearance] = useState<LayoutAppearance>(() =>
    reconstructionPreset ? readLayoutAppearance(reconstructionPreset) : {},
  );

  const [activeLayoutId, setActiveLayoutId] = useState<string | null>(defaultLayoutId);

  const createDefaultViewState = useCallback((): LocalInstanceViewState => ({
    encounters: instance.encounters.filter(e => reconstruction || (e.kill_type !== "wipe" && e.kill_type !== "reset")).map(e => e.id),
    enemies: new Set<string>(),
    players: new Set<string>(),
    panels: defaultOrderedPanels,
    panelOptions: defaultOrderedPanels.map((_, i) => {
      const itemId = standardOrderedLayoutItems[i]?.id;
      return itemId ? (builtInDefaultLayout.panelOptions[itemId] ?? null) : null;
    }),
    layout: "standard",
    includeWipes: reconstruction,
  }), [instance.encounters, defaultOrderedPanels, standardOrderedLayoutItems, builtInDefaultLayout.panelOptions, reconstruction]);

  const [viewState, setViewState] = useState<LocalInstanceViewState>(() =>
    createDefaultViewState(),
  );


  const previousInstanceIDRef = useRef(instance.id);

  useEffect(() => {
    if (previousInstanceIDRef.current === instance.id) {
      return;
    }

    previousInstanceIDRef.current = instance.id;
    const popup = layoutPopupRef.current;
    layoutPopupRef.current = null;
    if (popup && !popup.window.closed) {
      popup.window.close();
    }
    setLayoutPopup(null);
    setViewState(createDefaultViewState());
    setImportedLayoutItems(reconstructionPreset && isPanelPresetLayout(reconstructionPreset)
      ? orderLayoutItems(normalizeLayoutItems(reconstructionPreset.layoutItems)) : null);
    setImportedLayoutAppearance(reconstructionPreset ? readLayoutAppearance(reconstructionPreset) : {});
    setActivePresetId(reconstructionPreset ? "map" : DEFAULT_PRESET_ID);
    setActiveLayoutId(defaultLayoutId);
  }, [createDefaultViewState, defaultLayoutId, instance.id, reconstructionPreset]);

  const setEncounters = useCallback((ids: string[]) => {
    if (!canEditSharedView) return;
    setViewState((prev) => ({ ...prev, encounters: ids }));
  }, [canEditSharedView]);

  const setIncludeWipes = useCallback((value: boolean) => {
    if (!canEditSharedView) return;
    setViewState((prev) => ({ ...prev, includeWipes: value }));
  }, [canEditSharedView]);

  const setEnemies = useCallback((ids: Set<string> | ((prev: Set<string>) => Set<string>)) => {
    if (!canEditSharedView) return;
    setViewState((prev) => ({
      ...prev,
      enemies: typeof ids === "function" ? ids(prev.enemies) : ids,
    }));
  }, [canEditSharedView]);

  const setPlayers = useCallback((ids: Set<string> | ((prev: Set<string>) => Set<string>)) => {
    if (!canEditSharedView) return;
    setViewState((prev) => ({
      ...prev,
      players: typeof ids === "function" ? ids(prev.players) : ids,
    }));
  }, [canEditSharedView]);

  const setPanelType = useCallback((index: number, type: PanelType) => {
    if (!canEditSharedView) return;
    setViewState((prev) => {
      const panels = [...prev.panels];
      const panelOptions = [...prev.panelOptions];
      while (panels.length <= index) {
        panels.push("empty");
        panelOptions.push(null);
      }
      panels[index] = type;
      panelOptions[index] = null;
      return { ...prev, panels, panelOptions };
    });
  }, [canEditSharedView]);

  const setPanelOption = useCallback((index: number, option: string | null) => {
    if (!canEditSharedView) return;
    setViewState((prev) => updatePanelOptionState(prev, index, option));
  }, [canEditSharedView]);

  const setPanels = useCallback((panels: PanelType[], panelOptions?: Array<string | null>) => {
    if (!canEditSharedView) return;
    const nextOptions = panelOptions
      ? [...panelOptions, ...Array(Math.max(0, panels.length - panelOptions.length)).fill(null)]
      : panels.map(() => null);
    setViewState((prev) => ({ ...prev, panels: [...panels], panelOptions: nextOptions.slice(0, panels.length) }));
  }, [canEditSharedView]);

  const setLayout = useCallback((layout: LayoutType) => {
    if (!canEditSharedView) return;
    setViewState((prev) => ({ ...prev, layout }));
  }, [canEditSharedView]);

  useEffect(() => {
    if (importedLayoutItems === null) {
      setActiveLayoutId(defaultLayoutId);
    }
  }, [defaultLayoutId, importedLayoutItems]);

  const resetView = useCallback(() => {
    if (!canEditSharedView) return;
    setViewState(createDefaultViewState());
    setImportedLayoutItems(reconstructionPreset && isPanelPresetLayout(reconstructionPreset)
      ? orderLayoutItems(normalizeLayoutItems(reconstructionPreset.layoutItems)) : null);
    setImportedLayoutAppearance(reconstructionPreset ? readLayoutAppearance(reconstructionPreset) : {});
    setActiveLayoutId(defaultLayoutId);
    setActivePresetId(reconstructionPreset ? "map" : DEFAULT_PRESET_ID);
  }, [canEditSharedView, createDefaultViewState, defaultLayoutId, reconstructionPreset]);

  // ── Preset layouts ──────────────────────────────────────────────────────
  const [activePresetId, setActivePresetId] = useState<string | null>(reconstructionPreset ? "map" : DEFAULT_PRESET_ID);
  const activePreset = activePresetId ? PRESET_LAYOUTS_BY_ID[activePresetId] : null;
  const activePageType = activePreset?.kind === "page" ? activePreset.pageType : null;

  // Page view state for share links and live sessions. State changes must
  // re-render this component so the shared-view publisher runs immediately.
  const [pageState, setPageState] = useState<unknown>(undefined);
  const [importedPageState, setImportedPageState] = useState<unknown>(undefined);
  const onPageStateChange = useCallback((state: unknown) => {
    if (!canEditSharedView) return;
    setPageState((previous: unknown) => samePageState(previous, state) ? previous : state);
  }, [canEditSharedView]);
  const pageStateBinding = useMemo(
    () => ({ initial: importedPageState, onChange: onPageStateChange }),
    [importedPageState, onPageStateChange],
  );

  const applyPreset = useCallback((presetId: string) => {
    if (!canEditSharedView) return;
    const preset = presetLayoutById(presetId, instance.capabilities ?? [], isMobile);
    if (!preset) return;

    if (!isPanelPresetLayout(preset)) {
      // A popped-out layout keeps its own snapshot, so it stays open while
      // the main window shows a page.
      setActivePresetId(presetId);
      return;
    }

    const items = orderLayoutItems(normalizeLayoutItems(preset.layoutItems));
    const panels = items.map((item) => (preset.panelTypes[item.id] ?? "empty") as PanelType);
    const panelOptions = items.map((item) => preset.panelOptions[item.id] ?? null);

    setImportedLayoutItems(items);
    setImportedLayoutAppearance(readLayoutAppearance(preset));
    // The preset replaces any Layout Book layout that was on screen.
    setActiveLayoutId(null);
    setViewState((prev) => ({
      ...prev,
      panels,
      panelOptions,
      layout: "standard",
    }));
    setSeedFiltersByID(preset.panelFilters);
    setSeedFiltersVersion((v) => v + 1);
    setPanelFiltersByID(preset.panelFilters);
    setActivePresetId(presetId);
  }, [canEditSharedView, instance.capabilities, isMobile]);

  // Deep link: ?preset=<id>&encounter=<id> (e.g. the landing's "Open the full run" → the Map preset on that fight).
  // Applied once on load, then dropped from the URL so later edits are not overridden on refresh.
  const deepLinkAppliedRef = useRef(false);
  useEffect(() => {
    if (deepLinkAppliedRef.current || !canEditSharedView) return;
    deepLinkAppliedRef.current = true;
    const presetParam = searchParams.get("preset");
    const encounterParam = searchParams.get("encounter");
    if (!presetParam && !encounterParam) return;
    if (presetParam) applyPreset(presetParam);
    const encounter = encounterParam ? instance.encounters.find((e) => e.id === encounterParam) : undefined;
    if (encounter) {
      setEncounters([encounter.id]);
      // The parent's selection too, or its sync effect overwrites ours (as a shared link's import does).
      onSelectEncounters?.([encounter.id]);
      // A wipe is hidden unless wipes are shown.
      if (encounter.kill_type === "wipe" || encounter.kill_type === "reset") setIncludeWipes(true);
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("preset");
      next.delete("encounter");
      return next;
    }, { replace: true });
  }, [applyPreset, canEditSharedView, instance.encounters, onSelectEncounters, searchParams, setEncounters, setIncludeWipes, setSearchParams]);

  useEffect(() => {
    if (!layoutPopup) return;

    const popupWindow = layoutPopup.window;
    const handlePopupClose = () => {
      if (layoutPopupRef.current?.window === popupWindow) {
        layoutPopupRef.current = null;
        setLayoutPopup(null);
      }
    };
    const syncAppearance = () => {
      if (!popupWindow.closed) {
        syncPopupAppearance(document, popupWindow.document);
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
  }, [layoutPopup]);

  useEffect(() => () => {
    const popup = layoutPopupRef.current;
    layoutPopupRef.current = null;
    if (popup && !popup.window.closed) {
      popup.window.close();
    }
  }, []);

  const handleIncludeWipesChange = useCallback((value: boolean) => {
    if (!canEditSharedView) return;
    setIncludeWipes(value);
  }, [canEditSharedView, setIncludeWipes]);

  const clearEntitySelection = useCallback(() => {
    if (!canEditSharedView) return;
    setViewState((prev) => ({ ...prev, enemies: new Set(), players: new Set() }));
  }, [canEditSharedView]);

  const hasMigratedLegacyUrlStateRef = useRef(false);

  useEffect(() => {
    if (hasMigratedLegacyUrlStateRef.current) {
      return;
    }

    const legacyView = searchParams.get("v");
    const legacyLayout = searchParams.get("l");

    if (!legacyView && !legacyLayout) {
      hasMigratedLegacyUrlStateRef.current = true;
      return;
    }

    if (legacyView) {
      const [encPart, enemyPart, playerPart, panelPart] = legacyView.split(".");

      const parsedEncounters = (() => {
        if (encPart === "all" || !encPart) return defaultEncounterIDs;
        if (encPart === "bosses") return instance.encounters.filter((enc) => enc.boss).map((enc) => enc.id);
        if (encPart === "trash") return instance.encounters.filter((enc) => !enc.boss).map((enc) => enc.id);
        const ids = encPart
          .split("-")
          .map((v) => Number.parseInt(v, 10))
          .filter((v) => !Number.isNaN(v))
          .map((idx) => instance.encounters[idx]?.id)
          .filter((id): id is string => Boolean(id));
        return ids.length > 0 ? ids : defaultEncounterIDs;
      })();

      const parsedEnemies = new Set(
        (enemyPart || "")
          .split("-")
          .map((v) => Number.parseInt(v, 10))
          .filter((v) => !Number.isNaN(v))
          .map((idx) => allMergedEnemies[idx]?.id)
          .filter((id): id is string => Boolean(id)),
      );

      const sortedPlayerIDs = Object.keys(instance.players ?? {}).sort();
      const parsedPlayers = new Set(
        (playerPart || "")
          .split("-")
          .map((v) => Number.parseInt(v, 10))
          .filter((v) => !Number.isNaN(v))
          .map((idx) => sortedPlayerIDs[idx])
          .filter((id): id is string => Boolean(id)),
      );

      const panelParts = (panelPart || "").split("-").filter(Boolean).map(parseLegacyPanelCode);
      const parsedPanels: PanelType[] = Array.from({ length: Math.max(panelParts.length, defaultOrderedPanels.length) }, (_, i) => {
        const code = panelParts[i]?.code;
        return (code ? LEGACY_PANEL_CODE_TO_TYPE[code] : undefined) ?? defaultOrderedPanels[i] ?? "empty";
      });
      const parsedPanelOptions = Array.from({ length: parsedPanels.length }, (_, i) => panelParts[i]?.option ?? null);

      setViewState((prev) => ({
        ...prev,
        encounters: parsedEncounters,
        enemies: parsedEnemies,
        players: parsedPlayers,
        panels: parsedPanels,
        panelOptions: parsedPanelOptions,
      }));
    }

    if (legacyLayout) {
      setLayout(legacyLayout === "a" ? "alternate" : "standard");
    }

    hasMigratedLegacyUrlStateRef.current = true;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("v");
      next.delete("l");
      return next;
    });
  }, [allMergedEnemies, defaultEncounterIDs, defaultOrderedPanels, instance.encounters, instance.players, searchParams, setLayout, setSearchParams]);

  const baseOrderedLayoutItems = viewState.layout === "alternate"
    ? alternateOrderedLayoutItems
    : standardOrderedLayoutItems;

  const activeLayoutItems = useMemo(
    () => importedLayoutItems ?? baseOrderedLayoutItems,
    [importedLayoutItems, baseOrderedLayoutItems],
  );
  const layoutAppearance = useMemo((): LayoutAppearance => importedLayoutItems
    ? importedLayoutAppearance
    : viewState.layout !== "alternate" ? readLayoutAppearance(cachedDefaultLayout) : {},
  [cachedDefaultLayout, importedLayoutAppearance, importedLayoutItems, viewState.layout]);

  const panelTypesByID = useMemo<Record<string, EventsPanelType>>(() => {
    const next: Record<string, EventsPanelType> = {};
    activeLayoutItems.forEach((item, index) => {
      const urlType = viewState.panels[index];
      const defaultType = (defaultPanelTypesByID[item.id] ?? "empty") as EventsPanelType;
      const resolved = (urlType ?? defaultType) as EventsPanelType;
      const valid = resolved in PANELS || isCustomPanelRef(resolved) || isLuaPanelRef(resolved);
      next[item.id] = valid ? resolved : "empty";
    });
    return next;
  }, [activeLayoutItems, defaultPanelTypesByID, viewState.panels]);

  const activeUsagePanelTypes = useMemo(() => activeLayoutItems.flatMap((item) =>
    item.kind === "strip" || item.kind === "group" ? [] : [panelTypesByID[item.id] ?? "empty"],
  ), [activeLayoutItems, panelTypesByID]);
  const usagePreset = activeLayoutId === null ? activePresetId : null;
  const uiUsagePayload = useMemo(
    () => buildUIUsagePayload(usagePreset, activeUsagePanelTypes),
    [activeUsagePanelTypes, usagePreset],
  );
  const uiUsagePayloadSignature = useMemo(
    () => uiUsageSignature(usagePreset, activeUsagePanelTypes),
    [activeUsagePanelTypes, usagePreset],
  );
  const panelChoiceBatcher = useMemo(() => createPanelChoiceBatcher(), []);

  useEffect(() => () => panelChoiceBatcher.dispose(), [panelChoiceBatcher]);
  const lastReportedUIUsageRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isEncounterView || importCode || (isLoggedIn && instanceDefaults === null) || lastReportedUIUsageRef.current === uiUsagePayloadSignature) {
      return;
    }

    const timeout = window.setTimeout(() => {
      lastReportedUIUsageRef.current = uiUsagePayloadSignature;
      reportUIUsage(uiUsagePayload);
    }, 750);
    return () => window.clearTimeout(timeout);
  }, [importCode, instanceDefaults, isEncounterView, isLoggedIn, uiUsagePayload, uiUsagePayloadSignature]);

  const panelOptionsByID = useMemo<Record<string, string | null>>(() => {
    const next: Record<string, string | null> = {};
    activeLayoutItems.forEach((item, index) => {
      next[item.id] = viewState.panelOptions[index] ?? null;
    });
    return next;
  }, [activeLayoutItems, viewState.panelOptions]);

  // Per-panel filters: collected from EventsPanel children for persistence in shared layouts.
  const [panelFiltersByID, setPanelFiltersByID] = useState<Record<string, PanelFilter[]>>(
    () => isMobile ? {} : { ...DEFAULT_INSTANCE_PANEL_FILTERS }
  );
  // Filters seeded from an imported shared view / layout book (consumed once by EventsPanel).
  const [seedFiltersByID, setSeedFiltersByID] = useState<Record<string, PanelFilter[]>>({});
  // Bumped on each import/cast to tell EventsPanel to re-apply seedFilters.
  const [seedFiltersVersion, setSeedFiltersVersion] = useState(0);

  const handlePanelFiltersChange = useCallback((itemID: string, filters: PanelFilter[]) => {
    if (!canEditSharedView) return;
    setPanelFiltersByID((prev) => {
      if (filters.length === 0) {
        if (!(itemID in prev)) return prev;
        const next = { ...prev };
        delete next[itemID];
        return next;
      }
      return { ...prev, [itemID]: filters };
    });
  }, [canEditSharedView]);

  const popOutLayout = useCallback(() => {
    const existing = layoutPopupRef.current;
    if (existing && !existing.window.closed) {
      existing.window.focus();
      return;
    }

    const activeLayoutLabel = activePresetId
      ? PRESET_LAYOUTS_BY_ID[activePresetId]?.label ?? "Layout"
      : "Custom Layout";
    const popup = openLayoutPopup(
      window,
      instance.id,
      `${activeLayoutLabel} — ${instance.name} — Chronicle`,
    );
    if (!popup) {
      toast.error("The layout popup was blocked. Allow popups for Chronicle and try again.");
      return;
    }

    const session: LayoutPopupSession = {
      ...popup,
      sessionId: Date.now(),
      snapshot: {
        layoutItems: activeLayoutItems.map((item) => ({ ...item })),
        panelTypesById: { ...panelTypesByID },
        panelOptionsById: { ...panelOptionsByID },
        panelFiltersById: structuredClone(panelFiltersByID),
        activePresetId,
        appearance: layoutAppearance,
        pageState: activePageType ? pageState : undefined,
      },
    };
    layoutPopupRef.current = session;
    setLayoutPopup(session);
    popup.window.focus();
  }, [
    activeLayoutItems,
    activePresetId,
    layoutAppearance,
    instance.id,
    instance.name,
    panelFiltersByID,
    panelOptionsByID,
    panelTypesByID,
    activePageType,
    pageState,
  ]);

  // Use URL state if present, otherwise default to all encounters
  const internalSelectedIds = useMemo(() => {
    if (viewState.encounters.length > 0) {
      // Filter to only valid encounter IDs
      const validIds = viewState.encounters.filter(id => 
        instance.encounters.some(e => e.id === id)
      );
      if (validIds.length > 0) return validIds;
    }
    // Default to encounters respecting includeWipes setting
    return instance.encounters
      .filter(e => viewState.includeWipes || (e.kill_type !== "wipe" && e.kill_type !== "reset"))
      .map(e => e.id);
  }, [viewState.encounters, viewState.includeWipes, instance.encounters]);
  
  const setInternalSelectedIds = useCallback((ids: string[]) => {
    if (!canEditSharedView) return;
    setEncounters(ids);
    onSelectEncounters?.(ids);
  }, [canEditSharedView, onSelectEncounters, setEncounters]);
  
  // URL state is the source of truth on initial load.
  // Only sync when parent passes an explicit external selection (e.g. YouTube overlay).
  useEffect(() => {
    if (!_selectedEncounterIds?.length) {
      return;
    }

    const propsIds = _selectedEncounterIds;
    const isDifferent = propsIds.length !== internalSelectedIds.length || 
      propsIds.some(id => !internalSelectedIds.includes(id));
    if (isDifferent) {
      setEncounters(propsIds);
    }
  }, [_selectedEncounterIds, internalSelectedIds, setEncounters]);

  const pendingPhaseRangeRef = useRef<{
    encounterId: string;
    startOffsetMs: number;
    endOffsetMs: number;
  } | null>(null);
  const pendingSharedTimeRangeRef = useRef<{
    encounterIds: string[];
    startOffsetMs: number;
    endOffsetMs: number;
  } | null>(null);

  // Reset the time range on ordinary encounter changes. Phase shortcuts and
  // shared views stage their ranges until the corresponding encounter selection
  // has landed, preventing this effect from clearing a newly restored range.
  const prevEncounterIdsRef = useRef(internalSelectedIds);
  useEffect(() => {
    if (prevEncounterIdsRef.current === internalSelectedIds) return;
    prevEncounterIdsRef.current = internalSelectedIds;

    const pendingPhase = pendingPhaseRangeRef.current;
    if (
      pendingPhase &&
      internalSelectedIds.length === 1 &&
      internalSelectedIds[0] === pendingPhase.encounterId
    ) {
      pendingPhaseRangeRef.current = null;
      timeRange?.setRange(pendingPhase.startOffsetMs, pendingPhase.endOffsetMs);
      return;
    }

    const pendingShared = pendingSharedTimeRangeRef.current;
    if (
      pendingShared &&
      sameEncounterSelection(internalSelectedIds, pendingShared.encounterIds)
    ) {
      pendingSharedTimeRangeRef.current = null;
      timeRange?.setRange(pendingShared.startOffsetMs, pendingShared.endOffsetMs);
      return;
    }

    pendingPhaseRangeRef.current = null;
    pendingSharedTimeRangeRef.current = null;
    timeRange?.reset();
  }, [internalSelectedIds, timeRange]);
  
  const [sidebarOpen, setSidebarOpen] = useState(!isMobile);
  const [hasSeenSelector, setHasSeenSelector] = useState(() => hasSeenEncounterSelector());
  const [shareContextMenu, setShareContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [actionBarOpen, setActionBarOpen] = useState(false);
  
  useEffect(() => {
    const root = document.documentElement;
    setActionBarAdSuppression(
      root,
      shouldSuppressMobileAdForActionBar({
        isMobile,
        isEncounterView,
        actionBarOpen,
        suppressActionBar,
      }),
    );

    return () => setActionBarAdSuppression(root, false);
  }, [actionBarOpen, isEncounterView, isMobile, suppressActionBar]);

  // Handle encounter FAB click - mark as seen and toggle sidebar
  const handleEncounterButtonClick = () => {
    if (!hasSeenSelector) {
      markEncounterSelectorSeen();
      setHasSeenSelector(true);
    }
    setActionBarOpen(false);
    setSidebarOpen(!sidebarOpen);
  };

  
  // Close sidebar when switching to mobile view
  useEffect(() => {
    if (isMobile) {
      setSidebarOpen(false);
    }
  }, [isMobile]);
  
  const actionBarSlots = useMemo(
    () => fromActionBarResponse(instanceDefaults?.action_bar_slots),
    [instanceDefaults?.action_bar_slots],
  );


  const actionBarLayoutsByID = useMemo(
    () => new Map((instanceDefaults?.action_bar_layouts ?? []).map((layout) => [layout.id, layout])),
    [instanceDefaults?.action_bar_layouts],
  );

  const entitySelection = useMemo<EntitySelection>(() => ({
    enemyIds: viewState.enemies,
    playerIds: viewState.players,
  }), [viewState.enemies, viewState.players]);
  
  // Toggle enemy selection
  const toggleEnemySelection = useCallback((enemyId: string) => {
    if (!canEditSharedView) return;
    setEnemies((prev) => {
      const next = new Set(prev);
      if (next.has(enemyId)) {
        next.delete(enemyId);
      } else {
        next.add(enemyId);
      }
      return next;
    });
  }, [canEditSharedView, setEnemies]);
  
  // Select multiple enemies at once (replaces current selection)
  const selectEnemies = useCallback((enemyIds: string[]) => {
    if (!canEditSharedView) return;
    setEnemies(new Set(enemyIds));
  }, [canEditSharedView, setEnemies]);
  
  // Toggle player selection
  const togglePlayerSelection = useCallback((playerId: string) => {
    if (!canEditSharedView) return;
    setPlayers((prev) => {
      const next = new Set(prev);
      if (next.has(playerId)) {
        next.delete(playerId);
      } else {
        next.add(playerId);
      }
      return next;
    });
  }, [canEditSharedView, setPlayers]);
  
  // Toggle multiple players at once (if any are selected, deselect all; otherwise select all)
  const togglePlayersSelection = useCallback((playerIds: string[]) => {
    if (!canEditSharedView) return;
    setPlayers((prev) => {
      const next = new Set(prev);
      const anySelected = playerIds.some((id) => next.has(id));
      if (anySelected) {
        // Deselect all
        for (const id of playerIds) {
          next.delete(id);
        }
      } else {
        // Select all
        for (const id of playerIds) {
          next.add(id);
        }
      }
      return next;
    });
  }, [canEditSharedView, setPlayers]);

  // Use internalSelectedIds which already prioritizes URL state over props
  const selectedIds = internalSelectedIds;
  
  const handleSelect = (id: string, mode: 'single' | 'toggle') => {
    if (!canEditSharedView) return;
    // Always use setInternalSelectedIds to update both URL and parent state
    if (mode === 'toggle') {
      // Toggle selection
      if (selectedIds.includes(id)) {
        // Don't allow deselecting the last one
        if (selectedIds.length > 1) {
          setInternalSelectedIds(selectedIds.filter(sid => sid !== id));
        }
      } else {
        setInternalSelectedIds([...selectedIds, id]);
      }
    } else {
      // Single select replaces — also clears any phase selection
      setInternalSelectedIds([id]);
    }
  };

  const handleSelectPhase = useCallback((phase: EncounterOffsetRange, encounterId: string) => {
    if (!canEditSharedView) return;
    const selection = phaseTimeRangeSelection(phase, encounterId);

    // Time-range offsets are based on the first selected encounter, so phase
    // shortcuts always single-select their parent encounter first.
    if (selectedIds.length === 1 && selectedIds[0] === encounterId) {
      timeRange?.setRange(selection.startOffsetMs, selection.endOffsetMs);
      return;
    }

    pendingPhaseRangeRef.current = {
      encounterId,
      startOffsetMs: selection.startOffsetMs,
      endOffsetMs: selection.endOffsetMs,
    };
    setInternalSelectedIds(selection.encounterIds);
  }, [canEditSharedView, selectedIds, setInternalSelectedIds, timeRange]);

  const handlePanelTypeChangeByID = useCallback((itemID: string, type: EventsPanelType) => {
    if (!canEditSharedView) return;
    const idx = activeLayoutItems.findIndex((item) => item.id === itemID);
    if (idx === -1) return;
    panelChoiceBatcher.select(type);
    setPanelType(idx, type as PanelType);
    // Clear stale filters / set defaults for the new panel type.
    const newPanel = PANELS[type as keyof typeof PANELS];
    const defaults = newPanel?.defaultFilters;
    setPanelFiltersByID((prev) => {
      if (defaults && defaults.length > 0) {
        return { ...prev, [itemID]: defaults };
      }
      if (!(itemID in prev)) return prev;
      const rest = { ...prev };
      delete rest[itemID];
      return rest;
    });
    setActivePresetId(null); // User customized panels – clear preset
  }, [activeLayoutItems, canEditSharedView, panelChoiceBatcher, setPanelType]);

  const handleStripTypeChangeByID = useCallback((itemID: string, type: StripType) => {
    if (!canEditSharedView) return;
    setImportedLayoutItems((previous) => (previous ?? activeLayoutItems).map((item) =>
      item.id === itemID && item.kind === "strip"
        ? { ...item, stripType: type, title: STRIPS[type].label }
        : item,
    ));
    const defaults = STRIPS[type].defaultFilters ?? [];
    setPanelFiltersByID((previous) => ({ ...previous, [itemID]: defaults }));
    setSeedFiltersByID((previous) => ({ ...previous, [itemID]: defaults }));
    setSeedFiltersVersion((version) => version + 1);
    setActivePresetId(null);
  }, [activeLayoutItems, canEditSharedView]);

  const handlePanelOptionChangeByID = useCallback((itemID: string, option: string | null) => {
    if (!canEditSharedView) return;
    const idx = activeLayoutItems.findIndex((item) => item.id === itemID);
    if (idx === -1) return;
    setPanelOption(idx, option);
  }, [activeLayoutItems, canEditSharedView, setPanelOption]);

  const applySharedViewPayload = useCallback((payload: SharedViewPayload) => {
    const sharedPageLayout = readSharedPageLayout(payload);
    const sharedPageType = sharedPageLayout?.pageType ?? null;
    const migratesPlayerTimelinePage = sharedPageType === "player_timeline";
    const usesPanelLayout = sharedPageType === null || migratesPlayerTimelinePage;

    const sharedFocus = readSharedFocus(payload);
    if (sharedFocus !== undefined) applyFocused(sharedFocus);

    let orderedItems: GridEditorItem[] = [];
    let orderedPanels: PanelType[] = [];
    let orderedOptions: Array<string | null> = [];
    let importedAppearance = readLayoutAppearance(payload.layout);

    if (migratesPlayerTimelinePage) {
      const preset = presetLayoutById("player_timeline", instance.capabilities ?? [], isMobile);
      if (!preset || !isPanelPresetLayout(preset)) {
        throw new Error("Player Timeline preset is unavailable");
      }
      orderedItems = orderLayoutItems(normalizeLayoutItems(preset.layoutItems));
      orderedPanels = orderedItems.map((item) => (preset.panelTypes[item.id] ?? "empty") as PanelType);
      const timelineOption = playerTimelinePanelOptionFromPageState(sharedPageLayout?.pageState);
      orderedOptions = orderedItems.map((item) =>
        preset.panelTypes[item.id] === "player_timeline"
          ? timelineOption
          : preset.panelOptions[item.id] ?? null,
      );
      importedAppearance = readLayoutAppearance(preset);
    } else if (usesPanelLayout) {
      const layoutItems = payload.layout?.items ?? payload.items ?? [];
      const panelTypesById = payload.layout?.panelTypesById ?? payload.panelTypesById ?? {};
      const normalizedItems = normalizeLayoutItems(layoutItems);
      if (normalizedItems.length === 0) {
        throw new Error("Shared view is missing layout items");
      }

      const importedTypes: Record<string, EventsPanelType> = {};
      normalizedItems.forEach((item) => {
        const candidate = panelTypesById[item.id] ?? "empty";
        importedTypes[item.id] = candidate in PANELS || isCustomPanelRef(candidate) || isLuaPanelRef(candidate) ? candidate : "empty";
      });

      orderedItems = orderLayoutItems(normalizedItems);
      orderedPanels = orderedItems.map((item) => (importedTypes[item.id] ?? "empty") as PanelType);
      orderedOptions = orderedItems.map((item) => {
        const raw = payload.view?.panelOptions?.[item.id];
        return typeof raw === "string" ? raw : null;
      });
    }

    const encounterIds = (() => {
      const enc = payload.view?.encounters;
      if (enc === "all" || !enc) {
        return instance.encounters.map((e) => e.id);
      }
      if (enc === "bosses") {
        return instance.encounters.filter((e) => e.boss).map((e) => e.id);
      }
      if (enc === "trash") {
        return instance.encounters.filter((e) => !e.boss).map((e) => e.id);
      }
      return enc
        .split("-")
        .map((v) => Number.parseInt(v, 10))
        .filter((v) => !Number.isNaN(v))
        .map((idx) => instance.encounters[idx]?.id)
        .filter((id): id is string => Boolean(id));
    })();

    const enemyIDs = new Set(
      (payload.view?.enemies ?? [])
        .map((idx) => allMergedEnemies[idx]?.id)
        .filter((id): id is string => Boolean(id)),
    );

    const playerKeys = Object.keys(instance.players ?? {}).sort();
    const playerIDs = new Set(
      (payload.view?.players ?? [])
        .map((idx) => playerKeys[idx])
        .filter((id): id is string => Boolean(id)),
    );

    const resolvedEncounters = encounterIds.length > 0 ? encounterIds : instance.encounters.map((e) => e.id);
    const sharedTimeRange = readSharedTimeRange(payload);
    pendingSharedTimeRangeRef.current = sharedTimeRange
      ? {
          encounterIds: resolvedEncounters,
          startOffsetMs: sharedTimeRange.startMs,
          endOffsetMs: sharedTimeRange.endMs,
        }
      : null;

    setViewState((prev) => ({
      ...prev,
      ...(usesPanelLayout ? { panels: orderedPanels, panelOptions: orderedOptions } : {}),
      encounters: resolvedEncounters,
      enemies: enemyIDs,
      players: playerIDs,
      includeWipes: payload.view?.includeWipes ?? false,
    }));
    // Sync the parent so its encounter state matches, preventing the
    // parent→child sync effect from overwriting the shared-link selection.
    onSelectEncounters?.(resolvedEncounters);
    setActiveLayoutId(usesPanelLayout ? (typeof payload.layoutId === "string" && !migratesPlayerTimelinePage ? payload.layoutId : null) : null);
    if (usesPanelLayout) {
      setImportedLayoutItems(orderedItems);
      setImportedLayoutAppearance(importedAppearance);
      setActivePresetId(migratesPlayerTimelinePage ? "player_timeline" : null);
      if (migratesPlayerTimelinePage) {
        setPageState(undefined);
        setImportedPageState(undefined);
      }
    } else {
      const requestedPreset = sharedPageLayout?.presetId
        ? PRESET_LAYOUTS_BY_ID[sharedPageLayout.presetId]
        : null;
      const pagePreset = requestedPreset?.kind === "page" && requestedPreset.pageType === sharedPageType
        ? requestedPreset
        : PRESET_LAYOUTS.find((preset) => preset.kind === "page" && preset.pageType === sharedPageType);
      const sharedPageState = sharedPageLayout?.pageState;
      setActivePresetId(pagePreset?.id ?? DEFAULT_PRESET_ID);
      setPageState((previous: unknown) => samePageState(previous, sharedPageState) ? previous : sharedPageState);
      setImportedPageState((previous: unknown) => samePageState(previous, sharedPageState) ? previous : sharedPageState);
    }

    // Restore per-panel filters if present in the payload.
    const importedFilters: Record<string, PanelFilter[]> = {};
    if (payload.view?.panelFilters) {
      for (const [id, filters] of Object.entries(payload.view.panelFilters)) {
        if (Array.isArray(filters) && filters.length > 0) {
          importedFilters[id] = filters;
        }
      }
    }
    setSeedFiltersByID(importedFilters);
    setPanelFiltersByID(importedFilters);
    setSeedFiltersVersion((v) => v + 1);

    // Encounter changes normally clear the controller. A shared range is staged
    // above and restored by the encounter-selection effect after this state lands.
    if (!sharedTimeRange) {
      timeRange?.reset();
    }
  }, [allMergedEnemies, applyFocused, instance.capabilities, instance.encounters, instance.players, isMobile, onSelectEncounters, setViewState, timeRange]);

  const handleExportLayout = useCallback(() => {
    const payload = {
      version: 1,
      items: activeLayoutItems,
      panelTypesById: panelTypesByID,
      panelOptionsById: Object.fromEntries(
        Object.entries(panelOptionsByID).filter(([, v]) => v !== null),
      ),
      ...(Object.keys(panelFiltersByID).length > 0
        ? { panelFiltersById: panelFiltersByID }
        : {}),
      ...layoutAppearance,
    };
    const json = JSON.stringify(payload, null, 2);
    navigator.clipboard.writeText(json).then(() => {
      toast.success("Layout copied to clipboard");
    }).catch(() => {
      window.prompt("Copy this layout JSON:", json);
    });
  }, [activeLayoutItems, layoutAppearance, panelTypesByID, panelOptionsByID, panelFiltersByID]);

  /** Applies an id-keyed layout (import, Edit Mode) and returns the items it rendered. */
  const applyLayoutExport = useCallback((parsed: LayoutLabExportV1): GridEditorItem[] => {
    const normalizedItems = normalizeLayoutItems(parsed.items);
    const importedTypes: Record<string, EventsPanelType> = {};
    normalizedItems.forEach((item) => {
      const candidate = parsed.panelTypesById?.[item.id] ?? "empty";
      importedTypes[item.id] = candidate in PANELS || isCustomPanelRef(candidate) || isLuaPanelRef(candidate) ? candidate : "empty";
    });

    const orderedItems = orderLayoutItems(normalizedItems);
    const orderedPanels = orderedItems.map((item) => (importedTypes[item.id] ?? "empty") as PanelType);
    const orderedOptions = orderedItems.map((item) => {
      const option = parsed.panelOptionsById?.[item.id];
      return typeof option === "string" ? option : null;
    });
    setPanels(orderedPanels, orderedOptions);

    setActiveLayoutId(null);
    setImportedLayoutItems(orderedItems);
    setImportedLayoutAppearance(readLayoutAppearance(parsed));
    setActivePresetId(null);

    // Restore per-panel filters from imported layout.
    const importedFilters: Record<string, PanelFilter[]> = {};
    if (parsed.panelFiltersById) {
      for (const [id, filters] of Object.entries(parsed.panelFiltersById)) {
        if (Array.isArray(filters) && filters.length > 0) {
          importedFilters[id] = filters;
        }
      }
    }
    setSeedFiltersByID(importedFilters);
    setPanelFiltersByID(importedFilters);
    setSeedFiltersVersion((v) => v + 1);
    return orderedItems;
  }, [setPanels]);

  const handleImportLayout = useCallback(() => {
    if (!canEditSharedView) return;
    const raw = window.prompt("Paste exported layout JSON");
    if (!raw) return;

    try {
      const parsed = JSON.parse(raw) as {
        version?: number;
        items?: GridEditorItem[];
        panelTypesById?: Record<string, EventsPanelType>;
        panelOptionsById?: Record<string, string>;
        panelFiltersById?: Record<string, PanelFilter[]>;
        seamless?: boolean;
        fit?: boolean;
      };

      if (parsed.version !== 1) {
        throw new Error("Unsupported layout version");
      }
      if (!Array.isArray(parsed.items) || parsed.items.length === 0) {
        throw new Error("Missing items");
      }
      if (!parsed.panelTypesById || typeof parsed.panelTypesById !== "object") {
        throw new Error("Missing panelTypesById");
      }

      applyLayoutExport(parsed as LayoutLabExportV1);
      toast.success("Imported layout", { description: `Applied ${parsed.items.length} panel${parsed.items.length === 1 ? "" : "s"}` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid layout JSON";
      toast.error("Import failed", { description: message });
    }
  }, [applyLayoutExport, canEditSharedView]);

  // ── Layout Edit Mode ────────────────────────────────────────────────────
  // Edits happen on an in-memory draft of the current layout. Done applies it
  // like an import; Cancel discards it. Nothing is persisted.
  const layoutDraft = useLayoutDraft(EMPTY_LAYOUT_DRAFT);
  const resetLayoutDraft = layoutDraft.reset;
  const [layoutEditing, setLayoutEditing] = useState(false);
  const [layoutEditBaseline, setLayoutEditBaseline] = useState("");
  // The items Done last applied. While they are still on screen the page has
  // unsaved layout edits; applying any other layout replaces them.
  const [editedLayoutItems, setEditedLayoutItems] = useState<GridEditorItem[] | null>(null);
  const canEditLayout = isEncounterView && !isMobile && canEditSharedView && !activePageType;
  const layoutEditActive = layoutEditing && canEditLayout;
  layoutEditActiveRef.current = layoutEditActive;
  const layoutDraftSignature = layoutEditActive ? JSON.stringify(layoutDraftToExport(layoutDraft.draft)) : "";
  const layoutDirty = layoutEditActive && layoutDraftSignature !== layoutEditBaseline;
  const hasUnsavedLayoutEdits = layoutDirty || (editedLayoutItems !== null && editedLayoutItems === importedLayoutItems);
  const navigationWarning = instanceNavigationWarning({
    layoutEditing,
    hasUnsavedLayoutEdits,
    liveSessionStatus: liveSession.status,
  });
  useConfirmLinkNavigation(navigationWarning !== null, navigationWarning ?? "");

  const enterLayoutEdit = useCallback(() => {
    if (!canEditLayout) return;
    const current: LayoutDraft = {
      items: activeLayoutItems,
      panelTypesById: panelTypesByID,
      panelOptionsById: panelOptionsByID,
      panelFiltersById: panelFiltersByID,
      appearance: layoutAppearance,
    };
    resetLayoutDraft(current);
    setLayoutEditBaseline(JSON.stringify(layoutDraftToExport(current)));
    setLayoutEditing(true);
  }, [activeLayoutItems, canEditLayout, layoutAppearance, panelFiltersByID, panelOptionsByID, panelTypesByID, resetLayoutDraft]);

  const finishLayoutEdit = useCallback(() => {
    if (layoutDirty) {
      setEditedLayoutItems(applyLayoutExport(layoutDraftToExport(layoutDraft.draft)));
    }
    setLayoutEditing(false);
  }, [applyLayoutExport, layoutDirty, layoutDraft.draft]);

  const cancelLayoutEdit = useCallback(() => {
    if (layoutDirty && !window.confirm("Discard your layout changes?")) return;
    setLayoutEditing(false);
  }, [layoutDirty]);

  useEffect(() => {
    if (!canEditLayout) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.code === "KeyE" && event.shiftKey && !event.repeat) {
        event.preventDefault();
        if (layoutEditActive) finishLayoutEdit();
        else enterLayoutEdit();
      } else if (event.key === "Escape" && layoutEditActive && !document.querySelector("[role=dialog], [role=menu], [role=listbox]")) {
        event.preventDefault();
        cancelLayoutEdit();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canEditLayout, cancelLayoutEdit, enterLayoutEdit, finishLayoutEdit, layoutEditActive]);

  // Layout edits live only in memory, and navigation leaves an active live session.
  useEffect(() => {
    if (!navigationWarning) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [navigationWarning]);

  // ── Save As ─────────────────────────────────────────────────────────────
  const [saveLayoutOpen, setSaveLayoutOpen] = useState(false);
  // Saves the open draft while editing, otherwise the layout on screen.
  const getLayoutToSave = useCallback(() => layoutDraftToExport(layoutEditActive ? layoutDraft.draft : {
    items: activeLayoutItems,
    panelTypesById: panelTypesByID,
    panelOptionsById: panelOptionsByID,
    panelFiltersById: panelFiltersByID,
    appearance: layoutAppearance,
  }), [activeLayoutItems, layoutAppearance, layoutDraft.draft, layoutEditActive, panelFiltersByID, panelOptionsByID, panelTypesByID]);
  const handleLayoutSaved = useCallback((saved: UserPanelLayout) => {
    // What was saved is now on screen and in the Layout Book: nothing unsaved remains.
    if (layoutEditActive) {
      applyLayoutExport(layoutDraftToExport(layoutDraft.draft));
      setLayoutEditing(false);
    }
    setEditedLayoutItems(null);
    setActiveLayoutId(saved.id);
  }, [applyLayoutExport, layoutDraft.draft, layoutEditActive]);


  const buildSharedViewPayload = useCallback((): SharedViewPayload => {
    const view: NonNullable<SharedViewPayload["view"]> = {
      encounters: viewState.encounters.length > 0
        ? viewState.encounters
          .map((id) => instance.encounters.findIndex((enc) => enc.id === id))
          .filter((idx) => idx >= 0)
          .join("-")
        : "all",
      enemies: Array.from(viewState.enemies)
        .map((id) => allMergedEnemies.findIndex((enemy) => enemy.id === id))
        .filter((idx) => idx >= 0),
      players: Array.from(viewState.players)
        .map((id) => Object.keys(instance.players ?? {}).sort().indexOf(id))
        .filter((idx) => idx >= 0),
      focused: focusParam,
      ...(viewState.includeWipes ? { includeWipes: true } : {}),
      ...(timeRange?.enabled && timeRange.startOffsetMs != null && timeRange.endOffsetMs != null
        ? { timeRange: { startMs: timeRange.startOffsetMs, endMs: timeRange.endOffsetMs } }
        : {}),
    };

    if (activePageType) {
      return {
        version: 2,
        layout: {
          kind: "page",
          presetId: activePresetId ?? undefined,
          pageType: activePageType,
          ...(pageState !== undefined ? { pageState } : {}),
        },
        view,
      };
    }

    return {
      version: 2,
      layoutId: activeLayoutId ?? undefined,
      layout: {
        kind: "panels",
        items: activeLayoutItems,
        ...layoutAppearance,
        panelTypesById: Object.fromEntries(Object.entries(panelTypesByID).map(([id, panelType]) => [
          id,
          canonicalizeCustomPanelRef(panelType) ?? panelType,
        ])) as Record<string, EventsPanelType>,
      },
      view: {
        ...view,
        panelOptions: Object.fromEntries(
          Object.entries(panelOptionsByID).filter(([, value]) => value !== null),
        ),
        ...(Object.keys(panelFiltersByID).length > 0 ? { panelFilters: panelFiltersByID } : {}),
      },
    };
  }, [activeLayoutId, activeLayoutItems, activePageType, activePresetId, layoutAppearance, allMergedEnemies, focusParam, instance.encounters, instance.players, pageState, panelFiltersByID, panelOptionsByID, panelTypesByID, timeRange?.enabled, timeRange?.startOffsetMs, timeRange?.endOffsetMs, viewState.encounters, viewState.enemies, viewState.includeWipes, viewState.players]);

  useEffect(() => {
    registerViewApplier((view) => {
      const payload = validateSharedViewPayload(view, instance.id, instance.id) as unknown as SharedViewPayload;
      applySharedViewPayload(payload);
    });
    return () => registerViewApplier(null);
  }, [applySharedViewPayload, instance.id, registerViewApplier]);

  useEffect(() => {
    publishLiveView(buildSharedViewPayload());
  }, [buildSharedViewPayload, publishLiveView]);

  const copyStateToClipboard = useCallback(async () => {
    try {
      const payload = buildSharedViewPayload();
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      toast.success("State JSON copied");
    } catch {
      toast.error("Failed to copy state JSON");
    }
  }, [buildSharedViewPayload]);

  const importStateFromJSON = useCallback(() => {
    if (!canEditSharedView) return;
    const raw = window.prompt("Paste shared state JSON");
    if (!raw) {
      return;
    }

    try {
      const parsed = JSON.parse(raw) as SharedViewPayload;
      applySharedViewPayload(parsed);
      toast.success("State imported from JSON");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid state JSON";
      toast.error("Import failed", { description: message });
    }
  }, [applySharedViewPayload, canEditSharedView]);

  const handleShareButtonContextMenu = useCallback((event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setShareContextMenu({ x: event.clientX, y: event.clientY });
  }, []);

  useEffect(() => {
    if (!shareContextMenu) return;

    const close = () => setShareContextMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", close);
    };
  }, [shareContextMenu]);

  const handleShareView = useCallback(async () => {
    if (instance.unlisted || reconstruction || !isLoggedIn) {
      const url = window.location.href;
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Share link copied", { description: url });
      } catch {
        toast.error("Failed to copy link");
      }
      return;
    }

    const payload: SharedViewPayload = buildSharedViewPayload();

    try {
      const result = await createShare.mutateAsync({
        instance_id: instance.id,
        payload: payload as unknown as Record<string, string>,
      });
      const url = withInstanceViewMode(result.url, viewMode);
      await navigator.clipboard.writeText(url);
      toast.success("Share link copied", { description: url });
    } catch (error) {
      toast.error("Failed to create share link", {
        description: error instanceof Error ? toastError(error) : "An unexpected error occurred.",
      });
    }
  }, [buildSharedViewPayload, createShare, instance.id, instance.unlisted, reconstruction, isLoggedIn, viewMode]);

  const handleShareWithoutLayout = useCallback(async () => {
    const url = withInstanceViewMode(
      `${window.location.origin}/instances/${instance.slug || instance.id}`,
      viewMode,
    );

    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied", { description: url });
    } catch {
      toast.error("Failed to copy link");
    }
  }, [instance.slug, instance.id, viewMode]);


  const castResetToDefault = useCallback(() => {
    if (!canEditSharedView) return;
    resetView();
    toast.success("Cast layout", { description: "Reset to Default" });
  }, [canEditSharedView, resetView]);

  const castLayout = useCallback((layout: UserPanelLayout) => {
    if (!canEditSharedView) return;
    try {
      const parsed = parsePanelLayout(layout);
      const normalizedItems = normalizeLayoutItems(parsed.items);
      const castTypes: Record<string, EventsPanelType> = {};
      normalizedItems.forEach((item) => {
        const candidate = parsed.panelTypesById?.[item.id] ?? "empty";
        castTypes[item.id] = candidate in PANELS || isCustomPanelRef(candidate) || isLuaPanelRef(candidate) ? candidate : "empty";
      });

      const orderedItems = orderLayoutItems(normalizedItems);
      const orderedPanels = orderedItems.map((item) => (castTypes[item.id] ?? "empty") as PanelType);
      const orderedOptions = orderedItems.map((item) => {
        const option = parsed.panelOptionsById?.[item.id];
        return typeof option === "string" ? option : null;
      });
      setPanels(orderedPanels, orderedOptions);
      setActiveLayoutId(layout.id);
      setImportedLayoutItems(orderedItems);
      setImportedLayoutAppearance(readLayoutAppearance(parsed));
      setActivePresetId(null);

      // Restore per-panel filters from the layout.
      const importedFilters: Record<string, PanelFilter[]> = {};
      if (parsed.panelFiltersById) {
        for (const [id, filters] of Object.entries(parsed.panelFiltersById)) {
          if (Array.isArray(filters) && filters.length > 0) {
            importedFilters[id] = filters;
          }
        }
      }
      setSeedFiltersByID(importedFilters);
      setPanelFiltersByID(importedFilters);
      setSeedFiltersVersion((v) => v + 1);

      toast.success("Cast layout", { description: layout.title });
    } catch {
      toast.error("Failed to cast layout", { description: "Layout payload is invalid." });
    }
  }, [canEditSharedView, setPanels]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) {
        return;
      }

      if (event.key < "0" || event.key > "9") {
        return;
      }
      // Casting would change the live layout under an open edit draft.
      if (layoutEditActiveRef.current) {
        return;
      }

      // Still allow casting layouts while the action bar is suppressed
      // (replay overlay occupies the same space), just don't pop it up.
      if (!suppressActionBar) {
        setActionBarOpen(true);
      }
      const layoutID = actionBarSlots[event.key as keyof LayoutActionBarSlots];
      if (!layoutID) {
        return;
      }

      const layout = actionBarLayoutsByID.get(layoutID);
      if (!layout) {
        return;
      }

      event.preventDefault();
      castLayout(layout);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [actionBarLayoutsByID, actionBarSlots, castLayout, suppressActionBar]);


  // Applying the imported payload changes callbacks used to build the view. Keep
  // the fetch keyed only to the URL code so those changes cannot re-import it.
  const applySharedViewPayloadRef = useRef(applySharedViewPayload);
  useEffect(() => {
    applySharedViewPayloadRef.current = applySharedViewPayload;
  }, [applySharedViewPayload]);

  useEffect(() => {
    if (!importCode) return;

    let cancelled = false;
    void (async () => {
      try {
        const shared = await fetchSharedView(importCode);
        if (cancelled) return;
        const payload = validateSharedViewPayload(
          shared.payload,
          shared.instance_id,
          instance.id,
        ) as unknown as SharedViewPayload;
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          next.delete("import");
          return next;
        });
        applySharedViewPayloadRef.current(payload);
        toast.success("Loaded view from shared url, refreshing the page will reset to your default layout.");
      } catch {
        if (cancelled) return;
        toast.error("Failed to import shared view");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [importCode, instance.id, setSearchParams]);

  const selectedEncounters = useMemo(
    () => instance.encounters.filter((e) => selectedIds.includes(e.id)),
    [instance.encounters, selectedIds],
  );
  const invalidEncounters = useMemo(
    () => instance.encounters.filter((encounter) => encounter.invalidatedAt),
    [instance.encounters],
  );
  const activePhaseId = useMemo(() => activePhaseForTimeRange(
    selectedEncounters,
    timeRange?.enabled ?? false,
    timeRange?.startOffsetMs ?? null,
    timeRange?.endOffsetMs ?? null,
  ), [selectedEncounters, timeRange?.enabled, timeRange?.startOffsetMs, timeRange?.endOffsetMs]);
  const rankingWindowActive = rankingWindowActiveForTimeRange(
    selectedEncounters,
    timeRange?.enabled ?? false,
    timeRange?.startOffsetMs ?? null,
    timeRange?.endOffsetMs ?? null,
  );
  const trashGroups = groupTrashEncounters(instance.encounters);

  const headerBg = getInstanceBackground(instance.name);
  const heroic = !instance.mixedDifficulty && isHeroic(instance);

  const elapsedDurationMs = instance.endTime
    ? new Date(instance.endTime).getTime() - new Date(instance.startTime).getTime()
    : null;
  const totalDurationMs = useMemo(() => {
    return selectedEncounters.reduce((acc, enc) => {
      const start = new Date(enc.start_time).getTime();
      const end = new Date(enc.end_time).getTime();
      return acc + (end - start);
    }, 0);
  }, [selectedEncounters]);

  // Instance-wide combat duration (all encounters, for header)
  const instanceCombatDurationMs = useMemo(() => {
    return instance.encounters.reduce((acc, enc) => {
      const start = new Date(enc.start_time).getTime();
      const end = new Date(enc.end_time).getTime();
      return acc + (end - start);
    }, 0);
  }, [instance.encounters]);
  
  // Build panel context for explainer view
  const explainerPanelContext: PanelContext = useMemo(() => ({
    instance,
    selectedEncounterIds: selectedEncounters.map(e => e.id),
    entitySelection: {
      enemyIds: viewState.enemies,
      playerIds: viewState.players,
    },
    onSelectEncounters: setInternalSelectedIds,
    onTogglePlayer: togglePlayerSelection,
    onTogglePlayers: togglePlayersSelection,
  }), [instance, selectedEncounters, viewState.enemies, viewState.players, setInternalSelectedIds, togglePlayerSelection, togglePlayersSelection]);
  
  const customPanelRegistry = useCustomPanelRegistry();
  const selectableCustomPanels = useMemo(
    () => listSelectableCustomPanels(customPanelRegistry).map(({ ref, panel, installation }) => ({
      id: canonicalizeCustomPanelRef(ref) ?? ref,
      label: panel.name,
      description: panel.description ?? installation.manifest.plugin.description ?? `Developer panel from ${installation.repository}`,
      queryable: false,
      hidden: false,
    })),
    [customPanelRegistry],
  );
  const luaPanelCatalog = useLuaPanelCatalog();
  const selectableLuaPanels = useMemo(() => (luaPanelCatalog.data ?? [])
    .filter((project) => project.release)
    .map((project) => ({
      id: luaPanelRef(project.id, "release"),
      label: project.name,
      description: "Sandboxed addon (automatically follows its latest release)",
      queryable: false,
      hidden: false,
    })), [luaPanelCatalog.data]);
  const availableStripCatalog = useMemo(() => Object.entries(STRIPS).map(([id, strip]) => ({
    id,
    label: strip.label,
    defaultOrientation: strip.defaultOrientation,
    supportedOrientations: [...strip.supportedOrientations],
    size: strip.size,
  })), []);

  const inferenceStateSignature = JSON.stringify({
    instanceId: instance.id,
    selectedIds,
    players: [...viewState.players].sort(),
    enemies: [...viewState.enemies].sort(),
    includeWipes: viewState.includeWipes,
    timeRange: timeRange ? [timeRange.enabled, timeRange.startOffsetMs, timeRange.endOffsetMs] : null,
    activePresetId,
    activeLayoutItems,
    layoutAppearance,
    panelTypesByID,
    panelOptionsByID,
    panelFiltersByID,
    selectableCustomPanelIds: selectableCustomPanels.map((panel) => panel.id),
    selectableLuaPanelIds: selectableLuaPanels.map((panel) => panel.id),
    availableStripCatalog,
  });
  const inferenceRevisionRef = useRef({ signature: inferenceStateSignature, revision: 0 });
  if (inferenceRevisionRef.current.signature !== inferenceStateSignature) {
    inferenceRevisionRef.current = {
      signature: inferenceStateSignature,
      revision: inferenceRevisionRef.current.revision + 1,
    };
  }
  const inferenceState: InstanceUIState = {
    revision: inferenceRevisionRef.current.revision,
    instanceId: instance.id,
    instanceName: instance.name,
    selectedEncounterIds: selectedIds,
    selectedPlayerIds: [...viewState.players].sort(),
    selectedEnemyIds: [...viewState.enemies].sort(),
    includeWipes: viewState.includeWipes,
    timeRange: {
      enabled: timeRange?.enabled ?? false,
      startOffsetMs: timeRange?.startOffsetMs ?? null,
      endOffsetMs: timeRange?.endOffsetMs ?? null,
    },
    presetId: activePresetId,
    layoutAppearance,
    layoutItems: activeLayoutItems,
    panelTypesById: panelTypesByID,
    panelOptionsById: panelOptionsByID,
    panelFiltersById: panelFiltersByID,
    availableEncounterIds: instance.encounters.map((encounter) => encounter.id),
    availablePlayerIds: Object.keys(instance.players ?? {}).sort(),
    availableEnemyIds: allMergedEnemies.map((enemy) => enemy.id),
    availablePanelCatalog: [
      ...Object.entries(PANELS).map(([id, panel]) => ({
        id,
        label: panel.label,
        description: PANEL_AI_DESCRIPTIONS[id as BuiltinPanelType],
        queryable: isQueryablePanelType(id),
        hidden: panel.hidden === true,
      })),
      ...selectableCustomPanels,
      ...selectableLuaPanels,
    ],
    availablePanelTypes: [...Object.keys(PANELS), ...selectableCustomPanels.map((panel) => panel.id), ...selectableLuaPanels.map((panel) => panel.id)],
    availableStripCatalog,
    availablePresets: getAvailablePresetLayouts(instance.capabilities ?? [], isMobile).map((preset) => preset.id),
  };
  const setInferencePanelFilters = (panelId: string, filters: PanelFilter[]) => {
    setPanelFiltersByID((previous) => ({ ...previous, [panelId]: filters }));
    setSeedFiltersByID((previous) => ({ ...previous, [panelId]: filters }));
    setSeedFiltersVersion((version) => version + 1);
    setActivePresetId(null);
  };

  // The Player Timeline page's help uses the same ?explain= URL, with its own view.
  if ((explainerPanelType as string | null) === PLAYER_TIMELINE_HELP) {
    return <PlayerTimelineHelp onExit={handleExplainerExit} />;
  }

  // If explainer mode is active on desktop, show only the explainer view
  if (explainerPanelType && !isMobile) {
    return (
      <PanelExplainerView
        panelType={explainerPanelType}
        panelOption={searchParams.get("explainOpt")}
        context={explainerPanelContext}
        durationMs={totalDurationMs}
        onExit={handleExplainerExit}
      />
    );
  }

  return (
    <div
      data-live-cursor-surface="instance"
      className={cn(
        "w-full",
        // Focus mode reads as its own space: an accent line along the top and a faint tint behind the panels.
        focused ? "flex h-screen flex-col overflow-hidden border-t-2 border-primary bg-primary/[0.06] p-2" : "py-6",
        // Mobile: minimal padding, full width
        !focused && (isMobile ? "px-2" : "px-4"),
      )}
    >
      <SaveLayoutSheet
        open={saveLayoutOpen}
        onOpenChange={setSaveLayoutOpen}
        getLayout={getLayoutToSave}
        activeLayoutId={activeLayoutId}
        onSaved={handleLayoutSaved}
      />
      <InstanceInferenceCapability
        state={inferenceState}
        canMutate={canEditSharedView && !layoutEditActive}
        canMutateLayout={canEditLayout && !layoutEditActive}
        readOnlyReason={layoutEditActive ? "The user is editing this layout; view changes are paused until they finish." : undefined}
        layoutReadOnlyReason={layoutEditActive
          ? "The user is editing this layout; layout changes are paused until they finish."
          : isMobile
            ? "Layouts cannot be edited on mobile."
            : activePageType
              ? "Page-style layouts cannot be edited by the assistant."
              : undefined}
        onApplyPreset={applyPreset}
        onApplyLayout={(layout) => { applyLayoutExport(layout); }}
        onSetPanel={(panelId, panelType) => handlePanelTypeChangeByID(panelId, panelType as EventsPanelType)}
        onSetPanelOption={handlePanelOptionChangeByID}
        onSetPanelFilters={setInferencePanelFilters}
        onSelectEncounters={setInternalSelectedIds}
        onSelectPlayers={(ids) => setPlayers(new Set(ids))}
        onSelectEnemies={(ids) => setEnemies(new Set(ids))}
        onSetTimeRange={(startOffsetMs, endOffsetMs) => timeRange?.setRange(startOffsetMs, endOffsetMs)}
        onClearTimeRange={() => timeRange?.reset()}
      />
      {!focused && (<>
      <InstanceHeader
        isMobile={isMobile}
        name={instance.name}
        repairs={instance.repairs}
        nameAttributes={raidEntityAttributes}
        backgroundUrl={headerBg}
        heroic={heroic}
        titleBadges={(
          <>
            {!instance.unlisted && !reconstruction && (
              <ClearParseBadge
                parses={scopedClearParses(instanceTimeParsesQuery.data)}
                lookbackDays={instanceTimeParsesQuery.data?.lookback_days}
              />
            )}
            {reconstruction && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-300" title="Cinematic simulation, not a recovered combat log">Reconstruction</span>
            )}
            {instance.unlisted && !reconstruction && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-300">
                <LockKeyhole className="h-3 w-3" /> Unlisted
              </span>
            )}
            {instance.invalidatedAt && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="cursor-help rounded bg-red-500/15 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-red-400">
                    Invalid
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" align="start" sideOffset={6} className="max-w-sm p-3 normal-case tracking-normal">
                  <div className="space-y-2">
                    <p className="font-semibold text-zinc-100">Invalid log upload</p>
                    <p className="text-sm text-zinc-300">
                      A Chronicle administrator marked this upload invalid. It remains viewable, but does not contribute parse scores, DPS rankings, speedrun results, or duplicate canonical selection.
                    </p>
                    <div className="border-t border-white/10 pt-2">
                      <p className="text-xs font-medium uppercase tracking-wide text-zinc-400">Reason</p>
                      <p className="mt-1 break-words text-sm text-zinc-100">
                        {instance.invalidReason || "No reason was provided."}
                      </p>
                    </div>
                  </div>
                </TooltipContent>
              </Tooltip>
            )}
            {!instance.invalidatedAt && <PartialInvalidBadge encounters={invalidEncounters} />}
            {duplicateGroupId && (
              <DuplicatesBadge instanceId={instance.id} duplicateGroupId={duplicateGroupId} />
            )}
            {isMobile && !reconstruction && <DungeonInstanceSetSwitcher instanceId={instance.id} variant="stepper" />}
            {!reconstruction && <OwnerAdFreeBadge subject="log" />}
          </>
        )}
        difficulty={instance.maxPlayers != null && instance.maxPlayers > 0 ? {
          maxPlayers: instance.maxPlayers,
          encounters: instance.encounters,
          mixedDifficulty: instance.mixedDifficulty ?? false,
        } : undefined}
        guild={instance.guild ? (
          <Link
            to={`/g/${instance.guild.id}`}
            className="text-amber-500 hover:underline"
            {...(guildEntity ? entityAttributes(guildEntity) : {})}
          >
            &lt;{instance.guild.name}&gt;
          </Link>
        ) : undefined}
        realm={instance.realm}
        startTimeLabel={formatTime(instance.startTime)}
        elapsedDurationMs={elapsedDurationMs}
        combatDurationMs={instanceCombatDurationMs}
        rankedDurationMs={instanceSpeedrun?.ranked_duration_ms}
        bossToBossDurationMs={instanceSpeedrun?.boss_to_boss_duration_ms}
        desktopModeSwitch={overviewEnabled ? <InstanceViewModeSwitch value={viewMode} onChange={setViewMode} /> : undefined}
        mobileMenu={(
          <>
            <InstanceMenu
              onImportLayout={isEncounterView && canEditSharedView ? handleImportLayout : undefined}
              onExportLayout={isEncounterView && !activePageType ? handleExportLayout : undefined}
              onPopOutLayout={isEncounterView && canEditSharedView ? popOutLayout : undefined}
              onEditLayout={canEditLayout && !layoutEditActive ? enterLayoutEdit : undefined}
              onSaveLayout={isEncounterView && !activePageType ? () => setSaveLayoutOpen(true) : undefined}
              layoutPoppedOut={isEncounterView && layoutPopup !== null}
              onResetView={isEncounterView && canEditSharedView ? resetView : undefined}
              onOpenTimeRange={isEncounterView && canEditSharedView ? onOpenTimeRange : undefined}
              instanceId={instance.id}
              logGroupId={instance.logGroupId}
              instanceName={instance.name}
              invalidated={Boolean(instance.invalidatedAt)}
              selectedEncounter={selectedEncounters.length === 1 ? selectedEncounters[0] : undefined}
              logDetailUrl={logDetailUrl}
              layoutLabUrl={isEncounterView && !activePageType && activeLayoutId ? `/account/layout-lab?layoutId=${activeLayoutId}` : undefined}
              duplicateGroupId={duplicateGroupId}
              canAdminLogs={canAdminLogs}
              canInvalidateLogs={canInvalidateLogs}
              isMobile={isMobile}
              viewMode={overviewEnabled ? viewMode : undefined}
              onViewModeChange={overviewEnabled ? setViewMode : undefined}
              isLoggedIn={isLoggedIn}
              onShareWithLayout={() => { void handleShareView(); }}
              onShareWithoutLayout={() => { void handleShareWithoutLayout(); }}
              youtubeButton={youtubeButton}
              showHints={showHints}
              onOpenHelp={() => setHelpOpen(true)}
            />
            {showHints && <InstanceHelpSheet open={helpOpen} onOpenChange={setHelpOpen} />}
          </>
        )}
        desktopActions={(
          <>
            {showLiveSessionControls && !reconstruction && (
              <LiveSessionButton instanceId={instance.id} canCreate={isLoggedIn} />
            )}
            <DropdownMenu modal={false}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <span onContextMenu={handleShareButtonContextMenu}>
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        disabled={!isLoggedIn && !instance.unlisted}
                      >
                        <Share2 className="h-4 w-4" />
                        Share
                      </Button>
                    </span>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                {!isLoggedIn && !instance.unlisted && <TooltipContent>You must be logged in to share</TooltipContent>}
              </Tooltip>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => { void handleShareView(); }}>
                  Share with layout
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => { void handleShareWithoutLayout(); }}>
                  Share without layout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {isEncounterView && youtubeButton}
            {showHints && (
              <>
                <div className="relative">
                  <Button
                    variant={hasSeenHelp ? "ghost" : "default"}
                    size="sm"
                    className={cn(
                      "gap-1.5",
                      !hasSeenHelp && "animate-bounce shadow-lg shadow-primary/25"
                    )}
                    onClick={() => setHelpOpen(true)}
                  >
                    <HelpCircle className="h-4 w-4" />
                    <span className="hidden sm:inline">Help</span>
                    {!hasSeenHelp && (
                      <span className="absolute -right-1 -top-1 flex h-3 w-3">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
                        <span className="relative inline-flex h-3 w-3 rounded-full bg-primary" />
                      </span>
                    )}
                  </Button>
                </div>
                <InstanceHelpSheet open={helpOpen} onOpenChange={setHelpOpen} />
              </>
            )}
            <InstanceMenu
              onImportLayout={isEncounterView && canEditSharedView ? handleImportLayout : undefined}
              onExportLayout={isEncounterView && !activePageType ? handleExportLayout : undefined}
              onPopOutLayout={isEncounterView && canEditSharedView ? popOutLayout : undefined}
              onEditLayout={canEditLayout && !layoutEditActive ? enterLayoutEdit : undefined}
              onSaveLayout={isEncounterView && !activePageType ? () => setSaveLayoutOpen(true) : undefined}
              layoutPoppedOut={isEncounterView && layoutPopup !== null}
              onResetView={isEncounterView && canEditSharedView ? resetView : undefined}
              onOpenTimeRange={isEncounterView && canEditSharedView ? onOpenTimeRange : undefined}
              instanceId={instance.id}
              logGroupId={instance.logGroupId}
              instanceName={instance.name}
              invalidated={Boolean(instance.invalidatedAt)}
              selectedEncounter={selectedEncounters.length === 1 ? selectedEncounters[0] : undefined}
              logDetailUrl={logDetailUrl}
              layoutLabUrl={isEncounterView && !activePageType && activeLayoutId ? `/account/layout-lab?layoutId=${activeLayoutId}` : undefined}
              duplicateGroupId={duplicateGroupId}
              canAdminLogs={canAdminLogs}
              canInvalidateLogs={canInvalidateLogs}
            />
          </>
        )}
      />
      {!isMobile && !reconstruction && <DungeonInstanceSetSwitcher instanceId={instance.id} variant="tabs" />}
      </>)}


      {/* Share context menu (right-click) */}
      {shareContextMenu && (
        <div
          className="fixed z-[120] min-w-56 rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
          style={{ left: shareContextMenu.x, top: shareContextMenu.y }}
        >
          <button
            type="button"
            disabled={!isLoggedIn}
            className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50"
            onClick={() => {
              setShareContextMenu(null);
              void handleShareView();
            }}
          >
            Share
          </button>
          <button
            type="button"
            className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground"
            onClick={() => {
              setShareContextMenu(null);
              importStateFromJSON();
            }}
          >
            Import from JSON
          </button>
          <button
            type="button"
            className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground"
            onClick={() => {
              setShareContextMenu(null);
              void copyStateToClipboard();
            }}
          >
            Copy to clipboard
          </button>
        </div>
      )}

      {isEncounterView && actionBarOpen && !suppressActionBar && (
        <div className="fixed bottom-[calc(1.25rem+var(--compare-tray-offset,0px)+var(--mobile-ad-offset,0px))] left-0 right-0 z-[80] flex justify-center px-2 sm:left-1/2 sm:right-auto sm:w-auto sm:-translate-x-1/2 sm:px-0">
          <div className="inline-flex max-w-full flex-col items-center gap-2">
            {!isMobile && (
              <button
                type="button"
                onClick={castResetToDefault}
                className="rounded-full bg-secondary px-4 py-1.5 text-sm font-semibold text-secondary-foreground shadow hover:bg-secondary/90 transition-colors"
              >
                Reset to Default
              </button>
            )}
            <div className="relative inline-flex max-w-full">
              <Button
                variant="secondary"
                size="icon"
                className="absolute -right-2 -top-2 z-[81] h-7 w-7 rounded-full border border-zinc-600 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                onClick={() => setActionBarOpen(false)}
                aria-label="Dismiss action bar"
              >
                <X className="h-4 w-4" />
              </Button>
              <InstanceActionBar
                slots={actionBarSlots}
                layouts={instanceDefaults?.action_bar_layouts ?? []}
                onCast={castLayout}
                onResetToDefault={castResetToDefault}
                mobileKeypad={isMobile}
              />
            </div>
          </div>
        </div>
      )}

      {isEncounterView ? (
        <div className={cn("flex gap-6 relative", focused && "min-h-0 flex-1 gap-3")}>
        {/* Mobile backdrop */}
        {isMobile && sidebarOpen && (
          <div 
            className="fixed inset-0 z-40 bg-black/50"
            onClick={() => setSidebarOpen(false)}
          />
        )}
        
        {sidebarOpen && (
          <EncounterSidebar
            instanceId={instance.id}
            raidInstance={instance}
            onShowOverview={overviewEnabled ? () => setViewMode("overview") : undefined}
            onCollapse={() => setSidebarOpen(false)}
            encounters={instance.encounters}
            trashGroups={trashGroups}
            selectedIds={selectedIds}
            activePhaseId={activePhaseId}
            rankingWindowActive={rankingWindowActive}
            rankedDamage={!activePageType && activeLayoutItems.some(({ id }) =>
              panelTypesByID[id] === "damage_done" && panelOptionsByID[id]?.split(",").includes(EXCLUDE_UNRANKED_DAMAGE_OPTION)
            )}
            onSelect={handleSelect}
            onSelectMany={(ids) => {
              setInternalSelectedIds(ids);
            }}
            onSelectPhase={handleSelectPhase}
            isMobile={isMobile}
            showHints={showHints}
            includeWipes={viewState.includeWipes}
            onIncludeWipesChange={handleIncludeWipesChange}
            showRankings={!instance.unlisted && !reconstruction}
            instanceStartTime={instance.startTime}
          />
        )}
        
        {instance.encounters.length === 0 ? (
          <div className="flex-1 flex items-center justify-center">
            <Card className="max-w-xl p-6 text-center">
              <p className="text-lg font-semibold">No encounters were parsed for this instance</p>
              <p className="mt-2 text-sm text-muted-foreground">
                The log matched this instance, but it did not produce any finalized encounters. This usually means the log only contains trash, setup activity, or incomplete combat for the zone.
              </p>
            </Card>
          </div>
        ) : selectedEncounters.length > 0 ? (
          <EncounterDetail
            instance={instance}
            encounters={selectedEncounters}
            players={instance.players ?? {}}
            canInvalidateRankings={canInvalidateLogs}
            entitySelection={entitySelection}
            layoutItems={activeLayoutItems}
            panelTypesById={panelTypesByID}
            panelOptionsById={panelOptionsByID}
            seedFiltersByID={seedFiltersByID}
            seedFiltersVersion={seedFiltersVersion}
            onPanelTypeChange={handlePanelTypeChangeByID}
            onStripTypeChange={handleStripTypeChangeByID}
            onPanelOptionChange={handlePanelOptionChangeByID}
            onPanelFiltersChange={handlePanelFiltersChange}
            onToggleEnemy={toggleEnemySelection}
            onSelectEnemies={selectEnemies}
            onTogglePlayer={togglePlayerSelection}
            onTogglePlayers={togglePlayersSelection}
            onClearSelection={clearEntitySelection}
            onSelectEncounters={setInternalSelectedIds}
            onExplainerClick={handleExplainerClick}
            showHints={showHints}
            isMobile={isMobile}
            activePresetId={activePresetId}
            layoutAppearance={layoutAppearance}
            focused={focused}
            onFocusedChange={setFocused}
            focusActions={focusActions}
            onOpenReplay={onOpenReplay}
            onShowSidebar={!sidebarOpen && !isMobile ? () => setSidebarOpen(true) : undefined}
            onOpenEncounters={isMobile ? handleEncounterButtonClick : undefined}
            pageType={activePageType}
            pageState={pageStateBinding}
            layoutPopup={layoutPopup}
            actionBarSlots={actionBarSlots}
            layouts={instanceDefaults?.action_bar_layouts ?? []}
            onPresetChange={applyPreset}
            onEditLayout={canEditLayout ? enterLayoutEdit : undefined}
            layoutEditor={layoutEditActive ? {
              controller: layoutDraft,
              dirty: layoutDirty,
              onCancel: cancelLayoutEdit,
              onDone: finishLayoutEdit,
              onSave: () => setSaveLayoutOpen(true),
            } : undefined}
          />
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <p className="text-muted-foreground">Select an encounter to view details</p>
          </div>
        )}
      </div>

      ) : (
        <InstanceOverview instance={instance} />
      )}

      {/* Mobile: FAB toggle button - portaled to body to avoid fixed positioning issues */}
      {isEncounterView && isMobile && createPortal(
        <FloatingActionButton
          onClick={handleEncounterButtonClick}
          // Above the compare tray and mobile ad when either is visible.
          className="fixed bottom-[calc(2rem+var(--compare-tray-offset,0px)+var(--mobile-ad-offset,0px))] left-8 z-50"
          attention={!hasSeenSelector && !sidebarOpen}
          title={sidebarOpen ? "Close encounters" : "Show encounters"}
          aria-label={sidebarOpen ? "Close encounters" : "Show encounters"}
        >
          {sidebarOpen ? <X /> : <List />}
        </FloatingActionButton>,
        document.body
      )}

      {/* Mobile: spellbook FAB to toggle action bar (logged-in users only) */}
      {isEncounterView && isMobile && isLoggedIn && createPortal(
        <FloatingActionButton
          onClick={() => {
            setActionBarOpen((prev) => !prev);
            setSidebarOpen(false);
          }}
          data-floating-corner="bottom-right"
          className="fixed bottom-[calc(2rem+var(--compare-tray-offset,0px)+var(--mobile-ad-offset,0px))] right-8 z-50"
          title={actionBarOpen ? "Close action bar" : "Open action bar"}
          aria-label={actionBarOpen ? "Close action bar" : "Open action bar"}
        >
          {actionBarOpen ? <X /> : <BookOpen />}
        </FloatingActionButton>,
        document.body
      )}
    </div>
  );
}

/**
 * Shown beside the preset tabs while a page is open: says it is a page (a
 * fixed view) rather than a layout of panels, with a way back to a layout.
 */
function PageModeIndicator({
  presets,
  onPresetChange,
}: {
  presets: readonly PresetLayout[];
  onPresetChange: (presetId: string) => void;
}) {
  const layout = presets.find((p) => p.id === "summary") ?? presets.find((p) => p.kind === "panels");
  return (
    <div className="ml-auto flex shrink-0 items-center gap-2 pl-3">
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="flex cursor-help items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-medium text-muted-foreground">
            Page
            <HelpCircle className="size-3.5" />
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-[280px]">
          <p className="font-semibold">This is a page, not a layout</p>
          <p className="mt-1">
            A page is a fixed view built for one job, like comparing two players. A layout is a grid of panels you can
            add, remove, resize and rearrange.
          </p>
        </TooltipContent>
      </Tooltip>
      {layout && (
        <button
          type="button"
          onClick={() => onPresetChange(layout.id)}
          className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          Switch to a layout
        </button>
      )}
    </div>
  );
}
