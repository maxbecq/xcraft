# python3 socle_textures.py  →  $FABLE/textures/socle-atlas.png : les deux textures du socle du tube données par l'utilisateur (webp à fond
# transparent), passées en gris et réunies sur une seule image. Le jeu teint le gris de la couleur d'équipe : matière « team_canvas »
# (render/models.ts, teamCloth : couleur d'équipe × texture × couleurs de sommets), une seule matière de ce nom, d'où l'atlas.
# Disposition (2048 px) : bandeau du tour en haut (2048 × 288), vue du dessus dessous, à partir de y = 400 (1600 × 1600).
import os
from PIL import Image
here = os.environ.get("FABLE", "/Users/keub/Documents/INFORMATIQUE/Xcraft/recherches-visuelles/isdaris-batiments/3d/blender-fable")
SRC = os.environ.get("SRC", "/Users/keub/Documents/INFORMATIQUE/xcraft-revues/psycho-assembleur")
N, SH, DY, DS = 2048, 288, 400, 1600  # atlas, hauteur du bandeau, haut et côté de la vue du dessus
LMAX, G = 105, 1.0  # luminance (0 à 255) du panneau clair, qui devient le blanc ; G : gamma (1 : contraste de la texture gardé)


def gris(n, boite):
    im = Image.open(os.path.join(SRC, f"socle-tube-{n}.webp")).convert("RGBA")
    fond = Image.new("RGBA", im.size, (40, 70, 105, 255)); fond.alpha_composite(im); im = fond.convert("RGB")
    im = im.crop(boite) if boite else im
    return im.convert("L").point(lambda v: round(255 * min(1, v / LMAX) ** G))  # convert("L") : 0,299 R + 0,587 V + 0,114 B


atlas = Image.new("L", (N, N), 255)
atlas.paste(gris("cote", (24, 240, 1976, 515)).resize((N, SH), Image.LANCZOS), (0, 0))  # le bandeau seul, du chanfrein du dessus au pied
atlas.paste(gris("dessus", None).resize((DS, DS), Image.LANCZOS), (0, DY))
atlas.convert("RGB").save(os.path.join(here, "textures", "socle-atlas.png"))
