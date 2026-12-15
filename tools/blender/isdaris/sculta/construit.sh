#!/bin/zsh
# ./construit.sh <nom> : <nom>.sculta (Sculta, même moteur que le MCP) → glb brut → peint.py → modeles/<nom>.glb + rendus de contrôle
# dans xcraft-revues/isdaris/sculta-1412/. Les glb ne sont pas suivis (voir ../.gitignore) : la source est le .sculta.
set -e
H=${0:A:h}; N=$1
SC=$(ls -d ~/.npm/_npx/*/node_modules/.bin/sculta | tail -1)
R=/Users/keub/Documents/INFORMATIQUE/xcraft-revues/isdaris/sculta-1412
mkdir -p $H/modeles $R
$SC eval --scene --no-strict --out $H/modeles/$N-sculta.glb $H/$N.sculta > $H/modeles/$N-sculta.log
blender -b --factory-startup -P $H/peint.py -- $H/modeles/$N-sculta.glb $H/modeles/$N.glb $R 2>&1 | grep -iE "^Error|Traceback" || true
echo "ok $N"
