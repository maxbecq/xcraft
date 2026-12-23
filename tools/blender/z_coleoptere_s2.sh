# The Z Coléoptère S2's game model: the full one in its own paints, the lean one, the first baked onto the second.
# Usage (from the repo's root): bash tools/blender/z_coleoptere_s2.sh <texture dir> <work dir> [bake size, 2048]
set -e
T=$1; J=$2; n=${3:-2048}
B="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender} -t ${THREADS:-6} -b --factory-startup"
mkdir -p $J
[ "$SKIP_FULL" = 1 ] || $B -P tools/blender/z_coleoptere_s2.py -- $T $J game=$J </dev/null >$J/plein.log 2>&1
$B -P tools/blender/z_coleoptere_s2.py -- $T $J game=$J low=1 </dev/null >$J/maigre.log 2>&1
node tools/meshy/decimate.mjs $J/low/coleoptere-meshy.glb $J/low.glb 5000 weld
node tools/meshy/plainglb.mjs $J/low.glb $J/low-plain.glb
$B -P tools/meshy/rebake.py -- $J/coleoptere-plein.blend $J/low-plain.glb $J/body.glb $n joints=0.03 </dev/null >$J/bake.log 2>&1
cp $J/body-couleur.png $J/cuite.png
python3 tools/meshy/zungrade.py $J/cuite.png $J/body-couleur.png   # its colours as baked, once graded by the game
SIZE=${SIZE:-2048} QUALITY=90 node tools/meshy/swapbody.mjs $J/low.glb $J/body.glb $J/mid.glb
node tools/blender/z_cut.mjs $J/mid.glb $J/coleoptere-meshy.glb
