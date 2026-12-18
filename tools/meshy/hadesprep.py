"""Hadès « fiche v3 » (validated 14/12, programme 3D des dieux 15/12) made ready for the game, méthode Thor
(xcraft-revues/dieux/methode-thor.md; tools/meshy/thorarmure.py):
- the body: Meshy t2.5 smart topology (20 000 faces), meshy-n1 2K texture, from the face view without cape, crown or
  bident (xcraft-revues/dieux/hades/3d-1512/vues/face-b.png); welded, 2.95 to the hood's top with the feet on the
  ground (the crown then tops out near 3.2, as the old Hadès), the torso on x = 0 and y = 0;
- matte, painted: no metal, roughness 1, no normal map; the colours put back to the sheet's (hades-face-v3.png) kind by
  kind (the night blues, the gold), by rank of brightness within the kind, so Meshy's shading stays;
- the eyes the only light of their own (an emissive map on their red texels);
- the crown and the bident made apart in Blender (tools/meshy/hadesprops.py), the crown set on the hood, the right
  forearm brought forward and the bident along the fist's bore (its node "bident", for godrig.ts props);
- the marks for godrig.ts procRig: the arms `_arm`, the forearms and fists `_fore`, the robe and torso `_robe`.
The cloth cape comes after (thornouveau-cape.py).
Usage: Blender -b --factory-startup -P hadesprep.py -- body.glb out.glb sheet.png props-dir
"""
import sys, bpy, bmesh, numpy as np, colorsys
from mathutils import Vector, Matrix

src, dst, sheet, props = sys.argv[sys.argv.index("--") + 1:][:4]
TOP = 2.95
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.object.mode_set(mode="OBJECT")
o.name = "corps"
me = o.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
co = (co - [0, 0, lo[2]]) * (TOP / (hi[2] - lo[2]))
chest = co[(co[:, 2] > 1.75) & (co[:, 2] < 2.1) & (np.abs(co[:, 0]) < 0.35)]
co -= [(co[:, 0].min() + co[:, 0].max()) / 2, (chest[:, 1].min() + chest[:, 1].max()) / 2, 0]
me.vertices.foreach_set("co", co.ravel()); me.update()
V = co

# The painted matte finish.
mat = me.materials[0]
mat.name = "meshy"
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
for name in ("Normal", "Metallic", "Roughness"):
    for l in list(bsdf.inputs[name].links): nt.links.remove(l)
bsdf.inputs["Metallic"].default_value = 0.0
bsdf.inputs["Roughness"].default_value = 1.0
img = bsdf.inputs["Base Color"].links[0].from_node.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)


def hsv_of(rgb):
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = np.maximum(mx - mn, 1e-6)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return hue, (mx - mn) / np.maximum(mx, 1e-6), mx


def kinds_of(rgb, hue, sat, val):
    gold = (sat >= 0.35) & (hue >= 22) & (hue < 62) & (val > 0.25)
    red = (sat >= 0.5) & ((hue < 18) | (hue >= 340))
    night = ~gold & ~red & (((hue >= 190) & (hue < 280)) | (val < 0.12))
    return {"night": night, "gold": gold, "red": red}


# The sheet's colours, kind by kind, inside the figure (its warm grey ground and the cape's red left out).
S = bpy.data.images.load(sheet)
sw, sh = S.size
sp = np.array(S.pixels[:], dtype=np.float32).reshape(sh, sw, 4)[..., :3]
shue, ssat, sval = hsv_of(sp)
ground = (ssat < 0.12) & (sval > 0.45)
sk = kinds_of(sp, shue, ssat, sval)
lut = {}
for k in ("night", "gold"):
    m = sk[k] & ~ground
    v = sval[m]
    q = np.percentile(v, np.arange(101))
    bins = np.minimum((v * 32).astype(int), 31)
    cols = [sp[m][bins == b].mean(0) if (bins == b).sum() > 20 else None for b in range(32)]
    lut[k] = (q, cols)
    print("sheet", k, int(m.sum()), "px, median v", round(float(q[50]), 3), flush=True)

rgb = px[..., :3]
hue, sat, val = hsv_of(rgb)
tk = kinds_of(rgb, hue, sat, val)
TINT = {"night": np.array([1.0, 1.0, 1.0]), "gold": np.array([0.92, 0.82, 0.66])}  # gold toward bronze under the sun
for k in ("night", "gold"):
    m = tk[k]
    q, cols = lut[k]
    r = np.argsort(np.argsort(val[m])) / max(1, m.sum() - 1)
    nv = np.interp(r, np.linspace(0, 1, 101), q)
    ok = [i for i, c in enumerate(cols) if c is not None]
    centre = (np.array(ok) + 0.5) / 32
    col = np.stack([np.interp(nv, centre, [cols[i][j] for i in ok]) for j in range(3)], -1)
    col *= (nv / np.maximum(col.max(-1), 1e-3))[:, None]
    rgb[m] = np.clip(col * TINT[k], 0, 1)
    print("texture", k, int(m.sum()), "texels -> mean", np.round(rgb[m].mean(0), 3).tolist(), flush=True)
px[..., :3] = rgb

# The eyes' own light: their red texels, emissive.
em = np.zeros_like(px); em[..., 3] = 1
eyes = tk["red"]
em[eyes, :3] = np.array([1.0, 0.08, 0.04])
print("eye texels", int(eyes.sum()), flush=True)
img.pixels.foreach_set(px.ravel()); img.pack()
ei = bpy.data.images.new("hades_eyes", w, h); ei.pixels.foreach_set(em.ravel()); ei.pack()
tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = ei
uvn = bsdf.inputs["Base Color"].links[0].from_node.inputs["Vector"].links
if uvn: nt.links.new(uvn[0].from_socket, tn.inputs["Vector"])
nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.0

# The marks (godrig.ts procRig), part by part: Meshy's smart topology comes in loose parts.
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
lab = -np.ones(len(V), dtype=np.int64); n = 0
for v in bm.verts:
    if lab[v.index] >= 0: continue
    st = [v]; lab[v.index] = n
    while st:
        x = st.pop()
        for e in x.link_edges:
            y = e.other_vert(x)
            if lab[y.index] < 0: lab[y.index] = n; st.append(y)
    n += 1
bm.free()
cen = np.stack([np.bincount(lab, V[:, j], n) for j in range(3)], -1) / np.bincount(lab, minlength=n)[:, None]
pc = cen[lab]
LIMB, ELBOW, SHOULDER = 0.42, 1.78, 2.3
armpart = (np.abs(pc[:, 0]) > LIMB) & (pc[:, 2] > 1.0) & (pc[:, 2] < SHOULDER + 0.1)
armv = (np.abs(V[:, 0]) > LIMB) & (V[:, 2] > 1.0) & (V[:, 2] < SHOULDER + 0.05)
arm = (armpart | armv)
fore = arm & (V[:, 2] < ELBOW)
robe = ~arm & (V[:, 2] > 0.3) & (V[:, 2] < 2.3)
me.attributes.new("_robe", "FLOAT", "POINT").data.foreach_set("value", robe.astype(np.float32))
me.attributes.new("_arm", "FLOAT", "POINT").data.foreach_set("value", arm.astype(np.float32))
me.attributes.new("_fore", "FLOAT", "POINT").data.foreach_set("value", fore.astype(np.float32))
print("parts", n, "robe", int(robe.sum()), "arm", int(arm.sum()), "fore", int(fore.sum()), "of", len(V), flush=True)


def at(sel):
    P = V[sel]
    return P.mean(0) if sel.any() else None


# the right fist (-x, the sheet's left): its middle, where the bident's grip goes
rfist = (V[:, 0] < -0.7) & (V[:, 2] > 1.25) & (V[:, 2] < 1.6)
fist = at(rfist)
# His right forearm brought forward at the elbow and the fist's bore stood upright (the user, 15/12: « Comme pour Frigg,
# Hadès ne tient pas très bien sa lance »: hanging, the fist's bore ran across, the shaft only passed by it). As Odin's
# (odinarmure.py): the upper arm left hanging, the forearm turned to point forward, a little out and down, then turned
# on itself until the bore lies in his front-to-back plane, leaning forward only as lying across the forearm asks.
# shortcut: elbow, wrist and shoulder read off this Meshy run by eye on ortho views; measure again for a new run
ELB = np.array([-0.56, 0.06, 1.93])
WRI = np.array([-0.74, 0.05, 1.66])
UPPER = np.array([-0.42, 0.06, 2.2])
FORE_DIR = np.array([-0.2, -0.95, -0.24]); FORE_DIR /= np.linalg.norm(FORE_DIR)
up = (ELB - UPPER) / np.linalg.norm(ELB - UPPER)
d1 = (WRI - ELB) / np.linalg.norm(WRI - ELB)
Rm = np.array(Vector(d1.tolist()).rotation_difference(Vector(FORE_DIR.tolist())).to_matrix())
t = (V - ELB) @ up
near = np.linalg.norm((V - ELB) - np.outer(t, up), axis=1) < 0.4
sel = arm & (V[:, 0] < 0) & near & (t > -0.09)
wgt = np.clip((t + 0.045) / 0.09, 0, 1); wgt = wgt * wgt * (3 - 2 * wgt) * sel
fistv = sel & (V[:, 2] < WRI[2] - 0.03)
V = V + wgt[:, None] * ((V - ELB) @ Rm.T + ELB - V)
Pf = V[fistv] - V[fistv].mean(0)
Pf -= np.outer(Pf @ FORE_DIR, FORE_DIR)
bore = np.linalg.svd(Pf, full_matrices=False)[2][0]
if bore[2] < 0: bore = -bore
A_ = np.arctan2(-FORE_DIR[2], -FORE_DIR[1])
want = np.array([0.0, -np.sin(A_), np.cos(A_)])
want -= (want @ FORE_DIR) * FORE_DIR; want /= np.linalg.norm(want)
phi = np.arctan2(np.cross(bore, want) @ FORE_DIR, bore @ want)
tf = np.clip(((V - ELB) @ FORE_DIR) / np.linalg.norm(WRI - ELB), 0, 1)
tw = wgt * tf * tf * (3 - 2 * tf)
for i in np.flatnonzero(tw > 0):
    Rt = np.array(Matrix.Rotation(phi * tw[i], 3, Vector(FORE_DIR.tolist())))
    V[i] = Rt @ (V[i] - ELB) + ELB
me.vertices.foreach_set("co", V.ravel()); me.update()
fist = V[fistv].mean(0)
bore = want
print("forearm turned", int(sel.sum()), "vertices, twisted", round(float(np.degrees(phi)), 1), "deg; fist (grip)",
      np.round(fist, 3).tolist(), "bore", np.round(bore, 3).tolist(), "tilt", round(float(np.degrees(np.arccos(bore[2]))), 1), flush=True)
print("right fist", np.round(fist, 3).tolist(), "left hand", np.round(at((V[:, 0] > 0.7) & (V[:, 2] < 1.6)), 3).tolist(),
      "right elbow", np.round(at((V[:, 0] < -LIMB) & (np.abs(V[:, 2] - ELBOW) < 0.05)), 3).tolist(), flush=True)

# The crown and the bident (tools/meshy/hadesprops.py: body skull-to-sole 1.0).
SC = TOP * 0.97  # the hood's tip stands a little over the skull


def bring(path, name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [x for x in bpy.data.objects if x not in before]
    ob = next(x for x in new if x.type == "MESH")
    for x in new:
        if x is not ob: bpy.data.objects.remove(x, do_unlink=True)
    ob.parent = None; ob.name = name
    bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for v in ob.data.vertices: v.co *= SC
    return ob


cr = bring(f"{props}/hades-couronne.glb", "couronne")
# its band's bottom just over the eyes, as on the sheet (band at y 240, eyes at y 265: 0.02 of the height above them)
uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
lv = np.empty(len(me.loops), dtype=np.int64); me.loops.foreach_get("vertex_index", lv)
onred = eyes[np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1)]
ev = V[np.unique(lv[onred])]
ev = ev[ev[:, 2] > TOP * 0.8]
zc = float(ev[:, 2].max()) + 0.02 * TOP
print("eyes at", np.round(ev.mean(0), 3).tolist(), flush=True)
hood = V[(np.abs(V[:, 2] - zc) < 0.03) & (np.abs(V[:, 0]) < 0.4)]
off = Vector((0, float((hood[:, 1].min() + hood[:, 1].max()) / 2), float(zc - 0.02)))
for v in cr.data.vertices: v.co += off
print("crown band at", round(zc, 3), "crown top", round(max(v.co.z for v in cr.data.vertices), 3), flush=True)
bd = bring(f"{props}/hades-bident.glb", "bident")
# along the fist's bore through its middle, slid down it until its foot is just off the ground (the sheet's)
Rb = Vector((0, 0, 1)).rotation_difference(Vector(bore.tolist())).to_matrix()
for v in bd.data.vertices: v.co = Rb @ v.co + Vector(fist.tolist())
slide = (min(v.co.z for v in bd.data.vertices) - 0.02) / bore[2]
for v in bd.data.vertices: v.co -= Vector((bore * slide).tolist())
print("bident slid", round(float(slide), 3), "down its bore", flush=True)
print("bident tip", np.round(max((v.co[:] for v in bd.data.vertices), key=lambda c: c[2]), 3).tolist(),
      "foot", round(min(v.co.z for v in bd.data.vertices), 3), flush=True)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_apply=True, export_attributes=True)
print("->", dst)
