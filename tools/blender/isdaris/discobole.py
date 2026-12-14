# blender -b -P tools/blender/isdaris/discobole.py  →  $OUT/discobole.glb + discobole-face.png, discobole-dos.png, discobole-pose.png
# Copie suivie de recherches-visuelles/isdaris-batiments/3d/blender-fable/discobole.py (ignoré par git), dont elle prend kit.py.
# Variante 2 (choix de l'utilisateur, 14/12) : deux disques de rechange en enjoliveurs sur les bouts de l'axe, et un anneau de
# téléportation gravé sur la capsule, au-dessus de sa couture. Le reste est l'original.
# Chasseur Discobole Isdaris (unité), d'après suites-118/mistral/discobole-b-2.png : une monoroue. Grand anneau de marbre debout, cerclé de cyan,
# autour d'une capsule bleue. L'axe de la roue est x : elle roule le long de y.
# Hiérarchie du glb : spin_anneau (origine au centre de la roue, à faire tourner autour de son x local) > fx_cyan_anneau ; base (capsule) ; fx_cyan_capsule.
import os, sys, math, bmesh
here = "/Users/keub/Documents/INFORMATIQUE/Xcraft/recherches-visuelles/isdaris-batiments/3d/blender-fable"; sys.path.insert(0, here)
OUT = os.environ.get("OUT", "/Users/keub/Documents/INFORMATIQUE/xcraft-revues/isdaris/refonte-sol-1412/discobole-3d")
from kit import *

reset()
M = marble_img("marbre-v2.jpg")
BL = flat("discobole_bleu", (0.03, 0.08, 0.42), 0.35)
CYM = glow("discobole_lueur", (0.25, 0.9, 1.0), 1.8)
RO, RI, H, CH, N = 0.8, 0.54, 0.15, 0.05, 32  # rayons extérieur et intérieur, demi-épaisseur, chanfrein de la bande de roulement, segments
quad = lambda name, pts, mat: mesh(name, pts, [list(range(len(pts)))], mat, 0)
P = lambda a, r, t: (a, r * math.cos(t), r * math.sin(t))  # point de la roue : position le long de l'axe, rayon, angle

# ---- Anneau : section fermée tournée autour de x. Bande de roulement et flancs en marbre, face intérieure bleue.
sec = [(RO, -H + CH), (RO, H - CH), (RO - CH, H), (RI, H), (RI, -H), (RO - CH, -H)]; S = len(sec)
v = [P(a, r, 2 * math.pi * i / N) for i in range(N) for r, a in sec]
f = [[S * i + q, S * ((i + 1) % N) + q, S * ((i + 1) % N) + (q + 1) % S, S * i + (q + 1) % S] for i in range(N) for q in range(S)]
an = mesh("anneau", v, f, M, 0); an.data.materials.append(BL)
for p in an.data.polygons:
    p.use_smooth = True
    if all(abs(math.hypot(an.data.vertices[i].co.y, an.data.vertices[i].co.z) - RI) < 1e-4 for i in p.vertices): p.material_index = 1
parts = [an]
for sx in (-1, 1):  # six encoches bleues sur chaque flanc
    for j in range(6):
        t = 2 * math.pi * j / 6 + 0.3; d = 0.14; c = [(RI + 0.06, t - d), (RO - 0.12, t - d * 0.55), (RO - 0.12, t + d * 0.55), (RI + 0.06, t + d)]
        parts.append(quad("encoche", [P(sx * (H + 0.003), r, a) for r, a in (c if sx > 0 else c[::-1])], BL))
spin = group("spin_anneau", parts); box_uv(spin); spin.location = (0, 0, RO)

# ---- Cyan de l'anneau, enfant de spin_anneau : un cercle près du bord de chaque flanc, trois joints en travers, et le rayon qui traverse la roue.
cy = []
for sx in (-1, 1):
    a = sx * (H + 0.004); r0, r1 = RO - CH - 0.045, RO - CH - 0.015
    for i in range(N):
        t0, t1 = 2 * math.pi * i / N, 2 * math.pi * (i + 1) / N; c = [P(a, r0, t0), P(a, r1, t0), P(a, r1, t1), P(a, r0, t1)]
        cy.append(quad("cercle", c if sx > 0 else c[::-1], CYM))
    for j in range(3):
        t = 2 * math.pi * j / 3 + 0.82; e = 0.012; c = [P(a, RI + 0.01, t - e), P(a, r0, t - e * 0.7), P(a, r0, t + e * 0.7), P(a, RI + 0.01, t + e)]
        cy.append(quad("joint", c if sx > 0 else c[::-1], CYM))
cy.append(place(box("rayon", 0, 0, -RI, 0.014, 0.014, 2 * RI, CYM, 0), Matrix.Rotation(math.radians(35), 4, "X")))
fx = group("fx_cyan_anneau", cy); bbox_uv(fx); fx.parent = spin

# ---- Capsule bleue au centre (base), et sa couture lumineuse.
RC = 0.22
bm = bmesh.new(); bm.loops.layers.uv.new("UVMap"); bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=11, radius=RC, calc_uvs=True)
me = bpy.data.meshes.new("base"); bm.to_mesh(me); bm.free(); me.materials.append(BL); me.transform(Matrix.Translation((0, 0, RO)))
for p in me.polygons: p.use_smooth = True
bpy.context.scene.collection.objects.link(bpy.data.objects.new("base", me))
co = secteur("couture", RC * 0.985, RC + 0.006, 0, 360, RO - 0.007, RO + 0.007, CYM, 18)

# ---- Variante 2 : enjoliveurs (disques de marbre cerclés de cyan) aux bouts de l'axe, fixes comme la capsule
RE, XE = 0.12, 0.218   # rayon de l'enjoliveur, sa position sur l'axe (sa face à 0,233, hors de la couture : rayon 0,226)
base = bpy.data.objects["base"]; enj, lum = [base], [co]
for sx in (-1, 1):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=RE, depth=0.03, location=(sx * XE, 0, RO), rotation=(0, math.pi / 2, 0))
    d = bpy.context.object; d.data.materials.append(M)
    for p in d.data.polygons: p.use_smooth = len(p.vertices) == 4
    enj.append(d)
    lum.append(place(secteur("jante", RE - 0.016, RE + 0.003, 0, 360, -0.008, 0.008, CYM, 32),
                     Matrix.Translation((sx * (XE + 0.016), 0, RO)) @ Matrix.Rotation(math.pi / 2, 4, "Y")))
base = group("base", enj); box_uv(base)
# anneau de téléportation gravé, parallèle à la couture, au-dessus d'elle
ZT = 0.09; RT = math.sqrt(RC * RC - ZT * ZT)
lum.append(secteur("teleport", RT * 0.985, RT + 0.006, 0, 360, RO + ZT - 0.004, RO + ZT + 0.004, CYM, 18))
co = group("fx_cyan_capsule", lum); bbox_uv(co)

RES = int(os.environ.get("RES", 1536)); T = (0, 0, 0.66)
shot(os.path.join(OUT, "discobole-face.png"), 56, T, 2.4, RES, 20, sun=2.4, amb=0.45)
shot(os.path.join(OUT, "discobole-dos.png"), 236, T, 2.4, RES, 20)
spin.rotation_euler = (math.radians(50), 0, 0)  # une pose de l'animation : la roue a tourné, la capsule non
shot(os.path.join(OUT, "discobole-pose.png"), 56, T, 2.4, RES, 20, sun=2.4, amb=0.45)
spin.rotation_euler = (0, 0, 0)
export(os.path.join(OUT, "discobole.glb"))
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", tris, "OBJETS", names)
assert names == ["base", "fx_cyan_anneau", "fx_cyan_capsule", "spin_anneau"], names
assert tris < 2500, tris
