import { afterEach, describe, expect, it, vi } from "vitest";
import { lootHistoryPermissionQuery, lootHistoryQuery } from "./armoryLootHistory";

const viewer = { user_id: "viewer-a", session_id: "session-a", supporter_tier: "revered" };
afterEach(() => vi.unstubAllGlobals());

describe("loot history authorization", () => {
  it("requires a viewer, permission, and both route parameters", () => {
    expect(lootHistoryPermissionQuery(null).enabled).toBe(false);
    expect(lootHistoryQuery("realm", "character", null, true).enabled).toBe(false);
    expect(lootHistoryQuery("realm", "character", viewer, false).enabled).toBe(false);
    expect(lootHistoryQuery(undefined, "character", viewer, true).enabled).toBe(false);
    expect(lootHistoryQuery("realm", undefined, viewer, true).enabled).toBe(false);
    expect(lootHistoryQuery("realm", "character", viewer, true).enabled).toBe(true);
  });

  it("isolates permission and history caches by viewer, session, and tier", () => {
    for (const other of [null, { ...viewer, user_id: "viewer-b" }, { ...viewer, session_id: "session-b" }, { ...viewer, supporter_tier: "free" }]) {
      expect(lootHistoryPermissionQuery(other).queryKey).not.toEqual(lootHistoryPermissionQuery(viewer).queryKey);
      expect(lootHistoryQuery("realm", "character", other, true).queryKey).not.toEqual(lootHistoryQuery("realm", "character", viewer, true).queryKey);
    }
    expect(lootHistoryQuery("realm", "character", viewer, false).queryKey).not.toEqual(lootHistoryQuery("realm", "character", viewer, true).queryKey);
  });

  it("checks the actual Revered permission rather than inferring ownership or tier", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ revered: true }));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;
    expect(await lootHistoryPermissionQuery(viewer).queryFn({ signal })).toEqual({ revered: true });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/authcheck", expect.objectContaining({ signal, body: JSON.stringify({ checks: { revered: "chronicle:chronicle#has_revered" } }) }));
  });

  it("fetches encoded lifetime history without the public recent-loot limit", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ items: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const signal = new AbortController().signal;
    expect(await lootHistoryQuery("My Realm", "Player/1", viewer, true).queryFn({ signal })).toEqual({ items: [] });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/armory/My%20Realm/Player%2F1/loot/history", { signal });
  });

  it("does not retry access errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 403 })));
    const query = lootHistoryQuery("realm", "character", viewer, true);
    expect(query.retry).toBe(false);
    await expect(query.queryFn({ signal: new AbortController().signal })).rejects.toThrow("Revered access is required");
  });
});
