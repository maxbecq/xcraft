"""A finished picture of the newer city (VILLENUIT_MAP) by Blender alone, no image model: blockout.py's `render`, then a
halo round the lights. 80 pixels per map tile, as the game's sharpest pictures (tiles.py cuts it for the game).

  VILLENUIT_MAP=<map.json> python3 tools/villenuit/render.py out.png <sx> <sy> [width height]   # painting space
"""
import os
import subprocess
import sys

from PIL import Image, ImageChops, ImageFilter


def halo(picture):
    """The bright and coloured places bleed into the mist around them; the brightest are held back: the game adds its
    own glow over them, and past this level it turns every window into a yellow flare."""
    lights = picture.point(lambda v: max(0, v - 120) * 2)
    for radius, gain in ((6, 0.30), (28, 0.28), (90, 0.20)):
        picture = ImageChops.screen(picture, lights.filter(ImageFilter.GaussianBlur(radius)).point(lambda v: int(v * gain)))
    return picture.point(lambda v: v if v < 130 else int(130 + (v - 130) * 0.52))


def main(out, sx, sy, w="3072", h="2048"):
    raw = out.replace(".png", "-raw.png")
    subprocess.check_call(["python3", "tools/meshy/local3d.py", "--gpu", os.environ.get("BLENDER", "blender"), "-b", "--factory-startup", "-P", "tools/villenuit/blockout.py", "--", "render", sx, sy, "80", w, h, raw], stdout=subprocess.DEVNULL)
    halo(Image.open(raw).convert("RGB")).save(out)


if __name__ == "__main__":
    main(*sys.argv[1:])
