import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import { expect, it, vi } from "vitest"
import type { PlayerCounterEntry } from "@/api/typesGenerated"
import CritterBoardPage from "./CritterBoardPage"

vi.mock("@/api/queries", () => ({
  useSiteConfig: () => ({ data: { tenant: { id: "tenant" } } }),
  useRealms: () => ({ data: [{ id: "realm", name: "Test Realm" }] }),
}))

function renderBoard(entries: PlayerCounterEntry[]) {
  const client = new QueryClient()
  client.setQueryData(["critter-board", "tenant", ""], entries)
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CritterBoardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

it("keeps standings unindexed and links characters by realm and GUID", () => {
  const html = renderBoard([
    {
      player_guid: "0x42",
      player_name: "Piper",
      realm_id: "realm",
      realm_name: "Test Realm",
      value: 42,
    },
  ])
  expect(html).toContain('name="robots" content="noindex"')
  expect(html).toContain('href="/armory/Test%20Realm/0x42"')
  expect(html).toContain("Piper")
  expect(html).toContain(">42</td>")
})

it("distinguishes empty standings from a pending request", () => {
  expect(renderBoard([])).toContain("No critter kills recorded")
})
