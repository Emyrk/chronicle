# Offline mesh-compression comparison

Run from an environment with the frontend's `three` and `three-mesh-bvh`
packages available (no browser, network, or game assets required for tests):

```sh
node frontend/chronicle/scripts/mesh-compression/compare.mjs original.glb compressed.glb
node frontend/chronicle/scripts/mesh-compression/compare.mjs original.glb compressed.glb --step 1
node --test frontend/chronicle/scripts/mesh-compression/compare.test.mjs
```

The CLI emits JSON and exits 1 for rejected comparisons, invalid options, or
unsupported inputs. Inputs must be self-contained GLB v2 static triangle meshes.
URI resources (even data URIs), skins, morph targets and instanced meshes are
unsupported. Images must be embedded bufferViews. Image bytes are hashed before
material/texture references are removed for geometry-only GLTFLoader parsing.
MeshoptDecoder decodes compressed geometry; buffer/accessor extensions remain
intact. No texture decoding or recompression occurs.

## Manual compression candidate

Run the pinned compressor manually, with distinct input/output paths **outside
Git** (replace these example absolute paths):

```sh
npx --yes gltfpack@0.24.0 -i /external/original.glb -o /external/compressed.glb -cc -kn -km -vp 16
```

Keep names and materials, enable meshopt compression, and use 16-bit position
quantization. Do not add `-si` simplification or texture recompression options.
Retain the original as an external comparison baseline, not a second published
asset. Compare and visually inspect the candidate first, then publish only the
single compressed candidate if accepted. The CLI never compresses or publishes
anything itself.

If the quantized candidate fails, do not loosen the gates just to publish it. Try
`-cc -kn -km -noq` instead (omit `-vp 16`), which disables vertex quantization
while retaining Meshopt compression. `-vp` supports at most 16 bits in this pinned
version; larger values do not give a higher-precision candidate. Re-run the check
and inspect the replay before publishing either recipe.

## Local visual review

```sh
node frontend/chronicle/scripts/mesh-compression/preview.mjs /external/review-directory --port 4174
node --test frontend/chronicle/scripts/mesh-compression/preview.test.mjs
```

Open `http://127.0.0.1:4174`. The server binds only to loopback, uses installed
Three.js modules (no CDN), and serves only the selected asset files and a fixed
module allowlist. Stop it with Ctrl+C. Do not expose it through a public proxy.

By default it discovers complete `NAME-report.json`, `NAME-original.glb`, and
`NAME-compressed.glb` sets. `zg-noq-report.json` may use `zg-original.glb` with
`zg-noq-compressed.glb`. Incomplete sets are skipped. To choose and order maps,
put a `review.json` array in that directory, using direct filenames:

```json
[
  {
    "name": "Onyxia",
    "original": "turtle-249-original.glb",
    "candidate": "turtle-249-compressed.glb",
    "report": "turtle-249-report.json"
  }
]
```

Original and candidate load side by side with synchronized orbit, zoom, and pan.
The viewer zeros root child positions, frames their union bounds, displays byte
savings and numeric report summaries, and retains the authored materials,
including liquid materials. Use **Frame map** to reset the view. Large maps can
consume substantial browser memory since both versions load at once.

The header summarizes savings and numerical checks, with hover explanations.
**Show differences** toggles sampled markers: amber for shared height errors
above 0.5 yard, red for lost hits, and cyan for gained hits. Shared height errors
also get a vertical line between the two heights. Markers draw through geometry
to remain locatable, so visibility does not imply a spot is on the visible floor.
Select a sample and click **Focus difference** to zoom both cameras to that spot
while preserving their viewing direction. Markers use each model's available
height; a missing hit has no marker on that side. Marker radii never exceed two
yards. **Frame map** restores the full view.

Only the first 20 height examples and first 20 coverage examples in probe order
are displayed, not the worst 20 or an exhaustive list. An empty list means no
>0.5 yard / coverage examples are present in the report, not visual equivalence.
This is a sampled location highlight, not a visual-diff image or layer overlay.
Regenerate older reports to include `coverageOutliers` before coverage review.

This is a basic lit Three.js viewer, not the Chronicle replay renderer. It does
not reproduce game-specific water shaders, camera collision, floor selection,
or every runtime material adjustment. Reports are precomputed, not recalculated
or cryptographically bound to the files, so regenerate them after any asset
change. A passing report is not visual approval. State approval or rejection in
chat; the viewer stores no approval and publishes nothing.

## Measurements and defaults

- Zero each root scene child's position, matching frontend map centering. Bake
  world transforms and build BVHs. No vertex correspondence is assumed.
- Probe downward on a shared X/Z grid over the union bounds, starting at its
  minimum X/Z with **2 yard** spacing. Select the highest upward-facing hit,
  including roofs. A grid over 10 million rays is rejected; increase `--step`.
- Report median (nearest rank), p99 and maximum absolute height differences on
  shared hits; lost/gained hits; and counts above 0.5 yard. Include up to 20
  outlier coordinates, with the full count even if examples are truncated.
- Accept p99 height error **<= 0.05 yard**, maximum bounds-coordinate delta
  **<= 0.02 yard**, changed coverage **<= 0.1% of rays hitting either model**,
  and height error >0.5 yard on **<= 0.1% of rays hitting both**.
- Require no triangle loss, identical `liquid_*` node-name multisets (including
  duplicates), and identical SHA256 multisets of embedded image payloads.
- Reject no shared upward-facing hits, empty geometry and nonfinite values.

Rare edge quantization outliers may pass these conservative sampled thresholds;
maximum height error is reported but is not itself a gate. Units assume the map's
existing yard coordinates, with Y up. This is a **limited sampled floor test**,
not proof of visual quality or complete geometric equivalence. It can miss small
features, lower floors, vertical walls, UV/normal/material changes, or errors
between probes. Unchanged image bytes do not prove unchanged texture mapping.
Use a finer grid and visual inspection as needed. This tool does not modify or
wire itself into the asset pipeline.
