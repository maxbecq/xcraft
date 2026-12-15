"""Athena's crest from a helmet found ready-made (the user, 15/12: « Cherche un modèle de cimier »): Mint's « Bronze
Crested Greek Helmet » (CC0, mint.gg), its red horsehair crest only, bent into the outline of the board's profile.
Each of its vertices keeps its place along the crest (front to back) and its height between the crest's foot and top
at that place; both are laid into the profile's own columns (cimier-profil.json, written by athena-prep.py
--crest-json: y, top z, foot z), so its silhouette from the side is the board's while its ridges and fall are Mint's.
Its breadth set to WIDTH, seen edge on from the front and back.
Written in Sculta's frame (X = y, Y = z, Z = x - x_mid), the one athena-prep.py --crest-glb reads and paints from the
profile.
With --native (the user, 15/12: « Prend la forme propre »): Mint's crest as it is, its longer arc and its tail down the
back, only scaled and set on her helmet: Mint's skull, as broad as her dome (DOME), its top on the dome's top.
Usage: Blender -b --factory-startup -P athena-cimier-mint.py -- casque.glb cimier-profil.json out.glb [--native]"""
import sys, json, bpy, bmesh, numpy as np

src, cols_path, dst = sys.argv[sys.argv.index("--") + 1:][:3]
WIDTH = 0.12
NATIVE = "--native" in sys.argv
DOME = dict(y=0.037, top=3.1 + 0.166 * 1.04, width=2 * 0.173 * 1.04)  # (athena-prep.py --dome: its centre and radii)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
ob = next(o for o in bpy.context.scene.objects if o.type == "MESH")
me = ob.data
me.transform(ob.matrix_world)
# its red: each face judged by its paint at its corners
tex = next(n.image for n in me.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and "diffuse" in n.image.name)
W, H = tex.size
px = np.empty(W * H * 4, np.float32); tex.pixels.foreach_get(px); px = px.reshape(H, W, 4)
uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
lc = px[np.clip((uv[:, 1] * H).astype(int), 0, H - 1), np.clip((uv[:, 0] * W).astype(int), 0, W - 1), :3]
bm = bmesh.new(); bm.from_mesh(me)
bm.faces.ensure_lookup_table()
red = []
for f in bm.faces:
    c = lc[[l.index for l in f.loops]].mean(0)
    if not (c[0] > 0.2 and c[0] > 2 * c[1] and c[0] > 2 * c[2]): red.append(f)
metal = np.array([tuple(v.co) for f in red for v in f.verts])
bmesh.ops.delete(bm, geom=red, context="FACES")
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)  # (its faces came apart at their UV seams)
# (bits of red elsewhere on the helmet, if any: only its largest piece kept)
bm.verts.ensure_lookup_table()
seen, parts = set(), []
for v in bm.verts:
    if v.index in seen: continue
    st, part = [v], []
    seen.add(v.index)
    while st:
        u = st.pop(); part.append(u)
        for e in u.link_edges:
            w = e.other_vert(u)
            if w.index not in seen: seen.add(w.index); st.append(w)
    parts.append(part)
parts.sort(key=len)
print("pieces", [len(p) for p in parts[-5:]], flush=True)
bmesh.ops.delete(bm, geom=[v for p in parts[:-1] for v in p], context="VERTS")
print("mint crest", len(bm.verts), "verts, pieces dropped", len(parts) - 1, flush=True)
co = np.array([tuple(v.co) for v in bm.verts])
if NATIVE:
    sc = DOME["width"] / (metal[:, 0].max() - metal[:, 0].min())
    top = metal[metal[:, 2] > metal[:, 2].max() - 0.02]
    p0 = np.array([(metal[:, 0].max() + metal[:, 0].min()) / 2, top[:, 1].mean(), metal[:, 2].max()])
    q = (co - p0) * sc + [0, DOME["y"], DOME["top"]]
    for v, p in zip(bm.verts, np.stack([q[:, 1], q[:, 2], q[:, 0]], 1)): v.co = p  # Sculta's frame
    bm.to_mesh(me); bm.free(); ob.matrix_world.identity(); me.update()
    print("native crest scale", round(sc, 3), "y", q[:, 1].min().round(3), q[:, 1].max().round(3), "z", q[:, 2].min().round(3),
          q[:, 2].max().round(3), "x", q[:, 0].min().round(3), q[:, 0].max().round(3), flush=True)
    bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", use_selection=True)
    sys.exit(0)
# Both crests are fans: each read in turns about a point under it (0 behind, 90 up, 180 in front), Mint's vertices
# keeping their turn and their depth between the fan's inner and outer edge at that turn. (Read in columns of y, Mint's
# long tail piled into the board's last columns and came out a hook.)
def polar(y, z, c):
    return np.degrees(np.arctan2(z - c[1], y - c[0])), np.hypot(y - c[0], z - c[1])
cM = ((co[:, 1].min() + co[:, 1].max()) / 2, co[:, 2].min() + 0.4 * (co[:, 2].max() - co[:, 2].min()))  # (under its arch, above its tail's end)
thM, rM = polar(co[:, 1], co[:, 2], cM)
print("mint centre", np.round(cM, 3), flush=True)
NB = 90
g = np.linspace(thM.min(), thM.max(), NB + 1); b = np.clip(np.searchsorted(g, thM) - 1, 0, NB - 1)
cen = (g[:-1] + g[1:]) / 2
def edges(vals, bins):
    lo = np.array([vals[bins == i].min() if (bins == i).any() else np.nan for i in range(NB)])
    hi = np.array([vals[bins == i].max() if (bins == i).any() else np.nan for i in range(NB)])
    ok = ~np.isnan(lo)
    k = np.ones(3) / 3
    sm = lambda a_: np.convolve(np.pad(np.interp(cen, cen[ok], a_[ok]), 1, mode="edge"), k, "valid")
    return sm(lo), sm(hi)
loM, hiM = edges(rM, b)
t = (thM - thM.min()) / (thM.max() - thM.min())
h = np.clip((rM - np.interp(thM, cen, loM)) / np.maximum(np.interp(thM, cen, hiM) - np.interp(thM, cen, loM), 1e-6), 0, 1)
# the board's fan: its columns (y, top z, foot z) read in turns about a point under them
cols = np.array(sorted(json.load(open(cols_path))["cols"]))
cA = ((cols[0, 0] + cols[-1, 0]) / 2, cols[:, 2].min() - 0.03)
def inside(y, z):
    return (y >= cols[0, 0]) & (y <= cols[-1, 0]) & (z >= np.interp(y, cols[:, 0], cols[:, 2])) & (z <= np.interp(y, cols[:, 0], cols[:, 1]))
TH = np.linspace(-90, 270, 1441); R = np.arange(0.005, 0.7, 0.002)
yy = cA[0] + np.cos(np.radians(TH))[:, None] * R; zz = cA[1] + np.sin(np.radians(TH))[:, None] * R
ins = inside(yy, zz)
hit = ins.any(1)
th_hit = TH[hit]
rlo = np.array([R[r_.argmax()] for r_ in ins[hit]]); rhi = np.array([R[len(R) - 1 - r_[::-1].argmax()] for r_ in ins[hit]])
thA = th_hit.min() + t * (th_hit.max() - th_hit.min())
rA = np.interp(thA, th_hit, rlo) + h * (np.interp(thA, th_hit, rhi) - np.interp(thA, th_hit, rlo))
yA, zA = cA[0] + np.cos(np.radians(thA)) * rA, cA[1] + np.sin(np.radians(thA)) * rA
print("mint turns", round(thM.min()), round(thM.max()), "board turns", th_hit.min(), th_hit.max(), flush=True)
x = co[:, 0] - (co[:, 0].max() + co[:, 0].min()) / 2
x *= WIDTH / max(x.max() - x.min(), 1e-6)
new = np.stack([yA, zA, x], 1)  # Sculta's frame
for v, p in zip(bm.verts, new): v.co = p
bm.to_mesh(me); bm.free()
ob.matrix_world.identity()
me.update()
print("crest y", round(yA.min(), 3), round(yA.max(), 3), "z", round(zA.min(), 3), round(zA.max(), 3), flush=True)
bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", use_selection=True)
