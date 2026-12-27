import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InstanceMenu } from "./InstanceMenu";

const mocks = vi.hoisted(() => ({
  useState: vi.fn(),
  invalidateLogs: vi.fn(),
  invalidateInstance: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  buttons: [] as { label: ReactNode; onClick?: () => void; disabled?: boolean }[],
}));

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: mocks.useState,
}));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock("@/api/queries", () => ({
  useAdminInvalidateLogs: () => ({ mutateAsync: mocks.invalidateLogs, isPending: false }),
  useAdminInvalidateInstance: () => ({ mutateAsync: mocks.invalidateInstance, isPending: false }),
  useAdminInvalidateEncounter: () => ({ isPending: false }),
  useAdminClearInstanceInvalidation: () => ({ isPending: false }),
  useAdminClearEncounterInvalidation: () => ({ isPending: false }),
}));
vi.mock("@/components/ui/DropdownMenu/DropdownMenu", () => {
  const Wrapper = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return Object.fromEntries([
    "DropdownMenu", "DropdownMenuTrigger", "DropdownMenuContent", "DropdownMenuItem",
    "DropdownMenuSeparator", "DropdownMenuLabel", "DropdownMenuShortcut",
  ].map((name) => [name, Wrapper]));
});
vi.mock("@/components/ui/dialog", () => {
  const Wrapper = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Dialog: ({ open, children }: { open: boolean; children: ReactNode }) => open ? <div>{children}</div> : null,
    DialogContent: Wrapper, DialogDescription: Wrapper, DialogFooter: Wrapper,
    DialogHeader: Wrapper, DialogTitle: Wrapper,
  };
});
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onClick, disabled }: { children?: ReactNode; onClick?: () => void; disabled?: boolean }) => {
    mocks.buttons.push({ label: children, onClick, disabled });
    return <button disabled={disabled}>{children}</button>;
  },
}));

function renderMenu({ canInvalidateLogs = true, logGroupId = "group-id", confirm = false, reason = "  Doubled events  ", invalidated = false } = {}) {
  mocks.useState.mockImplementation((initial: unknown) => [initial, vi.fn()]);
  mocks.useState
    .mockReturnValueOnce([confirm, vi.fn()])
    .mockReturnValueOnce([false, vi.fn()])
    .mockReturnValueOnce(["group", vi.fn()])
    .mockReturnValueOnce([reason, vi.fn()])
    .mockReturnValueOnce([false, vi.fn()]);
  return renderToStaticMarkup(<MemoryRouter><InstanceMenu instanceId="instance-id" instanceName="Molten Core" logGroupId={logGroupId} canInvalidateLogs={canInvalidateLogs} invalidated={invalidated} /></MemoryRouter>);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.buttons.length = 0;
  mocks.invalidateLogs.mockResolvedValue({ requested: 1, invalidated: 1, failed: [] });
});

describe("log group invalidation from the instance menu", () => {
  it("offers the independent report without requiring administrative permissions", () => {
    expect(renderMenu({ canInvalidateLogs: false })).toContain('href="/instances/instance-id/wcl"');
    expect(renderMenu({ canInvalidateLogs: false })).toContain("Open report view");
  });

  it("requires the invalidation permission and a log group ID", () => {
    expect(renderMenu()).toContain("Invalidate Log Group");
    expect(renderMenu({ canInvalidateLogs: false })).not.toContain("Invalidate Log Group");
    expect(renderMenu({ logGroupId: "" })).not.toContain("Invalidate Log Group");
  });

  it("remains available when only the raid instance is already invalidated", () => {
    expect(renderMenu({ invalidated: true })).toContain("Invalidate Log Group");
  });

  it("warns about the whole upload and persistent invalidation", () => {
    const html = renderMenu({ confirm: true });
    expect(html).toContain("Invalidate this log group?");
    expect(html).toContain("Every raid instance in this upload");
    expect(html).toContain("stays invalid across reparses");
    expect(html).toContain("group-id");
    expect(html).not.toContain("A later reparse recreates it without");
  });

  it("invalidates the parent group and refreshes the current instance", async () => {
    renderMenu({ confirm: true });
    mocks.buttons.find((button) => Array.isArray(button.label) && button.label.includes("log group"))?.onClick?.();
    await vi.waitFor(() => expect(mocks.success).toHaveBeenCalledWith("Log group invalidated", expect.anything()));
    expect(mocks.invalidateLogs).toHaveBeenCalledWith({ logIds: ["group-id"], instanceIds: ["instance-id"], reason: "Doubled events" });
    expect(mocks.invalidateInstance).not.toHaveBeenCalled();
  });

  it("does not report success for a failed item in a successful bulk response", async () => {
    mocks.invalidateLogs.mockResolvedValue({ requested: 1, invalidated: 0, failed: [{ log_group_id: "group-id", detail: "Permission denied" }] });
    renderMenu({ confirm: true });
    mocks.buttons.find((button) => Array.isArray(button.label) && button.label.includes("log group"))?.onClick?.();
    await vi.waitFor(() => expect(mocks.error).toHaveBeenCalledWith("Failed to invalidate group", { description: "Permission denied" }));
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it("requires a nonblank reason", () => {
    renderMenu({ confirm: true, reason: "   " });
    expect(mocks.buttons.find((button) => Array.isArray(button.label) && button.label.includes("log group"))?.disabled).toBe(true);
  });
});
