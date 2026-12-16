import { useQuery } from "@tanstack/react-query"
import { useLandingHighlights } from "./Hub/landingHighlights"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useCareerLeaderboard } from "@/api/career"
import type { CareerLeaderboardEntry, CareerLeaderboardResponse } from "@/api/typesGenerated"
import { useRankingsKillTimeLeaderboard, useRankingsLeaderboard, useRankingsKillTimesByBoss, useRankingsStats, useRankingsKillTimes, useRankingsClearTimes, useRankingsSuccessRates } from "@/api/rankingsQueries"
import { useHubSummary, type HubSummary } from "./Hub/hubSummaryAdapter"
import { useSiteConfig, useSupportedInstances } from "@/api/queries"
import { useLeaderboardConfiguration } from "@/api/leaderboardConfiguration"
import { LeaderboardsLiveHub } from "./LeaderboardsLiveHub"

import { resolvedHubMetadata } from "./Hub/resolvedHubAdapter"
import { configuration } from "./Hub/v2RatingAdapter.testdata"

const summary = { landing_previews: [], instances: [{ instance_name: "Molten Core", difficulty_name: "Normal", max_players: 40, category: "raid", total_kills: 12, top_players: [] }],
  realms: [{ id: "realm-id", name: "Nordanaar" }], encounters: [
    { encounter_name: "Ragnaros", total_kills: 12, top_dps: 1450 },
    { encounter_name: "Gehennas", total_kills: 10, top_dps: 1300 },
    { encounter_name: "Trash", total_kills: 25, top_dps: 1200 },
  ], filters: [{ player_class: "MAGE", specs: [{ spec: "Frost", sub_specs: [""] }] }],
  progression_bosses: ["Ragnaros"], ranking_encounter_sets: [{ id: "", label: "Default", encounters: ["Ragnaros"] }],
  selected_cohort: { difficulty_name: "Normal", max_players: 40 }, generation_id: null,
  ratings: { raid: { player: { peak: [], ranked_mastery: [], renown: [] }, guild: { peak: [], ranked_mastery: [], renown: [] } }, bosses: [] },
  performances: [], speedruns: [],
} as HubSummary
function careerEntry(name: string, values: Partial<CareerLeaderboardEntry>): CareerLeaderboardEntry {
  return {
    subject_id: `${name}-id`, name, realm_id: "realm-id", realm_name: "Nordanaar",
    player_class: "MAGE", player_spec: "Frost", player_sub_spec: "", guild_name: "", logo_url: "",
    chosen_metric: "dps", mastery: null, peak: null, renown: 0, form: null, floor: null, raids: [],
    ...values,
  }
}

function careerResponse(entries: Partial<Record<"peak" | "mastery" | "renown", CareerLeaderboardEntry>>): CareerLeaderboardResponse {
  const board = (entry?: CareerLeaderboardEntry) => ({ total: entry ? 1 : 0, entries: entry ? [entry] : [] })
  return {
    status: "ready",
    peak: board(entries.peak),
    mastery: board(entries.mastery),
    renown: board(entries.renown),
    raid_options: [
      { key: "mc", instance_name: "Molten Core", difficulty_name: "Normal", max_players: 40, weight: 1, include_average: true, include_renown: true },
      { key: "zg", instance_name: "Zul'Gurub", difficulty_name: "Normal", max_players: 20, weight: 0.5, include_average: true, include_renown: true },
    ],
  }
}

vi.mock("@/api/leaderboardConfiguration", () => ({ useLeaderboardConfiguration: vi.fn(() => ({ data: undefined })) }))
vi.mock("@/api/career", () => ({ useCareerLeaderboard: vi.fn() }))
vi.mock("./Hub/landingHighlights", async (importOriginal) => ({
  ...await importOriginal<typeof import("./Hub/landingHighlights")>(),
  useLandingHighlights: vi.fn(),
}))
vi.mock("./Hub/hubSummaryAdapter", () => ({ useHubSummary: vi.fn() }))
vi.mock("@tanstack/react-query", () => ({ keepPreviousData: undefined, useQuery: vi.fn(() => ({ data: [], isPending: false, isError: false })) }))
vi.mock("@/api/rankingsQueries", () => ({
  useRankingsLeaderboard: vi.fn(() => ({ data: { entries: [] }, isPending: false, isError: false })),
  useRankingsStats: vi.fn(() => ({ data: [], isPending: false, isError: false })),
  useRankingsClearTimes: vi.fn(() => ({ data: [], isPending: false, isError: false })),
  useRankingsKillTimes: vi.fn(() => ({ data: [], isPending: false, isError: false })),
  useRankingsKillTimeLeaderboard: vi.fn(() => ({ data: { entries: [], total_count: 0 }, isPending: false, isError: false })),
  useRankingsKillTimesByBoss: vi.fn(() => ({ data: { entries: [], total_count: 0 }, isPending: false, isError: false })),
  useRankingsSuccessRates: vi.fn(() => ({ data: [], isPending: false, isError: false })),
  useParseScoreSpreads: () => ({ data: { available: false, spreads: [] }, isPending: false, isError: false }),
  useTimeParseSpreads: () => ({ data: { spreads: [] }, isPending: false, isError: false }),
}))
vi.mock("@/api/queries", () => ({
  useSession: () => ({ data: undefined }),
  useSiteConfig: vi.fn(() => ({ data: { root_tenant_ratings_disabled: false }, isPending: false, isError: false })),
  useSupportedInstances: vi.fn(() => ({ data: [{ name: "Molten Core", category: "raid", raid_progression_order: 100 }] })),
  useRealms: () => ({ data: [{ id: "realm-id", name: "Nordanaar" }], isPending: false, isError: false }),
  useSupportedInstanceProgressionBosses: () => ({ data: new Map([["Molten Core", new Set(["Ragnaros"])]]), isPending: false, isError: false }),
  useSupportedInstanceRankingEncounterSets: () => ({ data: new Map([["Molten Core", [{ id: "", label: "Default", encounters: ["Ragnaros"] }]]]), isPending: false, isError: false }),
}))
vi.mock("@/components/Ads/AdRailStack", () => ({ AdRailStack: () => null }))
vi.mock("@/components/Ads/MobileBottomAd", () => ({
  MobileBottomAd: ({ placement }: { placement: string }) => <div data-ad-placement={placement} />,
}))
vi.mock("./Hub/LiveHubRatings", () => ({ LiveHubRatings: ({ view, subject }: { view: string; subject: string }) => <p>Live ratings {view} {subject}</p> }))
vi.mock("./Hub/LiveHubOverview", () => ({ LiveHubOverview: () => <p>Live overview</p> }))

function setSummary(data: HubSummary) {
  vi.mocked(useHubSummary).mockReturnValue({ data, isPending: false, isError: false } as ReturnType<typeof useHubSummary>)
}

/** The hub at a URL, through the app's routes so the tab path segment is read. */
function hub(url: string) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/leaderboards" element={<LeaderboardsLiveHub />} />
        <Route path="/leaderboards/:segment" element={<LeaderboardsLiveHub />} />
        <Route path="/leaderboards/:instance/:tab" element={<LeaderboardsLiveHub />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe("live Storybook Hub", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useLeaderboardConfiguration).mockReturnValue({ data: undefined } as ReturnType<typeof useLeaderboardConfiguration>)
    vi.mocked(useSupportedInstances).mockReturnValue({ data: [{ name: "Molten Core", category: "raid", raid_progression_order: 100 }] } as ReturnType<typeof useSupportedInstances>)
    vi.mocked(useSiteConfig).mockReturnValue({ data: { root_tenant_ratings_disabled: false }, isPending: false, isError: false } as ReturnType<typeof useSiteConfig>)
    vi.mocked(useCareerLeaderboard).mockReturnValue({ data: undefined, isPending: true, isError: false } as ReturnType<typeof useCareerLeaderboard>)
    vi.mocked(useLandingHighlights).mockReturnValue({ data: undefined, isFetching: true, isError: false, refetch: vi.fn() } as unknown as ReturnType<typeof useLandingHighlights>)
    setSummary(summary)
  })
  it.each(["overview", "speedruns", "parsing", "rulesets", "performances", "statistics", "ratings"])("retains visible variant controls on %s", tab => {
    setSummary({ ...summary,
      instances: [{ ...summary.instances[0], instance_name: "Ulduar" }],
      encounters: [{ encounter_name: "Hodir", total_kills: 12, top_dps: 1450 }, { encounter_name: "Freya", total_kills: 10, top_dps: 1300 }],
      progression_bosses: ["Hodir", "Freya"],
      ranking_encounter_sets: [{ id: "", label: "Default", encounters: ["Hodir", "Freya"] }],
    });
    const html = hub(tab === "overview" ? "/leaderboards/Ulduar" : `/leaderboards/Ulduar/${tab}`);
    expect(html).toContain('aria-label="Hodir variants"');
    expect(html).toContain('aria-label="Hard mode"');
    if (!["performances", "statistics"].includes(tab)) {
      expect(html).toContain('disabled="" title="This view uses Combined.');
      expect(html).toContain('disabled:grayscale');
    }
  });

  it("keeps kill-time requests unchanged by variant URL parameters", () => {
    hub("/leaderboards/Molten-Core/speedruns?encounters=Ragnaros");
    const combined = vi.mocked(useRankingsKillTimeLeaderboard).mock.calls.at(-1);
    hub("/leaderboards/Molten-Core/speedruns?encounters=Ragnaros&encounter_variant=hard");
    expect(vi.mocked(useRankingsKillTimeLeaderboard).mock.calls.at(-1)).toEqual(combined);
  });

  it.each(["overview", "ratings", "speedruns", "performances", "statistics", "parsing", "rulesets"] as const)("shows dungeon cards rather than raids on the Lunatic %s landing", (tab) => {
    setSummary(resolvedHubMetadata(
      { ...configuration, effective_flavor: ["vanilla", "lunatic"] },
      { tab, performance: "dps" }, [], [], [
        { ...summary.instances[0], instance_name: "Raid" },
        { ...summary.instances[0], instance_name: "Deadmines", category: "dungeon", difficulty_name: "", max_players: 0 },
      ],
    ));
    vi.mocked(useLeaderboardConfiguration).mockReturnValue({ data: { ...configuration, effective_flavor: ["vanilla", "lunatic"] } } as unknown as ReturnType<typeof useLeaderboardConfiguration>);
    vi.mocked(useSupportedInstances).mockReturnValue({ data: [
      { name: "Raid", category: "raid", speedrun_rules: { requirements: [] } },
      { name: "Deadmines", category: "dungeon", speedrun_rules: { requirements: [] } },
    ] } as unknown as ReturnType<typeof useSupportedInstances>);
    const html = hub(`/leaderboards/${tab}`);
    expect(html).toContain("Deadmines</h2>");
    expect(html).toContain("Dungeons</h2>");
    expect(html).not.toContain("Raid</h2>");
    expect(html).not.toContain("Raids</h2>");
  });

  it("loads the full-clear board for a dungeon's zero-size cohort", () => {
    setSummary({ ...summary,
      instances: [{ ...summary.instances[0], instance_name: "Deadmines", category: "dungeon", difficulty_name: "", max_players: 0 }],
      selected_cohort: { difficulty_name: "", max_players: 0 },
      encounters: [], progression_bosses: [], ranking_encounter_sets: [],
    });
    const html = hub("/leaderboards/Deadmines/speedruns");
    const options = vi.mocked(useQuery).mock.calls.map(([options]) => options)
      .find((options) => options.queryKey?.[0] === "hub-live-speedruns");
    expect(options?.enabled).toBe(true);
    expect(options?.queryKey).toEqual(["hub-live-speedruns", "Deadmines", undefined, "", 0, "guild", 1]);
    expect(html).not.toContain("Choose a difficulty");
  });

  it("requests full-clear pages with one lookahead row and a page-specific cache key", async () => {
    hub("/leaderboards/Molten-Core/speedruns?page=2");
    const options = vi.mocked(useQuery).mock.calls.map(([options]) => options)
      .find((options) => options.queryKey?.[0] === "hub-live-speedruns");
    expect(options?.queryKey).toEqual(["hub-live-speedruns", "Molten Core", undefined, "Normal", 40, "guild", 2]);
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });
    vi.stubGlobal("fetch", fetch);
    try {
      await (options?.queryFn as () => Promise<unknown>)();
      const url = new URL(fetch.mock.calls[0][0], "https://example.com");
      expect(url.searchParams.get("limit")).toBe("51");
      expect(url.searchParams.get("offset")).toBe("50");
      expect(url.searchParams.get("board")).toBe("guild");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("paginates a single boss's kill times 50 at a time", () => {
    hub("/leaderboards/Molten-Core/speedruns?encounters=Ragnaros&page=2");
    expect(vi.mocked(useRankingsKillTimeLeaderboard)).toHaveBeenLastCalledWith({
      instance_name: "Molten Core",
      encounter_name: "Ragnaros",
      difficulty_name: "Normal",
      max_players: 40,
      limit: 50,
      offset: 50,
      board: "guild",
    }, true);
    expect(vi.mocked(useRankingsKillTimesByBoss).mock.calls.at(-1)?.[3]).toBe(false);
  });

  it("never forwards encounter variants to career or summary requests", () => {
    hub("/leaderboards?encounter_variant=hard&encounter_variants=%7B%22Hodir%22%3A%22hard%22%7D");
    for (const call of vi.mocked(useCareerLeaderboard).mock.calls) {
      expect(call[1].has("encounter_variant")).toBe(false);
      expect(call[1].has("encounter_variants")).toBe(false);
    }
    for (const call of vi.mocked(useHubSummary).mock.calls) {
      expect(call[0]).not.toHaveProperty("encounter_variant");
      expect(call[0]).not.toHaveProperty("encounterVariant");
      expect(call[0]).not.toHaveProperty("encounter_variants");
      expect(call[0]).not.toHaveProperty("encounterVariants");
    }
  });

  it("mounts the mobile bottom ad on active leaderboard routes", () => {
    expect(hub("/leaderboards/Ruins-of-Ahn%27Qiraj?difficulty=&size=0")).toContain(
      'data-ad-placement="rankings-mobile-bottom"',
    )
  })

  it("fetches only the exact supported landing realm scope", () => {
    hub("/leaderboards")
    expect(useLandingHighlights).toHaveBeenLastCalledWith(undefined, undefined, true)
    hub("/leaderboards?realm_ids=realm-id")
    expect(useLandingHighlights).toHaveBeenLastCalledWith(undefined, "realm-id", true)
    hub("/leaderboards/Molten-Core")
    expect(useLandingHighlights).toHaveBeenLastCalledWith(undefined, undefined, false)
  })
  it("rejects multiple and unknown landing realms while leaving the selector available", () => {
    for (const ids of ["realm-id,other", "unknown"]) {
      const html = hub(`/leaderboards?realm_ids=${ids}`)
      expect(html).toContain("Choose All realms or one realm to view highlights")
      expect(html).toContain("Realm: Select a realm")
      expect(html).not.toContain("No published highlights")
      expect(vi.mocked(useLandingHighlights).mock.calls.at(-1)?.[2]).toBe(false)
    }
  })
  it("honors backend unsupported scope rather than treating its empty arrays as pending", () => {
    vi.mocked(useLandingHighlights).mockReturnValue({ data: { status: "unsupported_scope", landing_previews: [], snapshots: [] }, isFetching: false, isError: false } as unknown as ReturnType<typeof useLandingHighlights>)
    const html = hub("/leaderboards")
    expect(html).toContain("Choose All realms or one realm to view highlights")
    expect(html).not.toContain("Highlights awaiting refresh")
  })
  it("shows loading or fetch failure instead of published empty", () => {
    expect(hub("/leaderboards")).toContain("Loading highlights")
    vi.mocked(useLandingHighlights).mockReturnValue({ data: undefined, isFetching: false, isError: true, refetch: vi.fn() } as unknown as ReturnType<typeof useLandingHighlights>)
    const html = hub("/leaderboards")
    expect(html).toContain("Highlights could not be refreshed")
    expect(html).toContain("Try again")
    expect(html).not.toContain("No qualifying highlights")
    expect(html).not.toContain("No published highlights")
  })
  it("keeps prior snapshot data visible on a same-scope refetch failure", () => {
    vi.mocked(useLandingHighlights).mockReturnValue({ data: { status: "ready", landing_previews: [], snapshots: [{
      instance_name: "Molten Core", difficulty_name: "Normal", max_players: 40, status: "empty",
      configuration_fingerprint: "policy", refreshed_at: "2026-11-09T12:00:00Z",
    }] }, isFetching: false, isError: true, refetch: vi.fn() } as unknown as ReturnType<typeof useLandingHighlights>)
    const html = hub("/leaderboards")
    expect(html).toContain("Showing the last loaded highlights")
    expect(html).toContain("No qualifying highlights")
    expect(html).toContain("2026-11-09T12:00:00Z")
  })
  it("keeps the hub frame with an error card when the first summary load fails", () => {
    vi.mocked(useHubSummary).mockReturnValue({ data: undefined, isPending: false, isError: true, isFetching: false, refetch: vi.fn() } as unknown as ReturnType<typeof useHubSummary>)
    for (const url of ["/leaderboards", "/leaderboards/Molten-Core/ratings"]) {
      const html = hub(url)
      expect(html).toContain("Could not load leaderboards")
      expect(html).toContain("Try again")
      expect(html).toContain("Ratings")
      expect(html).not.toContain("Could not load leaderboard summary.")
    }
  })
  it("shows the legacy root message and skips rating queries when root ratings are disabled", () => {
    vi.mocked(useSiteConfig).mockReturnValue({ data: { root_tenant_ratings_disabled: true }, isPending: false, isError: false } as ReturnType<typeof useSiteConfig>)
    const html = hub("/leaderboards/ratings")
    expect(html).toContain("Visit a specific server to see ratings")
    expect(vi.mocked(useHubSummary).mock.calls.at(-1)?.[1]).toBe(false)
  })

  it("keeps ratings available for a specific tenant when root ratings are disabled", () => {
    vi.mocked(useSiteConfig).mockReturnValue({ data: { tenant: {}, root_tenant_ratings_disabled: true }, isPending: false, isError: false } as ReturnType<typeof useSiteConfig>)
    const html = hub("/leaderboards/Molten-Core/ratings")
    expect(html).toContain("Live ratings")
    expect(html).not.toContain("Visit a specific server to see ratings")
    expect(vi.mocked(useHubSummary).mock.calls.at(-1)?.[1]).toBe(true)
  })

  it("renders the original instance banner, realm/title, scope bar, encounters, and tabs with live names", () => {
    const html = hub("/leaderboards/Molten-Core?realm_ids=realm-id")
    expect(html).toContain('aria-label="Breadcrumb"')
    expect(html).toContain('aria-label="Realm: Nordanaar"')
    expect(html).toContain('aria-label="Leaderboard scope"')
    expect(html).toContain('aria-label="Encounters"')
    expect(html).toContain('data-entity-kind="raid"')
    expect(html).toContain('data-entity-kind="encounter"')
    expect(html).toContain("Ragnaros")
    expect(html).toContain("Live overview")
    expect(html).toContain('href="/leaderboards/Molten-Core/ratings?realm_ids=realm-id"')
    expect(html).toContain('href="/leaderboards?realm_ids=realm-id"')
    expect(html).not.toContain("Mock data for design review")
    expect(html).not.toContain("Ratings realms:")
    expect(vi.mocked(useHubSummary).mock.calls[0][0]).toMatchObject({ metadataOnly: true })
    expect(useHubSummary).toHaveBeenCalledTimes(1)
  })
  it("opens shared ratings-board links and preserves the board across hub tabs", () => {
    for (const view of ["peak", "mastery", "renown"] as const) {
      const html = hub(`/leaderboards/Molten-Core/ratings?rating=${view}&realm_ids=realm-id`)
      expect(html).toContain(`Live ratings ${view}`)
      expect(html).toContain(`href="/leaderboards/Molten-Core?rating=${view}&amp;realm_ids=realm-id"`)
    }

    expect(hub("/leaderboards/Molten-Core/ratings?rating=unknown")).toContain("Live ratings overview")
  })

  it("opens shared guild links and preserves guild mode across hub tabs", () => {
    const guilds = hub("/leaderboards/Molten-Core/ratings?rating=renown&subject=guild&realm_ids=realm-id")
    expect(guilds).toContain("Live ratings renown guild")
    expect(guilds).toContain('href="/leaderboards/Molten-Core?rating=renown&amp;subject=guild&amp;realm_ids=realm-id"')
    expect(guilds).toContain(">Guilds<")

    expect(hub("/leaderboards/Molten-Core/ratings?subject=unknown")).toContain("Live ratings overview player")
  })

  it("uses the configured Turtle roster and exposes Trash only under Performances", () => {
    const ratings = hub("/leaderboards/Molten-Core/ratings?encounter=Trash")
    expect(ratings).toContain("Ragnaros")
    expect(ratings).not.toContain("Gehennas")
    expect(ratings).not.toContain(">Trash</span>")
    expect(ratings).toContain("Full clear") // invalid encounter falls back to raid selection

    const performances = hub("/leaderboards/Molten-Core/performances")
    expect(performances).not.toContain("Gehennas")
    expect(performances).toContain("Trash")
    expect(performances).toContain("Full clear")
  })

  it("uses the default encounter set as the clear preset while listing hard-mode bosses", () => {
    setSummary({
      ...summary,
      instances: [{ ...summary.instances[0], instance_name: "Emerald Sanctum", difficulty_name: "", max_players: 0 }],
      encounters: [
        { encounter_name: "Erennius", total_kills: 12, top_dps: 1450 },
        { encounter_name: "Solnius", total_kills: 10, top_dps: 1300 },
        { encounter_name: "Solnius (Hard Mode)", total_kills: 5, top_dps: 1500 },
      ],
      progression_bosses: ["Erennius", "Solnius", "Solnius (Hard Mode)"],
      ranking_encounter_sets: [
        { id: "", label: "Normal", encounters: ["Erennius", "Solnius"] },
        { id: "hard", label: "Hard Mode", encounters: ["Solnius (Hard Mode)"] },
      ],
      selected_cohort: { difficulty_name: "", max_players: 0 },
    })
    const html = hub("/leaderboards/Emerald-Sanctum?difficulty=&size=0")
    expect(html).toContain("2 of 2 selected")
    expect(html).toMatch(/aria-pressed="false"[^>]*title="Solnius \(Hard Mode\)\. Click to select, Ctrl\+Click to toggle"/)
  })

  it.each(["performances", "statistics", "ratings", "overview", "speedruns"])("uses one Sartharion identity and preserves exact-tier boundaries on %s", tab => {
    setSummary({ ...summary,
      instances: [{ ...summary.instances[0], instance_name: "Obsidian Sanctum", difficulty_name: "10 Player", max_players: 10 }],
      encounters: [{ encounter_name: "Sartharion", total_kills: 35, top_dps: 1600 }],
      progression_bosses: ["Sartharion"],
      ranking_encounter_sets: [{ id: "", label: "Default", encounters: ["Sartharion"] }],
      selected_cohort: { difficulty_name: "10 Player", max_players: 10 },
    });
    const variants = { Sartharion: "drakes_2" };
    const path = tab === "overview" ? "" : `/${tab}`;
    const html = hub(`/leaderboards/Obsidian-Sanctum${path}?difficulty=10+Player&size=10&rating=peak&encounter_variants=${encodeURIComponent(JSON.stringify(variants))}`);
    expect(html).toContain('aria-label="Sartharion variants"');
    expect(html).toContain('aria-label="Sartharion Combined"');
    expect(html).toContain('aria-label="Sartharion 3 Drakes"');
    expect(html).not.toContain("Sartharion (3 Drakes)");
    const enabled = ["performances", "statistics", "ratings"].includes(tab);
    expect(vi.mocked(useRankingsLeaderboard).mock.calls.at(-1)?.[0].encounter_variants).toEqual(enabled ? variants : undefined);
    expect(vi.mocked(useRankingsStats).mock.calls.at(-1)?.[0].encounter_variants).toEqual(enabled ? variants : undefined);
    expect(vi.mocked(useRankingsKillTimes).mock.calls.at(-1)?.[3]?.encounter_variants).toEqual(enabled ? variants : undefined);
    if (!enabled) expect(html).toContain('disabled="" title="This view uses Combined.');
    if (tab === "statistics") {
      expect(vi.mocked(useRankingsClearTimes).mock.calls.at(-1)?.[2]).toBe(false);
      expect(vi.mocked(useRankingsSuccessRates).mock.calls.at(-1)?.[3]).toBe(false);
      expect(html).toContain("Full-clear time statistics are unavailable with encounter variants");
    }
  });

  it("hides the cohort selector for one raid cohort and uses it even with a stale URL choice", () => {
    const html = hub("/leaderboards/Molten-Core?difficulty=Old&size=25")
    expect(html).not.toContain('aria-label="Raid cohort"')
    expect(html).toContain("Live overview")
  })
  it("offers a cohort selector when multiple raid populations are published", () => {
    setSummary({ ...summary, selected_cohort: null, instances: [...summary.instances, {
      ...summary.instances[0], difficulty_name: "Heroic", max_players: 25,
    }] })
    const html = hub("/leaderboards/Molten-Core")
    expect(html).toContain('aria-label="Difficulty and size"')
    expect(html).toContain("Heroic · 25")
  })
  it("selects the URL's published empty-difficulty zero-size cohort, else the summary's resolved one", () => {
    setSummary({ ...summary, instances: [...summary.instances, {
      ...summary.instances[0], difficulty_name: "", max_players: 0,
    }] })
    const selected = hub("/leaderboards/Molten-Core?difficulty=&size=0")
    expect(selected).toMatch(/aria-pressed="true"[^>]*>Default</)
    // Without a URL choice the summary's resolved (busiest) cohort is selected, not an empty prompt.
    const missing = hub("/leaderboards/Molten-Core")
    expect(missing).toMatch(/aria-pressed="true"[^>]*>Normal · 40</)
  })
  it("requests the selected performance page with a stable rank offset", () => {
    vi.mocked(useRankingsLeaderboard).mockReturnValueOnce({
      data: { entries: [{
        player_name: "Paged player", player_class: "MAGE", player_spec: "Frost", realm_name: "Nordanaar",
        log_hashed_slug: "paged-log", killed_at: "2026-11-01T00:00:00Z", dps: 1234, duration_secs: 90,
        guild_id: "guild-id", guild_name: "Paged guild",
      }], total_count: 101 },
      isPending: false,
      isError: false,
    } as unknown as ReturnType<typeof useRankingsLeaderboard>)
    const html = hub("/leaderboards/Molten-Core/performances?difficulty=Normal&size=40&period=30d&page=3")
    const [params] = vi.mocked(useRankingsLeaderboard).mock.calls[0]
    expect(params).toMatchObject({ period: "30d", limit: 50, offset: 100 })
    expect(html).toContain('aria-label="Performance period"')
    expect(html).toMatch(/aria-pressed="true"[^>]*>30d</)
    expect(html).toContain(">101<")
    expect(html).toContain("Paged player")
    expect(html).toContain("Page 3 of 3")
  })

  it("requests all-role performances without a zero-size URL parameter", () => {
    setSummary({ ...summary, instances: [{ ...summary.instances[0], difficulty_name: "", max_players: 0 }],
      selected_cohort: { difficulty_name: "", max_players: 0 } })
    hub("/leaderboards/Molten-Core/performances")
    const [params, enabled] = vi.mocked(useRankingsLeaderboard).mock.calls[0]
    expect(enabled).toBe(true)
    expect(params).toMatchObject({ instance_names: "Molten Core", difficulty_names: "", exact_cohort: true, metric: "dps" })
    expect(params.period).toBeUndefined()
    expect(params.role).toBeUndefined()
    expect(params.max_players).toBe(0)
    // The preset sends its bosses, never an empty list (which ranks every encounter, Trash included).
    expect(params.encounter_names).toBeTruthy()
    expect(params.encounter_names!.split(",")).not.toContain("Trash")
  })

  it("omits Onyxia from ChromieCraft landing grids", () => {
    const onyxia = {
      ...summary.instances[0],
      instance_name: "Onyxia's Lair",
      difficulty_name: "25 Player",
      max_players: 25,
    }
    setSummary({
      ...summary,
      instances: [...summary.instances, onyxia],
      configuration: { effective_flavor: ["chromiecraft"] } as unknown as HubSummary["configuration"],
    })

    const html = hub("/leaderboards")
    expect(html).toContain("Molten Core")
    expect(html).not.toContain("Onyxia&#x27;s Lair")
  })

  it("puts the live career card first on Overview and scopes it to the selected realm", () => {
    vi.mocked(useCareerLeaderboard)
      .mockReturnValueOnce({ data: careerResponse({
        peak: careerEntry("Peak Mage", { peak: 91.2 }),
        mastery: careerEntry("Mastery Mage", { mastery: 84.5 }),
        renown: careerEntry("Renown Mage", { renown: 612 }),
      }) } as ReturnType<typeof useCareerLeaderboard>)
      .mockReturnValueOnce({ data: careerResponse({ mastery: careerEntry("Career Guild", {
        subject_id: "guild-id", player_class: "", player_spec: "", mastery: 88.8,
      }) }) } as ReturnType<typeof useCareerLeaderboard>)

    const html = hub("/leaderboards?realm_ids=realm-id")
    const career = html.indexOf("Every raid")
    const moltenCore = html.indexOf("Molten Core</h2>")

    expect(career).toBeGreaterThan(-1)
    expect(career).toBeLessThan(moltenCore)
    expect(html).toContain("Peak Mage")
    expect(html).toContain("Mastery Mage")
    expect(html).toContain("Renown Mage")
    expect(html).toContain("Career Guild")
    expect(html).toContain('href="/leaderboards/career?realm=realm-id"')
    expect(html).toContain('title="Every raid: Molten Core, Zul&#x27;Gurub"')

    const [playerTenant, playerParams, playerEnabled] = vi.mocked(useCareerLeaderboard).mock.calls[0]
    const [, guildParams, guildEnabled] = vi.mocked(useCareerLeaderboard).mock.calls[1]
    expect(playerTenant).toBeUndefined()
    expect(playerParams.toString()).toBe("limit=1&realm=realm-id")
    expect(guildParams.toString()).toBe("limit=1&subject=guilds&realm=realm-id")
    expect(playerEnabled).toBe(true)
    expect(guildEnabled).toBe(true)
  })

  it("only enables the career-card requests needed by Overview and Ratings landings", () => {
    hub("/leaderboards/ratings")
    expect(vi.mocked(useCareerLeaderboard).mock.calls.map((call) => call[2])).toEqual([true, false])

    vi.mocked(useCareerLeaderboard).mockClear()
    hub("/leaderboards/Molten-Core")
    expect(vi.mocked(useCareerLeaderboard).mock.calls.every((call) => call[2] === false)).toBe(true)

    vi.mocked(useCareerLeaderboard).mockClear()
    hub("/leaderboards/speedruns")
    expect(vi.mocked(useCareerLeaderboard).mock.calls.every((call) => call[2] === false)).toBe(true)
  })

  it("uses the Storybook landing grid with published cohorts", () => {
    const html = hub("/leaderboards")
    expect(html).toContain("Molten Core")
    expect(html).toContain("12 recorded kills")
    expect(html).toContain('href="/leaderboards/Molten-Core?difficulty=Normal&amp;size=40"')
    expect(html).toContain('href="/leaderboards/ratings"')
    expect(html).toContain('aria-label="Leaderboard section"')
    expect(html).not.toContain("Mock data for design review")
    expect(useHubSummary).toHaveBeenCalledTimes(1)
  })
})
