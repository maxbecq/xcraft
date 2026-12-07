"""Thor's helmet in a worn bronze, and his belt and wrist guards dressed after the brooch (07/12, the user, on the rigid
brooch's board: « Remettre une couleur de casque type "bronze fatigué" qui soit cohérente avec la fibule » ; « Recolorer
et texturer les protections de poignée et la ceinture en s'inspirant de la fibule : motifs et couleur et texture »).
Runs after thorfibule.py --modele (it needs the "fibule" object, its texture already brought to Thor's gold).
  --casque=1  worn bronze: the helmet's steel (its square of the atlas, thorhelmet.py) recoloured from its own light and
              dark, from a dark brown to the brooch's gold dulled, with a little verdigris in the darkest hollows
  --casque=2  the same, lighter, nearer the brooch's gold;  --casque=0  the helmet left as it is
  --bandes=1  the belt and the wrist guards: the brooch is drawn from the front (its own colours, no light) into a band
              image, and that band is wrapped round each of them in the atlas: round the body's axis for the belt, round
              the forearm's (its texels' main direction) for each guard. At every angle the band spans the part's own
              top and bottom there, so it follows the belt's points; it repeats a whole number of times round, its
              middle knot to the front.
Usage: Blender -b --factory-startup -P thorbronze.py -- in.glb out.glb [--casque=1] [--bandes=1]"""
import sys, math, os, bpy, numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
opt = lambda k, d: next((a.split("=", 1)[1] for a in args if a.startswith("--%s=" % k)), d)
CASQUE, BANDES = int(opt("casque", "1")), int(opt("bandes", "1"))
src, dst = [a for a in args if not a.startswith("--")][:2]
CX = 0.105  # the body's middle
RECT = (0.9385, 0.1340, 0.9950, 0.1905)  # the helmet's steel in the atlas (thorhelmet.py)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]; fb = bpy.data.objects["fibule"]
atlas = body.data.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
W, H = atlas.size; A = np.array(atlas.pixels[:], np.float32).reshape(H, W, 4); C = A[..., :3].copy()
fimg = fb.data.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
F = np.array(fimg.pixels[:], np.float32).reshape(-1, 4)[:, :3]; lumF = F.mean(1)
GOLD = np.median(F[lumF > np.percentile(lumF, 60)], 0)  # the brooch's own gold, in its lit parts
print("brooch gold", np.round(GOLD, 3))
vv, uu = np.mgrid[0:H, 0:W]; u = (uu + 0.5) / W; v = (vv + 0.5) / H  # pixels' row 0 is v = 0 in Blender
mx = C.max(-1); mn = C.min(-1)

if CASQUE:  # --- the helmet: its steel's light and dark kept, its colour bronze
    steel = (u > RECT[0]) & (u < RECT[2]) & (v > RECT[1]) & (v < RECT[3]) & (mx > 0.06)
    L = C[steel].mean(1); L = np.clip((L - np.percentile(L, 2)) / (np.percentile(L, 98) - np.percentile(L, 2)), 0, 1)
    # light enough: the game's metal shading darkens it much (a first try at half these looked black in the game)
    dark = np.array([(0.30, 0.19, 0.09), (0.40, 0.27, 0.12)][CASQUE - 1])
    lite = GOLD * (0.92, 1.0)[CASQUE - 1] + np.array([0.22, 0.20, 0.17]) * (0.15, 0.08)[CASQUE - 1]  # the gold dulled toward grey
    col = np.clip(dark + (lite - dark) * (L[:, None] ** 0.7), 0, 1)
    pat = np.clip(1 - L / 0.25, 0, 1)[:, None] * (0.25, 0.12)[CASQUE - 1]  # verdigris in the darkest
    C[steel] = col * (1 - pat) + np.array([0.20, 0.30, 0.24]) * pat
    print("helmet: %d texels bronze (%d)" % (steel.sum(), CASQUE))

if BANDES:
    # --- the band: the brooch seen from the front, emission of its texture, orthographic
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE'; sc.view_settings.view_transform = 'Standard'
    sc.render.film_transparent = True
    for o in bpy.data.objects: o.hide_render = o is not fb
    m = fb.data.materials[0]; nt = m.node_tree; em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(nt.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.outputs[0], em.inputs[0])
    nt.links.new(em.outputs[0], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0])
    co = np.array([fb.matrix_world @ Vector(p.co) for p in fb.data.vertices]); lo, hi = co.min(0), co.max(0)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = hi[0] - lo[0]
    cam.location = ((lo[0] + hi[0]) / 2, lo[1] - 3, (lo[2] + hi[2]) / 2); cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.render.resolution_x = 1200; sc.render.resolution_y = int(1200 * (hi[2] - lo[2]) / (hi[0] - lo[0]))
    tmp = dst + ".bande.png"; sc.render.filepath = tmp; bpy.ops.render.render(write_still=True)
    B = np.array(bpy.data.images.load(tmp).pixels[:], np.float32).reshape(sc.render.resolution_y, 1200, 4)
    os.remove(tmp); outn = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    nt.links.new(nt.nodes["Principled BSDF"].outputs[0], outn.inputs[0]); nt.nodes.remove(em)  # its own material back
    for o in bpy.data.objects: o.hide_render = False
    ys_, xs_ = np.nonzero(B[..., 3] > 0.5); B = B[ys_.min():ys_.max() + 1, xs_.min():xs_.max() + 1]
    hb, wb = B.shape[:2]; ASP = wb / hb; print("band %dx%d" % (wb, hb))
    # where the band's own edge is off the brooch (its rounded corners), the brooch's darkest gold
    B[..., :3] = np.where(B[..., 3:] > 0.5, B[..., :3], np.percentile(B[B[..., 3] > 0.5][:, :3], 30, axis=0))

    # --- each texel's place on the model, baked
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.cycles.device = 'CPU'
    bk = bpy.data.materials.new("bake"); bk.use_nodes = True; N, Lk = bk.node_tree.nodes, bk.node_tree.links
    for n in list(N): N.remove(n)
    out = N.new("ShaderNodeOutputMaterial"); e2 = N.new("ShaderNodeEmission"); Lk.new(e2.outputs[0], out.inputs[0])
    tc = N.new("ShaderNodeTexCoord"); Lk.new(tc.outputs["Object"], e2.inputs[0])
    tgt = N.new("ShaderNodeTexImage"); N.active = tgt
    tgt.image = bpy.data.images.new("P", W, H, alpha=True, float_buffer=True); tgt.image.colorspace_settings.name = 'Non-Color'
    saved = list(body.data.materials); body.data.materials.clear(); body.data.materials.append(bk)
    for o in bpy.data.objects: o.select_set(o is body)
    bpy.context.view_layer.objects.active = body
    sc.render.bake.margin = 0; sc.render.bake.target = 'IMAGE_TEXTURES'; bpy.ops.object.bake(type='EMIT')
    P = np.array(tgt.image.pixels[:], np.float32).reshape(H, W, 4); body.data.materials.clear()
    for mm in saved: body.data.materials.append(mm)
    on = P[..., 3] > 0.5; P = P[..., :3]

    def grow(mk, n, dom):
        for _ in range(n): mk = mk | (np.roll(mk, 1, 0) | np.roll(mk, -1, 0) | np.roll(mk, 1, 1) | np.roll(mk, -1, 1)) & dom
        return mk
    r, g, b = C[..., 0], C[..., 1], C[..., 2]
    sat = (mx - mn) / (mx + 1e-6); hue = np.degrees(np.arctan2(math.sqrt(3) * (g - b), 2 * r - g - b)) % 360
    gold = on & (sat > 0.62) & (hue > 36) & (hue < 62) & (mx > 0.25)
    gold = ~grow(~grow(gold, 3, on), 3, on) & on  # closed: the engraved lines inside the gold kept in it

    def wrap(mask, centre, axis, front, name):
        p = P[mask] - centre; t_ax = p @ axis; q = p - np.outer(t_ax, axis)
        f = front - axis * (front @ axis); f /= np.linalg.norm(f); s2 = np.cross(axis, f)
        th = np.arctan2(q @ s2, q @ f)  # 0 at the front
        rad = np.median(np.linalg.norm(q, axis=1))
        nb = 72; k = ((th + math.pi) / (2 * math.pi) * nb).astype(int) % nb
        lo_ = np.array([np.percentile(t_ax[k == i], 1) if (k == i).sum() > 20 else np.nan for i in range(nb)])
        hi_ = np.array([np.percentile(t_ax[k == i], 99) if (k == i).sum() > 20 else np.nan for i in range(nb)])
        for a_ in (lo_, hi_):  # bins with no texel: from their neighbours round the circle; then smoothed
            ok = ~np.isnan(a_); a_[:] = np.interp(np.arange(nb), np.flatnonzero(ok), a_[ok], period=nb)
            a_[:] = np.convolve(np.r_[a_[-2:], a_, a_[:2]], np.ones(5) / 5, "valid")
        h = float(np.median(hi_ - lo_)); rows = max(1, round(h / 0.17))  # about the brooch's own size: tall parts get rows
        n = max(1, round(2 * math.pi * rad / (h / rows * ASP)))
        s = (th / (2 * math.pi) * n + 0.5) % 1; t = np.clip((t_ax - lo_[k]) / (hi_[k] - lo_[k]), 0, 1) * rows % 1
        C[mask] = B[np.clip(((1 - t) * (hb - 1)).astype(int), 0, hb - 1), np.clip((s * (wb - 1)).astype(int), 0, wb - 1), :3]
        print("%s: %d texels, radius %.2f, height %.2f, %d band(s) round, %d row(s)" % (name, mask.sum(), rad, h, n, rows))

    z = P[..., 2]; dx = P[..., 0] - CX
    gold = grow(~grow(~gold, 6, on), 6, on) & gold  # opened: the robe's thin stripes left out
    belt = gold & (z > 1.95) & (z < 2.62) & (np.abs(dx) < 0.48) & ~((np.abs(dx) > 0.14) & (np.abs(dx) < 0.27) & (z < 2.2))  # not the robe's stripes' tops
    bc = np.median(P[belt], 0); wrap(belt, np.array([bc[0], bc[1], 0]), np.array([0, 0, 1.0]), np.array([0, -1.0, 0]), "belt")
    for sg, nm in ((-1, "right guard"), (1, "left guard")):
        g_ = gold & (z > 1.7) & (z < 2.8) & (dx * sg > 0.5)
        pts = P[g_]; c0 = pts.mean(0); ax = np.linalg.svd(pts[::50] - c0, full_matrices=False)[2][2]  # a ring: least spread along its axis
        if ax[2] < 0: ax = -ax
        wrap(g_, c0, ax, np.array([0, -1.0, 0]), nm)

A[..., :3] = C; atlas.pixels = A.ravel(); atlas.update(); atlas.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_apply=True, export_attributes=True)
print("->", dst)
