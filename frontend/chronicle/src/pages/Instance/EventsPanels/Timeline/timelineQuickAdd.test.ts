import { afterEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_SERIES_CONFIG } from "./timelineTypes";
import {
  KNOWN_LINES,
  buildSentenceSeries,
  copyLine,
  getCopiedLine,
  parseCopiedLine,
  prepareSeriesForPaste,
  quickAddUnits,
  sentenceFromSeries,
  applySentence,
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
    expect(first.name).toBe("Dmg enemies → players");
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
    expect(moroes.name).toBe("Dmg Moroes → Fyros");
    expect(moroes.filters[0]).toEqual({ type: "source_type", value: ["Moroes"] });
    expect(moroes.color).not.toBe(done.color);

    const odd = buildSentenceSeries({ metric: "heal", from: "enemy:Moroes", to: "all_enemies" }, [], units);
    expect(odd.name).toBe("Heal Moroes → enemies");
  });

  it("gives every built-in line a distinct sentence", () => {
    const keys = KNOWN_LINES.map((l) => JSON.stringify(l.sentence));
    expect(new Set(keys).size).toBe(keys.length);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([undefined, {}])("keeps a local copy when navigator is %j", (navigator) => {
    vi.stubGlobal("navigator", navigator);
    const line = buildSentenceSeries(KNOWN_LINES[0].sentence, []);

    expect(() => copyLine(line)).not.toThrow();
    expect(getCopiedLine()).toEqual(line);
    expect(getCopiedLine()).not.toBe(line);
  });

  it("writes a copied line to the system clipboard when available", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const line = buildSentenceSeries(KNOWN_LINES[0].sentence, []);

    copyLine(line);

    expect(writeText).toHaveBeenCalledOnce();
    expect(parseCopiedLine(writeText.mock.calls[0][0])).toEqual(line);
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

describe("editing a line", () => {
  const units = quickAddUnits(
    { "0xP1": { name: "Fyros", class: "Mage" }, "0xP2": { name: "Rodent", class: "Rogue" } },
    { "0xPET": { name: "Imp", owner: "0xP1" }, "0xE1": { name: "Moroes" } },
  );

  it("reads back the sentence of a built line, including a meter row line", () => {
    for (const sentence of [
      KNOWN_LINES[2].sentence,
      { metric: "damage", from: "player:0xP1", to: "enemy:Moroes" },
    ] as const) {
      expect(sentenceFromSeries(buildSentenceSeries(sentence, [], units), units)).toEqual(sentence);
    }
    const rowLine = {
      ...buildSentenceSeries(KNOWN_LINES[0].sentence, []),
      filters: [
        { type: "target_type", value: "selected_enemies" },
        { type: "source_type", value: ["0xP1", "0xPET"], combinator: "and" },
      ],
    } as Parameters<typeof sentenceFromSeries>[0];
    expect(sentenceFromSeries(rowLine, units)).toEqual({ metric: "damage", from: "player:0xP1", to: "selected_enemies" });
  });

  it("gives up on filters a sentence cannot say", () => {
    const line = buildSentenceSeries(KNOWN_LINES[0].sentence, []);
    expect(sentenceFromSeries({ ...line, filters: [...line.filters, { type: "ability_name", value: "Fireball" }] }, units)).toBeNull();
    expect(sentenceFromSeries({ ...line, stream: "slain" }, units)).toBeNull();
  });

  it("keeps the id and takes the new player's class color", () => {
    const line = buildSentenceSeries({ metric: "damage", from: "player:0xP1", to: "selected_enemies" }, [], units);
    const edited = applySentence(line, { metric: "damage", from: "player:0xP2", to: "selected_enemies" }, [], units);
    expect(edited).toMatchObject({ id: line.id, name: "Rodent Damage Done", color: "#FFF569" });
  });
});
