import { it, expect } from "vitest";
import { lockPower, meterPower } from "./swing";

it("cycles continuously from zero to full power and back", () => {
  expect([0, 1000, 2000, 3000, 4000, 5000, 6000, 8000].map(meterPower)).toEqual(
    [0, 50, 100, 50, 0, 50, 100, 0],
  );
});

it("locks the same measured power on either pass and later cycles", () => {
  expect(lockPower(1060)).toBe(53);
  expect(lockPower(2940)).toBe(53);
  expect(lockPower(5060)).toBe(53);
  expect(lockPower(2300)).toBe(85);
  expect(lockPower(4000)).toBe(5);
});
