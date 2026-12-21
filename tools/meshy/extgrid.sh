#!/usr/bin/env bash
# The Trône's grid modules (point 321) from DA Isdaris's painted exports (tools/blender/isdaris/sculta/construit.sh writes
# modeles/<name>.glb, not tracked: their sources are the .sculta files and peint.py) into public/models: cut from some
# 400 000 triangles (rounded bevels) to under 10 000 each (decimate.py; 21/12: was 1600 faces at least
# per part, 46 000 in all), placed and sized by fable.mjs, and compressed.
# Usage: bash tools/meshy/extgrid.sh <dir holding relais.glb and concentrateur.glb> [work dir]
set -euo pipefail
tmp=${2:-$(mktemp -d)}
mkdir -p "$tmp"
for n in relais concentrateur; do
  blender -b --factory-startup -P tools/meshy/decimate.py -- "$1/$n.glb" "$tmp/$n.glb" "${RATIO:-0.01}" "${MIN:-250}" 2>&1 | grep -E '^decimate|Error' || true
done
node tools/meshy/fable.mjs "$tmp" public/models modrelais modconcentrateur
for t in modrelais modconcentrateur; do SIZE=1024 bash tools/meshy/compress.sh "public/models/$t-meshy.glb"; done
# The Relais's heart and basin keep their triangles through Blender's delimits: cut under 10 000 in all (polygon budget
# of 21/12, a repeated module) by meshoptimizer.
node tools/meshy/decimate.mjs public/models/modrelais-meshy.glb public/models/modrelais-meshy.glb 9800
# The Concentrateur's marble pillars tore under Blender's collapse (HD review, 21/12): it is cut instead from its 0.9.287
# glb (archived with the sources, CONC_SRC) by meshoptimizer, which keeps their shape.
CONC_SRC=${CONC_SRC:-/Users/keub/Documents/INFORMATIQUE/xcraft-sources-3d/glb-avant-reduction-0.9.287/modconcentrateur-meshy.glb}
node tools/meshy/decimate.mjs "$CONC_SRC" public/models/modconcentrateur-meshy.glb 9800
SIZE=1024 bash tools/meshy/compress.sh public/models/modconcentrateur-meshy.glb
