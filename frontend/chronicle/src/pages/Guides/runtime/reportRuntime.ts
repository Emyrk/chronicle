import { createGuideRuntimePool, GuideLuaError, type GuideRuntimeOptions } from "./runtime"
import type { PanelUnits } from "./panelUnits"

export type ReportValue = null | boolean | number | string | ReportValue[] | { [key: string]: ReportValue }

// Completion/reduction serialize whole-log payloads, unlike per-event callbacks.
// This remains bounded and includes host JSON validation/serialization work.
const REPORT_LIFECYCLE_INSTRUCTIONS = 10_000_000

// Lua strings are byte strings. Decimal byte escapes avoid executable host data.
function literal(value: ReportValue, ancestors = new Set<object>(), path = "$", depth = 0): string {
  if (depth > 64) throw new GuideLuaError(`${path}: report value exceeds depth 64`)
  if (value === null) return "Report.Null"
  if (typeof value === "string") return `"${[...new TextEncoder().encode(value)].map(byte => `\\${String(byte).padStart(3, "0")}`).join("")}"`
  if (typeof value === "boolean") return String(value)
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  if (typeof value !== "object" || !value) throw new GuideLuaError(`${path}: expected JSON-compatible report value (no functions or nonfinite numbers)`)
  if (ancestors.has(value)) throw new GuideLuaError(`${path}: cyclic report value`)
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new GuideLuaError(`${path}: expected a plain JSON object`)
  ancestors.add(value)
  try {
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) if (!Object.hasOwn(value, i)) throw new GuideLuaError(`${path}: sparse report array`)
      return `Report.Array({${value.map((item, index) => literal(item, ancestors, `${path}[${index}]`, depth + 1)).join(",")}})`
    }
    return `{${Object.entries(value).map(([key, item]) => `[${literal(key)}]=${literal(item, ancestors, `${path}.${key}`, depth + 1)}`).join(",")}}`
  } finally { ancestors.delete(value) }
}

/** Private bootstrap: {} encodes as an object; Report.Array({}) explicitly encodes []. */
const bootstrap = String.raw`
local arrays = setmetatable({}, {__mode="k"})
local null = {}
local hooks, state, shared, parameters, phase
Report = { Null = null }
function Report.Array(t) assert(type(t)=="table", "Report.Array expects a table"); arrays[t]=true; return t end
function Report:Register(definition)
  assert(not hooks, "Report:Register may only be called once")
  assert(type(definition)=="table", "Report:Register expects a table")
  for _,name in ipairs({"initShared","initInstance","completeInstance","reduce","view"}) do
    assert(type(definition[name])=="function", "Report:Register requires hook "..name)
  end
  hooks=definition
end
function Report.GetState() return state end
function Report.GetShared() return shared end
function Report.GetParameters() return parameters end
function Report.GetPhase() return phase end
local function quote(s)
  return '"'..s:gsub('[%z\1-\31\\"]', function(c)
    if c=='"' then return '\\"' elseif c=='\\' then return '\\\\' end
    return string.format('\\u%04x', string.byte(c))
  end)..'"'
end
local function encode(value, seen, path, depth)
  if depth>64 then error(path..": report value exceeds depth 64") end
  if value==null then return "null" end
  local kind=type(value)
  if kind=="boolean" then return tostring(value) end
  if kind=="string" then return quote(value) end
  if kind=="number" then
    assert(value==value and value~=math.huge and value~=-math.huge, path..": nonfinite report number")
    -- Lua tostring rounds floats; 17 significant digits preserve JSON double round trips.
    return string.format("%.17g", value)
  end
  assert(kind=="table", path..": unsupported report "..kind.."; use Report.Null for null")
  assert(not seen[value], path..": cyclic report table")
  assert(getmetatable(value)==nil, path..": report tables must not have metatables")
  seen[value]=true
  local numeric, strings, count, maximum = false, false, 0, 0
  for k in pairs(value) do
    count=count+1
    if type(k)=="number" then
      assert(k>=1 and k%1==0, path..": array keys must be positive integers")
      numeric=true; maximum=math.max(maximum,k)
    elseif type(k)=="string" then strings=true
    else error(path..": report keys must be strings or array indices") end
  end
  assert(not(numeric and strings), path..": mixed string and numeric report keys")
  local isArray=arrays[value] or numeric
  assert(not(isArray and strings), path..": Report.Array cannot contain string keys")
  local parts={}
  if isArray then
    assert(maximum==count, path..": sparse report array")
    for i=1,count do parts[i]=encode(value[i],seen,path.."["..i.."]",depth+1) end
  else
    local keys={}; for k in pairs(value) do keys[#keys+1]=k end; table.sort(keys)
    for _,k in ipairs(keys) do parts[#parts+1]=quote(k)..":"..encode(value[k],seen,path.."."..k,depth+1) end
  end
  seen[value]=nil
  return (isArray and "[" or "{")..table.concat(parts,",")..(isArray and "]" or "}")
end
local function json(value) return encode(value,{},"$",0) end
function __reportPhase(value) phase=value end
function __reportInitialize(p)
  assert(hooks, "module must call Report:Register")
  phase="initShared"; parameters=p; shared=hooks.initShared(p); return json(shared)
end
function __reportBegin(p,s,source)
  parameters=p; shared=s; phase="instance"; state=hooks.initInstance(source,shared)
end
function __reportEncounter(name,meta)
  assert(phase=="instance", "encounter hooks require an active report instance")
  if hooks[name] then hooks[name](state,shared,meta) end
end
function __reportShared() return json(shared) end
function __reportComplete()
  phase="completeInstance"; return json(hooks.completeInstance(state,shared))
end
function __reportReduce(p,s,payloads)
  parameters=p; shared=s; phase="reduce"
  local before=json(s)..json(payloads)
  local result=hooks.reduce(s,payloads)
  assert(before==json(s)..json(payloads), "reduce inputs are read-only; return a new result instead of mutating shared/payloads")
  return json(result)
end
function __reportView(p,result)
  parameters=p; phase="view"; hooks.view(result)
end
`

/** One report execution, all phases use fresh scopes on one host-owned VM. */
export function createReportRuntime(options: GuideRuntimeOptions, suppliedPool?: ReturnType<typeof createGuideRuntimePool>) {
  const pool = suppliedPool ?? createGuideRuntimePool()
  let scope: ReturnType<typeof pool.create> | undefined
  let parameters: ReportValue = {}
  let shared: ReportValue | undefined
  let phase: "new" | "ready" | "instance" | "complete" | "reduced" | "view" | "stopped" = "new"
  const requirePhase = (...allowed: typeof phase[]) => {
    if (!allowed.includes(phase)) throw new GuideLuaError(`report phase '${phase}'; expected ${allowed.join(" or ")}`)
  }
  const fresh = (view = false, units?: PanelUnits) => {
    scope?.stop()
    scope = pool.create({ ...options, units: units ?? options.units, panelStreams: options.panelStreams ?? [], capabilities: view ? options.capabilities ?? ["ui", "input", "timers"] : [] })
    scope.setRenderingEnabled(false)
    scope.setSpellLookupsEnabled(false)
    scope.execute(bootstrap)
    // Registration is always processing-only, including in the viewer scope.
    scope.execute(`__reportPhase("registration")`)
    scope.start()
    scope.setRenderingEnabled(view)
    return scope
  }
  const current = () => {
    if (!scope || phase === "stopped") throw new GuideLuaError("report runtime is not active")
    return scope
  }
  const parse = (value: string | undefined): ReportValue => {
    if (value === undefined) throw new GuideLuaError("report hook must return a JSON-compatible value; use Report.Null for null")
    try { return JSON.parse(value) as ReportValue } catch { throw new GuideLuaError("report returned invalid JSON encoding") }
  }
  const noPending = () => {
    if (current().pendingSpellCallbacks()) throw new GuideLuaError("report has pending GetSpell callbacks; drain takeSpellRequests/deliverSpells before completing the instance")
  }
  return {
    initialize(value: ReportValue = {}) {
      requirePhase("new")
      literal(value)
      parameters = structuredClone(value)
      shared = parse(fresh().execute(`return __reportInitialize(${literal(parameters)})`, REPORT_LIFECYCLE_INSTRUCTIONS))
      noPending(); phase = "ready"
      return structuredClone(shared)
    },
    beginInstance(meta: ReportValue, units?: PanelUnits) {
      requirePhase("ready", "complete", "reduced", "view")
      const instance = fresh(false, units)
      instance.setSpellLookupsEnabled(true)
      instance.execute(`__reportBegin(${literal(parameters)},${literal(shared!)},${literal(meta)})`, REPORT_LIFECYCLE_INSTRUCTIONS)
      phase = "instance"
    },
    encounterStart(meta: ReportValue) { requirePhase("instance"); current().execute(`__reportEncounter("onEncounterStart",${literal(meta)})`, REPORT_LIFECYCLE_INSTRUCTIONS) },
    encounterEnd(meta: ReportValue) { requirePhase("instance"); current().execute(`__reportEncounter("onEncounterEnd",${literal(meta)})`, REPORT_LIFECYCLE_INSTRUCTIONS) },
    panelStreamEvent(...args: Parameters<ReturnType<typeof pool.create>["panelStreamEvent"]>) { requirePhase("instance"); current().panelStreamEvent(...args) },
    panelComplete() { requirePhase("instance"); current().panelComplete() },
    stopEventsRequested() { return current().stopEventsRequested() },
    takeSpellRequests() { return current().takeSpellRequests() },
    deliverSpells(...args: Parameters<ReturnType<typeof pool.create>["deliverSpells"]>) { current().deliverSpells(...args) },
    completeInstance() {
      requirePhase("instance"); noPending()
      current().setSpellLookupsEnabled(false)
      const result = parse(current().execute("return __reportComplete()", REPORT_LIFECYCLE_INSTRUCTIONS))
      noPending()
      shared = parse(current().execute("return __reportShared()", REPORT_LIFECYCLE_INSTRUCTIONS))
      phase = "complete"
      return result
    },
    reduce(payloads: ReportValue[]) {
      requirePhase("ready", "complete", "reduced", "view")
      const result = parse(fresh().execute(`return __reportReduce(${literal(parameters)},${literal(shared!)},${literal(payloads)})`, REPORT_LIFECYCLE_INSTRUCTIONS))
      noPending(); phase = "reduced"
      return result
    },
    view(result: ReportValue) {
      requirePhase("new", "ready", "complete", "reduced", "view")
      fresh(true).execute(`__reportView(${literal(parameters)},${literal(result)})`, REPORT_LIFECYCLE_INSTRUCTIONS)
      phase = "view"
      return current().flush()
    },
    event(...args: Parameters<ReturnType<typeof pool.create>["event"]>) { requirePhase("view"); current().event(...args) },
    close(id: string) { requirePhase("view"); current().close(id) },
    resize(width: number, height: number) { requirePhase("view"); current().resize(width, height) },
    timer(id: number) { requirePhase("view"); current().timer(id) },
    flush() { return current().flush() },
    stats() { return current().stats() },
    stop() { if (phase === "stopped") return; scope?.stop(); if (!suppliedPool) pool.stop(); phase = "stopped" },
  }
}
