import { renderToStaticMarkup } from "react-dom/server"
import { useQuery } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { RankingsBoxPlotStats } from "@/api/typesGenerated"
import { useRankingsLeaderboard, useRankingsStats } from "@/api/rankingsQueries"
import type { HubSummary } from "./hubSummaryAdapter"
import type { HubLiveTabContext } from "./LeaderboardHub"
import { LiveHubOverview } from "./LiveHubOverview"
import { liveOverviewData } from "./liveOverviewData"

vi.mock("@tanstack/react-query", () => ({
  useQuery: vi.fn(() => ({ isPending: false, isError: false, data: undefined })),
}))
vi.mock("@/api/rankingsQueries", () => {
  const idle = () => ({ isPending: false, isError: false, data: undefined })
  return {
    useRankingsLeaderboard: vi.fn(() => ({
      isPending: false,
      isError: false,
      data: { entries: [{ id: "p1", player_guid: "war-1", player_name: "Actual Warrior", player_class: "WARRIOR", player_spec: "Fury", guild_name: "Actual Guild", dps: 1200.4, hps: 0 }] },
    })),
    useRankingsStats: vi.fn(idle),
    useRankingsSuccessRates: vi.fn(idle),
    useRankingsKillTimes: vi.fn(idle),
    useRankingsKillTimeLeaderboard: vi.fn(idle),
  }
})

const entry = { player_guid: "mage-1", player_name: "Actual Mage", player_class: "MAGE", player_spec: "Frost", player_sub_spec: "", score: 42, peak_raw: 1311.6, realm_id: "realm-1", realm_name: "Turtle" }
const guild = { guild_id: "guild-1", guild_name: "Actual Guild", score: 15, realm_id: "realm-1", realm_name: "Turtle" }
const ratings = { player: { peak: [entry], ranked_mastery: [entry], renown: [entry] }, guild: { peak: [guild], ranked_mastery: [guild], renown: [guild] } }
const summary = {
  landing_previews: [], selected_cohort: { difficulty_name: "", max_players: 0 }, generation_id: null,
  instances: [{ category: "raid", instance_name: "Molten Core", difficulty_name: "", max_players: 0, total_kills: 12, top_players: [] }],
  encounters: [{ encounter_name: "Ragnaros", total_kills: 12, top_dps: 1532.69 }],
  ratings: { raid: ratings, bosses: [{ encounter_name: "Ragnaros", ...ratings }] },
  speedruns: [], realms: [], filters: [], progression_bosses: ["Ragnaros"], ranking_encounter_sets: [],
  performances: [{ id: "p1", player_guid: "war-1", player_name: "Actual Warrior", player_class: "WARRIOR", player_spec: "Fury", guild_name: "Actual Guild", dps: 1200.4, hps: 0 }],
} as unknown as HubSummary
const stat = (cls: string, spec: string, median: number): RankingsBoxPlotStats => ({ player_class: cls, player_spec: spec, min_dps: median - 100, q1_dps: median - 20, median_dps: median, q3_dps: median + 20, max_dps: median + 100, count: 30 })

const context = (over: Partial<HubLiveTabContext> = {}) => ({
  tab: "overview", instanceName: "Molten Core", realm: "All realms", scope: {}, role: "dps", subject: "characters",
  ratingView: "overview", statisticsView: "specs", period: "180d", selection: { kind: "full-clear" },
  onStatisticsView: vi.fn(), onView: vi.fn(), onPeriod: vi.fn(), setSelection: vi.fn(), onTab: vi.fn(), onRatings: vi.fn(),
  onStatistics: vi.fn(), onScope: vi.fn(), onRole: vi.fn(),
  overview: { kind: "raid", where: "Molten Core", noRole: false },
  ...over,
}) as HubLiveTabContext

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(useQuery).mockReturnValue({ isPending: false, isError: false, data: undefined } as ReturnType<typeof useQuery>)
  vi.mocked(useRankingsLeaderboard).mockReturnValue({
    isPending: false,
    isError: false,
    data: { entries: summary.performances },
  } as ReturnType<typeof useRankingsLeaderboard>)
})

describe("live Hub overview", () => {
  it("renders ratings and best performances from independent requests", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LiveHubOverview context={context()} summary={summary} realmIDs={[]} bosses={["Ragnaros"]} />
      </MemoryRouter>,
    )
    expect(html).toContain("Actual Mage")
    expect(html).toContain("Guild Renown · Molten Core")
    expect(html).toContain("Actual Warrior")
    expect(html).toContain("1,533/s")
    // Peak carries the DPS behind it, on the ratings card and the boss cards.
    expect(html).toContain("1,312 dps")
    expect(html).toContain("1,312/s")
  })

  it.each([
    { label: "whole raid", selected: [], expected: "Ragnaros,Golemagg" },
    { label: "single boss", selected: ["Ragnaros"], expected: "Ragnaros" },
    { label: "multiple bosses", selected: ["Golemagg", "Ragnaros"], expected: "Golemagg,Ragnaros" },
    { label: "bosses with Trash", selected: ["Ragnaros", "Trash"], expected: "Ragnaros" },
  ])("excludes Trash from overview statistics for $label", ({ selected, expected }) => {
    renderToStaticMarkup(
      <MemoryRouter>
        <LiveHubOverview
          context={context({
            scope: { cls: "MAGE", boss: selected.length === 1 ? selected[0] : undefined },
            ...(selected.length ? { selection: { kind: "bosses", bosses: selected } } : {}),
          })}
          summary={summary}
          realmIDs={[]}
          bosses={["Ragnaros", "Golemagg", "Trash"]}
        />
      </MemoryRouter>,
    )
    // Both the selected role and the class's off-role distribution use the same boss-only population.
    expect(vi.mocked(useRankingsStats).mock.calls).toEqual([
      [{ instance_names: "Molten Core", encounter_names: expected, realm_names: undefined, difficulty_names: "", max_players: 0, exact_cohort: true, metric: "dps" }, true, { retry: false }],
      [{ instance_names: "Molten Core", encounter_names: expected, realm_names: undefined, difficulty_names: "", max_players: 0, exact_cohort: true, metric: "hps" }, true, { retry: false }],
    ])
  })

  it("renders published dungeon ratings and performances for the default cohort", () => {
    const dungeonSummary: HubSummary = {
      ...summary,
      instances: [{ category: "dungeon", instance_name: "Deadmines", difficulty_name: "", max_players: 0, total_kills: 34, top_players: [] }],
    }
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LiveHubOverview context={context({ instanceName: "Deadmines", overview: { ...context().overview, where: "Deadmines" } })} summary={dungeonSummary} realmIDs={[]} bosses={[]} />
      </MemoryRouter>,
    )
    expect(html).toContain("Ratings · Deadmines")
    expect(html).toContain("Actual Mage")
    expect(html).toContain("1,312 dps")
    expect(html).toContain("Mastery")
    expect(html).toContain("Renown")
    expect(html).toContain("Actual Warrior")
    expect(html).not.toContain("No published")
    expect(vi.mocked(useRankingsLeaderboard).mock.calls[0]).toMatchObject([
      { instance_names: "Deadmines", difficulty_names: "", max_players: 0, exact_cohort: true },
      true,
      { retry: false },
    ])
  })

  it("shows an instance-neutral empty state when the selected instance is unpublished", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LiveHubOverview context={context({ instanceName: "Deadmines" })} summary={summary} realmIDs={[]} bosses={[]} />
      </MemoryRouter>,
    )
    expect(html).toContain("No published data for Deadmines yet.")
    expect(html).not.toContain("Actual Mage")
  })

  it("renders boss cards while ratings and Best Performances are still loading", () => {
    vi.mocked(useQuery).mockReturnValue({ isPending: true, isError: false, data: undefined } as ReturnType<typeof useQuery>)
    vi.mocked(useRankingsLeaderboard).mockReturnValue({ isPending: true, isError: false, data: undefined } as ReturnType<typeof useRankingsLeaderboard>)
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LiveHubOverview context={context()} summary={summary} realmIDs={[]} bosses={["Ragnaros"]} />
      </MemoryRouter>,
    )
    expect(html).toContain('aria-label="Ragnaros"')
    expect(html).toContain("Ratings · Molten Core")
    expect(html).toContain("Best Performances (DPS) · Molten Core")
  })
  it("shows a section error without replacing ratings or boss cards", () => {
    vi.mocked(useRankingsLeaderboard).mockReturnValue({ isPending: false, isError: true, data: undefined } as ReturnType<typeof useRankingsLeaderboard>)
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LiveHubOverview context={context()} summary={summary} realmIDs={[]} bosses={["Ragnaros"]} />
      </MemoryRouter>,
    )
    expect(html).toContain("Could not load best performances")
    expect(html).toContain("Actual Mage")
    expect(html).toContain('aria-label="Ragnaros"')
  })
})

describe("liveOverviewData", () => {
  const base = { summary, bosses: ["Ragnaros"], role: "dps" as const, subject: "characters" as const, unfiltered: true }

  it("ranks the class's specs among every spec, with their published leaders", () => {
    const data = liveOverviewData({ ...base, scope: { cls: "MAGE" }, stats: [stat("WARRIOR", "Fury", 900), stat("MAGE", "Frost", 800), stat("MAGE", "Fire", 700)] })
    expect(data.specSpreads?.map((s) => s.spec)).toEqual(["Fury", "Frost", "Fire"])
    expect(data.cohorts?.map((c) => [c.spec, c.rank, c.of, c.peak?.player.name])).toEqual([["Frost", 2, 3, "Actual Mage"], ["Fire", 3, 3, undefined]])
  })

  it("leaves unpublished slots empty rather than inventing them", () => {
    const data = liveOverviewData({ ...base, scope: {} })
    expect(data.specSpreads).toBeUndefined()
    expect(data.guildClears).toBeUndefined()
    expect(data.guildTimeSpreads).toBeUndefined()
    expect(data.bosses?.[0]).toMatchObject({ boss: "Ragnaros", kills: 12, topDps: 1532.69 })
  })

  it("fills boss cards from the one-request boss leaders", () => {
    const leader = (kind: string, name: string, cls: string, spec: string, score: number, raw = 0) => ({
      encounter_name: "Ragnaros", kind, realm_id: "r", realm_name: "Realm", subject_id: name, name,
      player_class: kind === "renown" ? "" : cls, player_spec: spec, player_sub_spec: "", subject_class: cls, guild_name: "Guild", score, raw,
    })
    const data = liveOverviewData({ ...base, scope: {}, bossLeaders: [
      leader("peak", "Pyro", "MAGE", "Fire", 100, 1500), leader("mastery", "Evara", "WARLOCK", "Affliction", 88.2),
      leader("renown", "Malal", "ROGUE", "", 43), leader("performance", "Igzee", "WARRIOR", "Fury", 1830.4, 1830.4),
    ] })
    const boss = data.bosses?.[0]
    expect(boss?.ratings?.peak).toMatchObject({ score: 100, raw: 1500, player: { name: "Pyro", cls: "MAGE", spec: "Fire", guild: "Guild" } })
    expect(boss?.ratings?.mastery).toMatchObject({ score: 88.2, raw: undefined, player: { name: "Evara" } })
    // Renown rows carry no cohort class; the character's class still colors the card.
    expect(boss?.ratings?.renown).toMatchObject({ score: 43, player: { name: "Malal", cls: "ROGUE" } })
    expect(boss?.performance).toMatchObject({ value: 1830, player: { name: "Igzee" } })
  })

  it("hides unfiltered encounter totals behind a filter", () => {
    const data = liveOverviewData({ ...base, unfiltered: false, scope: {} })
    expect(data.bosses?.[0].kills).toBeUndefined()
    expect(data.bosses?.[0].topDps).toBeUndefined()
  })
})
