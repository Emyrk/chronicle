import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import type { ArmoryLootItem, ArmoryPlayer } from "@/api/typesGenerated";
import {
  useArmoryGearHistory,
  useArmoryLoot,
  useSupportedInstanceBossCounts,
  useSupportedInstanceProgressionBosses,
} from "@/api/queries";
import { useCharacterEncounters, useCharacterParses } from "@/api/rankingsQueries";
import {
  averageScoreByInstance,
  bestScoreByInstance,
  filterParsesBySpec,
  summarizeProgress,
  summarizeRaids,
} from "../parseAggregation";
import {
  DEFAULT_PERFORMANCE_COMPARISON_STATE,
  serializePerformanceComparisonState,
} from "./performanceComparisonState";
import type { CareerRatings } from "./useCareerRatings";
import { defaultMetric, type ParseMetric } from "./util";
import { cohortKey } from "./careerRatingsModel";
import { ratingsExplainerHref } from "@/pages/Ratings/ratingsLink";
import { useRecentActivity } from "./useRecentActivity";
import { TalentsCard } from "./TalentsCard";
import { GearStripCard } from "./GearStripCard";
import { RaidCalendarCard } from "./RaidCalendarCard";
import { RaidRatingsCard } from "./RaidRatingsCard";
import { RaidScoresCard } from "./RaidScoresCard";
import { RecentNightsCard } from "./RecentNightsCard";
import { ProgressionCard } from "./ProgressionCard";
import { FirstKillsCard } from "./FirstKillsCard";
import { GearTrendCard } from "./GearTrendCard";
import { LootCard } from "./LootCard";

interface OverviewTabProps {
  player: ArmoryPlayer;
  onOpenTab: (tab: "gear" | "talents" | "activity") => void;
  ratings: CareerRatings;
  /** Set when Performance shows the 60-day parse scores instead of ratings. */
  parseView?: {
    metric: ParseMetric;
    selectedSpec: string | null;
    specs: string[];
    onSpecChange: (spec: string | null) => void;
  };
}

export function OverviewTab({
  player,
  onOpenTab,
  ratings,
  parseView,
}: OverviewTabProps) {
  const [searchParams] = useSearchParams();
  const isPerformance = searchParams.get("mode") === "performance";

  // Shared data.
  const gearHistory = useArmoryGearHistory(player.realm_name, player.id);
  const {
    start: activityStart,
    query: activityQuery,
    stats: activityStats,
  } = useRecentActivity(player);

  // Performance mode: calendar nights colored by their best parse, recent
  // nights labeled with their average parse.
  const parseMetric = parseView?.metric ?? defaultMetric(player);
  const parsesQuery = useCharacterParses(isPerformance ? player.id : undefined, parseMetric);
  const nightScores = useMemo(
    () => (isPerformance ? bestScoreByInstance(parsesQuery.data?.parses ?? []) : new Map<string, number>()),
    [parsesQuery.data, isPerformance],
  );
  const nightAverages = useMemo(
    () => (isPerformance ? averageScoreByInstance(parsesQuery.data?.parses ?? []) : new Map<string, number>()),
    [parsesQuery.data, isPerformance],
  );

  // Parses view: per-raid best-3 averages for the selected spec.
  const parseRaids = useMemo(
    () => (parseView ? summarizeRaids(filterParsesBySpec(parsesQuery.data?.parses ?? [], parseView.selectedSpec)) : []),
    [parsesQuery.data, parseView],
  );
  const performanceHistoryPath = `/performance-history?${serializePerformanceComparisonState({
    ...DEFAULT_PERFORMANCE_COMPARISON_STATE,
    realmName: player.realm_name,
    players: [{ id: player.id, realmName: player.realm_name, spec: null, subSpec: null, hidden: false }],
    metric: parseMetric,
  }).toString()}`;

  // Journey mode: participation, progression, and loot.
  const encountersQuery = useCharacterEncounters(player.id, player.realm_id, !isPerformance);
  const lootQuery = useArmoryLoot(player.realm_name, player.id, !isPerformance);
  const { data: bossCounts } = useSupportedInstanceBossCounts();
  const { data: progressionBosses } = useSupportedInstanceProgressionBosses();
  const progress = useMemo(
    () => summarizeProgress(encountersQuery.data?.encounters ?? [], progressionBosses),
    [encountersQuery.data, progressionBosses],
  );
  const lootByInstance = useMemo(() => {
    const map = new Map<string, ArmoryLootItem[]>();
    for (const item of lootQuery.data?.items ?? []) {
      const arr = map.get(item.instance_id);
      if (arr) {
        arr.push(item);
      } else {
        map.set(item.instance_id, [item]);
      }
    }
    return map;
  }, [lootQuery.data]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="lg:col-span-12">
        <GearStripCard
          player={player}
          latestSnapshot={gearHistory.data?.snapshots[0]}
          onOpenGear={() => onOpenTab("gear")}
        />
      </div>

      <div className="lg:col-span-5">
        <TalentsCard player={player} onOpenTalents={() => onOpenTab("talents")} />
      </div>
      <div className="lg:col-span-7">
        <RaidCalendarCard
          instances={activityQuery.data?.instances}
          nightScores={nightScores}
          start={activityStart}
          stats={activityStats}
          onOpenActivity={() => onOpenTab("activity")}
        />
      </div>

        {isPerformance ? (
        <>
          <div className="lg:col-span-12">
            {parseView ? (
              <RaidScoresCard
                raids={parseRaids}
                metric={parseView.metric}
                performanceHistoryPath={performanceHistoryPath}
                bossCounts={bossCounts}
                playerClass={player.class}
                specs={parseView.specs}
                selectedSpec={parseView.selectedSpec}
                onSpecChange={parseView.onSpecChange}
                isLoading={parsesQuery.isLoading}
                ratingRaids={ratings.raids}
                character={player}
                ratingsHref={(raid, boss) =>
                  ratingsExplainerHref({
                    realm: player.realm_name,
                    player: player.id,
                    raid,
                    spec: ratings.cohort ? cohortKey(ratings.cohort) : undefined,
                    metric: ratings.metric,
                    boss,
                  })
                }
              />
            ) : (
            <RaidRatingsCard
              raids={ratings.raids}
              metric={ratings.metric}
              isLoading={ratings.isLoading}
              emptyMessage={ratings.emptyMessage}
              character={player}
              ratingsHref={(raid, boss) =>
                ratingsExplainerHref({
                  realm: player.realm_name,
                  player: player.id,
                  raid,
                  spec: ratings.cohort ? cohortKey(ratings.cohort) : undefined,
                  metric: ratings.metric,
                  boss,
                })
              }
            />
            )}
          </div>
          <div className="lg:col-span-12">
            <RecentNightsCard
              instances={activityQuery.data?.instances}
              nightScores={nightAverages}
              onOpenActivity={() => onOpenTab("activity")}
            />
          </div>
        </>
      ) : (
        <>
          <div className="lg:col-span-4">
            <ProgressionCard
              progress={progress}
              bossCounts={bossCounts}
              progressionBosses={progressionBosses}
              isLoading={encountersQuery.isLoading}
            />
          </div>
          <div className="lg:col-span-5">
            <FirstKillsCard
              encounters={encountersQuery.data?.encounters}
              isLoading={encountersQuery.isLoading}
            />
          </div>
          <div className="lg:col-span-3">
            <GearTrendCard
              snapshots={gearHistory.data?.snapshots}
              isLoading={gearHistory.isLoading}
            />
          </div>
          <div className="lg:col-span-7">
            <RecentNightsCard
              instances={activityQuery.data?.instances}
              nightScores={nightScores}
              lootByInstance={lootByInstance}
              onOpenActivity={() => onOpenTab("activity")}
            />
          </div>
          <div className="lg:col-span-5">
            <LootCard historyHref={`/armory/${encodeURIComponent(player.realm_name)}/${encodeURIComponent(player.id)}/loot`} items={lootQuery.data?.items} isLoading={lootQuery.isLoading} />
          </div>
        </>
      )}
    </div>
  );
}
