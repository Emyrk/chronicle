import { expect, it } from "vitest"
import { careerLeaderboardParams } from "./Career/careerLeaderboardModel"
import { raceFilter } from "./raceFilter"
import { hubParams, hubSubjectParams } from "./v2Selection"

it("accepts only exact tokens available on this server and displays friendly labels", () => {
  const selected = (race: string, tag: string) => raceFilter(new URLSearchParams({ race }), [tag]).selected
  expect(selected("Night Elf", "vanilla")).toBeUndefined()
  expect(selected("NightElf", "vanilla")?.label).toBe("Night Elf")
  expect(selected("Scourge", "vanilla")?.label).toBe("Undead")
  expect(selected("BloodElf", "nightmare-of-ursol")?.label).toBe("High Elf")
  expect(selected("BloodElf", "wrath")?.label).toBe("Blood Elf")
  expect(selected("Goblin", "turtle")?.value).toBe("Goblin")
  expect(selected("Goblin", "wrath")).toBeUndefined()
  expect(selected("Draenei", "tbc")?.value).toBe("Draenei")
  expect(selected("Skyborne", "vanilla")).toBeUndefined()
  expect(selected("Skyborne", "wow-forever")?.value).toBe("Skyborne")
})

it("keeps race across boss changes, resets paging and clears race for guilds", () => {
  const raid = hubParams(new URLSearchParams("page=4&size=25"), "race", "Scourge")
  expect(raid.toString()).toBe("size=25&race=Scourge")
  const boss = hubParams(raid, "encounters", "Hodir")
  expect(raceFilter(boss).selected?.value).toBe("Scourge")
  expect(hubSubjectParams(boss, "guilds").has("race")).toBe(false)
  expect(hubParams(boss, "race").toString()).toBe("size=25&encounters=Hodir")
})

it("sends the career race only for characters", () => {
  const filters = { scope: { race: "BloodElf" }, raids: [], role: "all" as const }
  expect(careerLeaderboardParams({ ...filters, subject: "characters" }, 25).get("race")).toBe("BloodElf")
  expect(careerLeaderboardParams({ ...filters, subject: "guilds" }, 25).has("race")).toBe(false)
})
