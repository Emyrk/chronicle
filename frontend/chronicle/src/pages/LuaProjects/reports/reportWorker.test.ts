import { create, toBinary } from "@bufbuild/protobuf"
import { describe, expect, it } from "vitest"
import { DamageSchema } from "@/api/proto/chronicle_pb"
import type { PanelPackage } from "../../Guides/package/panelLoader"
import { createReportWorkerHandler, type ReportCommand, type ReportSource } from "./reportWorker"

function varint(value: number): number[] {
  const bytes: number[] = []
  do { const byte = value % 128; value = Math.floor(value / 128); bytes.push(byte | (value ? 128 : 0)) } while (value)
  return bytes
}
function damage(amount: number) {
  const encoded = toBinary(DamageSchema, create(DamageSchema, { caster: "0xA", target: "0xB", amount }))
  const message = [...varint(encoded.length), ...encoded]
  return new Uint8Array([...varint(1), 101, ...varint(1), ...varint(1), ...varint(message.length), ...message])
}
const lua = `
local damage = require("chronicle.v1.events.damage")
damage.onEvent(function(e)
  local state, shared = Report.GetState(), Report.GetShared()
  state.total = state.total + e.amount
  shared.total = shared.total + e.amount
end)
Report:Register({
  initShared = function() return {total=0} end,
  initInstance = function(source, shared) return {id=source.id,total=0} end,
  completeInstance = function(state) return state end,
  reduce = function(shared, payloads) return {total=shared.total, count=#payloads} end,
  view = function(result)
    local label = CreateFrame("FontString", "out", UIParent)
    label:SetText(tostring(result.total))
    local button = CreateFrame("Button", "show", UIParent)
    button:SetScript("OnClick", function() label:SetText("clicked " .. result.count) end)
  end,
})`
const panel = (source = lua): PanelPackage => ({ name: "Test report", entrypoint: "main.lua", sources: { "main.lua": source }, streams: ["damage"], streamScope: "selection", filterMode: "none", capabilities: ["ui", "input"], assets: new Map() })
const source = (id: string): ReportSource => ({ id, name: id, encounters: [{ id: "e", name: "Encounter" }], units: {} })

function harness() {
  let next = 0
  const waiters = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
  const messages: Array<Record<string, unknown>> = []
  const handle = createReportWorkerHandler(value => {
    const message = value as Record<string, unknown>
    messages.push(message)
    if (message.type === "response") {
      const waiter = waiters.get(message.rpcId as number)!
      waiters.delete(message.rpcId as number)
      if (message.error) waiter.reject(new Error(String(message.error)))
      else waiter.resolve(message.value)
    } else if (message.type === "spell-request") {
      const ids = message.ids as number[]
      handle({ type: "spell-info", requestId: message.requestId as number, answers: ids.map(id => ({ id, spell: { id, name: "Resolved spell" } })) })
    }
  })
  return {
    messages,
    rpc(command: ReportCommand) {
      const rpcId = ++next
      return new Promise<unknown>((resolve, reject) => { waiters.set(rpcId, { resolve, reject }); handle({ rpcId, command }) })
    },
  }
}

describe("report worker integration", () => {
  it("processes real stream bytes, reduces independent report state, appends and opens a fresh interactive viewer", async () => {
    const { rpc, messages } = harness()
    await rpc({ type: "initialize", reports: [{ id: "A", panel: panel(), parameters: {} }, { id: "B", panel: panel(), parameters: {} }] })
    for (const [id, amount] of [["one", 5], ["two", 7]] as const) {
      for (const reportId of ["A", "B"]) await rpc({ type: "process", reportId, source: source(id), streams: { damage: damage(amount) } })
    }
    expect(await rpc({ type: "reduce" })).toEqual({ A: { total: 12, count: 2 }, B: { total: 12, count: 2 } })
    await rpc({ type: "view", reportId: "A", result: { total: 12, count: 2 } })
    await rpc({ type: "click", reportId: "A", nodeId: "show" })
    expect(JSON.stringify(messages)).toContain("clicked 2")
    await rpc({ type: "process", reportId: "A", source: source("three"), streams: { damage: damage(3) } })
    expect(await rpc({ type: "reduce" })).toEqual({ A: { total: 15, count: 3 }, B: { total: 12, count: 2 } })
  })

  it("drains asynchronous panel spell callbacks before emitting an instance payload", async () => {
    const { rpc } = harness()
    const script = lua.replace("state.total = state.total + e.amount", 'Chronicle.GetSpell(42, function(spell) state.total = 99; shared.total = 99 end)')
    await rpc({ type: "initialize", reports: [{ id: "A", panel: panel(script), parameters: {} }] })
    await rpc({ type: "process", reportId: "A", source: source("one"), streams: { damage: damage(5) } })
    expect(await rpc({ type: "reduce" })).toEqual({ A: { total: 99, count: 1 } })
  })

  it("honors StopEvents in initialization without affecting another report", async () => {
    const { rpc } = harness()
    const stopped = lua.replace("return {id=source.id,total=0}", "Panel:StopEvents(); return {id=source.id,total=0}")
    await rpc({ type: "initialize", reports: [{ id: "A", panel: panel(stopped), parameters: {} }, { id: "B", panel: panel(), parameters: {} }] })
    for (const reportId of ["A", "B"]) await rpc({ type: "process", reportId, source: source("one"), streams: { damage: damage(5) } })
    expect(await rpc({ type: "reduce" })).toEqual({ A: { total: 0, count: 1 }, B: { total: 5, count: 1 } })
  })

  it("rejects undeclared and missing streams", async () => {
    const { rpc } = harness()
    await rpc({ type: "initialize", reports: [{ id: "A", panel: panel(), parameters: {} }] })
    await expect(rpc({ type: "process", reportId: "A", source: source("one"), streams: {} })).rejects.toThrow("Missing declared")
  })
})
