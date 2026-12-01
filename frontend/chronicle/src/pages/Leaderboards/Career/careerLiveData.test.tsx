import type { CareerLeaderboardEntry } from "@/api/typesGenerated"
import { renderToStaticMarkup } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { TooltipProvider } from "@/components/ui/Tooltip/tooltip"
import { RatingFullList } from "../Ratings/RatingFullList"
import { careerLiveData } from "./careerLiveData"
import { describe, expect, it } from "vitest"
import { EntryRow } from "../Ratings/RatingParts"
import { METRIC_THEMES } from "../Ratings/ratingThemes"
import { careerEntry } from "./careerLiveData"

const character: CareerLeaderboardEntry = {
  subject_id: "0x0000000000000001", name: "Aeloria",
  realm_id: "00000000-0000-0000-0000-000000000001", realm_name: "Nordanaar",
  player_class: "PRIEST", player_spec: "Holy", player_sub_spec: "",
  guild_name: "Moonlit Vanguard", guild_id: "00000000-0000-0000-0000-000000000002",
  logo_url: "", chosen_metric: "hps", mastery: 61, peak: 75, renown: 812,
  form: 57, floor: 47, raids: [],
}

describe("career guild entities", () => {
  it.each(["mastery", "peak", "renown"] as const)("preserves the guild's Alt+click target on %s rows", (metric) => {
    const html = renderToStaticMarkup(<ul><EntryRow entry={careerEntry(character, metric, false)} theme={METRIC_THEMES[metric]} size="lg" /></ul>)
    expect(html).toContain('data-entity-kind="guild"')
    expect(html).toContain(`&quot;kind&quot;:&quot;guild&quot;,&quot;id&quot;:&quot;${character.guild_id}&quot;,&quot;name&quot;:&quot;Moonlit Vanguard&quot;`)
    expect(html).toContain("&lt;Moonlit Vanguard&gt;")
  })

  it("binds guild names in the full Renown table", () => {
    const client = new QueryClient()
    const live = careerLiveData({ status: "loading" }, false, new URLSearchParams())
    client.setQueryData(["hub-rating-full-list", live.pageKey, {}, "renown", "all", "", 0], {
      rows: [{ rank: 1, entry: careerEntry(character, "renown", false) }],
      total: 1, page: 0, hasPreviousPage: false, hasNextPage: false,
    })
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <TooltipProvider>
            <RatingFullList scope={{}} title="Career" period="all" view="renown" query="" onQuery={() => {}} live={live} />
          </TooltipProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(html).toContain('data-entity-kind="guild"')
    expect(html).toContain(`&quot;kind&quot;:&quot;guild&quot;,&quot;id&quot;:&quot;${character.guild_id}&quot;,&quot;name&quot;:&quot;Moonlit Vanguard&quot;`)
    expect(html).toContain("&lt;Moonlit Vanguard&gt;")
    client.clear()
  })

  it("leaves guild names without a known ID unbound", () => {
    const html = renderToStaticMarkup(<ul><EntryRow entry={careerEntry({ ...character, guild_id: undefined }, "mastery", false)} theme={METRIC_THEMES.mastery} size="lg" /></ul>)
    expect(html).toContain("&lt;Moonlit Vanguard&gt;")
    expect(html).not.toContain('data-entity-kind="guild"')
  })
})
