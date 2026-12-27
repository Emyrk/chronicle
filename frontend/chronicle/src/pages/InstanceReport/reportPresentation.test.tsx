import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReportTable } from "./ReportTable";
import { ReportGraph } from "./ReportGraph";
import { formatReportTime } from "./reportFormatting";

describe("report table", () => {
  it("shows amount and rate together with separate drilldown and graph controls", () => {
    const html = renderToStaticMarkup(<ReportTable rows={[{ id: "a", name: "Mage", amount: 1200 }]} durationMs={10000} rateLabel="DPS" caption="Damage by player" onSelect={() => undefined} onToggleSeries={() => undefined} selectedSeries={["a"]} />);
    expect(html).toContain("Damage by player");
    expect(html).toContain("100.00%");
    expect(html).toContain(">120<");
    expect(html).toContain('aria-label="Show Mage on graph"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-sort="descending"');
  });

  it("does not invent a rate for zero duration or unavailable hit statistics", () => {
    const html = renderToStaticMarkup(<ReportTable rows={[{ id: "a", name: "Spell", amount: 25 }]} durationMs={0} rateLabel="DPS" caption="Abilities" detail />);
    expect(html).not.toMatch(/NaN|Infinity/);
    expect(html).toContain("—");
  });

  it("renders an explicit empty selection", () => {
    const html = renderToStaticMarkup(<ReportTable rows={[]} durationMs={1000} rateLabel="HPS" caption="Healing" />);
    expect(html).toContain("No matching events in this selection.");
    expect(html).not.toMatch(/NaN|Infinity/);
  });
});

describe("report graph", () => {
  it("provides keyboard range controls and handles empty data", () => {
    const html = renderToStaticMarkup(<ReportGraph series={[]} binMs={1000} durationMs={10000} interval={null} onRange={() => undefined} rateLabel="DPS" />);
    expect(html).toContain('aria-label="Range start in seconds"');
    expect(html).toContain('aria-label="Range end in seconds"');
    expect(html).toContain("Apply range");
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it("offers reset for a selected interval", () => {
    const html = renderToStaticMarkup(<ReportGraph series={[{ id: "a", name: "Damage", color: "blue", points: [{ offsetMs: 1000, amount: 20 }] }]} binMs={1000} durationMs={10000} interval={{ startMs: 1000, endMs: 5000 }} onRange={() => undefined} rateLabel="DPS" />);
    expect(html).toContain("Reset zoom");
    expect(html).toContain("0:01 to 0:05");
    expect(html).not.toMatch(/NaN|Infinity/);
  });

  it("formats encounter offsets consistently", () => {
    expect(formatReportTime(0)).toBe("0:00");
    expect(formatReportTime(65000)).toBe("1:05");
    expect(formatReportTime(-1000)).toBe("0:00");
  });
});
