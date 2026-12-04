import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LOG_FORMAT_OPTIONS } from "@/config/serverCapabilities";
import { InstructionsCrusader } from "./InstructionsCrusader";

describe("Crusader upload support", () => {
  it("uses the exact format label", () => {
    expect(LOG_FORMAT_OPTIONS.find((option) => option.value === "crusader_2_5_3_cc")?.label).toBe("Crusader 2.5.3");
  });

  it("explains native logging and the upload realm requirement without inventing a download", () => {
    const html = renderToStaticMarkup(<InstructionsCrusader />);
    expect(html).toContain("Advanced Combat Logging");
    expect(html).toContain("/combatlog");
    expect(html).toContain("Native combat events do not require an addon");
    expect(html).toContain("needs a realm header");
    expect(html).not.toContain("href=");
  });
});
