import { ExternalLink } from "lucide-react"
import { Link, useNavigate } from "react-router-dom"
import type { RankingsEntry } from "@/api/typesGenerated"
import { RankingsLoadingState } from "./RankingsLoadingState"
import { CLASS_CSS_VAR, CLASS_DISPLAY } from "./classDisplay"
import { navigateWithModifiers } from "@/lib/navigation"
import { cn } from "@/lib/utils"
import { guildAttributes, rankingPlayerAttributes } from "@/components/EntityMenu/leaderboardEntities"

const MEDAL_ICONS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" }

function formatDuration(seconds: number): string {
  const totalSeconds = Math.round(seconds)
  const minutes = Math.floor(totalSeconds / 60)
  const secs = totalSeconds % 60
  return `${minutes}:${String(secs).padStart(2, "0")}`
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

export interface RankedEntry extends RankingsEntry {
  rank: number
}

interface RankingsTableProps {
  entries: RankedEntry[]
  loading?: boolean
  metric?: "dps" | "hps"
  /** Extra classes for the phone card list, e.g. to run it edge to edge. */
  mobileListClassName?: string
}

function metricValue(entry: RankedEntry, metric: "dps" | "hps"): number {
  return metric === "hps" ? entry.hps : entry.dps
}

function metricTitle(entry: RankedEntry, metric: "dps" | "hps"): string | undefined {
  if (metric !== "hps") return undefined
  const total = entry.healing_done + entry.absorbed_done
  return `Effective healing: ${entry.healing_done.toLocaleString()} · Absorbed: ${entry.absorbed_done.toLocaleString()} · Total: ${total.toLocaleString()}`
}

export function RankingsTable({ entries, loading = false, metric = "dps", mobileListClassName }: RankingsTableProps) {
  const navigate = useNavigate()

  if (loading) return <RankingsLoadingState />

  if (entries.length === 0) {
    return (
      <div className="rounded-xl border p-8 text-center text-muted-foreground">
        No records found for the current filters.
      </div>
    )
  }

  return (
    <>
      {/* Mobile card rows */}
      <div className={cn("divide-y overflow-hidden rounded-xl border md:hidden", mobileListClassName)}>
        {entries.map((entry, i) => (
          <Link
            key={`${entry.player_name}-${entry.killed_at}-${i}`}
            to={`/instances/${entry.log_hashed_slug}`}
            className={`flex items-start gap-2.5 px-3 py-3 transition-colors hover:bg-muted/40 ${i % 2 === 1 ? "bg-muted/20" : ""}`}
          >
            <div className="w-7 shrink-0 pt-0.5 text-center">
              {MEDAL_ICONS[entry.rank] ?? (
                <span className="text-sm font-semibold text-muted-foreground">{entry.rank}</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <img
                  src={`/c/icons/class_${entry.player_class.toLowerCase()}.png`}
                  alt={CLASS_DISPLAY[entry.player_class] ?? entry.player_class}
                  className="h-5 w-5 shrink-0 rounded-sm"
                  onError={(e) => { e.currentTarget.src = "/c/icons/class_unknown.png" }}
                />
                <span className="min-w-0 flex-1 truncate font-semibold" {...rankingPlayerAttributes(entry)}>{entry.player_name}</span>
                <span className="shrink-0 font-mono text-sm font-bold tabular-nums" title={metricTitle(entry, metric)}>
                  {Math.round(metricValue(entry, metric)).toLocaleString()} {metric}
                </span>
              </div>
              <div className="mt-1 flex min-w-0 items-center gap-2 text-xs">
                <span className="shrink-0 font-medium" style={{ color: CLASS_CSS_VAR[entry.player_class] }}>
                  {entry.sub_spec ? `${entry.player_spec} (${entry.sub_spec})` : entry.player_spec}
                </span>
                <span className="truncate text-muted-foreground">{entry.realm_name}</span>
                <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
                  {formatDate(entry.killed_at)}
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block rounded-xl border overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-left text-muted-foreground">
              <th className="w-16 px-4 py-3 text-center">Rank</th>
              <th className="px-4 py-3">Player</th>
              <th className="px-4 py-3">Realm</th>
              <th className="px-4 py-3">Spec</th>
              <th className="px-4 py-3 text-right">{metric === "hps" ? "HPS" : "DPS"}</th>
              <th className="px-4 py-3 text-right">Duration</th>
              <th className="px-4 py-3">Guild</th>
              <th className="px-4 py-3 text-right">Date</th>
              <th className="w-12 px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {entries.map((entry, i) => (
              <tr
                key={`${entry.player_name}-${entry.killed_at}-${i}`}
                className={`cursor-pointer border-b last:border-b-0 transition-colors hover:bg-muted/40 ${
                  i % 2 === 1 ? "bg-muted/20" : ""
                }`}
                onClick={(event) => {
                  navigateWithModifiers(`/instances/${entry.log_hashed_slug}`, event, navigate)
                }}
                onAuxClick={(event) => {
                  navigateWithModifiers(`/instances/${entry.log_hashed_slug}`, event, navigate)
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault()
                    navigateWithModifiers(`/instances/${entry.log_hashed_slug}`, event, navigate)
                  }
                }}
                role="link"
                tabIndex={0}
              >
                <td className="px-4 py-3 text-center font-medium">
                  {MEDAL_ICONS[entry.rank] ?? (
                    <span className="text-muted-foreground">{entry.rank}</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span className="flex items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-0.5 rounded-full"
                      style={{ backgroundColor: CLASS_CSS_VAR[entry.player_class] }}
                    />
                    <span className="font-medium" {...rankingPlayerAttributes(entry)}>{entry.player_name}</span>
                  </span>
                </td>
                <td className="px-4 py-3 text-muted-foreground">{entry.realm_name}</td>
                <td className="px-4 py-3">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <img
                      src={`/c/icons/class_${entry.player_class.toLowerCase()}.png`}
                      alt={CLASS_DISPLAY[entry.player_class] ?? entry.player_class}
                      className="h-4 w-4 shrink-0 rounded-sm"
                      onError={(e) => { e.currentTarget.src = "/c/icons/class_unknown.png" }}
                    />
                    <span style={{ color: CLASS_CSS_VAR[entry.player_class] }}>{entry.sub_spec ? `${entry.player_spec} (${entry.sub_spec})` : entry.player_spec}</span>
                  </span>
                </td>
                <td className="px-4 py-3 text-right font-mono font-semibold" title={metricTitle(entry, metric)}>
                  {Math.round(metricValue(entry, metric)).toLocaleString()}
                </td>
                <td className="px-4 py-3 text-right font-mono text-muted-foreground">
                  {formatDuration(entry.duration_secs)}
                </td>
                <td className="px-4 py-3 text-muted-foreground">
                  <span {...guildAttributes(entry.guild_id, entry.guild_name)}>{entry.guild_name}</span>
                </td>
                <td className="px-4 py-3 text-right text-muted-foreground">
                  {formatDate(entry.killed_at)}
                </td>
                <td className="px-4 py-3 text-center text-muted-foreground">
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
