/// <reference lib="webworker" />
import { createGuideRuntimePool, type PanelSpellInfo } from "../../Guides/runtime/runtime"
import { createReportRuntime, type ReportValue } from "../../Guides/runtime/reportRuntime"
import { createStreamReplay } from "../../Guides/runtime/panelReplay"
import type { EventStreams } from "../../Guides/runtime/panelEvents"
import type { PanelUnits } from "../../Guides/runtime/panelUnits"
import type { PanelPackage } from "../../Guides/package/panelLoader"
import { splitBatchOperations } from "../../Guides/protocol/protocol"

export interface ReportSource {
  id: string
  name: string
  datasetId?: string
  encounters: Array<{ id: string; name: string }>
  units: PanelUnits
}

export type ReportCommand =
  | { type: "initialize"; reports: Array<{ id: string; panel: PanelPackage; parameters: unknown }> }
  | { type: "process"; reportId: string; source: ReportSource; streams: EventStreams }
  | { type: "reduce" }
  | { type: "view"; reportId: string; result: unknown }
  | { type: "click"; reportId: string; nodeId: string }
  | { type: "close"; reportId: string; nodeId: string }
  | { type: "resize"; reportId: string; width: number; height: number }

/** One worker and Lua VM per generation. Every report is a private module scope in that VM. */
export function createReportWorkerHandler(send: (message: unknown) => void) {
  const pool = createGuideRuntimePool()
  const reports = new Map<string, { runtime: ReturnType<typeof createReportRuntime>; panel: PanelPackage; payloads: ReportValue[] }>()
  const pendingSpells = new Map<number, (answers: Array<{ id: number; spell: PanelSpellInfo | null }>) => void>()
  let nextSpellRequest = 0
  let queue = Promise.resolve()
  let failed = false

  function flush(reportId: string, operations: ReturnType<ReturnType<typeof createReportRuntime>["flush"]>) {
    for (const chunk of splitBatchOperations(operations)) send({ type: "scene", reportId, operations: chunk })
  }

  async function drainSpells(reportId: string, runtime: ReturnType<typeof createReportRuntime>, datasetId?: string) {
    for (;;) {
      const ids = runtime.takeSpellRequests()
      if (!ids.length) return
      const requestId = ++nextSpellRequest
      const answers = await new Promise<Array<{ id: number; spell: PanelSpellInfo | null }>>(resolve => {
        pendingSpells.set(requestId, resolve)
        send({ type: "spell-request", requestId, reportId, datasetId, ids })
      })
      runtime.deliverSpells(answers)
    }
  }

  async function execute(command: ReportCommand): Promise<unknown> {
    if (failed) throw new Error("Report generation failed. Start a fresh generation.")
    if (command.type === "initialize") {
      for (const definition of command.reports) {
        if (reports.has(definition.id)) throw new Error("Duplicate local report identity")
        const { panel } = definition
        const runtime = createReportRuntime({ entrypoint: panel.entrypoint, sources: panel.sources,
          panelStreams: panel.streams, capabilities: panel.capabilities }, pool)
        // The runtime validates the complete JSON value before evaluating it in Lua.
        runtime.initialize(definition.parameters as ReportValue)
        reports.set(definition.id, { runtime, panel, payloads: [] })
      }
      return null
    }
    if (command.type === "reduce") {
      return Object.fromEntries([...reports].map(([id, report]) => [id, report.runtime.reduce(report.payloads)]))
    }
    const report = reports.get(command.reportId)
    if (!report) throw new Error("Unknown local report")
    const { runtime, panel } = report
    if (command.type === "process") {
      const { source, streams } = command
      runtime.beginInstance({ id: source.id, name: source.name, datasetId: source.datasetId ?? null, encounters: source.encounters }, source.units)
      const entries = Object.entries(streams).map(([stream, data]) => {
        if (!panel.streams.includes(stream as typeof panel.streams[number]) || !(data instanceof Uint8Array)) throw new Error("Undeclared report stream")
        return { stream: stream as typeof panel.streams[number], data }
      })
      if (entries.length !== panel.streams.length) throw new Error("Missing declared report stream")
      const selected = new Set(source.encounters.map(encounter => encounter.id))
      const replay = createStreamReplay(entries, { selected, selectedOnly: panel.streamScope === "selection" })
      let current: { id: string; name: string } | undefined
      let events = 0
      if (runtime.stopEventsRequested()) replay.finish()
      replay.run((stream, event, encounterId) => {
        if (current?.id !== encounterId) {
          if (current) runtime.encounterEnd(current)
          current = source.encounters.find(encounter => encounter.id === encounterId) ?? { id: encounterId, name: encounterId }
          runtime.encounterStart(current)
        }
        if (panel.maxEvents !== undefined && events >= panel.maxEvents) throw new Error(`Report exceeded its max_events (${panel.maxEvents})`)
        runtime.panelStreamEvent(stream, event, encounterId, selected.has(encounterId))
        events++
        if (events % 1000 === 0) send({ type: "progress", reportId: command.reportId, sourceId: source.id, events })
        if (runtime.stopEventsRequested()) replay.finish()
      })
      if (current) runtime.encounterEnd(current)
      await drainSpells(command.reportId, runtime, source.datasetId)
      runtime.panelComplete()
      await drainSpells(command.reportId, runtime, source.datasetId)
      report.payloads.push(runtime.completeInstance())
      send({ type: "progress", reportId: command.reportId, sourceId: source.id, events })
      return null
    }
    if (command.type === "view") {
      send({ type: "scene-reset", reportId: command.reportId })
      flush(command.reportId, runtime.view(command.result as ReportValue))
    } else if (command.type === "click") runtime.event({ id: command.nodeId, event: "click" })
    else if (command.type === "close") runtime.close(command.nodeId)
    else if (command.type === "resize") runtime.resize(command.width, command.height)
    // The view starts a separate scope with no units or event-stream acquisition.
    await drainSpells(command.reportId, runtime)
    flush(command.reportId, runtime.flush())
    return null
  }

  return (input: { rpcId?: number; command?: ReportCommand; type?: string; requestId?: number; answers?: Array<{ id: number; spell: PanelSpellInfo | null }> }) => {
    if (input.type === "spell-info") {
      const resolve = pendingSpells.get(input.requestId!)
      if (resolve) { pendingSpells.delete(input.requestId!); resolve(input.answers ?? []) }
      return
    }
    if (!input.command || typeof input.rpcId !== "number") return
    const { command, rpcId } = input
    queue = queue.then(async () => {
      try { send({ type: "response", rpcId, value: await execute(command) }) }
      catch (error) {
        failed = true
        send({ type: "response", rpcId, error: error instanceof Error ? error.message : "Report execution failed" })
      }
    })
  }
}

const scope = typeof self === "undefined" ? null : self as DedicatedWorkerGlobalScope
if (scope) {
  const handle = createReportWorkerHandler(message => scope.postMessage(message))
  scope.onmessage = event => handle(event.data)
}
