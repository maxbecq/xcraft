"""Athéna B3 v18 (validated by the user, 16/12: « Athena validée ») put in the game: at the old Athéna's height (the
crest's top at 3.588, `--echelle`, about the feet), its parts kept as made for godrig.ts RIGS.athena: the body
"corps" (marks _ARM, _FORE, _ROBE, _CAPE), the crest "cimier" (skinned by where it is, with the head), the spear
"lance" (whole on her right arm) and the shield "bouclier" (whole on her left forearm).
`--propre` (16/12, the user: « Il a encore quelques tâches blanches sur la robe »): on the body's base colour, the unused
texels round its UV islands (near-white by the robe, bled across its seams in the game) take their island's colours,
and light or orange texels on the robe islands' rims the navy just inside them.
Usage: Blender -b --factory-startup -P athena-jeu.py -- v18/athena.glb public/models/athena-meshy.glb [--echelle=k] [--propre]"""
import sys, bpy
import numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[:2]
k_ = float(next((a.split("=", 1)[1] for a in args if a.startswith("--echelle=")), 3.588 / 3.474))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in bpy.context.scene.objects:
    if o.parent is None: o.scale *= k_; o.location *= k_
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def box(a, r):
    """Sum of `a` over a (2r+1)² window round each texel (integral image, edges clamped)."""
    p = np.pad(a, ((r + 1, r), (r + 1, r)), mode="edge").cumsum(0).cumsum(1)
    return p[2 * r + 1:, 2 * r + 1:] - p[:-2 * r - 1, 2 * r + 1:] - p[2 * r + 1:, :-2 * r - 1] + p[:-2 * r - 1, :-2 * r - 1]


def covered(name, w, h):
    """Texels whose centre lies under a UV face of material `name`."""
    cov = np.zeros((h, w), bool)
    for o in bpy.data.objects:
        if o.type != "MESH" or name not in [m.name for m in o.data.materials if m]: continue
        me = o.data
        mi = [m.name if m else "" for m in me.materials].index(name)
        uv = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers.active.data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2) * (w, h)
        for p in me.polygons:
            if p.material_index != mi: continue
            ix = list(p.loop_indices)
            for a, b, c in ((ix[0], ix[k], ix[k + 1]) for k in range(1, len(ix) - 1)):
                P = uv[[a, b, c]]
                x0, y0 = np.floor(P.min(0) - 1).astype(int).clip(0, (w - 1, h - 1))
                x1, y1 = np.ceil(P.max(0) + 1).astype(int).clip(0, (w - 1, h - 1))
                X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
                (ax, ay), (bx, by), (cx, cy) = P
                d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
                if abs(d) < 1e-9: continue
                l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / d
                l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / d
                cov[y0:y1 + 1, x0:x1 + 1] |= (l1 >= 0) & (l2 >= 0) & (l1 + l2 <= 1)
    return cov


if "--propre" in args:
    # The specks were seam bleed: texels round the robe's islands, unused, near-white, sampled across the seam in the
    # game. Each island's colours are carried out over the unused texels round it (8 texels), none of its own changed.
    m = bpy.data.materials["meshy"]
    img = next(n.image for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.outputs[0].links and n.outputs[0].links[0].to_socket.name == "Base Color")
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)  # rows from the bottom, as UVs
    rgb = px[..., :3]
    cov = covered("meshy", w, h)
    inside = int(cov.sum())
    # Their own edges first: a texel within 3 of an island's edge that is light or orange against the robe's navy just
    # inside it takes that navy (Meshy painted some island rims so).
    edge = cov & (box((~cov).astype(np.float32), 3) > 0)
    core = (cov & ~edge).astype(np.float32)
    n = box(core, 5)
    mean = np.stack([box(rgb[..., c] * core, 5) for c in range(3)], 2) / np.maximum(n, 1)[..., None]
    navy = (mean[..., 2] > mean[..., 0] + 0.12) & (mean.mean(2) < 0.36) & (n > 8)
    odd = ((rgb.min(2) > 0.45) & (rgb.max(2) - rgb.min(2) < 0.4)) | (rgb[..., 0] > rgb[..., 2] + 0.1)  # light, or orange
    rim = edge & navy & odd & (np.abs(rgb - mean).sum(2) > 0.25)
    rgb[rim] = mean[rim]
    for _ in range(8):
        k = cov.astype(np.float32)
        n = box(k, 1)
        grow = ~cov & (n > 0)
        mean = np.stack([box(rgb[..., c] * k, 1) for c in range(3)], 2) / np.maximum(n, 1)[..., None]
        rgb[grow] = mean[grow]
        cov |= grow
    img.pixels[:] = px.ravel()
    print("propre:", inside, "texels on the model,", int(rim.sum()), "rim texels repainted,", int(cov.sum()) - inside, "padded round them", flush=True)
for o in bpy.context.scene.objects:
    if o.type == "MESH": print(o.name, [m.name for m in o.data.materials], flush=True)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
print("scale", round(k_, 4), "->", dst, flush=True)
