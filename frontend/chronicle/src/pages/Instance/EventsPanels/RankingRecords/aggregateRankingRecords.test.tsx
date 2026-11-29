import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PanelContext } from "../types";
import { RankingRecordsContent } from "./RankingRecords";
import { describe, expect, it } from "vitest";
import type { InstanceRankingRecord } from "@/api/typesGenerated";
import { aggregateRankingRecords } from "./aggregateRankingRecords";
import { filterRankingRecords } from "./rankingRecordsFilter";

const first: InstanceRankingRecord = {
  id: "row-1", encounter_id: "kill-1", encounter_name: "Baron Geddon", difficulty: "",
  player_guid: "player-1", player_name: "Roggia", player_class: "DRUID",
  player_spec: "Feral", player_sub_spec: "Bear", player_role: "tank", player_level: 60,
  damage_done: 1000, healing_done: 400, absorbed_done: 100, duration_secs: 10,
  dps: 100, hps: 50, alive_percentage: 50, player_deaths: 1,
  log_hashed_slug: "log", killed_at: "2026-01-01T00:00:00Z",
};
const second: InstanceRankingRecord = {
  ...first, id: "row-2", encounter_id: "kill-2", encounter_name: "Garr",
  damage_done: 9000, healing_done: 1500, absorbed_done: 300, duration_secs: 30,
  dps: 300, hps: 60, alive_percentage: 100, player_deaths: 2,
};
const trash: InstanceRankingRecord = { ...first, id: "trash", encounter_id: undefined, encounter_name: "Trash" };

describe("selected ranking records", () => {
  it("filters by encounter ID, including distinct kills of the same boss", () => {
    const repeat = { ...first, id: "repeat", encounter_id: "kill-3" };
    expect(filterRankingRecords([first, second, repeat, trash], "", new Set(["kill-1"]))).toEqual([first]);
    expect(filterRankingRecords([first, second, trash], "", new Set())).toEqual([]);
    expect(filterRankingRecords([first, second, trash], "", new Set(["kill-1", "kill-2"]))).toEqual([first, second]);
  });

  it("applies search within the selected encounters before combining", () => {
    const selected = filterRankingRecords([first, second, trash], "garr", new Set(["kill-1", "kill-2"]));
    expect(aggregateRankingRecords(selected)[0]).toMatchObject({ duration_secs: 30, dps: 300, encounterCount: 1 });
    expect(filterRankingRecords([first, second], "garr", new Set(["kill-1"]))).toEqual([]);
  });
});

describe("combined ranking records", () => {
  it("divides summed totals by summed time, with absorbs included in HPS", () => {
    const original = structuredClone([first, second]);
    const [combined] = aggregateRankingRecords([first, second]);
    expect(combined).toMatchObject({
      encounter_id: undefined, encounterCount: 2, duration_secs: 40,
      damage_done: 10000, healing_done: 1900, absorbed_done: 400,
      dps: 250, hps: 57.5, player_deaths: 3, alive_percentage: 87.5,
    });
    expect([first, second]).toEqual(original);
  });

  it("groups by GUID, keeps each player's recorded time, and identifies mixed specs", () => {
    const other = { ...first, id: "other", player_guid: "player-2" };
    const rows = aggregateRankingRecords([first, { ...second, player_spec: "Restoration", player_role: "healer" }, other]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ player_guid: "player-1", player_spec: "Mixed", player_role: "Mixed", duration_secs: 40 });
    expect(rows[1]).toMatchObject({ player_guid: "player-2", duration_secs: 10, dps: 100 });
  });

  it("retains zero metrics and avoids non-finite rates for zero durations", () => {
    const [row] = aggregateRankingRecords([{ ...first, duration_secs: 0, damage_done: 0, healing_done: 0, absorbed_done: 0 }]);
    expect(row).toMatchObject({ dps: 0, hps: 0, alive_percentage: undefined });
    expect(aggregateRankingRecords([])).toEqual([]);
  });

  it("does not invent missing survival values", () => {
    const [row] = aggregateRankingRecords([first, { ...second, player_deaths: undefined, alive_percentage: undefined }]);
    expect(row.player_deaths).toBeUndefined();
    expect(row.alive_percentage).toBeUndefined();
  });
});

function renderPanel(selectedEncounterIds: string[], combined = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(["instance-ranking-records", "instance-1"], [first, second, trash]);
  const context: PanelContext = {
    instance: { id: "instance-1", unlisted: false, logGroupId: "log", players: {} } as PanelContext["instance"],
    selectedEncounterIds,
    entitySelection: { playerIds: new Set(), enemyIds: new Set() },
    canInvalidateRankings: true,
  };
  try {
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <RankingRecordsContent
          context={context} panelOption={combined ? "combined" : null}
          result={{}} totalEvents={0} processingTimeMs={null} durationMs={0}
          perSecond={false} checkboxChecked={false} loading={false} processing={false} error={null}
        />
      </QueryClientProvider>,
    );
  } finally {
    client.clear();
  }
}

describe("ranking panel presentation", () => {
  it("renders only selected encounters in the raw view and retains admin actions", () => {
    const html = renderPanel(["kill-1"]);
    expect(html).toContain("Baron Geddon");
    expect(html).not.toContain(">Garr<");
    expect(html).not.toContain(">Trash<");
    expect(html).toContain("Invalidate</button>");
    expect(html).toContain('aria-pressed="false"');
  });

  it("renders one combined row per player without single-record admin actions", () => {
    const html = renderPanel(["kill-1", "kill-2"], true);
    expect(html.match(/>Roggia</g)).toHaveLength(1);
    expect(html).toContain("2 recorded");
    expect(html).toContain(">250</td>");
    expect(html).toContain(`>${(57.5).toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>`);
    expect(html).not.toContain("Invalidate</button>");
    expect(html).toContain('aria-pressed="true"');
  });

  it("shows a selection-specific empty state", () => {
    expect(renderPanel([])).toContain("No ranking rows match the selected encounters");
  });
});
