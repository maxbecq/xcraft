#!/usr/bin/env bash
# Athéna, Frigg and Hadès (dieux 3D, 0.9.280), then Isis, brought to the regime of Apollon, Osiris and Seth: WebP textures and
# meshopt meshes. Only the maps that do not need their full size are shrunk (glow, eyes, face, normal, the staff's copy of
# Frigg's atlas); each body's colour atlas keeps its size. Run once on the models as delivered; in place.
# Usage: bash tools/meshy/compress-dieux.sh
set -euo pipefail
G="npx -y @gltf-transform/cli@4.1.1"
M=public/models
tmp=$(mktemp -d)
# <model> then <texture name>:<max width>x<max height> ... (aspect kept)
shrink() {
  local f="$M/$1-meshy.glb"; shift
  cp "$f" "$tmp/in.glb"
  # Frigg's staff carried a byte-for-byte copy of her glow map: one texture for both
  $G dedup "$tmp/in.glb" "$tmp/o.glb" --accessors false --materials false --meshes false --skins false >/dev/null && mv "$tmp/o.glb" "$tmp/in.glb"
  # the wings as delivered held each vertex once per triangle: welded (only vertices identical in every attribute)
  if [ -n "${WELD:-}" ]; then $G weld "$tmp/in.glb" "$tmp/o.glb" >/dev/null && mv "$tmp/o.glb" "$tmp/in.glb"; fi
  for spec in "$@"; do
    $G resize "$tmp/in.glb" "$tmp/o.glb" --pattern "${spec%%:*}" --width "${spec#*:}" --height "${spec#*:}" >/dev/null && mv "$tmp/o.glb" "$tmp/in.glb"
  done
  $G webp "$tmp/in.glb" "$tmp/b.glb" >/dev/null
  $G meshopt "$tmp/b.glb" "$tmp/c.glb" >/dev/null
  echo "$f: $(wc -c < "$f") -> $(wc -c < "$tmp/c.glb")"
  mv "$tmp/c.glb" "$f"
}
# resize takes one limit for both sides here: a WxH box is given as its larger side, the aspect does the rest
shrink athena athena_lueur:1280 normal.001:1024 diffuse.001:1024 athena_visage:1024 athena_yeux:512
shrink frigg 'frigg_lueurs*':1024 Image_0.001:1024
shrink hades hades_eyes:1280
# Isis (0.9.281, 19/12): her 4096 body and glow maps to 2048, as Osiris's and Frigg's; 154k vertices down to 95k
WELD=1 shrink isis isis_corps_peint:2048 isis_lueur:2048
rm -rf "$tmp"
