import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import type { ReactElement } from "react"
import { MemoryRouter } from "react-router-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useAuthorizationCheck, useSession } from "@/api/queries"
import { LuaProjectsPage } from "./LuaProjectsPage"
import { NewModuleForm } from "./NewModuleForm"
import { ModulePublishing, PublishedBadge } from "./ModulePublishing"
import { ModuleDescription } from "./ModuleDescription"
import { ModuleList } from "./ModuleCard"
import type { LuaProject } from "./api"

vi.mock("@/api/queries", () => ({ useAuthorizationCheck: vi.fn(), useSession: vi.fn(), useSiteConfig: () => ({ data: { dataset_flavor: ["vanilla", "turtle"] } }) }))
vi.mock("@/components/Ads/AdRailStack", () => ({ AdRailStack: ({ primaryPlacement }: { primaryPlacement: string }) => <aside data-ad={primaryPlacement} /> }))

function render(element: ReactElement, client = new QueryClient()) {
  return renderToStaticMarkup(<QueryClientProvider client={client}><MemoryRouter>{element}</MemoryRouter></QueryClientProvider>)
}

function quotaClient(owned = 1, limit = 5) {
  const client = new QueryClient()
  client.setQueryData(["module-project-quota", "me"], { owned, limit })
  return client
}

function module(name: string, stars: number, publishedAt: string): LuaProject {
  return { id: name, owner_id: "o", published: false, kind: "panel", name, slug: name, revision: 1, description: `${name} does things.`, author: "someone", stars, starred: false, created_at: publishedAt, updated_at: publishedAt,
    releases: [{ tag: "v1", available: true, sha256: "x", published_at: publishedAt }] }
}

describe("modules home", () => {
  it("welcomes anonymous visitors, asks them to sign in, and lists released modules", () => {
    vi.mocked(useSession).mockReturnValue({ data: null, isLoading: false } as ReturnType<typeof useSession>)
    const html = render(<LuaProjectsPage />)
    expect(html).toContain("Welcome! Make your first module")
    expect(html).toContain("Sign in to get started.")
    expect(html).toContain("Made by the community")
    expect(html).not.toContain("My modules")
  })

  it("upsells Revered instead of the welcome to signed-in users who cannot create modules", () => {
    vi.mocked(useSession).mockReturnValue({ data: { user_id: "me" }, isLoading: false } as ReturnType<typeof useSession>)
    vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: false }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
    const client = new QueryClient()
    client.setQueryData(["module-author", "me"], null)
    const html = render(<LuaProjectsPage />, client)
    expect(html).toContain("Making modules is a Revered perk")
    expect(html).toContain("The module_creator role also grants creation access.")
    expect(html).toContain('href="/supporter"')
    expect(html).not.toContain("Make your first module")
    expect(html).not.toContain("Claim name")
  })

  it("keeps My modules for authors who lost Revered", () => {
    vi.mocked(useSession).mockReturnValue({ data: { user_id: "me" }, isLoading: false } as ReturnType<typeof useSession>)
    vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: false }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
    const client = new QueryClient()
    client.setQueryData(["module-author", "me"], "steven")
    client.setQueryData(["my-modules", "me"], [module("Old Panel", 0, "2026-01-01T00:00:00Z")])
    const html = render(<LuaProjectsPage />, client)
    expect(html).toContain("My modules")
    expect(html).toContain('href="/modules/steven"')
    expect(html).not.toContain("Making modules is a Revered perk")
  })

  it("shows released modules as a gallery in the server's most-tracked order", () => {
    vi.mocked(useSession).mockReturnValue({ data: null, isLoading: false } as ReturnType<typeof useSession>)
    const client = new QueryClient()
    client.setQueryData(["public-modules"], [module("Big Pumper", 42, "2026-01-01T00:00:00Z"), module("Fresh Panel", 1, "2026-10-01T00:00:00Z")])
    const html = render(<LuaProjectsPage />, client)
    expect(html.indexOf("Big Pumper")).toBeLessThan(html.indexOf("Fresh Panel"))
    expect(html).toContain('aria-checked="true"')
    expect(html).toContain(">Popular</button>")
    expect(html).toContain("42 people track this module")
    expect(html).toContain("<ul")
    expect(html, "descriptions show under the name").toContain("Big Pumper does things.")
    expect(html).toContain('data-ad="modules-left-rail"')
    expect(html).toContain('data-ad="modules-right-rail"')
    expect(html, "popular order is ranked").toContain('data-rank="1"')
    expect(html, "names read owner/module").toContain('someone / </span><span class="font-semibold">Big Pumper</span>')
  })

  it("shows flavor tags and marks modules this site does not use", () => {
    const fits = { ...module("Vanilla Panel", 1, "2026-01-01T00:00:00Z"), flavor: ["vanilla"] }
    const elsewhere = { ...module("Wrath Panel", 1, "2026-01-01T00:00:00Z"), flavor: ["wrath"] }
    const html = render(<ModuleList projects={[fits, elsewhere]} />)
    expect(html).toContain(">Vanilla</span>")
    expect(html).toContain('class="text-destructive">Wrath</span>')
    expect(html.match(/Not on this site/g)).toHaveLength(1)
  })
})

describe("new module form", () => {
  beforeEach(() => {
    vi.mocked(useSession).mockReturnValue({ data: { user_id: "me" }, isLoading: false } as ReturnType<typeof useSession>)
  })

  it("explains a denied permission instead of showing the form", () => {
    vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: false }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
    const html = render(<NewModuleForm author="steven" />)
    expect(html).toContain("You need Revered or Exalted supporter status, or the module_creator role, to create modules")
    expect(html).not.toContain("Create and open the Workshop")
    expect(useAuthorizationCheck).toHaveBeenCalledWith({ createLuaProject: "chronicle:chronicle#create_lua_project" }, { enabled: true })
  })

  it("asks only for a name for a first module", () => {
    vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: true }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
    const html = render(<NewModuleForm author="steven" />, quotaClient(0))
    expect(html).toContain("Create and open the Workshop")
    expect(html).not.toContain('aria-label="Slug"')
  })

  it("explains the resource limit instead of presenting it as an upgrade", () => {
    vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: true }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
    const html = render(<NewModuleForm author="steven" />, quotaClient(5, 5))
    expect(html).toContain("You own 5 of 5 modules")
    expect(html).toContain("shared storage and processing resources")
    expect(html).not.toContain("upgrade")
    expect(html).not.toContain("Create and open the Workshop")
  })
})

describe("module description", () => {
  const empty = { ...module("Quiet", 0, "2026-01-01T00:00:00Z"), description: "" }
  it("invites people who may release to add one", () => {
    expect(render(<ModuleDescription project={empty} canEdit onSaved={() => {}} />)).toContain("Add a description")
  })
  it("hides an empty description from everyone else, and shows a set one", () => {
    expect(render(<ModuleDescription project={empty} canEdit={false} onSaved={() => {}} />)).toBe("")
    const html = render(<ModuleDescription project={module("Loud", 0, "2026-01-01T00:00:00Z")} canEdit={false} onSaved={() => {}} />)
    expect(html).toContain("Loud does things.")
    expect(html).not.toContain("Edit")
  })
})

describe("module publishing", () => {
  const project = module("Quiet", 0, "2026-01-01T00:00:00Z")
  const owner = () => vi.mocked(useSession).mockReturnValue({ data: { user_id: "o" }, isLoading: false } as ReturnType<typeof useSession>)

  it("offers owner opt-in and makes clear unpublished modules are public", () => {
    owner()
    const html = render(<ModulePublishing project={project} canEdit onSaved={() => {}} />)
    expect(html).toContain("Not in the gallery. It is still public by link.")
    expect(html).toContain(">Publish</button>")
    expect(render(<PublishedBadge published={false} />)).toContain("Unpublished")
  })

  it("lets owners unpublish without implying a privacy change", () => {
    owner()
    const html = render(<ModulePublishing project={{ ...project, published: true }} canEdit onSaved={() => {}} />)
    expect(html).toContain("In the module gallery")
    expect(html).toContain(">Unpublish</button>")
    expect(render(<PublishedBadge published />)).toContain("Published")
  })

  it.each([null, { user_id: "contributor" }])("does not offer publishing to a non-owner (%s)", session => {
    vi.mocked(useSession).mockReturnValue({ data: session, isLoading: false } as ReturnType<typeof useSession>)
    const html = render(<ModulePublishing project={project} canEdit onSaved={() => {}} />)
    expect(html).not.toContain(">Publish</button>")
    expect(html).toContain("still public by link")
    expect(html).toContain("Only the owner can change this.")
  })

  it("shows nothing to people who cannot edit the module", () => {
    owner()
    expect(render(<ModulePublishing project={project} canEdit={false} onSaved={() => {}} />)).toBe("")
  })

  it("explains that a release is needed for discovery", () => {
    owner()
    const html = render(<ModulePublishing project={{ ...project, releases: [] }} canEdit onSaved={() => {}} />)
    expect(html).toContain("It also needs a release with files to appear.")
  })
})

 it("allows unlimited ownership in the welcome form", () => {
  vi.mocked(useSession).mockReturnValue({ data: { user_id: "me" }, isLoading: false } as ReturnType<typeof useSession>)
  vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: true }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
  const html = render(<NewModuleForm author="steven" />, quotaClient(21, -1))
  expect(html).toContain("Unlimited module slots")
  expect(html).toContain("Create and open the Workshop")
  expect(html).not.toContain("Module ownership limit")
})
