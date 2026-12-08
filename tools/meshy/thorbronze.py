"""Thor's helmet in a worn bronze, and his belt and wrist guards dressed after the brooch (07/12, the user, on the rigid
brooch's board: « Remettre une couleur de casque type "bronze fatigué" qui soit cohérente avec la fibule » ; « Recolorer
et texturer les protections de poignée et la ceinture en s'inspirant de la fibule : motifs et couleur et texture »).
Runs after thorfibule.py --modele (it needs the "fibule" object, its texture already brought to Thor's gold).
  --casque=1  worn bronze: the helmet's steel (its square of the atlas, thorhelmet.py) recoloured from its own light and
              dark, from a dark brown to the brooch's gold dulled, with a little verdigris in the darkest hollows
  --casque=2  the same, lighter, nearer the brooch's gold;  --casque=3  lighter still (07/12, the user: « Version plus
              claire à éclaircir encore »);  --casque=0  the helmet left as it is
  --bandes=1  the belt and the wrist guards: the brooch is drawn from the front (its own colours, no light) into a band
              image, and that band is wrapped round each of them in the atlas: round the body's axis for the belt, round
              the forearm's (its texels' main direction) for each guard. At every angle the band spans the part's own
              top and bottom there, so it follows the belt's points; it repeats a whole number of times round, its
              middle knot to the front.
  --manche=1  the hammer's shaft: the band down it, its gold strands on the dark shaft
  --manchette=1  a regular cuff over each guard (cuff()), along the forearm (a cylinder fitted to the guard), over its skin too;  --brille=1.3  the guards brighter;  --niveau=g|d|gd  a guard's top edge levelled at its highest all round (g: Thor's left)
Usage: Blender -b --factory-startup -P thorbronze.py -- in.glb out.glb [--casque=1] [--bandes=1] [--brille=1] [--niveau=]"""
import sys, math, os, bpy, numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
opt = lambda k, d: next((a.split("=", 1)[1] for a in args if a.startswith("--%s=" % k)), d)
CASQUE, BANDES = int(opt("casque", "1")), int(opt("bandes", "1"))
BRILLE = float(opt("brille", "1"))  # the guards' gold made brighter: its darks lifted, its whole raised
MANCHE = int(opt("manche", "0"))
CLAIR = int(opt("clair", "0"))
TISSU = opt("tissu", "")  # the robe's white cloth, to try (tissu()): 1 to 6  # 1: helmet, belt and brooch as light as the cuffs (BRILLE)  # 1: the hammer's shaft dressed in the brooch's interlace
MANCHETTE = int(opt("manchette", "0"))  # 1: a regular cuff over each guard (cuff())
NIVEAU = {"g": (1,), "d": (-1,), "gd": (-1, 1), "": ()}[opt("niveau", "")]  # guards whose top edge is levelled: g Thor's left
src, dst = [a for a in args if not a.startswith("--")][:2]
CX = 0.105  # the body's middle
FOREARM = {-1: (np.array([-0.62, 0.25, 2.55]), np.array([-0.83, -0.05, 2.18])), 1: (np.array([0.85, 0.25, 2.5]), np.array([0.9, 0.03, 1.8]))}  # elbow, hand (godrig.ts thor grasp/hands/fore, z up)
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
    dark = np.array([(0.30, 0.19, 0.09), (0.40, 0.27, 0.12), (0.52, 0.37, 0.17)][CASQUE - 1])
    lite = GOLD * (0.92, 1.0, 1.08)[CASQUE - 1] + np.array([0.22, 0.20, 0.17]) * (0.15, 0.08, 0.06)[CASQUE - 1]  # the gold dulled toward grey
    col = np.clip(dark + (lite - dark) * (L[:, None] ** 0.7), 0, 1)
    pat = np.clip(1 - L / 0.25, 0, 1)[:, None] * (0.25, 0.12, 0.06)[CASQUE - 1]  # verdigris in the darkest
    C[steel] = col * (1 - pat) + np.array([0.20, 0.30, 0.24]) * pat
    if CLAIR:  # 07/12, the user, of the cuffs: « éclaircir les autres couleurs pour être cohérent : casque, ceinture, fibule »
        C[steel] = np.clip(C[steel] ** (1 / BRILLE) * BRILLE ** 0.5, 0, 1)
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

    nb = 72
    def cyl(p, centre, axis, front):  # angle round the axis (0 at the front), height along it, distance from it
        p = p - centre; t_ax = p @ axis; q = p - np.outer(t_ax, axis)
        f = front - axis * (front @ axis); f /= np.linalg.norm(f); s2 = np.cross(axis, f)
        th = np.arctan2(q @ s2, q @ f); return th, t_ax, np.linalg.norm(q, axis=1), ((th + math.pi) / (2 * math.pi) * nb).astype(int) % nb
    def bins(k, val, pc, least=20):  # a percentile of val in each angle bin; empty bins from their neighbours, then smoothed
        a_ = np.array([np.percentile(val[k == i], pc) if (k == i).sum() > least else np.nan for i in range(nb)])
        ok = ~np.isnan(a_); a_ = np.interp(np.arange(nb), np.flatnonzero(ok), a_[ok], period=nb)
        return np.convolve(np.r_[a_[-2:], a_, a_[:2]], np.ones(5) / 5, "valid")
    def wrap(mask, centre, axis, front, name, top=None):
        th, t_ax, rr, k = cyl(P[mask], centre, axis, front); rad = np.median(rr)
        lo_ = bins(k, t_ax, 1); hi_ = bins(k, t_ax, 99) if top is None else np.full(nb, top)
        h = float(np.median(hi_ - lo_)); rows = max(1, round(h / 0.17))  # about the brooch's own size: tall parts get rows
        n = max(1, round(2 * math.pi * rad / (h / rows * ASP)))
        s = (th / (2 * math.pi) * n + 0.5) % 1; t = np.clip((t_ax - lo_[k]) / (hi_[k] - lo_[k]), 0, 1) * rows % 1
        c = B[np.clip(((1 - t) * (hb - 1)).astype(int), 0, hb - 1), np.clip((s * (wb - 1)).astype(int), 0, wb - 1), :3]
        if ("guard" in name or CLAIR) and BRILLE != 1:  # 07/12, the user, of the guard: « tenter de rendre plus brillant »
            c = np.clip(c ** (1 / BRILLE) * BRILLE ** 0.5, 0, 1)
        C[mask] = c
        print("%s: %d texels, radius %.2f, height %.2f, %d band(s) round, %d row(s)" % (name, mask.sum(), rad, h, n, rows))

    def cuff(mask, centre, axis, name):
        """A regular cuff over the guard (07/12, the user: « forme du protège poignet à rendre cohérente tout autour du
        poignet »): at each of a few heights an oval round the guard's outermost (its plates and the « décroché »
        included, so the level is kept all round and nothing of it shows through), the heights' ovals smoothed into
        one profile; a rounded rim at each end, turned in a little. It keeps its own material, as the
        brooch does, the brooch's band round it, and the game's rig moves it with the forearm by where it is. Tried
        first: the guard's points brought onto an oval (ragged edges), a cuff from the wrist's size with the guard
        pressed in under it or cut out (spikes past its ends, a torn wrist, holes)."""
        front = np.array([0, -1.0, 0]); f = front - axis * (front @ axis); f /= np.linalg.norm(f); s2 = np.cross(axis, f)
        th, t_, r_, k_ = cyl(P[mask], centre, axis, front)
        t0, t1 = np.percentile(t_, 0.2), np.percentile(t_, 99.9) + 0.01; NS = 6; ed = np.linspace(t0, t1, NS + 1)
        co = np.array([fit(bins(k_[sl], r_[sl], 98, 5)) for sl in [(t_ >= a0) & (t_ <= a1) for a0, a1 in zip(ed[:-1], ed[1:])]])
        co[:, 3:] = co[:, 3:].mean(0)  # one offset from the forearm's axis for all heights: a straight sleeve along the forearm, not leaning across it
        aa = np.linspace(-math.pi, math.pi, 64, endpoint=False)
        prof = co @ np.column_stack([np.ones_like(aa), np.cos(2 * aa), np.sin(2 * aa), np.cos(aa), np.sin(aa)]).T  # slices x angles
        vco = np.array([vx.co[:] for vx in body.data.vertices]); thv, tv, rv, _ = cyl(vco, centre, axis, front)
        kv = ((thv + math.pi) / (2 * math.pi) * 64).astype(int) % 64
        for i_, (a0, a1) in enumerate(zip(ed[:-1], ed[1:])):  # the forearm's own skin under it too: none of it showing through
            sk = (tv >= a0 - 0.02) & (tv <= a1 + 0.02) & (rv < prof[i_][kv] * 1.4)  # the arm, not the chest or the robe beside it
            top_ = np.full(64, -1.0); np.maximum.at(top_, kv[sk], rv[sk]); prof[i_] = np.maximum(prof[i_], top_ + 0.006)
        M64 = np.column_stack([np.ones_like(aa), np.cos(2 * aa), np.sin(2 * aa), np.cos(aa), np.sin(aa)])
        co = np.array([np.linalg.lstsq(M64, row, rcond=None)[0] for row in prof])  # an oval again, round guard and skin
        co[:, 0] += np.array([max(0, np.percentile(row - M64 @ c_, 92)) for row, c_ in zip(prof, co)])  # out over nearly all of them
        co[:, 3:] = co[:, 3:].mean(0); prof = co @ M64.T
        m_ = prof.mean(1, keepdims=True); prof = m_ + np.clip(prof - m_, -0.2 * m_, 0.2 * m_)  # each an oval, never pinched into an 8
        prof[0] = np.maximum(prof[0], prof[1] * 0.85)  # the lowest slice has few points: not narrower than the next one tapered
        prof = np.maximum.accumulate(prof, 0)  # widening to the elbow: no waist
        mids = (ed[:-1] + ed[1:]) / 2; NA, RIM, LIP = 64, 0.025, 0.01
        a_ = np.linspace(-math.pi, math.pi, NA + 1)
        def R(t):  # the profile at height t, every angle, a little out
            pos = np.clip(np.interp(t, mids, np.arange(NS)), 0, NS - 1); i0 = int(pos); i1 = min(i0 + 1, NS - 1); w = pos - i0
            row = prof[i0] * (1 - w) + prof[i1] * w; return np.interp(a_, np.linspace(-math.pi, math.pi, 64, endpoint=False), row, period=2 * math.pi) + 0.008
        rings = [(t0, R(t0) - 0.015), (t0, R(t0) + LIP * 0.4), (t0 + RIM * 0.3, R(t0) + LIP * 0.8), (t0 + RIM, R(t0 + RIM) + LIP * 0.2)]
        rings += [(t, R(t)) for t in np.linspace(t0 + RIM, t1 - RIM, 9)[1:-1]]
        rings += [(t1 - RIM, R(t1 - RIM) + LIP * 0.2), (t1 - RIM * 0.3, R(t1) + LIP * 0.8), (t1, R(t1) + LIP * 0.4), (t1, R(t1) - 0.015)]
        V = np.concatenate([centre + np.outer(np.full(NA + 1, t), axis) + np.outer(rr * np.cos(a_), f) + np.outer(rr * np.sin(a_), s2) for t, rr in rings])
        n_r = len(rings); me = bpy.data.meshes.new(name)
        me.from_pydata(V.tolist(), [], [(r * (NA + 1) + j, r * (NA + 1) + j + 1, (r + 1) * (NA + 1) + j + 1, (r + 1) * (NA + 1) + j) for r in range(n_r - 1) for j in range(NA)])
        me.update(); uvl = me.uv_layers.new(name="UVMap"); band0, band1 = 3, n_r - 4
        for poly in me.polygons:
            poly.use_smooth = True; rs = [me.loops[li].vertex_index // (NA + 1) for li in poly.loop_indices]
            for li in poly.loop_indices:
                r, j = divmod(me.loops[li].vertex_index, NA + 1)
                inband = min(rs) >= band0 and max(rs) <= band1
                uvl.data[li].uv = (j / NA * 2, 0.06 + 0.94 * 2 * (rings[r][0] - rings[band0][0]) / (rings[band1][0] - rings[band0][0])) if inband else (j / NA * 2, 0.02)
        ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); ob.parent = body.parent; ob.matrix_world = body.matrix_world.copy()
        ob.data.materials.append(cuff_material())
        print("%s cuff: %.3f to %.3f along the forearm, radius %.3f to %.3f" % (name, t0, t1, prof[0].mean(), prof[-1].mean()))
    cuff_store = {}
    def cuff_material():
        if "m" in cuff_store: return cuff_store["m"]
        b_ = np.clip(B[..., :3] ** (1 / BRILLE) * BRILLE ** 0.5, 0, 1)
        img = np.zeros((hb + hb // 15, wb, 4), np.float32); img[..., 3] = 1
        img[:hb // 15, :, :3] = np.clip(GOLD * 1.05, 0, 1)  # the rims' plain gold, v 0..0.06
        img[hb // 15:, :, :3] = b_  # B's rows are Blender's, bottom-up
        im = bpy.data.images.new("manchette", wb, img.shape[0]); im.pixels = img.ravel(); im.pack()
        m = fb.data.materials[0].copy(); m.name = "manchette"
        m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image = im
        cuff_store["m"] = m; return m
    def fit(val):  # a value per angle bin kept to its mean, oval and offset (Fourier terms 0, 2 then 1)
        th = (np.arange(nb) + 0.5) / nb * 2 * math.pi - math.pi; M = np.column_stack([np.ones(nb), np.cos(2 * th), np.sin(2 * th), np.cos(th), np.sin(th)])
        return np.linalg.lstsq(M, val, rcond=None)[0]
    z = P[..., 2]; dx = P[..., 0] - CX
    gold = grow(~grow(~gold, 6, on), 6, on) & gold  # opened: the robe's thin stripes left out
    belt = gold & (z > 1.95) & (z < 2.62) & (np.abs(dx) < 0.48) & ~((np.abs(dx) > 0.14) & (np.abs(dx) < 0.27) & (z < 2.2))  # not the robe's stripes' tops
    bc = np.median(P[belt], 0); wrap(belt, np.array([bc[0], bc[1], 0]), np.array([0, 0, 1.0]), np.array([0, -1.0, 0]), "belt")
    for sg, nm in ((-1, "right guard"), (1, "left guard")):
        g_ = gold & (z > 1.7) & (z < 2.8) & (dx * sg > 0.5)
        pts = P[g_]; c0 = pts.mean(0); ax = np.linalg.svd(pts[::50] - c0, full_matrices=False)[2][2]  # a ring: least spread along its axis
        if ax[2] < 0: ax = -ax
        top = None
        if sg in NIVEAU:  # its top edge at its highest all round (07/12, the user, of the left guard: « Forme étrange du
            # protège poignée qui fait un décroché soudain vers le haut. Garder ce niveau haut tout autour du bras. »):
            # the forearm's skin up to that level becomes guard, lifted out to the guard's own surface, painted with it
            th, t_ax, rr, k = cyl(P[g_], c0, ax, np.array([0, -1.0, 0])); lo_ = bins(k, t_ax, 1); rg = bins(k, rr, 50)
            top = float(np.percentile(bins(k, t_ax, 99), 90))
            cand = on & ~g_ & (dx * sg > 0.35) & (z > 1.5) & (z < 3.0) & (sat > 0.2) & (hue < 70)  # skin, not robe or cape
            th2, t2, r2, k2 = cyl(P[cand], c0, ax, np.array([0, -1.0, 0]))
            add = (t2 > bins(k, t_ax, 50)[k2]) & (t2 <= top) & (r2 < rg[k2] * 1.2)  # above the guard's middle: not the hand; not the elbow's fold
            ys_, xs_ = np.nonzero(cand); g_[ys_[add], xs_[add]] = True
            vco = np.array([vx.co[:] for vx in body.data.vertices])
            th3, t3, r3, k3 = cyl(vco, c0, ax, np.array([0, -1.0, 0]))
            lift = (vco[:, 0] - CX) * sg > 0.35
            lift &= (vco[:, 2] > 1.5) & (vco[:, 2] < 3.0) & (t3 >= lo_[k3] + 0.01) & (t3 <= top) & (r3 < rg[k3]) & (r3 > rg[k3] * 0.5)
            q3 = vco - c0 - np.outer(t3, ax); vco[lift] += q3[lift] * (rg[k3[lift]] / r3[lift] - 1)[:, None]
            body.data.vertices.foreach_set("co", vco.ravel()); body.data.update()
            print("%s: top edge levelled at %.3f (was %.3f to %.3f), %d texels and %d points added" % (nm, top, bins(k, t_ax, 99).min(), bins(k, t_ax, 99).max(), add.sum(), lift.sum()))
        wrap(g_, c0, ax, np.array([0, -1.0, 0]), nm, top)
        if MANCHETTE:  # along the forearm itself (07/12, the user, of the first cuff: « Mal fait, c'est en travers de son poignet »):
            # the axis the guard's points lie round best, a cylinder fitted to them (directions tried over the half sphere)
            q0 = pts[::max(1, len(pts) // 3000)] - c0; best = (1e9, None, None)
            for z_ in np.linspace(0, 1, 40):
                for ph in np.linspace(0, 2 * math.pi, max(1, int(80 * math.sqrt(1 - z_ * z_))), endpoint=False):
                    a3 = np.array([math.sqrt(1 - z_ * z_) * math.cos(ph), math.sqrt(1 - z_ * z_) * math.sin(ph), z_])
                    e1 = np.cross(a3, [0.3, 0.5, 0.8]); e1 /= np.linalg.norm(e1); e2 = np.cross(a3, e1); x_, y_ = q0 @ e1, q0 @ e2
                    sol = np.linalg.lstsq(np.column_stack([2 * x_, 2 * y_, np.ones_like(x_)]), x_ * x_ + y_ * y_, rcond=None)[0]
                    d2 = np.hypot(x_ - sol[0], y_ - sol[1]); rad_ = math.sqrt(max(1e-6, sol[2] + sol[0] ** 2 + sol[1] ** 2))
                    if d2.std() / rad_ < best[0]: best = (d2.std() / rad_, a3, c0 + sol[0] * e1 + sol[1] * e2)
            fa, fc = best[1], best[2]; fa = fa if fa @ (FOREARM[sg][0] - FOREARM[sg][1]) > 0 else -fa  # towards the elbow
            print("%s: cylinder axis %s through %s (spread %.3f), %.0f degrees from the rig's forearm" % (nm, fa.round(3), fc.round(3), best[0],
                  math.degrees(math.acos(abs(fa @ (FOREARM[sg][0] - FOREARM[sg][1])) / np.linalg.norm(FOREARM[sg][0] - FOREARM[sg][1])))))
            cuff(g_, fc, fa, nm)

def tissu(kind):
    """The robe's white, less flat (07/12, the user: « le blanc de sa cape que je trouve un peu trop tarte. Propose moi
    des choses : varier les textures, les matériaux »; the plain white of white.jpg kept, sober, white and gold):
      1 linen: ivory, a fine weave;  2 wool: a warm cream, a coarser weave, matte;  3 linen and a fine light-gold braid
      round the hem;  4 damask: pearl white, the brooch's interlace woven white on white, a little sheen;  5 satin: a
      soft sheen, no grain;  6 ivory going down to a dusty sand at the hem, as worn.
    The weave is drawn in the model's own space (its threads level and upright), so it runs on over the texture's seams.
    Its shading kept, the whole held light and a little warm: a pale grey without colour is taken for steel in the game."""
    lum = C.mean(-1); robe = on & (lum > 0.55) & ((mx - mn) < 0.1) & (P[..., 2] < 2.9)  # the white cloth, not skin or gold
    ys_, xs_ = np.nonzero(robe); p_ = P[robe]; c = C[robe]; sh_ = c.mean(1, keepdims=True) / np.percentile(c.mean(1), 90)
    zlo, zhi = np.percentile(p_[:, 2], 1), np.percentile(p_[:, 2], 99); down = np.clip((zhi - p_[:, 2]) / (zhi - zlo), 0, 1)[:, None]
    ang = np.arctan2(p_[:, 1] - np.median(p_[:, 1]), p_[:, 0] - CX); along = ang * 0.45  # round the body, about the model's units
    def weave(period, amp):  # threads: across (z) and round (along); each crossing raised a little
        a_ = np.sin(2 * math.pi * p_[:, 2] / period); b_ = np.sin(2 * math.pi * along / period)
        return (1 + amp * (0.6 * a_ * b_ + 0.4 * np.sign(a_ * b_) * np.abs(a_ * b_) ** 0.5))[:, None]
    base = {**{c_: (0.97, 0.96, 0.93) for c_ in "ABCDEF"}, "1": (0.96, 0.93, 0.86), "2": (0.94, 0.89, 0.79), "3": (0.96, 0.93, 0.86), "4": (0.97, 0.96, 0.93), "5": (0.98, 0.96, 0.92), "6": (0.96, 0.93, 0.86)}[kind]
    col = np.array(base) * np.clip(sh_, 0.55, 1.05)
    if kind in "13": col *= weave(0.014, 0.035)
    if kind == "2":  # felted wool: no threads to beat with the texels, a soft cloud of fibre at a few sizes
        rng = np.random.default_rng(7); fl = np.zeros(len(p_))
        for _ in range(24):
            d3 = rng.normal(size=3); d3 /= np.linalg.norm(d3); fl += np.sin(p_ @ d3 * 2 * math.pi / rng.uniform(0.015, 0.07) + rng.uniform(0, 6.3))
        col *= (1 + 0.025 * fl / math.sqrt(12))[:, None]
    if kind == "4":  # the brooch's knot, white on white, in rows round the skirt
        hgt = 0.34; t_ = (p_[:, 2] % hgt) / hgt; s_ = (along / (hgt * ASP)) % 1
        k_ = B[np.clip(((1 - t_) * (hb - 1)).astype(int), 0, hb - 1), np.clip((s_ * (wb - 1)).astype(int), 0, wb - 1), :3].mean(1)
        col *= (0.93 + 0.08 * np.clip((k_ - 0.3) / 0.3, 0, 1))[:, None]
    if kind == "6": col = col * (1 - down ** 2.2) + col * np.array([0.86, 0.79, 0.66]) * down ** 2.2
    if kind == "3":  # a fine braid round the hem: the brooch's band, small, just above the robe's foot at each angle
        k = ((ang + math.pi) / (2 * math.pi) * nb).astype(int) % nb; foot = bins(k, p_[:, 2], 2)
        hgt = 0.12; t_ = (p_[:, 2] - foot[k] - 0.04) / hgt; band = (t_ > 0) & (t_ < 1)
        s_ = (along / (hgt * ASP)) % 1
        g_ = B[np.clip(((1 - t_[band]) * (hb - 1)).astype(int), 0, hb - 1), np.clip((s_[band] * (wb - 1)).astype(int), 0, wb - 1), :3]
        col[band] = np.clip(g_ ** (1 / BRILLE) * BRILLE ** 0.5, 0, 1)
    k = ((ang + math.pi) / (2 * math.pi) * nb).astype(int) % nb; foot = bins(k, p_[:, 2], 2); up_ = p_[:, 2] - foot[k]
    front_ = (p_[:, 1] < np.median(p_[:, 1])) & (np.abs(p_[:, 0] - CX) < 0.21)  # the tabard between the two gold lines
    def knot(hgt, x0=0.0):  # the brooch's knot in rows round the robe: its lightness, 0 dark to 1 its gold strands
        t_ = (p_[:, 2] % hgt) / hgt; s_ = (along / (hgt * ASP) + x0) % 1
        return np.clip((B[np.clip(((1 - t_) * (hb - 1)).astype(int), 0, hb - 1), np.clip((s_ * (wb - 1)).astype(int), 0, wb - 1), :3].mean(1) - 0.3) / 0.3, 0, 1)
    gold_ = np.clip(GOLD ** (1 / BRILLE) * BRILLE ** 0.5, 0, 1)
    # bolder, to read in the game (07/12, the user, of 1 to 6: « fais des variantes plus tranchées, qui se voient en jeu »)
    if kind == "A":  # a broad gold border round the foot, the brooch's band in it, a plain gold rail over it
        hgt = 0.34; band = (up_ > 0.03) & (up_ < 0.03 + hgt); rail = (up_ >= 0.03 + hgt) & (up_ < 0.06 + hgt)
        t_ = (up_[band] - 0.03) / hgt; s_ = (along[band] / (hgt * ASP)) % 1
        g_ = B[np.clip(((1 - t_) * (hb - 1)).astype(int), 0, hb - 1), np.clip((s_ * (wb - 1)).astype(int), 0, wb - 1), :3]
        col[band] = np.clip(g_ ** (1 / BRILLE) * BRILLE ** 0.5, 0, 1); col[rail] = gold_
    if kind == "B":  # two tones: the tabard white, the skirt round it a deep ivory, a gold rail at the foot
        col[~front_] *= np.array([0.86, 0.76, 0.58]); col[(up_ > 0.03) & (up_ < 0.09)] = gold_
    if kind == "C":  # damask in pale gold over the whole robe, large
        kn = knot(0.5)[:, None]; col = col * (1 - 0.85 * kn) + gold_ * 0.85 * np.clip(sh_, 0.6, 1.05) * 0.85 * kn
    if kind == "D":  # the knot woven in a pale blue-grey on the white (blue kept under 1.5 red: not taken for team paint)
        kn = knot(0.5)[:, None]; col = col * (1 - 0.6 * kn) + np.array([0.56, 0.63, 0.76]) * np.clip(sh_, 0.6, 1.05) * 0.6 * kn
    if kind == "E":  # white at the waist to a deep ochre at the foot
        dn = down ** 1.4; col = col * (1 - dn) + col * np.array([0.72, 0.55, 0.32]) * dn
    if kind == "F":  # thick wool: a heavy fibre and broad folds down it, shaded in
        rng = np.random.default_rng(11); fl = np.zeros(len(p_))
        for _ in range(24):
            d3 = rng.normal(size=3); d3 /= np.linalg.norm(d3); fl += np.sin(p_ @ d3 * 2 * math.pi / rng.uniform(0.04, 0.12) + rng.uniform(0, 6.3))
        folds = np.sin(ang * 9 + 0.6 * np.sin(p_[:, 2] * 2.1)) * (0.35 + 0.65 * down[:, 0])
        col = col * np.array([0.95, 0.91, 0.83]) * (1 + 0.07 * fl / math.sqrt(12) + 0.17 * folds)[:, None]
    C[ys_, xs_] = np.clip(col, 0, 1)
    if kind in "45":  # a little sheen: the cloth's roughness down in the metal-roughness map
        mr = next(n.image for n in body.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image.name == "metal_rough")
        mw, mh = mr.size; MRp = np.array(mr.pixels[:], np.float32).reshape(mh, mw, 4)
        my, mx_ = (ys_ * mh) // H, (xs_ * mw) // W; MRp[my, mx_, 2] = 0; MRp[my, mx_, 1] = {"4": 0.55, "5": 0.38}[kind]
        mr.pixels = MRp.ravel(); mr.update(); mr.pack()
    print("robe: %d texels, cloth %s" % (robe.sum(), kind))

if BANDES and TISSU: tissu(TISSU)

if BANDES and MANCHE:  # 07/12, the user: « Le manche du marteau doit être décoré de motifs d'entrelacements »
    hm = bpy.data.objects["marteau"]
    assert hm.data.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image == atlas
    saved = list(hm.data.materials); hm.data.materials.clear(); hm.data.materials.append(bk)
    tgt.image = bpy.data.images.new("PM", W, H, alpha=True, float_buffer=True); tgt.image.colorspace_settings.name = 'Non-Color'
    for o in bpy.data.objects: o.select_set(o is hm)
    bpy.context.view_layer.objects.active = hm; bpy.ops.object.bake(type='EMIT')
    PM = np.array(tgt.image.pixels[:], np.float32).reshape(H, W, 4); hm.data.materials.clear()
    for mm in saved: hm.data.materials.append(mm)
    onM = PM[..., 3] > 0.5; PM = PM[..., :3]
    hv = np.array([vx.co[:] for vx in hm.data.vertices]); hc = hv.mean(0); ha = np.linalg.svd(hv[::5] - hc, full_matrices=False)[2][0]
    ha = ha if ha[2] < 0 else -ha  # from the head down to the foot
    th_, tv_, rv_, _ = cyl(hv, hc, ha, np.array([0, -1.0, 0])); foot = tv_.max()
    edges = np.linspace(tv_.min(), foot, 60); r90 = np.array([np.percentile(rv_[(tv_ >= a) & (tv_ < b_)], 90) if ((tv_ >= a) & (tv_ < b_)).sum() > 3 else 0 for a, b_ in zip(edges[:-1], edges[1:])])
    shaft_r = np.median(r90[r90 > 0][len(r90) // 2:]); i_ = len(r90) - 1
    while i_ > 0 and (r90[i_] < shaft_r * 1.25): i_ -= 1
    ta, tb = edges[i_ + 1] + 0.03, foot - 0.06  # under the head's collar to just short of the foot
    thm, tm, rm, _ = cyl(PM[onM], hc, ha, np.array([0, -1.0, 0])); sh = (tm > ta) & (tm < tb) & (rm < shaft_r * 1.25)
    NCOL = 3; tile = 2 * math.pi * shaft_r / NCOL * ASP; nt_ = max(1, round((tb - ta) / tile)); tile = (tb - ta) / nt_
    sL = ((tm[sh] - ta) / tile) % 1; sA = (thm[sh] / (2 * math.pi) * NCOL + 0.5) % 1
    c = B[np.clip((sA * (hb - 1)).astype(int), 0, hb - 1), np.clip((sL * (wb - 1)).astype(int), 0, wb - 1), :3]
    # carved in the wood, matte (07/12, the user, of the gold strands: « Le manche ne doit pas être en bronze ni brillant.
    # Juste taillé »): the knot's strands raised, lit on one side and shaded on the other, the wood's own brown
    bw = np.clip((B[..., :3].mean(-1) - 0.3) / 0.25, 0, 1)
    bw = (bw + np.roll(bw, 1, 0) + np.roll(bw, -1, 0) + np.roll(bw, 1, 1) + np.roll(bw, -1, 1)) / 5  # softened edges
    emb = bw - np.roll(np.roll(bw, 3, 0), 3, 1)  # lit where a strand rises, shaded where it falls back
    iy, ix = np.clip((sA * (hb - 1)).astype(int), 0, hb - 1), np.clip((sL * (wb - 1)).astype(int), 0, wb - 1)
    dark_, lit_ = np.array([0.10, 0.056, 0.03]), np.array([0.40, 0.25, 0.13])
    c = (dark_ + (lit_ - dark_) * bw[iy, ix][:, None]) * np.clip(1 + 1.2 * emb[iy, ix], 0.4, 2.0)[:, None]
    ys_, xs_ = np.nonzero(onM); C[ys_[sh], xs_[sh]] = np.clip(c, 0, 1)
    mr = next(n.image for n in hm.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image.name == "metal_rough")
    mw, mh = mr.size; MRp = np.array(mr.pixels[:], np.float32).reshape(mh, mw, 4)
    my, mx_ = (ys_[sh] * mh) // H, (xs_[sh] * mw) // W; MRp[my, mx_, 2] = 0; MRp[my, mx_, 1] = 1  # not metal, fully rough
    mr.pixels = MRp.ravel(); mr.update(); mr.pack()
    print("shaft: %d texels, radius %.3f, %.2f to %.2f along it, %d bands down it, %d round" % (sh.sum(), shaft_r, ta, tb, nt_, NCOL))

if CLAIR and BRILLE != 1:  # the brooch itself as light as its band on the cuffs
    FA = np.array(fimg.pixels[:], np.float32).reshape(-1, 4); FA[:, :3] = np.clip(FA[:, :3] ** (1 / BRILLE) * BRILLE ** 0.5, 0, 1)
    fimg.pixels = FA.ravel(); fimg.update(); fimg.pack()

A[..., :3] = C; atlas.pixels = A.ravel(); atlas.update(); atlas.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_apply=True, export_attributes=True)
print("->", dst)
