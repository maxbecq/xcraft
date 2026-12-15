#!/bin/bash
# usage: retouche.sh <source> <id> : tête plus petite, bras plus courts, expression douce de l'A3 (codex-imagegen)
O=/Users/keub/Documents/INFORMATIQUE/xcraft-revues/dieux/frigg/2d-1512
SRC=$O/$1.png; A3=$O/ref-a3-visages.png
P="Image 1 ($SRC) is a four-view turnaround sheet of Frigg (front, three-quarter, side profile, back). Image 2 ($A3) shows the validated face of Frigg. Edit image 1 only, identically in all four views:
1. HEAD about 5 percent smaller (skull, face, hair around the head and the winged diadem scaled together), the top of the skull staying at the same height; the chin moves up slightly, the neck stays the same length.
2. ARMS shorter: shorten the forearms and upper arms by about 10 percent so the elbows sit just above the belt and the wrists at hip level; the free hand hangs with fingertips at upper-thigh level, the staff hand closes around the staff a little higher; hands keep a normal size.
3. FACE: a softer, calm and serene expression exactly like image 2: relaxed brows, no frown, gentle eyes with the glowing cyan irises, small neutral lips; same face shape as image 2.
Keep everything else of image 1 exactly identical: the belt height, torso length, skirt, cape, staff, keys, costume, colors, layout, scale, ground line and background. Same hand-painted stylized World of Warcraft rendering, no text, no labels, no watermark."
bash ~/.claude/skills/codex-imagegen/codex-imagegen.sh "$P" "$O/$2.png" "$SRC" "$A3" </dev/null > "$O/$2.log" 2>&1
echo done $2
