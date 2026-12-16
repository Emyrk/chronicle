import { describe, expect, it } from "vitest"
import { createInitialScene, applySceneBatch, UI_ROOT_ID } from "../Guides/protocol/scene"
import { parseGenerateReportArgs, parseReadReportArgs, reportOutput } from "./reportTools"

const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
describe("report MCP arguments", () => {
  it("accepts current preview settings or explicit UUIDs/JSON parameters", () => {
    expect(parseGenerateReportArgs({ expected_revision: 3 })).toEqual({ expectedRevision: 3 })
    expect(parseGenerateReportArgs({ expected_revision: 0, instance_ids: [id.toUpperCase()], parameters: { player_guids: ["A"], nested: null } })).toEqual({ expectedRevision: 0, instanceIds: [id], parameters: { player_guids: ["A"], nested: null } })
    expect(parseReadReportArgs({ generation_id: "report:1" })).toEqual({ generationId: "report:1", offset: 0, limit: 12000 })
  })
  it.each([
    null, {}, { expected_revision: -1 }, { expected_revision: 0.5 }, { expected_revision: 0, surprise: true },
    { expected_revision: 0, instance_ids: [] }, { expected_revision: 0, instance_ids: ["not-a-uuid"] },
    { expected_revision: 0, instance_ids: [id, id.toUpperCase()] }, { expected_revision: 0, instance_ids: Array(101).fill(id) },
    { expected_revision: 0, parameters: null }, { expected_revision: 0, parameters: [] },
    { expected_revision: 0, parameters: { value: Number.POSITIVE_INFINITY } },
    { expected_revision: 0, parameters: { value: "😀".repeat(4000) } },
  ])("rejects malformed generation arguments %#", input => {
    expect(() => parseGenerateReportArgs(input)).toThrow()
  })
  it.each([null, {}, { generation_id: "" }, { generation_id: "x", offset: -1 }, { generation_id: "x", offset: 100000001 }, { generation_id: "x", limit: 12001 }, { generation_id: "x", limit: 0 }, { generation_id: "x", extra: true }])("rejects malformed output arguments %#", input => {
    expect(() => parseReadReportArgs(input)).toThrow()
  })
})

describe("bounded retained report output", () => {
  it("reads running/error states without pretending they are successful results", () => {
    const args = { generationId: "g", offset: 0, limit: 100 }
    expect(reportOutput("g", { status: "running", progress: "Processing…", scene: createInitialScene() }, args)).toMatchObject({ status: "running", serialized_result: "", next_offset: null })
    expect(reportOutput("g", { status: "error", progress: "Stopped", error: "Lua failed", scene: createInitialScene() }, args)).toMatchObject({ ok: false, error: "Lua failed", status: "error" })
  })
  it("pages serialized results without mutating them and caps large scene text", () => {
    const scene = applySceneBatch(createInitialScene(), Array.from({ length: 3 }, (_, i) => ({ op: "create", id: `text-${i}`, kind: "text", parentId: UI_ROOT_ID, props: { x: 0, y: 0, text: "x".repeat(4000), fontSize: 14, color: "#ffffff", anchor: "top-left" } })))
    const result = { players: ["Alice", "Bob"], amount: 0.025 }
    const snapshot = { status: "ready" as const, progress: "Ready", result, scene }
    const before = JSON.stringify(snapshot.result)
    const first = reportOutput("g", snapshot, { generationId: "g", offset: 0, limit: 12 })
    const second = reportOutput("g", snapshot, { generationId: "g", offset: first.next_offset!, limit: 12000 })
    expect(first.serialized_result + second.serialized_result).toBe(before)
    expect(first.output.length).toBeLessThanOrEqual(8000)
    expect(first.output_truncated).toBe(true)
    expect(second.next_offset).toBeNull()
    expect(JSON.stringify(result)).toBe(before)
  })
})
