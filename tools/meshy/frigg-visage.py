"""Frigg v6 : le visage du corps v4 (Meshy t2.5) repeint. L'utilisateur 15/12 préfère le visage v4 au v5, mais « les
textures du visage semblent moins réussies que sur les autres modèles ».
1. rendu : la tête de face, orthographique, sans lumière (la couleur de la texture seule) -> visage-base.png + .json ;
2. ce rendu est repeint (codex-imagegen : même cadrage, même visage, peinture main nette) -> visage-peint.png ;
3. projeter : chaque texel du visage tourné vers l'avant reçoit la couleur du portrait à sa place dans le cadre, fondu
   sur les bords (le côté du visage, le cou, la racine des cheveux) ; la texture passe à 4K (--x2) pour tenir le détail.
Usage : Blender -b --factory-startup -P frigg-visage.py -- rendu corps.glb visage-base.png
        Blender -b --factory-startup -P frigg-visage.py -- projeter corps.glb visage-peint.png corps-visage.glb [--x2] [--decale=0.007,-0.006]"""
import sys, json, bpy, numpy as np

ARGS = sys.argv[sys.argv.index("--") + 1:]
mode = ARGS[0]
TOP = 4.0
CX, CZ, SIZE = 0.0, 3.62, 0.56  # le cadre : la tête de face (visage de 0.86 à 0.93 de TOP)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=ARGS[1])
o = bpy.data.objects["corps"]; me = o.data
mat = me.materials[0]; nt = mat.node_tree
bsdf = next(nd for nd in nt.nodes if nd.type == "BSDF_PRINCIPLED")
tex = bsdf.inputs["Base Color"].links[0].from_node
img = tex.image

if mode == "rendu":
    out = ARGS[2]
    sc = bpy.context.scene
    for x in list(sc.objects):
        if x is not o: bpy.data.objects.remove(x, do_unlink=True)
    em = nt.nodes.new("ShaderNodeEmission"); nt.links.new(tex.outputs["Color"], em.inputs["Color"])
    outn = next(nd for nd in nt.nodes if nd.type == "OUTPUT_MATERIAL"); nt.links.new(em.outputs[0], outn.inputs["Surface"])
    sc.render.engine = "CYCLES"; sc.cycles.samples = 16; sc.cycles.device = "CPU"
    sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.42, 0.45, 1)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = "ORTHO"; cam.data.ortho_scale = SIZE
    cam.location = (CX, -3.0, CZ); cam.rotation_euler = (np.pi / 2, 0, 0)  # regarde +y, le haut en z
    sc.render.resolution_x = sc.render.resolution_y = 1024
    sc.render.filepath = out; bpy.ops.render.render(write_still=True)
    json.dump({"cx": CX, "cz": CZ, "size": SIZE}, open(out[:-4] + ".json", "w"))
    print("->", out)
    raise SystemExit

# --- projeter
peint, dst = ARGS[2], ARGS[3]
if "--x2" in ARGS:
    img.scale(img.size[0] * 2, img.size[1] * 2)
    for ln in bsdf.inputs["Emission Color"].links:  # les lueurs suivent (frigg-cape.py veut deux images de même taille)
        g_ = ln.from_node.image; g_.scale(g_.size[0] * 2, g_.size[1] * 2); g_.pack()
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
pi = bpy.data.images.load(peint); pw, ph = pi.size
P = np.array(pi.pixels[:], dtype=np.float32).reshape(ph, pw, 4)[..., :3]

# position et normale de chaque texel (faces de la tête seulement)
at = np.full((h, w, 3), np.nan, np.float32); nrm = np.zeros((h, w, 3), np.float32)
uvl = me.uv_layers.active.data
for f in me.polygons:
    c = f.center
    if c.z < 0.82 * TOP or c.y > 0.05: continue
    t = np.array([uvl[i].uv[:] for i in f.loop_indices]) * [w, h]
    vi = [me.loops[i].vertex_index for i in f.loop_indices]
    for k in range(1, len(t) - 1):
        a, b, cc = t[0], t[k], t[k + 1]
        x0, x1 = int(max(0, min(a[0], b[0], cc[0]) - 1)), int(min(w - 1, max(a[0], b[0], cc[0]) + 1))
        y0, y1 = int(max(0, min(a[1], b[1], cc[1]) - 1)), int(min(h - 1, max(a[1], b[1], cc[1]) + 1))
        d = (b[1] - cc[1]) * (a[0] - cc[0]) + (cc[0] - b[0]) * (a[1] - cc[1])
        if x1 < x0 or y1 < y0 or abs(d) < 1e-9: continue
        yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1] + 0.5
        l1 = ((b[1] - cc[1]) * (xx - cc[0]) + (cc[0] - b[0]) * (yy - cc[1])) / d
        l2 = ((cc[1] - a[1]) * (xx - cc[0]) + (a[0] - cc[0]) * (yy - cc[1])) / d
        ins = (l1 > -0.05) & (l2 > -0.05) & (1 - l1 - l2 > -0.05)
        pa, pb, pc = (np.array(me.vertices[vi[j]].co[:]) for j in (0, k, k + 1))
        pos = l1[..., None] * pa + l2[..., None] * pb + (1 - l1 - l2)[..., None] * pc
        at[y0:y1 + 1, x0:x1 + 1][ins] = pos[ins]
        nrm[y0:y1 + 1, x0:x1 + 1][ins] = f.normal[:]

ok = ~np.isnan(at[..., 0])
# --decale=du,dv : le portrait recalé sur le rendu (centres des yeux mesurés sur les deux images)
du, dv = (float(t) for t in next((a.split("=", 1)[1] for a in ARGS if a.startswith("--decale=")), "0,0").split(","))
u = (at[..., 0] - CX) / SIZE + 0.5 + du; v = (at[..., 2] - CZ) / SIZE + 0.5 + dv
ss = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
# le poids : tourné vers l'avant, dans le visage (ni la nuque ni le dessus de la tête), fondu sur les bords
wgt = ok & (u > 0) & (u < 1) & (v > 0) & (v < 1)
face_on = ss(-nrm[..., 1], 0.08, 0.4)  # (plus bas, les coutures de Meshy restaient sur la mâchoire)
zone = ss(at[..., 2], 3.34, 3.38) * (1 - ss(at[..., 2], 3.84, 3.92)) * (1 - ss(np.abs(at[..., 0]), 0.13, 0.17))
W = np.where(wgt, face_on * zone, 0)
W = np.nan_to_num(W)
iu = np.clip((np.nan_to_num(u) * pw).astype(int), 0, pw - 1); iv = np.clip((np.nan_to_num(v) * ph).astype(int), 0, ph - 1)
col = P[iv, iu]
# les côtés du visage (joues, mâchoire vues de 3/4 et de profil) : le portrait de face y étire ses bords en traînées ;
# sur la peau, il cède à une peau unie (le ton médian des joues du portrait) à mesure que la face tourne
old = px[..., :3].copy()
mx_, mn_ = old.max(-1), old.min(-1); sat_ = (mx_ - mn_) / np.maximum(mx_, 1e-3)
skin = (sat_ < 0.55) & (mx_ > 0.62) & (old[..., 0] >= old[..., 1]) & (old[..., 1] >= old[..., 2])
cheek = P[int(0.42 * ph):int(0.52 * ph), int(0.36 * pw):int(0.42 * pw)].reshape(-1, 3)
tone = np.median(cheek, 0)
front = ss(-nrm[..., 1], 0.45, 0.75)
col = np.where((skin & (W > 0))[..., None], col * front[..., None] + tone * (1 - front[..., None]), col)
print("peau unie sur les côtés", int((skin & (W > 0) & (front < 0.5)).sum()), "ton", np.round(tone, 3).tolist(), flush=True)
px[..., :3] = px[..., :3] * (1 - W[..., None]) + col * W[..., None]
print("texels repeints", int((W > 0.5).sum()), "fondus", int(((W > 0) & (W <= 0.5)).sum()), "texture", w, h, flush=True)
img.pixels.foreach_set(px.ravel()); img.pack()
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=95,
                          export_attributes=True)
print("->", dst)
