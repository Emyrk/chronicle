import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MimironStaticMapNotice } from "./MimironStaticMapNotice";

describe("Mimiron static map disclosure", () => {
  it("discloses the fixed pose and hidden unsupported units without a dismissal control", () => {
    const markup = renderToStaticMarkup(<MimironStaticMapNotice active calibrationId="chromie-ulduar-mimiron-static-opened-v1" />);
    expect(markup).toContain('role="note"');
    expect(markup).toContain("fixed Opened pose");
    expect(markup).toContain("elevator phase changes are not replayed");
    expect(markup).toContain("Units without supported floor geometry remain hidden");
    expect(markup).not.toContain("button");
  });

  it.each([undefined, "chromie-ulduar-freya-v1", "chromie-ulduar-hodir-v1", "chromie-ulduar-thorim-v1"])("does not label another mesh: %s", (calibrationId) => {
    expect(renderToStaticMarkup(<MimironStaticMapNotice active calibrationId={calibrationId} />)).toBe("");
  });

  it("does not label 2D, hidden, loading or failed mesh views", () => {
    expect(renderToStaticMarkup(<MimironStaticMapNotice active={false} calibrationId="chromie-ulduar-mimiron-static-opened-v1" />)).toBe("");
  });
});
