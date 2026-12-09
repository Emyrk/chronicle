import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react"
import { spellQueryOptions } from "@/api/queries"
import type { WoWParsedInstance } from "@/api/typesGenerated"
import { useQueryClient } from "@tanstack/react-query"
import { GuideUiScene } from "../../Guides/protocol/GuideUiScene"
import { applySceneBatch, createInitialScene } from "../../Guides/protocol/scene"
import type { PanelPackage } from "../../Guides/package/panelLoader"
import { buildPanelUnits } from "../../Guides/runtime/panelUnits"
import { resolveInstanceUnits } from "../../Instance/instanceUnits"
import { fetchPreviewStream } from "../previewStream"
import { createReportRunner } from "./reportRunner"
import type { ReportCommand, ReportSource } from "./reportWorker"

import type { ReportSnapshot } from "../reportTools"

export interface ReportHostHandle { read(): ReportSnapshot }

export interface ReportHostProps {
  panel: PanelPackage
  instanceIds: readonly string[]
  parameters: unknown
  generationKey: string
  handleRef?: Ref<ReportHostHandle>
}

const reportId = "preview"
const noAssets = new Map<string, string>()

/** Browser-only generation and a fresh result viewer. No hosted artifact storage in this PoC. */
export function ReportHost({ panel, instanceIds, parameters, generationKey, handleRef }: ReportHostProps) {
  const queryClient = useQueryClient()
  const [scene, setScene] = useState(createInitialScene)
  const sceneRef = useRef(scene)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("Initializing report…")
  const [busy, setBusy] = useState(true)
  const [result, setResult] = useState<unknown>()
  const [viewKey, setViewKey] = useState(0)
  const sessionRef = useRef<{ append: (ids: readonly string[]) => void; cancel: () => void; command: (command: ReportCommand) => Promise<unknown> } | null>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const parametersKey = JSON.stringify(parameters)
  const sourceKey = JSON.stringify(instanceIds)
  const safeMode = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("safe") === "1"

  useImperativeHandle(handleRef, () => ({
    read: () => ({ status: error || safeMode ? "error" : busy ? "running" : "ready", progress: status,
      ...(error || safeMode ? { error: error || "Report execution is disabled by ?safe=1." } : {}),
      ...(result !== undefined ? { result } : {}), scene }),
  }), [busy, error, result, safeMode, scene, status])

  useEffect(() => {
    if (safeMode) { setBusy(false); setStatus("Report execution is disabled by ?safe=1."); return }
    const abort = new AbortController()
    const worker = new Worker(new URL("./reportWorker.ts", import.meta.url), { type: "module" })
    const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
    let nextId = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let revision = 0
    const resetScene = () => { sceneRef.current = createInitialScene(); setScene(sceneRef.current) }
    resetScene(); setError(""); setResult(undefined); setBusy(true)

    function fail(message: string) {
      if (abort.signal.aborted) return
      abort.abort(new Error(message))
      worker.terminate()
      clearTimeout(timer)
      for (const waiter of pending.values()) waiter.reject(new Error(message))
      pending.clear()
      setBusy(false); setError(message); setResult(undefined); resetScene()
    }
    function watchdog() {
      clearTimeout(timer)
      if (pending.size) timer = setTimeout(() => fail("Report worker made no progress. Reset and start a new generation."), 15_000)
    }
    const command = (value: ReportCommand): Promise<unknown> => {
      if (abort.signal.aborted) return Promise.reject(abort.signal.reason)
      const rpcId = ++nextId
      const promise = new Promise<unknown>((resolve, reject) => pending.set(rpcId, { resolve, reject }))
      worker.postMessage({ rpcId, command: value })
      watchdog()
      return promise
    }
    worker.onerror = event => fail(event.message || "Report worker failed")
    worker.onmessage = ({ data }) => {
      if (abort.signal.aborted || !data || typeof data !== "object") return
      watchdog()
      if (data.type === "response") {
        const waiter = pending.get(data.rpcId)
        if (!waiter) return
        pending.delete(data.rpcId); watchdog()
        if (typeof data.error === "string") { waiter.reject(new Error(data.error)); return }
        waiter.resolve(data.value)
      } else if (data.type === "progress") {
        setStatus(`Processing ${data.sourceId}: ${Number(data.events).toLocaleString()} events`)
      } else if (data.type === "scene-reset") resetScene()
      else if (data.type === "scene") {
        try {
          // Validate synchronously, not inside a deferred React state updater.
          sceneRef.current = applySceneBatch(sceneRef.current, data.operations)
          setScene(sceneRef.current)
        } catch { fail("Invalid report viewer output") }
      } else if (data.type === "spell-request") {
        const ids: number[] = Array.isArray(data.ids) ? data.ids : []
        if (ids.some(id => !Number.isInteger(id) || id < 1)) { fail("Invalid report spell lookup"); return }
        void Promise.all(ids.map(async id => {
          try {
            const spell = await queryClient.fetchQuery(spellQueryOptions(String(id), data.datasetId))
            const name = spell.name?.["0"]
            return { id, spell: name ? { id, name, rank: spell.subtext?.["0"] || undefined, icon: spell.spell_icon?.TextureFilename?.toLowerCase() || undefined } : null }
          } catch { return { id, spell: null } }
        })).then(answers => { if (!abort.signal.aborted) { watchdog(); worker.postMessage({ type: "spell-info", requestId: data.requestId, answers }) } })
      }
    }

    const ready = command({ type: "initialize", reports: [{ id: reportId, panel, parameters: JSON.parse(parametersKey) }] })
    // Observe initialization immediately, including a failure before source acquisition finishes.
    void ready.catch(error => fail(error instanceof Error ? error.message : "Report initialization failed"))
    const runner = createReportRunner<ReportSource, unknown>({
      reports: [{ id: reportId, streams: panel.streams }], signal: abort.signal,
      loadSource: async (id, signal) => {
        const response = await fetch(`/api/v1/raidlogs/instances/${encodeURIComponent(id)}`, { signal, credentials: "same-origin" })
        if (!response.ok) throw new Error(`Instance ${id} unavailable (${response.status})`)
        const instance = await response.json() as WoWParsedInstance
        const encounters = instance.encounters?.map(encounter => ({ id: encounter.id, name: encounter.name })) ?? []
        if (!encounters.length) throw new Error(`Instance ${id} has no encounters`)
        return { id: instance.id, name: instance.name, datasetId: instance.dataset_id ?? undefined, encounters,
          units: buildPanelUnits(instance.players, resolveInstanceUnits(instance.units, instance.names_by_entry, instance.summons_by_owner)) }
      },
      loadStream: (id, stream, signal) => fetchPreviewStream(id, stream, { signal }),
      process: async (_report, source, streams) => {
        await ready
        await command({ type: "process", reportId, source, streams })
      },
      reduce: async () => { await ready; setStatus("Reducing results…"); return command({ type: "reduce" }) },
      onProgress: ({ sourceId, completed, total }) => setStatus(`Log ${completed + 1} of ${total}: ${sourceId}`),
    })
    sessionRef.current = {
      append: ids => {
        const current = ++revision
        setBusy(true); setResult(undefined)
        void runner.append(ids).then(async results => {
          if (abort.signal.aborted || current !== revision) return
          const value = (results as Record<string, unknown>)[reportId]
          await command({ type: "view", reportId, result: value })
          if (abort.signal.aborted || current !== revision) return
          setResult(value); setBusy(false); setStatus("Result ready · viewed without source processing"); setViewKey(key => key + 1)
        }).catch(error => fail(error instanceof Error ? error.message : "Report generation failed"))
      },
      cancel: () => fail("Generation cancelled. Reset to start again."),
      command,
    }
    return () => {
      abort.abort(new Error("Report generation disposed")); worker.terminate(); clearTimeout(timer)
      for (const waiter of pending.values()) waiter.reject(new Error("Report generation disposed"))
      pending.clear(); sessionRef.current = null
    }
  }, [panel, parametersKey, generationKey, queryClient, safeMode])

  useEffect(() => { sessionRef.current?.append(JSON.parse(sourceKey) as string[]) }, [sourceKey, panel, parametersKey, generationKey, safeMode])
  useEffect(() => {
    const element = canvasRef.current
    if (!element || !sessionRef.current || busy || error) return
    const observer = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect
      void sessionRef.current?.command({ type: "resize", reportId, width, height }).catch(() => {})
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [viewKey, busy, error])

  function interact(command: ReportCommand) {
    void sessionRef.current?.command(command).catch(error => setError(error instanceof Error ? error.message : "Viewer interaction failed"))
  }
  return <section className="flex min-h-0 flex-1 flex-col gap-3" aria-label="Report generation and result">
    <div className="flex items-center justify-between gap-3 text-xs">
      <span role="status">{status}</span>
      {busy && !safeMode && <button type="button" className="rounded border border-border px-3 py-1.5 hover:bg-accent" onClick={() => sessionRef.current?.cancel()}>Cancel generation</button>}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div ref={canvasRef} className="styled-scrollbar relative min-h-[320px] flex-1 overflow-auto rounded-md border border-border bg-background">
      <div className="relative" style={{ width: scene.canvas.width ?? "100%", height: scene.canvas.height ?? "100%", minWidth: "100%", minHeight: 320 }}>
        <GuideUiScene scene={scene} assets={noAssets} onNodeClick={node => interact({ type: "click", reportId, nodeId: node.id })} onBreakoutClose={node => interact({ type: "close", reportId, nodeId: node.id })} />
      </div>
    </div>
    {result !== undefined && <details className="text-xs"><summary className="cursor-pointer text-muted-foreground">Serialized result · generator working state is not included</summary><pre className="styled-scrollbar mt-2 max-h-64 overflow-auto rounded border border-border p-3">{JSON.stringify(result, null, 2)}</pre></details>}
    <p className="text-[11px] text-muted-foreground">PoC: working state and results live in this tab. Hosted saving and share links are not implemented.</p>
  </section>
}
