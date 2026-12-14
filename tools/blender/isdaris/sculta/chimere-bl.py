# Chimère (unité volante Isdaris), modelée dans Blender d après xcraft-revues/isdaris/nuit-1312/v3/chimere-retenue.png (refaite le 14/12 après la revue de la vigie).
# blender -b --factory-startup -P chimere-bl.py  ->  modeles/chimere-sculta.glb, puis peint.py comme construit.sh (voir construit-bl.sh).
# Deux croissants épais et arrondis en « G » ouvert, rien entre eux : A fait le tour par le haut et la droite jusqu à la pointe basse,
# B descend à gauche jusqu à sa pointe ; dessus de marbre creusé d une gorge bleue, filet cyan fin le long du bord extérieur bas.
# Deux nacelles bleues à face de marbre et œil cyan tiennent la capsule par deux rayons ; capsule de 3/4, orbe-lentille cyan devant,
# fenêtre cyan sur le flanc. Anneau dans un plan basculé en arrière (TILT) ; avant vers -y.
import bpy, bmesh, math, os, sys
from mathutils import Matrix, Vector

H = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(H, "modeles", "chimere-sculta.glb")
R, TILT, F0, F1 = 1.25, 75.0, 0.26, 0.64
for o in list(bpy.data.objects): bpy.data.objects.remove(o)


def mat(nom, rgb, em=None):
    m = bpy.data.materials.get(nom) or bpy.data.materials.new(nom)
    m.use_nodes = True; p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1)
    if em: p.inputs["Emission Color"].default_value = (*em, 1); p.inputs["Emission Strength"].default_value = 2
    return m


MAR, BLEU = mat("marbre", (0.86, 0.86, 0.85)), mat("bleu", (0.05, 0.15, 0.45))
CY = lambda n: mat(n, (0.4, 0.88, 1), (0.3, 0.85, 1))


def objet(nom, me, m, lisse=True):
    o = bpy.data.objects.new(nom, me); bpy.context.scene.collection.objects.link(o)
    me.materials.append(m)
    for p in me.polygons: p.use_smooth = lisse
    return o


def bande(nom, a0, a1, ro, w, y0, y1, m, n=90, lisse=True):
    """Bande en arc dans le plan (u, w) : t de 0 à 1 va de l angle a0 à a1 ; ro(t) rayon extérieur, w(t) largeur ; épaisseur de y0 à y1."""
    vs, fs = [], []
    for i in range(n + 1):
        t = i / n; a = math.radians(a0 + (a1 - a0) * t); r0 = ro(t) * R; r1 = (ro(t) - max(w(t), 0.004)) * R
        Y = [v(t) if callable(v) else v for v in (y0, y1)]
        for r in (r0, r1):
            for y in Y: vs.append((r * math.cos(a), y, r * math.sin(a)))
    for i in range(n):
        q = lambda j, k: 4 * (i + j) + k     # k : 0 ext-avant, 1 ext-arrière, 2 int-avant, 3 int-arrière
        fs += [(q(0, 0), q(1, 0), q(1, 2), q(0, 2)), (q(0, 1), q(0, 3), q(1, 3), q(1, 1)),
               (q(0, 0), q(0, 1), q(1, 1), q(1, 0)), (q(0, 2), q(1, 2), q(1, 3), q(0, 3))]
    fs += [(0, 2, 3, 1), (4 * n, 4 * n + 1, 4 * n + 3, 4 * n + 2)]
    me = bpy.data.meshes.new(nom); me.from_pydata(vs, [], fs); me.validate(); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return objet(nom, me, m, lisse)


def appliquer(o):
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)


def arrondir(o, l, seg=5):
    b = o.modifiers.new("b", "BEVEL"); b.width = l; b.segments = seg; b.limit_method = "ANGLE"; b.angle_limit = math.radians(40)
    appliquer(o)


def creuser(o, g):
    b = o.modifiers.new("c", "BOOLEAN"); b.operation = "DIFFERENCE"; b.object = g; b.solver = "EXACT"
    appliquer(o); bpy.data.objects.remove(g)


def lame(nom, a0, a1, ro, w, D, gorge, filet, dy=0.0):
    """Croissant épais arrondi ; paroi intérieure bleue (gorge : t0, t1) entre deux lèvres de marbre ; filet (t0, t1) : liseré cyan
    sur la paroi extérieure, côté avant. Vue de 3/4 haut, la paroi intérieure de la moitié lointaine fait face à la caméra (planche)."""
    wm = max(w(i / 200) for i in range(201))
    fr = lambda t: -D / 2 * (0.2 + 0.8 * min(1, w(t) / wm) ** 0.6)    # face avant : l épaisseur s amincit avec la largeur, pointes fines
    o = bande(nom + "_lisse", a0, a1, ro, w, fr, lambda t: -fr(t), MAR); arrondir(o, 0.05, 6)
    t0, t1 = gorge
    s = lambda t: t0 + (t1 - t0) * t
    gr = lambda t: ro(s(t)) - w(s(t)) * (1 - F1); gw = lambda t: w(s(t)) * (F1 - F0) * math.sin(math.pi * t) ** 0.35
    g = bande(nom + "_g", a0 + (a1 - a0) * t0, a0 + (a1 - a0) * t1, gr, gw, lambda t: fr(s(t)) - 0.03, lambda t: fr(s(t)) + 0.045, MAR, lisse=False)
    creuser(o, g)                                  # gorge bleue au milieu de la face : bord extérieur de marbre, lèvre intérieure de marbre
    bande("bleu_" + nom + "_lisse", a0 + (a1 - a0) * t0, a0 + (a1 - a0) * t1, lambda t: gr(t) + 0.004, lambda t: gw(t) + 0.008,
          lambda t: fr(s(t)) + 0.04, lambda t: fr(s(t)) + 0.06, BLEU)
    u0, u1 = filet
    su = lambda t: u0 + (u1 - u0) * t
    bande("lueur_" + nom, a0 + (a1 - a0) * u0, a0 + (a1 - a0) * u1, lambda t: ro(su(t)) + 0.004 / R, lambda t: 0.008 / R,
          lambda t: fr(su(t)) * 0.6, lambda t: fr(su(t)) * 0.6 + 0.008 * min(1, 5 * (1 - t)), CY("lueur_bord"), lisse=False)
    for x in [o] + [b for b in bpy.data.objects if b.name.startswith(("bleu_" + nom, "lueur_" + nom))]: x.location.y += dy
    return o


def pointe(t, k=0.12):   # pointe crochue : le bord extérieur rentre vers l intérieur en fin de lame
    x = max(0.0, (t - 0.8) / 0.2); return 1.0 - k * x * x


# lame A : du haut gauche (150°) par le haut et la droite jusqu à la pointe basse (-118°)
A = lame("lame_a", 150, -116, lambda t: 1.04 - 0.04 * min(1, t / 0.2) - 0.06 * max(0.0, (t - 0.8) / 0.2) ** 2,
         lambda t: 0.46 * min(1, (t / 0.25)) ** 1.6 * min(1, ((1 - t) / 0.2)) ** 0.9, 0.2, (0.08, 0.93), (0.62, 0.995), dy=-0.06)
# lame B : sous le départ de A, par la gauche jusqu à la pointe basse gauche (228°)
B = lame("lame_b", 105, 234, lambda t: 0.98 + 0.16 * max(0.0, (t - 0.6) / 0.4) ** 2,
         lambda t: 0.38 * min(1, (t / 0.15)) ** 1.2 * min(1, ((1 - t) / 0.42)) ** 1.1, 0.18, (0.1, 0.93), (0.45, 0.995))


def cyl(nom, r, h, m, c, axe, seg=40, lisse=True):
    bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=h, location=c)
    o = bpy.context.object; o.name = nom; o.data.materials.append(m)
    if axe == "x": o.rotation_euler = (0, math.radians(90), 0)
    bpy.ops.object.transform_apply(rotation=True)
    for p in o.data.polygons: p.use_smooth = lisse
    return o


def tore(nom, R0, r0, m, c, axe="x"):
    bpy.ops.mesh.primitive_torus_add(major_radius=R0, minor_radius=r0, location=c, major_segments=40, minor_segments=10)
    o = bpy.context.object; o.name = nom; o.data.materials.append(m)
    if axe == "x": o.rotation_euler = (0, math.radians(90), 0)
    bpy.ops.object.transform_apply(rotation=True)
    for p in o.data.polygons: p.use_smooth = True
    return o


# nacelles : cylindre bleu, face de marbre tournée vers la capsule, œil cyan
NX, NZ = 0.52 * R, -0.06 * R
anneau = [A, B] + [o for o in bpy.data.objects if o.name.startswith(("bleu_lame", "lueur_lame"))]
for s, c in ((-1, "g"), (1, "d")):
    x = s * NX
    n = cyl("nacelle_" + c + "_lisse", 0.17, 0.2, BLEU, (x, 0, NZ), "x"); arrondir(n, 0.035, 4)
    f = cyl("face_" + c + "_lisse", 0.145, 0.03, MAR, (x - s * 0.11, 0, NZ), "x"); arrondir(f, 0.01, 3)
    anneau += [n, f, tore("fx_moyeu_anneau_" + c, 0.085, 0.014, CY("fx_moyeu"), (x - s * 0.128, 0, NZ)),
               cyl("fx_moyeu_point_" + c, 0.035, 0.02, CY("fx_moyeu"), (x - s * 0.125, 0, NZ), "x")]
Mt = Matrix.Rotation(math.radians(-TILT), 4, "X")
for o in anneau: o.matrix_world = Mt @ o.matrix_world
for o in anneau:                                   # nacelles tournées de 30° vers la caméra : face de marbre et œil visibles
    for s, c in ((-1, "_g"), (1, "_d")):
        if o.name.startswith(("nacelle", "face", "fx_moyeu")) and c in o.name:
            P = Mt @ Vector((s * NX, 0, NZ))
            o.matrix_world = Matrix.Translation(P) @ Matrix.Rotation(math.radians(s * 30), 4, "Z") @ Matrix.Translation(-P) @ o.matrix_world


def monde(p): return Mt @ Vector(p)


# capsule droite, de 3/4 : axe horizontal tourné de CAP° (l avant, à gauche, vient vers la caméra)
CAP, CL, CW, CH = 25.0, 0.62, 0.3, 0.26
C0 = monde((0, 0, -0.02 * R)); Rc = Matrix.Translation(C0) @ Matrix.Rotation(math.radians(CAP), 4, "Z")
bpy.ops.mesh.primitive_cube_add(size=1); cap = bpy.context.object; cap.name = "capsule_lisse"; cap.scale = (CL, CW, CH)
bpy.ops.object.transform_apply(scale=True); cap.data.materials.append(MAR)
for p in cap.data.polygons: p.use_smooth = True
arrondir(cap, 0.07, 5)
pieces = [cap]
bpy.ops.mesh.primitive_cube_add(size=1, location=(0.04, 0, CH / 2 + 0.012)); pl = bpy.context.object; pl.name = "plaque_lisse"
pl.scale = (0.2, 0.12, 0.03); bpy.ops.object.transform_apply(scale=True); pl.data.materials.append(BLEU); arrondir(pl, 0.008, 2); pieces.append(pl)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0.06, -CW / 2 - 0.002, -0.01)); fe = bpy.context.object; fe.name = "fx_fenetre"
fe.scale = (0.24, 0.01, 0.055); bpy.ops.object.transform_apply(scale=True); fe.data.materials.append(CY("fx_fenetre")); pieces.append(fe)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0.06, -CW / 2 + 0.002, -0.01)); fc = bpy.context.object; fc.name = "cadre_fente"
fc.scale = (0.29, 0.01, 0.1); bpy.ops.object.transform_apply(scale=True); fc.data.materials.append(BLEU); pieces.append(fc)
pieces.append(tore("bague_orbe_lisse", 0.115, 0.03, BLEU, (-CL / 2 - 0.005, 0, 0)))
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.1, location=(-CL / 2 - 0.02, 0, 0), segments=32, ring_count=16)
ob = bpy.context.object; ob.name = "fx_orbe"; ob.data.materials.append(CY("fx_orbe"))
for p in ob.data.polygons: p.use_smooth = True
pieces.append(ob)
pieces.append(tore("fx_bague", 0.06, 0.013, CY("fx_moyeu"), (CL / 2 + 0.004, 0, 0)))
for o in pieces: o.matrix_world = Rc @ o.matrix_world


def rayon(nom, p0, p1):
    d = p1 - p0; o = cyl(nom, 0.013, d.length, CY("fx_rayon"), (0, 0, 0), "z", 10, False)
    o.matrix_world = Matrix.Translation((p0 + p1) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()


oeil = lambda s: monde((s * NX, 0, NZ)) + Matrix.Rotation(math.radians(s * 30), 3, "Z") @ Vector((-s * 0.13, 0, 0))
rayon("fx_rayon_g", oeil(-1), Rc @ Vector((-CL / 2 - 0.1, 0, 0)))
rayon("fx_rayon_d", Rc @ Vector((CL / 2 + 0.01, 0, 0)), oeil(1))
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=1, depth=0.01, location=(0, 0, -1.45)); d = bpy.context.object
d.name = "fx_dessous"; d.scale = (0.45, 0.1, 1); bpy.ops.object.transform_apply(scale=True); d.data.materials.append(CY("fx_dessous"))

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_apply=True, export_yup=True)
print("ok", OUT)
