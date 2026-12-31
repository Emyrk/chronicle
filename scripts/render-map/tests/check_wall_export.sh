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
echo "Wall export checks passed"
