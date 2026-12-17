import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lockoutStart, lockoutWeeks } from "../src/data/ulduarWeeks.ts";

test("Wednesday reset at 08:00 UTC is inclusive", () => {
  assert.equal(
    lockoutStart("2026-11-11T07:59:59.999Z"),
    "2026-11-04T08:00:00.000Z",
  );
  assert.equal(
    lockoutStart("2026-11-11T08:00:00Z"),
    "2026-11-11T08:00:00.000Z",
  );
  assert.equal(
    lockoutStart("2026-11-17T23:59:59Z"),
    "2026-11-11T08:00:00.000Z",
  );
});

test("Ulduar preserves all reports and orders same-day starts within lockouts", () => {
  const { runs } = JSON.parse(
    readFileSync(
      new URL("../case-studies/zug-zug-ulduar/snapshot.json", import.meta.url),
      "utf8",
    ),
  );
  const weeks = lockoutWeeks(runs);
  assert.equal(weeks.length, 15);
  assert.equal(
    new Set(weeks.flatMap((w) => w.entries.map((r) => r.slug))).size,
    42,
  );
  for (const [size, count] of [
    ["10", 8],
    ["25", 5],
  ]) {
    const groups = weeks.map((w) => w.entries.filter((r) => r.size === size));
    assert.equal(groups.filter((g) => g.length > 1).length, count);
    for (const g of groups) {
      const names = g.flatMap((r) => r.roster.map((p) => p.name));
      assert.equal(new Set(names).size, names.length);
    }
  }
  assert.deepEqual(
    weeks[4].entries.slice(-2).map((r) => r.start.slice(11, 16)),
    ["00:40", "00:53"],
  );
});
