import { describe, expect, it } from "vitest";
import { FALLBACK_SERIES_CONFIG } from "./timelineTypes";
import {
  KNOWN_LINES,
  buildSentenceSeries,
  copyLine,
  getCopiedLine,
  parseCopiedLine,
  prepareSeriesForPaste,
  quickAddUnits,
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

  it("names and colors a line for one player like a meter row line", () => {
    const units = quickAddUnits(
      { "0xP1": { name: "Fyros", class: "Mage" } },
      { "0xPET": { name: "Imp", owner: "0xP1" }, "0xE1": { name: "Moroes" }, "0xE2": { name: "Moroes" } },
    );
    expect(units.enemies).toEqual(["Moroes"]);

    const done = buildSentenceSeries({ metric: "damage", from: "player:0xP1", to: "selected_enemies" }, [], units);
    expect(done.name).toBe("Fyros Damage Done");
    expect(done.color).toBe("#69CCF0");
    expect(done.filters[0]).toEqual({ type: "source_type", value: ["0xP1", "0xPET"] });

    const moroes = buildSentenceSeries({ metric: "damage", from: "enemy:Moroes", to: "player:0xP1" }, [done], units);
    expect(moroes.name).toBe("Damage from Moroes to Fyros");
    expect(moroes.filters[0]).toEqual({ type: "source_type", value: ["Moroes"] });
    expect(moroes.color).not.toBe(done.color);

    const odd = buildSentenceSeries({ metric: "heal", from: "enemy:Moroes", to: "all_enemies" }, [], units);
    expect(odd.name).toBe("Healing from Moroes to any enemy");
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
