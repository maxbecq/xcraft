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
# Jardins violets: the validated mock-ups' own pictures, cut out as they are (xcraft-revues/biomes/biome-violet, out of
# git). Ground crops un-squashed (×1.75 deep, the camera's 35° pitch) but not turned: render/mixedground.ts turns them by
# the camera's yaw and sizes them to the mock-ups' scale. seam: the picture, its copies rolled by half across, down and
# both, each weighted to nothing where its own borders fall (k: how far in the picture alone stays), so no seam is left.
VIO="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/../xcraft-revues/biomes/biome-violet"
seam() {
  magick "$1" -resize 1024x1024! \( -clone 0 -roll +512+0 \) \( -clone 0 -roll +0+512 \) \( -clone 0 -roll +512+512 \) \
    -fx "wx=min(1,${3:-2.5}*(1-abs(2*i/w-1))); wx=wx*wx*(3-2*wx); wy=min(1,${3:-2.5}*(1-abs(2*j/h-1))); wy=wy*wy*(3-2*wy); wx*wy*u[0]+(1-wx)*wy*u[1]+wx*(1-wy)*u[2]+(1-wx)*(1-wy)*u[3]" \
    -quality 88 "$2"
}
TMP="$(mktemp -d)"
magick "$VIO/biome-violet-1-vue-ensemble.png" -crop 500x150+380+870 +repage -sigmoidal-contrast 3,50% "$TMP/sable.png"
seam "$TMP/sable.png" "$OUT/violet-sol.jpg"
magick "$VIO/biome-violet-3-pavage.png" -crop 380x248+780+295 +repage -modulate 100,55 -resize 100%x130% "$TMP/pavage.png"
seam "$TMP/pavage.png" "$OUT/violet-pavage.jpg" 7 # one whole period of the hexagons: only the very borders blended
# gravel: the mock-up's blue cast brought to the sand's hue, so the two blend (as StarCraft II's terrain sets share one palette)
magick "$VIO/biome-violet-5-transitions-sols-76.png" -crop 540x308+780+40 +repage -resize 100%x175% -channel R -evaluate multiply 1.075 -channel G -evaluate multiply 0.983 -channel B -evaluate multiply 0.911 +channel "$TMP/gravier.png"
seam "$TMP/gravier.png" "$OUT/violet-gravier.jpg"
# rocaille: mock-up 5's broken paving, grit and chips filling its cracks (between the paving and the gravel), same hue fix
magick "$VIO/biome-violet-5-transitions-sols-76.png" -crop 560x340+856+640 +repage -resize 100%x175% -channel R -evaluate multiply 1.075 -channel G -evaluate multiply 0.983 -channel B -evaluate multiply 0.911 +channel "$TMP/rocaille.png"
seam "$TMP/rocaille.png" "$OUT/violet-rocaille.jpg"
magick "$VIO/biome-violet-5-transitions-sols-76.png" -crop 396x226+0+560 +repage -resize 100%x175% "$TMP/mousse.png"
seam "$TMP/mousse.png" "$OUT/violet-mousse.jpg"
# A wall face: codex imagegen after mock-up 1's layered rock (crop 300x200+1090+90), as bright as the crop it replaced.
magick "$VIO/biome-violet-6-falaise-codex.png" -evaluate multiply 1.37 -resize 1024x1024! -quality 88 "$OUT/violet-falaise.jpg" # already seamless
# The ramps' paving: codex imagegen after mock-up 1's cobbled ramp (crop 220x170+700+500), seen from above, already seamless.
magick "$VIO/biome-violet-8-rampe-codex.png" -resize 1024x1024! -quality 88 "$OUT/violet-rampe.jpg"
# The volcano's and the strange world's (render/rampfloor.ts): codex imagegen after that paving, already seamless.
RAM="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/../revues/cartes/rampes-biomes-0305/textures"
magick "$RAM/volcan-1.png" -resize 1024x1024! -quality 82 "$OUT/rampe-volcan.webp"
magick "$RAM/alien-2.png" -resize 1024x1024! -quality 82 "$OUT/rampe-alien.webp"
# The boulders' stone: codex imagegen after mock-up 1's boulders (crop 360x240+760+280), flat-lit, already seamless.
magick "$VIO/biome-violet-7-roche-codex.png" -resize 1024x1024! -quality 88 "$OUT/violet-roche.jpg"
normal "$TMP/sable.png" "$OUT/violet-sol-n.jpg" 2.5 # loaded with the ground, unused (mixedground.ts drops it)
rm -r "$TMP"
# The cliffs' own rock (Biome.wall): sandstone in blocks and fractured ice, drawn by Mistral's image tool (prompts beside the
# sources, revues/cartes/falaises-0300/matieres, out of git), calmer in colour, made seamless with a narrow blend.
FAL="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/../revues/cartes/falaises-0300/matieres"
wall() { # in out (1024x768)
  magick "$1" -resize 1024x768! \( -clone 0 -roll +512+0 \) \( -clone 0 -roll +0+384 \) \( -clone 0 -roll +512+384 \) \
    -fx "wx=min(1,7*(1-abs(2*i/w-1))); wx=wx*wx*(3-2*wx); wy=min(1,7*(1-abs(2*j/h-1))); wy=wy*wy*(3-2*wy); wx*wy*u[0]+(1-wx)*wy*u[1]+wx*(1-wy)*u[2]+(1-wx)*(1-wy)*u[3]" -quality 84 "$2"
}
TMP="$(mktemp -d)"
magick "$FAL/gres-1.png" -gravity North -crop 100%x88%+0+0 +repage -modulate 112,72 "$TMP/gres.png" # without the ground at its foot
wall "$TMP/gres.png" "$OUT/falaise-gres.webp"
# The ice: beds of ice and frozen slate, snow on their ledges, and the broken slabs along the edges. Kept dark: the walls' light
# (terrain.ts) weighs the ground against a picture of the sandstone's depth; Biome.wall brings them back up.
magick "$FAL/../glace/matieres/paroi-a-1.png" -modulate 100,68 -colorspace RGB -evaluate multiply 0.34 -colorspace sRGB "$TMP/glace.png"
wall "$TMP/glace.png" "$OUT/falaise-glace.webp"
magick "$FAL/../glace/matieres/eboulis-1.png" -modulate 100,105 -colorspace RGB -evaluate multiply 0.36 -colorspace sRGB "$TMP/eboulis.png"
wall "$TMP/eboulis.png" "$OUT/falaise-eboulis.webp"
magick "$FAL/pierraille-3.png" -sigmoidal-contrast 3,50% -modulate 88,50,94 "$TMP/pierraille.png" # broken stones, for the flat ground along the sandstone's edges
wall "$TMP/pierraille.png" "$OUT/falaise-pierraille.webp"
# The desert's ground (desert.py): its banks of wind ripples, and its stony flats. Both are reliefs with no colour, lit by the
# game: a painted pebble, its shadow drawn with it, reads as a flat picture. The flats: red, a calculated fine gravel;
# green and blue, the wide and the fine cracks of dried clay, traced from two pictures by Mistral's image tool (prompt
# beside the sources, revues/cartes/desert-sols-0300/matieres, out of git).
BLENDER_PYTHON="${BLENDER_PYTHON:-$(ls -d /Applications/Blender.app/Contents/Resources/*/python/bin/python3.* | head -1)}"
"$BLENDER_PYTHON" tools/biomes/desert.py "$TMP/rides.ppm" "$TMP/gravier.pgm"
magick "$TMP/rides.ppm" -quality 82 "$OUT/desert-rides.webp"
cracks() { # in out: how much darker than the plates around
  magick "$1" -resize 1024x768! -colorspace Gray \( +clone -morphology Close Disk:9 -blur 0x3 \) +swap -compose MinusSrc -composite -level 12%,55% "$TMP/c.png"
  wall "$TMP/c.png" "$2"
}
CLAY="$FAL/../../desert-sols-0300/matieres"
cracks "$CLAY/argile-3.png" "$TMP/large.png"
cracks "$CLAY/argile-2.png" "$TMP/fin.png"
magick "$TMP/gravier.pgm" "$TMP/large.png" "$TMP/fin.png" -colorspace Gray -set colorspace sRGB -combine -sampling-factor 4:4:4 -quality 76 "$OUT/desert-reg.jpg" # each channel on its own: WebP would run them together
"$BLENDER_PYTHON" tools/biomes/scree.py "$TMP/rocaille.ppm" # the scree by the cliffs: its slope and its tone, lit by the game too
magick "$TMP/rocaille.ppm" -quality 84 "$OUT/desert-rocaille.webp"
# The moon's: dusty grey blocks, and its boulders in the dust (the dust dark, so the ground's own shows between them).
magick "$FAL/../lune/matieres/roche-1.png" -modulate 100,0 -sigmoidal-contrast 3,55% +level 13%,100% -channel R -evaluate multiply 0.905 -channel G -evaluate multiply 0.92 -channel B -evaluate multiply 0.96 +channel "$TMP/lune.png"
wall "$TMP/lune.png" "$OUT/falaise-lune.webp"
magick "$FAL/../lune/matieres/eboulis-2.png" -modulate 100,0 -level 27%,110% -channel R -evaluate multiply 0.95 -channel G -evaluate multiply 0.97 +channel "$TMP/lune-eboulis.png"
wall "$TMP/lune-eboulis.png" "$OUT/falaise-lune-eboulis.webp"
# The strange world's: beds of dark slate (prompts beside the sources, revues/cartes/monde-etrange-falaises/matieres), and the
# asteroids' shards in its violet.
ETF="$FAL/../../monde-etrange-falaises/matieres"
magick "$ETF/lits-4.png" -modulate 100,60,95 -channel R -evaluate multiply 0.92 +channel "$TMP/etrange.png"
wall "$TMP/etrange.png" "$OUT/falaise-etrange.webp"
magick "$FAL/../asteroides/matieres/eclats-2.png" -modulate 100,0 -level 0%,55%,1.1 -channel R -evaluate multiply 0.72 -channel G -evaluate multiply 0.72 -channel B -evaluate multiply 0.9 +channel "$TMP/etrange-eboulis.png"
wall "$TMP/etrange-eboulis.png" "$OUT/falaise-etrange-eboulis.webp"
# The asteroids': dark broken rock and its shards, lifted to the ground's own brightness.
magick "$FAL/../asteroides/matieres/roche-1.png" -modulate 100,0 -level 0%,70%,1.1 -channel G -evaluate multiply 0.965 -channel B -evaluate multiply 0.9 +channel "$TMP/asteroides.png"
wall "$TMP/asteroides.png" "$OUT/falaise-asteroides.webp"
magick "$FAL/../asteroides/matieres/eclats-2.png" -modulate 100,0 -level 0%,74% "$TMP/asteroides-eclats.png"
wall "$TMP/asteroides-eclats.png" "$OUT/falaise-asteroides-eclats.webp"
# The volcano's: broken basalt (prompt beside the source, revues/cartes/cartes-soir-0304/matieres), its rust dulled so it is
# not taken for lava; and its broken pieces, the asteroids' darkened.
magick "$FAL/../../cartes-soir-0304/matieres/basalte-1.png" -modulate 100,55 -colorspace RGB -evaluate multiply 2.6 -channel G -evaluate multiply 0.95 -channel B -evaluate multiply 0.84 +channel -colorspace sRGB "$TMP/volcan.png"
wall "$TMP/volcan.png" "$OUT/falaise-volcan.webp"
# In its alpha, the upper cliffs' own painted rock (codex imagegen).
"${PYTHON:-python3}" tools/biomes/volcan_haut.py "$OUT/falaise-volcan.webp" "$FAL/../../volcan-arete-0306/lisibilite-2812/sources/simple.png" "$OUT/falaise-volcan.webp" 0.6
magick "$OUT/falaise-asteroides-eclats.webp" -evaluate multiply 0.45 -quality 82 "$OUT/falaise-volcan-eboulis.webp"
# Its upper plateaus' ground: dark matte slabs of cooled lava (prompt beside the source), their broad shades evened out so the
# repeat does not show, a cold grey the biome's warm light brings back to charcoal.
magick "$FAL/../../decors-0304/sols-hauts-volcans/matieres/basalte-coulees-2.png" -resize 1024x768! \( +clone -virtual-pixel mirror -blur 0x70 \) \
  -compose Mathematics -define compose:args="0,-0.85,1,0.187" -composite -modulate 100,12 "$TMP/basalte.png"
magick "$TMP/basalte.png" -colorspace RGB -channel R -evaluate multiply 0.47 -channel G -evaluate multiply 0.63 -channel B -evaluate multiply 0.88 +channel -colorspace sRGB "$TMP/basalte-gris.png"
wall "$TMP/basalte-gris.png" "$OUT/sol-volcan-basalte.webp"
rm -r "$TMP"
# The asteroids' other grounds (render/asteroidground.ts), drawn by Mistral's image tool (prompts beside the sources): fine
# dust and veined rock, their broad shades evened out so the repeat does not show, as bright as the slabs.
AST="$FAL/../../asteroides-sols-0301/matieres"
TMP="$(mktemp -d)"
even() { # in out mean contrast
  magick "$1" -resize 1024x768! \( +clone -colorspace Gray -resize 5x4! -resize 1024x768! \) -fx "$3*(1+$4*(u/max(v,0.02)-1))" "$2"
}
magick "$AST/poussiere-3.png" -modulate 100,0 "$TMP/a.png"
even "$TMP/a.png" "$TMP/b.png" 0.36 1.25
wall "$TMP/b.png" "$OUT/asteroides-poussiere.webp"
magick "$AST/veines-1.png" -modulate 100,24 "$TMP/a.png" # the gold of its veins gone to a dull ochre ash
even "$TMP/a.png" "$TMP/c.png" 0.36 0.62
magick "$TMP/c.png" -channel RGB -fx "u>0.45?0.45+(u-0.45)*0.35:u" "$TMP/b.png" # matt: never as light as a unit
wall "$TMP/b.png" "$OUT/asteroides-veines.webp"
# Four craters in one picture: how much darker or lighter than the ground round them (half: as it is), gone before the
# picture's edge, their rims at 0.7 of the way there.
crater() { # n x y half
  magick "$AST/cratere-$1.png" -colorspace Gray -crop "$(($4 * 2))x$(($4 * 2))+$(($2 - $4))+$(($3 - $4))" +repage -resize 512x512! "$TMP/c.png"
  magick "$TMP/c.png" \( +clone -resize 1x1! -resize 512x512! \) -fx "far=hypot(2*i/w-1,2*j/h-1); kk=1-min(1,max(0,(far-0.74)/0.22)); kk=kk*kk*(3-2*kk); 0.5+0.5*kk*$5*min(1,max(-0.8,u/$6-1))" "$TMP/crater-$1.png"
}
crater 4 512 388 325 0.55 0.17
crater 2 520 371 370 0.7 0.2
crater 3 486 367 367 0.6 0.27
crater 5 503 369 299 0.8 0.19
magick montage "$TMP/crater-4.png" "$TMP/crater-2.png" "$TMP/crater-3.png" "$TMP/crater-5.png" -tile 2x2 -geometry +0+0 -quality 84 "$OUT/asteroides-crateres.webp"
rm -r "$TMP"
# The strange world's grounds (Mistral's image tool, prompts beside the sources, revues/cartes/monde-etrange-0300/sol/matieres,
# out of git): seamless, one scale, the cracks' light painted in (etrange.py).
ETR="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/../revues/cartes/monde-etrange-0300"
BPY="$(ls /Applications/Blender.app/Contents/Resources/*/python/bin/python3* | head -1)"
TMP="$(mktemp -d)"
DALLES="sol/matieres/fissures-3 dalles/matieres/d-2 dalles/matieres/d-4"
for n in sol/matieres/poussiere-1 sol/matieres/fissures-1 $DALLES; do magick "$ETR/$n.png" -resize 1300x1000! -depth 8 "$TMP/$(basename $n).ppm"; done
"$BPY" "$(dirname "$0")/etrange.py" "$TMP/poussiere-1.ppm" "$TMP/fissures-1.ppm" "$TMP/a.ppm" "$TMP/b.ppm" "$TMP/c.ppm" $(for n in $DALLES; do echo "$TMP/$(basename $n).ppm"; done)
magick "$TMP/a.ppm" -resize 1024x1024! -quality 86 "$OUT/etrange-sol.jpg"
magick "$TMP/b.ppm" -resize 2048x -quality 82 "$OUT/etrange-plaques.webp"
magick "$TMP/c.ppm" "$TMP/c.ppm.pgm" -alpha off -compose CopyOpacity -composite -quality 84 -define webp:alpha-quality=90 "$OUT/etrange-fissures.webp"
"$BPY" "$(dirname "$0")/scree.py" "$TMP/r.ppm" rock # its bare rock: a slope and a tone, lit by the game
magick "$TMP/r.ppm" -set colorspace sRGB -sampling-factor 4:4:4 -quality 80 "$OUT/etrange-roche.jpg" # each channel whole: WebP would blur the slope
normal "$TMP/a.ppm" "$OUT/etrange-sol-n.jpg" 2
"$BPY" "$(dirname "$0")/ruisseau.py" "$TMP/l.ppm" "$TMP/m.ppm" # the streams in its chasms
magick "$TMP/l.ppm" -quality 84 -define webp:use-sharp-yuv=1 "$OUT/etrange-ruisseau-lit.webp"
magick "$TMP/m.ppm" -set colorspace sRGB -sampling-factor 4:4:4 -quality 80 "$OUT/etrange-ruisseau.jpg" # each channel whole
rm -r "$TMP"
