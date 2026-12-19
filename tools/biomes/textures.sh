#!/bin/sh
# Ground textures of the Volcan and Astéroïdes planets, from the chosen pictures in recherches-visuelles (out of git);
# Astéroïdes' basalt comes ready-made seamless, the volcano's picture is made so here:
# seamless (blended with itself shifted by half, as tools/hud/gen.py does), and a normal map from the luminance.
# Run from the repository: sh tools/biomes/textures.sh   (needs ImageMagick)
set -e
SRC="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/recherches-visuelles/iter-2026-11-20"
OUT=public/textures
mkdir -p "$OUT"
seamless() { # in out
  magick "$1" -resize 1024x1024! \( +clone -roll +512+512 \) \( -size 1024x1024 xc: -fx 'min(1,1.6*max(abs(2*i/w-1),abs(2*j/h-1)))' \) -composite "$2"
}
normal() { # albedo out strength
  magick "$1" -colorspace Gray -blur 0x1 \( +clone -morphology Convolve Sobel:0 \) \( -clone 0 -morphology Convolve Sobel:90 \) -delete 0 \
    \( -clone 0 -evaluate Multiply "$3" -evaluate Add 50% \) \( -clone 1 -evaluate Multiply "$3" -evaluate Add 50% \) -delete 0,1 \
    \( -clone 0 -fill white -colorize 100 \) -combine -resize 512x512 -quality 85 "$2"
}
seamless "$SRC/sol-basalte-openai.png" /tmp/basalte.png
# Lifted so the slabs read under the dim red light (the patches of black basalt come from the planet's patch colour).
magick /tmp/basalte.png -modulate 105,110 -level 0%,62%,1.05 -quality 88 "$OUT/volcan-sol.jpg"
normal /tmp/basalte.png "$OUT/volcan-sol-n.jpg" 2.5
# Fractured basalt (FLUX.2 klein, local), already seamless: cut along its cracks (asteroides-carte/quilt.py), no blend.
AST="$SRC/../asteroides-carte/sols/sol-b-basalte-1-raccord-v2.png"
magick "$AST" -resize 1024x1024! -modulate 100,40 -quality 88 "$OUT/asteroides-sol.jpg"
normal "$AST" "$OUT/asteroides-sol-n.jpg" 3
ls -l "$OUT"
# Sanctuaire: the paving of irregular slabs (codex imagegen after the chosen target 4b, xcraft-revues, out of git), already
# seamless. Its teal taken out channel by channel, so the planet's level colours still tint it (grass in the joints stays
# greener than the stone); as bright on average as the drawn paving it replaces.
PAV="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/../xcraft-revues/idees/sanctuaire-sacre/grand-sanctuaire-3v3/pavage-4b/codex-dalles-texture.png"
k() { magick "$PAV" -format "%[fx:0.59/mean.$1]" info:; }
magick "$PAV" -resize 1024x1024! -channel R -evaluate Multiply "$(k r)" -channel G -evaluate Multiply "$(k g)" -channel B -evaluate Multiply "$(k b)" +channel -quality 88 "$OUT/sanctuaire-sol.jpg"
normal "$PAV" "$OUT/sanctuaire-sol-n.jpg" 2.5
# Its masonry (walls, buildings, fallen blocks): courses of dressed blocks (codex imagegen after target 4b), seamless; grey
# on average like the drawn blocks it replaces (0.8), so the stones' own colours tint it.
BLC="$(dirname "$PAV")/../retouches-0612b/codex-blocs.png"
kb() { magick "$BLC" -format "%[fx:0.8/mean.$1]" info:; }
magick "$BLC" -resize 512x512! -channel R -evaluate Multiply "$(kb r)" -channel G -evaluate Multiply "$(kb g)" -channel B -evaluate Multiply "$(kb b)" +channel -quality 88 "$OUT/sanctuaire-blocs.jpg"
normal "$BLC" "$OUT/sanctuaire-blocs-n.jpg" 2.5
# Jardins violets: grey wind-rippled sand (codex imagegen after the validated mock-up 2, made seamless and grey by it,
# xcraft-revues/biomes/biome-violet/sources, out of git). Grey only: the planet's level colours tint it.
VIO="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/../xcraft-revues/biomes/biome-violet/sources/sable-gris-raccord.png"
magick "$VIO" -resize 1024x1024! -colorspace sRGB -type TrueColor -quality 88 "$OUT/violet-sol.jpg"
normal "$VIO" "$OUT/violet-sol-n.jpg" 2.5
