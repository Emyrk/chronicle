import { it, expect } from "vitest";
import { lockPower } from "./swing";

it("locks the measured power without snapping to the target", () => {
  expect(lockPower(1000)).toBe(50);
  expect(lockPower(1060)).toBe(53);
  expect(lockPower(2300)).toBe(100);
});
