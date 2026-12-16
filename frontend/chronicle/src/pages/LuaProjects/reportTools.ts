import { describeScene } from "./previewRun"
import type { RetainedScene } from "../Guides/protocol/types"

export type GenerateReportArgs = { expectedRevision: number; instanceIds?: string[]; parameters?: Record<string, unknown> }
export type ReadReportArgs = { generationId: string; offset: number; limit: number }
export type ReportSnapshot = { status: "running" | "ready" | "error"; progress: string; error?: string; result?: unknown; scene: RetainedScene }
export interface ReportPreviewHandle {
  generate(args: GenerateReportArgs): { ok: true; generation_id: string; status: "running" }
  read(args: ReadReportArgs): ReturnType<typeof reportOutput>
}

function object(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) throw new Error("Invalid report tool arguments.")
  return value as Record<string, unknown>
}

/** Mirror server validation. Tool input cannot bypass the visible source/parameter rules. */
export function parseGenerateReportArgs(value: unknown): GenerateReportArgs {
  const input = object(value, ["expected_revision", "instance_ids", "parameters"])
  if (!Number.isSafeInteger(input.expected_revision) || (input.expected_revision as number) < 0) throw new Error("expected_revision is required.")
  let instanceIds: string[] | undefined
  if (input.instance_ids !== undefined) {
    if (!Array.isArray(input.instance_ids) || !input.instance_ids.length || input.instance_ids.length > 100 || input.instance_ids.some(id => typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) throw new Error("instance_ids must contain 1 to 100 unique UUIDs.")
    instanceIds = input.instance_ids.map(id => (id as string).toLowerCase())
    if (new Set(instanceIds).size !== instanceIds.length) throw new Error("instance_ids must be unique.")
  }
  let parameters: Record<string, unknown> | undefined
  if (input.parameters !== undefined) {
    parameters = object(input.parameters, Object.keys(input.parameters as object))
    const json = JSON.stringify(parameters, (_key, item: unknown) => {
      if (item === undefined || typeof item === "function" || typeof item === "symbol" || (typeof item === "number" && !Number.isFinite(item))) throw new Error("parameters must be JSON-compatible.")
      return item
    })
    if (new TextEncoder().encode(json).length > 16_000) throw new Error("parameters exceeds 16000 bytes.")
    parameters = JSON.parse(json) as Record<string, unknown>
  }
  return { expectedRevision: input.expected_revision as number, instanceIds, parameters }
}

export function parseReadReportArgs(value: unknown): ReadReportArgs {
  const input = object(value, ["generation_id", "offset", "limit"])
  if (typeof input.generation_id !== "string" || !input.generation_id.trim() || input.generation_id.length > 200) throw new Error("generation_id is required.")
  const offset = input.offset === undefined ? 0 : input.offset, limit = input.limit === undefined ? 12_000 : input.limit
  if (!Number.isSafeInteger(offset) || (offset as number) < 0 || (offset as number) > 100_000_000) throw new Error("offset must be between 0 and 100000000.")
  if (!Number.isSafeInteger(limit) || (limit as number) < 1 || (limit as number) > 12_000) throw new Error("limit must be between 1 and 12000.")
  return { generationId: input.generation_id, offset: offset as number, limit: limit as number }
}

/** Read the retained result, never execute Lua or fetch streams. Slices are text, not standalone JSON. */
export function reportOutput(generationId: string, snapshot: ReportSnapshot, args: ReadReportArgs) {
  const json = snapshot.result === undefined ? "" : JSON.stringify(snapshot.result)
  const described = describeScene(snapshot.scene)
  const end = Math.min(json.length, args.offset + args.limit)
  return {
    ok: snapshot.status !== "error", generation_id: generationId, status: snapshot.status,
    progress: snapshot.progress.slice(0, 1000), ...(snapshot.error && { error: snapshot.error.slice(0, 2000) }),
    output: described.output.slice(0, 8000), output_truncated: described.truncated || described.output.length > 8000,
    serialized_result: json.slice(args.offset, end), result_offset: args.offset, result_total_chars: json.length,
    next_offset: end < json.length ? end : null,
  }
}
