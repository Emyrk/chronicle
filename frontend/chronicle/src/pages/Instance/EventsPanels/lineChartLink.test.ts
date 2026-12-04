import { describe, expect, it } from "vitest";
import { buildRowSeries, pickRowColor, readLineChartConfig, rowSeriesId, toggleLineChartSeries } from "./lineChartLink";
import { serializeTimelineConfig, getDefaultSettings, FALLBACK_SERIES_CONFIG } from "./Timeline/timelineTypes";

describe("buildRowSeries", () => {
  it("pins the row's side to the unit and keeps the panel's other filters", () => {
    const series = buildRowSeries({
      id: rowSeriesId("damage_done", "0xA"),
      name: "Hungrig Damage Done",
      spec: { side: "source", stream: "damage" },
      panelFilters: [
        { type: "source_type", value: ["player", "pet"], applyTo: ["damage"] },
        { type: "time_range", value: "controller", applyTo: ["damage"] },
        { type: "target_type", value: "selected_enemies", applyTo: ["damage"] },
      ],
      guids: ["0xA", "0xPET"],
      usedColors: [],
    });
    expect(series.id).toBe("row:damage_done:0xA");
    expect(series.stream).toBe("damage");
    expect(series.filters).toEqual([
      { type: "target_type", value: "selected_enemies", applyTo: ["damage"] },
      { type: "source_type", value: ["0xA", "0xPET"], combinator: "and" },
    ]);
  });
});

describe("toggleLineChartSeries", () => {
  const settings = { ...getDefaultSettings(), hiddenSeries: ["s1"] };
  const option = `bc:#3b82f6,tl:${serializeTimelineConfig(FALLBACK_SERIES_CONFIG, settings)}`;
  const row = buildRowSeries({
    id: "row:damage_done:0xA",
    name: "A",
    spec: { side: "source", stream: "damage" },
    panelFilters: [],
    guids: ["0xA"],
    usedColors: [],
  });

  it("adds then removes the series and keeps other tokens and settings", () => {
    const added = toggleLineChartSeries(option, row);
    expect(added.startsWith("bc:#3b82f6,tl:")).toBe(true);
    const addedConfig = readLineChartConfig(added);
    expect(addedConfig.series.map((s) => s.id)).toContain(row.id);
    expect(addedConfig.settings.hiddenSeries).toEqual(["s1"]);

    const removed = readLineChartConfig(toggleLineChartSeries(added, row));
    expect(removed.series.map((s) => s.id)).not.toContain(row.id);
  });
});

describe("pickRowColor", () => {
  it("uses the class color, then a shade of it when taken", () => {
    expect(pickRowColor("MAGE", [])).toBe("#69CCF0");
    const shade = pickRowColor("MAGE", ["#69ccf0"]);
    expect(shade).not.toBe("#69CCF0");
    expect(pickRowColor("MAGE", ["#69CCF0", shade])).not.toBe(shade);
  });
});

describe("retargetSeries", () => {
  it("moves a row line to another player: filter, name, id and class color", async () => {
    const { pinnedPlayer, retargetSeries } = await import("./lineChartLink");
    const series = buildRowSeries({
      id: rowSeriesId("damage_done", "0xA"),
      name: "Hungrig Damage Done",
      spec: { side: "source", stream: "damage" },
      panelFilters: [{ type: "target_type", value: "selected_enemies" }],
      guids: ["0xA", "0xPET"],
      className: "HUNTER",
      usedColors: [],
    });
    const players = { "0xA": {}, "0xB": {} };
    const pin = pinnedPlayer(series, players);
    expect(pin).toEqual({ filterIndex: 1, guid: "0xA" });
    const next = retargetSeries(series, pin!, { guid: "0xB", name: "Malal", className: "ROGUE", guids: ["0xB"] }, "Hungrig", [series.color]);
    expect(next.id).toBe("row:damage_done:0xB");
    expect(next.name).toBe("Malal Damage Done");
    expect(next.color).toBe("#FFF569");
    expect(next.filters[1].value).toEqual(["0xB"]);
  });

  it("does not pin built-in selection series", async () => {
    const { pinnedPlayer } = await import("./lineChartLink");
    expect(pinnedPlayer({ ...FALLBACK_SERIES_CONFIG[0] }, { "0xA": {} })).toBeNull();
  });
});
