import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { InstanceReportPage } from "./InstanceReportPage";

const state = vi.hoisted(() => ({ loading: false, siteLoading: false, denied: false, blocked: false, eventsMounted: false }));
vi.mock("@/api/queries", () => ({
  useInstance: () => ({ isLoading: state.loading, error: state.denied ? new Error("Access denied") : null, refetch: vi.fn(), data: { id: "resolved-id", owner_ads_free: false, log_group_id: "log", name: "Test", encounters: [], players: {}, units: {} } }),
  useSiteConfig: () => ({ isLoading: state.siteLoading, error: null, refetch: vi.fn() }),
}));
vi.mock("../Instance/TenantGate", () => ({ useTenantGate: () => ({ blocked: state.blocked ? <p>Other tenant</p> : null, banner: null }) }));
vi.mock("@/hooks/useDatasetId", () => ({ DatasetProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/hooks/instanceEvents", () => ({ InstanceEventsProvider: ({ children, instanceId }: { children: ReactNode; instanceId: string }) => {
  state.eventsMounted = true;
  return <div data-instance={instanceId}>{children}</div>;
} }));
vi.mock("./ReportWorkspace", () => ({ ReportWorkspace: () => <p>Report workspace</p> }));
const render = () => renderToStaticMarkup(<MemoryRouter initialEntries={["/instances/slug/wcl?metric=healing"]}><Routes><Route path="/instances/:instanceId/wcl" element={<InstanceReportPage />} /></Routes></MemoryRouter>);
beforeEach(() => { Object.assign(state, { loading: false, siteLoading: false, denied: false, blocked: false, eventsMounted: false }); });

it.each(["loading", "siteLoading"] as const)("does not mount event consumers while %s", key => {
  state[key] = true;
  expect(render()).toContain("Loading report");
  expect(state.eventsMounted).toBe(false);
});
it("does not mount event consumers for denied metadata", () => {
  state.denied = true;
  expect(render()).toContain("Access denied");
  expect(state.eventsMounted).toBe(false);
});
it("does not mount event consumers behind a tenant block", () => {
  state.blocked = true;
  expect(render()).toContain("Other tenant");
  expect(state.eventsMounted).toBe(false);
});
it("mounts public report consumers using the resolved ID, not the URL slug", () => {
  const html = render();
  expect(html).toContain('data-instance="resolved-id"');
  expect(html).toContain("Report workspace");
});
