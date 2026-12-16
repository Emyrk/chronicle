import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Castle, Loader2, Search, Medal } from "lucide-react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/Card/Card";
import { Button } from "@/components/ui/button";
import { useSupportedInstanceBossCounts, useSupportedInstances } from "@/api/queries";
import type { RecentInstancesResponse } from "@/api/typesGenerated";
import { serializers, useUrlState } from "@/hooks/useUrlState";
import { getInstanceCategory } from "@/pages/Logs/utils/instanceCategory";
import { RaidCard } from "./RaidCard";
import { InstanceCombobox } from "./RecentRaids";
import { advancedSearchHref } from "./advancedSearchHref";
import { expandInstanceOptions, expandInstanceQuery } from "./recentRaids.utils";

const WINDOWS = [
  { days: "7", label: "This week", noun: "week" },
  { days: "30", label: "This month", noun: "month" },
] as const;

const HEADER_LINK =
  "inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors";

async function fetchBestRaids(days: string, instanceNames: string[]): Promise<RecentInstancesResponse> {
  const params = new URLSearchParams({ days });
  for (const name of instanceNames) params.append("instance_name", name);
  const response = await fetch(`/api/v1/raidlogs/top?${params}`);
  if (!response.ok) throw new Error(`Failed to fetch: ${response.statusText}`);
  return response.json();
}

/** The best full raid clears of the week, ranked by average boss kill-time parse. */
export function BestRaids() {
  const { data: supportedInstances } = useSupportedInstances();
  const { data: bossCounts } = useSupportedInstanceBossCounts();

  const [rawDays, setRawDays] = useUrlState("days", "7", serializers.string);
  const [selectedInstances, setSelectedInstances] = useUrlState("inst", [], serializers.stringArray);
  const range = WINDOWS.find((option) => option.days === rawDays) ?? WINDOWS[0];

  const raidOptions = useMemo(() => {
    const names = Array.isArray(supportedInstances) ? supportedInstances.map((instance) => instance.name) : [];
    return expandInstanceOptions(names)
      .filter((name) => getInstanceCategory(name, supportedInstances) === "raid")
      .sort((a, b) => a.localeCompare(b));
  }, [supportedInstances]);

  // useUrlState(stringArray) deserializes to a new array each render; key the query on a stable string.
  const selectedKey = [...selectedInstances].sort((a, b) => a.localeCompare(b)).join("\u0000");
  const { data, isPending, isFetching, error, refetch } = useQuery({
    queryKey: ["raidlogs", "top", range.days, selectedKey],
    queryFn: () => fetchBestRaids(range.days, expandInstanceQuery(selectedKey ? selectedKey.split("\u0000") : [])),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
  const raids = data?.instances ?? [];

  const toggleInstance = (name: string) =>
    setSelectedInstances((prev) => (prev.includes(name) ? prev.filter((entry) => entry !== name) : [...prev, name]));

  return (
    <main className="mx-auto w-full max-w-7xl p-4 md:p-8">
      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
              <Medal className="h-7 w-7" />
              Best of the {range.noun}
            </h1>
            <p className="text-muted-foreground mt-1">
              Full raid clears from the last {range.days} days, ranked by their average boss kill-time parse.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/recent" className={HEADER_LINK} title="Every recent raid and dungeon upload, newest first">
              <Castle className="h-4 w-4" />
              Recent
            </Link>
            <Link
              to={advancedSearchHref(selectedInstances, undefined)}
              className={HEADER_LINK}
              title="Search every run on Chronicle by bosses, speed, parses, roster and more"
            >
              <Search className="h-4 w-4" />
              Advanced search
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {WINDOWS.map((option) => (
            <Button
              key={option.days}
              size="sm"
              variant={range.days === option.days ? "default" : "outline"}
              onClick={() => setRawDays(option.days)}
            >
              {option.label}
            </Button>
          ))}
          <span className="ml-3" />
          <InstanceCombobox
            options={raidOptions}
            selected={selectedInstances}
            onToggle={toggleInstance}
            onClear={() => setSelectedInstances([])}
          />
          {selectedInstances.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setSelectedInstances([])}>
              Clear
            </Button>
          )}
          {isFetching && !isPending && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        </div>
      </div>

      <div className="min-h-[60vh]">
        {isPending && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        )}

        {error && !isFetching && (
          <Card className="p-8 text-center">
            <p className="text-destructive mb-4">{error.message}</p>
            <Button onClick={() => refetch()}>Try Again</Button>
          </Card>
        )}

        {!isPending && !error && raids.length === 0 && (
          <Card className="p-12 text-center">
            <Medal className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">No ranked clears yet</h3>
            <p className="text-muted-foreground">
              {selectedInstances.length > 0
                ? "No full clears of the selected raids have a kill-time parse in this window."
                : "No full raid clears have a kill-time parse in this window."}
            </p>
          </Card>
        )}

        {raids.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 min-[1320px]:grid-cols-4 gap-4">
            {raids.map((raid) => (
              <RaidCard
                key={raid.id}
                instance={raid}
                bossCount={bossCounts?.get(raid.name)}
                parseScore={raid.kill_time_parse}
                parseScoreTitle="Average boss kill-time parse"
              />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
