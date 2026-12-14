# blender -b --factory-startup -P peint.py -- <modele-sculta.glb> <sortie.glb> <dossier-rendus>
# Finition « à la peinture » des modèles Isdaris taillés dans Sculta (sketches du 14/12) :
# - matériaux « marbre* » : marbre partagé du bâtiment (textures/marbre-v2.jpg) en projection box_uv ;
# - « bleu » : bleu d'équipe du kit ;
# - « trait » : bandes plates très fines posées sur le marbre, peintes d'un trait cyan net et de son halo qui fond dans le marbre
#   (textures/trait-peint.png et trait-lueur.png, régénérées ici) : pas de matière lumineuse épaisse, comme nanoext ;
# - « fx_* » : objets à part, lumineux, gardés séparés pour être animés ou allumés en jeu ;
# - « lueur* » : fils lumineux courbes (méridiens d'un dôme), gardés tels que Sculta les colore.
# Rendus : face, trois-quarts, profil et vue de planche (isométrie vraie, sud-est), contrôle sur image.
import os, sys, math, bpy, numpy as np
here = os.path.dirname(os.path.abspath(__file__)); isd = os.path.dirname(here); sys.path.insert(0, isd)
import kit
from kit import *

src, dst, rdir = sys.argv[sys.argv.index("--") + 1:][:3]
T = lambda f: os.path.join(isd, "textures", f)


def textures_trait():
    """Profil d'un trait peint, en travers de la bande (u) : marbre au bord, halo cyan doux, cœur cyan clair net au milieu."""
    W, H = 256, 8
    u = (np.arange(W) + 0.5) / W - 0.5
    halo = np.exp(-(u / 0.2) ** 2); coeur = np.clip(1 - np.abs(u) / 0.2, 0, 1) ** 0.4; fil = np.clip(1 - np.abs(u) / 0.035, 0, 1)
    marbre, cyan, blanc = np.array((0.80, 0.80, 0.80)), np.array((0.05, 0.62, 0.95)), np.array((0.80, 0.97, 1.0))
    col = marbre * (1 - 0.8 * halo[:, None]) + cyan * 0.8 * halo[:, None]
    col = col * (1 - coeur[:, None]) + cyan * coeur[:, None]
    col = col * (1 - fil[:, None]) + blanc * fil[:, None]
    lum = cyan * (0.5 * halo[:, None] + 0.6 * coeur[:, None]) + blanc * 0.5 * fil[:, None]
    for f, a in (("trait-peint.png", col), ("trait-lueur.png", lum)):
        i = bpy.data.images.new(f, W, H, alpha=False)
        px = np.dstack([np.tile(np.clip(a, 0, 1)[None], (H, 1, 1)), np.ones((H, W))]).astype(np.float32)
        i.pixels.foreach_set(px.ravel()); i.filepath_raw = T(f); i.file_format = "PNG"; i.save()


def trait_mat():
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]; p.inputs["Roughness"].default_value = 0.75; p.inputs["Specular IOR Level"].default_value = 0.0
        t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(T("trait-peint.png")); L.new(t.outputs["Color"], p.inputs["Base Color"])
        e = n.new("ShaderNodeTexImage"); e.image = bpy.data.images.load(T("trait-lueur.png")); L.new(e.outputs["Color"], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = 1.5
    return kit._mat("trait", b)


def trait_uv(o):
    """u en travers de la bande (sa largeur), v le long, sur les axes propres de la bande (ACP) : juste pour une bande tournée ou penchée."""
    me = o.data; co = np.array([(o.matrix_world @ v.co)[:] for v in me.vertices]); c0 = co - co.mean(0)
    ax = np.linalg.svd(c0, full_matrices=False)[2]             # axes du plus long au plus court
    pu, pv = c0 @ ax[1], c0 @ ax[0]
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="UVMap")
    for lp in me.loops:
        i = lp.vertex_index; uv.data[lp.index].uv = ((pu[i] - pu.min()) / (np.ptp(pu) or 1), (pv[i] - pv.min()) / 0.5)


textures_trait()
reset()
bpy.ops.import_scene.gltf(filepath=src)
for o in bpy.data.objects:
    if o.type == "MESH" and o.data.users > 1: o.data = o.data.copy()   # une UV par bande
M, B, TR = marble_img("marbre-v2.jpg"), blue(), trait_mat()
for o in [o for o in bpy.data.objects if o.type == "MESH"]:
    names = [m.name for m in o.data.materials]
    nm = names[0] if names else "marbre"
    if nm.startswith("fx_") or o.name.startswith("fx_") or nm.startswith("lueur"):
        continue                                   # fx_* : à part, animé en jeu ; lueur* : fil lumineux courbe, qu'une bande plate peinte ne peut pas suivre
    o.data.materials.clear()
    if nm.startswith("trait"):
        o.data.materials.append(TR); trait_uv(o)
    elif nm.startswith("bleu"):
        o.data.materials.append(B)
    else:
        o.data.materials.append(M); box_uv(o, tile=0.8)
for o in bpy.data.objects:
    if o.type == "MESH":
        for p in o.data.polygons: p.use_smooth = False
export(dst)

# rendus de contrôle : face, 3/4, profil, et la vue de planche (isométrie vraie), en Cycles (Eevee sans écran rend mal les traits fins)
os.environ["ENG"] = "CYCLES"; bpy.context.scene.cycles.samples = 64
os.makedirs(rdir, exist_ok=True)
obs = [o for o in bpy.data.objects if o.type == "MESH"]
lo = np.min([[min((o.matrix_world @ Vector(c))[i] for c in o.bound_box) for i in range(3)] for o in obs], 0)
hi = np.max([[max((o.matrix_world @ Vector(c))[i] for c in o.bound_box) for i in range(3)] for o in obs], 0)
tgt = (lo + hi) / 2; size = float(max(hi - lo)) * 1.9
base = os.path.splitext(os.path.basename(dst))[0]
for nom, az, el in (("face", 0, 12), ("trois-quarts", 45, 30), ("profil", 90, 12), ("planche", 45, 35.264)):
    shot(os.path.join(rdir, f"{base}-{nom}.png"), az, tuple(tgt), size, res=1024, el_deg=el)
