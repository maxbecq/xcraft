#!/usr/bin/env bash
# The Trône's grid modules (point 321) from DA Isdaris's painted exports (tools/blender/isdaris/sculta/construit.sh writes
# modeles/<name>.glb, not tracked: their sources are the .sculta files and peint.py) into public/models: cut from some
# 400 000 triangles (rounded bevels) to a few thousand (decimate.py), placed and sized by fable.mjs, and compressed.
# Usage: bash tools/meshy/extgrid.sh <dir holding relais.glb and concentrateur.glb> [work dir]
set -euo pipefail
tmp=${2:-$(mktemp -d)}
mkdir -p "$tmp"
for n in relais concentrateur; do
  blender -b --factory-startup -P tools/meshy/decimate.py -- "$1/$n.glb" "$tmp/$n.glb" "${RATIO:-0.05}" "${MIN:-1600}" 2>&1 | grep -E '^decimate|Error' || true
done
node tools/meshy/fable.mjs "$tmp" public/models modrelais modconcentrateur
for t in modrelais modconcentrateur; do SIZE=1024 bash tools/meshy/compress.sh "public/models/$t-meshy.glb"; done
