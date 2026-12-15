# blender -b -P orbecommandement.py  →  orbecommandement.glb + rendus/orbecommandement-face.png, orbecommandement-dos.png
# Orbe de commandement Isdaris d'après 3d/src/orbecommandement.png : vue de face (azimut 0), 30° d'élévation, 100 px par unité. Façade vers -y.
import os, sys, math, bmesh
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img("marbre-v2.jpg")
BL = flat("orbecmd_bleu", (0.04, 0.12, 0.36), 0.4)
CYM = glow("orbecmd_lueur", (0.25, 0.9, 1.0), 1.6)
base, cy = [], []
quad = lambda name, pts, mat: mesh(name, pts, [list(range(len(pts)))], mat, 0)
cyl = lambda name, r, z0, z1, mat, n=32: prism(name, ngon(0, 0, r, n), z0, z1, mat, 0)
vers = lambda a: rotz(a)  # tourne un élément construit face à -y vers l'angle a (voir kit.pol)

# ---- Socle rond à gradins, filet bleu au pied, plateforme centrale à anneau bleu.
ZP = 2.35
base += [cyl("gradin1", 3.6, 0, 0.55, M), secteur("filet_pied", 3.6, 3.63, 0, 360, 0.05, 0.2, BL, 32), cyl("gradin2", 3.0, 0.55, 1.1, M), cyl("gradin3", 2.4, 1.1, 1.65, M),
         cyl("gradin4", 1.75, 1.65, 2.05, M), cyl("plateforme", 1.3, 2.05, ZP, M), secteur("anneau_bleu", 0.72, 1.02, 12, 348, ZP, ZP + 0.02, BL, 30)]

# ---- Six pylônes dressés autour : dalles effilées à sommet en biseau, tournées vers le centre. Face intérieure : panneau bleu haut à
# trait lumineux ; face extérieure : panneau bleu bas à trait lumineux.
RP = 2.45
for a, h in ((25, 4.9), (-25, 4.9), (130, 5.4), (-130, 5.4), (157, 5.6), (-157, 5.6)):
    fin_ = abs(a) < 90  # les deux pylônes de devant sont plus fins ; tous penchent vers le centre (sommet décalé de OFF)
    w0, w1, d0, d1, OFF = (0.68, 0.44, 0.6, 0.42, 0.5) if fin_ else (1.0, 0.62, 0.75, 0.5, 0.5); R = vers(a)
    base.append(place(loft("pylone", rect(0, -RP, w0, d0), 0, rect(0, -RP + OFF, w1, d1), [h - 0.35, h - 0.35, h, h], M, 0), R))
    fo = lambda z: -RP - d0 / 2 + (OFF + d0 / 2 - d1 / 2) * z / h - 0.012; fi = lambda z: -RP + d0 / 2 + (OFF - d0 / 2 + d1 / 2) * z / h + 0.012
    for (fy, za, zb, w) in ((fo, 0.5, 1.7, 0.2), (fi, 2.4, 4.2, 0.17)):
        if fin_: w *= 0.75
        base.append(place(quad("panneau", [(-w, fy(za), za), (w, fy(za), za), (w * 0.9, fy(zb), zb), (-w * 0.9, fy(zb), zb)], BL), R))
        e = -0.006 if fy is fo else 0.006
        cy.append(place(quad("trait", [(-0.03, fy(za + 0.25) + e, za + 0.25), (0.03, fy(za + 0.25) + e, za + 0.25), (0.03, fy(zb - 0.25) + e, zb - 0.25), (-0.03, fy(zb - 0.25) + e, zb - 0.25)], CYM), R))
for a in (72, -72):  # contreforts bas sur les côtés, à bande bleue
    base.append(place(loft("contrefort", rect(0, -3.55, 1.1, 0.7), 0, rect(0, -3.0, 0.8, 0.6), 1.5, M, 0), vers(a)))
    base.append(secteur("bande", 3.0, 3.04, a - 34 if a > 0 else a + 10, a - 10 if a > 0 else a + 34, 0.62, 0.95, BL, 4))

# ---- Escalier bleu à l'avant, entre deux joues ; au-dessus, une plaque bleue inclinée qui porte le signe lumineux.
# Rampes de biais : 0,62 de l'axe au pied, 0,3 en haut de la plaque ; l'escalier et la plaque suivent, plus larges en bas qu'en haut.
xr = lambda y: 0.62 + (0.3 - 0.62) * (y + 4.25) / 2.35
base.append(stairs_evase("escalier", xr(-4.15), xr(-2.7), -4.15, -2.7, 0, 1.3, 8, BL, 0))
for sx in (-1, 1):
    (x0, x1), (x2, x3) = sorted((sx * 0.62, sx * 0.88)), sorted((sx * 0.3, sx * 0.56)); p = [(x0, -4.25), (x1, -4.25), (x3, -1.9), (x2, -1.9)]
    base.append(loft("joue", p, 0, p, [0.4, 0.4, 2.2, 2.2], M, 0))
base.append(quad("plaque", [(-xr(-2.7), -2.7, 1.3), (xr(-2.7), -2.7, 1.3), (0.3, -1.9, 2.1), (-0.3, -1.9, 2.1)], BL))
py = lambda t: (-2.7 + 0.8 * t - 0.006, 1.3 + 0.8 * t + 0.006)  # point de la plaque, t de 0 (bas) à 1 (haut)
seg = [((-0.025, 0.25), (0.025, 0.25), (0.025, 0.85), (-0.025, 0.85))] + [((0, 0.5), (0, 0.56), (sg * 0.11, 0.7), (sg * 0.11, 0.64)) for sg in (-1, 1)]
for q in seg: cy.append(quad("signe", [(x, *py(t)) for x, t in q], CYM))
group("base", base); group("fx_cyan_lignes", cy)

# ---- Orbe noire en lévitation, anneau lumineux autour d'elle, halo posé sur la plateforme (0,02 au-dessus, visible).
NOIR = flat("orbecmd_orbe", (0.015, 0.015, 0.02), 0.18)
bm = bmesh.new(); bm.loops.layers.uv.new("UVMap"); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.05, calc_uvs=True)
me = bpy.data.meshes.new("float_orbe"); bm.to_mesh(me); bm.free(); me.materials.append(NOIR); me.transform(Matrix.Translation((0, 0, 4.8)))
for p in me.polygons: p.use_smooth = True
bpy.context.scene.collection.objects.link(bpy.data.objects.new("float_orbe", me))
an = secteur("fx_cyan_anneau", 1.36, 1.5, 0, 360, 4.3, 4.32, CYM, 32)
HAL = glow("orbecmd_halo", (0.4, 0.95, 1.0), 1.2); HAL.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.25; HAL.blend_method = "BLEND"
disque("fx_halo", 0.7, ZP + 0.02, HAL)
fin("orbecommandement", here, ["base"], ["fx_cyan_lignes", "fx_cyan_anneau"], ["base", "fx_cyan_lignes", "fx_cyan_anneau", "float_orbe", "fx_halo"], (0, 30, (0, 0, 2.34), 10.24))
