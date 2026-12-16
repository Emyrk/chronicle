import type { EventStreams, PanelStream } from "../../Guides/runtime/panelEvents"

export interface ReportParticipant {
  id: string
  streams: readonly PanelStream[]
  /** Omit to participate in every appended source. */
  sourceIds?: readonly string[]
}

export interface ReportRunnerOptions<TSource extends { id: string }, TResult> {
  reports: readonly ReportParticipant[]
  loadSource: (id: string, signal: AbortSignal) => Promise<TSource>
  loadStream: (id: string, stream: PanelStream, signal: AbortSignal) => Promise<Uint8Array>
  process: (report: ReportParticipant, source: TSource, streams: EventStreams, signal: AbortSignal) => Promise<void>
  reduce: (signal: AbortSignal) => Promise<TResult>
  signal?: AbortSignal
  onProgress?: (progress: { sourceId: string; reportId: string; completed: number; total: number }) => void
}

/** One generation session. Inputs are deduplicated; reports own their mutable state in the worker. */
export function createReportRunner<TSource extends { id: string }, TResult>(options: ReportRunnerOptions<TSource, TResult>) {
  const signal = options.signal ?? new AbortController().signal
  const queue: string[] = []
  const known = new Set<string>()
  const processed = new Map(options.reports.map(report => [report.id, new Set<string>()]))
  const downloads = new Map<string, Promise<Uint8Array>>()
  let completed = 0
  let failure: unknown
  let failed = false
  let active: Promise<TResult> | null = null
  let result: TResult
  let hasResult = false

  async function acquire(id: string, stream: PanelStream) {
    const key = JSON.stringify([id, stream])
    let pending = downloads.get(key)
    if (!pending) {
      pending = options.loadStream(id, stream, signal)
      downloads.set(key, pending)
    }
    return pending
  }

  async function run(): Promise<TResult> {
    try {
      while (completed < queue.length) {
        signal.throwIfAborted()
        const requestedId = queue[completed]
        const source = await options.loadSource(requestedId, signal)
        signal.throwIfAborted()
        // Deduplicate canonical aliases per report; another report may select a different alias.
        const participants = options.reports.filter(report => !processed.get(report.id)!.has(source.id) &&
          (!report.sourceIds || report.sourceIds.includes(requestedId) || report.sourceIds.includes(source.id)))
        if (participants.length) {
          const required = [...new Set(participants.flatMap(report => [...report.streams]))]
          const entries = await Promise.all(required.map(async stream => [stream, await acquire(source.id, stream)] as const))
          const streams: EventStreams = Object.fromEntries(entries)
          for (const report of participants) {
            signal.throwIfAborted()
            options.onProgress?.({ sourceId: source.id, reportId: report.id, completed, total: queue.length })
            const declared = Object.fromEntries(report.streams.map(stream => [stream, streams[stream]]))
            await options.process(report, source, declared, signal)
            processed.get(report.id)!.add(source.id)
          }
        }
        completed++
      }
      signal.throwIfAborted()
      result = await options.reduce(signal)
      signal.throwIfAborted()
      // A source can be appended while asynchronous reduction is finishing.
      if (completed < queue.length) return await run()
      hasResult = true
      return result
    } catch (error) {
      failed = true
      failure = error
      throw error
    }
  }

  return {
    append(ids: readonly string[]): Promise<TResult> {
      if (failed) return Promise.reject(failure)
      if (signal.aborted) return Promise.reject(signal.reason)
      for (const id of ids) if (!known.has(id)) { known.add(id); queue.push(id) }
      if (active) return active
      if (completed === queue.length && hasResult) return Promise.resolve(result)
      active = run().finally(() => { active = null })
      return active
    },
  }
}
