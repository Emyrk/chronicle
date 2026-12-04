import { describe, expect, it } from "vitest";
import { FALLBACK_SERIES_CONFIG } from "./timelineTypes";
import {
  KNOWN_LINES,
  buildSentenceSeries,
  copyLine,
  getCopiedLine,
  parseCopiedLine,
  prepareSeriesForPaste,
} from "./timelineQuickAdd";

describe("line chart quick add", () => {
  it("names and colors a sentence that matches a built-in line", () => {
    const series = buildSentenceSeries({ metric: "heal", from: "all_players", to: "selected_players" }, FALLBACK_SERIES_CONFIG);
    expect(series).toMatchObject({ id: "s1", name: "Healing Taken", stream: "heal", color: "#c1e194" });
    expect(series.filters).toEqual([
      { type: "source_type", value: ["player", "pet"] },
      { type: "target_type", value: "selected_players", combinator: "and" },
    ]);
  });

  it("describes any other sentence and avoids used colors", () => {
    const first = buildSentenceSeries({ metric: "damage", from: "all_enemies", to: "all_players" }, []);
    const second = buildSentenceSeries({ metric: "damage", from: "all_enemies", to: "all_players" }, [first]);
    expect(first.name).toBe("Damage from any enemy to any player");
    expect(second.id).toBe("s2");
    expect(second.color).not.toBe(first.color);
  });

  it("gives every built-in line a distinct sentence", () => {
    const keys = KNOWN_LINES.map((l) => JSON.stringify(l.sentence));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("round-trips a copied line and re-ids it on paste when taken", () => {
    const line = buildSentenceSeries(KNOWN_LINES[0].sentence, []);
    copyLine(line);
    expect(getCopiedLine()).toEqual(line);
    expect(parseCopiedLine(JSON.stringify({ kind: "chronicle-line-chart-series", series: line }))).toEqual(line);
    expect(parseCopiedLine("hello")).toBeNull();

    const pasted = prepareSeriesForPaste(line, [line]);
    expect(pasted.id).not.toBe(line.id);
    expect(pasted.color).not.toBe(line.color);
    expect(pasted.name).toBe("Damage Done (copy)");
    expect(prepareSeriesForPaste(line, [])).toEqual(line);
  });
});
