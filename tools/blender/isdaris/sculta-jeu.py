# blender -b --factory-startup -P tools/blender/isdaris/sculta-jeu.py -- <type> <brut-sculta.glb> <ancien.glb> <sortie.glb> <dossier-images> [triangles]
# Mise en jeu d'une unité Isdaris taillée dans Sculta (sketches validés du 14/12, branche claude/isdaris-sculta-1412) :
# le glb brut de Sculta (modeles/<nom>-sculta.glb, avant le halo peint de peint.py, qui densifie le maillage) allégé pour le jeu.
# - même taille et même assiette que l'ancien modèle du jeu (<ancien.glb>) : sa plus grande dimension, son point le plus bas ;
# - matériaux renommés pour models.ts (fableLights) : « marbre » (marbre partagé du jeu), « team » (le bleu d'équipe),
#   « <type>_lueur » (traits, fils et pièces lumineuses : couleur de Sculta gardée, respiration des veines),
#   « <type>_halo » (la lueur posée sous l'unité, fx_dessous : disque de lumière additive), « <type>_sombre » ;
# - chaque pièce réduite (Decimate) au prorata de son poids pour tenir dans [triangles] (4000 par défaut), les petites gardées telles quelles ;
# - rendus de contrôle face, profil, trois-quarts dans <dossier-images>.
import bpy, math, os, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import reset, box_uv, bbox_uv, shot

a = sys.argv[sys.argv.index("--") + 1:]
TYPE, BRUT, ANCIEN, SORTIE, IMAGES = a[:5]
BUDGET = int(a[5]) if len(a) > 5 else 4000


def boite(objs):
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])


def importe(path):
    avant = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in avant and o.type == "MESH"]


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


reset()
# L'ancien modèle : sa taille et son assiette, puis il s'en va.
old = importe(ANCIEN)
olo, ohi = boite(old)
os.makedirs(IMAGES, exist_ok=True)
for nom, az in (("face", 0), ("trois-quarts", 45)):  # l'ancien, pour vérifier que le nouveau regarde du même côté
    shot(os.path.join(IMAGES, f"{TYPE}-ancien-{nom}.png"), az, ((olo + ohi) / 2)[:], max(ohi - olo) * 1.25, 600, 20)
for o in list(bpy.data.objects):
    if o.type != "LIGHT" and o.type != "CAMERA": bpy.data.objects.remove(o)

objs = importe(BRUT)
for o in objs:  # transformations appliquées : chaque pièce dans le repère du modèle, ses données à elle (Sculta les partage)
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    if o.data.users > 1: o.data = o.data.copy()
bpy.ops.object.select_all(action="DESELECT")
for o in objs: o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(bpy.data.objects):
    if o.type not in ("MESH", "LIGHT", "CAMERA"): bpy.data.objects.remove(o)

nlo, nhi = boite(objs)
k = max(ohi - olo) / max(nhi - nlo)  # même plus grande dimension que l'ancien
for o in objs:
    o.data.transform(__import__("mathutils").Matrix.Scale(k, 4))
    o.data.update()
nlo, nhi = boite(objs)
cx, cy = (nlo.x + nhi.x) / 2, (nlo.y + nhi.y) / 2
for o in objs:
    o.data.transform(__import__("mathutils").Matrix.Translation((-cx, -cy, olo.z - nlo.z)))
    o.data.update()

# Retouches demandées en jeu : les ailes de l'Observateur courbées vers l'arrière (l'utilisateur, 15/12). Pièces par
# préfixe ; chaque sommet reculé (+y) de recul × t², t allant de 0 à la racine (x0) à 1 au bout (x1), en unités Sculta.
AILES = {"espion": (("bas_", "dos_d", "dos_g", "td", "tg"), 0.06, 0.88, 0.6)}
if TYPE in AILES:
    pre, x0, x1, recul = AILES[TYPE]
    for o in objs:
        if not o.name.startswith(pre): continue
        for v in o.data.vertices:
            t = min(1, max(0, (abs(v.co.x) / k - x0) / (x1 - x0)))
            v.co.y += recul * k * t * t
        o.data.update()
# Et son aileron du dessus courbé vers l'arrière comme un aileron de requin (l'utilisateur, 15/12) : même recul en t², t de
# la racine (z0) à la pointe (z1).
AILERON = {"espion": (("dessus", "dos_h", "ta"), 0.44, 1.39, 0.45)}
if TYPE in AILERON:
    pre, z0, z1, recul = AILERON[TYPE]
    zb = olo.z - nlo.z  # le décalage vertical posé plus haut (unités du jeu)
    for o in objs:
        if not o.name.startswith(pre): continue
        for v in o.data.vertices:
            t = min(1, max(0, ((v.co.z - zb) / k - z0) / (z1 - z0)))
            v.co.y += recul * k * t * t
        o.data.update()


def role(o):
    n = o.data.materials[0].name if o.data.materials else ""
    if o.name.startswith("fx_dessous") or n.startswith("fx_dessous"): return "halo"
    if n.startswith("marbre"): return "marbre"
    if n == "bleu_fonce" or n.startswith("fx_cristal_fonce"): return "sombre"
    if n.startswith("bleu"): return "team"
    return "lueur"  # trait, lueur_*, fx_*


def couleur(m, emission):
    """La couleur de Sculta (base, ou émission pour les lueurs) du matériau importé."""
    p = m.node_tree.nodes.get("Principled BSDF") if m and m.use_nodes else None
    if not p: return (0.35, 0.85, 1.0)
    c = p.inputs["Emission Color" if emission else "Base Color"].default_value
    # sans émission (force nulle), Blender laisse sa couleur d'émission blanche par défaut : la base alors
    if emission and (max(c[:3]) < 0.05 or p.inputs["Emission Strength"].default_value == 0): c = p.inputs["Base Color"].default_value
    return tuple(c[:3])


MATS = {}


def mat(nom, rgb, emit=None, rough=0.45):
    if nom in MATS: return MATS[nom]
    # le jeu lit les noms exacts (marbre, team) : un matériau déjà de ce nom (ancien modèle, source) cède le sien
    if nom in bpy.data.materials: bpy.data.materials[nom].name = nom + "_ancien"
    m = bpy.data.materials.new(nom); m.use_nodes = True; p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1); p.inputs["Roughness"].default_value = rough
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1); p.inputs["Emission Strength"].default_value = 1.1
    assert m.name == nom, m.name
    MATS[nom] = m
    return m


# Allègement : chaque pièce au prorata de son poids, sans descendre sous 60 triangles ni toucher aux pièces de moins de 300.
total = sum(tris(o) for o in objs)
lourdes = sum(tris(o) for o in objs if tris(o) >= 300)
legeres = total - lourdes
r = max(0.02, min(1.0, (BUDGET - legeres) / max(1, lourdes)))
for o in objs:
    n = tris(o)
    if n < 300 or r >= 1: continue
    d = o.modifiers.new("d", "DECIMATE"); d.ratio = max(r, 60 / n); d.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier="d")

# Matériaux du jeu, par rôle ; UV refaites (marbre en projection, halo dans sa boîte).
ROLES = {o.name: role(o) for o in objs}
for o in objs:
    src = o.data.materials[0] if o.data.materials else None
    ro = ROLES[o.name]
    if ro == "marbre":
        m = mat("marbre", (0.86, 0.86, 0.85), rough=0.42); box_uv(o)
    elif ro == "team":
        m = mat("team", couleur(src, False), rough=0.35)
    elif ro == "sombre":
        m = mat(f"{TYPE}_sombre", couleur(src, False), rough=0.5)
    elif ro == "halo":
        c = couleur(src, True); m = mat(f"{TYPE}_halo", c, c); bbox_uv(o)
    else:
        c = couleur(src, True); m = mat(f"{TYPE}_lueur", c, c, 0.3)
    o.data.materials.clear(); o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = ro != "halo" and p.use_smooth

# Une pièce par rôle (moins d'appels de dessin) ; la lueur sous l'unité à part, nommée fx_halo.
par_role = {}
for o in objs: par_role.setdefault(ROLES[o.name], []).append(o)
finals = []
for ro, l in par_role.items():
    bpy.ops.object.select_all(action="DESELECT")
    for o in l: o.select_set(True)
    bpy.context.view_layer.objects.active = l[0]
    if len(l) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = "fx_halo" if ro == "halo" else f"{TYPE}_{ro}"
    finals.append(o)

n = sum(tris(o) for o in finals)
lo, hi = boite(finals)
print(f"JEU {TYPE}: {total} -> {n} triangles ; boite {tuple(round(x, 3) for x in lo)} {tuple(round(x, 3) for x in hi)} ; ancien {tuple(round(x, 3) for x in olo)} {tuple(round(x, 3) for x in ohi)}")
os.makedirs(os.path.dirname(SORTIE), exist_ok=True)
bpy.ops.object.select_all(action="DESELECT")
for o in finals: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=SORTIE, export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_attributes=True)

# Contrôle : face (façade -y), profil, trois-quarts, à la même échelle pour tous.
os.makedirs(IMAGES, exist_ok=True)
T = ((lo + hi) / 2)[:]
S = max(hi - lo) * 1.25
for nom, az in (("face", 0), ("profil", 90), ("trois-quarts", 45)):
    shot(os.path.join(IMAGES, f"{TYPE}-{nom}.png"), az, T, S, 900, 20)
