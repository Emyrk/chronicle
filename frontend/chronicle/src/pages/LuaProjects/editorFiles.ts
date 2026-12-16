import { unzip, type Unzipped } from "fflate"
import { inspectArchive, normalizeExtractedFiles } from "../Guides/package/archive"
import type { PanelPackage } from "../Guides/package/panelLoader"
import { PANEL_REPLAY_MODES, replayDebounceError, PANEL_STREAM_SCOPES, PANEL_STREAMS, type PanelReplayMode, type PanelStream, type PanelStreamScope } from "../Guides/runtime/panelEvents"
import { PANEL_FILTER_MODES, type PanelFilterMode } from "../Guides/runtime/panelFilters"
import { MODULE_ICON_NAMES } from "./moduleIcons"
import type { LuaProject } from "./api"

const encoder = new TextEncoder()
const decoder = new TextDecoder("utf-8", { fatal: true })
const maxZipBytes = 8 * 1024 * 1024
const maxLuaBytes = 64 * 1024
const maxManifestBytes = 32 * 1024
const maxReadmeBytes = 64 * 1024
const editorPaths = new Set(["project.json", "main.lua", "README.md"])

/** An empty readme means the package has no README.md. */
export type EditorFiles = { manifest: string; lua: string; readme: string }

/** Only the files this editor can round-trip are accepted. Never discard an unseen file on save. */
export async function readLuaDraftZip(bytes: Uint8Array, project: Pick<LuaProject, "kind" | "name" | "slug">): Promise<EditorFiles> {
  if (bytes.byteLength > maxZipBytes) throw new Error("Draft ZIP exceeds 8 MiB.")
  const index = inspectArchive(bytes.slice())
  if (index.entries.some(entry => !editorPaths.has(entry.path) || entry.path !== entry.archivePath)) {
    throw new Error("This editor supports drafts containing only project.json, main.lua and README.md. Download and edit other packages locally.")
  }
  const expanded = await new Promise<Unzipped>((resolve, reject) => unzip(bytes.slice(), (error, result) => error ? reject(error) : resolve(result)))
  const files = normalizeExtractedFiles(index, expanded)
  const manifest = files.get("project.json")
  const lua = files.get("main.lua")
  if (!manifest || !lua) throw new Error("Draft is missing project.json or main.lua.")
  const readme = files.get("README.md")
  if (manifest.length > maxManifestBytes || lua.length > maxLuaBytes || (readme?.length ?? 0) > maxReadmeBytes) throw new Error("Draft source exceeds the editor limits.")
  const result = { manifest: decoder.decode(manifest), lua: decoder.decode(lua), readme: readme ? decoder.decode(readme) : "" }
  validateEditorFiles(project, result)
  return result
}

/** A new module's starting point: a hello-world panel that runs as is, with pointers to the next step. */
export function initialEditorFiles(project: Pick<LuaProject, "kind" | "name" | "slug">): EditorFiles {
  if (project.kind === "report") return initialReportFiles(project)
  return {
    manifest: JSON.stringify({ manifest_version: 1, kind: project.kind, name: project.name, slug: project.slug,
      entrypoint: "main.lua", capabilities: ["ui"], streams: [], filter_mode: "none", assets: [] }, null, 2) + "\n",
    lua: `-- ${project.name}
-- main.lua runs once when the panel opens. Create your frames here.

local title = CreateFrame("FontString", "title", UIParent)
title:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 12, -12)
title:SetFontSize(20)
title:SetColor(1, 0.82, 0)
title:SetText("Hello, world!")

local hint = CreateFrame("FontString", "hint", UIParent)
hint:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 12, -44)
hint:SetText("Edit main.lua, then press Run preview to see your changes.")

-- Next step: add "damage" to "streams" in project.json, then count events:
--
-- local damage = require("chronicle.v1.events.damage")
-- local total = 0
-- damage.onEvent(function(event) total = total + event.amount end)
-- damage.onComplete(function() title:SetText("Total damage: " .. total) end)
`,
    readme: `# ${project.name}

Describe what this module shows and how to use it. This README appears on the module's page.

## Files

- \`main.lua\` draws the panel. It starts as a hello-world example.
- \`project.json\` says what the panel needs, such as the event streams it reads.
- \`README.md\` is this page.

See the Module API reference for every event, frame and method.
`,
  }
}

function assertStringList(value: unknown, allowed: readonly string[], label: string) {
  if (!Array.isArray(value) || value.some(item => typeof item !== "string" || !allowed.includes(item)) ||
    new Set(value).size !== value.length) throw new Error(`Invalid ${label} in project.json. Use distinct values from: ${allowed.join(", ")}.`)
}

/** Mirrors the upload contract for the deliberately limited two-file editor. */
export function validateEditorFiles(project: Pick<LuaProject, "kind" | "name" | "slug">, files: EditorFiles): void {
  if (project.kind !== "panel" && project.kind !== "report") throw new Error("The browser editor supports panel and report projects only.")
  if (!files.lua || files.lua.includes("\0") || encoder.encode(files.lua).length > maxLuaBytes) {
    throw new Error("main.lua must be nonempty, NUL-free, and at most 64 KiB.")
  }
  if (encoder.encode(files.manifest).length > maxManifestBytes) throw new Error("project.json exceeds 32 KiB.")
  if (files.readme.includes("\0") || encoder.encode(files.readme).length > maxReadmeBytes) throw new Error("README.md must be NUL-free and at most 64 KiB.")
  let parsed: unknown
  try { parsed = JSON.parse(files.manifest) } catch { throw new Error("project.json must contain valid JSON.") }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("project.json must be an object.")
  const manifest = parsed as Record<string, unknown>
  const fields = ["manifest_version", "kind", "name", "slug", "entrypoint", "capabilities", "streams", "stream_scope", "filter_mode", "max_events", "replay", "replay_debounce_ms", "assets", "icon"]
  if (Object.keys(manifest).some(key => !fields.includes(key)) || manifest.manifest_version !== 1 ||
    manifest.kind !== project.kind || manifest.name !== project.name || manifest.slug !== project.slug ||
    manifest.entrypoint !== "main.lua") {
    throw new Error("project.json must match this project's kind, name and slug, use manifest_version 1 and main.lua, with no unknown fields.")
  }
  if (project.kind === "report" && (manifest.replay !== undefined || manifest.replay_debounce_ms !== undefined ||
    (manifest.filter_mode !== undefined && manifest.filter_mode !== "none"))) {
    throw new Error("Report modules do not support replay or active panel filters.")
  }
  if (manifest.icon !== undefined && (typeof manifest.icon !== "string" || !MODULE_ICON_NAMES.includes(manifest.icon))) {
    throw new Error(`Unknown icon in project.json. Use a name from the icon list in the Module API reference, such as "swords" or "heart-pulse".`)
  }
  assertStringList(manifest.capabilities, ["ui", "input"], "capabilities")
  assertStringList(manifest.streams, PANEL_STREAMS, "streams")
  if (manifest.stream_scope !== undefined && !PANEL_STREAM_SCOPES.includes(manifest.stream_scope as PanelStreamScope)) {
    throw new Error(`stream_scope in project.json must be one of: ${PANEL_STREAM_SCOPES.join(", ")}.`)
  }
  if (manifest.filter_mode !== undefined && !PANEL_FILTER_MODES.includes(manifest.filter_mode as PanelFilterMode)) {
    throw new Error(`filter_mode in project.json must be one of: ${PANEL_FILTER_MODES.join(", ")}.`)
  }
  if (manifest.max_events !== undefined && (typeof manifest.max_events !== "number" || !Number.isSafeInteger(manifest.max_events) || manifest.max_events < 1)) {
    throw new Error("max_events in project.json must be a positive integer.")
  }
  if (manifest.replay !== undefined && !PANEL_REPLAY_MODES.includes(manifest.replay as PanelReplayMode)) {
    throw new Error(`replay in project.json must be one of: ${PANEL_REPLAY_MODES.join(", ")}. Omit it to disable the panel during Replay.`)
  }
  const debounceError = replayDebounceError(manifest.replay, manifest.replay_debounce_ms)
  if (debounceError) throw new Error(`project.json: ${debounceError}`)
  assertStringList(manifest.assets, [], "assets")
}

function octal(header: Uint8Array, offset: number, width: number, value: number) {
  const text = value.toString(8).padStart(width - 1, "0")
  if (text.length !== width - 1) throw new Error("Tar field overflow.")
  header.set(encoder.encode(`${text}\0`), offset)
}

function entry(name: string, data: Uint8Array): Uint8Array {
  const header = new Uint8Array(512)
  header.set(encoder.encode(name))
  octal(header, 100, 8, 0o644)
  octal(header, 108, 8, 0)
  octal(header, 116, 8, 0)
  octal(header, 124, 12, data.length)
  octal(header, 136, 12, 0)
  header.fill(32, 148, 156)
  header[156] = 48
  header.set(encoder.encode("ustar\0"), 257)
  header.set(encoder.encode("00"), 263)
  octal(header, 148, 8, header.reduce((sum, byte) => sum + byte, 0))
  const result = new Uint8Array(512 + Math.ceil(data.length / 512) * 512)
  result.set(header)
  result.set(data, 512)
  return result
}

export function panelPackageFromWorkingCopy(project: Pick<LuaProject, "kind" | "name" | "slug">, files: EditorFiles): PanelPackage {
  validateEditorFiles(project, files)
  const manifest = JSON.parse(files.manifest) as { capabilities: ("ui" | "input")[]; streams: PanelStream[]; stream_scope?: PanelStreamScope; filter_mode?: PanelFilterMode; max_events?: number; replay?: PanelReplayMode; replay_debounce_ms?: number }
  // Validation above guarantees this is a two-file, asset-free panel package.
  return {
    name: project.name, entrypoint: "main.lua", sources: { "main.lua": files.lua },
    capabilities: manifest.capabilities, streams: manifest.streams, streamScope: manifest.stream_scope ?? "selection",
    filterMode: manifest.filter_mode ?? "none",
    ...(manifest.max_events !== undefined && { maxEvents: manifest.max_events }),
    ...(manifest.replay !== undefined && { replay: manifest.replay }),
    ...(manifest.replay_debounce_ms !== undefined && { replayDebounceMs: manifest.replay_debounce_ms }),
    assets: new Map<string, Uint8Array>(),
  }
}

/** Replaces working-copy files only if nothing changed since the proposal was made. Validation is reported, not enforced. */
export function applySourceProposal(files: EditorFiles, revision: number, proposal: { files: EditorFiles; expectedRevision: number }): EditorFiles | null {
  if (proposal.expectedRevision !== revision) return null
  return { ...files, ...proposal.files }
}

/** Stable USTAR metadata and entry order; the archive is never executed in the browser. */
export function buildEditorTar(project: Pick<LuaProject, "kind" | "name" | "slug">, files: EditorFiles): File {
  validateEditorFiles(project, files)
  const entries = [entry("project.json", encoder.encode(files.manifest)), entry("main.lua", encoder.encode(files.lua))]
  if (files.readme.trim()) entries.push(entry("README.md", encoder.encode(files.readme)))
  const result = new Uint8Array(entries.reduce((sum, part) => sum + part.length, 1024))
  if (result.length > maxZipBytes) throw new Error("Tar exceeds 8 MiB.")
  let offset = 0
  for (const part of entries) { result.set(part, offset); offset += part.length }
  return new File([result], "lua-draft.tar", { type: "application/x-tar" })
}

/** Report recipes use the same package files and manifest fields as panels. */
function initialReportFiles(project: Pick<LuaProject, "kind" | "name" | "slug">): EditorFiles {
  return {
    manifest: JSON.stringify({ manifest_version: 1, kind: "report", name: project.name, slug: project.slug,
      entrypoint: "main.lua", capabilities: ["ui", "input"], streams: ["damage"], stream_scope: "instance", filter_mode: "none", assets: [] }, null, 2) + "\n",
    lua: `-- ${project.name}: accumulate each log independently, then reduce its payload.
local damage = require("chronicle.v1.events.damage")
damage.onEvent(function(event)
  local state = Report.GetState()
  state.damage = state.damage + event.amount
end)

Report:Register({
  initShared = function(parameters) return {} end,
  initInstance = function(source, shared) return { id = source.id, damage = 0 } end,
  completeInstance = function(state, shared) return state end,
  reduce = function(shared, payloads)
    local result = { damage = 0, logs = #payloads, payloads = payloads }
    for _, payload in ipairs(payloads) do result.damage = result.damage + payload.damage end
    return result
  end,
  view = function(result)
    local title = CreateFrame("FontString", "title", UIParent)
    title:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 12, -12)
    title:SetText("Total damage: " .. result.damage .. " across " .. result.logs .. " logs")
    local detail = CreateFrame("FontString", "log-detail", UIParent)
    detail:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 12, -44)
    local selected = 1
    local function showLog()
      local log = result.payloads[selected]
      detail:SetText(log and (log.id .. ": " .. log.damage) or "No logs")
    end
    local nextLog = CreateFrame("Button", "next-log", UIParent)
    nextLog:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 12, -76)
    nextLog:SetSize(140, 28)
    nextLog:SetText("Next source log")
    nextLog:SetScript("OnClick", function()
      if #result.payloads > 0 then selected = selected % #result.payloads + 1 end
      showLog()
    end)
    showLog()
  end,
})
`,
    readme: `# ${project.name}

Select logs in the Workshop report preview, then Generate. Append more logs to extend the current generation.

- \`project.json\` declares the streams this recipe reads.
- \`main.lua\` initializes shared data, processes each log, reduces payloads, and draws the result.
- \`README.md\` documents the recipe. Parameters are optional JSON supplied in the preview.
`,
  }
}
