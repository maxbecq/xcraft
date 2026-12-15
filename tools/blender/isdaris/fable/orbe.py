# blender -b -P orbe.py  →  orbe.glb + rendus/orbe-face.png, orbe-dos.png, orbe-pose1.png, orbe-pose2.png
# Orbe plasma Isdaris (unité), d'après variations-orbe-unite/openai-1.png : sphère d'énergie, deux anneaux de marbre croisés en gyroscope.
# Hiérarchie du glb : float_orbe (vide, au centre de la sphère) > fx_coeur, spin_anneau_1 > fx_cyan_anneau_1, spin_anneau_2 > fx_cyan_anneau_2.
# fx_halo reste au sol, hors du groupe. Chaque anneau est modélisé à plat (axe = son z local) ; son inclinaison est dans la rotation de l'objet.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *

reset()
M = marble_img()
BL = flat("orbe_bleu", (0.04, 0.13, 0.38), 0.4)
CYM = glow("orbe_lueur", (0.25, 0.85, 1.0), 1.8)
ZC, RS, TR, WA, N, CH = 0.9, 0.36, 0.07, 0.15, 32, 0.018  # hauteur du centre, rayon de la sphère, épaisseur et largeur des anneaux, segments, chanfrein
RAS = {1: 0.62, 2: 0.5}  # rayons : l'anneau 2 tient dans l'anneau 1 avec 0,05 de jeu, et tourne librement dedans
link = lambda o: (bpy.context.scene.collection.objects.link(o), o)[1]
flt = link(bpy.data.objects.new("float_orbe", None)); flt.location = (0, 0, ZC)


def obj(name, v, f, mats, mi, uvs, parent):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f)
    for m in mats: me.materials.append(m)
    uv = me.uv_layers.new(name="UVMap")
    for p, i, quv in zip(me.polygons, mi, uvs):
        p.material_index = i
        for li, t in zip(p.loop_indices, quv): uv.data[li].uv = t
    me.update(); o = link(bpy.data.objects.new(name, me)); o.parent = parent; return o


def anneau(k, normale):
    """Anneau à plat dans son plan xy local, section rectangulaire à coins chanfreinés, lissé : extérieur et flancs en marbre,
    chanfreins extérieurs, intérieur et chanfreins intérieurs bleus. Segments cyan dans un objet enfant."""
    RA = RAS[k]; ri, ro, h = RA - TR / 2, RA + TR / 2, WA / 2; cs = lambda i: (math.cos(2 * math.pi * i / N), math.sin(2 * math.pi * i / N))
    sec = [(ro, -h + CH), (ro, h - CH), (ro - CH, h), (ri + CH, h), (ri, h - CH), (ri, -h + CH), (ri + CH, -h), (ro - CH, -h)]  # (rayon, z)
    mat = [0, 1, 0, 1, 1, 1, 0, 1]; S = len(sec); v, f, mi, uvs = [], [], [], []; L = 2 * math.pi * RA / 3  # marbre : une répétition pour 3 unités
    cum = [0.0]
    for q in range(S): cum.append(cum[-1] + math.dist(sec[q], sec[(q + 1) % S]) / 3)
    for i in range(N):
        c, s_ = cs(i); v += [(r * c, r * s_, z) for r, z in sec]
    for i in range(N):
        a, b = S * i, S * ((i + 1) % N); u0, u1 = L * i / N, L * (i + 1) / N
        for q in range(S):
            q1 = (q + 1) % S; f.append([a + q, b + q, b + q1, a + q1]); mi.append(mat[q]); uvs.append([(u0, cum[q]), (u1, cum[q]), (u1, cum[q + 1]), (u0, cum[q + 1])])
    o = obj(f"spin_anneau_{k}", v, f, [M, BL], mi, uvs, flt)
    for p in o.data.polygons: p.use_smooth = True
    o.rotation_mode = "QUATERNION"; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(normale).normalized())
    v, f, uvs = [], [], []; r = ro + 0.004; z0, z1 = -0.02, 0.02  # quatre segments cyan au milieu de la face extérieure. UV : u le long du segment, v en travers.
    for j in range(4):
        for q in range(3):
            n0 = len(v); i0 = j * N / 4 + 1 + q; (c0, s0), (c1, s1) = cs(i0), cs(i0 + 1)
            v += [(r * c0, r * s0, z0), (r * c1, r * s1, z0), (r * c1, r * s1, z1), (r * c0, r * s0, z1)]
            f.append([n0, n0 + 1, n0 + 2, n0 + 3]); uvs.append([(q / 3, 0), ((q + 1) / 3, 0), ((q + 1) / 3, 1), (q / 3, 1)])
    obj(f"fx_cyan_anneau_{k}", v, f, [CYM], [0] * len(f), uvs, o)
    return o


# ---- Sphère d'énergie : UV en longitude et latitude, texture de cellules textures/orbe-coeur.jpg (voir orbe-texture.py) en émission.
# Pour le rendu seulement : centre plus clair que le bord, et une coque de lueur autour, retirée avant l'export.
def coeur_mat():
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]
        t = n.new("ShaderNodeTexImage"); t.name = "image"; t.image = bpy.data.images.load(os.path.join(here, "textures", "orbe-coeur.jpg"))
        lw = n.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.5  # Facing : 0 face à la caméra, 1 au bord
        a = n.new("ShaderNodeMath"); a.operation = "SUBTRACT"; a.inputs[0].default_value = 1.0; L.new(lw.outputs["Facing"], a.inputs[1])
        b_ = n.new("ShaderNodeMath"); b_.operation = "POWER"; b_.inputs[1].default_value = 5.0; L.new(a.outputs[0], b_.inputs[0])
        c = n.new("ShaderNodeMath"); c.operation = "MULTIPLY"; c.inputs[1].default_value = 0.7; L.new(b_.outputs[0], c.inputs[0])
        mx = n.new("ShaderNodeMix"); mx.name = "eclat"; mx.data_type = "RGBA"; mx.inputs[7].default_value = (1, 1, 1, 1)
        L.new(c.outputs[0], mx.inputs[0]); L.new(t.outputs["Color"], mx.inputs[6])  # la texture partout, un éclat blanc au centre
        p.inputs["Base Color"].default_value = (0, 0, 0, 1); L.new(mx.outputs[2], p.inputs["Emission Color"]); p.inputs["Emission Strength"].default_value = 1.25
    return kit._mat("orbe_coeur", b)


import kit, bmesh
def sphere(name, r, mat, us=18, vs=11):
    bm = bmesh.new(); bm.loops.layers.uv.new("UVMap"); bmesh.ops.create_uvsphere(bm, u_segments=us, v_segments=vs, radius=r, calc_uvs=True)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    for p in me.polygons: p.use_smooth = True
    o = link(bpy.data.objects.new(name, me)); o.parent = flt; return o


coeur = sphere("fx_coeur", RS, coeur_mat())
def lueur_mat():
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]; lw = n.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.5
        sub = n.new("ShaderNodeMath"); sub.operation = "SUBTRACT"; sub.inputs[0].default_value = 1.0; L.new(lw.outputs["Facing"], sub.inputs[1])
        pw = n.new("ShaderNodeMath"); pw.operation = "POWER"; pw.inputs[1].default_value = 1.6; L.new(sub.outputs[0], pw.inputs[0])
        m2 = n.new("ShaderNodeMath"); m2.operation = "MULTIPLY"; m2.inputs[1].default_value = 0.38; L.new(pw.outputs[0], m2.inputs[0]); L.new(m2.outputs[0], p.inputs["Alpha"])  # fondu vers le bord
        p.inputs["Base Color"].default_value = (0, 0, 0, 1); p.inputs["Emission Color"].default_value = (0.45, 0.9, 1.0, 1); p.inputs["Emission Strength"].default_value = 1.0
    m = kit._mat("rendu_lueur", b); m.blend_method = "BLEND"; return m


coque = sphere("rendu_lueur", RS * 1.22, lueur_mat(), 24, 14)

# ---- Anneaux : inclinaisons relevées sur la 2D (grand axe à 56° de l'horizontale, ellipse aplatie à 0,35), en X devant la caméra.
EL = math.radians(18); droite, haut, vers_cam = Vector((1, 0, 0)), Vector((0, math.sin(EL), math.cos(EL))), Vector((0, -math.cos(EL), math.sin(EL)))
ph = math.acos(0.35); A = [anneau(k, -math.cos(ph) * vers_cam + math.sin(ph) * (sx * 0.83 * droite + 0.56 * haut)) for k, sx in ((1, 1), (2, -1))]

# ---- Lueur au sol : petit disque cyan, UV sur 0 à 1, hors du groupe en lévitation.
HM = glow("orbe_halo", (0.3, 0.85, 1.0), 0.8); HM.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.25; HM.blend_method = "BLEND"
n = 16; hv = [(0.3 * math.cos(2 * math.pi * i / n), 0.3 * math.sin(2 * math.pi * i / n), 0.01) for i in range(n)] + [(0, 0, 0.01)]
obj("fx_halo", hv, [[i, (i + 1) % n, n] for i in range(n)], [HM], [0] * n,
    [[(0.5 + x / 0.6, 0.5 + y / 0.6) for x, y, _ in (hv[i], hv[(i + 1) % n], hv[n])] for i in range(n)], None)

RES = int(os.environ.get("RES", 1536)); T = (0, 0, ZC - 0.17)
SH = lambda name, az: shot(os.path.join(here, "rendus", f"orbe-{name}.png"), az, T, 2.03, RES, 18, sun=2.4, amb=0.5)
SH("face", 0); SH("dos", 180)
q0 = [o.rotation_quaternion.copy() for o in A]  # deux poses de l'animation proposée : chaque anneau tourne autour d'un de ses diamètres
from mathutils import Quaternion
for name, a1, a2 in (("pose1", 60, -80), ("pose2", 130, -170)):
    A[0].rotation_quaternion = q0[0] @ Quaternion((1, 0, 0), math.radians(a1)); A[1].rotation_quaternion = q0[1] @ Quaternion((0, 1, 0), math.radians(a2)); SH(name, 0)
for o, q in zip(A, q0): o.rotation_quaternion = q
bpy.data.objects.remove(coque)  # la coque de lueur ne sert qu'au rendu
p = MATS["orbe_coeur"].node_tree; b = p.nodes["Principled BSDF"]  # dans le glb : la texture seule, en émission
for l in list(b.inputs["Emission Color"].links): p.links.remove(l)
p.links.new(p.nodes["image"].outputs["Color"], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 1.0
export(os.path.join(here, "orbe.glb"))
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type in ("MESH", "EMPTY"))
print("TRIS", tris, "OBJETS", names)
assert names == ["float_orbe", "fx_coeur", "fx_cyan_anneau_1", "fx_cyan_anneau_2", "fx_halo", "spin_anneau_1", "spin_anneau_2"], names
assert tris < 1500, tris
