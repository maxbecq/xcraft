# A Z building's game model brought down to a triangle budget (the user, 20/12: 4 000 to 9 000, as SC2's), its lost
# relief baked back as a normal map, as the gods' (tools/meshy/decimate.mjs, bakenormal.py, addnormal.mjs).
# Usage: bash tools/blender/z_cut.sh <type> <triangles> <dir of z_<type>.py game= exports> <work dir>
set -e
t=$1; n=$2; J=$3; W=$4/$t
mkdir -p $W
if [ -f "$J/low/$t-meshy.glb" ]; then
  # (a model exported with low=1 too: the cut starts from its lean shape, one skin per hull; REBAKE=1 paints it)
  node tools/meshy/decimate.mjs $J/low/$t-meshy.glb $W/low.glb $n weld
else
  node tools/meshy/decimate.mjs $J/$t-meshy.glb $W/low.glb $n
fi
node tools/meshy/plainglb.mjs $W/low.glb $W/low-plain.glb
while pgrep -x Blender >/dev/null; do sleep 20; done  # one Blender at a time
if [ "$REBAKE" = 1 ]; then
  # (REBAKE=1: a body whose atlas the cut cannot keep off, its UVs made anew and its colour baked again: tools/meshy/rebake.py,
  # its options in REBAKE_ARGS: the Pod supérieur's « soft fine=0,-1,0.048,1,1,0.052,0.4;0,-1,0.2505,1,1,0.2515,0.4;0,-1,0.68,1,1,0.683,0.4;0,-1,1.518,1,1,1.5205,0.6;0,-1,0.66,1,1,3,1.8;0,-1,0.255,1,1,0.66,1.3 »,
  # its dome sharper than its fins, they than its plinth, its hidden floors coarse)
  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/meshy/rebake.py -- $J/$t-meshy.glb $W/low-plain.glb $W/body.glb 2048 $REBAKE_ARGS > $W/bake.log 2>&1
  node tools/meshy/swapbody.mjs $W/low.glb $W/body.glb $W/mid.glb
else
  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/meshy/bakenormal.py -- $J/$t-meshy.glb $W/low-plain.glb $W/normale.png 1024 > $W/bake.log 2>&1
  node tools/meshy/addnormal.mjs $W/low.glb $W/normale.png $W/mid.glb
fi
cp $W/mid.glb public/models/$t-meshy.glb
SIZE=${SIZE:-1024} bash tools/meshy/compress.sh public/models/$t-meshy.glb
node tools/blender/z_cut.mjs public/models/$t-meshy.glb public/models/$t-meshy.glb
