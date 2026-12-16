import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlayerMetricRow } from "./PlayerMetricChart";
import type { PlayerMetricChartRow } from "./PlayerMetricChartModel";

const player: PlayerMetricChartRow = {
  playerID: "player-1",
  playerName: "Replay Tester",
  className: "Mage",
  specialization: "Fire",
  value: 1_000,
  stackedValue: 100,
  displayValue: 100,
  displayStackedValue: 10,
  rank: 1,
  color: "red",
};

function renderRow(
  animateValues: boolean,
  rowPlayer: PlayerMetricChartRow = player,
  showStackedColumn = false,
): string {
  return renderToStaticMarkup(
    <PlayerMetricRow
      player={rowPlayer}
      rowHeight={30}
      maximumValue={2_000}
      summedValue={1_000}
      showRank
      type="damage"
      showStackedColumn={showStackedColumn}
      animateValues={animateValues}
    />,
  );
}

describe("PlayerMetricRow", () => {
  it("disables primary and stacked bar transitions for replay updates", () => {
    const markup = renderRow(false);

    expect(markup.match(/transition:none/g)).toHaveLength(2);
  });

  it("keeps bar transitions enabled by default outside replay", () => {
    const markup = renderRow(true);

    expect(markup).toContain("transition:width 0.3s ease");
    expect(markup).toContain("transition:left 0.3s ease, width 0.3s ease");
  });

  it("renders only the specialization icon when one is resolved", () => {
    const markup = renderRow(false, {
      ...player,
      specializationIconUrl: "https://icons.example/fire.webp",
    });

    expect(markup).toContain('src="https://icons.example/fire.webp"');
    expect(markup).toContain('data-player-icon="specialization"');
    expect(markup).not.toContain('src="/c/icons/class_mage.png"');
    expect(markup).toContain('width:24px');
  });

  it("falls back to the class icon when no specialization icon exists", () => {
    const markup = renderRow(false, {
      ...player,
      specialization: "",
    });

    expect(markup).toContain('src="/c/icons/class_mage.png"');
    expect(markup).toContain('data-player-icon="class"');
  });

  it("sizes the metric badge to its value without a fixed minimum width", () => {
    const markup = renderRow(false);

    expect(markup).not.toContain("min-width:88px");
  });

  it("reserves an empty stacked percentage column for rows without a stacked value", () => {
    const markup = renderRow(false, {
      ...player,
      stackedValue: undefined,
      displayStackedValue: undefined,
    }, true);

    expect(markup).toContain("data-stacked-percentage");
    expect(markup).not.toContain("% overheal");
  });

  it("does not reserve the stacked percentage column when the chart does not need it", () => {
    const markup = renderRow(false, {
      ...player,
      stackedValue: undefined,
      displayStackedValue: undefined,
    });

    expect(markup).not.toContain("data-stacked-percentage");
  });

  it("does not render a literal zero before rows with a zero stacked value", () => {
    const markup = renderRow(false, {
      ...player,
      stackedValue: 0,
      displayStackedValue: 0,
    });
    const text = markup.replace(/<[^>]+>/g, "");

    expect(text).toMatch(/^#1Replay Tester/);
  });

  it("renders the display value instead of the raw geometry value", () => {
    const markup = renderRow(false);

    expect(markup).toContain(">100.0</span>");
    expect(markup).not.toContain(">1,000.0</span>");
  });
});

it("discloses inferred specialization on the row icon", () => {
  const markup = renderRow(false, { ...player, specialization: "Fire", inferredSpecialization: true });
  expect(markup).toContain("FIRE Mage (inferred; talent data missing)");
});
