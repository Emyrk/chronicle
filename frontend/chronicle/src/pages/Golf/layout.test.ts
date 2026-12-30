import { expect, it } from "vitest";
import { Vector2, Vector3 } from "three";
import { holes, simulate } from "./course";
import { parseLayout, serialize, validate } from "./layout";

it("restores editable vectors without changing the original course", () => {
  const copy = parseLayout(serialize(holes));
  expect(copy).toEqual(holes);
  expect(copy[0].tee.distanceTo(copy[0].cup)).toBeCloseTo(63.78);
  expect(copy[0].tee).not.toBe(holes[0].tee);
});

it("rejects invalid imports and unsafe placements", () => {
  expect(() => parseLayout(serialize([]))).toThrow();
  expect(() =>
    parseLayout(serialize([{ ...holes[0], tee: new Vector2(NaN, 0) }])),
  ).toThrow();
  const ground = () => ({
    height: 0,
    lava: false,
    normal: new Vector3(0, 1, 0),
  });
  const tee = new Vector2(),
    cup = new Vector2(0, -200);
  expect(validate({ ...holes[0], tee, cup }, ground)).toBe("");
  expect(simulate(tee, 0, 90, "Driver", ground, cup).result).toBe("ready");
  expect(validate(holes[0], ground)).toBe("");
  expect(validate(holes[0], () => ({ ...ground(), lava: true }))).toContain(
    "Lava",
  );
  expect(validate({ ...holes[0], cup: holes[0].tee }, ground)).toContain(
    "at least 2 m",
  );
});
