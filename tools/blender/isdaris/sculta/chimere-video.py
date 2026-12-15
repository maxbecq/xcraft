# blender -b --factory-startup -P chimere-video.py -- <dossier-images> [res_x] [samples] [images "a,b,c" pour un essai]
# Vidéo de contrôle de la Chimère (Sculta), caméra fixe : aller-retour, longue marche de face, longue marche de 3/4,
# attaques (faisceau peint « Thresh », tools/blender/faisceau.py, à la place du rayon fin du jeu), sort Téléportation
# (colonne de lumière au départ et à l'arrivée, éclair à l'arrivée : effects.ts, world.teleports).
import bpy, sys, math, os
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
OUT = a[0]; RX = int(a[1]) if len(a) > 1 else 1280; SPP = int(a[2]) if len(a) > 2 else 16
ESSAI = [int(x) for x in a[3].split(",")] if len(a) > 3 else None
SC = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.open_mainfile(filepath=os.path.join(SC, "modeles", "chimere.blend"))
sc = bpy.context.scene; FPS = 24
bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"; sc.render.fps = FPS
for o in list(bpy.data.objects):
    if o.type in ("CAMERA", "LIGHT"): bpy.data.objects.remove(o)

# --- unité : un parent qui porte tout le modèle
U = bpy.data.objects.new("unite", None); sc.collection.objects.link(U)
for o in list(bpy.data.objects):
    if o is not U and o.parent is None: o.parent = U
H = 1.6                                   # hauteur de vol

def mat_em(nom, rgb, force):
    m = bpy.data.materials.new(nom); m.use_nodes = True; nt = m.node_tree; n = nt.nodes
    for x in list(n):
        if x.type != "OUTPUT_MATERIAL": n.remove(x)
    tr = n.new("ShaderNodeBsdfTransparent"); em = n.new("ShaderNodeEmission"); mx = n.new("ShaderNodeMixShader")
    em.inputs[0].default_value = (*rgb, 1); em.inputs[1].default_value = force
    nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], n["Material Output"].inputs[0])
    return m, mx.inputs[0]                 # facteur 0 = invisible, 1 = plein

def cle(sock, f, v):
    sock.default_value = v; sock.keyframe_insert("default_value", frame=f)

def visible(o, f0, f1):
    """Rendu seulement de f0 à f1 : un effet éteint ne laisse aucune trace."""
    for f, v in ((1, True), (f0, False), (f1 + 1, True)):
        o.hide_render = v; o.keyframe_insert("hide_render", frame=f)

# --- sol, cible, lumière, caméra
bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 0, 0)); sol = bpy.context.object
ms = bpy.data.materials.new("sol"); ms.use_nodes = True; p = ms.node_tree.nodes["Principled BSDF"]
ck = ms.node_tree.nodes.new("ShaderNodeTexChecker"); ck.inputs["Scale"].default_value = 30
ck.inputs["Color1"].default_value = (0.62, 0.62, 0.63, 1); ck.inputs["Color2"].default_value = (0.58, 0.58, 0.59, 1)
ms.node_tree.links.new(ck.outputs[0], p.inputs["Base Color"]); p.inputs["Roughness"].default_value = 0.9
sol.data.materials.append(ms)
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (0.85, 0.87, 0.9, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 0.6
s = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sc.collection.objects.link(s)
s.data.energy = 2.6; s.data.angle = math.radians(20); s.rotation_euler = (math.radians(40), 0, math.radians(-35))
CIBLE = Vector((2.6, 0.4, 0))
bpy.ops.mesh.primitive_cylinder_add(radius=0.35, depth=1.4, location=(CIBLE.x, CIBLE.y, 0.7)); cb = bpy.context.object
mc = bpy.data.materials.new("cible"); mc.use_nodes = True; mc.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.45, 0.12, 0.1, 1)
cb.data.materials.append(mc); cb.hide_render = True; cb.keyframe_insert("hide_render", frame=1)
CIBLE_H = Vector((CIBLE.x, CIBLE.y, 1.1))
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 50; AZ, EL, DIST = math.radians(20), math.radians(38), 15.0
vise = Vector((0, 1.0, 0.8)); d = Vector((math.cos(EL) * math.sin(AZ), -math.cos(EL) * math.cos(AZ), math.sin(EL)))
cam.location = vise + d * DIST; cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
EC = Vector((math.cos(AZ), math.sin(AZ), 0))                    # droite de l'écran
VERS = Vector((-d.x, -d.y, 0)).normalized()                      # vers le fond de l'image

# --- trajectoire : position et cap à chaque image
def doux(t): return t * t * (3 - 2 * t)
PLANS = []                                # (début, fin, fonction t -> (pos, cap))
def ligne(A, B):
    A, B = Vector(A), Vector(B); v = B - A
    return lambda t: (A.lerp(B, doux(t)), math.atan2(v.y, v.x))
def aller_retour(A, B):
    A, B = Vector(A), Vector(B); v = B - A
    def f(t):
        if t < 0.42: return A.lerp(B, doux(t / 0.42)), math.atan2(v.y, v.x)
        if t < 0.58:                                          # demi-tour sur place, en douceur
            k = doux((t - 0.42) / 0.16); return B, math.atan2(v.y, v.x) + math.pi * k
        return B.lerp(A, doux((t - 0.58) / 0.42)), math.atan2(-v.y, -v.x)
    return f
s0 = 0.0
def plan(duree, f):
    global s0; PLANS.append((s0, s0 + duree, f)); s0 += duree
L = 3.4
plan(8.0, aller_retour(-EC * L, EC * L))                                       # aller-retour, en travers de l'image
plan(7.0, ligne(VERS * 4.2, -VERS * 2.0))                                      # longue marche de face (vers la caméra)
D34 = (-VERS + EC).normalized()
plan(7.0, ligne(-D34 * 4.5 + Vector((0, 0.8, 0)), D34 * 3.0 + Vector((0, 0.8, 0))))   # longue marche de 3/4
P_ATT = Vector((-2.2, 0.4, 0)); v_att = CIBLE - P_ATT
plan(6.0, lambda t: (P_ATT, math.atan2(v_att.y, v_att.x)))                     # attaques sur la cible
TA, TB = Vector((-2.6, -0.3, 0)), Vector((2.4, 2.2, 0))
plan(5.0, lambda t: ((TA if t < 0.5 else TB), math.atan2(TB.y - TA.y, TB.x - TA.x)))   # Téléportation
N = int(s0 * FPS); sc.frame_start, sc.frame_end = 1, N

def etat(f):
    t = (f - 1) / FPS
    for i, (a0, a1, fn) in enumerate(PLANS):
        if t < a1 or i == len(PLANS) - 1: return i, fn(min(1.0, (t - a0) / (a1 - a0))), t - a0
for f in range(1, N + 1):
    i, (pos, cap), tl = etat(f)
    U.location = (pos.x, pos.y, H + 0.06 * math.sin(f / FPS * 2.4)); U.rotation_euler = (0, 0, cap + math.pi / 2)
    U.keyframe_insert("location", frame=f); U.keyframe_insert("rotation_euler", frame=f)

def image(t): return int(round(t * FPS)) + 1
# cible visible pendant les attaques seulement
a0, a1, _ = PLANS[3]
for f, v in ((image(a0) - 1, True), (image(a0), False), (image(a1), True)):
    cb.hide_render = v; cb.keyframe_insert("hide_render", frame=f)

# --- attaques : faisceau peint « Thresh » (tools/blender/faisceau.py, retour du 14/12) : large et clair à la bouche, effilé
# jusqu'à la cible, tenu 0,45 s puis éteint en 0,2 s ; ellipse d'impact au sol qui tourne ; quelques grains à l'impact
sys.path.insert(0, os.path.join(SC, "..", ".."))
import faisceau
yaw = math.atan2(v_att.y, v_att.x) + math.pi / 2
bouche = Vector((P_ATT.x, P_ATT.y, H)) + Vector((0.55 * math.sin(yaw), -0.55 * math.cos(yaw), 0))
import random; random.seed(3)
TIENT, ETEINT = int(0.45 * FPS), int(0.2 * FPS)
for k in range(4):
    f0 = image(a0 + 0.6 + 1.4 * k); f1 = f0 + TIENT + ETEINT
    for o in faisceau.faisceau(f"tir_{k}", bouche, CIBLE_H, r0=0.16) + [faisceau.impact(f"impact_{k}", (CIBLE.x, CIBLE.y, 0.0), r=0.6)]:
        v = faisceau.visibilite(o)
        cle(v, 1, 0.0); cle(v, f0 - 1, 0.0); cle(v, f0 + 2, 1.0); cle(v, f0 + TIENT, 1.0); cle(v, f1, 0.0); visible(o, f0, f1)
        if o.name.startswith("impact"):
            o.rotation_euler.z = 0; o.keyframe_insert("rotation_euler", frame=f0); o.rotation_euler.z = 2.0; o.keyframe_insert("rotation_euler", frame=f1)
    for j in range(8):
        bpy.ops.mesh.primitive_ico_sphere_add(radius=0.022, subdivisions=1, location=CIBLE_H); e = bpy.context.object
        m, fac = mat_em(f"etincelle_{k}_{j}", (0.3, 0.9, 1.0) if j % 2 else (1, 1, 1), 18.0); e.data.materials.append(m)
        dv = Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(0.3, 1.2))).normalized() * 0.8
        e.location = CIBLE_H; e.keyframe_insert("location", frame=f0)
        e.location = CIBLE_H + dv; e.keyframe_insert("location", frame=f0 + 8)
        cle(fac, 1, 0.0); cle(fac, f0 - 1, 0.0); cle(fac, f0, 1.0); cle(fac, f0 + 8, 0.0); visible(e, f0, f0 + 8)

# --- Téléportation : colonne douce aux deux points pendant la canalisation, l'unité s'efface, éclair et colonne vive à l'arrivée
t0, t1, _ = PLANS[4]; fA = image(t0 + 1.0); fM = image(t0 + 2.5); fB = image(t0 + 2.5)
def colonne(nom, P):
    bpy.ops.mesh.primitive_cylinder_add(radius=0.9, depth=7, vertices=32, end_fill_type="NOTHING", location=(P.x, P.y, 3.5)); o = bpy.context.object; o.name = nom
    m = bpy.data.materials.new(nom); m.use_nodes = True; nt = m.node_tree; n = nt.nodes
    for x in list(n):
        if x.type != "OUTPUT_MATERIAL": n.remove(x)
    tc = n.new("ShaderNodeTexCoord"); sep = n.new("ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    fond = n.new("ShaderNodeMath"); fond.operation = "POWER"; fond.inputs[1].default_value = 1.5
    inv = n.new("ShaderNodeMath"); inv.operation = "SUBTRACT"; inv.inputs[0].default_value = 1.0
    nt.links.new(sep.outputs["Z"], inv.inputs[1]); nt.links.new(inv.outputs[0], fond.inputs[0])
    g = n.new("ShaderNodeMath"); g.operation = "MULTIPLY"; nt.links.new(fond.outputs[0], g.inputs[0])
    tr = n.new("ShaderNodeBsdfTransparent"); em = n.new("ShaderNodeEmission"); em.inputs[0].default_value = (0.3, 0.85, 1.0, 1); em.inputs[1].default_value = 3.0
    mx = n.new("ShaderNodeMixShader"); nt.links.new(g.outputs[0], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], n["Material Output"].inputs[0]); o.data.materials.append(m)
    return g.inputs[1]
ca, cb2 = colonne("colonne_depart", TA), colonne("colonne_arrivee", TB)
visible(bpy.data.objects["colonne_depart"], fA, fM + 4); visible(bpy.data.objects["colonne_arrivee"], fA, fB + 14)
for c in (ca, cb2): cle(c, 1, 0.0); cle(c, fA - 1, 0.0); cle(c, fA + 6, 0.18); cle(c, fM - 2, 0.25)
cle(ca, fM + 4, 0.0); cle(cb2, fB, 0.7); cle(cb2, fB + 14, 0.0)
bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, location=(TB.x, TB.y, H)); fl = bpy.context.object
m, ffl = mat_em("eclair", (0.4, 0.9, 1.0), 4.0); fl.data.materials.append(m)
cle(ffl, 1, 0.0); cle(ffl, fB - 1, 0.0); cle(ffl, fB, 0.22); cle(ffl, fB + 5, 0.0); visible(fl, fB, fB + 5)
U.scale = (1, 1, 1); U.keyframe_insert("scale", frame=fM - 4)
U.scale = (0.05, 0.05, 0.05); U.keyframe_insert("scale", frame=fM - 1)
U.keyframe_insert("scale", frame=fB); U.scale = (1, 1, 1); U.keyframe_insert("scale", frame=fB + 4)

# --- rendu
# transparent_max_bounces 8 par défaut : le faisceau (4 cônes, 8 faces) sortait noir en s'éteignant
sc.render.engine = "CYCLES"; sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.transparent_max_bounces = 64; sc.cycles.device = "GPU"
try:
    pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = "METAL"; pr.get_devices()
    for dv in pr.devices: dv.use = True
except Exception: sc.cycles.device = "CPU"
sc.render.resolution_x, sc.render.resolution_y = RX, RX * 9 // 16; sc.view_settings.view_transform = "Standard"
sc.render.image_settings.file_format = "PNG"; os.makedirs(OUT, exist_ok=True)
if ESSAI:
    for f in ESSAI: sc.frame_set(f); sc.render.filepath = os.path.join(OUT, f"e{f:04d}.png"); bpy.ops.render.render(write_still=True)
else:
    sc.render.filepath = os.path.join(OUT, "i"); bpy.ops.render.render(animation=True)
print("ok", N)
