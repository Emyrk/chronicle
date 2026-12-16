import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react"
import type { InstanceSearchQuery, InstanceSearchResponse } from "@/api/typesGenerated"
import type { PanelPackage } from "../Guides/package/panelLoader"
import { ReportHost, type ReportHostHandle } from "./reports/ReportHost"
import { reportOutput, type GenerateReportArgs, type ReportPreviewHandle } from "./reportTools"
import { createInitialScene } from "../Guides/protocol/scene"
import { appendReportSources, parseReportParameters, parseReportSources } from "./reportSources"
import { errorMessage, smallButton } from "./moduleUi"

type Generation = { panel: PanelPackage; key: string; instanceIds: readonly string[]; parameters: unknown; parameterText: string }
const input = "styled-scrollbar mt-1 w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-xs"

/** A recipe and source selector. ReportHost owns execution, cancellation and result rendering. */
export function LuaReportPreview({ panel, projectId, handleRef }: { panel: PanelPackage; projectId: string; handleRef?: Ref<ReportPreviewHandle> }) {
  const [explicit, setExplicit] = useState("")
  const [query, setQuery] = useState("{}")
  const [parameters, setParameters] = useState("")
  const [selected, setSelected] = useState<string[]>([])
  const [page, setPage] = useState<InstanceSearchResponse | null>(null)
  const [searchedQuery, setSearchedQuery] = useState<InstanceSearchQuery | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [generation, setGeneration] = useState<Generation | null>(null)
  const hostRef = useRef<ReportHostHandle>(null)
  const sequence = useRef(0)
  const searchController = useRef<AbortController | null>(null)
  useEffect(() => () => searchController.current?.abort(), [])
  // No stale recipe or parameters may append to a previous generation.
  const active = generation?.panel === panel && generation.parameterText === parameters ? generation : null
  if (generation && !active) setGeneration(null)

  async function search(next = false) {
    searchController.current?.abort()
    const controller = new AbortController()
    searchController.current = controller
    setBusy(true); setError("")
    try {
      const parsed: unknown = JSON.parse(query)
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Search query must be a JSON object.")
      const body = next && searchedQuery ? { ...searchedQuery, cursor: page?.next } : parsed as InstanceSearchQuery
      const response = await fetch("/api/v1/raidlogs/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: controller.signal })
      if (!response.ok) throw new Error(`Search unavailable (${response.status}): ${await response.text()}`)
      const result = await response.json() as InstanceSearchResponse
      if (controller.signal.aborted) return
      setPage(result)
      setSearchedQuery(body)
    } catch (error) { if (!controller.signal.aborted) setError(errorMessage(error)) }
    finally { if (searchController.current === controller) setBusy(false) }
  }
  function start(append: boolean, request?: GenerateReportArgs) {
    if (new URLSearchParams(window.location.search).get("safe") === "1") throw new Error("Report execution is disabled by ?safe=1.")
    const sources = request?.instanceIds ?? appendReportSources(parseReportSources(explicit), selected)
    if (!sources.length) throw new Error("Select at least one source log.")
    const parameterText = request?.parameters !== undefined ? JSON.stringify(request.parameters, null, 2) : parameters
    const parsed = parseReportParameters(parameterText)
    const next = append && active ? { ...active, instanceIds: appendReportSources(active.instanceIds, sources) }
      : { panel, key: `${projectId}:${++sequence.current}`, instanceIds: sources, parameters: parsed, parameterText }
    if (request?.instanceIds) { setExplicit(sources.join("\n")); setSelected([]) }
    if (request?.parameters !== undefined) setParameters(parameterText)
    setError(""); setGeneration(next)
    return { ok: true as const, generation_id: next.key, status: "running" as const }
  }
  function generate(append: boolean) {
    try { start(append) } catch (error) { setError(errorMessage(error)) }
  }
  useImperativeHandle(handleRef, () => ({
    generate: args => start(false, args),
    read: args => {
      if (!active || active.key !== args.generationId) throw new Error("stale_state: Report generation was reset, replaced, or invalidated by recipe/parameter edits.")
      return reportOutput(active.key, hostRef.current?.read() ?? {
        status: "running", progress: "Initializing report…", scene: createInitialScene(),
      }, args)
    },
  }))
  return <div className="styled-scrollbar min-h-0 min-w-0 flex-1 space-y-4 overflow-auto p-4">
    <h2 className="text-sm font-semibold">Report sources</h2>
    <label className="block text-xs">Instance UUIDs or instance URLs<textarea aria-label="Report source logs" className={input} rows={3} value={explicit} onChange={event => setExplicit(event.target.value)} placeholder="One UUID or instance URL per line" /></label>
    <details className="rounded-md border border-border p-3">
      <summary className="cursor-pointer text-xs font-medium">Find logs with a search query</summary>
      <label className="mt-3 block text-xs">Search query JSON<textarea aria-label="Report search query" className={input} rows={4} value={query} onChange={event => { searchController.current?.abort(); setBusy(false); setQuery(event.target.value); setPage(null); setSearchedQuery(null) }} /></label>
      <button type="button" className={`${smallButton} mt-2`} disabled={busy} onClick={() => void search()}>Search logs</button>
      {busy && <p role="status" className="mt-2 text-xs">Searching logs…</p>}
      {page && <div className="mt-3 space-y-2">
        {!page.results.length && <p className="text-xs text-muted-foreground">No matching logs.</p>}
        {page.results.map(log => <label key={log.id} className="flex items-start gap-2 text-xs">
          <input type="checkbox" checked={selected.includes(log.id)} onChange={event => setSelected(current => event.target.checked ? appendReportSources(current, [log.id]) : current.filter(id => id !== log.id))} />
          <span>{log.name} · {log.guild_name || "No guild"} · {new Date(log.started_at).toLocaleDateString()}<span className="block font-mono text-muted-foreground">{log.id}</span></span>
        </label>)}
        <button type="button" className={smallButton} disabled={busy || !page.next} onClick={() => void search(true)}>Next page</button>
      </div>}
      <p className="mt-2 text-xs text-muted-foreground">{selected.length} search results selected across pages.</p>
      {!!selected.length && <button type="button" className={`${smallButton} mt-2`} onClick={() => setSelected([])}>Clear search selection</button>}
    </details>
    <label className="block text-xs">Parameters JSON (optional)<textarea aria-label="Report parameters" className={input} rows={2} value={parameters} onChange={event => setParameters(event.target.value)} placeholder="{}" /></label>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={smallButton} onClick={() => generate(false)}>Generate</button>
      <button type="button" className={smallButton} disabled={!active} onClick={() => generate(true)}>Append selected sources</button>
      <button type="button" className={smallButton} onClick={() => { setGeneration(null); setError("") }}>Reset</button>
    </div>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    {!active && generation && <p role="status" className="text-xs text-muted-foreground">Recipe or parameters changed. Generate a new report.</p>}
    {active && <ReportHost key={active.key} panel={active.panel} instanceIds={active.instanceIds} parameters={active.parameters} generationKey={active.key} handleRef={hostRef} />}
  </div>
}
