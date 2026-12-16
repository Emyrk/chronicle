import { expect, it } from "vitest";
import { playerClassLabel } from "./playerClassLabel";

it("discloses inferred specialization without changing canonical name", () => {
  expect(playerClassLabel("Paladin", "Retribution", "Ret", true))
    .toBe("RETRIBUTION Paladin (inferred; talent data missing)");
  expect(playerClassLabel("Paladin", "Retribution", "Ret"))
    .toBe("RETRIBUTION (RET) Paladin");
});
