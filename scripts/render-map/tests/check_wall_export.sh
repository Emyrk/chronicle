#!/usr/bin/env bash
# Integration check with an original room, a tall wall, and a downward ceiling.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cat > "$work/room.obj" <<'OBJ'
o room
v 10 20 3
v 30 20 3
v 30 40 3
v 10 40 3
v 10 20 33
v 30 20 33
v 30 40 33
v 10 40 33
f 1 2 3
f 1 3 4
f 1 5 6
f 1 6 2
f 5 7 6
f 5 8 7
OBJ
render_room() {
  local out=$1
  shift
  "${BLENDER:-blender}" -b -t 2 --python-exit-code 1 -P tools/export_glb.py -- \
    --obj "$work/room.obj" --outdir "$work/$out" --skip-full \
    --height-width 64 --persp-width 64 "$@"
}
render_room default
render_room walls --keep-walls --match-frame "$work/default/height.json"
grep -q '"faces_kept": 2,' "$work/default/height.json"
grep -q '"faces_kept": 4,' "$work/walls/height.json"
grep -q '"extra_wall_faces": 2,' "$work/walls/height.json"
grep -q '"ceiling_removed": 2,' "$work/walls/height.json"
if render_room shifted --rot 0 --match-frame "$work/default/height.json" > "$work/error" 2>&1; then
  echo "Expected rotation mismatch" >&2
  exit 1
fi
grep -q 'rotation differs' "$work/error"
test ! -f "$work/shifted/map-open-top.glb"
sed "s/^v 10 /v 9 /" "$work/room.obj" > "$work/moved.obj"
mv "$work/moved.obj" "$work/room.obj"
if render_room moved --keep-walls --match-frame "$work/default/height.json" > "$work/error" 2>&1; then
  echo "Expected bounds mismatch" >&2
  exit 1
fi
grep -q "bounds_wow differs" "$work/error"
test ! -f "$work/moved/map-open-top.glb"

# Terrain --roof-cull + --keep-walls + --match-frame integration check.
# Synthetic interior WMO group (MOGP flags 0x2000) with a floor (z=0), a sloped wall
# (|nz| ~ 0.37, between 0.25 and 0.5) over the floor, and a flat ceiling (nz = -1) over the floor.
mkdir -p "$work/raw/obj" "$work/raw/wmo/999/groups"
python3 - "$work/raw/wmo/999/groups/group_000.wmo" <<'PY'
import struct, sys
# Minimal MOGP chunk with flags=0x2000 at offset +16 from b"PGOM"
with open(sys.argv[1], "wb") as f:
    f.write(b"PGOM" + struct.pack("<IIII", 68, 0, 0, 0x2000))
PY
cat > "$work/raw/obj/terrain.obj" <<'OBJ'
o terrain_32_32
v 0 0 0
v 40 0 0
v 40 40 0
v 0 40 0
f 1 2 3
f 1 3 4
o wmo_999_32_32_0_group_000
v 5 5 1
v 35 5 1
v 35 35 1
v 5 35 1
v 5 5 20
v 35 5 20
v 10 10 10
v 30 10 10
v 30 14 20
v 10 14 20
v 10 10 20
v 30 10 20
v 30 30 20
v 10 30 20
f 5 6 7
f 5 7 8
f 5 9 10
f 5 10 6
f 11 12 13
f 11 13 14
f 15 17 16
f 15 18 17
OBJ
render_terrain() {
  local out=$1
  shift
  "${BLENDER:-blender}" -b -t 2 --python-exit-code 1 -P tools/export_glb.py -- \
    --obj "$work/raw/obj/terrain.obj" --outdir "$work/$out" --kind terrain \
    --keep-buried --roof-cull --skip-full --height-width 64 --persp-width 64 "$@"
}
render_terrain t-default
render_terrain t-walls --keep-walls --match-frame "$work/t-default/height.json"
render_terrain t-ceil --nonwalkable-ceilings --match-frame "$work/t-default/height.json"
python3 - "$work/t-default/height.json" "$work/t-walls/height.json" "$work/t-ceil/height.json" "$work/t-ceil/map-open-top.glb" <<'PY'
import json, struct, sys
d = json.load(open(sys.argv[1]))
w = json.load(open(sys.argv[2]))
c = json.load(open(sys.argv[3]))
assert d["support_cull"]["roof"]["faces_removed"] == 4, d["support_cull"]["roof"]
assert "extra_wall_faces" not in d["support_cull"]["roof"]
assert w["support_cull"]["roof"]["faces_removed"] == 2, w["support_cull"]["roof"]
assert w["support_cull"]["roof"]["extra_wall_faces"] == 2, w["support_cull"]["roof"]
assert w["support_cull_args"]["keep_walls"] is True
assert c["support_cull"]["roof"]["nonwalkable_ceiling_faces"] == 4, c["support_cull"]["roof"]
assert c["support_cull_args"]["nonwalkable_ceilings"] is True
glb = open(sys.argv[4], "rb").read()
jlen = struct.unpack_from("<I", glb, 12)[0]
j = json.loads(glb[20:20 + jlen])
ceils = [n for n in j["nodes"] if n.get("name") == "ceilings"]
assert len(ceils) == 1 and ceils[0].get("extras") == {"chronicleWalkable": False}, ceils
PY
if render_terrain t-shifted --rot 0 --match-frame "$work/t-default/height.json" > "$work/t-error" 2>&1; then
  echo "Expected terrain rotation mismatch" >&2
  exit 1
fi
grep -q 'rotation differs' "$work/t-error"
test ! -f "$work/t-shifted/map-open-top.glb"
sed "s/^v 0 0 0$/v -1 0 0/" "$work/raw/obj/terrain.obj" > "$work/raw/obj/terrain-moved.obj"
mv "$work/raw/obj/terrain-moved.obj" "$work/raw/obj/terrain.obj"
if render_terrain t-moved --keep-walls --match-frame "$work/t-default/height.json" > "$work/t-error" 2>&1; then
  echo "Expected terrain bounds mismatch" >&2
  exit 1
fi
grep -q 'bounds_wow differs' "$work/t-error"
test ! -f "$work/t-moved/map-open-top.glb"
echo "Wall export checks passed"
