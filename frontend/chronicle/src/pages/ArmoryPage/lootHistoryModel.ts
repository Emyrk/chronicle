import type { ArmoryLootItem } from "@/api/typesGenerated";

export const LOOT_QUALITIES = ["Poor", "Common", "Uncommon", "Rare", "Epic", "Legendary", "Artifact", "Heirloom"];

/** Source is the earliest recorded raid, not every raid where the item dropped. */
export function filterLootHistory(items: readonly ArmoryLootItem[], search: string, quality: string, source: string) {
  const term = search.trim().toLocaleLowerCase();
  return items.filter((item) =>
    (!term || item.item_name.toLocaleLowerCase().includes(term) || String(item.item_id) === term) &&
    (quality === "all" || String(item.quality) === quality) &&
    (source === "all" || item.instance_name === source),
  );
}

export type LootSort = "recent" | "oldest" | "quality" | "quantity";

export const LOOT_SORTS: Record<LootSort, string> = {
  recent: "Most recent",
  oldest: "Oldest first",
  quality: "Quality",
  quantity: "Quantity",
};

export function sortLootHistory(items: readonly ArmoryLootItem[], sort: LootSort): ArmoryLootItem[] {
  const byName = (a: ArmoryLootItem, b: ArmoryLootItem) => a.item_name.localeCompare(b.item_name);
  const time = (item: ArmoryLootItem) => new Date(item.received_at).getTime();
  const compare: Record<LootSort, (a: ArmoryLootItem, b: ArmoryLootItem) => number> = {
    recent: (a, b) => time(b) - time(a) || byName(a, b),
    oldest: (a, b) => time(a) - time(b) || byName(a, b),
    quality: (a, b) => b.quality - a.quality || byName(a, b),
    quantity: (a, b) => b.quantity - a.quantity || byName(a, b),
  };
  return [...items].sort(compare[sort]);
}

export function summarizeLootHistory(items: readonly ArmoryLootItem[]) {
  let total = 0;
  let epicPlus = 0;
  let first: string | undefined;
  const sources = new Set<string>();
  for (const item of items) {
    total += item.quantity;
    if (item.quality >= 4) epicPlus++;
    if (item.instance_name) sources.add(item.instance_name);
    if (!first || item.received_at < first) first = item.received_at;
  }
  return { unique: items.length, total, epicPlus, sources: sources.size, first };
}

/** Groups consecutive items by the calendar month they were first received, preserving order. */
export function groupLootByMonth(items: readonly ArmoryLootItem[]) {
  const groups: { key: string; date: Date; items: ArmoryLootItem[] }[] = [];
  for (const item of items) {
    const date = new Date(item.received_at);
    const key = `${date.getFullYear()}-${date.getMonth()}`;
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(item);
    else groups.push({ key, date, items: [item] });
  }
  return groups;
}

export const LOOT_PAGE_SIZE = 100;

/** Clamps the page so shrinking filters never strand the viewer on an empty page. */
export function paginateLoot<T>(items: readonly T[], page: number, size = LOOT_PAGE_SIZE) {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(0, page), pageCount - 1);
  const start = current * size;
  return { items: items.slice(start, start + size), page: current, pageCount, start };
}
