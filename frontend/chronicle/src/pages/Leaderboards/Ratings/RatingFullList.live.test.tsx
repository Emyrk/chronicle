import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useQuery } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { careerLiveData } from "../Career/careerLiveData"
import { GuildRatingBoards } from "../Hub/GuildRatings"
import { RatingFullList } from "./RatingFullList"
import type { RatingLiveData } from "./ratingLiveData"

vi.mock("@tanstack/react-query", () => ({ useQuery: vi.fn() }))

const entry = { id: "realm:mage", name: "Actual Mage", realm: "Realm", guid: "mage-guid", guild: "Actual Guild", guildId: "guild-1", cls: "MAGE", spec: "Fire", subSpec: "", score: 72, detail: "Realm" }
const live: RatingLiveData = {
  pageKey: "cohort-1", board: () => ({ status: "loading" }),
  loadPage: vi.fn(async () => ({ rows: [], total: 0, page: 0, hasPreviousPage: false, hasNextPage: false })),
}

describe("Storybook full-list live data", () => {
  beforeEach(() => vi.mocked(useQuery).mockClear())

  it("shows the chosen boss scores behind a multi-boss Peak and omits unsupported kill metadata", () => {
    vi.mocked(useQuery).mockReturnValue({ isError: false, data: {
      rows: [{ rank: 1, entry: { ...entry, score: 50 }, peakComponents: [
        { encounter_name: "Lucifron", score: 0 }, { encounter_name: "Ragnaros", score: 100 },
      ] }], total: 1, page: 0, hasPreviousPage: false, hasNextPage: false,
    } } as ReturnType<typeof useQuery>)
    const html = renderToStaticMarkup(<RatingFullList scope={{}} title="Molten Core" encounterCount={2} period="180d"
      view="peak" query="" onQuery={vi.fn()} live={live} />)
    expect(html).toContain("Boss peaks")
    expect(html).not.toContain('<td class="w-full')
    expect(html).toContain('w-[22%]')
    expect(html).toContain('w-[28%]')
    expect(html).toContain('table-auto')
    expect(html).toContain('inline-flex items-center gap-1.5 whitespace-nowrap')
    expect(html).toContain('/c/icons/spec_mage_fire.png')
    expect(html).toContain("mean of 2, misses count 0")
    expect(html).toContain("2 bosses · 1 missed")
    expect(html).toContain('title="Lucifron: no kill"')
    expect(html).toContain('title="Ragnaros: 100.0"')
    expect(html).not.toContain("Total kill time")
    expect(html).not.toContain(">Date</th>")
  })

  it.each([0, 1, 2])("shows raid peaks without source-kill columns for career Peak with %i raids", (encounterCount) => {
    vi.mocked(useQuery).mockReturnValue({ isError: false, data: {
      rows: [{ rank: 1, entry, peakComponents: [{ encounter_name: "Blackwing Lair", score: 72 }] }],
      total: 1, page: 0, hasPreviousPage: false, hasNextPage: false,
    } } as ReturnType<typeof useQuery>)
    const career = careerLiveData({ status: "loading" }, false, new URLSearchParams())
    const html = renderToStaticMarkup(<RatingFullList scope={{}} title="Career" encounterCount={encounterCount}
      period="all" view="peak" query="" onQuery={vi.fn()} live={career} />)
    expect(html).toContain("Raid peaks")
    expect(html).toContain('title="Blackwing Lair: 72.0"')
    expect(html).not.toContain(">DPS/HPS</th>")
    expect(html).not.toContain(">Kill time</th>")
    expect(html).not.toContain(">Date</th>")
    expect(html).not.toContain("Unavailable")
  })

  it("keeps source-kill columns for a single-boss Peak", () => {
    vi.mocked(useQuery).mockReturnValue({ isError: false, data: {
      rows: [{ rank: 1, entry: { ...entry, raw: 1234.5, rawMetric: "DPS", durationMs: 65_000 },
        peakRun: { ms: 65_000, date: "Nov 11, 2026" } }],
      total: 1, page: 0, hasPreviousPage: false, hasNextPage: false,
    } } as ReturnType<typeof useQuery>)
    const html = renderToStaticMarkup(<RatingFullList scope={{ boss: "Ragnaros" }} title="Ragnaros" encounterCount={1}
      period="all" view="peak" query="" onQuery={vi.fn()} live={live} />)
    expect(html).toContain(">DPS</th>")
    expect(html).toContain(">Kill time</th>")
    expect(html).toContain(">Date</th>")
    expect(html).toContain("1234.5")
    expect(html).toContain("1:05")
    expect(html).toContain("Nov 11, 2026")
    expect(html).not.toContain("Unavailable")
  })

  for (const subject of ["player", "guild"] as const) {
    it(`shows readable ${subject} realms without changing same-name identities`, () => {
      const rows = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"].map((realm, i) => ({rank:0,entry:{...entry,id:realm+":same",guid:"same",realm,detail:realm,realmLabel:i===0?"Synthetic realm":undefined,score:80+i}}));
      vi.mocked(useQuery).mockReturnValue({isError:false,data:{rows,page:0,hasPreviousPage:false,hasNextPage:false}} as ReturnType<typeof useQuery>);
      const html = renderToStaticMarkup(subject === "player" ? <RatingFullList scope={{}} title="Raid" period="all" view="overview" query="" onQuery={vi.fn()} live={live} /> : <GuildRatingBoards instanceName="Raid" view="peak" onView={vi.fn()} allBosses={["A","B"]} where="Raid" onBoss={vi.fn()} data={{live,ratings:{peak:[],mastery:[],renown:[]},perBoss:()=>undefined}} />);
      const visible = html.replace(/<[^>]*>/g, "");
      expect(html).toContain(">Realm</th>");
      expect(html).not.toContain(">Record</th>");
      expect(visible).toContain("Synthetic realm");
      expect(visible).toContain("Unknown realm");
      expect(visible).not.toContain("11111111-1111");
      expect(visible).not.toContain("22222222-2222");
    });
  }

  it("links a guild Peak kill time to its source log", () => {
    vi.mocked(useQuery).mockReturnValue({ isError: false, data: {
      rows: [{ rank: 0, entry: { ...entry, name: "Fast Guild", durationMs: 65_000 }, peakRun: { ms: 65_000, date: "Nov 11, 2026", log: "razorgore-log" } }],
      page: 0, hasPreviousPage: false, hasNextPage: false,
    } } as ReturnType<typeof useQuery>)
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <GuildRatingBoards instanceName="Blackwing Lair" view="peak" onView={vi.fn()} bosses={["Razorgore the Untamed"]}
          allBosses={["Razorgore the Untamed"]} where="Blackwing Lair" onBoss={vi.fn()}
          data={{ live, ratings: { peak: [], mastery: [], renown: [] }, perBoss: () => undefined }} />
      </MemoryRouter>,
    )
    expect(html).toContain(">#</th>")
    expect(html).toContain('aria-label="Rank 1"')
    expect(html).toMatch(/href="\/instances\/razorgore-log"[^>]*>1:05<\/a>/)
  })

  it("derives display ranks from the current page when the API omits them", () => {
    vi.mocked(useQuery).mockReturnValue({ isError: false, data: {
      rows: [{ rank: 0, entry }], total: 150, page: 2, hasPreviousPage: true, hasNextPage: false,
    } } as ReturnType<typeof useQuery>)
    const html = renderToStaticMarkup(<RatingFullList scope={{}} title="Raid" period="all"
      view="peak" query="" onQuery={vi.fn()} live={live} />)
    expect(html).toContain(">#</th>")
    expect(html).toContain(">101</span>")
    expect(html).toContain("101–101 of 150")
  })

  it("renders the published ranks and scores in the existing table", () => {
    vi.mocked(useQuery).mockReturnValue({ isError: false, data: {
      rows: [{ rank: 17, entry, scores: { peak: { ...entry, score: 72 }, mastery: { ...entry, score: 60 }, renown: { ...entry, score: 3 } } }],
      total: 200, page: 0, hasPreviousPage: false, hasNextPage: true,
    } } as ReturnType<typeof useQuery>)
    const html = renderToStaticMarkup(<RatingFullList scope={{ boss: "Ragnaros" }} title="Ragnaros" period="180d"
      view="overview" query="Actual" onQuery={vi.fn()} live={live} />)
    expect(html).not.toContain(">#</th>")
    expect(html).not.toContain(">17</span>")
    expect(html).toContain("Actual Mage")
    expect(html).toContain('data-entity-kind="character"')
    expect(html).toContain('&quot;guid&quot;:&quot;mage-guid&quot;')
    expect(html).toMatch(/<span[^>]*data-entity-kind="guild"[^>]*>(?:<span[^>]*>[^<]*<\/span>)?&lt;Actual Guild&gt;<\/span>/)
    expect(html).toContain('&quot;id&quot;:&quot;guild-1&quot;')
    expect(html).toContain("200 ranked")
    expect(html).not.toContain("Browse published ratings")
    const options = vi.mocked(useQuery).mock.lastCall![0] as unknown as { queryKey: unknown[]; enabled: boolean }
    expect(options.queryKey).toContain("Actual")
    expect(options.enabled).toBe(true)
  })
})
