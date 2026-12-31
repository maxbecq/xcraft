# The Z Nid's model from its script to its file: shape and maps (Blender), paint, game file (meshopt, 1024 webp).
# Usage (from the repo's root): bash tools/blender/z_nid.sh <work dir> <rust sheet.png> <steel sheet.png> [bake size, 2048] [grand]
set -e
W=$1
B="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender} -t ${THREADS:-4} -b --factory-startup"
$B -P tools/blender/z_nid.py -- $W bake=${4:-2048} $5
${PYTHON:-python3} tools/blender/z_nid_paint.py $W $2 $3
$B $W/nid.blend -P tools/blender/z_nid_views.py -- $W/nid $W/couleur.png glb=$W/nid-meshy.glb
SIZE=${SIZE:-1024} QUALITY=90 bash tools/meshy/compress.sh $W/nid-meshy.glb
