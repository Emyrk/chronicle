import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { transformToInstance } from "../Instance/transformInstance";
import { useProcessorAggregation } from "../Instance/EventsPanels/usePanelAggregation";
import { ReportAnalysis } from "./ReportAnalysis";
import { DEFAULT_REPORT_STATE } from "./reportState";

vi.mock("../Instance/EventsPanels/usePanelAggregation", () => ({ useProcessorAggregation: vi.fn() }));
const aggregate = vi.mocked(useProcessorAggregation);
const instance = transformToInstance({
  id: "instance", owner_ads_free: false, log_group_id: "log", name: "Test",
  start_time: "2026-01-01T00:00:00Z", end_time: "2026-01-01T00:01:00Z", players: {}, units: {},
  encounters: [{ id: "fight", instance_id: "instance", name: "Fight", hostiles: [], boss: true, map_id: 1, kill_type: "clean", difficulty: "", start_time: "2026-01-01T00:00:00Z", end_time: "2026-01-01T00:01:00Z" }],
});

beforeEach(() => { aggregate.mockReset(); });
describe("report loading boundaries", () => {
  it("never renders empty totals before the first worker result", () => {
    aggregate.mockReturnValue({ result: {}, loading: false, processing: false, error: null, panelContextKey: "test", totalEvents: 0, processingTimeMs: null });
    const html = renderToStaticMarkup(<ReportAnalysis instance={instance} state={DEFAULT_REPORT_STATE} dispatch={() => undefined} />);
    expect(html).toContain("Analyzing combat events");
    expect(html).not.toContain("<table");
  });

  it("loads deaths independently even if the unused composite aggregation reports an error", () => {
    aggregate.mockImplementation(options => ({
      result: { DeathEvents: [] }, loading: false, processing: false,
      error: options.processor.id === "instance_report" ? new Error("unused stream failed") : null,
      panelContextKey: "test", totalEvents: 0, processingTimeMs: 1,
    }));
    const html = renderToStaticMarkup(<ReportAnalysis instance={instance} state={{ ...DEFAULT_REPORT_STATE, metric: "deaths" }} dispatch={() => undefined} />);
    expect(aggregate.mock.calls[0][0].enabled).toBe(false);
    expect(aggregate.mock.calls[1][0].processor.id).toBe("death_log");
    expect(html).toContain("Player deaths");
    expect(html).not.toContain("unused stream failed");
  });

  it("does not announce an invalid death link while its first result is pending", () => {
    aggregate.mockReturnValue({ result: { DeathEvents: [] }, loading: false, processing: false, error: null, panelContextKey: "test", totalEvents: 0, processingTimeMs: null });
    const html = renderToStaticMarkup(<ReportAnalysis instance={instance} state={{ ...DEFAULT_REPORT_STATE, metric: "deaths", deathId: "pending" }} dispatch={() => undefined} />);
    expect(html).toContain("Loading death history");
    expect(html).not.toContain("not in the current selection");
  });
});
