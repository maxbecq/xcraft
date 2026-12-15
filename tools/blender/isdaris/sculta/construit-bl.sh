#!/bin/zsh
# ./construit-bl.sh <nom> : <nom>-bl.py (modèle Blender) → glb brut → peint.py → modeles/<nom>.glb + rendus de contrôle, comme construit.sh.
set -e
H=${0:A:h}; N=$1
R=/Users/keub/Documents/INFORMATIQUE/xcraft-revues/isdaris/sculta-1412
blender -b --factory-startup -P $H/$N-bl.py 2>&1 | grep -iE "^Error|Traceback|^ok" || true
blender -b --factory-startup -P $H/peint.py -- $H/modeles/$N-sculta.glb $H/modeles/$N.glb $R 2>&1 | grep -iE "^Error|Traceback" || true
echo "ok $N"
