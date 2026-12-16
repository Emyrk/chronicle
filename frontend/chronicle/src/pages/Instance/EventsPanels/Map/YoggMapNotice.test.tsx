import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { YoggMapNotice } from "./YoggMapNotice";

describe("Yogg missing-position disclosure", () => {
  it("discloses the missing illusion telemetry and hidden unsupported units without a dismissal control", () => {
    const markup = renderToStaticMarkup(<YoggMapNotice active calibrationId="chromie-ulduar-yogg-v1" />);
    expect(markup).toContain('role="note"');
    expect(markup).toContain("upper arena");
    expect(markup).toContain("Movement and trails are not drawn across these gaps");
    expect(markup).toContain("Units without supported floor geometry remain hidden");
    expect(markup).not.toContain("button");
  });

  it.each([undefined, "chromie-ulduar-freya-v1", "chromie-ulduar-hodir-v1", "chromie-ulduar-thorim-v1"])("does not label another mesh: %s", (calibrationId) => {
    expect(renderToStaticMarkup(<YoggMapNotice active calibrationId={calibrationId} />)).toBe("");
  });

  it("does not label 2D, hidden, loading or failed mesh views", () => {
    expect(renderToStaticMarkup(<YoggMapNotice active={false} calibrationId="chromie-ulduar-yogg-v1" />)).toBe("");
  });
});
