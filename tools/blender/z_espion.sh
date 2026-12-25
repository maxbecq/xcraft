# The Z Espion's game model: the full one in its own paints, the lean one, the first baked onto the second.
# Usage (from the repo's root): bash tools/blender/z_espion.sh <texture dir> <work dir> [bake size, 2048]
# Leaves in the work dir zespion-meshy.glb and body-couleur.png (tools/hd/build.py's source).
set -e
T=$1; J=$2; n=${3:-2048}
B="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender} -t ${THREADS:-3} -b --factory-startup"
# more texels for the player's panels, the brow's grille and the eye (Blender axes: x either side)
F="0.07,-0.066,0.15,0.16,0.008,0.28,${KP:-2.4};0,-0.088,0.24,0.04,-0.002,0.32,${KG:-2.4};0,-0.2,0.12,0.06,-0.08,0.26,${KE:-1.8}"
mkdir -p $J
$B -P tools/blender/z_espion.py -- $T $J game=$J </dev/null >$J/plein.log 2>&1
$B -P tools/blender/z_espion.py -- $T $J game=$J low=1 </dev/null >$J/maigre.log 2>&1
node tools/meshy/decimate.mjs $J/low/zespion-meshy.glb $J/low.glb 3000 weld
node tools/meshy/plainglb.mjs $J/low.glb $J/low-plain.glb
$B -P tools/meshy/rebake.py -- $J/zespion-plein.blend $J/low-plain.glb $J/body.glb $n joints=0.01 soft "fine=$F" </dev/null >$J/bake.log 2>&1
SIZE=${SIZE:-512} RELIEF=${RELIEF:-256} QUALITY=${QUALITY:-88} node tools/meshy/swapbody.mjs $J/low.glb $J/body.glb $J/mid.glb
node tools/blender/z_cut.mjs $J/mid.glb $J/zespion-meshy.glb
