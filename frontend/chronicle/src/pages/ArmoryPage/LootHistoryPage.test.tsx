import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { ArmoryLootItem, Session } from "@/api/typesGenerated";
import { LootHistoryAccessError, lootHistoryPermissionQuery, lootHistoryQuery } from "@/api/armoryLootHistory";
import { LootHistoryItems, LootHistoryPage } from "./LootHistoryPage";
import { filterLootHistory, groupLootByMonth, paginateLoot, sortLootHistory, summarizeLootHistory } from "./lootHistoryModel";
import { LootCard } from "./overview/LootCard";

const items: ArmoryLootItem[] = [
  { item_id: 1, item_name: "Ashkandi", quality: 4, quantity: 12, instance_id: "first-raid", instance_slug: "earliest-log", instance_name: "Blackwing Lair", received_at: "2025-01-10T12:00:00Z" },
  { item_id: 2, item_name: "Healing Potion", quality: 1, quantity: 30, instance_id: "second-raid", instance_name: "Molten Core", received_at: "2025-02-10T12:00:00Z" },
];
const viewer = { user_id: "viewer", session_id: "session", supporter_tier: "revered" } as Session;

function renderPage(session: Session | null, allowed: boolean, history = true, error?: Error) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(["session"], session);
  client.setQueryData(lootHistoryPermissionQuery(session).queryKey, { revered: allowed });
  if (history) client.setQueryData(lootHistoryQuery("realm", "someone-else", session, allowed).queryKey, { items });
  if (error) client.getQueryCache().find({ queryKey: lootHistoryQuery("realm", "someone-else", session, allowed).queryKey })?.setState({ status: "error", error });
  try {
    return renderToStaticMarkup(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/armory/realm/someone-else/loot"]}><Routes><Route path="/armory/:realmName/:playerIdentifier/loot" element={<LootHistoryPage />} /></Routes></MemoryRouter></QueryClientProvider>);
  } finally { client.clear(); }
}

describe("LootHistoryPage", () => {
  it("links the public recent-loot card to lifetime history even when recent loot is empty", () => {
    const html = renderToStaticMarkup(<MemoryRouter><LootCard items={[]} isLoading={false} historyHref="/armory/realm/character/loot" /></MemoryRouter>);
    expect(html).toContain('href="/armory/realm/character/loot"');
    expect(html).toContain("View all loot");
    expect(html).toContain("No loot has been recorded");
  });
  it("shows anonymous and non-Revered viewers the CTA even with seeded history", () => {
    for (const session of [null, { ...viewer, supporter_tier: "free" }]) {
      const html = renderPage(session, false);
      expect(html).toContain("Get Revered");
      expect(html).toContain('href="/supporter"');
      expect(html).not.toContain("Ashkandi");
    }
  });
  it("lets a permitted viewer inspect another character, with totals and earliest log", () => {
    const html = renderPage(viewer, true);
    expect(html).toContain("Ashkandi");
    expect(html).toContain('href="/instances/earliest-log"');
    expect(html).toContain('dateTime="2025-01-10T12:00:00Z"');
    expect(html).toContain("×12 total");
    expect(html).toContain("First drop:");
    expect(html).toContain("First recorded source");
    expect(html).not.toContain("Get Revered");
  });
  it("hides cached data and offers Revered when the history endpoint denies access", () => {
    const html = renderPage(viewer, true, true, new LootHistoryAccessError());
    expect(html).toContain("Get Revered");
    expect(html).not.toContain("Ashkandi");
  });
  it("shows a retryable error instead of cached history on failure", () => {
    const html = renderPage(viewer, true, true, new Error("Unable to load loot history."));
    expect(html).toContain("Unable to load loot history.");
    expect(html).toContain("Try again");
    expect(html).not.toContain("Ashkandi");
  });
  it("shows loading before history arrives", () => {
    expect(renderPage(viewer, true, false)).toContain("Loading loot history");
  });
  it("shows an explicit empty state", () => {
    expect(renderToStaticMarkup(<MemoryRouter><LootHistoryItems items={[]} /></MemoryRouter>)).toContain("No loot has been recorded");
  });
});

describe("loot filters", () => {
  it("searches case-insensitively and by exact item ID", () => {
    expect(filterLootHistory(items, "  ASHK  ", "all", "all")).toEqual([items[0]]);
    expect(filterLootHistory(items, "2", "all", "all")).toEqual([items[1]]);
  });
  it("combines quality and earliest-source filters without changing lifetime totals", () => {
    expect(filterLootHistory(items, "", "4", "Blackwing Lair")).toEqual([items[0]]);
    expect(filterLootHistory(items, "", "4", "Molten Core")).toEqual([]);
    expect(filterLootHistory(items, "missing", "all", "all")).toEqual([]);
    expect(items[0].quantity).toBe(12);
  });
});

describe("loot sorting and summary", () => {
  it("sorts by recency, quality and quantity", () => {
    expect(sortLootHistory(items, "recent").map((i) => i.item_id)).toEqual([2, 1]);
    expect(sortLootHistory(items, "oldest").map((i) => i.item_id)).toEqual([1, 2]);
    expect(sortLootHistory(items, "quality").map((i) => i.item_id)).toEqual([1, 2]);
    expect(sortLootHistory(items, "quantity").map((i) => i.item_id)).toEqual([2, 1]);
  });
  it("summarizes lifetime totals and groups by month", () => {
    expect(summarizeLootHistory(items)).toEqual({ unique: 2, total: 42, epicPlus: 1, sources: 2, first: "2025-01-10T12:00:00Z" });
    expect(groupLootByMonth(sortLootHistory(items, "oldest")).map((g) => g.items.length)).toEqual([1, 1]);
  });
});

describe("loot pagination", () => {
  const many = Array.from({ length: 250 }, (_, i) => i);
  it("slices pages and clamps out-of-range pages", () => {
    expect(paginateLoot(many, 0)).toMatchObject({ page: 0, pageCount: 3, start: 0 });
    expect(paginateLoot(many, 2).items).toHaveLength(50);
    expect(paginateLoot(many, 9)).toMatchObject({ page: 2, start: 200 });
    expect(paginateLoot([], 3)).toMatchObject({ page: 0, pageCount: 1, items: [] });
  });
});
