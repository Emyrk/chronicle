import { raceFilter } from "./raceFilter"
import { EncounterVariantChips } from "@/components/EncounterDifficulty/EncounterVariant"
import { EncounterVariantMark } from "@/components/EncounterDifficulty/EncounterVariant"
import { activeEncounterVariants, encounterVariantsEnabled, supportsEncounterVariant, highestEncounterVariant, withHighestEncounterVariants, type EncounterVariant, type EncounterVariants } from "@/components/EncounterDifficulty/encounterVariant"
import { difficultyChipClassName } from "@/components/EncounterDifficulty/encounterDifficulty"
import { landingRealmError, useLandingHighlights } from "./Hub/landingHighlights"
import { useCallback, useState, type ReactNode } from "react"
import { LeaderboardMaintenanceNotice } from "./LeaderboardMaintenanceNotice"
import { cn } from "@/lib/utils"
import { useQuery } from "@tanstack/react-query"
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom"
import type { SpeedrunLeaderboardEntry } from "@/api/typesGenerated"
import { useCareerLeaderboard } from "@/api/career"
import { useRankingsKillTimeLeaderboard, useRankingsKillTimesByBoss, useRankingsLeaderboard, useRankingsStats, useRankingsClearTimes, useRankingsKillTimes, useRankingsSuccessRates, useParseScoreSpreads, useTimeParseSpreads } from "@/api/rankingsQueries"
import { useHubSummary, type HubSummary } from "./Hub/hubSummaryAdapter"
import { cohortLabel } from "./Hub/cohortLabel"
import { AdRailStack } from "@/components/Ads/AdRailStack"
import { MobileBottomAd } from "@/components/Ads/MobileBottomAd"
import { CareerCard, HubLoadError, LeaderboardsHubApp, type CareerCardLeaders } from "./Hub/HubLanding"
import { LeaderboardHub, Overview, SkeletonRows, type HubLiveTabContext } from "./Hub/LeaderboardHub"
import { LiveHubOverview } from "./Hub/LiveHubOverview"
import { LiveHubRatings } from "./Hub/LiveHubRatings"
import { BoardSkeleton, MetricTabs } from "./Ratings/RatingLeaderboard"
import { RulesetInstanceView } from "./RulesetInstanceView"
import { PerformancesTab } from "./Hub/PerformancesTab"
import { SpeedrunsTab, type RunsBoard } from "./Hub/SpeedrunsTab"
import { useSupporterTier } from "@/hooks/useSupporterTier"
import { StatisticsTab, type LiveStatisticsData } from "./Hub/StatisticsTab"
import { ParsingTab, type LiveParsingData } from "./Hub/ParsingTab"
import { FULL_CLEAR, defaultSpeedrunsView, type EncounterSelection, type SpeedrunsView } from "./Hub/encounterSelection"
import { liveHubBosses, liveHubPreset } from "./Hub/liveBosses"
import type { RatingScope } from "./Ratings/ratingBoards.fixtures"
import { type HubFilterChange, hubClassScope, hubFilterParams, hubEncounterVariants, hubEncounterVariantParams, hubInstanceParams, hubParams, hubPath, hubPerformancePeriod, hubPerformancePeriodParams, hubRatingParams, hubRatingView, hubSubject, hubSubjectParams, hubTab, v2Selection, type PerformancePeriod } from "./v2Selection"
import type { RatingView } from "./Ratings/ratingThemes"
import type { HubSubject } from "./Hub/hub.fixtures"
import { legacyLeaderboardsTarget } from "./leaderboardsState"
import { useSiteConfig, useSupportedInstances } from "@/api/queries"
import { useRenownAwards } from "./renownConfig"

const ALL_REALMS = "All realms"
const LEADERBOARD_PAGE_SIZE = 50

/** The Storybook Hub is the page. Only its data source differs in production. */
export function LeaderboardsLiveHub() {
  const [params, setParams] = useSearchParams()
  const { segment, instance: pathInstance, tab: pathTab } = useParams()
  const navigate = useNavigate()
  const { data: siteConfig } = useSiteConfig()
  const rootRatingsDisabled = siteConfig?.tenant == null && siteConfig?.root_tenant_ratings_disabled === true
  const { data: supportedInstances } = useSupportedInstances({ enabled: siteConfig !== undefined && !rootRatingsDisabled })
  const renownAwards = useRenownAwards()
  const { tab, instance, realmIDs, encounters } = v2Selection(params, { segment, instance: pathInstance, tab: pathTab })
  const ratingView = hubRatingView(params)
  const subject = hubSubject(params)
  const requestedSize = params.get("size")
  const parsedSize = requestedSize === null ? NaN : Number(requestedSize)
  const requestedCohort = params.has("difficulty") && Number.isInteger(parsedSize) && parsedSize >= 0 && parsedSize <= 32767
    ? { difficulty: params.get("difficulty")!, maxPlayers: parsedSize } : undefined
  // The page's summary is instance metadata (cohorts, realms, roster); it does not depend on the
  // selected bosses, so picking a boss never reloads the page. Content fetches its own selection.
  const summary = useHubSummary({ instanceName: instance ?? undefined, tab: instance ? undefined : tab, realmIDs, performance: "dps",
    cohort: requestedCohort, metadataOnly: !!instance }, siteConfig !== undefined && !rootRatingsDisabled)
  const available = summary.data?.realms ?? []
  const highlightsSelectionError = summary.data ? landingRealmError(realmIDs, available) : undefined
  const highlights = useLandingHighlights(siteConfig?.tenant?.id, realmIDs[0],
    !instance && !!summary.data && !summary.isPlaceholderData && !highlightsSelectionError && !rootRatingsDisabled && tab !== "rulesets")
  const highlightsScopeError = highlightsSelectionError ?? (highlights.data?.status === "unsupported_scope" ? "Choose All realms or one realm to view highlights" : undefined)
  const activeRealm = realmIDs.length === 1 ? available.find((row) => row.id === realmIDs[0]) : undefined
  const showCareerCard = !instance && (tab === "overview" || tab === "ratings")
  const careerQueryEnabled = showCareerCard && !!summary.data && !summary.isPlaceholderData
    && !highlightsSelectionError && siteConfig !== undefined && !rootRatingsDisabled
  const playerCareerParams = new URLSearchParams({ limit: "1" })
  const guildCareerParams = new URLSearchParams({ limit: "1", subject: "guilds" })
  if (activeRealm) {
    playerCareerParams.set("realm", activeRealm.id)
    guildCareerParams.set("realm", activeRealm.id)
  }
  const playerCareer = useCareerLeaderboard(siteConfig?.tenant?.id, playerCareerParams, careerQueryEnabled)
  const guildCareer = useCareerLeaderboard(siteConfig?.tenant?.id, guildCareerParams, careerQueryEnabled && tab === "overview")
  const careerLeadersCandidate: CareerCardLeaders = {
    peak: playerCareer.data?.peak.entries[0],
    mastery: playerCareer.data?.mastery.entries[0],
    renown: playerCareer.data?.renown.entries[0],
    guild: guildCareer.data?.mastery.entries[0],
  }
  const careerLeaders = Object.values(careerLeadersCandidate).some(Boolean) ? careerLeadersCandidate : undefined
  const careerRaids = [...new Set((playerCareer.data?.raid_options ?? guildCareer.data?.raid_options ?? [])
    .filter((raid) => raid.include_average)
    .map((raid) => raid.instance_name))]
  const careerHref = activeRealm ? `/leaderboards/career?${new URLSearchParams({ realm: activeRealm.id })}` : "/leaderboards/career"
  const selectedRealmIDs = activeRealm ? [activeRealm.id] : realmIDs.length > 1 ? realmIDs : []
  const realm = !instance && highlightsSelectionError ? "Select a realm" : activeRealm?.name ?? ALL_REALMS
  const names = [...new Set((summary.data?.instances ?? []).map((row) => row.instance_name))]
  // ChromieCraft intentionally disables Onyxia rankings. Do not let the shared
  // Wrath Renown configuration surface it as an otherwise empty landing card.
  const landingInstances = summary.data?.instances.filter((row) =>
    !(row.instance_name === "Onyxia's Lair"
      && summary.data?.configuration?.effective_flavor.includes("chromiecraft"))) ?? []
  const choose = (key: "realm_ids" | "encounters", value?: string) => setParams(hubParams(params, key, value))
  const tabParams = (next: ReturnType<typeof v2Selection>["tab"]) => {
    const updated = new URLSearchParams(params)
    // Trash is a Performances encounter only.
    if (next !== "performances" && encounters.includes("Trash")) {
      const rest = encounters.filter((name) => name !== "Trash")
      if (rest.length) updated.set("encounters", rest.join(","))
      else updated.delete("encounters")
      updated.delete("encounter")
    }
    return updated
  }
  const tabHref = (next: ReturnType<typeof v2Selection>["tab"]) => hubPath(next, tabParams(next), instance)
  const instanceHref = (next: string, cohort?: { difficulty: string; maxPlayers: number }) => {
    const updated = instance === next ? new URLSearchParams(params) : hubInstanceParams(params)
    if (cohort) {
      updated.set("difficulty", cohort.difficulty)
      updated.set("size", String(cohort.maxPlayers))
    }
    return hubPath(tab, updated, next)
  }
  const allInstancesHref = hubPath(tab, hubInstanceParams(params))
  const chooseInstance = (next?: string) => navigate(next ? instanceHref(next) : allInstancesHref)
  // Each tab is its own path; the query (bosses, realm, cohort, ratings board) carries over.
  const chooseTab = (next: ReturnType<typeof v2Selection>["tab"]) => navigate(tabHref(next))
  const chooseRatingView = (view: RatingView) => navigate(hubPath(tab, hubRatingParams(params, view), instance), { replace: true })
  const chooseSubject = (next: HubSubject) => navigate(hubPath(tab, hubSubjectParams(params, next), instance), { replace: true })
  const openRatings = (view: RatingView) => navigate(hubPath("ratings", hubRatingParams(params, view), instance))
  const openGuildRatings = (view: RatingView) => navigate(hubPath("ratings", hubRatingParams(hubSubjectParams(params, "guilds"), view), instance))
  if (params.get("tab") === "speedrun" || params.get("tab") === "leaderboard") return <Navigate to={legacyLeaderboardsTarget(params)} replace />
  // Older links put the instance and/or tab in the query. Rewrite both into path segments.
  if (params.has("instance") || params.has("tab")) {
    return <Navigate to={hubPath(hubTab(params.get("tab")) ?? tab, params, params.get("instance") ?? instance)} replace />
  }
  if (pathTab !== undefined && (hubTab(pathTab) === undefined || pathTab === "overview")) return <Navigate to={hubPath("overview", params, instance)} replace />
  // Normalize against static supported cohorts, not summary data that may still be loading.
  // Redirect before rendering content so a rejected URL cannot silently claim an exact cohort.
  const canonicalVariants = hubEncounterVariantParams(params, hubEncounterVariants(params, instance))
  if (params.getAll("encounter_variants").length > 1 || params.get("encounter_variants") !== canonicalVariants.get("encounter_variants")) {
    return <Navigate to={hubPath(tab, canonicalVariants, instance)} replace />
  }
  if (rootRatingsDisabled) return <p className="p-8 text-center text-muted-foreground">Visit a specific server to see ratings</p>
  // Only the first load (nothing on screen yet) fails the page: the hub keeps its frame, empty,
  // with the error where the boards would be.
  const failed = !summary.data && summary.isError
  const loadError = failed ? <HubLoadError onRetry={() => void summary.refetch()} retrying={summary.isFetching} /> : undefined
  // Until then the page renders its frame with skeleton rows. A new request (another instance,
  // cohort, or realm) keeps the last summary as placeholder data; that is loading too, not this
  // page's (empty) boards.
  const loading = !summary.data && !failed
  const stale = !loading && summary.isPlaceholderData
  // The ad rail only shows from 2xl; below that its empty wrapper must not cost a gap of width.
  return <div className="flex min-w-0 2xl:gap-6">
    <div className="min-w-0 flex-1">
      <LeaderboardMaintenanceNotice tenantID={siteConfig?.tenant?.id} />
      <LeaderboardsHubApp instance={instance ?? undefined} onInstance={chooseInstance}
        instanceHref={instanceHref} tabHref={tabHref} allInstancesHref={allInstancesHref}
        tab={tab} onTab={chooseTab} realm={realm} onRealm={(name) => choose("realm_ids", available.find((row) => row.name === name)?.id)}
        realms={[ALL_REALMS, ...available.map((row) => row.name)]} instances={landingInstances} supportedInstances={supportedInstances} renownAwards={renownAwards} landingPreviews={highlightsScopeError ? [] : highlights.data?.landing_previews}
        landingSnapshots={highlightsScopeError || highlights.isError && !highlights.data ? undefined : highlights.data?.snapshots ?? []}
        landingBlocked={!!highlightsScopeError || !highlights.data}
        landingNotice={highlightsScopeError ? <p role="status">{highlightsScopeError}</p>
          : highlights.isError ? <HubLoadError title="Highlights could not be refreshed" message={highlights.data ? "Showing the last loaded highlights. Their update times are shown on each card." : "Highlights could not be loaded. This does not mean there are no qualifying entries."} onRetry={() => void highlights.refetch()} retrying={highlights.isFetching} />
          : highlights.isFetching && !highlights.data ? <p role="status">Loading highlights…</p> : undefined}
        loading={loading || stale} error={loadError}
        leadCard={showCareerCard ? (currentTab) => <CareerCard to={careerHref} tab={currentTab} leaders={careerLeaders} raids={careerRaids} /> : undefined}
        onOpenCohort={(name, cohort) => navigate(instanceHref(name, cohort))}
        renderInstance={(name) => !summary.data ? <LoadingInstanceHub error={loadError} instanceName={name} tab={tab} onTab={chooseTab} tabHref={tabHref}
          allInstancesHref={allInstancesHref} realm={realm} onInstance={() => chooseInstance()} ratingView={ratingView} onRatingView={chooseRatingView} onOpenRatings={openRatings}
          subject={subject} onSubject={chooseSubject} onOpenGuildRatings={openGuildRatings} /> : <LiveInstanceHub instanceName={name} names={names} summary={summary.data!} stale={stale} realm={realm}
          realmIDs={selectedRealmIDs} encounters={encounters} tab={tab} tabHref={tabHref} allInstancesHref={allInstancesHref}
          onInstance={chooseInstance} onTab={chooseTab} ratingView={ratingView} onRatingView={chooseRatingView} onOpenRatings={openRatings}
          subject={subject} onSubject={chooseSubject} onOpenGuildRatings={openGuildRatings}
          onRealm={(name) => choose("realm_ids", available.find((row) => row.name === name)?.id)}
          difficulty={params.get("difficulty")} size={params.get("size")}
          onCohort={(difficulty, size) => { const next = new URLSearchParams(params); next.delete("page"); if (size) { next.set("difficulty", difficulty); next.set("size", size) } else { next.delete("difficulty"); next.delete("size") } setParams(next) }}
          onEncounters={(names) => choose("encounters", names.join(",") || undefined)} />} />
    </div>
    <AdRailStack primaryPlacement="leaderboards-right-rail" secondaryPlacement="leaderboards-right-rail-lower" />
    <MobileBottomAd placement="rankings-mobile-bottom" />
  </div>
}

/** The instance page's frame while its summary loads: every summary card shows its skeleton rows.
 * With an error (the first load failed) the frame stays and the content is that error. */
function LoadingInstanceHub({ instanceName, tab, onTab, tabHref, allInstancesHref, realm, onInstance, ratingView, onRatingView, onOpenRatings, subject, onSubject, onOpenGuildRatings, error }: {
  instanceName: string; tab: ReturnType<typeof v2Selection>["tab"]; onTab: (tab: ReturnType<typeof v2Selection>["tab"]) => void
  tabHref: (tab: ReturnType<typeof v2Selection>["tab"]) => string; allInstancesHref: string
  realm: string; onInstance: () => void; ratingView: RatingView; onRatingView: (view: RatingView) => void
  onOpenRatings: (view: RatingView) => void; subject: HubSubject; onSubject: (subject: HubSubject) => void
  onOpenGuildRatings: (view: RatingView) => void; error?: ReactNode
}) {
  const live = {
    bosses: [], realms: [realm], specsFor: () => [], subSpecsFor: () => [],
    renderOverview: (context: HubLiveTabContext) => error ?? <LoadingContent context={context} overview />,
    renderTab: (context: HubLiveTabContext) => error ?? <LoadingContent context={context} />,
  }
  return <LeaderboardHub live={live} instanceName={instanceName} onAllInstances={onInstance} allInstancesHref={allInstancesHref}
    tab={tab} onTab={onTab} tabHref={tabHref} realm={realm} onRealm={() => {}}
    ratingView={ratingView} onRatingView={onRatingView} onOpenRatings={onOpenRatings}
    subject={subject} onSubject={onSubject} onOpenGuildRatings={onOpenGuildRatings} />
}

/** A tab's or the Overview's skeleton rows while the page summary loads. */
function LoadingContent({ context, overview = false }: { context: HubLiveTabContext; overview?: boolean }) {
  if (overview) return <Overview {...context.overview} data={{ pending: true }} instanceName={context.instanceName}
    scope={context.scope} role={context.role} subject={context.subject} onScope={context.onScope} onTab={context.onTab}
    onRatings={context.onRatings} onStatistics={context.onStatistics} onRole={context.onRole} />
  return context.tab === "ratings" ? <BoardSkeleton /> : <div className="overflow-hidden rounded-xl border bg-card"><SkeletonRows rows={10} /></div>
}

function LiveInstanceHub({ instanceName, names, summary, stale, realm, realmIDs, encounters, tab, tabHref, allInstancesHref, difficulty, size, onInstance, onTab, ratingView, onRatingView, onOpenRatings, subject, onSubject, onOpenGuildRatings, onRealm, onCohort, onEncounters }: {
  instanceName: string; names: string[]; summary: HubSummary; stale: boolean; realm: string; realmIDs: string[]; encounters: readonly string[]
  tab: ReturnType<typeof v2Selection>["tab"]; tabHref: (tab: ReturnType<typeof v2Selection>["tab"]) => string; allInstancesHref: string
  difficulty: string | null; size: string | null
  onInstance: (name?: string) => void; onTab: (tab: ReturnType<typeof v2Selection>["tab"]) => void
  ratingView: RatingView; onRatingView: (view: RatingView) => void; onOpenRatings: (view: RatingView) => void
  subject: HubSubject; onSubject: (subject: HubSubject) => void; onOpenGuildRatings: (view: RatingView) => void
  onRealm: (name: string) => void; onCohort: (difficulty: string, size: string) => void; onEncounters: (bosses: readonly string[]) => void
}) {
  const raids = summary.instances.filter((row) => row.instance_name === instanceName)
  // The summary resolves the URL's cohort, or the busiest one when none (or a stale one) is given.
  const resolved = summary.selected_cohort
  const cohort = (size !== null && difficulty !== null
    ? raids.find((row) => row.difficulty_name === difficulty && String(row.max_players) === size)
    : undefined) ?? raids.find((row) => row.difficulty_name === resolved?.difficulty_name && row.max_players === resolved?.max_players)
  const realmName = realm === ALL_REALMS ? undefined : realm
  const recordedBosses = summary.encounters.map((row) => row.encounter_name)
  const progressionBosses = new Set(summary.progression_bosses ?? [])
  const rankingSets = summary.ranking_encounter_sets ?? []
  const presetBosses = liveHubPreset(recordedBosses, progressionBosses, rankingSets)
  const bosses = liveHubBosses(recordedBosses, progressionBosses, rankingSets, tab === "performances")
  // Stale names (another instance, a removed boss) drop out; nothing left is the preset.
  const chosen = bosses.filter((name) => encounters.includes(name))
  const selection: EncounterSelection = chosen.length ? { kind: "bosses", bosses: chosen } : FULL_CLEAR
  const [variantParams, setVariantParams] = useSearchParams()
  const variantsEnabled = encounterVariantsEnabled(tab, ratingView)
  const disabledReason = variantsEnabled ? undefined : "This view uses Combined. Variant choices are retained for Ratings, Performances, and Statistics."
  const encounterVariants = hubEncounterVariants(variantParams, instanceName)
  const selectVariant = (boss: string, variant?: EncounterVariant) => {
    if (!variantsEnabled) return
    setVariantParams(previous => {
      const variants = hubEncounterVariants(previous, instanceName)
      if (variant) variants[boss] = variant
      else delete variants[boss]
      return hubEncounterVariantParams(previous, variants)
    })
  }
  const hardBosses = (chosen.length ? chosen : presetBosses).filter(boss => supportsEncounterVariant(instanceName, boss))
  const hardMode = hardBosses.length > 0 && hardBosses.every(boss => encounterVariants?.[boss] === highestEncounterVariant(instanceName, boss))
  const { data: config } = useSiteConfig()
  const live = {
    races: raceFilter(variantParams, config?.dataset_flavor),
    raceDisabled: subject !== "characters" ? "Guild ratings don't split by race. Switch to Characters to filter by race."
      : tab !== "ratings" ? "Race filters the Ratings tab only." : undefined,
    classScope: hubClassScope(variantParams),
    role: variantParams.get("role") === "healing" ? "healing" as const : "dps" as const,
    onFilters: (scope: RatingScope, change: HubFilterChange) =>
      setVariantParams(previous => hubFilterParams(previous, scope, change)),
    encounterSidebarExtras: bosses.some(boss => supportsEncounterVariant(instanceName, boss)) ? {
      actions: <button type="button" aria-label="Hard mode" aria-pressed={hardMode} disabled={!variantsEnabled}
        title={disabledReason ?? "Use the highest supported tier for selected bosses. Unclassified bosses stay Combined."}
        className={cn(difficultyChipClassName("hard"), "h-5 cursor-pointer px-2 text-xs disabled:cursor-not-allowed disabled:opacity-25 disabled:grayscale", hardMode ? "ring-2" : "opacity-70 hover:opacity-100")}
        onClick={() => {
          if (!variantsEnabled) return
          setVariantParams(previous => hubEncounterVariantParams(previous,
            withHighestEncounterVariants(instanceName, hardBosses, hubEncounterVariants(previous, instanceName), hardMode)))
        }}>Hard mode</button>,
      afterBoss: (boss: string) => supportsEncounterVariant(instanceName, boss)
        ? <EncounterVariantChips boss={boss} active={encounterVariants?.[boss]} disabledReason={disabledReason} onSelect={variant => selectVariant(boss, variant)} /> : null,
    } : undefined,
    selection,
    onSelection: (next: EncounterSelection) => onEncounters(next.kind === "bosses" ? next.bosses : []),
    bosses,
    presetBosses,
    optionalBosses: new Set<string>(),
    realms: [ALL_REALMS, ...summary.realms.map((row) => row.name)],
    specsFor: (cls: string, role: "dps" | "healing") => summary.cohorts ? [...new Set(summary.cohorts.filter(row => row.player_class === cls && row.metric === (role === "healing" ? "hps" : "dps")).map(row => row.player_spec))] : summary.filters?.find((row) => row.player_class === cls)?.specs.map((row) => row.spec) ?? [],
    subSpecsFor: (cls: string, spec: string) => summary.filters?.find((row) => row.player_class === cls)?.specs.find((row) => row.spec === spec)?.sub_specs.filter(Boolean) as string[] ?? [],
    // Difficulty and size: one button per published combination, shown when there is a choice.
    cohort: cohort ? { difficultyName: cohort.difficulty_name, maxPlayers: cohort.max_players } : undefined,
    cohortPicker: raids.length > 1 ? <div role="group" aria-label="Difficulty and size" className="flex rounded-md border bg-background/60 p-0.5 text-xs">
      {raids.map((row) => {
        const current = cohort?.difficulty_name === row.difficulty_name && cohort?.max_players === row.max_players
        return <button key={`${row.difficulty_name}|${row.max_players}`} type="button" aria-pressed={current}
          onClick={() => onCohort(row.difficulty_name, String(row.max_players))}
          className={cn("cursor-pointer rounded px-2.5 py-1.5 font-medium transition-colors", current ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}>
          {cohortLabel(row)}
        </button>
      })}
    </div> : undefined,
    renderOverview: (context: HubLiveTabContext) => <LiveHubContent context={context} summary={summary} stale={stale} realmName={realmName} realmIDs={realmIDs} cohort={cohort} bosses={bosses} overview />,
    renderTab: (context: HubLiveTabContext) => <LiveHubContent context={context} summary={summary} stale={stale} realmName={realmName} realmIDs={realmIDs} cohort={cohort} bosses={bosses} encounterVariants={variantsEnabled ? activeEncounterVariants(instanceName, chosen.length ? chosen : presetBosses, encounterVariants) : undefined} />,
  }
  return <LeaderboardHub live={live} instanceName={instanceName} instances={names} onAllInstances={() => onInstance()} allInstancesHref={allInstancesHref}
    onSwitchInstance={(next) => onInstance(next)} tab={tab} onTab={onTab} tabHref={tabHref} realm={realm} onRealm={onRealm}
    ratingView={ratingView} onRatingView={onRatingView} onOpenRatings={onOpenRatings}
    subject={subject} onSubject={onSubject} onOpenGuildRatings={onOpenGuildRatings}
    initialBosses={chosen.length ? chosen : undefined} />
}

function LiveHubContent({ context, summary, stale = false, realmName, realmIDs, cohort, bosses, overview = false, encounterVariants }: {
  encounterVariants?: EncounterVariants
  context: HubLiveTabContext; summary: HubSummary; stale?: boolean; realmName?: string; realmIDs: readonly string[]
  cohort?: { difficulty_name: string; max_players: number }; bosses: readonly string[]; overview?: boolean
}) {
  const { instanceName, scope, role, subject, selection, onTab } = context
  const [params, setParams] = useSearchParams()
  const rawPage = Number(params.get("page"))
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1
  const setPage = useCallback((page: number) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous)
      if (page <= 1) next.delete("page")
      else next.set("page", String(page))
      return next
    })
  }, [setParams])
  const performancePeriod = hubPerformancePeriod(params)
  const setPerformancePeriod = useCallback((period: PerformancePeriod) => {
    setParams((previous) => hubPerformancePeriodParams(previous, period))
  }, [setParams])
  const raids = summary.instances.filter((row) => row.instance_name === instanceName)
  const chosen = cohort && raids.some((row) => row.difficulty_name === cohort.difficulty_name && row.max_players === cohort.max_players) ? cohort : undefined
  // Hand-picked bosses (empty: the preset, i.e. whole-raid boards). One boss still has its own views.
  const picked = selection.kind === "bosses" ? selection.bosses : []
  const boss = picked.length === 1 ? picked[0] : undefined
  // The preset sends its bosses explicitly, as /leaderboards does: no list would rank every
  // encounter, Trash included.
  const pickedNames = (picked.length ? picked : bosses.filter((name) => name !== "Trash")).join(",") || undefined
  const activeVariants = !overview && encounterVariantsEnabled(context.tab, context.ratingView) ? activeEncounterVariants(instanceName, pickedNames?.split(",") ?? [], encounterVariants) : undefined
  const variantScope = { encounter_names: pickedNames, difficulty_names: chosen?.difficulty_name, max_players: chosen?.max_players, exact_cohort: !!chosen, realm_names: realmName, encounter_variants: activeVariants }
  const exact = !!chosen
  // Preserve zero-size cohorts explicitly; exact_cohort distinguishes them from an unfiltered board.
  const performance = useRankingsLeaderboard({ encounter_variants: activeVariants, instance_names: instanceName, encounter_names: pickedNames,
    difficulty_names: chosen?.difficulty_name, max_players: chosen?.max_players, exact_cohort: !!chosen, class: scope.cls, spec: scope.spec, sub_spec: scope.subSpec,
    metric: role === "healing" ? "hps" : "dps", realm_names: realmName, period: performancePeriod === "all" ? undefined : performancePeriod,
    limit: LEADERBOARD_PAGE_SIZE, offset: (page - 1) * LEADERBOARD_PAGE_SIZE,
  }, !overview && context.tab === "performances" && exact && realmIDs.length <= 1 && subject === "characters")
  // Speedruns shows one board at a time; only that board is fetched. Reset with the selection.
  // Every run, beyond each guild's best, is a Revered perk; assume access while the session loads.
  const supporter = useSupporterTier()
  const allRunsLocked = !supporter.isLoading && !supporter.atLeast("revered")
  const [runsBoardState, setRunsBoard] = useState<RunsBoard>("guild")
  const runsBoard: RunsBoard = allRunsLocked ? "guild" : runsBoardState
  const [speedViewState, setSpeedView] = useState<{ key: string; view: SpeedrunsView }>()
  const selectionKey = picked.join(",")
  const speedView = speedViewState?.key === selectionKey ? speedViewState.view : defaultSpeedrunsView(selection)
  const killBosses = picked.length ? picked : bosses
  const singleKillBoss = killBosses.length === 1 ? killBosses[0] : undefined
  const singleKills = useRankingsKillTimeLeaderboard({
    instance_name: instanceName,
    encounter_name: singleKillBoss,
    difficulty_name: chosen?.difficulty_name,
    max_players: chosen?.max_players,
    limit: LEADERBOARD_PAGE_SIZE,
    offset: (page - 1) * LEADERBOARD_PAGE_SIZE,
    board: runsBoard,
  }, !overview && context.tab === "speedruns" && speedView === "kills" && !!singleKillBoss)
  const multiKills = useRankingsKillTimesByBoss(instanceName, killBosses, 3,
    !overview && context.tab === "speedruns" && speedView === "kills" && killBosses.length > 1)
  const kills = singleKillBoss ? singleKills : multiKills
  const speed = useQuery<SpeedrunLeaderboardEntry[]>({
    queryKey: ["hub-live-speedruns", instanceName, realmName, chosen?.difficulty_name, chosen?.max_players, runsBoard, page],
    queryFn: async () => {
      // One lookahead row enables Next without a separate count query.
      const query = new URLSearchParams({ instance_name: instanceName, difficulty_name: chosen!.difficulty_name,
        instance_max_players: String(chosen!.max_players), timing: "full", board: runsBoard,
        limit: String(LEADERBOARD_PAGE_SIZE + 1), offset: String((page - 1) * LEADERBOARD_PAGE_SIZE) })
      if (realmName) query.append("realm_name", realmName)
      const response = await fetch(`/api/v1/rankings/speedrun?${query}`)
      if (!response.ok) throw new Error(`Speedruns request failed (${response.status})`)
      return response.json() as Promise<SpeedrunLeaderboardEntry[]>
    },
    enabled: !overview && context.tab === "speedruns" && speedView === "clear" && exact && realmIDs.length <= 1,
    staleTime: 5 * 60 * 1000,
  })
  const stats = useRankingsStats({ encounter_variants: activeVariants, instance_names: instanceName, encounter_names: pickedNames, difficulty_names: chosen?.difficulty_name,
    max_players: chosen?.max_players, exact_cohort: !!chosen, realm_names: realmName, metric: role === "healing" ? "hps" : "dps" },
    !overview && context.tab === "statistics" && exact)
  const clearTimes = useRankingsClearTimes(instanceName, undefined, !overview && context.tab === "statistics" && !realmName && exact && !activeVariants)
  const killTimes = useRankingsKillTimes(instanceName, undefined, !overview && context.tab === "statistics" && realmIDs.length <= 1 && exact, variantScope)
  const successRates = useRankingsSuccessRates(instanceName, undefined,
    chosen ? { difficulty_names: chosen.difficulty_name, max_players: chosen.max_players, exact_cohort: true } : undefined,
    !overview && context.tab === "statistics" && !realmName && exact && !activeVariants)
  const parseSpreads = useParseScoreSpreads({ metric: role === "healing" ? "hps" : "dps",
    encounterNames: picked.length ? picked : bosses, playerClass: scope.cls, playerSpec: scope.spec },
    !overview && context.tab === "parsing" && !!chosen && !realmName)
  const timeSpreads = useTimeParseSpreads(instanceName, !overview && context.tab === "parsing" && !!chosen && !realmName)
  const queryState = <T,>(query: { data?: T; isPending: boolean; isError: boolean }) => query.isError ? { status: "error" as const } : query.isPending ? { status: "loading" as const } : { status: "ready" as const, data: query.data! }
  // The summary belongs to the previous request; its boards would read as empty ones.
  if (stale) return <LoadingContent context={context} overview={overview} />
  if (!overview && realmIDs.length > 1) return <p role="status" className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">Choose one realm or All realms in the Hub selector. This view cannot apply multiple realms.</p>
  if (overview) return <LiveHubOverview context={context} summary={summary} realmName={realmName} realmIDs={realmIDs} bosses={bosses} />
  const shownVariants = context.ratingView !== "overview" && encounterVariants ? Object.entries(encounterVariants).filter(([name]) => picked.length === 0 || picked.includes(name)) : []
  if (context.tab === "ratings") return <LiveHubRatings encounterVariants={encounterVariants} summary={summary} instanceName={instanceName} bosses={bosses.filter((name) => name !== "Trash")}
    selected={picked.filter((name) => name !== "Trash")} scope={scope} onScope={context.onScope} view={context.ratingView} onView={context.onView}
    period={context.period} subject={subject === "guilds" ? "guild" : "player"} realmIDs={realmIDs} role={role}
    cohort={chosen ? { difficulty: chosen.difficulty_name, maxPlayers: chosen.max_players } : undefined}
    where={boss ?? (picked.length > 1 ? `${picked.length} bosses` : instanceName)}
    titleBadge={shownVariants.length ? shownVariants.map(([name, variant]) => <span key={name} className="inline-flex shrink-0 items-center gap-1 text-sm text-muted-foreground">{name !== boss && name}<EncounterVariantMark variant={variant} /></span>) : undefined}
    toolbar={<div className="flex min-w-0 max-w-full flex-wrap items-center gap-2"><MetricTabs view={context.ratingView} onView={context.onView} /><span className="absolute top-3 right-4 text-xs text-muted-foreground sm:static sm:px-2">All-time</span></div>} />
  if (context.tab === "rulesets") return <RulesetInstanceView instanceName={instanceName} embedded />
  if (context.tab === "performances") return !exact ? <CohortPrompt raids={raids} /> :
    <PerformancesTab instanceName={instanceName} scope={scope} role={role} subject={subject} bosses={picked}
      where={boss ?? (picked.length > 1 ? `${picked.length} bosses` : instanceName)} onSpeedruns={() => onTab("speedruns")}
      period={performancePeriod} onPeriod={setPerformancePeriod} page={page} pageSize={LEADERBOARD_PAGE_SIZE} onPage={setPage}
      live={{ response: performance.data, loading: performance.isPending, error: performance.isError ? performance.error : null }} />
  if (context.tab === "speedruns") return !exact ? <CohortPrompt raids={raids} /> :
    <SpeedrunsTab instanceName={instanceName} bosses={bosses} selection={selection}
      runsBoard={runsBoard} allRunsLocked={allRunsLocked} onRunsBoard={(next) => { setRunsBoard(next); setPage(1) }}
      view={speedView} onView={(view) => { setSpeedView({ key: selectionKey, view }); setPage(1) }}
      clearPage={page} clearPageSize={LEADERBOARD_PAGE_SIZE} onClearPage={setPage}
      killPage={page} killPageSize={LEADERBOARD_PAGE_SIZE} onKillPage={setPage}
      live={{
        clears: { entries: speed.data?.slice(0, LEADERBOARD_PAGE_SIZE), hasNextPage: (speed.data?.length ?? 0) > LEADERBOARD_PAGE_SIZE, loading: speed.isPending, error: speed.isError ? speed.error : null },
        kills: { entries: kills.data?.entries, totalCount: kills.data?.total_count, loading: kills.isPending, error: kills.isError ? kills.error : null },
      }} />
  if (context.tab === "statistics") {
    const live: LiveStatisticsData = {
      specs: chosen ? queryState(stats) : undefined,
      clearTimes: !activeVariants && chosen && !realmName && raids.length === 1 ? queryState(clearTimes) : undefined,
      killTimes: chosen ? queryState(killTimes) : undefined,
      successRates: !activeVariants && chosen && !realmName ? queryState(successRates) : undefined,
      successUnavailable: activeVariants ? "Success-rate statistics require variant classification for unsuccessful attempts. Select Combined to view success rates and attempt counts." : undefined,
    }
    return <>{activeVariants && <p role="note" className="mb-3 text-sm text-muted-foreground">Full-clear time statistics are unavailable with encounter variants. Select Combined to view full clears.</p>}<StatisticsTab instanceName={instanceName} bosses={bosses} optional={new Set()}
      selection={selection} view={context.statisticsView} onView={context.onStatisticsView} scope={scope} role={role} onScope={context.onScope} live={live} /></>
  }
  if (context.tab === "parsing") {
    const live: LiveParsingData = {
      difficulty: chosen ? { key: `${chosen.difficulty_name}|${chosen.max_players}`, difficultyName: chosen.difficulty_name, maxPlayers: chosen.max_players, sampleSize: 0 } : undefined,
      spreads: chosen && !realmName ? parseSpreads.data?.available === false ? { status: "error" } : queryState({ ...parseSpreads, data: parseSpreads.data?.spreads }) : undefined,
      times: chosen && !realmName ? queryState({ ...timeSpreads, data: timeSpreads.data?.spreads }) : undefined,
    }
    return <ParsingTab instanceName={instanceName} allBosses={bosses} selection={selection}
      scope={scope} role={role} subject={subject} onBoss={(name) => context.setSelection({ kind: "bosses", bosses: [name] })}
      onClear={() => context.setSelection(FULL_CLEAR)} onScope={context.onScope} live={live} />
  }
  return <p className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">This Hub board does not have a live adapter yet.</p>
}

function CohortPrompt({ raids }: { raids: readonly { difficulty_name: string; max_players: number }[] }) {
  return <p className="rounded-xl border bg-card p-8 text-sm text-muted-foreground">{raids.length ? "Choose a published raid difficulty and size to view this board." : "No published raid cohort for this instance."}</p>
}
