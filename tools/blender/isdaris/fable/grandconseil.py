# blender -b --factory-startup -P grandconseil.py  →  grandconseil.glb + rendus/grandconseil-face.png, grandconseil-dos.png
# Grand Conseil (Humains) d'après refonte-humains/grand-conseil-chatgpt.png, greffé sur le Conseil des Échevins validé
# (grandconseil-src/conseil-dec.glb : conseil-meshy.glb de la branche claude/conseil-dome, meshopt décodé). Même emprise, mêmes murs,
# même texture (donc la même ardoise). Retirés : le dôme du Conseil et le sommet de ses tourelles d'angle. Ajoutés, d'après les
# dessins de l'utilisateur : une fenêtre flamboyante par alcôve (fenetrage.py, non déformée, encadrement compris), galerie à jour
# du tambour, dôme de verre à nervures d'or, lanterne, sommets des tourelles ; pinacles des pignons, bandes cyan des portes.
# SEUL=1 : rend le Conseil tel quel, au même cadrage (rendus/conseil-valide-face.png), pour la planche.
import os, sys, math, bmesh, numpy as np
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
import kit, fenetrage
from kit import *
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc
from mathutils.geometry import tessellate_polygon

reset(); bpy.ops.import_scene.gltf(filepath=os.path.join(here, "grandconseil-src", "conseil-dec.glb")); bpy.context.view_layer.update()
base = [o for o in bpy.data.objects if o.type == "MESH"][0]; me = base.data; me.transform(base.matrix_world); base.matrix_world.identity()
MESHY = me.materials[0]; res = int(os.environ.get("RES", 1536)); CAM = ((0, 0, 2.3), 6.7); DET = (12, (0.0, -1.7, 1.75), 1.75); TOUR = (30, (1.56, -1.54, 2.6), 1.9); TOIT = (45, (1.0, -1.0, 2.0), 1.8)  # gros plans : baie sud, tourelle
if os.environ.get("SEUL"):
    shot(os.path.join(here, "rendus", "conseil-valide-face.png"), 45, *CAM, res, 35, sun=2.6, amb=0.45)
    shot(os.path.join(here, "rendus", "conseil-valide-tourelle.png"), *TOUR, res, 20, sun=2.6, amb=0.45); shot(os.path.join(here, "rendus", "conseil-valide-toit.png"), *TOIT, res, 35, sun=2.6, amb=0.45); sys.exit()

N = "/Users/keub/Library/Application Support/Claude/side-session-notes/local_e63aee6d-4ca1-4eb8-a8b4-d79235446a7b/refonte-humains"


def lire(chemin, taille):
    """Image du dossier de notes, ramenée à taille pixels (carrée, raccordable) : tableau [ligne du bas d'abord, x, 3]."""
    im = bpy.data.images.load(chemin); a = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[:, :, :3]; k = im.size[0] // (2 * taille)
    for ax in (0, 1): a = sum(np.roll(a, i, ax) for i in range(-k, k + 1)) / (2 * k + 1)
    i = ((np.arange(taille) + 0.5) / taille * im.size[0]).astype(int); return a[i][:, i]


def image(nom, a):
    im = bpy.data.images.new(nom, a.shape[1], a.shape[0]); im.pixels = np.concatenate([np.clip(a, 0, 1), np.ones(a.shape[:2] + (1,), np.float32)], 2).ravel()
    im.filepath_raw = os.path.join(here, "textures", nom); im.file_format = "PNG"; im.save(); return bpy.data.images.load(im.filepath_raw)


def texture(mat, im, entree="Base Color"):
    nt = mat.node_tree; t = nt.nodes.new("ShaderNodeTexImage"); t.image = im; nt.links.new(t.outputs["Color"], nt.nodes["Principled BSDF"].inputs[entree]); return mat


def metal(nom, rgb, rug):  # métal uni et réfléchissant, sans texture ; le jeu n'a pas de carte d'environnement : 0,8 comme ses laitons
    m = flat(nom, rgb, rug); m.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 0.8; m.use_backface_culling = False; return m


OR = metal("or", (1.0, 0.70, 0.17), 0.3)  # or chaud et vif
BRONZE = metal("bronze", (0.62, 0.36, 0.11), 0.4)
SOL = flat("sol_dome", (0.02, 0.1, 0.14), 0.5)


def fen_mat(decoupe):
    """Fenêtres : pierre et verre du dessin, lueur de l'ambre en émission. decoupe : seule la pierre reste (alpha seuillé à 0,5)."""
    def b(nt):
        n, p = nt.nodes, nt.nodes["Principled BSDF"]; p.inputs["Roughness"].default_value = 0.7; p.inputs["Emission Strength"].default_value = 1.2
        for im, e in zip(FEN_IMS, ("Base Color", "Emission Color")):
            t = n.new("ShaderNodeTexImage"); t.image = im; nt.links.new(t.outputs["Color"], p.inputs[e])
            if decoupe and e == "Base Color":
                m = n.new("ShaderNodeMath"); m.operation = "GREATER_THAN"; m.inputs[1].default_value = 0.5; nt.links.new(t.outputs["Alpha"], m.inputs[0]); nt.links.new(m.outputs[0], p.inputs["Alpha"])
    return b


FEN_IMS = fenetrage.images(os.path.join(here, "textures"))
FEN = kit._mat("fenetrage", fen_mat(False)); FENP = kit._mat("fenetrage_pierre", fen_mat(True)); FEN.use_backface_culling = FENP.use_backface_culling = True  # une seule face : le fond des fenêtres ne se voit pas par derrière les pignons
FENP.use_transparent_shadow = True  # rendu Blender : les jours découpés ne font pas d'ombre sur le verre
CY = glow("cyan", (0.05, 0.8, 1.0), 1.3)
VER = flat("verre", (0.0, 0.3, 0.36), 0.15); VIM = image("verre-dome.png", lire(os.path.join(N, "texture-verre-dome-chatgpt.png"), 128) ** 1.5 * np.array((0.5, 0.62, 0.66)))  # verre à facettes fourni, assombri en turquoise profond
texture(VER, VIM); texture(VER, VIM, "Emission Color"); VER.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.15
VER.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.86; VER.blend_method = "BLEND"; VER.use_backface_culling = False

# ---- Retirés du Conseil : son dôme (dans l'anneau de pierre, rayon < 1,1, au-dessus de z 2,69) et le sommet de ses quatre
# tourelles d'angle (étage étroit et flèche, au-dessus du chapeau, z 2,385) : l'étage est refait d'équerre, la flèche d'après le dessin ; et les quatre dés de pierre à fausse lucarne posés
# aux diagonales de l'anneau, au pied du dôme (reste du Conseil, illisible) : l'anneau est refermé à leur place.
bm = bmesh.new(); bm.from_mesh(me); ZT = 2.75  # haut de l'étage étroit des tourelles du Conseil, gardé
_im = MESHY.node_tree.nodes["Image Texture"].image; _px = np.array(_im.pixels[:], dtype=np.float32).reshape(_im.size[1], _im.size[0], 4)[:, :, :3]; _uv = bm.loops.layers.uv.active
ardoise = lambda f: (lambda t: t[2] > t[0] + 0.02 and t.mean() < 0.5)(np.mean([_px[int(l[_uv].uv[1] % 1 * _im.size[1]) % _im.size[1], int(l[_uv].uv[0] % 1 * _im.size[0]) % _im.size[0]] for l in f.loops], 0))  # face de toit
# faces à garder sous un dé (peintes sombres) : tout ce qui descend sous sa base (z 2,40 : la jupe qui relie sa plate-forme au toit ;
# sans elle on voit à travers), sa plate-forme, et les pentes qui suivent un pan du toit (normale dans l'axe d'une façade)
toit_cache = lambda f: min(v.co.z for v in f.verts) < 2.40 or (f.normal.z > 0.9 and max(v.co.z for v in f.verts) < 2.5) or (0.3 < f.normal.z <= 0.9 and min(abs(f.normal.x), abs(f.normal.y)) < 0.25 * math.hypot(f.normal.x, f.normal.y))
de = lambda c: c.z > 2.42 and 0.98 < math.hypot(c.x, c.y) < 1.45 and abs(math.degrees(math.atan2(abs(c.y), abs(c.x))) - 45) < 13  # dé de pierre d'une diagonale
bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(math.hypot(v.co.x, v.co.y) < 1.1 and v.co.z > 2.69 for v in f.verts)
                           or all(abs(v.co.x) > 1.3 and abs(v.co.y) > 1.3 and v.co.z > 2.385 for v in f.verts) or (de(f.calc_center_median()) and not ardoise(f) and not toit_cache(f))], context="FACES")  # le toit reste entier : ni ses pans d'ardoise, ni ses faces basses cachées sous les dés (peintes sombres) ne partent, sinon il est troué
bm.faces.ensure_lookup_table(); tree = BVHTree.FromBMesh(bm); uvl = bm.loops.layers.uv.active


def uv_at(o, d):
    loc, _, i, _ = tree.ray_cast(Vector(o), Vector(d)); f = bm.faces[i]; w = poly_3d_calc([v.co for v in f.verts], loc)
    return sum((l[uvl].uv * k for l, k in zip(f.loops, w)), Vector((0, 0)))


# Un texel de pierre claire et neutre, cherché sur la face sud : la pierre ajoutée garde le matériau meshy (même rendu en jeu).
img = MESHY.node_tree.nodes["Image Texture"].image; SZ = img.size[0]; px = np.array(img.pixels[:], dtype=np.float32).reshape(SZ, SZ, 4)[:, :, :3]
cand = [uv_at((u, -5, z), (0, 1, 0)) for u in np.linspace(-1.9, 1.9, 39) for z in np.linspace(0.3, 2.3, 21) if tree.ray_cast(Vector((u, -5, z)), Vector((0, 1, 0)))[0]]
coul = lambda uv: px[int(uv[1] % 1 * SZ) % SZ, int(uv[0] % 1 * SZ) % SZ]
UVS = min(cand, key=lambda uv: abs(float(coul(uv).mean()) - 0.6) + 3 * float(coul(uv).max() - coul(uv).min())); print("PIERRE", coul(UVS))
UVR = uv_at((3 * math.cos(math.radians(20)), -3 * math.sin(math.radians(20)), 2.5), (-math.cos(math.radians(20)), math.sin(math.radians(20)), 0)); print("ANNEAU", coul(UVR))  # un texel de l'anneau de pierre
UVT = uv_at((1.0, -1.35, 5), (0, 0, -1)); print("TOIT", coul(UVT))  # un texel d'ardoise du toit
# Plate-formes des anciens dés (à plat, z 2,41, aux diagonales) : peintes en pierre claire, elles faisaient une tache claire dans le
# toit une fois les dés retirés. Elles restent en place (dessous, le toit est ouvert) et passent en ardoise, comme le toit autour.
for f in bm.faces:
    c = f.calc_center_median()
    if f.normal.z > 0.9 and 2.38 < c.z < 2.45 and 1.0 < math.hypot(c.x, c.y) < 1.6 and abs(math.degrees(math.atan2(abs(c.y), abs(c.x))) - 45) < 25:
        for l in f.loops: l[uvl].uv = UVT
# Pierre des flèches de tourelle : le dépliage du fût de chaque tourelle, relevé en trois points de sa face (assises et joints).
TUV = {(sx, sy): [uv_at((sx * 1.57 + du, sy * 5, z), (0, -sy, 0)) for du, z in ((-0.1, 1.75), (0.1, 1.75), (-0.1, 2.0))] for sx in (-1, 1) for sy in (-1, 1)}
bm.to_mesh(me); me.update()

# Faces : (normale sortante, droite vue de dehors). Un point : droite * u + normale * profondeur + z.
FACES = {"S": (Vector((0, -1, 0)), Vector((1, 0, 0))), "E": (Vector((1, 0, 0)), Vector((0, 1, 0))), "N": (Vector((0, 1, 0)), Vector((-1, 0, 0))), "O": (Vector((-1, 0, 0)), Vector((0, -1, 0)))}
P = lambda F, u, z, d: F[1] * u + F[0] * d + Vector((0, 0, z))
prof1 = lambda F, u, z: 5 - (tree.ray_cast(F[0] * 5 + F[1] * u + Vector((0, 0, z)), -F[0])[3] or 5)  # distance du mur à l'axe
prof = lambda F, us, zs: max(prof1(F, u, z) for u in us for z in zs)


class Acc:  # polygones accumulés, tournés vers une normale donnée
    def __init__(s): s.v, s.f, s.uv = [], [], []

    def add(s, pts, n, uvs=None):
        pts = [Vector(p) for p in pts]; uvs = list(uvs or [(0, 0)] * len(pts)); nn = Vector((0, 0, 0))
        for i in range(len(pts)):
            a, b = pts[i], pts[(i + 1) % len(pts)]; nn += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
        if nn.dot(n) < 0: pts.reverse(); uvs.reverse()
        i = len(s.v); s.v += [tuple(p) for p in pts]; s.uv += uvs; s.f.append(list(range(i, i + len(pts))))

    def obj(s, name, mat, lisse=False):
        m = bpy.data.meshes.new(name); m.from_pydata(s.v, [], s.f); m.update(); m.materials.append(mat)
        for l, c in zip(m.uv_layers.new(name="UVMap").data, (s.uv[i] for q in m.polygons for i in q.vertices)): l.uv = c
        if lisse:  # sommets soudés et faces lissées : les tubes se lisent ronds
            b = bmesh.new(); b.from_mesh(m); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-4); b.to_mesh(m); b.free()
            for q in m.polygons: q.use_smooth = True
        o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); return o


def arc(p0, p1, k, n=4):
    """Arc de cercle de p0 à p1, de flèche k × corde ; k > 0 : bombé à gauche du sens de marche."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]; c = math.hypot(dx, dy); s = abs(k) * c; sg = 1 if k > 0 else -1
    R = (c * c / 4 + s * s) / (2 * s); phi = 2 * math.atan(2 * s / c); t = (dx / c, dy / c); m = (sg * -t[1], sg * t[0])
    ctr = ((p0[0] + p1[0]) / 2 + m[0] * (s - R), (p0[1] + p1[1]) / 2 + m[1] * (s - R))
    return [(ctr[0] + R * (math.cos(a) * m[0] + math.sin(a) * t[0]), ctr[1] + R * (math.cos(a) * m[1] + math.sin(a) * t[1])) for a in (-phi + 2 * phi * i / n for i in range(n + 1))]


def strip(pts, t, closed=False):
    """Bande de largeur t le long d'une ligne brisée (2D) : liste de quadrilatères."""
    n = len(pts); L, R = [], []
    for i, p in enumerate(pts):
        a = pts[i - 1] if (i > 0 or closed) else p; b = pts[(i + 1) % n] if (i < n - 1 or closed) else p
        dx, dy = b[0] - a[0], b[1] - a[1]; l = math.hypot(dx, dy) or 1; nx, ny = -dy / l * t / 2, dx / l * t / 2
        L.append((p[0] + nx, p[1] + ny)); R.append((p[0] - nx, p[1] - ny))
    return [[L[i], L[(i + 1) % n], R[(i + 1) % n], R[i]] for i in range(n if closed else n - 1)]


miroir = lambda pts: [(-x, z) for x, z in pts]
DORE, BRONZ, ROND, VERRE, NERV, PORTE, DOS = Acc(), Acc(), Acc(), Acc(), Acc(), Acc(), Acc()  # ROND : moulures d'or en demi-rond, lissées
solides = []  # pierre en volumes (pinacles)


# Fenêtres : une par alcôve du Conseil (4 grandes aux avant-corps, 8 petites à la place des groupes de lancettes).
# Par face : dessin, abscisse de l'axe, hauteur de l'appui, largeur hors tout, renfoncement. La hauteur suit les proportions du dessin.
POSE = {"S": [("grande", 0, 1.29, 0.86, 0.085), ("petite", -0.975, 0.70, 0.575, 0.06), ("petite", 0.975, 0.70, 0.575, 0.06)],
        "N": [("grande", 0, 1.29, 0.86, 0.085), ("petite", -0.975, 0.70, 0.575, 0.06), ("petite", 0.975, 0.70, 0.575, 0.06)],
        "E": [("grande", 0.045, 1.05, 0.86, 0.085), ("petite", -0.96, 0.70, 0.575, 0.06), ("petite", 0.96, 0.70, 0.575, 0.06)],
        "O": [("grande", -0.045, 1.05, 0.86, 0.085), ("petite", -0.96, 0.70, 0.575, 0.06), ("petite", 0.96, 0.70, 0.575, 0.06)]}
FEN_V, FEN_F, FEN_UV, FEN_M = [], [], [], []; RELIEF = 0.036  # saillie des colonnettes et remplages sur le verre
JOURS = {nom: fenetrage.jours(nom) for nom in fenetrage.FENETRES}; print("JOURS", {k: (len(v), sum(map(len, v))) for k, v in JOURS.items()})


def percer(F, poly, dW):
    """Ouvre le mur du Conseil suivant un polygone convexe (u, z), tourné à gauche : les faces proches du mur sont recoupées le long
    de chaque côté, puis celles du dedans sont retirées (ancienne alcôve comprise)."""
    n, r = F; Z = Vector((0, 0, 1)); us, zs = [q[0] for q in poly], [q[1] for q in poly]; cotes = list(zip(poly, poly[1:] + poly[:1]))

    def proches(u0, u1, z0, z1):  # faces proches du mur dont l'emprise touche le rectangle donné ; ni le toit derrière le pignon, ni plus profond que l'alcôve
        out = []
        for f in bm.faces:
            d = [v.co.dot(n) for v in f.verts]; uu = [v.co.dot(r) for v in f.verts]; zz = [v.co.z for v in f.verts]
            if f.normal.z < 0.5 and min(d) > dW - 0.14 and max(d) < dW + 0.03 and max(uu) > u0 and min(uu) < u1 and max(zz) > z0 and min(zz) < z1: out.append(f)
        return out

    for (u0, z0), (u1, z1) in cotes:  # chaque coupe ne touche que les faces au droit de son côté
        fs = proches(min(u0, u1) - 0.002, max(u0, u1) + 0.002, min(z0, z1) - 0.002, max(z0, z1) + 0.002)
        if fs: bmesh.ops.bisect_plane(bm, geom=list({e for f in fs for e in f.edges}) + list({v for f in fs for v in f.verts}) + fs, dist=1e-5, plane_co=r * u0 + Z * z0, plane_no=r * (z1 - z0) - Z * (u1 - u0))
    ded = lambda c: all((u1 - u0) * (c.z - z0) - (z1 - z0) * (c.dot(r) - u0) > 0 for (u0, z0), (u1, z1) in cotes)
    bmesh.ops.delete(bm, geom=[f for f in proches(min(us), max(us), min(zs), max(zs)) if ded(f.calc_center_median())], context="FACES")


def fenetre(F, nom, uc, zb, larg, rec):
    """Une fenêtre du dessin, encadrement compris, à ses proportions, à la place de l'ancienne alcôve. Le mur est percé au contour
    du remplage : l'encadrement de pierre reste au nu du mur, le verre est renfoncé de rec, au fond d'un ébrasement. Colonnettes
    et remplages sont en relief d'une seule pièce : le dessin découpé suivant sa pierre, en avant du verre, avec ses flancs."""
    f = fenetrage.FENETRES[nom]; cx, yb = f["cx"], f["ext"][1]; k = larg / (2 * f["ext"][0]); I, E, O = fenetrage.boucle(f, "int"), fenetrage.boucle(f, "ext"), fenetrage.boucle(f, "ext", marge=0.05 / k); m = len(I)
    uz = lambda x, y: (uc + (x - cx) * k, zb + (yb - y) * k); w = lambda x, y, d: tuple(P(F, *uz(x, y), d)); uvp = lambda x, y: fenetrage.uv(nom, x, y); cy = (f["int"][1] + f["int"][2]) / 2
    dW = max(prof1(F, uc + q * (x - cx) * k, zb + (yb - cy - q * (y - cy)) * k) for x, y in E for q in (0.25, 0.6, 0.97)); d1, d0 = dW + 0.008, dW - rec
    percer(F, [uz(x, y) for x, y in fenetrage.boucle(f, "mi", 2)], dW)  # percé à mi-encadrement, en 7 côtés : l'encadrement couvre le bord

    def face(pts, uvs, mat=0):
        i = len(FEN_V); FEN_V.extend(pts); FEN_UV.extend(uvs); FEN_F.append(list(range(i, i + len(pts)))); FEN_M.append(mat)

    face([w(x, y, d0) for x, y in I], [uvp(x, y) for x, y in I])  # verre, au fond
    if nom == "grande": DOS.add([w(x, y, d0 - 0.004) for x, y in I], -F[0], [UVT] * len(I))  # dos couleur d'ardoise : le haut du pignon est mince, le fond dépasse derrière lui, au-dessus du toit
    face([w(x, y, d0 + RELIEF) for x, y in I], [uvp(x, y) for x, y in I], 1)  # colonnettes et remplages : le dessin découpé suivant sa pierre
    for l in JOURS[nom]:  # flancs : autour de chaque jour, de la face avant jusqu'au verre, à la teinte de la pierre voisine
        for (xa, ya), (xb, yb_) in zip(l, l[1:] + l[:1]):
            e = math.hypot(xb - xa, yb_ - ya) or 1; ox, oy = (yb_ - ya) / e * 4, -(xb - xa) / e * 4; ua, ub = uvp(xa - ox, ya - oy), uvp(xb - ox, yb_ - oy)
            face([w(xa, ya, d0 + RELIEF), w(xb, yb_, d0 + RELIEF), w(xb, yb_, d0), w(xa, ya, d0)], [ua, ub, ub, ua])
    us = [uvp(cx - (f["int"][0] + f["ext"][0]) / 2, f["int"][2] + 150)] * 4
    for a in range(m):
        b = (a + 1) % m
        face([w(*E[a], d1), w(*E[b], d1), w(*I[b], d1), w(*I[a], d1)], [uvp(*E[a]), uvp(*E[b]), uvp(*I[b]), uvp(*I[a])])  # encadrement
        face([w(*I[a], d1), w(*I[b], d1), w(*I[b], d0), w(*I[a], d0)], us)  # ébrasement
        face([w(*O[a], d1 - 0.004), w(*O[b], d1 - 0.004), w(*E[b], d1), w(*E[a], d1)], us)  # bandeau extérieur uni : couvre le bord de l'ancienne alcôve
        face([w(*O[b], d1 - 0.004), w(*O[a], d1 - 0.004), w(*O[a], dW - 0.03), w(*O[b], dW - 0.03)], us)  # chant
    print("FENETRE", nom, uc, "mur %.3f" % dW, "de z %.2f à %.2f" % (zb, zb + (yb - f["ext"][3]) * k))


def sommet(F, u):
    """Hauteur du pignon à l'abscisse u, et la profondeur du milieu de son épaisseur."""
    h = [(tree.ray_cast(P(F, u, 6, dd), Vector((0, 0, -1)))[0], dd) for dd in np.arange(1.5, 2.0, 0.02)]
    h = [(p.z, dd) for p, dd in h if p]; z = max(a for a, _ in h); return z, float(np.mean([dd for a, dd in h if a > z - 0.01]))


def pinacle(c, z, s, hf, hp, mat=None):
    x, y = c; mat = mat or MESHY
    return [box("pin_fut", x, y, z - 0.03, s, s, hf + 0.03, mat, 0), loft("pin_pointe", rect(x, y, s * 1.25, s * 1.25), z + hf, rect(x, y, 0.008, 0.008), z + hf + hp, mat, 0)]


for nom, F in FACES.items():
    for spec in POSE[nom]: fenetre(F, *spec)
    # Pignon : pinacles sur les redents, fleuron plus haut au faîte.
    for u in (-0.5, -0.35, -0.15, 0, 0.15, 0.35, 0.5):
        z, dd = sommet(F, u); c = P(F, u, 0, dd)
        if z < 2.25 or not 1.6 < dd < 1.9: continue  # hors du pignon
        solides += pinacle((c.x, c.y), z, 0.07 if u else 0.09, 0.08 if u else 0.14, 0.2 if u else 0.3)
        if not u: solides.append(box("fleuron", c.x, c.y, z + 0.27, *((0.2, 0.035) if nom in "SN" else (0.035, 0.2)), 0.035, MESHY, 0))
    # Liseré cyan de la porte (faces sud et nord) : arc brisé bien rond, arrêté au niveau de la marche haute.
    if nom in "SN":
        ligne = [(-0.37, 0.24), (-0.37, 0.86)] + arc((-0.37, 0.86), (0, 1.25), 0.17, 8)[1:] + arc((0, 1.25), (0.37, 0.86), 0.17, 8)[1:] + [(0.37, 0.24)]  # le bas passe derrière la marche haute
        dp = max(prof1(F, a, b) for x in strip(ligne, 0.045) for a, b in x if b > 0.6) + 0.015
        for x in strip(ligne, 0.03): PORTE.add([P(F, a, b, dp) for a, b in x], F[0])
bm.to_mesh(me); me.update()

# ---- Toit : l'ardoise fournie (refonte-humains/texture-ardoise-chatgpt.png) ramenée au gris-vert du Conseil, en assises droites.
# Les faces d'ardoise du Conseil (tournées vers le haut, texel bleuté et sombre) passent sur un second matériau ; dépliage :
# u le long de l'égout, v suivant la hauteur, donc des assises horizontales et alignées d'un pan à l'autre.
uvd = me.uv_layers.active.data; toit, ton = [], []
for q in me.polygons:
    c = q.center
    if q.normal.z < 0.25 or not 1.55 < c.z < 3.0 or math.hypot(c.x, c.y) < 1.2 or (abs(c.x) > 1.3 and abs(c.y) > 1.3): continue
    us = [uvd[li].uv.copy() for li in q.loop_indices]; g = sum(us, Vector((0, 0))) / len(us); t = np.mean([coul(g)] + [coul(g * 0.5 + u * 0.5) for u in us] + [coul(g * 0.15 + u * 0.85) for u in us], 0)  # texels pris dans la face
    if t[2] > t[0] + 0.02 and t.mean() < 0.5: toit.append(q); ton.append(t)
ard = lire(os.path.join(N, "texture-ardoise-chatgpt.png"), 256); ARD_K = 1.25  # la couleur de sommet des pans est ramenée sous 1 ; la texture compense
TEINTE, CONTRASTE = np.array((0.896, 0.937, 0.943)), 1.0  # recalage sur le toit du Conseil, mesuré sur les rendus réduits (mesure-toit.py)
ard = (1 + (ard.mean(2, keepdims=True) / ard.mean() - 1) * CONTRASTE) * np.mean(ton, 0) * TEINTE * ARD_K; print("ARDOISE", len(toit), np.mean(ton, 0).round(3))
AR = texture(flat("ardoise", (0.2, 0.25, 0.28), 0.6), image("ardoise.png", ard)); pm, pa = MESHY.node_tree.nodes["Principled BSDF"], AR.node_tree.nodes["Principled BSDF"]
for e in ("Roughness", "Metallic", "Specular IOR Level"): pa.inputs[e].default_value = pm.inputs[e].default_value  # même réponse à la lumière que le toit du Conseil
print("MESHY", [round(pm.inputs[e].default_value, 2) for e in ("Roughness", "Metallic", "Specular IOR Level")]); me.materials.append(AR)
# Bavures cyan : sur le chapeau des tourelles (au-dessus de la bande) et sur l'anneau du dôme près des anciens dés, les faces dont
# la texture porte du cyan passent en pierre unie (claire aux tourelles, sombre à l'anneau).
for q in me.polygons:
    c = q.center
    tour = abs(c.x) > 1.3 and abs(c.y) > 1.3 and min(me.vertices[v].co.z for v in q.vertices) > 2.25  # au-dessus de l'évasement qui porte la bande cyan : elle reste entière
    pied = 0.95 < math.hypot(c.x, c.y) < 1.5 and 2.2 < c.z < 2.75 and abs(math.degrees(math.atan2(abs(c.y), abs(c.x))) - 45) < 32  # anneau du dôme, près des anciens dés
    if tour or pied:
        t = [coul(uvd[li].uv) for li in q.loop_indices] + [coul(sum((uvd[li].uv for li in q.loop_indices), Vector((0, 0))) / len(q.loop_indices))]
        if any(e[1] > e[0] + 0.05 and e[2] > e[0] + 0.05 for e in t):
            for li in q.loop_indices: uvd[li].uv = UVS if tour else UVR
# Chaque pan garde la nuance que lui donnait la peinture du Conseil (ombres et reflets peints) : couleur de sommet par pan,
# multipliée à la texture. Sans elle, les pans à l'ombre sortent plus sombres et moins bleus que ceux du Conseil.
pan = lambda q: (int(round(q.normal.x * 2)), int(round(q.normal.y * 2))); nuance = {}
for q, t in zip(toit, ton): nuance.setdefault(pan(q), []).append(t)
nuance = {k: np.clip(np.mean(v, 0) / np.mean(ton, 0), 0, ARD_K) for k, v in nuance.items()}; print("PANS", {k: v.round(2).tolist() for k, v in nuance.items()})
col = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
for d in col.data: d.color = (1, 1, 1, 1)
nt = AR.node_tree; tx = [n for n in nt.nodes if n.type == "TEX_IMAGE"][0]; at = nt.nodes.new("ShaderNodeVertexColor"); at.layer_name = "Col"; mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"; mx.inputs[0].default_value = 1
nt.links.new(tx.outputs["Color"], mx.inputs[6]); nt.links.new(at.outputs["Color"], mx.inputs[7]); nt.links.new(mx.outputs[2], nt.nodes["Principled BSDF"].inputs["Base Color"])
for q in toit:
    for li in q.loop_indices: col.data[li].color = (*(nuance[pan(q)] / ARD_K), 1)
    q.material_index = 1; ax = 0 if abs(q.normal.y) > abs(q.normal.x) else 1
    for li in q.loop_indices: co = me.vertices[me.loops[li].vertex_index].co; uvd[li].uv = (co[ax] / 1.6, co.z / 1.05)

FLECHE = Acc(); RACC = Acc()  # anneau refermé là où étaient les dés : un pan incliné comme la vasque de pierre, et son dessus
# Sous les anciens dés, le toit du Conseil est ouvert par endroits. Fond à plat (z 2,40, couleur d'ardoise) posé seulement là où
# un rayon vertical ne trouve aucun toit : il ne dépasse nulle part du toit existant et n'en change pas la forme.
pt = lambda r, an, z: Vector((*pol(r, an), z)); nfond = 0
for an in np.arange(0, 360, 3.0):
    for r0 in np.arange(0.96, 1.64, 0.04):
        hs = [tree.ray_cast(pt(r0 + 0.02 + dr, an + 1.5 + da, 2.75), Vector((0, 0, -1)))[0] for dr, da in ((0, 0), (-0.035, 0), (0.035, 0), (0, -2.6), (0, 2.6))]  # la case et ses bords
        if any(h is None or h.z < 2.0 for h in hs): RACC.add([pt(r0 - 0.005, an - 0.2, 2.40), pt(r0 - 0.005, an + 3.2, 2.40), pt(r0 + 0.045, an + 3.2, 2.40), pt(r0 + 0.045, an - 0.2, 2.40)], Vector((0, 0, 1)), [UVT] * 4); nfond += 1
print("FOND", nfond)
for a in (0,):  # tout le tour : aux diagonales il remplace les dés, ailleurs l'anneau du Conseil le cache ; plus de fente sous l'anneau
    for q in range(24):
        a0, a1 = 15 * q, 15 * q + 15; pt = lambda r, an, z: Vector((*pol(r, an), z)); nn = pt(1, (a0 + a1) / 2, 0.3)
        RACC.add([pt(1.10, a0, 2.33), pt(1.10, a1, 2.33), pt(1.315, a1, 2.6), pt(1.315, a0, 2.6)], nn, [UVR] * 4); RACC.add([pt(1.315, a0, 2.6), pt(1.315, a1, 2.6), pt(1.0, a1, 2.6), pt(1.0, a0, 2.6)], Vector((0, 0, 1)), [UVR] * 4)
        RACC.add([pt(1.02, a0, 1.95), pt(1.02, a1, 1.95), pt(1.10, a1, 2.33), pt(1.10, a0, 2.33)], nn, [UVR] * 4)  # jupe : ferme le trou laissé dans le toit

# ---- Sommet des tourelles d'angle, d'après refonte-humains/tourelle-coin-chatgpt.png : corniche moulurée (cavet et dalle),
# flèche pyramidale de pierre aux arêtes d'or, boule et pointe d'or, posées sur l'étage étroit du Conseil (chapeau et étage gardés)
# et réduites à sa largeur (KT). La pierre garde le ton du Conseil (matériau meshy).
V = np.array([v.co[:] for v in me.vertices])
for sx in (-1, 1):
    for sy in (-1, 1):
        n0 = len(solides); KT = 0.8; k = V[(V[:, 0] * sx > 1.3) & (V[:, 1] * sy > 1.3) & (V[:, 2] > 2.2) & (V[:, 2] < 2.38)]; x, y = (k[:, 0].min() + k[:, 0].max()) / 2, (k[:, 1].min() + k[:, 1].max()) / 2
        solides += [loft("tour_cavet", rect(x, y, 0.33, 0.33), ZT, rect(x, y, 0.385, 0.385), ZT + 0.045, MESHY, 0), box("tour_dalle", x, y, ZT + 0.045, 0.385, 0.385, 0.06, MESHY, 0),
                    ]
        A, B, C = TUV[(sx, sy)]; tuv = lambda q, t: A + (B - A) * ((q + 0.1) / 0.2) + (C - A) * (t / 0.25 * 0.6); ap = Vector((x, y, ZT + 0.535))
        for a, b in ((1, 0), (0, 1), (-1, 0), (0, -1)):  # étage étroit refait d'équerre sous la corniche, en pierre du fût (celui du Conseil gardait du cyan et un pan de biais)
            c = Vector((x + a * 0.1225, y + b * 0.1225, 0)); t = Vector((-b, a, 0)) * 0.1225; z0, z1 = Vector((0, 0, 2.38)), Vector((0, 0, ZT + 0.002))
            FLECHE.add([c - t + z0, c + t + z0, c + t + z1, c - t + z1], Vector((a, b, 0)), [tuv(-0.1225, 0), tuv(0.1225, 0), tuv(0.1225, 0.36), tuv(-0.1225, 0.36)])
        for a, b in ((1, 0), (0, 1), (-1, 0), (0, -1)):  # quatre pans, chacun déplié sur la pierre du fût
            c = Vector((x + a * 0.135, y + b * 0.135, ZT + 0.105)); t = Vector((-b, a, 0)) * 0.135
            rd = lambda q: Vector((x + (q.x - x) * KT, y + (q.y - y) * KT, ZT + (q.z - ZT) * KT)); FLECHE.add([rd(c - t), rd(c + t), rd(ap)], Vector((a, b, 0.4)), [tuv(-0.135, 0), tuv(0.135, 0), tuv(0, 0.45)])
        solides += [box("tour_rive", x + a * 0.135, y + b * 0.135, ZT + 0.103, 0.012 if a else 0.282, 0.012 if b else 0.282, 0.012, OR, 0) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))]  # arête de base, plus fine
        solides += [loft("tour_arete", rect(x + a * 0.131, y + b * 0.131, 0.022, 0.022), ZT + 0.105, rect(x, y, 0.02, 0.02), ZT + 0.54, OR, 0) for a in (-1, 1) for b in (-1, 1)]
        zf = ZT + 0.535; g = lambda r, n=8: ngon(x, y, r, n)
        solides += [prism("tour_col", g(0.024), zf, zf + 0.025, OR, 0), loft("tour_boule", g(0.014), zf + 0.025, g(0.032), zf + 0.055, OR, 0), loft("tour_boule", g(0.032), zf + 0.055, g(0.014), zf + 0.085, OR, 0),
                    loft("tour_pointe", g(0.012, 4), zf + 0.085, g(0.027, 4), zf + 0.115, OR, 0), loft("tour_pointe", g(0.027, 4), zf + 0.115, g(0.002, 4), zf + 0.24, OR, 0)]
        for o in solides[n0:]: o.data.transform(Matrix.Translation((x, y, ZT)) @ Matrix.Scale(KT, 4) @ Matrix.Translation((-x, -y, -ZT)))

# ---- Galerie à jour (tambour du dôme, puis lanterne), d'après refonte-humains/galerie-dome-chatgpt.png et lanterne-dome-chatgpt.png,
# en géométrie. Par travée : colonnette à bagues, arc brisé à bandeau, écoinçon percé d'un quadrilobe cerclé (à cheval sur la
# colonnette) ; au tambour, garde-corps à barreaux sous une lisse. Toutes les cotes suivent la hauteur H de la galerie.
cyl = lambda a, r, z: Vector((r * math.cos(a), r * math.sin(a), z)); dore = []
rot = lambda c, r, a0, a1, n: [(c[0] + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), c[1] + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def jonc(pts, larg, pl, nn, haut):
    """Moulure en demi-rond le long d'une ligne (u, z) d'un plan : pl donne le point 3D, nn la normale du plan."""
    L = strip(pts, larg); bords = [(q[0], q[3]) for q in L] + [(L[-1][1], L[-1][2])]; sec = []
    for g, d in bords:
        a, b = pl([g])[0], pl([d])[0]; o = nn * haut; sec.append([a, a + (b - a) * 0.25 + o, a + (b - a) * 0.75 + o, b])
    for p, q in zip(sec[:-1], sec[1:]):
        for k in range(3): ROND.add([p[k], p[k + 1], q[k + 1], q[k]], nn)


def galerie(R, z0, z1, n, garde, fut, ECO, relief=False):
    """n travées sur un polygone de rayon R, de z0 à z1. fut : matériau des fûts ; ECO : accumulateur des écoinçons et des barreaux."""
    global dore
    H = z1 - z0; zb, zr, zc, zk, rq = z0 + 0.05 * H, z0 + 0.31 * H, z0 + 0.52 * H, z1 - 0.04 * H, 0.0425 * H; e = 0.005 * H
    dore += [secteur("plinthe", R - 0.09 * H, R + 0.06 * H, 0, 360, z0, zb, OR, 2 * n), secteur("corniche", R - 0.07 * H, R + 0.035 * H, 0, 360, zk, z1, OR, 2 * n)]
    demi = rot((0, -rq), rq, -90, 0, 2) + rot((rq, 0), rq, -90, 90, 4)[1:] + rot((0, rq), rq, 0, 90, 2)[1:]  # demi-quadrilobe, du bas vers le haut
    for i in range(n):
        a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n; A, B = cyl(a, R, 0), cyl(b, R, 0); t = (B - A).normalized(); c = (A + B) / 2; hw = (B - A).length / 2; nn = Vector((c.x, c.y, 0)).normalized()
        pl = lambda pts, d=0.0: [c + t * u + nn * d + Vector((0, 0, z)) for u, z in pts]
        dore += [prism("fut", ngon(A.x, A.y, 0.0375 * H, 6, a), zb, zc, fut, 0)] + [prism("bague", ngon(A.x, A.y, 0.0575 * H, 6, a), z, z + 0.044 * H, OR, 0) for z in (zb, zc - 0.044 * H)]
        xs, zq = hw - 0.0375 * H, zk - 0.0375 * H - 2 * rq; intr = arc((-xs, zc), (0, zk - 0.075 * H), 0.13, 5) + arc((0, zk - 0.075 * H), (xs, zc), 0.13, 5)[1:]  # intrados de l'arc
        if relief: jonc(intr, 0.05 * H, pl, nn, 0.022 * H)  # bandeau de l'arc en demi-rond
        else:
            for x in strip(intr, 0.05 * H): DORE.add(pl(x, e), nn)
        g = [(-hw + x, zq + z) for x, z in demi]; d = [(hw - x, zq + z) for x, z in demi[::-1]]
        if relief: jonc(g, 0.026 * H, pl, nn, 0.014 * H); jonc(d, 0.026 * H, pl, nn, 0.014 * H)  # cercle du quadrilobe en demi-rond
        else:
            for x in strip(g, 0.02 * H) + strip(d, 0.02 * H): DORE.add(pl(x, e), nn)
        ecoin = [(-hw, zc)] + g + [(-hw, zk), (hw, zk)] + d + [(hw, zc)] + intr[::-1]  # écoinçon : au-dessus de l'arc, quadrilobes en encoche
        for tri in tessellate_polygon([[Vector((u, z, 0)) for u, z in ecoin]]): ECO.add(pl([ecoin[q] for q in tri]), nn)
        if garde:
            DORE.add(pl([(-hw, zr - 0.03 * H), (hw, zr - 0.03 * H), (hw, zr), (-hw, zr)], e), nn)  # lisse
            for q in range(1, 8): ECO.add(pl([(-hw + 2 * hw * q / 8 - 0.011 * H, zb), (-hw + 2 * hw * q / 8 + 0.011 * H, zb), (-hw + 2 * hw * q / 8 + 0.011 * H, zr - 0.03 * H), (-hw + 2 * hw * q / 8 - 0.011 * H, zr - 0.03 * H)]), nn)


def tube(c0, c1, s0, s1, o0, o1, acc=None):
    """Nervure en demi-tube entre deux sections : centre, demi-largeur, saillie."""
    p, q = [[c - s, c - s * 0.5 + o, c + s * 0.5 + o, c + s] for c, s, o in ((c0, s0, o0), (c1, s1, o1))]
    for k in range(3): (acc or NERV).add([p[k], p[k + 1], q[k + 1], q[k]], o0)


# Tambour : douze travées de bronze et d'or sur l'anneau de pierre, sans verre (on voit la colonne de lumière à travers).
ND, RD, Z0, ZD, HD = 12, 1.2, 2.6, 3.4, 1.12  # travées, rayon, pied du tambour, naissance et flèche du dôme
galerie(RD, Z0, ZD, ND, True, BRONZE, BRONZ, True)
for i in range(2 * ND):  # cercle d'or du pied du dôme : un tore en demi-rond sur le chant de la corniche
    a, b = 2 * math.pi * i / (2 * ND), 2 * math.pi * (i + 1) / (2 * ND); zm, hh = ZD - 0.016, Vector((0, 0, 0.022)); rr = RD + 0.028
    tube(cyl(a, rr, zm), cyl(b, rr, zm), hh, hh, cyl(a, 0.02, 0), cyl(b, 0.02, 0), ROND)
dore += [disque("sol_dome", RD - 0.02, Z0 + 0.03, SOL, ND), prism("socle_colonne", ngon(0, 0, 0.2, 8), Z0, Z0 + 0.14, OR, 0)]
# Dôme de verre : 24 fuseaux et 8 assises pour une courbe lisse ; nervures d'or fines, 12 méridiens (un par colonnette) et 2 parallèles.
NF = 2 * ND; PHI = [math.radians(f) for f in (0, 10, 20, 30, 40, 50, 60, 70, 82)]
dome = lambda a, f, e=0.0: Vector(((RD + e) * math.cos(f) * math.cos(a), (RD + e) * math.cos(f) * math.sin(a), ZD + (HD + e) * math.sin(f)))
for i in range(NF):
    a, b = 2 * math.pi * i / NF, 2 * math.pi * (i + 1) / NF; ta = Vector((-math.sin(a), math.cos(a), 0)) * 0.013; nr = lambda x, f: (dome(x, f, 1) - dome(x, f)).normalized() * 0.012
    for j in range(len(PHI) - 1):
        f, g = PHI[j], PHI[j + 1]; n = dome((a + b) / 2, (f + g) / 2) - Vector((0, 0, ZD))
        VERRE.add([dome(a, f), dome(b, f), dome(b, g), dome(a, g)], n, [(i / 3, j / 2), ((i + 1) / 3, j / 2), ((i + 1) / 3, (j + 1) / 2), (i / 3, (j + 1) / 2)])
        if i % 2 == 0: tube(dome(a, f, 0.003), dome(a, g, 0.003), ta, ta, nr(a, f), nr(a, g))  # méridien
        if j in (3, 6): tube(dome(a, f, 0.003), dome(b, f, 0.003), dome(a, f + 0.011) - dome(a, f), dome(b, f + 0.011) - dome(b, f), nr(a, f), nr(b, f))  # parallèle
VERRE.add([dome(2 * math.pi * i / NF, PHI[-1]) for i in range(NF)], Vector((0, 0, 1)), [(0.5 + 0.2 * math.cos(2 * math.pi * i / NF), 0.5 + 0.2 * math.sin(2 * math.pi * i / NF)) for i in range(NF)])
# Lanterne : six travées d'or, coupole à côtes, bouton et flèche.
ZL = ZD + HD * math.sin(PHI[-1]) - 0.01; HL, RL = 0.26, 0.15; galerie(RL, ZL, ZL + HL, 6, False, OR, DORE)
zc = ZL + HL + 0.015; cp = [(0.165 * math.cos(math.radians(f)), zc + 0.14 * math.sin(math.radians(f))) for f in (0, 30, 55, 75)]; og = lambda r, n=12: ngon(0, 0, r, n)
dore += [prism("lant_rive", og(0.19), ZL + HL, zc, OR, 0)] + [loft("lant_coupole", og(r0), z0, og(r1), z1, OR, 0) for (r0, z0), (r1, z1) in zip(cp[:-1], cp[1:])]
for i in range(6):
    a = 2 * math.pi * i / 6; ta = Vector((-math.sin(a), math.cos(a), 0)) * 0.008
    for (r0, z0), (r1, z1) in zip(cp[:-1], cp[1:]): DORE.add([cyl(a, r0 + 0.006, z0) - ta, cyl(a, r0 + 0.006, z0) + ta, cyl(a, r1 + 0.006, z1) + ta, cyl(a, r1 + 0.006, z1) - ta], cyl(a, 1, 0.5))  # côte
zt = cp[-1][1]
dore += [prism("lant_col", og(0.052, 8), zt - 0.005, zt + 0.02, OR, 0), loft("lant_bouton", og(0.03, 8), zt + 0.02, og(0.05, 8), zt + 0.045, OR, 0), loft("lant_bouton", og(0.05, 8), zt + 0.045, og(0.02, 8), zt + 0.075, OR, 0),
         loft("lant_tige", og(0.02, 6), zt + 0.075, og(0.012, 6), zt + 0.14, OR, 0), loft("lant_pointe", og(0.012, 4), zt + 0.14, og(0.034, 4), zt + 0.17, OR, 0), loft("lant_pointe", og(0.034, 4), zt + 0.17, og(0.002, 4), zt + 0.32, OR, 0)]
dore += [o for o in solides if o.data.materials[0] is OR]; solides = [o for o in solides if o.data.materials[0] is not OR]

# ---- Objets : la pierre ajoutée rejoint le Conseil (matériau meshy, texel de pierre) ; le reste en objets séparés.
uvn = me.uv_layers.active.name
for o in solides:
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    u = o.data.uv_layers.new(name=uvn)
    for l in u.data: l.uv = UVS
racc = RACC.obj("anneau_raccord", MESHY); racc.data.uv_layers[0].name = uvn; fl = FLECHE.obj("tour_fleche", MESHY); fl.data.uv_layers[0].name = uvn
dos = DOS.obj("fenetre_dos", MESHY); dos.data.uv_layers[0].name = uvn
group("base", [base] + solides + [racc, fl, dos])
for d in bpy.data.objects["base"].data.color_attributes["Col"].data:  # pièces jointes sans couleur de sommet : blanc, sinon elles sortiraient noires en jeu
    if d.color[0] + d.color[1] + d.color[2] == 0: d.color = (1, 1, 1, 1)
group("dorure", dore + [DORE.obj("arcades", OR), BRONZ.obj("ecoincons", BRONZE), ROND.obj("moulures", OR, True)])
VERRE.obj("fx_verre", VER); NERV.obj("fx_nervures", OR, True); PORTE.obj("fx_cyan_porte", CY)
fm = bpy.data.meshes.new("fx_fenetres"); fm.from_pydata(FEN_V, [], FEN_F); fm.update(); fm.materials.append(FEN); fm.materials.append(FENP)
for q, mi in zip(fm.polygons, FEN_M): q.material_index = mi
for l, c in zip(fm.uv_layers.new(name="UVMap").data, (FEN_UV[i] for q in fm.polygons for i in q.vertices)): l.uv = c
bpy.context.scene.collection.objects.link(bpy.data.objects.new("fx_fenetres", fm))
prism("fx_cyan_colonne", ngon(0, 0, 0.095, 8), Z0 + 0.14, ZL + 0.26, CY, 0)
group("fx_cyan_anneaux", [secteur("an1", 0.46, 0.55, 0, 360, Z0 + 0.04, Z0 + 0.05, CY, 16), secteur("an2", 0.84, 0.92, 0, 360, Z0 + 0.04, Z0 + 0.05, CY, 16)])
for o in bpy.data.objects:
    if o.type != "MESH": bpy.data.objects.remove(o)
R = lambda n: os.path.join(here, "rendus", "grandconseil-%s.png" % n); L = dict(sun=2.6, amb=0.45)
if os.environ.get("BORDS"): shot(R("debug"), 15, (-1.3, -0.3, 2.2), 1.0, res, 32, **L); sys.exit()
shot(R("face"), 45, *CAM, res, 35, **L); shot(R("dos"), 225, *CAM, res, 35)
shot(R("detail"), *DET, res, 8, **L); shot(R("biais"), 62, (0.1, -1.75, 1.8), 1.2, res, 22, **L); shot(R("cote"), 40, (-0.95, -1.6, 1.2), 1.3, res, 25, **L)
shot(R("porte"), 25, (0, -1.9, 0.65), 1.6, res, 20, **L); shot(R("pied"), 45, (0.95, -0.95, 2.55), 1.5, res, 30, **L); shot(R("socle-a"), 15, (0, 0, 2.6), 3.6, res, 32, **L); shot(R("socle-b"), 75, (0, 0, 2.6), 3.6, res, 32, **L); shot(R("tourelle"), *TOUR, res, 20, **L); shot(R("bande-a"), 20, (1.56, -1.54, 2.15), 0.9, res, 15, **L); shot(R("bande-b"), 70, (1.56, -1.54, 2.15), 0.9, res, 15, **L); shot(R("toit"), *TOIT, res, 35, **L)
shot(R("lanterne"), 45, (0, 0, ZL + 0.36), 1.0, res, 12, **L); shot(R("galerie"), 45, (0, 0, 3.02), 2.2, res, 14, **L); shot(R("est"), 78, (0.9, 0.05, 1.45), 2.9, res, 8, **L)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=os.path.join(here, "grandconseil.glb"), export_format="GLB", export_apply=True, export_yup=True, export_image_format="JPEG", export_jpeg_quality=90, export_vertex_color="MATERIAL")
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", {o.name: sum(len(q.vertices) - 2 for q in o.data.polygons) for o in bpy.data.objects if o.type == "MESH"}, "HAUT", round(max((o.matrix_world @ Vector(c)).z for o in bpy.data.objects if o.type == "MESH" for c in o.bound_box), 2))
assert names == ["base", "dorure", "fx_cyan_anneaux", "fx_cyan_colonne", "fx_cyan_porte", "fx_fenetres", "fx_nervures", "fx_verre"], names
