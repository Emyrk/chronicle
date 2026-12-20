import { useState } from "react"
import { Link } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { Rat } from "lucide-react"
import { useRealms, useSiteConfig } from "@/api/queries"
import type { PlayerCounterEntry } from "@/api/typesGenerated"

export default function CritterBoardPage() {
  const [realm, setRealm] = useState("")
  const { data: config } = useSiteConfig()
  const realms = useRealms()
  const board = useQuery({
    queryKey: ["critter-board", config?.tenant?.id, realm],
    queryFn: async ({ signal }): Promise<PlayerCounterEntry[]> => {
      const search = realm ? `?${new URLSearchParams({ realm_id: realm })}` : ""
      const response = await fetch(`/api/v1/critter-board${search}`, { signal })
      if (!response.ok) throw new Error(`Failed to load standings (${response.status})`)
      return response.json()
    },
    staleTime: 60_000,
  })

  return (
    <section className="mx-auto max-w-3xl px-4 py-10">
      <meta name="robots" content="noindex" />
      <header className="mb-8 text-center">
        <div className="flex items-end justify-center gap-3 text-amber-400" aria-hidden="true">
          <span className="h-px w-20 bg-gradient-to-l from-amber-400/50" />
          <Rat size={36} strokeWidth={1.5} />
          <span className="h-px w-20 bg-gradient-to-r from-amber-400/50" />
        </div>
        <h1 className="mt-4 font-wow text-4xl sm:text-5xl">Critter Board</h1>
        <p className="mt-2 font-serif text-sm italic text-muted-foreground">
          The rats count runs starting January 2, 2027 (UTC) or later.
        </p>
      </header>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-wow text-xl">
          Critters Killed <span className="ml-1 text-sm text-muted-foreground">Top 100</span>
        </h2>
        <select
          aria-label="Realm"
          className="rounded-md border border-border bg-card px-3 py-2 text-sm"
          value={realm}
          onChange={(event) => setRealm(event.target.value)}
        >
          <option value="">All realms</option>
          {realms.data?.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      {realms.isError && <p role="alert">Could not load realm filters.</p>}
      <div className="overflow-hidden rounded-lg border border-border bg-card text-sm">
        {board.isPending ? (
          <p role="status" className="p-8 text-center">
            Counting critters…
          </p>
        ) : board.isError ? (
          <p role="alert" className="p-8 text-center">
            Could not load standings.{" "}
            <button className="underline" onClick={() => board.refetch()}>
              Try again
            </button>
          </p>
        ) : !board.data.length ? (
          <p role="status" className="p-8 text-center">
            No critter kills recorded. The rats send their thanks.
          </p>
        ) : (
          <table className="w-full text-left tabular-nums">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="w-16 py-3 text-center">Rank</th>
                <th>Character</th>
                <th className="hidden sm:table-cell">Realm</th>
                <th className="pr-4 text-right">Critters killed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {board.data.map((entry, index) => (
                <tr
                  key={`${entry.realm_id}:${entry.player_guid}`}
                  className="first:bg-amber-400/5 hover:bg-muted/50"
                >
                  <td className="text-center text-muted-foreground">{index + 1}</td>
                  <td className="py-3">
                    <Link
                      className="font-medium hover:underline"
                      to={`/armory/${encodeURIComponent(entry.realm_name)}/${encodeURIComponent(entry.player_guid)}`}
                    >
                      {entry.player_name}
                    </Link>
                    <span className="block text-xs text-muted-foreground sm:hidden">
                      {entry.realm_name}
                    </span>
                  </td>
                  <td className="hidden text-muted-foreground sm:table-cell">{entry.realm_name}</td>
                  <td className="pr-4 text-right font-semibold text-amber-400">
                    {entry.value.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Counts each listed instance once per character, including critter kills between pulls.
      </p>
    </section>
  )
}
