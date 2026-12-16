#!/bin/bash
# Frigg v9 en 3D, d'après la planche 2D v9 validée le 15/12 (xcraft-revues/dieux/frigg/2d-1512/v9.png) :
# tirage Meshy 7.1 multi-vues (face, 3/4, profil, dos ; texture meshy-7 2K) -> réduit -> corps peint -> bâton séparé ->
# poing commun (godfist.py, v3d ca7e7502) sur la main du bâton -> joint du poignet fermé -> bâton remis sur la prise.
# usage : frigg-v9.sh <dossier> <dossier des outils godfist> ; le dossier contient meshy-v9.glb et face.png
set -e
V=$1; G=$2; T=$(cd "$(dirname "$0")" && pwd); B=/Applications/Blender.app/Contents/MacOS/Blender
E=-0.43,0.0,2.38; W=-0.534,-0.352,2.398  # coude et poignet droits relevés à l'image (TOP 4), le poing enfoncé de 5 cm dans la manchette
L=${HAND:-0.38}  # main réduite de 12 % (l'utilisateur 15/12 sur v9 : « légèrement réduire la taille de la main pour permettre un raccord plus facile avec le bracelet »)
R=$(python3 -c "print(round(0.0949*$L, 4))")  # le fût au trou du poing (Gungnir : 0.0949 main)
run() { $B -b --factory-startup -P "$@" 2>&1 | grep -E "texels|saturé|lueurs|bâton|fût|forearm|or de|déplacé|Error|line [0-9]" || true; }
run $T/frigg-reduire.py -- $V/meshy-v9.glb $V/reduit.glb 60000 30000 30
run $T/frigg-corps.py -- $V/reduit.glb $V/corps.glb $V/face.png --or-sat=${OR_SAT:-1.2}
run $T/frigg-v9-baton.py -- separer $V/corps.glb $V/corps-nu.glb $V/baton.glb
run $G/godfist.py -- $V/corps-nu.glb $V/poing.glb --side=right --elbow=$E --wrist=$W --axis=0,0,1 --radius=$R --hand=$L --mould=$G/godfist-odin.glb
BACK=${BACK:--0.15} run $T/frigg-v9-manchette.py -- $V/poing.glb $V/poing-m.glb $E $W
cp $V/poing.json $V/poing-m.json
FUT_R=$R run $T/frigg-v9-baton.py -- placer $V/poing-m.glb $V/poing-m.json $V/baton.glb $V/frigg-v9.glb
grep -E "bend|shaft_out" $V/poing.json
# Version B (main d'Athéna v14), après la chaîne ci-dessus :
#   godfist.py corps-nu.glb poing.glb --side=right --elbow=-0.43,0.0,2.38 --wrist=-0.518,-0.300,2.40 --axis=0,0,1 --radius=0.0285 --hand=0.30
#   frigg-v10-poignet.py poing.glb poing-p.glb -0.43,0.0,2.38 -0.518,-0.300,2.40 --r=0.075 --f=0.62
#   FUT_R=0.0285 frigg-v9-baton.py placer poing-p.glb poing.json baton.glb frigg-v10b.glb
# v11 (retenue, d'après B ; l'utilisateur 15/12 : « légèrement descendre la main puis faire la jonction propre avec l'avant bras ») :
#   frigg-v11-avantbras.py corps-nu.glb corps-bras.glb -0.43,0.0,2.38 -0.518,-0.300,2.40 --angle=12   (poignet → corps-bras.json)
#   godfist.py corps-bras.glb poing.glb --side=right --elbow=-0.43,0.0,2.38 --wrist=-0.5172,-0.2974,2.3346 --axis=0,0,1 --radius=0.0285 --hand=0.30
#   frigg-v10-poignet.py poing.glb poing-p.glb -0.43,0.0,2.38 -0.5172,-0.2974,2.3346 --r=0.075 --f=0.62
#   FUT_R=0.0285 frigg-v9-baton.py placer poing-p.glb poing.json baton.glb frigg-v11.glb
# v12 (d'après v10 B, avant-bras à sa place ; l'utilisateur 16/12 : « baisser la main […] par rapport au poignet, pour mieux l'aligner ») :
#   la main pliée de 8° vers le bas au poignet = l'axe du poing (et du bâton) couché de 8° autour de cross(avant-bras, z) ; wrist_bend 12,2 → 4,2
#   godfist.py corps-nu.glb poing.glb --side=right --elbow=-0.43,0.0,2.38 --wrist=-0.518,-0.300,2.40 --axis=0.03917,0.13355,0.99027 --radius=0.0285 --hand=0.30
#   frigg-v10-poignet.py poing.glb poing-p.glb -0.43,0.0,2.38 -0.518,-0.300,2.40 --r=0.08 --f=0.62
#   FUT_R=0.0285 frigg-v9-baton.py placer poing-p.glb poing.json baton.glb frigg-v12.glb   (le bâton couché sur l'axe du poing)
# v13 (d'après v12 ; l'utilisateur 16/12 : « translater légèrement la main vers le bas pour diminuer la différence de niveau ») :
#   (godfist de v12) puis frigg-v13-descente.py poing.glb poing.json poing-d.glb poing-d.json --d=0.025
#   frigg-v10-poignet.py poing-d.glb poing-p.glb -0.43,0.0,2.38 -0.518,-0.300,2.40 --r=0.08 --f=0.62
#   FUT_R=0.0285 frigg-v9-baton.py placer poing-p.glb poing-d.json baton.glb frigg-v13.glb
# v14 (d'après v13 ; l'utilisateur 16/12 : « nettoye la jonction entre la manche et la main ») : à la place de frigg-v10-poignet.py
#   frigg-v14-jonction.py poing-d.glb poing-j.glb -0.43,0.0,2.38 -0.518,-0.300,2.40 0.025 --al=-0.022 --kf=1.02
#   FUT_R=0.0285 frigg-v9-baton.py placer poing-j.glb poing-d.json baton.glb frigg-v14.glb
# En jeu (16/12, « OK pour Frigg. Fais l'animation de marche. ») : marques et taille du jeu, sans toucher forme ni peinture
#   frigg-jeu.py frigg-v14.glb public/models/frigg-meshy.glb poing-d.json --echelle=0.9   (puis godrig.ts RIGS.frigg) ;
#   marche v2 : le même appel détache aussi l'avant-bras gauche de la hanche (`--coude`, 2,2 par défaut ; `--main`, 2,1)
