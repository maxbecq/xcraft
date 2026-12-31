# blender -b --factory-startup -P nanoext-texture.py, puis blender -b -P nanoext.py  →  nanoext.glb (les trois ext_* seuls) + rendus/nanoext-*.png
# Tout est dans ce dossier : kit.py, textures/marbre-v2.jpg, textures/nanoext-coupe-dessus.png. VUES=baie,face… choisit les rendus ; RES leur taille.
# FABLE=<dossier blender-fable> ajoute le bâtiment aux rendus.
# Extensions du Psycho-assembleur, v3 (annotations du 12/12 sur la 3D v2) : « la technique de la peinture ». Les traits cyan ne sont plus des
# bandes de matière lumineuse : ils sont peints, fins, avec leur halo sur le marbre (atlas textures/nanoext-peint.png et sa lumière
# nanoext-peint-lueur.png, voir nanoext-texture.py). La Balise reprend la forme de la planche 2D (piste-C-v3-alignee.png) : dalle basse,
# petit pied carré, coupe large à bassin, cristal carré. Le bâtiment v6 (psychoassembleur.glb) n'est chargé que pour les rendus.
# Modèles du jeu : gltf-transform webp, puis node tools/meshy/modules.mjs <nanoext-webp.glb> public/models, puis prune et meshopt.
import os, sys, math
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
import kit
from kit import *

reset()
# Le bâtiment (psychoassembleur.glb, sorti de psychoassembleur.py) ne sert qu'aux rendus : sans lui, les extensions sortent seules.
corps = os.path.join(os.environ.get("FABLE", here), "psychoassembleur.glb")
if os.path.exists(corps):
    bpy.ops.import_scene.gltf(filepath=corps)
    for m in bpy.data.materials: m.name = "v6_" + m.name   # sinon le marbre des extensions s'exporte en « marbre.001 » et le jeu ne le reconnaît pas

M = marble_img("marbre-v2.jpg")
JOINT = flat("assembleur_joint", (0.5, 0.53, 0.58), 0.6)
tex = lambda f: bpy.data.images.load(os.path.join(here, "textures", f))
def _peint(nt):
    n, L = nt.nodes, nt.links; p = n["Principled BSDF"]; p.inputs["Roughness"].default_value = 0.45
    t = n.new("ShaderNodeTexImage"); t.image = tex("nanoext-peint.png"); L.new(t.outputs["Color"], p.inputs["Base Color"])
    e = n.new("ShaderNodeTexImage"); e.image = tex("nanoext-peint-lueur.png"); L.new(e.outputs["Color"], p.inputs["Emission Color"]); p.inputs["Emission Strength"].default_value = 1.0
P = kit._mat("assembleur_ext_peint", _peint); P.use_backface_culling = False
CASES = {"coupe": (0, 0, 512, 512), "baie": (512, 0, 512, 444), "totem": (0, 512, 284, 512), "tunnel": (288, 512, 512, 168), "cristal": (288, 688, 64, 256), "fond": (360, 688, 32, 32),
         "sol": (512, 448, 512, 60), "toit": (800, 512, 224, 512)}   # comme nanoext-texture.py
def cuv(case, u, v):
    x0, y0, w, h = CASES[case]; return ((x0 + 2 + u * (w - 4)) / 1024, 1 - (y0 + 2 + (1 - v) * (h - 4)) / 1024)
def peint(name, verts, polys, uvs, lisse=False):
    """Surface peinte : un uv d'atlas par sommet."""
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], polys); uv = me.uv_layers.new(name="UVMap")
    for l in me.loops: uv.data[l.index].uv = uvs[l.vertex_index]
    for p in me.polygons: p.use_smooth = lisse
    me.materials.append(P); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def marbre(obs, lisse=False):
    """Pièces de marbre : modificateurs appliqués, UV en projection simple à l'échelle du bâtiment."""
    for o in obs:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        if o.data.materials[0] == M: box_uv(o, 1.5)
        else: bbox_uv(o)
        for p in o.data.polygons: p.use_smooth = lisse
    return obs

T = 2.24   # une case du jeu (modèle en ligne v6 : échelle 0,4476)
G0, G1 = -2.865, 3.837   # bords de l'emprise de 3 cases en x ; en y : -G1 et -G0
def dalle(nom, x0, x1, y0, y1):
    cx, cy_, w, d = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
    return [prism(nom, rect(cx, cy_, w, d, 0.12), 0, 0.44, M, 0), loft(nom + "_ch", rect(cx, cy_, w, d, 0.12), 0.44, rect(cx, cy_, w - 0.12, d - 0.12, 0.1), 0.5, M, 0)]

# ---- Assembleur inférieur : la baie de la planche 2D (piste-C-v3-alignee.png, mesurée le 12/12) : large et basse, pans coupés courts, grand
# dessus plat à deux rangées de dalles (une rainure en long, deux joints en travers, peints). Creusée ; le cadre porte un trait fin et son halo.
HW, TW, WH, HH, JOINTS = 1.42, 0.97, 1.3, 2.0, (2.5, 3.5)   # demi-largeur, demi-largeur du dessus, haut des murs, hauteur ; comme nanoext-texture.py
AX, AY0, AY1 = G0 + 0.72, -G1 - 2 * T, -3.15   # la dalle (3 de large) reste dans la case du module
AV = AY0 + 1.5   # devant de la dalle : la baie de la planche est plus courte que les 2 cases du module, 1,5 reste libre devant
YB0, YB1, PROF = AV + 0.45, -2.3, 1.4
def vo(k, z0=0.5): return [(AX - HW * k, z0), (AX + HW * k, z0), (AX + HW * k, 0.5 + WH * k), (AX + TW * k, 0.5 + HH * k), (AX - TW * k, 0.5 + HH * k), (AX - HW * k, 0.5 + WH * k)]
baie = xz_prism("baie", vo(1), YB0, YB1, M, 0.04); gab = xz_prism("gab", vo(0.65, 0.45), YB0 - 0.2, YB0 + PROF, M, 0)
m = baie.modifiers.new("creux", "BOOLEAN"); m.operation = "DIFFERENCE"; m.solver = "EXACT"; m.object = gab
asm = marbre(dalle("dalle_assembleur", AX - 1.5, AX + 1.5, AV + 0.08, AY1) + [baie])
bpy.data.objects.remove(gab)
O, I = vo(0.97), vo(0.65); fu = lambda x, z: cuv("baie", (x - AX + HW) / (2 * HW), (z - 0.5) / (2 * HW * 444 / 512)); yf = YB0 - 0.003
asm.append(peint("baie_face", [(x, yf, z) for x, z in O + I], [[i, i + 1, 7 + i, 6 + i] for i in range(1, 5)] + [[5, 0, 6, 11]], [fu(x, z) for x, z in O + I]))
I = vo(0.645, 0.503); tour = [math.dist(I[i], I[(i + 1) % 6]) for i in range(6)]; cum = [sum(tour[:i]) / sum(tour) for i in range(7)]
v, f, uv = [], [], []
for i in range(6):   # un quad par pan : sol, mur droit, pan, voûte, pan, mur gauche ; l'entrée en haut de la case
    a, b = I[i], I[(i + 1) % 6]; n = len(v)
    v += [(a[0], YB0 + 0.002, a[1]), (b[0], YB0 + 0.002, b[1]), (b[0], YB0 + PROF - 0.002, b[1]), (a[0], YB0 + PROF - 0.002, a[1])]
    uv += [cuv("tunnel", cum[i], 1), cuv("tunnel", cum[i + 1], 1), cuv("tunnel", cum[i + 1], 0), cuv("tunnel", cum[i], 0)]; f.append([n, n + 1, n + 2, n + 3])
n = len(v); v += [(x, YB0 + PROF - 0.004, z) for x, z in I]; uv += [cuv("fond", 0.5, 0.5)] * 6; f.append(list(range(n, n + 6)))
asm.append(peint("baie_dedans", v, f, uv))
asm.append(peint("baie_sol", [(AX - HW, YB0 - 0.24, 0.503), (AX + HW, YB0 - 0.24, 0.503), (AX + HW, YB0, 0.503), (AX - HW, YB0, 0.503)], [[0, 1, 2, 3]],
                 [cuv("sol", 0, 0), cuv("sol", 1, 0), cuv("sol", 1, 1), cuv("sol", 0, 1)]))
zt, xt = 0.5 + HH + 0.003, TW - 0.02
asm.append(peint("baie_toit", [(AX - xt, YB0 + 0.02, zt), (AX, YB0 + 0.02, zt), (AX + xt, YB0 + 0.02, zt), (AX + xt, YB1, zt), (AX, YB1, zt), (AX - xt, YB1, zt)], [[0, 1, 4, 5], [1, 2, 3, 4]],
                 [cuv("toit", 1, 0), cuv("toit", 0, 0), cuv("toit", 1, 0), cuv("toit", 1, 1), cuv("toit", 0, 1), cuv("toit", 1, 1)]))   # la case couvre une moitié, en miroir
group("ext_assembleur", asm)

# ---- Balise, d'après la planche : dalle d'une case au niveau du socle, petit pied carré, col court, coupe large (elle déborde de la dalle)
# à rebord plat et bassin, un anneau de lumière fin sur le rebord, un flux dans le bassin (peints), un cristal carré sur son moyeu.
BX, BY = G1 + T / 2 + float(os.environ.get("BDX", 0)) * T, -G0 - T / 2 + float(os.environ.get("BDY", 0)) * T
RC, ZR, ZB = 1.58, 2.25, 2.07   # rayon de la coupe, dessus du rebord, fond du bassin
o = lambda r, n=32: ngon(BX, BY, r, n)
bal = marbre(dalle("dalle_balise", BX - T / 2 - 0.69, BX + T / 2 - 0.04, BY - T / 2 + 0.04, BY + T / 2 - 0.04) + [box("balise_pied", BX, BY, 0.5, 1.34, 1.34, 0.26, M, 0.03)])
bal += marbre([loft("balise_col", o(0.52, 16), 0.76, o(0.42, 16), 1.2, M, 0), loft("balise_coupe", o(0.42), 1.2, o(1.2), 1.58, M, 0, cap_top=False),
               loft("balise_coupe_2", o(1.2), 1.58, o(RC), 1.9, M, 0, cap_top=False), loft("balise_bord", o(RC), 1.9, o(RC), ZR, M, 0, cap_top=False)], lisse=True)
bal += marbre([prism("balise_moyeu", o(0.43, 16), ZB, ZB + 0.1, M, 0.02)])
N = 32; v, uv, f = [], [], []
for r, z, rt in ((RC, ZR, 0.985), (1.10, ZR, 0.70), (1.08, ZB, 0.665)):   # rebord, bord du bassin, fond : rayon, hauteur, rayon dans la peinture
    for i in range(N):
        a = 2 * math.pi * i / N; v.append((BX + r * math.cos(a), BY + r * math.sin(a), z)); uv.append(cuv("coupe", 0.5 + 0.5 * rt * math.cos(a), 0.5 + 0.5 * rt * math.sin(a)))
v.append((BX, BY, ZB)); uv.append(cuv("coupe", 0.5, 0.5))
for k in range(2): f += [[k * N + i, k * N + (i + 1) % N, (k + 1) * N + (i + 1) % N, (k + 1) * N + i] for i in range(N)]
f += [[2 * N + i, 2 * N + (i + 1) % N, 3 * N] for i in range(N)]
bal.append(peint("balise_dessus", v, f, uv, lisse=False))
s, z0, z1, z2 = 0.2, ZB + 0.1, 3.3, 3.58; c4 = [(BX - s, BY - s), (BX + s, BY - s), (BX + s, BY + s), (BX - s, BY + s)]; v, uv, f = [], [], []
for i in range(4):   # cristal carré, pointe en pyramide : chaque flanc prend toute la case
    a, b = c4[i], c4[(i + 1) % 4]; n = len(v)
    v += [(*a, z0), (*b, z0), (*b, z1), (*a, z1), (BX, BY, z2)]; uv += [cuv("cristal", 0, 0), cuv("cristal", 1, 0), cuv("cristal", 1, 0.8), cuv("cristal", 0, 0.8), cuv("cristal", 0.5, 1)]
    f += [[n, n + 1, n + 2, n + 3], [n + 3, n + 2, n + 4]]
bal.append(peint("balise_cristal", v, f, uv))
group("ext_balise", bal)

# ---- Totem : le bloc épais de la planche, dessus plat, sur un pied bas ; trois traits horizontaux peints avec leur halo font le tour du bloc.
TX, TY = G1 - T / 2 + float(os.environ.get("TDX", 0)) * T, -G0 + T / 2 + float(os.environ.get("TDY", 0)) * T
W, Z0, Z1 = 1.25, 0.65, 2.9; cx, cy = TX, TY + 0.35   # au fond de sa dalle : la coupe de la Balise le cache moins
tot = marbre(dalle("dalle_totem", TX - T / 2 + 0.04, TX + T / 2 - 0.04, TY - T / 2 - 0.83, TY + T / 2 - 0.04) + [box("totem_pied", cx, cy, 0.5, 1.4, 1.4, 0.15, M, 0.03), box("totem_bloc", cx, cy, Z0, W - 0.01, W - 0.01, Z1 - Z0, M, 0)])
h = W / 2; c4 = [(cx - h, cy - h), (cx + h, cy - h), (cx + h, cy + h), (cx - h, cy + h)]; v, uv, f = [], [], []
for i in range(4):
    a, b = c4[i], c4[(i + 1) % 4]; n = len(v)
    v += [(*a, Z0), (*b, Z0), (*b, Z1), (*a, Z1)]; uv += [cuv("totem", 0, 0), cuv("totem", 1, 0), cuv("totem", 1, 1), cuv("totem", 0, 1)]; f.append([n, n + 1, n + 2, n + 3])
tot.append(peint("totem_flancs", v, f, uv))
group("ext_totem", tot)

EXT = ["ext_assembleur", "ext_balise", "ext_totem"]
assert all(n in bpy.data.objects for n in EXT)
bpy.ops.object.select_all(action="DESELECT")
for n in EXT: bpy.data.objects[n].select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(here, "nanoext.glb"), export_format="GLB", export_apply=True, export_yup=True, use_selection=True)

RES = int(os.environ.get("RES", 1024)); R_ = lambda n: os.path.join(here, "rendus", f"nanoext-{n}.png")
VUES = {"planche": (45, 33, (0.5, -0.5, 3.0), 21), "face": (0, 8, (0.5, -0.5, 3.4), 21), "profil": (90, 8, (0.5, -0.5, 3.4), 21), "trois-quarts": (20, 22, (0.5, -0.5, 3.4), 21), "dos": (225, 33, (0.5, -0.5, 3.0), 21),
        "baie": (45, 33, (AX, AV + 2.2, 1.2), 9), "baie-planche": (38, 30.5, (AX, AV + 2.2, 1.2), 9), "balise": (45, 33, (BX, BY, 1.8), 7), "totem": (45, 33, (cx, cy, 1.7), 7), "baie-face": (0, 5, (AX, AV, 1.3), 6), "totem-dos": (225, 33, (cx, cy, 1.7), 7)}
for nom in os.environ.get("VUES", ",".join(VUES)).split(","):
    az, el, cible, larg = VUES[nom]; shot(R_(nom), az, cible, larg, RES, el)

# ---- Icônes des modules (public/icons/mod*.png) : ICONES=<dossier> rend chaque extension seule, fond transparent, à la vue du jeu.
# Puis réduire à 128 px (voir icones.py) et relancer python3 tools/hud/icon_fit.py modassembleur modbalise modtotem.
if os.environ.get("ICONES"):
    bpy.context.scene.render.film_transparent = True
    for nom, cible, larg in (("modassembleur", (AX, (AV + AY1) / 2, 1.1), 6.6), ("modbalise", (BX, BY, 1.75), 5.2), ("modtotem", (cx, cy, 1.5), 4.6)):
        for o in bpy.data.objects:
            if o.type == "MESH": o.hide_render = o.name != "ext_" + nom[3:]
        shot(os.path.join(os.environ["ICONES"], nom + ".png"), 45, cible, larg, 512, 33)
