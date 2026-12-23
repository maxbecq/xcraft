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
here = os.path.dirname(os.path.abspath(__file__)); isd = os.path.dirname(here); sys.path.insert(0, isd); sys.path.insert(0, os.path.dirname(isd))
import kit
from kit import *

src, dst, rdir = sys.argv[sys.argv.index("--") + 1:][:3]
T = lambda f: os.path.join(isd, "textures", f)


def textures_trait():
    """Profil d'un trait peint, en travers de la bande (u) : halo cyan doux, cœur cyan net, fil clair au milieu ; bords transparents
    (alpha) : le marbre et son halo peint passent dessous, sans liseré gris (annotations du 15/12 : « bandes sombres » autour des traits)."""
    W, H = 256, 8
    u = (np.arange(W) + 0.5) / W - 0.5
    halo = np.exp(-(u / 0.2) ** 2); coeur = np.clip(1 - np.abs(u) / 0.2, 0, 1) ** 0.4; fil = np.clip(1 - np.abs(u) / 0.035, 0, 1)
    clair, cyan, blanc = np.array((0.5, 0.86, 1.0)), np.array((0.05, 0.62, 0.95)), np.array((0.80, 0.97, 1.0))
    col = clair * (1 - coeur[:, None]) + cyan * coeur[:, None]
    col = col * (1 - fil[:, None]) + blanc * fil[:, None]
    lum = cyan * (0.5 * halo[:, None] + 0.6 * coeur[:, None]) + blanc * 0.5 * fil[:, None]
    alpha = np.clip(halo / 0.37, 0, 1) ** 1.5
    for f, a, al in (("trait-peint.png", col, alpha), ("trait-lueur.png", lum, np.ones(W))):
        i = bpy.data.images.new(f, W, H, alpha=True)
        px = np.dstack([np.tile(np.clip(a, 0, 1)[None], (H, 1, 1)), np.tile(al[None], (H, 1))]).astype(np.float32)
        i.pixels.foreach_set(px.ravel()); i.filepath_raw = T(f); i.file_format = "PNG"; i.save()


def trait_mat():
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]; p.inputs["Roughness"].default_value = 0.75; p.inputs["Specular IOR Level"].default_value = 0.0
        t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(T("trait-peint.png")); L.new(t.outputs["Color"], p.inputs["Base Color"])
        L.new(t.outputs["Alpha"], p.inputs["Alpha"])
        e = n.new("ShaderNodeTexImage"); e.image = bpy.data.images.load(T("trait-lueur.png")); L.new(e.outputs["Color"], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = 1.5
    m = kit._mat("trait", b)
    if hasattr(m, "surface_render_method"): m.surface_render_method = "BLENDED"
    else: m.blend_method = "BLEND"
    return m


def sans_appui(o):
    """Ôte la face de la bande collée à son support (même plan que lui) : à travers les bords transparents, le rayon s'y
    arrêtait puis ratait le support, d'où des « plaques grises » (annotation du 15/12)."""
    import bmesh
    dg = bpy.context.evaluated_depsgraph_get(); sc = bpy.context.scene; M = o.matrix_world
    bm = bmesh.new(); bm.from_mesh(o.data); gone = []
    hide = o.hide_get(); o.hide_set(True); bpy.context.view_layer.update()
    for f in bm.faces:
        c = M @ f.calc_center_median(); nrm = (M.to_3x3() @ f.normal).normalized()
        hit, loc, *_ = sc.ray_cast(bpy.context.evaluated_depsgraph_get(), c - nrm * 0.0005, nrm, distance=0.002)
        if hit: gone.append(f)
    o.hide_set(hide)
    bmesh.ops.delete(bm, geom=gone, context="FACES"); bm.to_mesh(o.data); bm.free()


def trait_uv(o):
    """u en travers de la bande (sa largeur), v le long, sur les axes propres de la bande (ACP) : juste pour une bande tournée ou penchée."""
    me = o.data; co = np.array([(o.matrix_world @ v.co)[:] for v in me.vertices]); c0 = co - co.mean(0)
    ax = np.linalg.svd(c0, full_matrices=False)[2]             # axes du plus long au plus court
    pu, pv = c0 @ ax[1], c0 @ ax[0]
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="UVMap")
    for lp in me.loops:
        i = lp.vertex_index; uv.data[lp.index].uv = ((pu[i] - pu.min()) / (np.ptp(pu) or 1), (pv[i] - pv.min()) / 0.5)


def halo_peint(cibles, sources, r=0.07, portee=0.3, pas=0.03, force=1.0, force_trait=1.0):
    """Halo cyan peint sur le marbre et le bleu autour des traits et des parties lumineuses : attribut de sommet « halo » (0 à 1,
    exp(-(d/r)²)), lu par le matériau ; les faces proches des sources sont redécoupées (arêtes de « pas » au plus) pour que le dégradé tienne.
    shortcut: halo en couleur de sommet, maillage densifié près des lueurs ; à cuire en texture si le poids pèse en jeu."""
    import bmesh, random
    from mathutils import kdtree
    pts, poids = [], []
    for o in sources:
        me = o.data; M = o.matrix_world; w = (0.12 if me.materials[0].name.startswith(("lueur_aile", "lueur_meridien")) else 0.3) if me.materials and me.materials[0].name.startswith("lueur") else 1.0; n0 = len(pts)   # filets du Dragon : halo réduit (retour du 14/12)
        for p in me.polygons:
            vs = [M @ me.vertices[i].co for i in p.vertices]; pts += vs
            n = int(p.area * (M.median_scale ** 2) / pas ** 2 * 4) + 1
            for _ in range(min(n, 4000)):
                a, b = sorted((random.random(), random.random()))
                pts.append(vs[0] * a + vs[len(vs) // 2] * (b - a) + vs[-1] * (1 - b) if len(vs) > 2 else vs[0])
        if me.materials and me.materials[0].name.startswith("trait"): w *= force_trait
        poids += [w * force] * (len(pts) - n0)
    kd = kdtree.KDTree(len(pts))
    for i, q in enumerate(pts): kd.insert(q, i)
    kd.balance()
    for o in cibles:
        M = o.matrix_world; bm = bmesh.new(); bm.from_mesh(o.data)
        for _ in range(8):
            longues = [e for e in bm.edges if e.calc_length() * M.median_scale > pas and kd.find(M @ ((e.verts[0].co + e.verts[1].co) / 2))[2] < portee + e.calc_length() * M.median_scale / 2]
            if not longues: break
            bmesh.ops.subdivide_edges(bm, edges=longues, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.to_mesh(o.data); bm.free()
        at = o.data.color_attributes.new("halo", "FLOAT_COLOR", "POINT")
        for v in o.data.vertices:
            _, j, d = kd.find(M @ v.co); h = poids[j] * math.exp(-(d / r) ** 2); at.data[v.index].color = (h, h, h, 1)


def avec_halo(m, adoucir=0.0, force=1.0):
    """Branche l'attribut « halo » dans un matériau : couleur tirée vers le cyan clair et émission cyan ; adoucir : marbre ramené vers le blanc."""
    nt = m.node_tree; n, L = nt.nodes, nt.links; p = n["Principled BSDF"]
    base = p.inputs["Base Color"].links[0].from_socket if p.inputs["Base Color"].links else None
    a = n.new("ShaderNodeVertexColor"); a.layer_name = "halo"
    mx = n.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.inputs[7].default_value = (0.5, 0.86, 1.0, 1)
    f = n.new("ShaderNodeMath"); f.operation = "MULTIPLY"; f.inputs[1].default_value = 0.75 * force; L.new(a.outputs["Color"], f.inputs[0])
    L.new(f.outputs[0], mx.inputs[0])
    if base is not None and adoucir:
        w = n.new("ShaderNodeMix"); w.data_type = "RGBA"; w.inputs[0].default_value = adoucir; w.inputs[7].default_value = (0.86, 0.86, 0.87, 1)
        L.new(base, w.inputs[6]); L.new(w.outputs[2], mx.inputs[6])
    elif base is not None: L.new(base, mx.inputs[6])
    else: mx.inputs[6].default_value = p.inputs["Base Color"].default_value
    L.new(mx.outputs[2], p.inputs["Base Color"])
    p.inputs["Emission Color"].default_value = (0.1, 0.65, 1.0, 1)
    e = n.new("ShaderNodeMath"); e.operation = "MULTIPLY"; e.inputs[1].default_value = 1.0 * force; L.new(a.outputs["Color"], e.inputs[0])
    L.new(e.outputs[0], p.inputs["Emission Strength"])


def rideau_mat():
    """Rideau d'eau peint (textures/rideau-eau.png, régénérée ici) : filets verticaux ondulés plus clairs sur fond cyan, bords plus lumineux.
    Image répétable en hauteur pour que le jeu la fasse défiler vers le bas."""
    W, H = 128, 512
    x = (np.arange(W) + 0.5) / W; y = (np.arange(H) + 0.5) / H; X, Y = np.meshgrid(x, y)
    rng = np.random.default_rng(3); f = np.zeros_like(X)
    for k in range(14):
        c = rng.random(); a = 0.01 + 0.02 * rng.random(); ph = rng.random() * 6.3; n = rng.integers(2, 5)
        cx = c + a * np.sin(2 * np.pi * n * Y + ph)
        f += (0.4 + 0.6 * rng.random()) * np.exp(-((X - cx) / (0.006 + 0.01 * rng.random())) ** 2)
    bord = np.exp(-(np.minimum(X, 1 - X) / 0.06) ** 2)
    f = np.clip(f * 0.8 + bord * 0.7, 0, 1)
    fond, clair = np.array((0.12, 0.62, 0.92)), np.array((0.8, 0.97, 1.0))
    col = fond * (1 - f[..., None]) + clair * f[..., None]
    i = bpy.data.images.new("rideau-eau.png", W, H, alpha=False)
    i.pixels.foreach_set(np.dstack([col, np.ones((H, W))]).astype(np.float32).ravel())
    i.filepath_raw = T("rideau-eau.png"); i.file_format = "PNG"; i.save()
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]
        t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(T("rideau-eau.png"))
        L.new(t.outputs["Color"], p.inputs["Base Color"]); L.new(t.outputs["Color"], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = 1.6
    return kit._mat("fx_rideau", b)


def cuve_mat():
    """Cuve d'énergie peinte (textures/cuve-energie.png, régénérée ici) : veines claires ramifiées sur fond cyan, raccord en u et en v."""
    W = H = 256
    u = np.arange(W) / W * 2 * np.pi; v = np.arange(H) / H * 2 * np.pi; U, V = np.meshgrid(u, v)
    rng = np.random.default_rng(7); f = np.zeros_like(U)
    for k in range(3, 13):
        for _ in range(4):
            a, b, ph = rng.integers(-k, k + 1), rng.integers(-k, k + 1), rng.random() * 6.3
            f += np.sin(a * U + b * V + ph) / np.sqrt(k)
    veine = np.exp(-(np.abs(f) / 0.18) ** 2)
    fond, clair = np.array((0.05, 0.55, 0.95)), np.array((0.85, 0.98, 1.0))
    col = fond * (1 - veine[..., None]) + clair * veine[..., None]
    i = bpy.data.images.new("cuve-energie.png", W, H, alpha=False)
    i.pixels.foreach_set(np.dstack([col, np.ones((H, W))]).astype(np.float32).ravel())
    i.filepath_raw = T("cuve-energie.png"); i.file_format = "PNG"; i.save()
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]
        t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(T("cuve-energie.png"))
        L.new(t.outputs["Color"], p.inputs["Base Color"]); L.new(t.outputs["Color"], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = 1.6
    return kit._mat("fx_cuve", b)


def cyl_uv(o):
    """UV cylindriques autour de l'axe z de l'objet : u = angle, v = hauteur sur un tour de périmètre."""
    me = o.data
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="UVMap"); co = np.array([v.co[:] for v in me.vertices]); c = co.mean(0)
    for p in me.polygons:
        ang = [math.atan2(co[me.loops[li].vertex_index][1] - c[1], co[me.loops[li].vertex_index][0] - c[0]) for li in p.loop_indices]
        if max(ang) - min(ang) > math.pi: ang = [a + 2 * math.pi if a < 0 else a for a in ang]
        for li, a in zip(p.loop_indices, ang):
            uv.data[li].uv = (a / (2 * math.pi), (co[me.loops[li].vertex_index][2] - c[2]) / 1.0)


def oeil_mat():
    """Œil peint (textures/oeil.png, régénérée ici) : disque cyan, rayons fins, anneau clair, pupille sombre au centre."""
    N = 256; x = (np.arange(N) + 0.5) / N * 2 - 1; X, Y = np.meshgrid(x, x); r = np.hypot(X, Y); th = np.arctan2(Y, X)
    rayons = (np.cos(th * 28) > 0.82) * (r > 0.38) * (r < 0.92) * 0.6
    anneau = np.exp(-((r - 0.3) / 0.045) ** 2); pupille = np.clip(1 - r / 0.2, 0, 1)
    fond = np.array((0.04, 0.42, 0.85)) * (1 - 0.5 * r[..., None].clip(0, 1)) + np.array((0.1, 0.7, 1.0)) * 0.5
    col = fond + np.array((0.6, 0.9, 1.0)) * (rayons + anneau)[..., None]
    col = col * (1 - 0.7 * pupille[..., None])
    col = np.clip(col, 0, 1)
    i = bpy.data.images.new("oeil.png", N, N, alpha=False)
    i.pixels.foreach_set(np.dstack([col, np.ones((N, N))]).astype(np.float32).ravel())
    i.filepath_raw = T("oeil.png"); i.file_format = "PNG"; i.save()
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]
        t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(T("oeil.png"))
        L.new(t.outputs["Color"], p.inputs["Base Color"]); L.new(t.outputs["Color"], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = 1.6
    return kit._mat("fx_oeil", b)


def loupe_mat():
    """Verre de loupe peint (textures/loupe.png, régénérée ici) : cyan profond au bord, clair au centre, anneau fin, reflet en croissant en haut à gauche."""
    N = 512; x = (np.arange(N) + 0.5) / N * 2 - 1; X, Y = np.meshgrid(x, x); r = np.hypot(X, Y)
    fond = np.array((0.02, 0.38, 0.62)) + np.array((0.5, 0.55, 0.38)) * np.clip(1 - r, 0, 1)[..., None] ** 0.8
    anneau = np.exp(-((r - 0.86) / 0.025) ** 2) * 0.5
    croissant = np.clip(np.exp(-(np.hypot(X + 0.3, Y - 0.32) / 0.42) ** 4) - np.exp(-(np.hypot(X + 0.16, Y - 0.18) / 0.42) ** 4), 0, 1)
    point = np.exp(-(np.hypot(X - 0.38, Y + 0.4) / 0.07) ** 2) * 0.7
    col = np.clip(fond + np.array((0.7, 0.95, 1.0)) * (anneau + 0.9 * croissant + point)[..., None], 0, 1)
    col = col * (r < 0.99)[..., None] + np.array((0.02, 0.3, 0.5)) * (r >= 0.99)[..., None]
    i = bpy.data.images.new("loupe.png", N, N, alpha=False)
    i.pixels.foreach_set(np.dstack([col, np.ones((N, N))]).astype(np.float32).ravel())
    i.filepath_raw = T("loupe.png"); i.file_format = "PNG"; i.save()
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]; p.inputs["Roughness"].default_value = 0.06
        t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(T("loupe.png"))
        L.new(t.outputs["Color"], p.inputs["Base Color"]); L.new(t.outputs["Color"], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = 0.9
    return kit._mat("fx_loupe", b)


def disque_uv(o):
    """UV d'un disque bombé : projection sur son plan propre (ACP, deux grands axes), centrée, rayon 1 -> bord de l'image."""
    me = o.data; co = np.array([(o.matrix_world @ v.co)[:] for v in me.vertices]); c0 = co - co.mean(0)
    ax = np.linalg.svd(c0, full_matrices=False)[2]
    nrm = ax[2]; v = np.array((0, 0, 1.0)) - nrm * nrm[2]; v /= np.linalg.norm(v)   # v : haut du monde dans le plan du disque (reflet en haut)
    u = np.cross(v, nrm)
    pu, pv = c0 @ u, c0 @ v; R = max(np.abs(pu).max(), np.abs(pv).max()) or 1
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="UVMap")
    for lp in me.loops:
        i = lp.vertex_index; uv.data[lp.index].uv = (0.5 + 0.5 * pu[i] / R, 0.5 + 0.5 * pv[i] / R)


textures_trait()
reset()
bpy.ops.import_scene.gltf(filepath=src)
for o in bpy.data.objects:
    if o.type == "MESH" and o.data.users > 1: o.data = o.data.copy()   # une UV par bande
M, B, TR = marble_img("marbre-v3.jpg"), blue(), trait_mat()
_pb = B.node_tree.nodes.get("Principled BSDF")      # bleu azur : masque d équipe plein (teamSkin, models.ts : b - max(1,5 r, g) > 0,12) et luminance 0,22, la teinte joueur reste vive
if _pb: _pb.inputs["Base Color"].default_value = (0.02, 0.2, 0.9, 1); _pb.inputs["Roughness"].default_value = 0.3
CRI = bpy.data.materials.new("cristal"); CRI.use_nodes = True; _pc = CRI.node_tree.nodes["Principled BSDF"]
for k, v in (("Base Color", (0.45, 0.85, 1.0, 1)), ("Roughness", 0.04), ("IOR", 1.5), ("Transmission Weight", 0.75), ("Transmission", 0.75),
             ("Emission Color", (0.15, 0.65, 1.0, 1)), ("Emission Strength", 0.5)):
    if k in _pc.inputs: _pc.inputs[k].default_value = v
M2 = M.copy(); M2.name = "marbre_doux"            # pièces modelées dans Blender (nom « lisse ») : veines atténuées, comme sur les planches des unités
for n in M2.node_tree.nodes:
    if n.type == "TEX_IMAGE": n.image = bpy.data.images.load(os.path.join(isd, "textures", "marbre-doux.jpg"))
cuves = []
for o in [o for o in bpy.data.objects if o.type == "MESH"]:
    names = [m.name for m in o.data.materials]
    nm = names[0] if names else "marbre"
    if o.name.startswith("fx_oeil"):
        o.data.materials.clear(); o.data.materials.append(oeil_mat()); bbox_uv(o); continue
    if o.name.startswith("fx_lentille") and "observatoire" in src:
        o.data.materials.clear(); o.data.materials.append(loupe_mat()); disque_uv(o); continue
    if o.name.startswith("fx_cuve") and "concentrateur" in os.path.basename(src):
        cuves.append(o); continue                  # cuve en couches (tools/blender/cuve.py), posée après la boucle
    if o.name.startswith("fx_cuve"):
        o.data.materials.clear(); o.data.materials.append(cuve_mat()); cyl_uv(o); continue
    if o.name.startswith("fx_rideau"):
        o.data.materials.clear(); o.data.materials.append(rideau_mat()); bbox_uv(o); continue
    if nm.startswith("fx_") or o.name.startswith("fx_") or nm.startswith("lueur"):
        continue                                   # fx_* : à part, animé en jeu ; lueur* : fil lumineux courbe, qu'une bande plate peinte ne peut pas suivre
    o.data.materials.clear()
    if nm.startswith("cristal"):                   # cristal taillé (Relais) : verre cyan à facettes, faible lueur propre
        o.data.materials.append(CRI); continue
    if nm.startswith("trait"):
        o.data.materials.append(TR); sans_appui(o); trait_uv(o)
    elif nm.startswith("bleu"):
        o.data.materials.append(B)
    else:
        o.data.materials.append(M2 if ("lisse" in o.name or "_rond" in o.name) else M); box_uv(o, tile=3.2 if "relais" in os.path.basename(src) else 1.6)   # Relais : motif agrandi, moins de veines (retour du 14/12)
for o in cuves:                                    # verre fresnel, fluide en dégradé animé, ménisque, bagues et chapeau de marbre
    import cuve
    bb = [o.matrix_world @ __import__("mathutils").Vector(c) for c in o.bound_box]
    x0, x1, z0, z1 = min(p.x for p in bb), max(p.x for p in bb), min(p.z for p in bb), max(p.z for p in bb)
    cx, cy = (x0 + x1) / 2, (min(p.y for p in bb) + max(p.y for p in bb)) / 2
    bpy.data.objects.remove(o)
    for c in cuve.cuve((cx, cy), (x1 - x0) / 2, z0, z1 - z0, niveau=1.0, haut=(0.0, 0.8, 1.0), bas=(0.0, 0.25, 0.8), marbre=M, bleu=B, fluide="electrique"):   # cyan saturé de la planche (retour du 14/12)   # fluide électrique qui remplit la cuve (retour du 14/12)
        if c.type == "MESH" and c.name.startswith("cuve_"): box_uv(c, tile=1.6)
for o in bpy.data.objects:                         # fx et lueurs : émission relevée, couleur gardée (lueur nette comme sur les planches)
    if o.type == "MESH" and o.data.materials and o.data.materials[0].name.startswith(("fx_", "lueur")) and o.data.materials[0].name not in ("fx_rideau", "fx_cuve", "fx_oeil", "fx_loupe"):
        p = o.data.materials[0].node_tree.nodes.get("Principled BSDF")
        if p: p.inputs["Emission Strength"].default_value = 1.8; p.inputs["Emission Color"].default_value = (0.08, 0.62, 1.0, 1); p.inputs["Base Color"].default_value = (0.2, 0.75, 1.0, 1)
        if p and o.data.materials[0].name.startswith("lueur_aile"):   # Dragon : trait cyan vif et net, peu de halo (retour du 14/12)
            p.inputs["Emission Strength"].default_value = 3.5; p.inputs["Emission Color"].default_value = (0.0, 0.55, 1.0, 1); p.inputs["Base Color"].default_value = (0.05, 0.7, 1.0, 1)
        if p and o.data.materials[0].name.startswith(("lueur_meridien", "lueur_anneau")):   # fentes du dôme (Voyageur), cercle de la vasque (Relais) : turquoise de la planche, pas saturé au blanc (retour du 14/12)
            p.inputs["Emission Strength"].default_value = 1.15; p.inputs["Emission Color"].default_value = (0.01, 0.8, 0.95, 1); p.inputs["Base Color"].default_value = (0.01, 0.75, 0.9, 1)
        if p and o.data.materials[0].name.startswith("fx_pointe"):   # Pyramide : pointe moins auréolée (annotation du 14/12 au soir)
            p.inputs["Emission Strength"].default_value = 1.1
        if p and o.data.materials[0].name.startswith("fx_fente"):   # Porte : fentes des piliers, cœur net et très lumineux (annotation du 14/12)
            p.inputs["Emission Strength"].default_value = 5.0; p.inputs["Emission Color"].default_value = (0.3, 0.85, 1.0, 1); p.inputs["Base Color"].default_value = (0.7, 0.95, 1.0, 1)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
cibles = [o for o in meshes if o.data.materials and o.data.materials[0] in (M, M2, B)]
PIECE = os.path.basename(src)
HALO = 0.3 if ("observateur" in PIECE or "voyageur" in PIECE) else 1.0      # moins de halo autour des traits cyan (retours du 14/12)
if "pyramide" in PIECE or "porte" in PIECE: HALO = 0.45   # « moins de halo » (annotations du 14/12 au soir)
if "observatoire" in PIECE: HALO = 0.45   # « halo trop fort » (annotation du 15/12)
SANS_HALO = os.environ.get("SANS_HALO") == "1"   # glb seul, sans halo : le jeu jette les couleurs de sommet, et leur maillage densifié (3 224 -> 382 012 triangles au Relais) se déchirait à la coupe (451)
if not SANS_HALO: halo_peint(cibles, [o for o in meshes if o.data.materials and o.data.materials[0] not in (M, M2, B)], force=HALO, force_trait=0.3 if "relais" in PIECE else 1.0)   # Relais : traits verticaux à peine auréolés (retour du 14/12)
for o in meshes:
    if "lisse" in o.name: continue
    if "_rond" in o.name:                          # pièces Sculta courbes (Voyageur) : lissées par angle, arêtes vives gardées
        for p in o.data.polygons: p.use_smooth = True
        try:
            bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35)); o.select_set(False)
        except Exception: pass
        continue                 # pièces modelées dans Blender (volumes arrondis) : lissage gardé
    for p in o.data.polygons: p.use_smooth = False
# glb du jeu : le halo part en couleur de sommet COLOR_0 (« teinte » : blanc loin des lueurs, cyan clair tout près), que glTF
# multiplie à la couleur de base ; les matériaux sont exportés sans le montage du halo (sinon l'émission partirait en constante).
for o in ([] if SANS_HALO else cibles):
    h = o.data.color_attributes["halo"]; t = o.data.color_attributes.new("teinte", "FLOAT_COLOR", "POINT")
    for i, c in enumerate(h.data):
        k = 0.75 * c.color[0]; t.data[i].color = (1 - 0.5 * k, 1 - 0.14 * k, 1, 1)
    o.data.color_attributes.active_color = t
bpy.ops.object.select_all(action="SELECT")
try:
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_apply=True, export_yup=True, export_vertex_color="ACTIVE")
except TypeError:
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_apply=True, export_yup=True, export_colors=True)
if SANS_HALO: sys.exit(0)
avec_halo(M, adoucir=0.08); avec_halo(M2, adoucir=0.08); avec_halo(B, force=0.25)     # rendus de contrôle et vidéos : halo peint complet (couleur + lueur)
if "chimere" in PIECE:                             # rayons qui tiennent le pod : faisceau peint « Thresh » (tools/blender/faisceau.py, retour du 14/12),
    import faisceau                                # rendus et vidéos seulement ; le glb du jeu garde ses rayons simples
    for o in [o for o in bpy.data.objects if o.name.startswith("fx_rayon")]:
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]; lo = Vector([min(p[i] for p in bb) for i in range(3)]); hi = Vector([max(p[i] for p in bb) for i in range(3)])
        c = (lo + hi) / 2; dx = (hi.x - lo.x) / 2
        ext, inte = (Vector((hi.x, c.y, c.z)), Vector((lo.x, c.y, c.z))) if c.x > 0 else (Vector((lo.x, c.y, c.z)), Vector((hi.x, c.y, c.z)))
        bpy.data.objects.remove(o)
        faisceau.faisceau("fx_faisceau_" + ("d" if c.x > 0 else "g"), ext, inte, r0=0.035, vitesse=1.2)   # de l œil de la nacelle vers la capsule
bpy.ops.wm.save_as_mainfile(filepath=os.path.splitext(dst)[0] + ".blend")

# rendus de contrôle : face, 3/4, profil, et la vue de planche (isométrie vraie), en Cycles (Eevee sans écran rend mal les traits fins)
os.environ["ENG"] = "CYCLES"; bpy.context.scene.cycles.samples = 64
os.makedirs(rdir, exist_ok=True)
obs = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("fx_rayon")]   # le rayon monte au ciel : hors cadrage
lo = np.min([[min((o.matrix_world @ Vector(c))[i] for c in o.bound_box) for i in range(3)] for o in obs], 0)
hi = np.max([[max((o.matrix_world @ Vector(c))[i] for c in o.bound_box) for i in range(3)] for o in obs], 0)
tgt = (lo + hi) / 2; size = float(max(hi - lo)) * 1.9
base = os.path.splitext(os.path.basename(dst))[0]
for nom, az, el in (("face", 0, 12), ("trois-quarts", 45, 30), ("profil", 90, 12), ("planche", 45, 35.264)):
    shot(os.path.join(rdir, f"{base}-{nom}.png"), az, tuple(tgt), size, res=1024, el_deg=el)
