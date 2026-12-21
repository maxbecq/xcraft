# blender -b -P portetemporelle.py  →  portetemporelle.glb + rendus/portetemporelle-*.png
# Porte temporelle Isdaris (point 415, piste 3 retenue le 21/12 : « faille en amande, fragments en orbite ») : une faille en amande
# dressée, en lévitation, cerclée de marbre à pointes haute et basse, panneaux bleus d'équipe sur les flancs, liseré cyan au bord
# intérieur, un tourbillon bleu étoilé dedans (textures/porte-faille.jpg, tiré de public/textures/vortex-flux.jpg) ; trois éclats
# de marbre en orbite autour. Plan de la faille tourné vers la caméra du jeu (azimut 45°).
# Objets : float_porte (cadre, panneaux, liseré, faille : monte et descend), spin_orbite (éclats : tournent autour de la verticale), fx_halo (au sol).
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
from kit import *
from kit import _mat
from mathutils import Matrix

reset()
M = marble_img("marbre-v3.jpg")
BL = flat("porte_bleu", (0.03, 0.1, 0.55), 0.35)
CY = glow("porte_lueur", (0.3, 0.85, 1.0), 0.8)  # 21/12 : moins de bave sur le bleu en jeu (bloom)


def faille_mat():
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]
        t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(here, "textures", "porte-faille.jpg"))
        p.inputs["Base Color"].default_value = (0.01, 0.02, 0.06, 1); p.inputs["Roughness"].default_value = 0.6
        L.new(t.outputs["Color"], p.inputs["Emission Color"]); p.inputs["Emission Strength"].default_value = 0.8
    return _mat("porte_faille", b)


FA = faille_mat()
HAL = glow("porte_halo", (0.3, 0.8, 1.0), 0.9); HAL.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = 0.35; HAL.blend_method = "BLEND"

H, W, D = 2.2, 0.95, 0.26       # faille : hauteur, largeur, épaisseur du cadre
ZC = 0.4 + H / 2 + 0.42          # centre : la pointe basse du cadre à 0.4 du sol
N = 72


def amande(w, h, k=1.0, dz=0.0):
    """Contour fermé en amande (x, z) : demi-largeur w au milieu, demi-hauteur h, pointes en haut et en bas."""
    pts = []
    for i in range(N):
        s = 2 * math.pi * i / N; u = -math.cos(s)
        pts.append(((1 if s < math.pi else -1) * w * (1 - u * u) ** k, ZC + dz + u * h))
    return pts


def dalle(nom, A, B, y0, y1, mat, ferme=True, bevel=0.0):
    """Solide entre deux contours A (intérieur) et B (extérieur) du plan xz, de y0 à y1. Ouvert : extrémités bouchées."""
    n = len(A); rings = [[(a[0], y0, a[1]) for a in A], [(b[0], y0, b[1]) for b in B], [(b[0], y1, b[1]) for b in B], [(a[0], y1, a[1]) for a in A]]
    vs = [v for r in rings for v in r]; fs = []
    m = n if ferme else n - 1
    for r in range(4):
        r2 = (r + 1) % 4
        for i in range(m):
            j = (i + 1) % n; fs.append([r * n + i, r * n + j, r2 * n + j, r2 * n + i])
    if not ferme: fs += [[0, n, 2 * n, 3 * n], [n - 1, 2 * n - 1, 3 * n - 1, 4 * n - 1]]
    return mesh(nom, vs, fs, mat, bevel)


IN = amande(W / 2, H / 2)
OUT = amande(W / 2 + 0.19, H / 2 + 0.42, 0.95)
porte = [dalle("cadre", IN, OUT, -D / 2, D / 2, M, bevel=0.015)]
# liseré cyan au bord intérieur, devant et derrière
LIS = amande(W / 2 + 0.035, H / 2 + 0.05)
for s in (-1, 1):
    porte.append(dalle("liseré", IN, LIS, s * (D / 2 - 0.002), s * (D / 2 + 0.008), CY))
# panneaux bleus sur les flancs (le milieu de chaque côté), devant et derrière
idx = [i for i in range(N) if abs(math.cos(2 * math.pi * i / N)) < 0.62]
for side in (lambda i: i < N // 2, lambda i: i >= N // 2):
    ii = [i for i in idx if side(i)]
    lerp = lambda a, b, t: (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    A = [lerp(IN[i], OUT[i], 0.38) for i in ii]; B = [lerp(IN[i], OUT[i], 0.86) for i in ii]
    for s in (-1, 1):
        porte.append(dalle("panneau", A, B, s * (D / 2 - 0.002), s * (D / 2 + 0.01), BL, ferme=False))
        # pas de fil cyan au bord extérieur du panneau : trop fin en jeu, il crénelait le bord du bleu (21/12)
for o in porte: box_uv(o, 1.5)  # avant d'ajouter la faille, qui garde ses UV
# la faille : deux faces en amande, devant et derrière, UV centrés sur le tourbillon
for s in (-1, 1):
    vs = [(x, s * 0.015, z) for x, z in IN] + [(0, s * 0.015, ZC)]
    me = bpy.data.meshes.new("faille"); me.from_pydata(vs, [], [[i, (i + 1) % N, N] if s < 0 else [(i + 1) % N, i, N] for i in range(N)])
    uv = me.uv_layers.new(name="UVMap")
    for l in me.loops:
        c = me.vertices[l.vertex_index].co; uv.data[l.index].uv = (0.5 + c.x / 1.5, 0.5 + (c.z - ZC) / 2.6)
    me.materials.append(FA); o = bpy.data.objects.new("faille", me); bpy.context.scene.collection.objects.link(o); porte.append(o)
fp = group("float_porte", porte)


def eclat(L, w, t):
    """Éclat de marbre : bipyramide allongée sur z, taille décalée vers le haut ; bande bleue et fil cyan sur sa face -y."""
    zt = 0.12 * L
    ring = [(w / 2, 0, zt), (0, t / 2, zt), (-w / 2, 0, zt), (0, -t / 2, zt)]
    vs = [(0, 0, L / 2), (0, 0, -L / 2)] + ring
    fs = [[0, 2 + i, 2 + (i + 1) % 4] for i in range(4)] + [[1, 2 + (i + 1) % 4, 2 + i] for i in range(4)]
    out = [mesh("eclat", vs, fs, M, 0.01)]
    k = 0.72  # bande bleue : la même forme, plus petite, qui sort sur la face -y
    vb = [(0, -t * 0.12, L * k / 2), (0, -t * 0.12, -L * k / 2)] + [(x * k, y * k - t * 0.12 - (0.012 if y < 0 else 0), z * k) for x, y, z in ring]
    out.append(mesh("eclat_bleu", vb, fs, BL, 0))
    vc = [(0, -t * 0.2, L * 0.36), (0, -t * 0.2, -L * 0.36)] + [(x * 0.18, y * 0.75 - t * 0.2 - (0.02 if y < 0 else 0), z * 0.75) for x, y, z in ring]
    out.append(mesh("eclat_fil", vc, fs, CY, 0))
    return out


R = 1.18
eclats, parts = [], []
for ang, z, L, tilt in ((-16, ZC + 0.8, 1.1, -28), (192, ZC + 0.05, 0.9, 24), (18, ZC - 0.85, 0.85, 38)):
    a = math.radians(ang)
    Mx = Matrix.Translation((R * math.cos(a), R * math.sin(a), z)) @ Matrix.Rotation(math.radians(tilt), 4, "Y")
    une = eclat(L, 0.4, 0.2)
    for o in une:
        o.data.transform(Mx); eclats.append(o)
    parts.append(une)
# ORBITE=fixe (essai demandé le 21/12) : chaque éclat est son propre nœud orbite_N, porté autour de la verticale sans tourner sur
# lui-même (render/life.ts), sa face bleue toujours vers le spectateur ; sinon tous ensemble dans spin_orbite, qui tourne
FIXE = os.environ.get("ORBITE") == "fixe"
if FIXE: orbite = [group(f"orbite_{i + 1}", une) for i, une in enumerate(parts)]
else: orbite = [group("spin_orbite", eclats)]
for o in orbite: box_uv(o, 1.5)
so = orbite[0]
halo = disque("fx_halo", 0.85, 0.01, HAL, 32)

# le plan de la faille face à la caméra du jeu (azimut 45°) ; l'orbite des éclats tourne avec
for o in (fp, *orbite):
    o.data.transform(Matrix.Rotation(math.radians(45), 4, "Z"))

RES = int(os.environ.get("RES", 1536)); T = (0, 0, 1.85)
os.makedirs(os.path.join(here, "rendus"), exist_ok=True)
shot(os.path.join(here, "rendus", "portetemporelle-34.png"), 45, T, 4.2, RES, 30, sun=2.4, amb=0.45)
shot(os.path.join(here, "rendus", "portetemporelle-profil.png"), 135, T, 4.2, RES, 20, sun=2.4, amb=0.45)
if not FIXE:
    so.rotation_euler = (0, 0, math.radians(60))  # une pose : les éclats ont tourné
    shot(os.path.join(here, "rendus", "portetemporelle-pose.png"), 45, T, 4.2, RES, 30, sun=2.4, amb=0.45)
    so.rotation_euler = (0, 0, 0)
export(os.path.join(here, "portetemporelle.glb"))
tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
print("TRIS", tris, "OBJETS", names)
assert names == ["float_porte", "fx_halo"] + (["orbite_1", "orbite_2", "orbite_3"] if FIXE else ["spin_orbite"]), names
assert tris < 4000, tris
