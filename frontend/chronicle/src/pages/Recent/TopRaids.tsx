import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Box, Castle, Loader2, Search, Medal, Users, Youtube } from "lucide-react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/Card/Card";
import { Button } from "@/components/ui/button";
import { useSupportedInstances } from "@/api/queries";
import type { RecentInstance, RecentInstancesResponse } from "@/api/typesGenerated";
import { entityAttributes } from "@/components/EntityMenu/entity";
import { guildAttributes } from "@/components/EntityMenu/leaderboardEntities";
import { HeroicBadge } from "@/components/HeroicBadge";
import { isHeroic } from "@/lib/wowUtils";
import { getClassColorVar } from "@/pages/ArmoryPage/types";
import { parseColor } from "@/pages/Instance/parseColors";
import { serializers, useUrlState } from "@/hooks/useUrlState";
import { getInstanceCategory } from "@/pages/Logs/utils/instanceCategory";
import { InstanceCombobox } from "./RecentRaids";
import { advancedSearchHref } from "./advancedSearchHref";
import { expandInstanceOptions, expandInstanceQuery } from "./recentRaids.utils";

const WINDOWS = [
  { days: "7", label: "This week" },
  { days: "30", label: "This month" },
] as const;

const HEADER_LINK =
  "inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors";

// Melee, casters, hunters, then healers and hybrids: the raid share card's order.
const CLASS_ORDER = ["WARRIOR", "ROGUE", "DEATH_KNIGHT", "MAGE", "WARLOCK", "HUNTER", "SHAMAN", "PRIEST", "DRUID", "PALADIN"];

function className(cls: string): string {
  return cls
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatDuration(ms: number | null | undefined): string {
  if (!ms) return "—";
  const minutes = Math.floor(ms / 60_000);
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`;
}

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

/** One bar split by class, each segment as wide as that class's share of the raid. */
function ClassBar({ counts }: { counts: Record<string, number> | undefined }) {
  const classes = Object.entries(counts ?? {})
    .filter(([, players]) => players > 0)
    .sort(([a], [b]) => {
      const ai = CLASS_ORDER.indexOf(a);
      const bi = CLASS_ORDER.indexOf(b);
      return (ai < 0 ? CLASS_ORDER.length : ai) - (bi < 0 ? CLASS_ORDER.length : bi) || a.localeCompare(b);
    });
  if (classes.length === 0) return <span className="text-muted-foreground">—</span>;
  const summary = classes.map(([cls, players]) => `${players} ${className(cls)}`).join(", ");
  return (
    <div role="img" aria-label={summary} className="flex h-3 w-full min-w-32 gap-px overflow-hidden rounded-sm">
      {classes.map(([cls, players]) => (
        <span
          key={cls}
          title={`${className(cls)}: ${players}`}
          style={{ flexGrow: players, backgroundColor: getClassColorVar(cls) }}
          className="basis-0"
        />
      ))}
    </div>
  );
}

function TopRaidRow({ raid }: { raid: RecentInstance }) {
  const href = `/instances/${raid.slug || raid.id}`;
  const parse = raid.kill_time_parse;
  return (
    <tr className="border-b border-white/5 last:border-b-0 hover:bg-white/[.03]">
      <td
        className={`w-14 px-4 py-2 text-right font-mono font-bold tabular-nums ${parse === undefined ? "" : parseColor(parse)}`}
        title="Average boss kill-time parse"
      >
        {parse ?? "—"}
      </td>
      <td className="px-2 py-2 font-medium">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            to={href}
            className="truncate hover:underline"
            {...entityAttributes({
              kind: "raid",
              id: raid.id,
              name: raid.name,
              difficultyName: raid.difficulty_name,
              maxPlayers: raid.max_players || undefined,
              logId: raid.id,
              startTime: raid.first_encounter_time,
              guildName: raid.guild_name,
            })}
          >
            {raid.name}
          </Link>
          {(isHeroic(raid) || raid.mixed_difficulty) && <HeroicBadge size="sm" mixed={raid.mixed_difficulty} />}
          {raid.has_positions && (
            <span title="Has 3D positions">
              <Box className="size-3.5 text-sky-400" aria-label="Has 3D positions" />
            </span>
          )}
          {raid.has_youtube_video && (
            <span title="Has YouTube video">
              <Youtube className="size-3.5 text-red-400" aria-label="Has YouTube video" />
            </span>
          )}
        </span>
      </td>
      <td className="px-2 py-2">
        {raid.guild_name ? (
          <span className="text-amber-300/90" {...guildAttributes(raid.guild_id, raid.guild_name)}>
            {raid.guild_name}
          </span>
        ) : (
          <span className="text-muted-foreground">No guild</span>
        )}
      </td>
      <td className="px-2 py-2 text-right font-mono tabular-nums">{formatDuration(raid.duration_ms)}</td>
      <td className="hidden px-2 py-2 text-right text-muted-foreground sm:table-cell">
        <span className="inline-flex items-center gap-1 tabular-nums">
          <Users className="size-3" />
          {raid.player_count}
        </span>
      </td>
      <td className="hidden w-56 px-2 py-2 md:table-cell">
        <ClassBar counts={raid.class_counts} />
      </td>
      <td className="hidden px-4 py-2 text-right whitespace-nowrap text-muted-foreground sm:table-cell">
        {formatWhen(raid.first_encounter_time)}
      </td>
    </tr>
  );
}

async function fetchTopRaids(days: string, instanceNames: string[]): Promise<RecentInstancesResponse> {
  const params = new URLSearchParams({ days });
  for (const name of instanceNames) params.append("instance_name", name);
  const response = await fetch(`/api/v1/raidlogs/top?${params}`);
  if (!response.ok) throw new Error(`Failed to fetch: ${response.statusText}`);
  return response.json();
}

/** Recent full raid clears as a table, best average boss kill-time parse first. */
export function TopRaids() {
  const { data: supportedInstances } = useSupportedInstances();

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
    queryFn: () => fetchTopRaids(range.days, expandInstanceQuery(selectedKey ? selectedKey.split("\u0000") : [])),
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
              Top raids
            </h1>
            <p className="text-muted-foreground mt-1">
              Full raid clears from the last {range.days} days, best average boss kill-time parse first.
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
          <section aria-label="Top raids" className="overflow-x-auto rounded-xl border bg-card styled-scrollbar">
            <table className="w-full text-sm">
              <thead className="border-b text-[11px] tracking-wider text-muted-foreground uppercase">
                <tr>
                  <th className="px-4 py-2 text-right font-medium">Parse</th>
                  <th className="px-2 py-2 text-left font-medium">Raid</th>
                  <th className="px-2 py-2 text-left font-medium">Guild</th>
                  <th className="px-2 py-2 text-right font-medium">Duration</th>
                  <th className="hidden px-2 py-2 text-right font-medium sm:table-cell">Players</th>
                  <th className="hidden px-2 py-2 text-left font-medium md:table-cell">Classes</th>
                  <th className="hidden px-4 py-2 text-right font-medium sm:table-cell">Date</th>
                </tr>
              </thead>
              <tbody>
                {raids.map((raid) => (
                  <TopRaidRow key={raid.id} raid={raid} />
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </main>
  );
}
