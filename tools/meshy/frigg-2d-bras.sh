#!/bin/bash
# usage: bras.sh <source> <id> : raccourcit les bras de la planche 2D de Frigg (codex-imagegen), le reste inchangé
O=/Users/keub/Documents/INFORMATIQUE/xcraft-revues/dieux/frigg/2d-1512
SRC=$O/$1.png
P="Image 1 ($SRC) is a 2048x768 four-view turnaround sheet of Frigg (front, three-quarter, side profile, back). Edit image 1 only, identically in all four views: make BOTH ARMS clearly SHORTER, by about 12 percent of their length, shortening the upper arm (shoulder to elbow) and the forearm (elbow to wrist) together; the shoulders do not move. Target positions in pixels from the top of the image: the free hanging hand has its wrist (bottom of the gold cuff) at y=373 and its fingertips at y=423, which is just below the keys' ring, at the upper thigh; the elbows sit at about y=290, a little above the belt buckle (y=343). The hand on the staff closes around the staff a bit higher than now, at about y=315. Hands keep a normal size and stay closed and relaxed. Keep everything else exactly identical to image 1: head, face and expression, diadem, hair and braids, shoulders, belt height, skirt, cape, staff, keys, colors, scale, ground line, layout and background. Same hand-painted stylized World of Warcraft rendering, no text, no labels, no watermark."
bash ~/.claude/skills/codex-imagegen/codex-imagegen.sh "$P" "$O/$2.png" "$SRC" </dev/null > "$O/$2.log" 2>&1
echo done $2
