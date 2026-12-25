# The Z Espion's game model: the full one in its own paints, the lean one, the first baked onto the second.
# Usage (from the repo's root): bash tools/blender/z_espion.sh <texture dir> <work dir> [bake size, 2048]
# Leaves in the work dir zespion-meshy.glb and body-couleur.png (tools/hd/build.py's source).
set -e
T=$1; J=$2; n=${3:-2048}
B="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender} -t ${THREADS:-3} -b --factory-startup"
mkdir -p $J
$B -P tools/blender/z_espion.py -- $T $J game=$J </dev/null >$J/plein.log 2>&1
$B -P tools/blender/z_espion.py -- $T $J game=$J low=1 </dev/null >$J/maigre.log 2>&1
node tools/meshy/decimate.mjs $J/low/zespion-meshy.glb $J/low.glb 3000 weld
node tools/meshy/plainglb.mjs $J/low.glb $J/low-plain.glb
$B -P tools/meshy/rebake.py -- $J/zespion-plein.blend $J/low-plain.glb $J/body.glb $n joints=0.01 </dev/null >$J/bake.log 2>&1
SIZE=${SIZE:-512} RELIEF=${RELIEF:-256} QUALITY=${QUALITY:-88} node tools/meshy/swapbody.mjs $J/low.glb $J/body.glb $J/mid.glb
node tools/blender/z_cut.mjs $J/mid.glb $J/zespion-meshy.glb
