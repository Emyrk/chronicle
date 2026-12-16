import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ClassDetailsPage } from "./ClassDetailsPage"

const state = vi.hoisted(() => ({
  site: { data: { tenant: { default_dataset_id: "dataset-current" }, dataset_flavor: [] as string[] } as { tenant: { default_dataset_id: string } | null; dataset_flavor: string[] } | undefined, isPending: false, isError: false },
  catalog: { data: { dataset_id: "dataset-current", triggers: [] as Array<{ class_id: number; class_name: string; spec: string; spell_id: number; talent_name: string; icon_texture?: string }> }, isPending: false, isError: false, refetch: vi.fn() },
  useCatalog: vi.fn(),
}))

vi.mock("@/api/queries", () => ({ useSiteConfig: () => state.site }))
vi.mock("./useSpecInferenceTriggers", () => ({
  useSpecInferenceTriggers: (datasetId?: string) => {
    state.useCatalog(datasetId)
    return state.catalog
  },
}))

function renderPage() {
  return renderToStaticMarkup(<MemoryRouter><ClassDetailsPage /></MemoryRouter>)
}

beforeEach(() => {
  state.site = { data: { tenant: { default_dataset_id: "dataset-current" }, dataset_flavor: [] }, isPending: false, isError: false }
  state.catalog = { data: { dataset_id: "dataset-current", triggers: [] }, isPending: false, isError: false, refetch: vi.fn() }
  state.useCatalog.mockClear()
})

describe("Class details inference catalog", () => {
  it("uses the current site dataset and renders the server order without a local spell list", () => {
    state.catalog.data!.triggers = [
      { class_id: 2, class_name: "Paladin", spec: "Retribution", spell_id: 35395, talent_name: "Crusader Strike", icon_texture: "ability_paladin_crusaderstrike" },
      { class_id: 1, class_name: "Warrior", spec: "Arms", spell_id: 12294, talent_name: "Mortal Strike" },
    ]
    const html = renderPage()
    expect(state.useCatalog).toHaveBeenCalledWith("dataset-current")
    expect(html).toContain("Dataset: dataset-current")
    expect(html).toContain('href="/wowdb/spell/35395"')
    expect(html).toContain("Crusader Strike")
    expect(html.indexOf("Crusader Strike")).toBeLessThan(html.indexOf("Mortal Strike"))
    expect(html).toContain("styled-scrollbar")
    expect(html).toContain("actual indexed talent allocation")
    expect(html).toContain("matching specialization label alone is not enough")
    expect(html).toContain("Earlier encounters are never rewritten")
    expect(html).not.toContain("Dataset reimport is not required")
    expect(html).not.toContain("Existing logs may need to be reparsed")
    expect(html).toContain("inferred; talent data missing")
  })

  it("shows site loading before the disabled catalog state", () => {
    state.site = { data: undefined, isPending: true, isError: false }
    state.catalog.isPending = true
    expect(renderPage()).toContain("Loading site dataset")
    expect(state.useCatalog).toHaveBeenCalledWith(undefined)
  })

  it("distinguishes a site error from a missing dataset", () => {
    state.site = { data: undefined, isPending: false, isError: true }
    expect(renderPage()).toContain("Unable to load this site")
  })

  it("shows missing dataset rather than an indefinite loading state", () => {
    state.site.data = { tenant: null, dataset_flavor: [] }
    state.catalog.isPending = true
    const html = renderPage()
    expect(html).toContain("No dataset is configured")
    expect(html).not.toContain("Loading inference triggers")
  })

  it("shows catalog loading", () => {
    state.catalog.isPending = true
    expect(renderPage()).toContain("Loading inference triggers")
  })

  it("shows an actionable catalog error instead of stale rows", () => {
    state.catalog.isError = true
    state.catalog.data!.triggers = [{ class_id: 1, class_name: "Warrior", spec: "Arms", spell_id: 12294, talent_name: "Stale talent" }]
    const html = renderPage()
    expect(html).toContain('role="alert"')
    expect(html).toContain("Try again")
    expect(html).not.toContain("Stale talent")
  })

  it("shows the dataset-specific empty state", () => {
    expect(renderPage()).toContain("No qualifying talent spells are available for this dataset")
  })
})

it("displays the authoritative response dataset identity once loaded", () => {
  state.catalog.data.dataset_id = "dataset-resolved"
  expect(renderPage()).toContain("Dataset: dataset-resolved")
})

it("collapses the inference explainer by default so the class picker stays visible", () => {
  const html = renderPage()
  expect(html).toMatch(/<details class="group">/)
  expect(html.indexOf("Specialization inference")).toBeLessThan(html.indexOf("Choose a class"))
})

it("ranks recorded talents as primary and inference as the fallback", () => {
  const html = renderPage()
  expect(html).toContain("secondary to recorded talents")
  expect(html.indexOf("Recorded talents")).toBeLessThan(html.indexOf("Inferred from a talent spell"))
  expect(html.indexOf("Primary")).toBeLessThan(html.indexOf("Fallback<"))
})
