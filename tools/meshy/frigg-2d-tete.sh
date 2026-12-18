#!/bin/bash
# usage: tete.sh <source> <id> : agrandit les têtes de la planche 2D de Frigg (codex-imagegen), gabarit Athéna 2D
O=/Users/keub/Documents/INFORMATIQUE/xcraft-revues/dieux/frigg/2d-1512
SRC=$O/$1.png; ATH=$O/ref-athena-4vues.png
P="Image 1 ($SRC) is a four-view turnaround sheet of Frigg (front, three-quarter, side, back). Image 2 ($ATH) shows the target head-to-body proportion (Athena). Edit image 1 only: in all four views make Frigg's HEAD about 20 percent larger (skull, face, ears, hair volume around the head and the winged diadem scaled together), so that the head from top of skull to chin measures 1/8 of the total height of the figure, like the head of Athena in image 2. Keep the feet on the same ground line and the body, neck length, shoulders, waist, arms, hands, costume, cape, staff, keys, colors, pose and layout of image 1 exactly identical; the neck stays of normal length. Same hand-painted stylized World of Warcraft rendering, same plain mid-grey background, no text, no labels, no watermark."
bash ~/.claude/skills/codex-imagegen/codex-imagegen.sh "$P" "$O/$2.png" "$SRC" "$ATH" </dev/null > "$O/$2.log" 2>&1
echo done $2
