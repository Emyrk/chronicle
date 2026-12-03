import type { GridEditorItem } from "@/components/layout/GridLayoutEditor";
import type { EventsPanelType } from "./EventsPanels";
import type { PanelFilter } from "./EventsPanels/processors/filters";

// ── Desktop defaults ─────────────────────────────────────────────────────────

export const DEFAULT_INSTANCE_LAYOUT_ITEMS: GridEditorItem[] = [
  { id: "panel-1", title: "Line Chart", x: 0, y: 0, w: 12, h: 4, minW: 4 },
  { id: "panel-2", title: "Damage Done", x: 0, y: 4, w: 6, h: 5, minW: 4 },
  { id: "panel-3", title: "Healing Done", x: 6, y: 4, w: 6, h: 5, minW: 4 },
  { id: "panel-4", title: "Damage Taken", x: 0, y: 9, w: 6, h: 5, minW: 4 },
  { id: "panel-5", title: "Enemy Damage", x: 6, y: 9, w: 6, h: 5, minW: 4 },
];

export const DEFAULT_INSTANCE_PANEL_TYPES: Record<string, EventsPanelType> = {
  "panel-1": "timeline",
  "panel-2": "damage_done",
  "panel-3": "healing_done",
  "panel-4": "damage_taken",
  "panel-5": "enemy_damage_done",
  "panel-6": "periods",
};

export const DEFAULT_INSTANCE_PANEL_OPTIONS: Record<string, string> = {
  "panel-1": "bc:#3b82f6,t:RollingAverages,tl:eyJzZXJpZXMiOlt7ImlkIjoiczAiLCJuYW1lIjoiRGFtYWdlIERvbmUiLCJzdHJlYW0iOiJkYW1hZ2UiLCJhZ2dyZWdhdGlvbiI6InJvbGxpbmdfYXZnIiwiY29sb3IiOiIjMDA3MERFIiwiZmlsdGVycyI6W3sidHlwZSI6InNvdXJjZV90eXBlIiwidmFsdWUiOiJzZWxlY3RlZF9wbGF5ZXJzIiwiYXBwbHlUbyI6WyJkYW1hZ2UiXX0seyJ0eXBlIjoidGFyZ2V0X3R5cGUiLCJ2YWx1ZSI6InNlbGVjdGVkX2VuZW1pZXMiLCJjb21iaW5hdG9yIjoiYW5kIiwiYXBwbHlUbyI6WyJkYW1hZ2UiXX1dfSx7ImlkIjoiczEiLCJuYW1lIjoiSGVhbGluZyBUYWtlbiIsInN0cmVhbSI6ImhlYWwiLCJhZ2dyZWdhdGlvbiI6InJvbGxpbmdfYXZnIiwiY29sb3IiOiIjQUJENDczIiwiZmlsdGVycyI6W3sidHlwZSI6InNvdXJjZV90eXBlIiwidmFsdWUiOlsicGxheWVyIiwicGV0Il0sImFwcGx5VG8iOlsiaGVhbCJdfSx7InR5cGUiOiJ0YXJnZXRfdHlwZSIsInZhbHVlIjoic2VsZWN0ZWRfcGxheWVycyIsImNvbWJpbmF0b3IiOiJhbmQiLCJhcHBseVRvIjpbImhlYWwiXX1dfSx7ImlkIjoiczIiLCJuYW1lIjoiRGFtYWdlIFRha2VuIiwic3RyZWFtIjoiZGFtYWdlIiwiYWdncmVnYXRpb24iOiJyb2xsaW5nX2F2ZyIsImNvbG9yIjoiI0M0MUYzQiIsImZpbHRlcnMiOlt7InR5cGUiOiJzb3VyY2VfdHlwZSIsInZhbHVlIjoic2VsZWN0ZWRfZW5lbWllcyJ9LHsidHlwZSI6InRhcmdldF90eXBlIiwidmFsdWUiOiJzZWxlY3RlZF9wbGF5ZXJzIiwiY29tYmluYXRvciI6ImFuZCJ9XX0seyJpZCI6InMzIiwibmFtZSI6IkVmZmVjdGl2ZSBIZWFsaW5nIFRha2VuIiwic3RyZWFtIjoiZWZmZWN0aXZlX2hlYWwiLCJhZ2dyZWdhdGlvbiI6InJvbGxpbmdfYXZnIiwiY29sb3IiOiIjZDhmMGI3IiwiZmlsdGVycyI6W3sidHlwZSI6InNvdXJjZV90eXBlIiwidmFsdWUiOlsicGxheWVyIiwicGV0Il19LHsidHlwZSI6InRhcmdldF90eXBlIiwidmFsdWUiOiJzZWxlY3RlZF9wbGF5ZXJzIiwiY29tYmluYXRvciI6ImFuZCJ9XX1dLCJzZXR0aW5ncyI6eyJiaW5NcyI6NTAwLCJoaWRkZW5TZXJpZXMiOlsiczEiXSwiYmFja2dyb3VuZCI6InJhaWRfZHVyYWJpbGl0eSIsImFubm90YXRpb25zIjpbInBsYXllcl9kZWF0aHMiXX19",
  "panel-2": "g:merged,p:owner",
  "panel-3": "g:merged,p:owner",
  "panel-4": "g:default,p:individual",
  "panel-5": "g:merged,p:owner",
};

export const DEFAULT_INSTANCE_PANEL_FILTERS: Record<string, PanelFilter[]> = {
  "panel-2": [
    { type: "time_range", value: "controller", applyTo: ["damage"] },
    { type: "target_type", value: "selected_enemies", applyTo: ["damage"] },
  ],
  "panel-3": [
    { type: "time_range", value: "controller", applyTo: ["heal", "absorbed"] },
    { type: "target_type", value: "selected_players", applyTo: ["heal", "absorbed"] },
  ],
  "panel-4": [
    { type: "time_range", value: "controller", applyTo: ["damage"] },
    { type: "source_type", value: "selected_enemies", applyTo: ["damage"] },
  ],
  "panel-5": [
    { type: "time_range", value: "controller", applyTo: ["damage"] },
    { type: "target_type", value: "selected_players", applyTo: ["damage"] },
  ],
};

// ── Position-log defaults ────────────────────────────────────────────────────
// Logs with unit positions get a Mini Map beside the timeline.

export const POSITION_SUMMARY_CAPABILITY = "unit-position";

export const POSITION_SUMMARY_LAYOUT_ITEMS: GridEditorItem[] = [
  { id: "panel-1", title: "Line Chart", x: 0, y: 0, w: 8, h: 4, minW: 4 },
  { id: "panel-6", title: "Mini Map", x: 8, y: 0, w: 4, h: 4, minW: 3 },
  ...DEFAULT_INSTANCE_LAYOUT_ITEMS.filter((item) => item.id !== "panel-1"),
];

export const POSITION_SUMMARY_PANEL_TYPES: Record<string, EventsPanelType> = {
  ...DEFAULT_INSTANCE_PANEL_TYPES,
  "panel-6": "mini_map",
};

/** The built-in default layout for a log: the position summary when the log has positions (desktop only). */
export function defaultInstanceLayout(capabilities: readonly string[], mobile = false) {
  const positions = !mobile && capabilities.includes(POSITION_SUMMARY_CAPABILITY);
  return {
    items: positions ? POSITION_SUMMARY_LAYOUT_ITEMS : DEFAULT_INSTANCE_LAYOUT_ITEMS,
    panelTypes: positions ? POSITION_SUMMARY_PANEL_TYPES : DEFAULT_INSTANCE_PANEL_TYPES,
    panelOptions: DEFAULT_INSTANCE_PANEL_OPTIONS,
  };
}

// ── Mobile defaults ──────────────────────────────────────────────────────────


// ── Alternate layout ─────────────────────────────────────────────────────────

export const ALTERNATE_INSTANCE_LAYOUT_ITEMS: GridEditorItem[] = [
  { id: "panel-1", title: "Damage Done", x: 0, y: 0, w: 6, h: 5, minW: 4 },
  { id: "panel-2", title: "Healing Done", x: 6, y: 0, w: 6, h: 5, minW: 4 },
  { id: "panel-5", title: "All Activity", x: 0, y: 5, w: 12, h: 5, minW: 4 },
  { id: "panel-6", title: "Periods", x: 0, y: 10, w: 12, h: 5, minW: 4 },
];
