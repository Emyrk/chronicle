import { describe, expect, it } from "vitest";
import type { WoWLogGroup } from "@/api/queries";
import { activeQuotaBytes, allTimeBytes, canDeleteRawFiles } from "./logMetrics";

describe("log storage metrics with append parts", () => {
  it("uses the cumulative logical file totals without double-counting displayed parts", () => {
    const group = {
      files: [
        {
          size_bytes: 1300,
          compressed_size_bytes: 620,
          parts: [
            { size_bytes: 300, compressed_size_bytes: 120 },
          ],
        },
      ],
    } as unknown as WoWLogGroup;

    expect(activeQuotaBytes(group)).toBe(620);
    expect(allTimeBytes(group)).toEqual({ originalBytes: 1300, quotaBytesAll: 620 });
  });
});

it("excludes admin pins from raw deletion but keeps automatic cleanup pins manually deletable", () => {
  const group = {
    files: [{ size_bytes: 500 }],
    processing_output: { instances: [] },
    raw_files_pinned: true,
  } as unknown as WoWLogGroup;
  const protectedGroup = { ...group, pinned: true };
  expect([group, protectedGroup].filter(canDeleteRawFiles)).toEqual([group]);
  expect(canDeleteRawFiles({ ...group, processing_output: {} })).toBe(false);
  expect(canDeleteRawFiles({ ...group, files: [] })).toBe(false);
});
