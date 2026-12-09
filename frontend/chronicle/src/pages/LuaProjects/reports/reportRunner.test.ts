import { describe, expect, it, vi } from "vitest"
import { createReportRunner } from "./reportRunner"

const bytes = new Uint8Array([1])

describe("report generation orchestration", () => {
  it("runs log-major serially and acquires overlapping streams once", async () => {
    const trace: string[] = []
    const loadStream = vi.fn(async (_id: string, stream: string) => { trace.push(`fetch:${stream}`); return bytes })
    let processing = false
    const runner = createReportRunner({
      reports: [{ id: "A", streams: ["damage", "aura"] }, { id: "B", streams: ["damage"] }],
      loadSource: async id => ({ id }), loadStream,
      process: async (report, source, streams) => {
        expect(processing).toBe(false); processing = true
        expect(Object.keys(streams)).toEqual(report.streams)
        trace.push(`${source.id}:${report.id}`)
        await Promise.resolve(); processing = false
      },
      reduce: async () => { trace.push("reduce"); return { A: 1, B: 2 } },
    })
    expect(await runner.append(["one", "two"])).toEqual({ A: 1, B: 2 })
    expect(trace.filter(entry => !entry.startsWith("fetch:"))).toEqual(["one:A", "one:B", "two:A", "two:B", "reduce"])
    expect(loadStream).toHaveBeenCalledTimes(4)
    await runner.append(["one", "two", "three"])
    expect(loadStream).toHaveBeenCalledTimes(6)
    expect(trace.filter(entry => entry === "one:A")).toHaveLength(1)
  })

  it("handles heterogeneous selections and a mid-run append without reordering", async () => {
    const trace: string[] = []
    let release!: () => void
    const barrier = new Promise<void>(resolve => { release = resolve })
    const runner = createReportRunner({
      reports: [{ id: "A", streams: ["damage"], sourceIds: ["one", "three"] }, { id: "B", streams: ["aura"], sourceIds: ["two", "three"] }],
      loadSource: async id => ({ id }), loadStream: async () => bytes,
      process: async (report, source) => { trace.push(`${source.id}:${report.id}`); if (source.id === "one") await barrier },
      reduce: async () => { trace.push("reduce"); return {} },
    })
    const first = runner.append(["one", "two"])
    const second = runner.append(["one", "three"])
    release()
    await Promise.all([first, second])
    expect(trace).toEqual(["one:A", "two:B", "three:A", "three:B", "reduce"])
  })

  it("stops on failure instead of reducing partial state or retrying mutated state", async () => {
    const reduce = vi.fn(async () => ({}))
    const process = vi.fn(async () => { throw new Error("bad source") })
    const runner = createReportRunner({ reports: [{ id: "A", streams: [] }], loadSource: async id => ({ id }), loadStream: async () => bytes, process, reduce })
    await expect(runner.append(["one", "two"])).rejects.toThrow("bad source")
    await expect(runner.append(["three"])).rejects.toThrow("bad source")
    expect(process).toHaveBeenCalledTimes(1)
    expect(reduce).not.toHaveBeenCalled()
  })

  it("processes canonical aliases once per eligible report while sharing downloads", async () => {
    const process = vi.fn(async (report: { id: string }) => { expect(report.id).toMatch(/^[AB]$/) })
    const loadStream = vi.fn(async () => bytes)
    const runner = createReportRunner({ reports: [
      { id: "A", streams: ["damage"], sourceIds: ["alias-a"] },
      { id: "B", streams: ["damage"], sourceIds: ["alias-b"] },
    ], loadSource: async () => ({ id: "canonical" }), loadStream, process, reduce: async () => ({}) })
    await runner.append(["alias-a"])
    await runner.append(["alias-b"])
    expect(process.mock.calls.map(([report]) => report.id)).toEqual(["A", "B"])
    expect(loadStream).toHaveBeenCalledTimes(1)
  })

  it("does not reduce after cancellation", async () => {
    const abort = new AbortController()
    const reduce = vi.fn(async () => ({}))
    const runner = createReportRunner({ reports: [{ id: "A", streams: ["damage"] }], signal: abort.signal,
      loadSource: async id => ({ id }), loadStream: async () => { abort.abort(); return bytes }, process: vi.fn(), reduce })
    await expect(runner.append(["one"])).rejects.toThrow()
    expect(reduce).not.toHaveBeenCalled()
  })
})
