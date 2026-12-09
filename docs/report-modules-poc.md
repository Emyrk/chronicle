# Report modules PoC

This PoC implements the authoring and browser-computation portion of the
[report specification](report-modules.md). It is not hosted report sharing.

## Try it

1. Run the application from the top of the report PoC stack using the normal local
   development setup (`make services-up`, then `make develop`). The backend applies
   the new report-kind migration at startup. A frontend-only update is insufficient.
2. Sign in as a **technical admin** with the existing Module Author permission.
   Report creation is gated on the backend and hidden from other users in both
   creation forms. General admin status alone does not enable this module type.
   Existing report viewing/editing permissions are unchanged.
3. Open `/modules`, create a module, and choose **Report** as its kind.
4. Open its Workshop. The starter reads the `damage` stream and produces total and
   per-log damage with a **Next source log** button in the result.
5. In Preview, paste instance UUIDs or URLs such as
   `https://chronicleclassic.com/instances/<instance-uuid>`, separated by whitespace
   or commas. Alternatively expand the search section, enter an instance-search
   JSON query, and check results. Selections are retained across search pages.
6. Leave parameters empty or enter a JSON object, then click **Generate**.
7. Inspect the interactive result and expand **Serialized result** to see exactly
   what the viewer receives. It is not the shared/instance working state.
8. Add source IDs or check more results, then click **Append selected sources**.
   Previously processed sources are not rerun or counted twice. The result is
   reduced again with the new payloads.
9. Use **Reset** and Generate to remove sources or start fresh. Changing code,
   manifest, or parameters invalidates the current run. Editing the source picker
   prepares an append or a new generation; unchecking a source does not remove it
   from the active generation.

Use source logs your account can access. Search uses the existing search endpoint,
permissions, pagination, and rate limits. The PoC processes all encounters in each
selected instance. No new source-count or report event-count quota is imposed.
Existing module package and UI limits still apply. Report lifecycle host calls
have a 10,000,000-instruction allowance, including serialization and reducer
input-mutation checks. Module startup keeps 250,000 instructions; stream events,
panel completion, spell callbacks, and viewer interactions keep 100,000 per
callback. There is no Lua API for querying consumed or remaining instructions.
The host watchdog remains active.

Source can be saved and released through the existing module system. Saving source
is not saving a computed report. Refreshing or leaving the page loses generator
working state and results.

## Write an analysis

Keep the normal panel manifest fields, with `"kind": "report"`, `main.lua`, and
the streams your analysis actually uses. Do not declare replay or active panel
filters. Register subscriptions through existing event APIs, and register lifecycle
hooks through `Report:Register`:

```lua
local damage = require("chronicle.v1.events.damage")
damage.onEvent(function(event)
  local state = Report.GetState()
  local shared = Report.GetShared()
  state.damage = state.damage + event.amount
  shared.damage = shared.damage + event.amount
end)

Report:Register({
  initShared = function(parameters)
    return { damage = 0 }
  end,
  initInstance = function(source, shared)
    return { id = source.id, damage = 0 }
  end,
  completeInstance = function(state, shared)
    return state
  end,
  reduce = function(shared, payloads)
    -- Do not mutate either reducer input. Include drilldowns explicitly.
    return { damage = shared.damage, logs = payloads }
  end,
  view = function(result)
    local label = CreateFrame("FontString", "total", UIParent)
    label:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 12, -12)
    label:SetText("Damage: " .. result.damage)
  end,
})
```

Optional `onEncounterStart(state, shared, encounter)` and
`onEncounterEnd(state, shared, encounter)` hooks bracket encounters that deliver
declared events. Existing panel completion callbacks run once per source, before
`completeInstance`. The host drains processing spell callbacks before emission.
Only request spells during source processing or panel completion, not registration,
reduction, or viewing. Copy names/labels into the result when needed by the viewer.

Shared state survives successful source completion and append. Instance-local
state, globals, callbacks, and package caches start fresh for each source. The
same host-owned Lua VM can contain multiple independently scoped report instances;
the PoC Workshop exposes one report at a time, not a Page composer.

Payloads must be JSON-compatible: finite numbers, strings, booleans, string-keyed
objects, and contiguous arrays. Use `Report.Array({})` for an empty array and
`Report.Null` for JSON null. Avoid functions, cycles, metatables, sparse arrays,
and mixed numeric/string keys. Encode large exact identifiers as strings.

The [Module API reference](../frontend/chronicle/src/pages/LuaProjects/lua-panel-api.md)
and [Lua definitions](../frontend/chronicle/src/pages/LuaProjects/lua-panel-api.d.lua)
include the full lifecycle and supported APIs. Connected MCP tools can edit source,
check startup, generate reports, and inspect their output in the authorized open
Workshop tab:

1. `read_lua_files` returns the current working-copy revision.
2. `generate_report({"expected_revision": <revision>, "instance_ids": ["<uuid>"],
   "parameters": {}})` starts a fresh visible generation and returns its
   `generation_id`. Omit sources/parameters to use current Preview settings.
3. `read_report_output({"generation_id": "<id>"})` returns running/ready/error
   status, a bounded UI outline, and serialized result text. A running response
   does not mean the report has finished. Inspect again after allowing it time to
   process. No source or computed artifact is saved by either tool.
4. If `next_offset` is non-null, pass it as `offset` to retrieve the next text
   slice. Slices are not standalone JSON documents. Source/parameter edits, Reset,
   and a new generation invalidate old IDs.

The server-provided catalog advertises these tools automatically through the
existing local MCP bridge. No daemon tool implementation is needed. Single-instance
`run_preview` and replay controls remain panel-only.

## Implemented boundaries

- Serial log-major scheduling, with manifest-declared streams and host-owned
  deduplication of successful log/stream downloads within a generation.
- Independent module scopes in one Lua VM, fresh per-source state, accumulated
  shared state, retained source payloads, and read-only final reduction.
- A fresh viewer scope sees only the final result. It does not fetch event streams
  or depend on source-unit lookups. Its local interactions cannot mutate the
  generator's serialized result.
- Cancellation terminates the worker. Processing/reducer errors stop generation;
  partial results are not presented as successful. Reset before retrying.
- New module-kind migration is schema-only and uses an expanded `NOT VALID` check
  to avoid rescanning existing rows that already satisfied the narrower constraint.
  Rollback refuses while report records exist rather than deleting them.

## Deliberately not implemented

Hosted result storage, artifact URLs, durable UUID/version-pinned viewer retention,
artifact ownership/sharing policy, download-format APIs (JSON/CSV/PDF), Page
composition UI, persistent input caching, background scheduling, and reputation
quotas remain follow-ups. Do not distribute a moving module release link as if it
were a saved interactive report.
