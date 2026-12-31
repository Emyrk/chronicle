import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { allNavLinks, navGroups } from "@/components/NavBar/navItems"
import { CommunityWorkshop } from "./CommunityWorkshop"

const config = vi.hoisted(() => ({
  data: undefined as { dataset_flavor: string[] } | undefined,
  isPending: false,
}))
vi.mock("@/api/queries", () => ({ useSiteConfig: () => config }))
// The workshop must follow runtime flavor even when the bundle targets another server.
vi.mock("@/config/serverCapabilities", () => ({
  SERVER_NAME: "turtle",
  serverCapabilities: { armory: true },
}))

afterEach(() => {
  config.data = undefined
  config.isPending = false
})

const renderRoute = () => renderToStaticMarkup(<CommunityWorkshop />)

describe("Community Workshop", () => {
  it("shows the featured project and explicit external link on Forever", () => {
    config.data = { dataset_flavor: ["vanilla", "wow-forever"] }
    const html = renderRoute()
    expect(html).toContain("Community Workshop")
    expect(html).toContain("Useful projects made by the Chronicle community.")
    expect(html).toContain("JollyGrin")
    expect(html).toContain("Explore Forever’s hunter pets in 3D. Compare looks, abilities, diets, and more.")
    expect(html).toContain("Explore Pet Stable")
    expect(html).toContain('href="https://pets.chronicle.toys/"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).toContain('aria-describedby="pet-stable-external"')
    expect(html).toContain("Opens an external community site.")
    expect(html).not.toContain("Temporary hosting")
    expect(html).not.toContain("preview address")
    expect(html).toContain("opens in a new tab")
    expect(html).toContain("Azeroth Golf Club")
    expect(html).toContain("Play golf")
    expect(html).toContain('href="/golf"')
    expect(html).toContain("Submit yours on Discord")
    expect(html).toContain('href="https://discord.gg/gz97ABFVAj"')
  })

  it.each([undefined, [], ["turtle"], ["epoch"], ["wow-wrath"]])("shows golf without Pet Stable for %j", (flavors) => {
    config.data = flavors ? { dataset_flavor: flavors } : undefined
    const html = renderRoute()
    expect(html).toContain('href="/golf"')
    // The workshop presents the club, not one of its courses.
    expect(html).toContain("Azeroth Golf Club")
    expect(html).not.toMatch(/Ragefire|Deadmines|Eight holes/)
    expect(html).not.toContain("Pet Stable")
    const link = allNavLinks(navGroups(flavors)).find((item) => item.href === "/community-workshop")
    expect(link?.keywords).toContain("golf")
    expect(link?.keywords).not.toContain("pets")
  })

  it("shows golf while the runtime configuration is pending", () => {
    config.isPending = true
    expect(renderRoute()).toContain('href="/golf"')
    expect(renderRoute()).not.toContain("Pet Stable")
  })

  it("lists the workshop under Discover for runtime Forever, including search links", () => {
    const groups = navGroups(["vanilla", "wow-forever"])
    expect(groups.find((group) => group.id === "discover")?.links).toEqual(expect.arrayContaining([
      expect.objectContaining({ title: "Community Workshop", href: "/community-workshop" }),
    ]))
    expect(groups[0].links.at(-1)).toMatchObject({
      href: "/community-workshop", description: "Useful projects made by the Chronicle community.",
    })
    expect(allNavLinks(groups).filter((link) => link.href === "/community-workshop")).toHaveLength(1)
  })
})
