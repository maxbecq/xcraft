#!/bin/bash
# Rend chaque maquette en PNG à 3× (net sur téléphone) avec Chrome sans tête, puis la planche récap.
# Usage : tools/maquettes-mobile/rendu.sh [dossier de sortie]
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
OUT="${1:-$HOME/Documents/INFORMATIQUE/xcraft-revues/mobile-maquettes}"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
mkdir -p "$OUT"

shot() { # nom, requête, largeur, hauteur, échelle
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files \
    --force-device-scale-factor="${5:-3}" --window-size="$3,$4" --virtual-time-budget=4000 \
    --screenshot="$OUT/$1.png" "file://$ICI/$2" >/dev/null 2>&1
  echo "$OUT/$1.png"
}

n=0
for e in selection commande ouvrier production construction; do
  n=$((n + 1))
  shot "$n-$e-portrait-droitier" "maquette.html?e=$e&o=p&m=d" 390 844
  shot "$n-$e-paysage-droitier" "maquette.html?e=$e&o=l&m=d" 844 390
  shot "$n-$e-paysage-gaucher" "maquette.html?e=$e&o=l&m=g" 844 390
done
shot "1-selection-portrait-gaucher" "maquette.html?e=selection&o=p&m=g" 390 844
shot "2-commande-paysage-droitier-haut-avant" "maquette.html?e=commande&o=l&m=d&haut=avant" 844 390
shot "2-commande-paysage-droitier-haut-apres" "maquette.html?e=commande&o=l&m=d&haut=apres" 844 390
shot "4-production-portrait-gaucher" "maquette.html?e=production&o=p&m=g" 390 844
# Menu circulaire : portrait seulement (abandonné en paysage le 03/12, remplacé par la bulle de l'écran 2).
shot "6-circulaire-portrait-droitier" "maquette.html?e=circulaire&o=p&m=d" 390 844
shot "6-circulaire-portrait-gaucher" "maquette.html?e=circulaire&o=p&m=g" 390 844
shot "7-z-circulaire-portrait-droitier" "maquette.html?e=circulaire&o=p&m=d&camp=z" 390 844
shot "7-z-production-portrait-droitier" "maquette.html?e=production&o=p&m=d&camp=z" 390 844
shot "0-planche-recap" "planche.html" 1800 4700 2
