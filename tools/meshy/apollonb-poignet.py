"""Apollon B: the bow hand's bracer made clean where the common fist comes out of it (the user on v9g, 16/12: « Brassard à
nettoyer. », « Le brassard n'est pas propre. »). After godfist.py (run with --keep=_FORE, the fist set 4.5 cm inside the
bracer), Meshy's bracer ends in a ragged rim and the fist's cuff (Odin's glove cut at its wrist) pokes out through it
in flaps. Here:
- the bracer's last BAND along the forearm made a round tube about the forearm's line, its rim a little proud, nothing
  of it past its end;
- the fist, where it is still inside the bracer, drawn in within the tube, easing out to its own shape just past the
  bracer's end: the hand comes out of the bracer as from a sleeve.
Usage: Blender -b --factory-startup -P apollonb-poignet.py -- in.glb pose.json out.glb
  pose.json: apollonb-pose.py --godfist's (elbow, wrist = 4.5 cm inside the bracer's end)."""
import sys, json, bpy, numpy as np

src, pj, dst = sys.argv[sys.argv.index("--") + 1:][:3]
INSIDE = 0.045  # (apollonb-pose.py: the wrist given to godfist.py, this far inside the bracer's end)
BAND = 0.05     # the bracer's length made round, back from its end
RIM = 0.012     # its rim, the last of it, a little proud
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects["corps"]; me = o.data
M = np.array(o.matrix_world); Mi = np.linalg.inv(M)
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
J = json.load(open(pj))
E, W = np.array(J["elbow"]), np.array(J["wrist"])
f = (W - E) / np.linalg.norm(W - E)
END = float((W - E) @ f) + INSIDE

pi = next(i for i, m in enumerate(me.materials) if m.name.startswith("poing"))
fist = np.zeros(len(V), bool)
for p in me.polygons:
    if p.material_index == pi: fist[list(p.vertices)] = True
fo = np.zeros(len(V), np.float32)
if "_FORE" in me.attributes: me.attributes["_FORE"].data.foreach_get("value", fo)

al = (V - E) @ f
q = (V - E) - np.outer(al, f)
rad = np.linalg.norm(q, axis=1); dirn = q / np.maximum(rad, 1e-9)[:, None]
near = rad < 0.14
br = near & ~fist & (fo > 0.5) & (al > END - BAND) & (al < END + 0.06)
R = float(np.median(rad[br & (al < END - RIM)]))
br |= near & ~fist & (al > END - 0.03) & (al < END + 0.06) & (rad < 0.12)  # (bits of the old hand left at its rim)
# the tube: round, eased in from the bracer's own shape over its first centimetre, the rim proud by 6 mm
w = np.clip((al - (END - BAND)) / 0.01, 0, 1)
target = R + 0.006 * (al > END - RIM)
nr = rad + (target - rad) * w
na = np.minimum(al, END)
V[br] = E + np.outer(na[br], f) + dirn[br] * nr[br][:, None]
# the fist, where it is inside the bracer, drawn in within the tube: each slice of it across the forearm scaled whole
# about the forearm's line (clamping each vertex to a radius creased it); past the bracer's end it keeps its own shape
# (drawn in further out, the hand's heel crumpled, seen from above)
fi = near & fist & (al < END + 0.004)
allow = (R - 0.004) + np.clip((al - END) / 0.004, 0, 1) * 0.05
sl = np.round(al / 0.004).astype(int)
rmax = {k: rad[fi & (np.abs(sl - k) <= 1)].max() for k in np.unique(sl[fi])}
idx = np.nonzero(fi)[0]
sc = np.array([min(1.0, allow[i] / max(rmax[sl[i]], 1e-6)) for i in idx])
sq = idx[sc < 1]
V[idx] = E + np.outer(al[idx], f) + q[idx] * sc[:, None]
print("bracer round to", round(R, 3), ":", int(br.sum()), "vertices; fist drawn inside it:", len(sq), flush=True)

me.vertices.foreach_set("co", (V @ Mi[:3, :3].T + Mi[:3, 3]).ravel()); me.update()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="AUTO", export_apply=True,
                          export_attributes=True)
print("->", dst, flush=True)
