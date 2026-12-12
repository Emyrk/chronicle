import type { ReactNode } from "react";
import type { AdminBulkSelectedReparseResponse, InstanceSearchQuery } from "@/api/typesGenerated";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reparseSearch } from "./searchApi";
import { ReparseSearchButton } from "./ReparseSearchButton";

const mocks = vi.hoisted(() => ({
  authenticated: true, admin: false as boolean | undefined, pending: false,
  confirmed: null as InstanceSearchQuery | null,
  buttons: [] as { children: ReactNode; onClick: () => void }[],
  mutate: vi.fn(), error: null as Error | null,
  data: undefined as AdminBulkSelectedReparseResponse | undefined,
}));
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: () => [mocks.confirmed, (query: InstanceSearchQuery | null) => { mocks.confirmed = query; }],
}));
vi.mock("@/components/ui/button", () => ({ Button: (props: { children: ReactNode; onClick: () => void; disabled?: boolean }) => {
  mocks.buttons.push(props);
  return <button disabled={props.disabled}>{props.children}</button>;
} }));
vi.mock("@/components/ui/dialog", () => {
  const Part = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return { Dialog: ({ open, children }: { open: boolean; children: ReactNode }) => open ? <div>{children}</div> : null,
    DialogContent: Part, DialogDescription: Part, DialogFooter: Part, DialogHeader: Part, DialogTitle: Part };
});
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ isAuthenticated: mocks.authenticated }) }));
vi.mock("@/api/queries", () => ({ useAuthorizationCheck: () => ({ data: { adminLogs: mocks.admin } }) }));
vi.mock("@tanstack/react-query", () => ({ useMutation: () => ({ isPending: mocks.pending, mutate: mocks.mutate, error: mocks.error, data: mocks.data }) }));

afterEach(() => {
  mocks.authenticated = true;
  mocks.admin = false;
  mocks.pending = false;
  mocks.confirmed = null;
  mocks.buttons = [];
  mocks.error = null;
  mocks.data = undefined;
  mocks.mutate.mockReset();
  vi.unstubAllGlobals();
});

describe("ReparseSearchButton", () => {
  it.each([false, undefined])("hides the action without confirmed admin permission (%s)", (admin) => {
    mocks.admin = admin;
    expect(renderToStaticMarkup(<ReparseSearchButton query={{}} />)).toBe("");
  });
  it("hides the action for anonymous users even with cached permission", () => {
    mocks.authenticated = false;
    mocks.admin = true;
    expect(renderToStaticMarkup(<ReparseSearchButton query={{}} />)).toBe("");
  });
  it("shows the action for admins and disables it while running", () => {
    mocks.admin = true;
    expect(renderToStaticMarkup(<ReparseSearchButton query={{}} />)).toContain("Reparse all logs");
    mocks.pending = true;
    const markup = renderToStaticMarkup(<ReparseSearchButton query={{}} />);
    expect(markup).toContain('disabled=""');
    expect(markup).toContain("Collecting matches");
  });
  it("only submits the captured query after confirmation, even if props change", () => {
    mocks.admin = true;
    const submitted = { where: { field: "instance.name", op: "=" as const, value: "Molten Core" } };
    renderToStaticMarkup(<ReparseSearchButton query={submitted} />);
    mocks.buttons[0].onClick();
    expect(mocks.mutate).not.toHaveBeenCalled();
    mocks.buttons = [];
    const markup = renderToStaticMarkup(<ReparseSearchButton query={{}} />);
    expect(markup).toContain("including results you have not loaded");
    mocks.buttons[2].onClick();
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(submitted);
    expect(mocks.confirmed).toBeNull();
  });
  it("reports enqueue counts, per-upload failures, and request errors", () => {
    mocks.admin = true;
    mocks.data = { requested: 2, enqueued: 1, failed: [{ log_group_id: "upload-id", detail: "files missing" }] };
    let markup = renderToStaticMarkup(<ReparseSearchButton query={{}} />);
    expect(markup).toContain("1 of 2 matching uploads queued. 1 failed.");
    expect(markup).toContain("upload-id: files missing");
    mocks.data = undefined;
    mocks.error = new Error("No logs were queued. Try again shortly.");
    markup = renderToStaticMarkup(<ReparseSearchButton query={{}} />);
    expect(markup).toContain('role="alert"');
    expect(markup).toContain(mocks.error.message);
  });
  it("clearly states that collection rate limits enqueue nothing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "Try again shortly." }), { status: 429 })));
    await expect(reparseSearch({})).rejects.toThrow("No logs were queued. Try again shortly.");
  });
  it("posts the submitted query, not loaded result IDs", async () => {
    const result = { requested: 2, enqueued: 1, failed: [{ log_group_id: "upload", detail: "files missing" }] };
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(result)));
    vi.stubGlobal("fetch", fetch);
    const query = { where: { field: "instance.name", op: "=" as const, value: "Molten Core" } };
    expect(await reparseSearch(query)).toEqual(result);
    expect(fetch).toHaveBeenCalledWith("/api/v1/raidlogs/search/reparse", expect.objectContaining({ method: "POST", body: JSON.stringify(query) }));
  });
  it("surfaces collection errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "Search is busy." }), { status: 503 })));
    await expect(reparseSearch({})).rejects.toThrow("Search is busy.");
  });
});
