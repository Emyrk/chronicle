import { describe, expect, it } from "vitest";
import { instancePath, instanceTenantUrl } from "./instanceRoute";

describe("instance experience routes", () => {
  it("preserves the existing workspace default", () => {
    expect(instancePath("raid-slug")).toBe("/instances/raid-slug");
    expect(instanceTenantUrl("raid-slug", null, "chronicle.test")).toBe("https://chronicle.test/instances/raid-slug");
  });

  it("retains report state when canonicalizing an identifier", () => {
    const query = "?metric=damage&actor=0x123&ability=Shadow+Bolt&start=1000&end=5000";
    expect(instancePath("canonical-slug", "report", query)).toBe(`/instances/canonical-slug/wcl${query}`);
  });

  it("retains the experience and query across tenants", () => {
    expect(instanceTenantUrl("raid", "forever", "chronicle.test", "report", "metric=deaths&death=1"))
      .toBe("https://forever.chronicle.test/instances/raid/wcl?metric=deaths&death=1");
    expect(instanceTenantUrl("raid", null, "chronicle.test", "report", "?metric=healing"))
      .toBe("https://chronicle.test/instances/raid/wcl?metric=healing");
  });

  it("does not invent a tenant link without a configured domain", () => {
    expect(instanceTenantUrl("raid", "forever", undefined, "report")).toBeNull();
  });

  it("keeps identifiers in a single path segment", () => {
    expect(instancePath("unexpected/id?query", "report")).toBe("/instances/unexpected%2Fid%3Fquery/wcl");
    expect(instancePath("raid", "report", "?")).toBe("/instances/raid/wcl");
  });
});
