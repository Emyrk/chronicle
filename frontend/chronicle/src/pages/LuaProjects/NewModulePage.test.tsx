import { afterEach, describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import type { ReactElement } from "react"
import { MemoryRouter } from "react-router-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useAuthorizationCheck, useSession } from "@/api/queries"
import { NewModuleForm } from "./NewModuleForm"
import { NewModulePage } from "./NewModulePage"

vi.mock("@/api/queries", () => ({ useAuthorizationCheck: vi.fn(), useSession: vi.fn() }))

const initialKind = vi.hoisted(() => ({ value: "panel" }))
vi.mock("react", async importOriginal => {
  const actual = await importOriginal<typeof import("react")>()
  return { ...actual, useState: (initial: unknown) => actual.useState(initial === "panel" ? initialKind.value : initial) }
})
afterEach(() => { initialKind.value = "panel"; vi.clearAllMocks() })


function render(element: ReactElement, author: string | null = "steven", owned = 0, limit = 5) {
  const client = new QueryClient()
  client.setQueryData(["module-author", "me"], author)
  client.setQueryData(["module-project-quota", "me"], { owned, limit })
  return renderToStaticMarkup(<QueryClientProvider client={client}><MemoryRouter>{element}</MemoryRouter></QueryClientProvider>)
}

describe("new module page", () => {
  it("redirects back to /modules before an author name is claimed", () => {
    vi.mocked(useSession).mockReturnValue({ data: { user_id: "me" }, isLoading: false } as ReturnType<typeof useSession>)
    vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: true }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
    expect(render(<NewModulePage />, null)).toBe("")
  })

  it("explains a denied permission instead of showing the form", () => {
    vi.mocked(useSession).mockReturnValue({ data: { user_id: "me" }, isLoading: false } as ReturnType<typeof useSession>)
    vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: false }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
    const html = render(<NewModulePage />)
    expect(html).toContain("You need Revered or Exalted supporter status, or the module_creator role, to create modules")
    expect(html).not.toContain("Create module</button>")
  })

  it("blocks creation at the resource limit", () => {
    vi.mocked(useSession).mockReturnValue({ data: { user_id: "me" }, isLoading: false } as ReturnType<typeof useSession>)
    vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: true }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
    const html = render(<NewModulePage />, "steven", 5)
    expect(html).toContain("You own 5 of 5 modules")
    expect(html).toContain("shared storage and processing resources")
    expect(html).not.toContain("Create module</button>")
  })

  it("allows creation with an unlimited allowance", () => {
    vi.mocked(useSession).mockReturnValue({ data: { user_id: "me" }, isLoading: false } as ReturnType<typeof useSession>)
    vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: true }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
    const html = render(<NewModulePage />, "steven", 21, -1)
    expect(html).toContain("Unlimited module slots")
    expect(html).toContain("Create module</button>")
    expect(html).not.toContain("Module ownership limit")
  })

  it("lets an author pick a name and an optional description, with the address and type following along", () => {
    vi.mocked(useSession).mockReturnValue({ data: { user_id: "me" }, isLoading: false } as ReturnType<typeof useSession>)
    vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: true }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
    const html = render(<NewModulePage />)
    expect(html).toContain("/modules/steven/")
    expect(html, "the address is read-only, derived from the name").toContain('readOnly="" aria-label="Address"')
    expect(html, "the type defaults to Instance panel").toContain('<option class="bg-background text-foreground" value="panel" selected="">Instance panel</option>')
    expect(html).not.toContain('<option class="bg-background text-foreground" value="report">Report</option>')
    expect(html).toContain("Description")
    expect(html).toContain("Create module</button>")
    expect(html, "guides are not offered as a new kind").not.toContain("Guide")
  })
})

for (const [label, element] of [["page", <NewModulePage />], ["welcome form", <NewModuleForm author="steven" />]] as const) {
  describe(`${label} report rollout`, () => {
    it("falls back to panel when a selected report loses technical permission", () => {
      initialKind.value = "report"
      vi.mocked(useSession).mockReturnValue({ data: { user_id: "me" }, isLoading: false } as ReturnType<typeof useSession>)
      vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: true, createReport: false }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
      const html = render(element)
      expect(html).toContain('value="panel" selected=""')
      expect(html).not.toContain('value="report"')
    })
    for (const allowed of [false, true, undefined]) {
      it(`only offers reports with explicit technical permission (${allowed})`, () => {
        vi.mocked(useSession).mockReturnValue({ data: { user_id: "me" }, isLoading: false } as ReturnType<typeof useSession>)
        vi.mocked(useAuthorizationCheck).mockReturnValue({ data: { createLuaProject: true, createReport: allowed }, isPending: false } as unknown as ReturnType<typeof useAuthorizationCheck>)
        const html = render(element)
        expect(html.includes('value="report"')).toBe(allowed === true)
        expect(html).toContain('<option class="bg-background text-foreground" value="panel" selected=""')
        expect(html).toContain('bg-background')
        expect(html).toContain('text-foreground')
        expect(html).toContain('[color-scheme:dark]')
        expect(useAuthorizationCheck).toHaveBeenCalledWith(expect.objectContaining({ createLuaProject: "chronicle:chronicle#create_lua_project", createReport: "chronicle:chronicle#administer_authz" }), expect.anything())
      })
    }
  })
}
