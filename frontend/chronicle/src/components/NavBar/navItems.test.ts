import { afterEach, describe, expect, it, vi } from "vitest"
import { navGroups } from "./navItems"
import { matchPages } from "./GlobalSearch/globalSearch"

const capabilities = vi.hoisted(() => ({ armory: true, defaultFlavor: ["wrath"] }))
vi.mock("@/config/serverCapabilities", () => ({ serverCapabilities: capabilities }))

afterEach(() => { capabilities.armory = true })

describe("Discover navigation", () => {
  it("combines character and guild search when Armory is available", () => {
    const links = navGroups()[0].links
    expect(links.find((link) => link.id === "armory")).toMatchObject({
      title: "Armory & Guilds",
      href: "/armory",
      description: "Look up characters and guilds",
    })
    expect(links.some((link) => link.id === "guilds")).toBe(false)
    expect(matchPages("guild", links)).toEqual(expect.arrayContaining([
      expect.objectContaining({ href: "/armory" }),
    ]))
  })

  it("retains standalone guild search on flavors without Armory", () => {
    capabilities.armory = false
    const links = navGroups()[0].links
    expect(links.some((link) => link.id === "armory")).toBe(false)
    expect(links.find((link) => link.id === "guilds")).toMatchObject({
      title: "Guilds",
      href: "/guilds",
    })
  })
})
