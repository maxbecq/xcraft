# A Z weapon module (tools/blender/z_armes.py game=) cut to a triangle budget, its relief baked back as a normal map:
# z_cut.sh, its result under the module's own name.
# Usage: bash tools/blender/z_arme_cut.sh <name> <triangles> <game dir> <work dir>
# REBAKE=1 (z_cut.sh) for the Lance-roquettes and the Mitrailleuse: their paint smeared across the cut edges otherwise.
set -e
SIZE=${SIZE:-512} bash tools/blender/z_cut.sh zw_$1 $2 $3 $4
mv public/models/zw_$1-meshy.glb public/models/zw_$1.glb
