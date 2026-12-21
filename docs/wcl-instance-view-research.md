# WCL-style alternative instance view: UI research

Status: reference research with an approved architectural direction. Detailed scope
and implementation plan remain to be finalized.

## Purpose and scope

Offer an **alternative Chronicle instance view**, not a replacement for the existing
panel workspace, a WCL data integration, or a promise of identical calculations.
The user confirmed this scope before the walkthrough.

Reference: [WCL Forever report jJPWVTp96KGLrYmz, fight 1](https://forever.warcraftlogs.com/reports/jJPWVTp96KGLrYmz?fight=1).
Inspected on 2026-12-09 in desktop Chromium, approximately 1880 × 1468 CSS pixels.
The public report is titled **Dungeons**, with a five-player **Scholomance** run
lasting **40:30**. This is a dungeon report, not evidence of all raid-report behavior.

Method: interact with the rendered page through Chromium DevTools, capture
screenshots, inspect visible tables and controls, and check resulting URLs.
No authenticated, editing, upload, or account actions were performed.

**Evidence labels used below:**

- **Observed:** rendered content or interaction exercised in this report.
- **Visible only:** a control exists, but its complete behavior was not verified.
- **Proposed:** a Chronicle adaptation that still needs design approval.

Cropped screenshots are stored in `docs/images/wcl-instance-view/`. They preserve
the analysis content while excluding surrounding global navigation and the right
advertising rail. Some right-aligned report navigation falls outside the crops.
Screenshots are third-party reference material, not Chronicle UI or assets to ship
in the application.

## Approved architectural direction

After reviewing this research, the user approved a dedicated instance-report page
that sidesteps the layout system. This supersedes the page-preset hosting option
listed later as an initial reuse possibility.

- Build a sibling route alongside the existing instance workspace; preserve that workspace.
- The user suggested a new `/instances` page. Exact route shape and instance-ID
  placement still need to be checked against the router.
- Use a fixed, responsive report structure with encounter/actor selection, metric
  tabs, contextual filters, a graph, and results or drilldown content.
- Do not use grid editing, panel slots, layout presets, or panel-local options to
  represent this page's navigation and analysis state.
- The page owns coordinated encounter, metric, actor, target, ability, time-range,
  and presentation state, including URL navigation.
- Reuse instance/event data access, decoding, worker infrastructure, suitable metric
  processors, identity/spell display, and formatting. Do not embed the existing
  panel UI or fork combat calculations merely to change presentation.

This approves the page boundary, not every WCL feature or table column described
below. The proposed first slice still requires scope finalization.

## 1. Information hierarchy

The interface is a stack of horizontal control bands. It is not a dashboard of
independently configured analysis panels.

| Band | Observed content | Role |
| --- | --- | --- |
| Global site chrome | Game variants, search, site navigation, account controls | WCL-wide navigation, outside the proposed instance-view scope |
| Report identity | Report title, author/date, Settings, personal-log owner | Identifies the uploaded report |
| Encounter and workspace | Dungeon icon/name, duration/time, scope dropdown; Analyze, Compare, Mechanics, Rankings, Replay | Selects the analyzed encounter scope and top-level workflow |
| Actor and presentation | All Friendlies / All Sources or selected player; Friendlies / Enemies; Tables, Timelines, Events, Queries, Components | Separates who is analyzed from how results are displayed |
| Metric tabs | Summary, Damage Done, Damage Taken, Healing, Threat, Buffs, Debuffs, Deaths, Interrupts, Dispels, Resources, Casts | Selects the analytical question |
| Metric-specific controls | Target, ability, grouping, inclusion toggles | Refines that question |
| Graph toolbar and graph | Death-related option, expression field, settings controls, legend, time series | Shared temporal context |
| Results | Summary sections, aggregate table, event rows, or actor timelines | Main answer and drilldown entry point |

Selected tabs use bright text and a thin bottom border. Unselected controls are
gray. Most navigation is compact text, with icons reserved for higher-level modes.
The analysis content is left of a separate advertising rail. The rail and floating
ads are not part of the interaction model to reproduce.

### Visual vocabulary

Observed desktop characteristics:

- Black page background, very dark gray graph/table surfaces, thin gray borders.
- Compact blue-black section title bars; little rounding or card-like elevation.
- Roughly 26 to 28 px aggregate-table rows, small text, and narrow cell padding.
- Class-colored player names and bars; spell icons and colored ability labels.
- Numeric columns align right. Amount cells combine percentage, horizontal bar,
  and absolute amount. A separate rate column exposes DPS/HPS without a toggle.
- Muted header rows, alternating dark body rows, and an explicit Total footer.
- Long content scrolls vertically; the summary also contains internally scrollable
  sections. Timeline lanes have a horizontal scroll affordance.

These are visual observations, not proposed exact CSS tokens. Mobile behavior,
keyboard navigation, contrast compliance, and sticky-header behavior were not audited.

## 2. Encounter and actor selection

### Encounter scope: observed

The dungeon dropdown is separate from the **Bosses and Trash** scope dropdown.
Opening the latter reveals:

1. Bosses and Trash, Bosses, and Trash.
2. Named bosses in a vertical list.
3. A multi-column pull list with pull number, duration, relative start, and enemy name.

Selecting **Rattlegore** changed the scope label and URL to `phase=3`, retaining
`fight=1`, `type=damage-done`, and `source=8`. The player's results changed to that
boss segment. Do not equate WCL's `fight` or `phase` IDs with Chronicle encounter IDs.

![Dungeon scope menu](images/wcl-instance-view/phases.webp)

### Actor selection: observed

- Summary starts with **All Friendlies**; Damage Done starts with **All Sources**.
- The actor dropdown lists class/spec icons and class-colored player names.
- Clicking a player's name in the damage table selects that player globally in
  the analysis view. The actor band displays their name and an adjacent clear control.
- Clearing the selected source restores the all-source table.
- Friendlies and Enemies are visible actor-side selectors. Enemy-side behavior
  and pet-instance selection were not exhaustively exercised.

## 3. Summary view

Summary is a fixed overview rather than the detailed metric table:

1. Full-width time-series graph with Damage Done, Damage Taken, and Healing Done.
2. Full-width group composition strip, split into Tanks, DPS, and Healers, with
   player icons/names and an item-level value at the right.
3. Two-column sections: Interrupts / Dispels, Damage Done By Source / Healing
   Done By Source, and Damage Taken By Ability / Deaths in the captured viewport.

The summary tables use the same compact table/bar vocabulary as the detailed
views. The damage/healing summaries show Name, Amount, rate, and a plus control;
interrupt/dispels summaries show Name and Count. Deaths expose the player,
killing blow, and time. The screenshot does not establish an exhaustive inventory
of sections further down the page.

![Summary](images/wcl-instance-view/summary.webp)

## 4. Damage Done: primary reference workflow

### All sources

Below the metric tabs, the left side exposes **All Enemies** and **All Abilities**.
The right side includes Weighted Damage, Include Overkill, NPCs, Pets, and a
**Done By Source** grouping dropdown. These inclusion controls were visible;
their calculation semantics were not verified.

The grouping menu offers **Done By Source**, **Done To Enemy**, and **Done By Ability**.
The graph initially displays the total; player series appear in the legend but
are initially muted. Below it is one full-width results table:

| Column | Display |
| --- | --- |
| Name | Class/spec icon and clickable player name |
| Amount | Share percentage, class-colored relative bar, compact absolute amount |
| Active | Activity percentage |
| DPS | Rate, visually emphasized |
| Plus | Pin-related action, not an ordinary expand-row chevron |

There is a Total row and a CSV button beneath the table. CSV export was not exercised.
The leading amount bar fills its available bar track even though its contribution
is only 25.78%, so bar length is not simply percentage of the entire raid total.

![Damage by source](images/wcl-instance-view/damage.webp)

### Row interactions are distinct

**Observed:** clicking the amount/bar area toggled that player's graph series,
leaving the URL and aggregate table scope unchanged. Clicking the **name link**
instead navigated into the player's breakdown and added `source=8`.

**Observed:** clicking Name in the player ability table changed the initial
amount-ranked order to alphabetical order without changing the URL.

**Visible/partially inspected:** the plus cell is wired to a source-pin action.
A click did not produce a sufficiently clear result to establish its full UX.
Do not document or implement it as ability expansion based on its appearance.

### Player drilldown

Selecting Shoe Horn changed:

- The actor band to the selected player's name with a clear control.
- The grouping label to **Done By Ability**.
- The graph to a stacked ability-area visualization with an ability legend.
- The table to ability rows and a much richer column set.
- Additional source/target aura-filter icons appeared below the graph.

Observed columns: **Name, Amount, Casts, Avg Cast, Hits, Avg Hit, Crit %, Uptime %,
Miss %, DPS**, plus the pin control. Some cells contain parenthesized secondary
values. Their precise direct/periodic or other semantics need tooltip research;
do not infer formulas from the labels alone. Missing values render as dashes.

![Player damage by ability](images/wcl-instance-view/player.webp)

### Ability drilldown

Clicking **Starfire** added `ability=9876`, retaining `source=8`. The table then
listed **enemy targets**, including Ras Frostwhisper and Rattlegore, with Amount,
Casts, Avg Cast, Hits, Avg Hit, Crit %, and DPS. It did not simply open a tooltip.

This gives the central navigation chain:

```text
All sources → player → ability → damage distributed across enemy targets
```

Switching from this ability-filtered view to Deaths preserved the player but
removed the ability parameter. State persistence is therefore compatibility-aware,
not an unconditional copy of every filter into every tab.

## 5. Other metric views

The following are observed schemas, not commitments to reproduce every column.
Most of this survey used the selected player Shoe Horn; Healing was also checked
with all sources. An empty player Interrupts result is not evidence that the
report lacks interrupt data: the Summary contains other players' interrupts.

| View and scope | Observed presentation |
| --- | --- |
| Healing, all sources | Name, Amount, Overheal, Active, HPS; Total footer |
| Healing, player | Ability table with Casts, Avg Cast, Hits, Avg Hit, Crit %, Uptime %, Overheal, HPS |
| Damage Taken, player | Ability table with Amount, Casts, Hits, Avg Hit, Uptime %, Miss %, Mitigated, DTPS |
| Casts, player | Ability rows with Amount, Uptime %, CPM, and Teach Me! controls; coaching behavior not explored |
| Buffs, player | Multiple categorized tables with Name, Count, Uptime, Source; source values include active/passive ability, enchant, and stance/form/seal |
| Dispels, player | Multiple tables with Name, Count, % of Casts; additional caster/target/time and ability/actor breakdown content |
| Resources, player, default Hit Points | Health-over-time graph and event table: Time, Type, Ability, Amount, HP, Source → Target |
| Deaths, player | Death-window bars and rows: Time, Name, Killing Blow, Over, Last Three Hits, Damage Taken, Healing Received |

Threat and Debuffs were visible in the tab strip but not separately walked through.
The exact meaning of Active, Mitigated, Over, aura categories, and percentage
denominators remains unverified. In particular, do not relabel the death table's
**Over** as overkill: the observed cells contain durations such as `29.9s`.

### Death investigation

Clicking the first death row added `death=1` while keeping the player and metric.
The page replaced the overview with:

- A death selector labeled by time and player, plus All Killing Blows.
- A hit-point graph leading down to zero.
- Grid View / Text View controls.
- Event rows relative to death: `0.0s` for death, negative times for preceding events.
- Columns for Time, Type, Ability, Amount, HP, and Source → Target.
- Damage and healing colors, HP value/percentage cells, and row detail arrows.

Browser Back restored the player death list and removed `death=1`.
A Survival Ability / Last Usage table was also present in the detail DOM, but its
full off-screen presentation was not inspected.

![Death investigation](images/wcl-instance-view/death.webp)

## 6. Graph and time-range behavior

**Exercised:** dragging across the graph selected a shorter time range, updated
`start` and `end` in the URL, and exposed **Reset Zoom**. Switching from Timelines
to Tables preserved that range and recomputed table totals.

Concrete check in this report:

- Full selection: damage total `1.81m`, duration `2,430.0s`.
- Dragged selection: `start=383888&end=860739`, damage total `220.3k`, duration `476.9s`.
- Reset Zoom removed the range and restored the full-range ability workflow.

The URL values are not the same as the chart's displayed fight-offset values.
The observed axis bounds were `347146` and `823997` for that URL range. Do not
copy WCL timestamp coordinates into Chronicle's encounter-offset state.

**Observed:** player-series toggles survived switching between Tables, Events,
and Timelines during this walkthrough. This does not establish persistence after
reload or in a copied URL.

**Visible only:** graph settings, minimize/maximize controls, a Filter Expression
field, and an Ignore Events After Player Deaths control. Expression syntax,
settings behavior, hover tooltips, and keyboard range selection remain unverified.

## 7. Tables, Events, and Timelines are separate from metrics

Switching presentation retained `type=damage-done` rather than selecting a new
metric. The graph stayed above the results in both inspected alternatives.

### Events

`view=events` replaces aggregate rows with timestamped events. The default view
has Time and Event columns, colored actor/ability text, aura icons, and detail
arrows. Default, Formatted, Compact Formatted, First Page, and Next Page controls
are visible. Pagination and alternate formatting were not exercised.

![Damage events](images/wcl-instance-view/events.webp)

### Timelines

`view=timeline` replaces aggregate rows with one lane per actor, a seconds ruler,
spell icons, colored duration blocks, and horizontal scrolling. In the all-source
Damage Done view the top graph spans the run while the lanes initially display
roughly the first 15 seconds. It is a distinct visualization, not merely the
same top graph made larger.

![Actor timelines](images/wcl-instance-view/timeline.webp)

## 8. State and navigation contract inferred from observed transitions

This is a conceptual model, not a proposal to adopt WCL's query-string format.

| Dimension | Observed URL representation or behavior |
| --- | --- |
| Report | `/reports/jJPWVTp96KGLrYmz` |
| Fight | `fight=1` |
| Dungeon boss scope | `phase=3` for Rattlegore in this report |
| Metric | `type=damage-done`, `healing`, `deaths`, `casts`, `auras`, etc. |
| Actor | `source=8`; persisted across metric changes exercised |
| Ability | `ability=9876`; retained actor, cleared on switch to Deaths |
| Grouping | Menu links expose `by=source`, `target`, or `ability`; automatic grouping also changes after drilldown |
| Presentation | `view=events` or `view=timeline`; Tables omits this parameter |
| Time selection | `start` and `end`; preserved across presentation change |
| Death | `death=1`; Back returns to the death list |
| Graph visibility and sort | Tested changes did not change the URL; reload persistence unverified |

Useful behavioral acceptance cases for a future Chronicle implementation:

1. Damage all players → player name → abilities → ability → targets.
2. Toggle a series using a row control without changing selected actor.
3. Switch Damage to Healing while preserving the selected player.
4. Clear actor without losing encounter scope or current metric.
5. Select a graph interval; graph and table use the same interval and denominator.
6. Switch table/events presentation without silently resetting the interval.
7. Open a death; Back restores the prior list and actor.
8. Switch to an incompatible metric without retaining an invisible ability filter.
9. Restore a shared view deterministically, including empty and unavailable-data cases.

Items 1 through 8 describe observed WCL behavior or a directly corresponding Chronicle
acceptance case. Item 9 is a proposed Chronicle requirement; copied-link/reload
restoration was not comprehensively tested on WCL.

## 9. Chronicle implementation opportunities, not decisions

Repository inspection identifies these reuse points:

| Concern | Existing Chronicle starting point | Qualification |
| --- | --- | --- |
| Full-page content alongside panel grids | `frontend/chronicle/src/pages/Instance/Pages/InstanceContentPage.tsx`; page/panel union in `presetLayouts.ts` | A possible host, not a decided architecture. The existing player-timeline page is explicitly a legacy share-link host. |
| Page-specific shared state | `PageStateBinding` in `InstanceContentPage.tsx` | Existing initial/onChange contract; validate any new state format. |
| Metric calculation vs rendering | `EventsPanels/processorTypes.ts`, `usePanelAggregation.ts`, metric processor/React pairs | Reuse calculations where suitable; a dense table is a new presentation, not necessarily an existing panel dropped into place. |
| Timeline configuration | `presetLayouts.ts` shared timeline series | Existing damage/healing/damage-taken configuration provides a starting point, not WCL graph parity. |
| Player ability breakdown | DamageDone and HealingDone panels' Focus support | Existing drilldown data/behavior, but WCL uses global selection rather than panel-local Focus. |
| Shared interval | `TimeRangeContext.tsx` | Uses encounter offsets and supports range/reset. Confirm multi-encounter semantics before adapting it. |
| Related analysis capabilities | `EventsPanels/Deaths`, `IncomingEvents`, `AuraUptime`, `Interrupt`, `Dispel`, `SpellCount`, `ResourceRegen`, `RotationTimeline`, `EventLog`, `RaidComposition` | These areas exist; field-by-field compatibility has not been audited. |
| Existing top-level instance modes | `InstanceViewMode.tsx` currently exposes Encounters and Overview | Adding a third mode versus adding a layout/page preset needs a separate design choice. |

No backend, schema, API, or metric-formula change is implied by this research.
Columns such as average cast, active percentage, mitigation, and uptime need a
field-level data audit before being promised. Use Chronicle's established
semantics and label them honestly rather than making visual similarity imply
numerical equivalence with WCL.

### Proposed first slice

- Preserve the current instance workspace and make the alternative opt-in.
- Prioritize the Analyze → Tables workflow, with Summary, Damage Done, Healing,
  Damage Taken, and Deaths.
- Use one coordinated actor/target/ability/time selection across graph and results.
- Build compact tables with simultaneous amount/share/rate, sortable columns,
  clear selection controls, and explicit drilldown affordances.
- Keep Chronicle branding, accessibility conventions, and shared scrollbars.
- Keep the graph/table interaction distinction, but do not make essential actions
  discoverable only through an unlabelled row click.
- Treat Events and Timelines as later presentation modes unless they fit the first
  slice without delaying the core workflow.

Do not initially copy WCL's global chrome, ad layout, pins/query language, coaching,
rankings, comparison engine, mechanics, or replay. Those are separate capabilities.
The feature list remains proposed. The dedicated-page architecture is approved
in the architectural direction section above.

## 10. Remaining research and decisions

Before implementation:

1. Confirm the sibling route shape and navigation entry point for the approved
   dedicated report page. It must not be hosted as a layout/page preset.
2. Decide whether Summary is part of the first slice or Damage Done is the landing view.
3. Audit each proposed table column against Chronicle processor outputs and tenant capabilities.
4. Specify compatible-filter preservation and clearing rules for every included metric.
5. Decide how multi-encounter selection, trash, phases, and downtime affect graph time and rates.
6. Choose the mobile adaptation; this desktop study does not justify copying its density to phones.
7. Specify accessibility for row series toggles, sorting, graph selection, and drilldowns.
8. Verify share-link restoration and current-workspace preservation when changing views.

Further WCL observation, if needed: raid/boss-only reports, large rosters, target
and enemy selectors, pet grouping, tooltips explaining columns, empty states,
pins, graph settings, event row expansion, pagination, and responsive behavior.
Compare, Mechanics, Rankings, Replay, Queries, and Components were visible but
not investigated. No full-product parity conclusion should be drawn from this study.

## 11. Implemented Chronicle first slice

The questions in §10 describe the pre-implementation checklist. The implemented
first slice uses `/instances/:instanceId/wcl`, independently lazy-loaded from
`App.tsx`. The instance menu has **Open report view**; the report has **Open panel
workspace**. Neither route changes the other view's saved layout. The report
retains the shared site header/footer, not the panel grid or layout providers.

### State and scope

- Summary is the default. Damage Done, Healing, Damage Taken, and Deaths are
  metric buttons, not independently configured panels.
- All encounters (including trash, wipes, and resets) is the default; the selector
  also supports an individual encounter. Repeated `encounter` URL parameters
  restore custom multi-encounter selections; there is no multi-select editor yet.
- `metric`, repeated `encounter`, `actor`, `ability`, `target`, `start`, `end`, and
  `death` restore the analysis. Times are milliseconds from the first selected
  encounter's start, with gaps retained. Unknown encounter/player IDs show a
  recoverable error rather than silently widening the selection.
- Metric switches preserve actor and interval but clear ability/target/death.
  Changing actor clears dependent filters; changing ability clears target.
  Changing encounters clears interval/death. Unrelated URL parameters survive.
- Player names open abilities; ability names open counterparties (targets for
  outgoing metrics, sources for damage taken). Separate labelled graph buttons
  toggle comparison lines. Sort and graph toggles are local presentation state,
  not share-link state.
- The graph supports drag selection plus labelled numeric inputs and reset.
  Deaths exposes the retained interval and its reset without drawing an unrelated
  damage graph. Recap aggregation keeps pre-interval history.
- Tables scroll horizontally on small screens using Chronicle's shared scrollbar;
  navigation wraps or scrolls rather than widening the document. Native buttons,
  selects, table captions, column/row headers, `aria-sort`, and `aria-pressed`
  expose the essential actions without pointer-only interaction.

### Metric audit and implementation boundary

`instance_report` is a worker-registered composite of existing damage done,
healing, damage taken, and death-summary processors. The processor-oriented
adapter in `usePanelAggregation.ts` retains the existing event cache, decoding,
worker transport, and cancellation infrastructure. It does not introduce a
second processing pipeline or change the existing panel API.

| Display | Implemented meaning |
| --- | --- |
| Amount / percentage | Sum of the existing processor's contributions / share of currently displayed rows |
| DPS / HPS / DTPS | Amount divided by elapsed selected interval, including gaps; not WCL active time |
| Damage Done | Existing damage-done amount including absorbed damage and overkill |
| Effective Healing | Existing unified healing, including recorded absorbs and legacy deficit reconstruction; preceding damage history is retained |
| Damage Taken | Existing incoming-damage calculation, including its overkill treatment |
| Hits / Crits | Available child-processor counts; absent fields display a dash, not fabricated zeroes |
| Overheal | Available healing contribution data; omitted from non-healing metric tables |
| Deaths | Recorded player deaths, with existing incoming-event recap and recorded health only |

All amount tables and graphs select from the same contribution cube. Graph bins
are bounded and zero-filled for downtime. A clipped bin's rate uses its actual
selected duration. A new encounter/interval aggregation scope remounts analysis
so the previous scope's totals cannot appear under new controls. Deaths loads
independently of the unused amount aggregation.

Metadata and site configuration must resolve before event consumers mount.
Backend access control remains unchanged; tenant-blocked or metadata-denied
pages do not mount event consumers. UUID canonicalization and cross-tenant links
preserve the report suffix and query state. The event provider uses the resolved
instance ID and is keyed by that ID.

### Deliberately unsupported in this slice

- WCL Events and Timelines presentation modes, pins/query language, comparisons,
  rankings, mechanics, replay, coaching, and WCL-specific active/mitigation/cast
  columns are not implemented.
- No claim of WCL numerical parity, pet-grouping parity, or advanced target/enemy
  selection parity. Existing Chronicle player/pet eligibility is retained.
- No separate encounter-phase selector, custom multi-encounter editor, or report
  layout editor. Unknown data is not inferred merely to fill a WCL-like column.
- No report-specific server Open Graph metadata route or image selection was
  added. Analysis URLs restore in the browser; rich social previews are outside
  this slice.
- No report-specific assistant/chat was added. The shared site layout currently
  suppresses global chat on instance-prefixed routes.

### Validation evidence

- Frontend production build (`pnpm build`) passed, including TypeScript, Vite,
  and static prerender steps.
- Full frontend unit suite passed: **547 files / 4,225 tests**, including the
  final loading/gate additions. These cover first-result loading, independent
  death loading, pending death links, metadata/site loading, denied metadata,
  tenant blocking, and resolved-ID event mounting. Final frontend typechecking
  also passed.
- All touched frontend files passed ESLint with no errors; the shared aggregation
  hook retains seven existing warnings (hook dependencies/ref cleanup and unused
  suppressions). The new report directory passes without warnings.
- Chromium browser validation used the existing recorded Zul'Gurub metadata and
  binary combat-stream fixtures through intercepted API responses, with Vite
  serving the application and real module workers. It verified canonical slug
  navigation, all five metrics, actor → ability → target drilldown, reload of the
  deep link, Back/Forward, death recap, interval propagation/reset, keyboard
  graph toggling and sorting, and 390px-wide document containment.
- The fixture browser intentionally returns 401 for anonymous `whoami`; those
  expected resource messages were the only console errors. No live backend,
  production tenant deployment, exhaustive screen-reader audit, or raid-scale
  performance benchmark was run. Cross-tenant URLs are unit-tested, not exercised
  against real tenant hosts.
