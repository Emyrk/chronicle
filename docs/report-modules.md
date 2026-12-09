# Report modules

Status: agreed product and execution contract; implementation proposal. This document
starts the report-module PR stack. It does not describe shipped report APIs.

The initial [report PoC](report-modules-poc.md) implements local authoring,
processing, reduction, and result viewing. Hosted artifact persistence and durable
version-pinned sharing remain follow-ups. The PoC stack groups the implementation
into backend-kind, scoped-runtime, runner/host, and Workshop/documentation slices;
the sequence below remains the finer-grained full-feature roadmap.

## Goal

Advanced users compute reports from multiple Chronicle instances, save the results,
and share interactive artifacts. Recipients open results without fetching source
logs or rerunning analysis. A future Page may compose several reports.

Add `kind: "report"` to the existing module platform. Reuse the Workshop, module
identity, releases, sandbox, event APIs, and UI rendering. Keep two distinct hosts:
instance panels and reports. Do not create a second module platform or turn the
panel host into a report host through mode flags.

The Hand of Justice tracker motivated this feature, but its analysis rules are not
the report contract. Reports must support other analyses without special cases.

## Terms and ownership

| Term | Meaning |
| --- | --- |
| Module | Reusable Lua code identified by a module UUID and version |
| Report instance | A locally scoped execution of a report module with its own parameters and state |
| Recipe | Module reference, parameters, source selection, and encounter selection |
| Generation run | Execution of a frozen recipe, optionally extended by appending sources |
| Shared payload | Mutable working state belonging to one report instance, retained across source logs |
| Instance payload | Serializable contribution produced by one report for one source log |
| Final result | Serializable reducer output, sufficient for independent viewing |
| Saved artifact | Final result plus metadata, provenance, and pinned module reference |

A report instance identity is separate from module identity. The same module UUID
and version can be instantiated twice with different parameters in one Lua runtime.
Reports never share mutable working state unless a future contract explicitly adds
that capability.

## Source selection

- Accept an explicit instance list or an instance-search query.
- Search results support checkboxes for selecting raids.
- Resolve selection to an ordered, exact instance list before processing. Record
  the original query as provenance, but never rerun it when opening an artifact.
- Each report has its own source selection. When several reports participate, the
  host uses a stable ordered source queue and runs only reports selecting that log.
- Do not silently count the same source instance twice within one report.
- Apply existing source authorization. Module code cannot bypass source access.
- Add no new report-count, source-count, or event-count product quotas now.
  Reputation-based quotas are deferred. Existing sandbox and API protections remain.

## Strict execution pipeline

Execution is **log-major and fully serial**, not report-major. For three reports
selecting the same ten logs:

```text
Initialize reports A, B, C

For log 1 through log 10:
  Process A -> instance payload A for this log
  Process B -> instance payload B for this log
  Process C -> instance payload C for this log

Reduce A -> final A
Reduce B -> final B
Reduce C -> final C
```

Only one instance processor runs at a time. Finish all participating reports for
the current log before advancing. A standalone report uses this same orchestration
with one report instance. Pages are not required to ship this orchestration.

For four sources, one report owns one shared payload, four instance payloads, and
one latest reduced result. Each source starts with fresh instance-local processing
state. Fresh state does not require a fresh Lua VM.

### Stream acquisition

Each manifest declares its required event streams, as panels do today. The host
owns all HTTP acquisition, not Lua code:

1. Determine the union of required streams for reports participating in this log.
2. Fetch each distinct stream once and reuse it across those reports.
3. Supply each report only its declared streams and source context.
4. Finish processing this log before advancing to the next.

Deduplicate both in-flight requests and completed downloads within a generation
run. Key reuse by source identity, stream identity, and available data revision,
within the appropriate tenant/access context. Two reports must never trigger two
HTTP requests for the same successful stream input. Explicit retries after failure
are the exception. Appending an already processed source must not refetch it.

For A requiring `damage,aura`, B requiring `damage,heal`, and C requiring `aura`,
the current log requires one download each of `damage`, `aura`, and `heal`.
Shared inputs do not imply shared mutable event objects or report state.

Persistent input caching, storage layout, eviction, and decoding optimizations are
deferred. The no-duplicate-fetch execution contract is not deferred.

### Lifecycle and API reuse

Reuse existing panel stream subscriptions, event shapes, unit/spell lookups, and
UI APIs wherever their semantics apply. Add only the state and output lifecycle
needed for reports. The conceptual hooks below are not finalized API signatures:

| Hook | Responsibility |
| --- | --- |
| Initialize shared state | Run once per report instance and return its shared payload |
| Initialize source instance | Create fresh per-source state with access to shared state |
| Encounter start/end | Optional hooks for encounter-local tracking |
| Existing stream callbacks | Process declared events using current source context |
| Complete source instance | Return one serializable instance payload |
| Reduce | Read shared and completed instance payloads; return the final result |
| View | Render only the final result in an independent viewer scope |

Keep existing event ordering and field semantics. Define the exact relationship
between report hooks and existing completion callbacks before implementing them;
do not silently change panel callback behavior. Existing asynchronous spell lookups
can complete after panel completion callbacks. Define whether report completion
drains or cancels pending processing callbacks before implementing this lifecycle.
A late callback must never observe another source's context or mutate an emitted
instance payload. Processing and reduction do not render UI. Viewers use existing
UI APIs without starting source processing.

The initial editor can keep `project.json`, `main.lua`, and `README.md`. One source
file can register processing and viewing entry points. File separation is not the
compute/view boundary, and arbitrary multi-file editor support is not a prerequisite.

### Locally scoped execution

Multiple report instances must coexist in one Lua runtime. Scope all of the
following to the report instance, not runtime-global registration:

- Author globals, package-local module caches, and callback registrations.
- Lifecycle hooks, shared state, and instance-local state.
- Source context for unit, spell, dataset, encounter, and time lookups.
- UI roots, object names, input dispatch, and cleanup ownership.

Calling `Chronicle.GetUnit` from one report must use its own source context.
Disposing one report must not remove another's callbacks or UI. Duplicate local
frame names across report instances must not collide. Reusing code or input bytes
must not create a mutable-state leak. Same-VM scoping is not independent CPU or
memory isolation; preserve existing sandbox protections and make no stronger claim.

### Reduction and append-only continuation

Support only **at-end reduction** initially. Incremental accumulation belongs in
the shared payload, not a separate reduction mode. When the source queue is
exhausted, invoke each report's reducer with its shared and instance payloads.
The reducer cannot mutate either input and must return a serializable result.
Completed instance payloads are immutable after emission.

Appending sources continues the run using existing shared and instance payloads,
processes only new sources in log-major order, then reduces again to a new result.
Adding sources during processing appends them to the queue without reordering
completed work. A reducer may therefore run more than once over the life of a run.

Changing parameters, processor code, source/encounter selection for completed work,
or removing a processed source requires fresh generation initially. Do not attempt
to undo arbitrary shared-state mutations. A failed processor or reducer stops the
run; do not silently omit sources or resume against partially mutated state.
Cancellation and failures must be visible, and an incomplete run cannot be presented
as a successfully completed artifact. Define safe retry behavior before adding it.

## Serialization, saving, and viewing

The generator retains shared and instance payloads as working data. Their storage
mechanism is deferred, but they must remain available for append-only continuation
while that working session exists. They are **not part of the shared artifact**.

Finalization must explicitly include any detail needed for interactive drilldowns.
Opening a saved artifact starts a fresh viewer scope with only the final result,
not processing globals, shared state, or separate instance payloads. It must work
without access to the source logs and without event-stream HTTP requests.

A saved artifact records:

- Module UUID, pinned release version, and resolved package identity.
- Final serialized result and its format/schema identity.
- Title, creation information, parameters, exact ordered source provenance, and
  encounter selection sufficient to explain what was analyzed.

Never follow a moving release channel or silently substitute the newest viewer.
A result must remain paired with the exact code version that understands it.
Current release trimming can remove older package files. Saved-artifact references
must retain the pinned package before hosted report sharing can ship. Access
revocation and deletion must fail explicitly rather than run a different viewer.
Retention must not bypass module permissions.

Serialization must reject functions, runtime/UI objects, cycles, and unsupported
values with actionable errors. Settle numeric fidelity, table/array encoding, and
payload schema compatibility before implementing the public Lua contract. Do not
silently drop values. UI interactions must not mutate the persisted result.

Sharing means a link to a saved interactive artifact, not a downloadable package
of viewer code. Artifact access is distinct from source-log access. Before hosted
sharing ships, define artifact ownership, visibility, permission checks, and how
users are warned that results may expose information derived from private logs.
Do not assume a public module makes its computed reports public.

JSON, CSV, PDF, and other downloads are separate module-defined exports of the
result. They may be manifest-declared or dynamically available. Exact export APIs
and PDF rendering are follow-up decisions, not requirements for the core runner.
Portable interactive bundle export/import is not part of this design.

## Workshop and host integration

Reuse module creation, source editing, README, release UI, and authoring tools.
Extend kind-specific templates, manifest validation, guidance, and preview adapters
for reports rather than duplicating the Workshop or building a generic plugin system.

The report preview provides source selection, generation progress, cancellation,
append-only continuation, and a separate saved-result preview. The latter must
serialize the result and open it without the generation state, exercising the same
boundary as a recipient. Existing instance-panel preview behavior stays unchanged.

Implementation starting points verified in the current tree:

- [Module platform overview](lua-projects.md), with historical sections that are
  not authoritative for current event support.
- [Current panel API](../frontend/chronicle/src/pages/LuaProjects/lua-panel-api.md).
- [Instance search](instance-search.md).
- `frontend/chronicle/src/pages/LuaProjects/`: Workshop, templates, kind checks,
  manifest validation, and connected-agent tools.
- `frontend/chronicle/src/pages/Guides/runtime/`: Lua execution and event machinery.
- `frontend/chronicle/src/pages/Guides/protocol/`: shared UI scene rendering.
- `frontend/chronicle/src/pages/Instance/EventsPanels/LuaPanel/LuaPanelHost.tsx`:
  existing instance-specific host; preserve its behavior.
- `api/chroniclesdk/lua_project.go`, `api/lua_package.go`, and
  `database/queries/lua_projects.sql`: module contracts and release retention.
- `database/migrations/000265_lua_projects.up.sql`: existing kind constraint.
  Add a new migration; do not modify the deployed migration.

## Proposed PR stack

Each slice must be independently testable and safe to deploy. Do not expose an
unfinished report kind in creation/publishing UI. Adjust slice boundaries when
implementation reveals a smaller cohesive change.

| Branch | Scope |
| --- | --- |
| `reports/spec` | This contract, acceptance criteria, and stack sequence |
| `reports/scoped-runtime` | Local module-instance ownership for callbacks, lookup context, require caches, UI, and disposal; preserve panels |
| `reports/payload-lifecycle` | Serializable working/result contracts, initialization/completion hooks, read-only reduction, and independent result viewing |
| `reports/log-major-runner` | Serial orchestration, manifest stream selection, HTTP deduplication, append-only runs, progress, and cancellation |
| `reports/module-kind` | Additive schema/SDK/package support and validation for `report`, without prematurely exposing creation |
| `reports/workshop` | Reuse editor and authoring tools, add source checklist/query and generation/saved-result previews, enable the usable kind |
| `reports/pinned-artifacts` | Saved result storage, exact viewer resolution, pinned-package retention, authorization, and artifact links |
| `reports/reference-report` | Small reference module and end-to-end author/generate/save/open coverage |

Follow-ups: downloadable export APIs, Page composition, persistent cache
optimization, reputation quotas, and scheduling/server-side computation.

## Acceptance and validation

- A trace test proves log-major serial order for multiple reports and logs, with
  independent shared payloads and fresh per-source state. Include overlapping but
  different source selections and a mid-run append: only selecting reports execute,
  completed work is not reordered or repeated, and duplicate appends cause neither
  processing nor HTTP requests.
- Two local instances of the same module do not collide in globals, subscriptions,
  package caches, lookups, UI names, input handlers, or disposal.
- Overlapping manifests cause exactly one successful HTTP acquisition per distinct
  log/stream input, including in-flight deduplication. Undeclared streams are not
  delivered to a report. Failed requests have explicit retry behavior.
- Reduction occurs after processing and cannot mutate its inputs. Appending a log
  preserves previous payloads, processes only the new source, and reduces again.
- Duplicate sources are not counted twice. Changing the recipe or removing completed
  sources requires regeneration. Errors and cancellation cannot silently publish
  incomplete results.
- A delayed asynchronous lookup crossing source completion cannot change an emitted
  payload or observe the next source's context.
- Payload round trips preserve supported data and reject unsupported values.
  A fresh viewer renders and interacts with a saved result with zero event-stream
  HTTP requests and no processor execution. Interactions leave the serialized result
  unchanged.
- Source checklist/query resolution preserves ordered provenance and existing
  source permissions. Saved-artifact permissions are tested independently.
- A report still opens its pinned viewer after enough newer releases to trigger
  ordinary trimming. Missing/revoked versions fail clearly, without substitution.
- Existing panel runtime, host, manifest, Workshop, and authoring-tool tests remain
  green. New public Lua APIs update both API docs and definitions, regenerate the
  Lua reference, and pass the existing API contract checks.
- New regression tests demonstrate the intended failure before a fix and pass after
  it. Run targeted runtime/worker/host tests, frontend typechecking/lint, and backend
  package/database checks as each implementation slice touches those areas.

## Decisions still required before implementation of the affected slice

- Exact Lua hook signatures and state injection while preserving panel APIs.
- Concrete serialization format and immutable reducer/viewer input enforcement.
- Artifact schema, service ownership, access policy, and pinned-package lifecycle.
- Export declarations, dynamic export hooks, and PDF rendering.

These are implementation decisions to review, not permission to change the agreed
execution, sharing, or reuse contract.
