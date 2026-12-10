import { useLocalStorage } from "@/hooks/useLocalStorage";

export type RecapSortOrder = "newest" | "oldest";

/**
 * Row order for every death recap table. A personal preference kept in this
 * browser, not in the panel's shared state.
 */
export function useRecapSortOrder() {
  return useLocalStorage<RecapSortOrder>("death-recap-sort-order", "newest");
}

export function orderRecapRows<T>(rowsOldestFirst: T[], order: RecapSortOrder): T[] {
  return order === "newest" ? [...rowsOldestFirst].reverse() : rowsOldestFirst;
}
