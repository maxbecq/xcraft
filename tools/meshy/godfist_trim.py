"""After godfist on a god whose sleeve ends in a rigid cuff (Osiris): the fist's wrist is sunk into the cuff, and
where the wrist bends, the mould's cut edge comes out through the cuff's wall. Those fist vertices, behind the cuff's
mouth and outside its inner radius, go; the rest of the fist's wrist stays inside the cuff. A disc of the fist's skin
closes the cuff a little behind its mouth, so the hollow sleeve does not show from above.
Usage: Blender -b --factory-startup -P godfist_trim.py -- in.glb out.glb ex,ey,ez wx,wy,wz sink [ex,ey,ez wx,wy,wz sink]
  per fist: the elbow and the --wrist given to godfist, and how far that wrist was sunk behind the cuff's mouth."""
import sys, bpy, bmesh, numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
o = bpy.data.objects["corps"]; me = o.data
M = np.array(o.matrix_world)
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
fm = {i for i, m in enumerate(me.materials) if m.name.startswith("poing")}
fist = np.zeros(len(V), bool)
for p in me.polygons:
    if p.material_index in fm: fist[list(p.vertices)] = True
kill = np.zeros(len(V), bool); caps = []
for k in range(2, len(a), 3):
    E, W = (np.array([float(x) for x in a[k + i].split(",")]) for i in (0, 1)); sink = float(a[k + 2])
    d = (W - E) / np.linalg.norm(W - E); mouth = W + d * sink
    rel = V - mouth; al = rel @ d; rad = np.linalg.norm(rel - np.outer(al, d), axis=1)
    band = ~fist & (al > -0.05) & (al < 0) & (rad < 0.12)
    rc = float(np.percentile(rad[band], 60))  # the cuff's (and sleeve's) radius just behind its mouth
    m = fist & (al < float(__import__("os").environ.get("TRIM_AL", "0.005"))) & (rad > 0.92 * rc) & (rad < 0.2)
    kill |= m
    caps.append((mouth - d * 0.04, d, 0.75 * rc))
    print("cuff r", round(rc, 3), "fist vertices off", int(m.sum()))
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.flatnonzero(kill)], context="VERTS")
uvl = bm.loops.layers.uv.active; Mi = np.linalg.inv(M)
fl = [(np.array(o.matrix_world @ l.vert.co), l[uvl].uv.copy()) for f in bm.faces if f.material_index in fm for l in f.loops]
FP = np.array([p for p, _ in fl])
for c, d, r in caps:
    e1 = np.cross(d, [0, 0, 1.0]); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1)
    pts = [c + r * (np.cos(t) * e1 + np.sin(t) * e2) for t in np.linspace(0, 2 * np.pi, 24, endpoint=False)]
    vs = [bm.verts.new(p @ Mi[:3, :3].T + Mi[:3, 3]) for p in pts]
    f = bm.faces.new(vs if np.dot(np.cross(pts[1] - pts[0], pts[2] - pts[0]), d) > 0 else vs[::-1])  # (facing out, toward the hand)
    f.material_index = min(fm); f.smooth = True
    uv = fl[int(np.argmin(np.linalg.norm(FP - c, axis=1)))][1]  # (the fist's skin nearest the cap)
    for l in f.loops: l[uvl].uv = uv
bm.to_mesh(me); bm.free()
bpy.ops.export_scene.gltf(filepath=a[1], export_format="GLB", export_image_format="AUTO", export_apply=True, export_attributes=True)
