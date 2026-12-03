# Zul'Gurub basement auto-floor preview

This documents the two-floor calibration for the OctoWoW dataset. The basement
and support artifact are now published in the `turtle` namespace; the checked-in
preview fixture retains its original local-only paths for reproducibility.
No boss-name rule is needed. The existing encounter selector uses exact geometry
and optional recorded Z to distinguish the outdoor mesh (floor 1) from Arlokk's
basement (floor 2). Manual floor overrides and explicit floor telemetry retain
precedence.

## Inputs and reproduction

`zul-gurub-octo.preview.json` pins the two GLB hashes, dataset, reported instance,
and the operator's Arlokk basement label. Floor 2's `3d/local-*` path is deliberately
preview-only, not an uploaded CDN object. Downloads, raw client geometry, decoded
positions and the generated support artifact stay outside Git.

Prepare an external directory with `instance.json`, `positions.bin`, `manifest.json`,
`floor-1.glb` and `floor-2.glb`. The instance and stream are from
`https://octo.chronicleclassic.com/api/v1/raidlogs/instances/8H9roVAx4xwIR4SV` and
its `/events/unit_position` endpoint. Browser request headers are required.

Use the published turtle map manifest as the base. Copy map 309's legacy mesh and
render onto floor 1, preserving the legacy fields and native artwork. Add floor 2
with the basement mesh and calibrated render. Mesh paths must match the fixture.
The original outdoor GLB is available at
`https://icons.chronicleclassic.com/turtle/maps/3d/309-a5ca5828ca9b1161-zul-gurub-v002-open-top.glb`.
The basement is generated read-only from the OctoWoW client, not downloaded from
production. Its render manifest records the exact object selectors, Z cut and
source/archive provenance.

From `frontend/chronicle`:

```sh
node --experimental-strip-types scripts/floor-inference/validate.mjs \
  "$EXTERNAL_DIRECTORY" scripts/floor-inference/zul-gurub-octo.preview.json
```

The validator writes a content-addressed support artifact and
`floor-support-descriptor.json`. Add that descriptor as map 309's `floorSupport`
in the **local** manifest. The existing runtime loads it automatically. Preserve
`validated:false`. No parser or encounter-name mapping is required.

## Observed results and limits

`zul-gurub-result.json` records the offline diagnostic output without player data.
All 20,891 party observations have exact candidate parity between the support
index and GLB raycasts. There are zero ambiguous observations and 296 uncovered
observations (1.42%) under the existing three-yard Z tolerance. Arlokk has no
uncovered observations: all 213 fresh party samples support only floor 2.
The earlier 334-sample mesh check includes non-party units and cached snapshots,
so it has a different denominator from runtime voting.

The runtime encounter selector chooses floor 2 for Arlokk and floor 1 for the
other 65 encounters with party samples, with no uncertain encounter estimates.
Only Arlokk has an operator-provided floor label; the other choices are a sanity
check, not independently labeled floor accuracy.

The offline validator still exits 2. Its all-sample coverage gate fails on the
296 gaps, and its older time-local model cannot infer the exact Arlokk start
within the bounded lookahead window. The current runtime intentionally uses all
fresh encounter samples and chooses floor 2 unambiguously. Do not change the
labels, loosen Z tolerance or claim the diagnostic gate passed to conceal these
limits. There is no held-out floor-accuracy validation.

## Local integration checks

A browser preview of the real instance with the local manifest and assets confirms:

- Selecting Arlokk displays `Auto (Floor 2)` and renders players inside the room.
- A manual floor-1 override works; returning to Auto restores floor 2.
- Switching to Thekal displays `Auto (Floor 1)`; returning to Arlokk restores floor 2.

The decoder's large-buffer regression fails on the pre-fix regex with a stack
overflow and passes with the non-grouped base64 validator. All 616 replay-map
unit tests, frontend typechecking and targeted decoder lint pass. No new timers,
random inputs or network dependencies were added to unit tests.

## Publication

Published through Map Foundry on the operator's explicit approval. The render
layer defines floor 2 with `generated` name/bounds metadata, without inventing
native artwork. Native floor 1 and legacy outdoor assets remain intact; the
outdoor render and mesh are also attached to floor 1 for automatic selection.
Publishing to `turtle` affects every tenant using that icon namespace, not only
this instance.

The final basement mesh is
`3d/309-25d7cd0a2253b57a-zul-gurub-basement-floor-2-open-top.glb`.
Support was regenerated with this actual uploaded path and uploaded through the
dedicated Foundry support endpoint:
`support/309-5997b2269698a06d266d1486b6765fc528ccf0faf6a15b43cfa48ecacdfc2a0b.json`.
Its descriptor retains `validated:false` and the evaluation limits above.
Preview-only paths must never enter a production draft. ZIP mesh/render imports
do not include support or create generated floors.

Post-publication CDN checks verified both basement assets and the support hash;
only map 309 changed, with all 36 instances and 132 world maps retained. Running
the current runtime selector against the downloaded published manifest/support
still chooses basement for Arlokk and outdoors for the other 65 encounters.
The production browser checked immediately after publication still served the
old grouped-regex decoder and fell back to floor 1. Automatic selection on that
build requires an app release containing `107460389`; asset publication alone
does not deploy the reader frontend.
