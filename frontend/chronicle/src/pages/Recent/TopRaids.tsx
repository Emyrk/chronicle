import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, Box, Castle, Loader2, Search, Medal, Users, Youtube } from "lucide-react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/Card/Card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useSupportedInstances } from "@/api/queries";
import type { RecentInstance, RecentInstancesResponse } from "@/api/typesGenerated";
import { entityAttributes } from "@/components/EntityMenu/entity";
import { guildAttributes } from "@/components/EntityMenu/leaderboardEntities";
import { HeroicBadge } from "@/components/HeroicBadge";
import { isHeroic } from "@/lib/wowUtils";
import { getClassColorVar } from "@/pages/ArmoryPage/types";
import { parseColor } from "@/pages/Instance/parseColors";
import { serializers, useUrlState } from "@/hooks/useUrlState";
import { getInstanceBackground } from "@/pages/Logs/utils/instanceImages";
import { getInstanceCategory } from "@/pages/Logs/utils/instanceCategory";
import { InstanceCombobox } from "./RecentRaids";
import { advancedSearchHref } from "./advancedSearchHref";
import { expandInstanceOptions, expandInstanceQuery } from "./recentRaids.utils";

const WINDOWS = [
  { days: "7", label: "This week" },
  { days: "30", label: "This month" },
] as const;

type SortKey = "parse" | "date" | "duration";
type SortDir = "asc" | "desc";

/** Each sortable column and the direction a first click gives it. */
const SORT_DEFAULT_DIR: Record<SortKey, SortDir> = { parse: "desc", date: "desc", duration: "asc" };

const SORT_SUMMARY: Record<SortKey, Record<SortDir, string>> = {
  parse: { desc: "best average boss kill-time parse first", asc: "lowest average boss kill-time parse first" },
  date: { desc: "newest first", asc: "oldest first" },
  duration: { asc: "shortest first", desc: "longest first" },
};

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "parse", label: "Parse" },
  { key: "duration", label: "Duration" },
  { key: "date", label: "Date" },
];

/** What each direction means for a column, in two words. */
const SORT_WORDS: Record<SortKey, Record<SortDir, string>> = {
  parse: { desc: "best first", asc: "lowest first" },
  date: { desc: "newest first", asc: "oldest first" },
  duration: { asc: "shortest first", desc: "longest first" },
};

/**
 * The toolbar's sort control: a pill track of columns. The chosen column opens
 * up to say its direction in words; clicking it again flips the arrow and the
 * words.
 */
function SortControl({ sort, dir, onSort }: { sort: SortKey; dir: SortDir; onSort: (column: SortKey) => void }) {
  return (
    <div
      role="group"
      aria-label="Sort"
      className="inline-flex h-8 items-center gap-0.5 rounded-full border border-white/10 bg-black/30 p-0.5 shadow-inner"
    >
      {SORT_OPTIONS.map((option) => {
        const active = option.key === sort;
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={active}
            onClick={() => onSort(option.key)}
            title={active ? "Click to reverse" : `Sort by ${option.label.toLowerCase()}`}
            className={`inline-flex h-full items-center gap-1.5 rounded-full px-3 text-sm whitespace-nowrap transition-all duration-200 ${
              active
                ? "bg-gradient-to-r from-amber-400/25 to-amber-400/5 font-semibold text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.15)] ring-1 ring-amber-400/40"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {option.label}
            {active && (
              <>
                <span className="text-xs font-normal text-amber-200/70">{SORT_WORDS[sort][dir]}</span>
                <ArrowDown
                  className={`size-3.5 transition-transform duration-300 ${dir === "asc" ? "rotate-180" : ""}`}
                  aria-hidden
                />
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** A column heading that sorts by its column; a second click flips the direction. */
function SortHeader({
  column,
  label,
  align,
  className,
  sort,
  dir,
  onSort,
}: {
  column: SortKey;
  label: string;
  align: "left" | "center" | "right";
  className: string;
  sort: SortKey;
  dir: SortDir;
  onSort: (column: SortKey) => void;
}) {
  const active = sort === column;
  const Arrow = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  const justify = align === "right" ? "justify-end" : align === "center" ? "justify-center" : "justify-start";
  return (
    <th className={className} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => onSort(column)}
        title={`Sort by ${label.toLowerCase()}`}
        className={`group/sort inline-flex w-full items-center gap-1 font-medium tracking-wider uppercase hover:text-foreground ${justify} ${active ? "text-foreground" : ""}`}
      >
        {label}
        <Arrow className={`size-3 ${active ? "" : "opacity-40 group-hover/sort:opacity-100"}`} aria-hidden />
      </button>
    </th>
  );
}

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

/** One bar split by class: each segment is as wide as the class's share and carries its head count. */
function ClassBar({ counts }: { counts: Record<string, number> | undefined }) {
  const classes = Object.entries(counts ?? {})
    .filter(([, players]) => players > 0)
    .sort(([a], [b]) => {
      const ai = CLASS_ORDER.indexOf(a);
      const bi = CLASS_ORDER.indexOf(b);
      return (ai < 0 ? CLASS_ORDER.length : ai) - (bi < 0 ? CLASS_ORDER.length : bi) || a.localeCompare(b);
    });
  if (classes.length === 0) return <span className="text-muted-foreground">—</span>;
  const total = classes.reduce((sum, [, players]) => sum + players, 0);
  const summary = classes.map(([cls, players]) => `${players} ${className(cls)}`).join(", ");
  return (
    <div role="img" aria-label={summary} className="flex h-5 w-full min-w-48 gap-0.5">
      {classes.map(([cls, players]) => (
        <span
          key={cls}
          title={`${className(cls)}: ${players}`}
          style={{ flexGrow: players, backgroundColor: getClassColorVar(cls) }}
          className="flex basis-0 items-center justify-center overflow-hidden rounded-[3px] text-[10px] leading-none font-bold text-black/75 tabular-nums"
        >
          {/* A count only where the segment is wide enough to hold it. */}
          {players / total >= 0.08 ? players : null}
        </span>
      ))}
    </div>
  );
}

const CELL = "border-y border-white/10 bg-card py-0 group-hover:border-white/25 transition-colors";

/** A run as one strip: the parse as a coloured plate, then the raid's artwork fading into the row. */
function TopRaidRow({ raid }: { raid: RecentInstance }) {
  const [imageError, setImageError] = useState(false);
  const href = `/instances/${raid.slug || raid.id}`;
  const parse = raid.kill_time_parse;
  const tone = parse === undefined ? "text-zinc-500" : parseColor(parse);
  return (
    <tr className="group">
      <td className={`${CELL} relative w-20 rounded-l-lg border-l text-center ${tone}`} title="Average boss kill-time parse">
        {/* The parse colour as the strip's spine and a faint wash behind the number. */}
        <span className="absolute inset-y-0 left-0 w-1 rounded-l-lg bg-current" aria-hidden />
        <span className="absolute inset-0 bg-current opacity-[0.07]" aria-hidden />
        <span className="relative text-2xl font-black tabular-nums">{parse ?? "—"}</span>
      </td>
      <td className={`${CELL} relative h-16 overflow-hidden`}>
        {!imageError && (
          <img
            src={getInstanceBackground(raid.name)}
            alt=""
            loading="lazy"
            onError={() => setImageError(true)}
            className="absolute inset-y-0 left-0 h-full w-full max-w-md object-cover opacity-60 transition-opacity group-hover:opacity-90 [mask-image:linear-gradient(to_right,black_10%,transparent)]"
            style={{ objectPosition: "center 35%" }}
          />
        )}
        <div className="relative flex min-w-0 flex-col justify-center px-4 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
          <span className="flex min-w-0 items-center gap-2">
            <Link
              to={href}
              className="truncate text-base font-bold text-white after:absolute after:inset-0 group-hover:text-amber-300"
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
          <span className="truncate text-xs">
            {raid.guild_name ? (
              <span className="relative text-amber-300/90" {...guildAttributes(raid.guild_id, raid.guild_name)}>
                &lt;{raid.guild_name}&gt;
              </span>
            ) : (
              <span className="text-white/50">No guild</span>
            )}
          </span>
        </div>
      </td>
      <td className={`${CELL} px-3 text-right font-mono text-base tabular-nums max-sm:rounded-r-lg max-sm:border-r`}>
        {formatDuration(raid.duration_ms)}
      </td>
      <td className={`${CELL} hidden w-80 px-3 md:table-cell`}>
        <div className="flex items-center gap-3">
          <ClassBar counts={raid.class_counts} />
          <span className="inline-flex w-10 shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums" title="Players">
            <Users className="size-3" />
            {raid.player_count}
          </span>
        </div>
      </td>
      <td className={`${CELL} hidden rounded-r-lg border-r px-4 text-right text-xs whitespace-nowrap text-muted-foreground sm:table-cell`}>
        {formatWhen(raid.first_encounter_time)}
      </td>
    </tr>
  );
}

async function fetchTopRaids(
  days: string,
  sort: SortKey,
  dir: SortDir,
  guild: string,
  instanceNames: string[],
): Promise<RecentInstancesResponse> {
  // Defaults stay off the URL so the common request shares one cached response.
  const params = new URLSearchParams({ days });
  if (sort !== "parse") params.set("sort", sort);
  if (dir !== "desc") params.set("dir", dir);
  if (guild) params.set("guild", guild);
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
  const [rawSort, setRawSort] = useUrlState("sort", "parse", serializers.string);
  const [guild, setGuild] = useUrlState("guild", "", serializers.string);
  const range = WINDOWS.find((option) => option.days === rawDays) ?? WINDOWS[0];
  // One URL value carries column and direction ("date", "date-asc"): two
  // separate URL writes in one click would overwrite each other.
  const [sortColumn, sortDir] = rawSort.split("-");
  const sort: SortKey = sortColumn === "date" || sortColumn === "duration" ? sortColumn : "parse";
  const dir: SortDir = sortDir === "asc" || sortDir === "desc" ? sortDir : SORT_DEFAULT_DIR[sort];
  const sortBy = (column: SortKey) => {
    const next = column === sort ? (dir === "asc" ? "desc" : "asc") : SORT_DEFAULT_DIR[column];
    // A column's own default direction stays off the URL.
    setRawSort(next === SORT_DEFAULT_DIR[column] ? column : `${column}-${next}`);
  };

  // The box is typed into freely; the URL (and so the request) follows once typing pauses.
  const [guildInput, setGuildInput] = useState(guild);
  const settledGuild = useDebouncedValue(guildInput, 300).trim();
  useEffect(() => {
    setGuild((previous) => (previous === settledGuild ? previous : settledGuild));
  }, [settledGuild, setGuild]);

  const raidOptions = useMemo(() => {
    const names = Array.isArray(supportedInstances) ? supportedInstances.map((instance) => instance.name) : [];
    return expandInstanceOptions(names)
      .filter((name) => getInstanceCategory(name, supportedInstances) === "raid")
      .sort((a, b) => a.localeCompare(b));
  }, [supportedInstances]);

  // useUrlState(stringArray) deserializes to a new array each render; key the query on a stable string.
  const selectedKey = [...selectedInstances].sort((a, b) => a.localeCompare(b)).join("\u0000");
  const { data, isPending, isFetching, error, refetch } = useQuery({
    queryKey: ["raidlogs", "top", range.days, sort, dir, guild, selectedKey],
    queryFn: () => fetchTopRaids(range.days, sort, dir, guild, expandInstanceQuery(selectedKey ? selectedKey.split("\u0000") : [])),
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
              Full raid clears from the last {range.days} days, {SORT_SUMMARY[sort][dir]}.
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
          <span className="ml-1" />
          <SortControl sort={sort} dir={dir} onSort={sortBy} />
          <span className="ml-1" />
          <InstanceCombobox
            options={raidOptions}
            selected={selectedInstances}
            onToggle={toggleInstance}
            onClear={() => setSelectedInstances([])}
          />
          <Input
            value={guildInput}
            onChange={(event) => setGuildInput(event.target.value)}
            placeholder="Guild name…"
            aria-label="Filter by guild name"
            maxLength={64}
            className="h-8 w-44"
          />
          {(selectedInstances.length > 0 || guildInput) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSelectedInstances([]);
                setGuildInput("");
              }}
            >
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
              {selectedInstances.length > 0 || guild
                ? "No full clears match these filters in this window."
                : "No full raid clears have a kill-time parse in this window."}
            </p>
          </Card>
        )}

        {raids.length > 0 && (
          <table aria-label="Top raids" className="w-full border-separate border-spacing-x-0 border-spacing-y-1.5 text-sm">
            <thead className="text-[11px] tracking-wider text-muted-foreground uppercase">
              <tr>
                <SortHeader column="parse" label="Parse" align="center" className="px-2 pb-1" sort={sort} dir={dir} onSort={sortBy} />
                <th className="px-4 pb-1 text-left font-medium">Raid</th>
                <SortHeader column="duration" label="Duration" align="right" className="px-3 pb-1" sort={sort} dir={dir} onSort={sortBy} />
                <th className="hidden px-3 pb-1 text-left font-medium md:table-cell">Raid composition</th>
                <SortHeader column="date" label="Date" align="right" className="hidden px-4 pb-1 sm:table-cell" sort={sort} dir={dir} onSort={sortBy} />
              </tr>
            </thead>
            <tbody>
              {raids.map((raid) => (
                <TopRaidRow key={raid.id} raid={raid} />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </main>
  );
}
