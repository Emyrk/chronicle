import { expect, it } from "vitest";
import service from "../../../../../internal/services/servicegolf/courses.go?raw";
import {
  courseLength,
  coursePar,
  coursePath,
  courses,
  experiment,
  publishedCourses,
} from "./venue";

it("publishes the competitive courses and keeps experiments private", () => {
  expect(
    publishedCourses.map((c) => [
      c.key,
      c.version,
      coursePath(c),
      c.holes.length,
      coursePar(c),
      Math.round(courseLength(c)),
    ]),
  ).toEqual([
    ["rfc", "rfc-v1", "/golf/courses/ragefire-chasm", 8, 27, 873],
    ["deadmines", "deadmines-v1", "/golf/courses/deadmines", 9, 33, 1061],
  ]);
});

it("matches the versions the scoring service accepts", () => {
  const versions = [...service.matchAll(/= "([a-z]+-v\d+)"/g)].map((m) => m[1]);
  expect(publishedCourses.map((c) => c.version).sort()).toEqual(
    versions.sort(),
  );
});

it("loads every course in the editor from the page address", () => {
  for (const course of courses)
    expect(experiment("?edit&course=" + course.key)).toEqual({
      course,
      practiceMode: false,
    });
  expect(experiment("?course=missing").course.key).toBe("rfc");
  expect(experiment("?course=mc&practice").practiceMode).toBe(true);
  const { holes } = experiment("?course=deadmines").course;
  expect(holes[0].club).toBe("Driver");
  expect(holes[8].tee.distanceTo(holes[8].cup)).toBeCloseTo(186.02);
});
