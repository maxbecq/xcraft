"""Athena of board B3 (the user, 14/12), Meshy t2.5 smart topology (some 20 000 faces) and meshy-n1 2K texture from her
face view without cape, spear or shield (xcraft-revues/dieux/athena/3d-1512/face.png), made ready for the game after
Thor's method (thorarmure.py, xcraft-revues/dieux/methode-thor.md):
- welded, fitted to 3.6 high (her height in the game before) with the feet on the ground, the torso on x = 0, y = 0;
- matte, painted: no metal, roughness 1, no normal map; her only light of her own the cyan of her eyes and of the
  meander band at her hem (an emissive map limited to them);
- her helmet's crest made anew: Meshy's came out a thin blade, edge on from the side where the board shows a broad
  fan. The new one is the hull of the two views, its outline in profile the profile's red, its breadth at each height
  the face view's, the profile painted on its sides;
- her hair cut off behind below the shoulder blades: its long thick fall stood out behind the back, where her cape
  (athena-cape.py) lies;
- the marks for godrig.ts procRig: the arms `_arm` (beyond |x| 0.33 above the belt, the pauldrons included), the
  bracers and hands `_fore`, the gown and the torso's plates `_robe`.
Usage: Blender -b --factory-startup -P athena-prep.py -- essai1.glb out.glb face.png profil.png"""
import math, sys, bpy, bmesh, numpy as np

src, dst, FACE, PROF = sys.argv[sys.argv.index("--") + 1:][:4]
TOP = 3.6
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
me.materials[0].name = "meshy"
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
co = (co - [0, 0, lo[2]]) * (TOP / (hi[2] - lo[2]))
chest = co[(co[:, 2] > 2.2) & (co[:, 2] < 2.6) & (np.abs(co[:, 0]) < 0.25)]
co -= [chest[:, 0].mean(), chest[:, 1].mean(), 0]
me.vertices.foreach_set("co", co.ravel()); me.update()

mat = me.materials[0]
nt = mat.node_tree
bsdf = nt.nodes["Principled BSDF"]
base = bsdf.inputs["Base Color"].links[0].from_node.image
W, H = base.size
px = np.empty(W * H * 4, np.float32); base.pixels.foreach_get(px); px = px.reshape(H, W, 4)


def vcols():  # each vertex's mean texel
    uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
    vi = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", vi)
    t = px[np.clip((uv[:, 1] * H).astype(int), 0, H - 1), np.clip((uv[:, 0] * W).astype(int), 0, W - 1), :3]
    vc = np.zeros((len(me.vertices), 3)); n = np.zeros(len(me.vertices))
    np.add.at(vc, vi, t); np.add.at(n, vi, 1)
    return vc / np.maximum(n, 1)[:, None]


vc = vcols()
# (welded, Meshy's parts run together: each vertex judged by its own paint)
# Meshy's crest: the red over the helmet
# (v3: Meshy drew it as a tail hanging down the back, so the red is taken down to the shoulders)
tailz = (co[:, 2] > 3.3) | ((co[:, 2] > 2.4) & (co[:, 1] > 0.05) & (np.abs(co[:, 0]) < 0.15))  # over the helmet, or down the back
crestv = (vc[:, 0] > 0.15) & (vc[:, 0] > 2.2 * vc[:, 1]) & (vc[:, 0] > 2.2 * vc[:, 2]) & tailz
# the hair: the near black behind, cut below the shoulder blades
CUT = 2.62  # (v3: the cape lies on the back from the shoulders, the hair under it cut)
hairv = (vc.max(1) < 0.09) & (co[:, 2] < CUT) & (co[:, 1] > 0.0)
drop = crestv | hairv
print("crest vertices", int(crestv.sum()), "hair vertices", int(hairv.sum()), flush=True)
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[v for v in bm.verts if drop[v.index]], context="VERTS")
# what the cut leaves floating (the tail's gold rings, the crest's base): islands under 2 % of the body
bm.verts.ensure_lookup_table()
seen = set(); small = []
for v0 in bm.verts:
    if v0.index in seen: continue
    isl = [v0]; seen.add(v0.index); i = 0
    while i < len(isl):
        for e in isl[i].link_edges:
            w = e.other_vert(isl[i])
            if w.index not in seen: seen.add(w.index); isl.append(w)
        i += 1
    if len(isl) < 0.02 * len(bm.verts) and min(v.co.z for v in isl) > 2.4 and sum(v.co.y for v in isl) / len(isl) > 0.2: small += isl  # (well behind the head: not the eyes, studs or the helmet dome)
print("floating islands removed", len(small), flush=True)
bmesh.ops.delete(bm, geom=small, context="VERTS")
bm.to_mesh(me); bm.free(); me.update()
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)

# ------------------------------------------------------------------ the helmet's dome (B3: gold over the skull; Meshy v3
# left the skull's top in hair): a half ellipsoid over the head, painted with one of the model's own gold texels
if "--dome" in sys.argv:
    vc = vcols()
    gold = (vc[:, 0] > 0.6) & (vc[:, 1] > 0.35 * vc[:, 0]) & (vc[:, 1] < 0.75 * vc[:, 0]) & (vc[:, 2] < 0.25 * vc[:, 0])
    uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
    vi = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", vi)
    sel = gold[vi] & (co[vi, 2] > 2.4) & (co[vi, 2] < 2.8)  # (the pauldrons' gold)
    gl, lum = uv[sel], vc[vi[sel]].sum(1)
    guv = gl[np.argsort(lum)[int(0.8 * len(lum))]]  # (a real gold texel, a lit one: not a median between islands)
    sk = co[(vc.max(1) < 0.12) & (co[:, 2] > 3.05) & (np.abs(co[:, 0]) < 0.2)]  # the skull's hair (not the mask or wings)
    cx = (sk[:, 0].min() + sk[:, 0].max()) / 2
    mid = sk[np.abs(sk[:, 0] - cx) < 0.06]
    cy = (mid[:, 1].min() + mid[:, 1].max()) / 2
    cz = 3.1
    rx = (sk[:, 0].max() - sk[:, 0].min()) / 2 * 1.04
    ry = (mid[:, 1].max() - mid[:, 1].min()) / 2 * 1.04
    rz = (mid[:, 2].max() - cz) * 1.04
    print("dome centre", np.round([cx, cy, cz], 3), "radii", np.round([rx, ry, rz], 3), "gold uv", np.round(guv, 3), flush=True)
    # (v9b: her hair stood through the dome, dark spots and holes at its rim: what of it is over the dome's foot and out
    # of it, pulled in under its shell)
    q = ((co[:, 0] - cx) / rx) ** 2 + ((co[:, 1] - cy) / ry) ** 2 + ((co[:, 2] - cz) / rz) ** 2
    hairv = (vc.max(1) < 0.2) & (co[:, 2] > cz - 0.02) & (q > 0.94 ** 2) & (q < 1.6 ** 2)
    k = np.where(hairv, 0.94 / np.sqrt(np.maximum(q, 1e-9)), 1.0)
    c0 = np.array([cx, cy, cz])
    co = np.where(hairv[:, None], c0 + (co - c0) * k[:, None], co)
    co[hairv, 2] = np.maximum(co[hairv, 2], cz - 0.02)
    me.vertices.foreach_set("co", co.astype(np.float32).ravel()); me.update()
    print("hair pulled under the dome", int(hairv.sum()), flush=True)
    bm = bmesh.new(); bm.from_mesh(me)
    nv0 = len(bm.verts)
    res = bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=1.0)
    sv = res["verts"]
    # (v10: « il y a encore un trou », the grey between the crest's tail and the dome's flat rim at her back: the dome
    # let down there as a neck guard, a wall straight down from its rim, as the board's helmet is lower behind)
    NECK = float(next((k.split("=")[1] for k in sys.argv if k.startswith("--neck=")), "0.12"))
    # (flared back to the crest's tail, its inner edge read off the crest's mesh: Mint's helmet was deeper behind)
    yin = None
    if "--crest-glb" in " ".join(sys.argv):
        cpath = next(k.split("=", 1)[1] for k in sys.argv if k.startswith("--crest-glb="))
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=cpath)
        tmp = [o for o in bpy.data.objects if o not in before]
        cq = np.concatenate([np.array([o.matrix_world @ v.co for v in o.data.vertices]) for o in tmp if o.type == "MESH"])
        for o in tmp: bpy.data.objects.remove(o, do_unlink=True)
        cq = np.stack([cq[:, 0], cq[:, 1]], 1)  # (Sculta's frame: X = y, Y = z)
        back = cq[cq[:, 0] > cy + 0.05]
        zb_ = np.linspace(cz - NECK, cz + rz, 17)  # (v11: up its back too, « il y a un trou ici » between it and the crest's arc)
        yin = np.array([back[np.abs(back[:, 1] - z_) < 0.015, 0].min() if (np.abs(back[:, 1] - z_) < 0.015).any() else cy + ry for z_ in zb_])
        print("crest tail inner edge", np.round(yin, 3), flush=True)
    bmesh.ops.delete(bm, geom=[v for v in sv if v.co.z < -1e-4 and (NECK <= 0 or v.co.y < 0.15)], context="VERTS")
    new = list(bm.verts)[nv0:]
    for v in new:
        if v.co.z < -1e-4:  # (its lower half's back: the rim's direction, down by the guard's depth there)
            h_ = math.hypot(v.co.x, v.co.y); b_ = min(1.0, max(0.0, (v.co.y / max(h_, 1e-9) - 0.15) / 0.85)) ** 1.2
            v.co.x, v.co.y = v.co.x / h_, v.co.y / h_
            v.co.z = -NECK / rz * b_ * min(1.0, -v.co.z / 0.7)
    for v in new:
        if yin is not None and v.co.y > 0:  # (flared: at her back, out to just inside the crest's tail and arc)
            zz = cz + v.co.z * rz
            want = (np.interp(zz, zb_, yin) + 0.015 - cy) / ry  # (v12: « il y a encore un espace »: in under the crest's arc, not short of it)
            hz_ = math.sqrt(max(1e-6, 1 - v.co.z ** 2)) if v.co.z > 0 else 1.0  # (the dome's own reach back at that height)
            h_ = math.hypot(v.co.x, v.co.y); b_ = max(0.0, v.co.y / max(h_, 1e-9)) ** 2
            v.co.y *= 1 + max(0.0, want / hz_ - 1) * b_ * (1 - max(0.0, v.co.z) ** 16)  # (not its very top, under the crest)
    for v in new: v.co = (cx + v.co.x * rx, cy + v.co.y * ry, cz + v.co.z * rz)
    ul = bm.loops.layers.uv.active
    newset = set(new)
    for f in bm.faces:
        if f.verts[0] in newset:
            f.material_index = 0; f.smooth = True
            for l in f.loops: l[ul].uv = guv
    # (v10: « reprendre la texture de l'original? »: the dome painted as her helmet's own gold, the visor's and wings'
    # ochre with their shading, light at its top, darker to its rim, a dark fillet along the rim; its own map and image)
    uc = bm.loops.layers.uv.new("casque")
    for f in bm.faces:
        if f.verts[0] in newset:
            for l in f.loops:
                q_ = l.vert.co
                az = (math.atan2(q_.x - cx, -(q_.y - cy)) / (2 * math.pi)) % 1.0
                l[uc].uv = (az, min(1.0, max(0.0, (q_.z - (cz - NECK)) / (rz + NECK))))
    bm.to_mesh(me); bm.free(); me.update()
    me.uv_layers.active_index = 0; me.uv_layers[0].active_render = True  # (the atlas stays the one read after)
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
    hg = gold & (co[:len(vc), 2] > 3.0) & (np.abs(co[:len(vc), 1] - cy) < 0.5)  # (the visor's and wings' gold)
    g50 = np.median(vc[hg], 0) if hg.sum() > 20 else vc[gold].mean(0)
    TW, TH = 512, 256
    vv = (np.arange(TH) + 0.5) / TH; uu = (np.arange(TW) + 0.5) / TW
    rim = NECK / (rz + NECK)  # (the dome's rim's height on its map)
    shade = 0.78 + 0.34 * np.clip((vv - rim) / (1 - rim), 0, 1) ** 0.8  # (light at its top)
    shade = np.where(vv < rim, 0.72 + 0.12 * vv / max(rim, 1e-6), shade)  # (the guard, in her helmet's shadow)
    rng = np.random.default_rng(7)
    nz = rng.normal(0, 1, (TH // 16 + 2, TW // 16 + 2))
    nz = np.kron(nz, np.ones((16, 16)))[:TH, :TW]
    for _ in range(40): nz = (nz + np.roll(nz, 1, 0) + np.roll(nz, -1, 0) + np.roll(nz, 1, 1) + np.roll(nz, -1, 1)) / 5
    tex = g50[None, None, :] * (shade[:, None] * (1 + 0.035 * nz / max(nz.std(), 1e-6)))[..., None]
    fil = np.exp(-((vv - rim - 0.03) / 0.012) ** 2)  # (a fillet just over the rim, dark with a light edge above)
    hil = np.exp(-((vv - rim - 0.06) / 0.012) ** 2)
    tex = tex * (1 - 0.35 * fil)[:, None, None] * (1 + 0.18 * hil)[:, None, None]
    edge = np.exp(-(vv / 0.02) ** 2)  # (the guard's lower edge darker)
    tex = np.clip(tex * (1 - 0.3 * edge)[:, None, None], 0, 1)
    gim = bpy.data.images.new("athena_casque", TW, TH)
    gim.pixels.foreach_set(np.concatenate([tex, np.ones((TH, TW, 1))], 2).astype(np.float32).ravel()); gim.pack()
    gm = me.materials[0].copy(); gm.name = "casque"; gnt = gm.node_tree
    gtn = gnt.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node
    gtn = gtn if gtn.type == "TEX_IMAGE" else gtn
    gtn.image = gim; gtn.interpolation = "Linear"
    gun = gnt.nodes.new("ShaderNodeUVMap"); gun.uv_map = "casque"; gnt.links.new(gun.outputs["UV"], gtn.inputs["Vector"])
    me.materials.append(gm); gmi = len(me.materials) - 1
    nf_ = len(me.polygons)
    dm_ = np.zeros(nf_, bool); pv_ = np.empty(nf_, int); me.polygons.foreach_get("loop_start", pv_)
    vix = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", vix)
    dm_ = vix[pv_] >= nv0
    for i in np.nonzero(dm_)[0]: me.polygons[int(i)].material_index = gmi
    print("dome painted", np.round(g50, 3), "faces", int(dm_.sum()), flush=True)


# ------------------------------------------------------------------ the face made symmetric (Meshy v3 hollowed her left
# mouth corner): its right half (-x), from the chin to under the mask, mirrored onto the left, paint included
OPT_SMOOTH = next((k.split("=")[1] for k in sys.argv if k.startswith("--smooth=")), "2")
OPT_SHARP = float(next((k.split("=")[1] for k in sys.argv if k.startswith("--sharp=")), "1.2"))
OPT_LIPS = next((k.split("=")[1] for k in sys.argv if k.startswith("--lips=")), "8")
OPT_MZ = float(next((k.split("=")[1] for k in sys.argv if k.startswith("--mouth-z=")), "-0.045"))
OPT_MW = float(next((k.split("=")[1] for k in sys.argv if k.startswith("--mouth-w=")), "0.027"))


def paint_mouth(me, px, uvl, nx, ntip):
    """The mouth repainted (the user, 15/12: « la bouche ne doit plus faire la moue »): Meshy's puckered lips covered
    with her skin and a calm closed mouth painted over, wider, by each texel's place on the face (its triangle's
    barycentre), so the line stays sharp across the atlas' islands."""
    H_, W_ = px.shape[:2]
    cv = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", cv); cv = cv.reshape(-1, 3)
    zm = ntip[2] + OPT_MZ
    near = (np.abs(cv[:, 0] - nx) < 0.075) & (np.abs(cv[:, 2] - zm) < 0.055) & (cv[:, 1] < ntip[1] + np.where(np.abs(cv[:, 2] - zm) < 0.015, 0.13, 0.08))  # (deeper at the slit between her lips)
    vil = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", vil)
    # her skin: the texels of the cheeks either side of the mouth
    ring = near & (np.abs(cv[:, 0] - nx) > 0.045) & (np.abs(cv[:, 2] - zm) < 0.03)
    su = uvl[ring[vil]]
    skin = np.median(px[(su[:, 1] * H_).astype(int).clip(0, H_ - 1), (su[:, 0] * W_).astype(int).clip(0, W_ - 1), :3], 0)
    print("mouth skin", skin.round(3), flush=True)
    lip = skin * np.array([0.86, 0.55, 0.53])
    line = np.array([0.32, 0.17, 0.15])
    n_tex = 0
    px0 = px[..., :3].copy()
    # (two passes: each triangle's texels and those a texel round it, then its own again, so a neighbour's margin
    # does not overwrite them)
    for strict in (False, True):
     for p in me.polygons:
        li = list(range(p.loop_start, p.loop_start + p.loop_total))
        if not near[vil[li]].any(): continue
        for k in range(1, len(li) - 1):
            tri = [li[0], li[k], li[k + 1]]
            uv = uvl[tri] * (W_, H_)
            P = cv[vil[tri]]
            x0, y0 = np.floor(uv.min(0)).astype(int) - 1; x1, y1 = np.ceil(uv.max(0)).astype(int) + 1
            gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
            q = np.stack([gx.ravel() + 0.5, gy.ravel() + 0.5], 1)
            T = np.array([uv[1] - uv[0], uv[2] - uv[0]]).T
            if abs(np.linalg.det(T)) < 0.05:  # (flattened in the atlas: the texels round its corners, each its corner's)
                off = np.array([(i, j) for i in (-1, 0, 1) for j in (-1, 0, 1)])
                q = np.concatenate([np.floor(c_) + off for c_ in uv])
                bc = np.repeat(np.eye(3), len(off), 0)
            else:
                l12 = np.linalg.solve(T, (q - uv[0]).T).T
                bc = np.column_stack([1 - l12.sum(1), l12])
                # (Meshy's lips are triangles smaller than a texel: those within a texel of the triangle taken too, at
                # its nearest point)
                tol = 0.02 if strict else 2.0 / np.sqrt(max(abs(np.linalg.det(T)) / 2, 1e-6))
                ins = (bc > -tol).all(1)
                q, bc = q[ins], np.clip(bc[ins], 0, None)
                bc /= bc.sum(1, keepdims=True)
            q = q.astype(int)
            ok = (q[:, 0] >= 0) & (q[:, 0] < W_) & (q[:, 1] >= 0) & (q[:, 1] < H_)
            q, bc = q[ok], bc[ok]
            if not len(q): continue
            p3 = bc @ P
            dx, dz = p3[:, 0] - nx, p3[:, 2] - zm
            c = px0[q[:, 1], q[:, 0]]
            # Meshy's lips covered with skin, an ellipse fading at its rim
            r = np.sqrt((dx / 0.046) ** 2 + (dz / np.where(dz > 0, 0.015, 0.026)) ** 2)  # (short above: her nose)
            wf = np.clip((1 - r) / 0.3, 0, 1)[:, None]
            c = c * (1 - wf) + skin * wf
            u = np.clip(np.abs(dx) / OPT_MW, 0, 1.5)
            fade = np.clip((1.0 - u) / 0.15, 0, 1)
            top = 0.0075 * np.sqrt(np.clip(1 - u ** 2, 0, 1)) * (1 - 0.25 * np.exp(-(dx / 0.004) ** 2))  # (her cupid's bow)
            bot = -0.0105 * np.clip(1 - u ** 2, 0, 1) ** 0.6
            wu = np.clip((top - dz) / 0.0018, 0, 1) * np.clip(dz / 0.0012 + 1, 0, 1) * fade
            wl = np.clip((dz - bot) / 0.003, 0, 1) * np.clip(-dz / 0.0012 + 1, 0, 1) * fade
            c = c * (1 - 0.75 * wu[:, None]) + lip * 0.85 * 0.75 * wu[:, None]
            c = c * (1 - 0.45 * wl[:, None]) + lip * 0.45 * wl[:, None]
            wln = np.exp(-((dz + 0.0012 * u ** 2) / 0.0014) ** 2 / 2) * np.clip((1.04 - u) / 0.12, 0, 1)
            c = c * (1 - 0.85 * wln[:, None]) + line * 0.85 * wln[:, None]
            px[q[:, 1], q[:, 0], :3] = c
            n_tex += len(q)
    print("mouth painted over", n_tex, "texels at z", round(zm, 4), flush=True)


if "--sym-face" in sys.argv:
    fz0, fz1 = 2.8, 3.1
    nose = co[(co[:, 2] > 2.96) & (co[:, 2] < 3.06) & (np.abs(co[:, 0]) < 0.08)]
    # (the plane through her nose tip: midway between her eyes, 1 cm to her right, the mirrored mouth came out narrow and
    # the chin pointed, Meshy's face being askew)
    nx = nose[np.argmin(nose[:, 1]), 0]
    print("nose x", round(nx, 4), flush=True)
    vcf = vcols()
    skin = (vcf.max(1) > 0.3) & (vcf[:, 2] > 0.3 * vcf[:, 0]) & (vcf[:, 0] > vcf[:, 2])  # (not the hair, the mask's gold or its glow)
    sel = (co[:, 2] > fz0) & (co[:, 2] < fz1) & (np.abs(co[:, 0] - nx) < 0.12) & (co[:, 1] < nose[:, 1].min() + 0.1) & skin
    # The head (above the neck, ZC) taken from a mirrored copy of the whole model (her right half onto her left, paint
    # included), the body below kept as it is; welded at the cut. (A partial symmetrize tore the eye and lips; the face
    # as a relief, its depth copied across, broke them too.)
    ZC = 2.76
    tmp = me.copy()
    b2 = bmesh.new(); b2.from_mesh(tmp)
    for v in b2.verts: v.co.x -= nx
    bmesh.ops.symmetrize(b2, input=list(b2.verts) + list(b2.edges) + list(b2.faces), direction="-X", dist=1e-4)
    for v in b2.verts: v.co.x += nx
    g2 = list(b2.verts) + list(b2.edges) + list(b2.faces)
    bmesh.ops.bisect_plane(b2, geom=g2, plane_co=(0, 0, ZC), plane_no=(0, 0, 1), clear_inner=True)
    b2.to_mesh(tmp); b2.free()
    bm = bmesh.new(); bm.from_mesh(me)
    g1 = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(bm, geom=g1, plane_co=(0, 0, ZC), plane_no=(0, 0, 1), clear_outer=True)
    bm.from_mesh(tmp); bpy.data.meshes.remove(tmp)
    seam = [v for v in bm.verts if abs(v.co.z - ZC) < 1e-3]
    bmesh.ops.remove_doubles(bm, verts=seam, dist=0.008)
    # (what the weld left open at the throat showed as a dark triangle: the seam's holes filled)
    edge_open = [e for e in bm.edges if e.is_boundary and all(abs(v.co.z - ZC) < 0.02 for v in e.verts)]
    hf = bmesh.ops.holes_fill(bm, edges=edge_open, sides=12)
    print("seam holes filled", len(hf["faces"]), flush=True)
    # its lumps smoothed (cheeks, the pouting lips), the region's rim held
    inner = [v for v in bm.verts if 2.83 < v.co.z < 3.0 and abs(v.co.x - nx) < 0.09 and v.co.y < nose[:, 1].min() + 0.08]
    for _ in range(int(OPT_SMOOTH)):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.verts.index_update()
    # the lips' pout (Meshy's) calmed, and the neck's veins (the user, 15/12): smoothed further, their paint blurred
    ntip = nose[np.argmin(nose[:, 1])]
    lips = [v for v in bm.verts if abs(v.co.x - nx) < 0.05 and ntip[2] - 0.09 < v.co.z < ntip[2] - 0.025 and v.co.y < ntip[1] + 0.07]
    neck = [v for v in bm.verts if abs(v.co.x - nx) < 0.08 and 2.64 < v.co.z < 2.83 and v.co.y < ntip[1] + 0.16]
    # (smoothing kept them parted, an open ring: they are laid on the face's surface round them, a quadric fitted to it)
    z_lo, z_hi = ntip[2] - 0.09, ntip[2] - 0.025
    ring = np.array([tuple(v.co) for v in bm.verts if abs(v.co.x - nx) < 0.08 and z_lo - 0.04 < v.co.z < z_hi + 0.03
                     and v.co.y < ntip[1] + 0.09 and not (abs(v.co.x - nx) < 0.05 and z_lo < v.co.z < z_hi)])
    if len(ring) > 12:
        A_ = lambda q: np.stack([np.ones(len(q)), q[:, 0] - nx, q[:, 2], (q[:, 0] - nx) ** 2, q[:, 2] ** 2, (q[:, 0] - nx) * q[:, 2]], 1)
        cf = np.linalg.lstsq(A_(ring), ring[:, 1], rcond=None)[0]
        for v in lips:
            q = np.array([tuple(v.co)])
            ys = (A_(q) @ cf)[0] - 0.004  # (a hint of the lips standing out)
            t = min(1.0, (0.05 - abs(v.co.x - nx)) / 0.015, (v.co.z - z_lo) / 0.012, (z_hi - v.co.z) / 0.012)
            v.co.y = v.co.y + (ys - v.co.y) * max(0.0, t)
        # (the slit between her lips still showed, lit, as a gap: the mouth's inside, behind that surface, taken out and
        # the lips' rims welded shut)
        def behind(v):
            return v.co.y - (A_(np.array([tuple(v.co)])) @ cf)[0]
        inside = [v for v in bm.verts if abs(v.co.x - nx) < 0.05 and z_lo + 0.024 < v.co.z < z_hi
                  and v.co.y < ntip[1] + 0.15 and behind(v) > 0.004] if "--paint-mouth" in sys.argv else []
        if inside:  # (--paint-mouth only: without it the v6 mouth)
            bmesh.ops.delete(bm, geom=inside, context="VERTS")
            rim = [v for v in bm.verts if v.is_boundary and abs(v.co.x - nx) < 0.055 and z_lo + 0.02 < v.co.z < z_hi + 0.005]
            bmesh.ops.remove_doubles(bm, verts=rim, dist=0.012)
            left = [e for e in bm.edges if e.is_boundary and all(abs(v.co.x - nx) < 0.06 and z_lo + 0.015 < v.co.z < z_hi + 0.01 for v in e.verts)]
            # what the weld left open filled, its faces painted with one texel of the lips round them (their own UVs would
            # span the atlas)
            uvk = bm.loops.layers.uv.active
            newf = bmesh.ops.holes_fill(bm, edges=left, sides=0)["faces"]
            for f in newf:
                v0 = f.verts[0]
                src = next((l[uvk].uv.copy() for l in v0.link_loops if l.face not in newf), None)
                if src is not None:
                    for l in f.loops: l[uvk].uv = src
            print("mouth inside removed", len(inside), "rim", len(rim), "open edges left", len(left), "filled", len(newf), flush=True)
        lips = [v for v in bm.verts if abs(v.co.x - nx) < 0.05 and z_lo < v.co.z < z_hi and v.co.y < ntip[1] + 0.07]
        if inside:  # (v8: the welded lips stayed ragged, « fendues »: laid once more on the surface round them)
            for v in lips:
                q = np.array([tuple(v.co)])
                ys = (A_(q) @ cf)[0] - 0.003
                t = min(1.0, (0.05 - abs(v.co.x - nx)) / 0.012, (v.co.z - z_lo) / 0.01, (z_hi - v.co.z) / 0.01)
                v.co.y = v.co.y + (ys - v.co.y) * max(0.0, t)
    for _ in range(int(OPT_LIPS)):
        bmesh.ops.smooth_vert(bm, verts=lips, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for _ in range(3):
        bmesh.ops.smooth_vert(bm, verts=neck, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    # and the marks under her eyes (the user: « détails étranges »): the cheeks under them, from the eyes down to the nose
    cheeks = [v for v in bm.verts if 0.025 < abs(v.co.x - nx) < 0.12 and ntip[2] - 0.03 < v.co.z < ntip[2] + 0.035 and v.co.y < ntip[1] + 0.1]
    bm.verts.index_update()
    soft = [(set(v.index for v in lips), int(OPT_LIPS) // 2), (set(v.index for v in neck), 4), (set(v.index for v in cheeks), 1)]
    bm.to_mesh(me); bm.free(); me.update()
    uvl = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uvl); uvl = uvl.reshape(-1, 2)
    vil = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", vil)
    for vs, passes in soft:
        if not vs: continue
        lu = uvl[np.isin(vil, list(vs))]
        # (their loops' texels scattered over several islands of the atlas: blurred window by window round each one)
        cen = {(int(u * W) // 4 * 4, int(v * H) // 4 * 4) for u, v in lu}
        R = 6
        # (blurred, the dark line spread into a ring: instead its dark texels lifted towards the window's own skin)
        for cx_, cy_ in cen:
            xa, xb, ya, yb = max(cx_ - R, 0), min(cx_ + R + 4, W), max(cy_ - R, 0), min(cy_ + R + 4, H)
            blk = px[ya:yb, xa:xb, :3]
            lum = blk.sum(2)
            med = np.median(blk.reshape(-1, 3), 0)
            dark = lum < 0.8 * med.sum()
            blk[dark] = blk[dark] * 0.25 + med * 0.75
        print("softened", len(vs), "vertices,", len(cen), "texel windows", flush=True)
    # the face sharpened (the user, 15/12: « Améliore la netteté du visage »): an unsharp mask on its texels, the eyes'
    # glow left alone
    fset = [v.index for v in me.vertices if 2.8 < v.co.z < 3.12 and abs(v.co.x - nx) < 0.13 and v.co.y < ntip[1] + 0.1]
    fu = uvl[np.isin(vil, fset)]
    fcen = {(int(u * W) // 4 * 4, int(v * H) // 4 * 4) for u, v in fu}
    sharp = px.copy()
    def box3(a_):
        return sum(np.roll(np.roll(a_, i_, 0), j_, 1) for i_ in (-1, 0, 1) for j_ in (-1, 0, 1)) / 9
    done = np.zeros((H, W), bool)
    for cx_, cy_ in fcen:
        done[max(cy_ - 2, 0):cy_ + 6, max(cx_ - 2, 0):cx_ + 6] = True
    blur = box3(box3(px[..., :3]))
    sharp[..., :3] = np.clip(px[..., :3] + OPT_SHARP * (px[..., :3] - blur), 0, 1)
    glowt = (px[..., 2] > 0.55) & (px[..., 2] > px[..., 0] + 0.2)
    m_ = done & ~glowt
    px[m_] = sharp[m_]
    print("face sharpened over", int(m_.sum()), "texels", flush=True)
    if "--paint-mouth" in sys.argv:
        paint_mouth(me, px, uvl, nx, ntip)
    base.pixels.foreach_set(px.ravel()); base.update()
    print("head mirrored above", ZC, "seam vertices", len(seam), flush=True)
    # (Meshy's own normals, carried through the edits, still shaded the old pout and lumps: the face's corners given
    # the normals of its new surface)
    if me.has_custom_normals and "--paint-mouth" in sys.argv:
        cn = np.empty(len(me.loops) * 3); me.corner_normals.foreach_get("vector", cn); cn = cn.reshape(-1, 3)
        vn = np.empty(len(me.vertices) * 3); me.vertex_normals.foreach_get("vector", vn); vn = vn.reshape(-1, 3)
        cv_ = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", cv_); cv_ = cv_.reshape(-1, 3)
        hd = (cv_[vil, 2] > 2.62) & (cv_[vil, 2] < 3.12) & (np.abs(cv_[vil, 0] - nx) < 0.16)
        cn[hd] = vn[vil[hd]]
        me.normals_split_custom_set(cn.tolist())
        print("face normals renewed on", int(hd.sum()), "corners", flush=True)
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)

# ------------------------------------------------------------------ the crest, the hull of the face and profile views
def load(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[::-1, :, :3].copy()


def figure(a):  # rows of the figure: from the crest's top to the soles
    bg = np.median(np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3)]), 0)
    m = np.abs(a - bg).sum(2) > 0.12
    r = np.where(m.sum(1) > 2)[0]
    return m, r.min(), r.max()


def red(a):
    return (a[..., 0] > 0.18) & (a[..., 0] > 2.8 * a[..., 1]) & (a[..., 0] > 2.8 * a[..., 2])  # (the gold's shadows not taken)


F, P = load(FACE), load(PROF)
fm, ft, fb = figure(F)
pm, pt, pb = figure(P)
fred, pred = red(F), red(P)
# the scale from the soles to the helmet's top, where the crest sits (Meshy's crest stood higher than the board's: fitted
# to its top, the head came out small against the board's and the new crest floated over it)
fred[int(fb - 0.85 * (fb - ft)):] = False  # the crest only (no red below the helmet)
pred[int(pb - 0.85 * (pb - pt)):] = False
fx_c = int(round((np.where(fred.any(0))[0].min() + np.where(fred.any(0))[0].max()) / 2))
r_hf = np.where(fred[:, fx_c - 3:fx_c + 4].any(1))[0].max()
z_h = co[(np.abs(co[:, 0]) < 0.06) & (co[:, 2] > 3.0), 2].max()
SF = z_h / (fb - r_hf)
SP = SF * (fb - ft) / (pb - pt)
fz = lambda r: (fb - r) * SF
pz = lambda r: (pb - r) * SP
print("helmet top", round(z_h, 3), "board crest top", round(fz(ft), 3), flush=True)
# profile -> y: her face turned to +x of the image (front = -y); its nose's tip on the model's (at the nose's height)
nose_z = (2.96, 3.06)
nm = co[(co[:, 2] > nose_z[0]) & (co[:, 2] < nose_z[1]) & (np.abs(co[:, 0]) < 0.08)]
y_nose = nm[:, 1].min()
rows = [r for r in range(pt, pb) if nose_z[0] < pz(r) < nose_z[1]]
px_nose = max(np.where(pm[r])[0].max() for r in rows)
py_ = lambda c: y_nose + (px_nose - c) * SP
# face -> x: the crest centred on the helmet (the model's head between its temples)
head = co[(co[:, 2] > 3.0) & (co[:, 2] < 3.3)]
x_mid = (head[:, 0].min() + head[:, 0].max()) / 2
fcols = np.where(fred.any(0))[0]
fx_mid = (fcols.min() + fcols.max()) / 2
prow = np.where(pred.any(1))[0]
r0, r1 = prow.min(), prow.max()
print("crest: profile rows", r0, r1, "z", round(pz(r1), 3), round(pz(r0), 3), "px_nose", px_nose, "y_nose", round(y_nose, 3), flush=True)


def run(mrow):  # the widest run of a mask row
    xs = np.where(mrow)[0]
    if not len(xs): return None
    cuts = np.where(np.diff(xs) > 3)[0]
    segs = np.split(xs, cuts + 1)
    s = max(segs, key=len)
    return s.min(), s.max() + 1


# Column by column of the profile (front to back): each column's red from its top down to the helmet, the column's
# foot run down into the helmet's dome (its own top there, read off the model) so the fan stands on it; its breadth
# at each height the face view's at that height, thinning to its outer edge.
hz = co[(np.abs(co[:, 0] - x_mid) < 0.08) & (co[:, 2] > 3.0)]
def dome(y):  # the helmet's top at y
    n = hz[np.abs(hz[:, 1] - y) < 0.03]
    return n[:, 2].max() if len(n) else None
pc = np.where(pred.any(0))[0]
STEP, NZ = 3, 14
cols = list(range(pc.min(), pc.max() + 1, STEP))
crop_x0, crop_x1 = int(pc.min()) - 6, int(pc.max()) + 6
prow = np.where(pred.any(1))[0]
crop_y0, crop_y1 = int(prow.min()) - 6, int(prow.max()) + 6
def fwidth0(z):
    fr = int(round(fb - z / SF))
    fw = run(fred[min(max(fr, 0), F.shape[0] - 1)])
    return ((fw[1] - fw[0]) / 2 * SF) if fw else 0.0
WMAX = max(fwidth0(pz(r)) for r in range(int(np.where(pred.any(1))[0].min()), int(np.where(pred.any(1))[0].max())))
def fwidth(z):  # (low down the board's helmet and wings hide its foot: the fan kept at 0.7 of its width there)
    return max(fwidth0(z), 0.7 * WMAX)
grid = []
for c in cols:
    rs = np.where(pred[:, c])[0]
    if not len(rs): continue
    rs = np.split(rs, np.where(np.diff(rs) > 3)[0] + 1)[0]  # its red from the top down to the first break (a wing)
    y = py_(c)
    zt = pz(rs.min())
    d = dome(y)
    # its foot on the dome (the board's wings hide it), the red stretched down to it; past the helmet's back, on the
    # dome's last height (the profile's tail down the hair is not in the back view)
    zb = d  # (filled below)
    grid.append((c, y, zt, zb, rs.min(), rs.max()))
known = [k for k, g_ in enumerate(grid) if g_[3] is not None]
for k, g_ in enumerate(grid):  # a column off the helmet (before its visor, past its back) on the nearest one's dome
    if g_[3] is None:
        n_ = grid[min(known, key=lambda q: abs(q - k))][3]
        grid[k] = g_[:3] + (n_,) + g_[4:]
# (no lower than 0.12 under the helmet's top: down the skull's back it covered the hair, which the back view shows)
grid = [g_[:3] + (max(g_[3] - 0.03, z_h - 0.12 - 0.6 * max(0.0, g_[1] - 0.2)),) + g_[4:] for g_ in grid]  # (its tail let down behind)
OPT = {k[2:].split("=")[0]: k.split("=", 1)[1] for k in sys.argv if k.startswith("--") and "=" in k}
if "crest-json" in OPT:  # the profile's crest, model frame, for Sculta (athena-cimier.sculta): its top and foot per column
    import json
    # its foot: the board's lowest red in the column (the fan's broad end down the hair, its front sloping back over the
    # visor); run down into the helmet only where that is near its dome (v4: an arc everywhere, it ended in a point)
    feet = []
    for g_ in grid:
        rr = np.where(pred[:, g_[0]])[0]
        zr = pz(rr.max())
        d = dome(g_[1])
        feet.append(round(d - 0.03, 4) if d is not None and zr - d < 0.1 else round(zr, 4))
    json.dump({"cols": [(round(g_[1], 4), round(g_[2], 4), f_) for g_, f_ in zip(grid, feet)], "x_mid": round(x_mid, 4),
               "wmax": round(WMAX, 4)}, open(OPT["crest-json"], "w"))
verts, uvs, faces = [], [], []
idx = {}
for i, (c, y, zt, zb, rt, rb) in enumerate(grid):
    for j in range(NZ + 1):
        t = j / NZ  # 0 the foot, 1 the top edge
        z = zb + (zt - zb) * t
        r = rb + (rt - rb) * t  # its paint the column's red, stretched
        w = fwidth(z) * (1 - t ** 8) ** 0.5 * (0.5 + 0.5 * np.sin(np.pi * (i + 0.5) / len(grid)) ** 0.5)
        uvv = ((c - crop_x0) / (crop_x1 - crop_x0), 1 - (r - crop_y0) / (crop_y1 - crop_y0))
        for sd in (1, -1):
            idx[i, j, sd] = len(verts)
            verts.append((x_mid + sd * max(w, 0.004), y, z)); uvs.append(uvv)
n = len(grid)
for i in range(n - 1):
    for j in range(NZ):
        faces.append((idx[i, j, 1], idx[i + 1, j, 1], idx[i + 1, j + 1, 1], idx[i, j + 1, 1]))
        faces.append((idx[i, j, -1], idx[i, j + 1, -1], idx[i + 1, j + 1, -1], idx[i + 1, j, -1]))
    faces.append((idx[i, NZ, 1], idx[i + 1, NZ, 1], idx[i + 1, NZ, -1], idx[i, NZ, -1]))  # the top edge
    faces.append((idx[i, 0, -1], idx[i + 1, 0, -1], idx[i + 1, 0, 1], idx[i, 0, 1]))  # the foot
for i, flip in ((0, False), (n - 1, True)):  # its front and back ends
    for j in range(NZ):
        q = (idx[i, j, 1], idx[i, j + 1, 1], idx[i, j + 1, -1], idx[i, j, -1])
        faces.append(q if flip else q[::-1])
sec = grid
cim = load(PROF)[crop_y0:crop_y1, crop_x0:crop_x1]
# the crest's red run out over the board's grey round it (its edge texels the background's)
keep = red(cim)
col = cim * keep[..., None]; wgt = keep.astype(np.float32)
for _ in range(400):
    if wgt.min() > 0: break
    sc_ = sum(np.roll(np.roll(col, a_, 0), b_, 1) for a_ in (-1, 0, 1) for b_ in (-1, 0, 1))
    sw_ = sum(np.roll(np.roll(wgt, a_, 0), b_, 1) for a_ in (-1, 0, 1) for b_ in (-1, 0, 1))
    g = (wgt == 0) & (sw_ > 0)
    col[g] = sc_[g] / sw_[g][:, None]; wgt[g] = 1
cim = np.where(keep[..., None], cim, col)
ch, cw = cim.shape[:2]
cimg = bpy.data.images.new("athena_cimier", cw, ch)
cimg.pixels.foreach_set(np.concatenate([cim[::-1], np.ones((ch, cw, 1), np.float32)], 2).ravel()); cimg.pack()
cm = bpy.data.materials.new("cimier"); cm.use_nodes = True
cb = cm.node_tree.nodes["Principled BSDF"]
cb.inputs["Metallic"].default_value = 0; cb.inputs["Roughness"].default_value = 1
ct = cm.node_tree.nodes.new("ShaderNodeTexImage"); ct.image = cimg
cm.node_tree.links.new(ct.outputs["Color"], cb.inputs["Base Color"])
if "crest-glb" in OPT:  # the crest modelled in Sculta (built in the model's frame): painted by projecting the profile onto it
    bpy.ops.import_scene.gltf(filepath=OPT["crest-glb"])
    sob = [ob for ob in bpy.context.selected_objects if ob.type == "MESH"]
    for ob in sob: ob.select_set(True)
    bpy.context.view_layer.objects.active = sob[0]
    if len(sob) > 1: bpy.ops.object.join()
    sob = bpy.context.view_layer.objects.active; sob.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # (v11: « refaire la texture du cimier. Réutiliser la texture du modèle original de cimier? »: with --crest-paint=mint
    # the crest keeps Mint's own paint, its UVs and its maps, instead of the board's profile projected onto it)
    MINT = OPT.get("crest-paint") == "mint"
    cme = sob.data; cmat = cme.materials[0] if (MINT and len(cme.materials)) else None
    cme.materials.clear(); bpy.data.objects.remove(sob)
    cv = np.empty(len(cme.vertices) * 3); cme.vertices.foreach_get("co", cv); cv = cv.reshape(-1, 3)
    print("sculta crest bbox", np.round(cv.min(0), 3), np.round(cv.max(0), 3), flush=True)
    cv = np.stack([x_mid + cv[:, 2], cv[:, 0], cv[:, 1]], 1)  # (Sculta: X = y, Y = z, Z = x - x_mid)
    cme.vertices.foreach_set("co", cv.ravel()); cme.update()
    verts = [tuple(v) for v in cv]
    li = np.empty(len(cme.loops), int); cme.loops.foreach_get("vertex_index", li)
    lc = px_nose - (cv[li, 1] - y_nose) / SP
    lr = pb - cv[li, 2] / SP
    luv = np.stack([(lc - crop_x0) / (crop_x1 - crop_x0), 1 - (lr - crop_y0) / (crop_y1 - crop_y0)], 1)
    if not MINT:
        if not cme.uv_layers: cme.uv_layers.new()
        cme.uv_layers.active.data.foreach_set("uv", np.clip(luv, 0.002, 0.998).astype(np.float32).ravel())
else:
    cme = bpy.data.meshes.new("cimier"); cme.from_pydata(verts, [], faces)
    cme.uv_layers.new().data.foreach_set("uv", np.array([uvs[i] for f in faces for i in f], np.float32).ravel())
cme.materials.append(cmat if ("crest-glb" in OPT and MINT and cmat is not None) else cm)
for p in cme.polygons: p.use_smooth = True
cme.validate(); cme.update()
cob = bpy.data.objects.new("cimier", cme); bpy.context.scene.collection.objects.link(cob)
print("crest: columns", len(sec), "verts", len(verts), "y", round(min(v[1] for v in verts), 3), round(max(v[1] for v in verts), 3),
      "x", round(min(v[0] for v in verts), 3), round(max(v[0] for v in verts), 3), flush=True)

# the crest's holder (the user, 15/12: « combler l'espace entre le casque et le cimier avec une pièce de métal, comme
# sur la version 2D »): a gold band under the crest, from the helmet's top up into the crest's foot, slice by slice
# along it, wherever the crest stands clear of the helmet
if "--support" in sys.argv and "--dome" in sys.argv:
    ccv = np.empty(len(cme.vertices) * 3); cme.vertices.foreach_get("co", ccv); ccv = ccv.reshape(-1, 3)
    HW = 0.034
    bm = bmesh.new(); bm.from_mesh(me); ul = bm.loops.layers.uv.active
    runs, run = [], []
    for ys in np.arange(ccv[:, 1].min(), ccv[:, 1].max(), 0.008):
        near_ = ccv[np.abs(ccv[:, 1] - ys) < 0.005]
        # (the dome's own surface, not the model's top: the wings stand above it)
        q_ = 1 - ((ys - cy) / ry) ** 2
        d = cz + rz * np.sqrt(q_) if q_ > 0.05 else None
        if len(near_) and d is not None and near_[:, 2].min() - d > 0.003:
            run.append((ys, d - 0.02, near_[:, 2].min() + 0.012)); miss = 0
        elif run:
            miss = miss + 1 if run else 0
            if miss > 3: runs.append(run); run = []  # (a slice or three missed, the band carried over them)
    if run: runs.append(run)
    nf, allf = 0, []
    for run in runs:
        if len(run) < 2: continue
        sl = [[bm.verts.new((x_mid + sx * HW, ys, z)) for sx, z in ((-1, lo), (1, lo), (1, hi), (-1, hi))] for ys, lo, hi in run]
        fs = []
        for a, b in zip(sl, sl[1:]):
            for i in range(4):
                fs.append(bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i])))
        fs.append(bm.faces.new(sl[0][::-1])); fs.append(bm.faces.new(sl[-1]))
        for f in fs:
            f.material_index = 0
            for l in f.loops: l[ul].uv = guv
        nf += len(fs); allf += fs
    bmesh.ops.recalc_face_normals(bm, faces=allf)
    bm.to_mesh(me); bm.free(); me.update()
    print("crest holder", len(runs), "runs,", nf, "faces", flush=True)
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)

if "overlay" in OPT:  # the model's profile laid over the board's (body green, crest yellow), to judge the crest by eye
    ov = P.copy()
    def dots(cv_, col_):
        cc = np.round(px_nose - (cv_[:, 1] - y_nose) / SP).astype(int); rr = np.round(pb - cv_[:, 2] / SP).astype(int)
        ok = (cc >= 0) & (cc < ov.shape[1]) & (rr >= 0) & (rr < ov.shape[0])
        ov[rr[ok], cc[ok]] = col_
    dots(co, (0.1, 0.9, 0.2))
    cvv = np.empty(len(cme.vertices) * 3); cme.vertices.foreach_get("co", cvv); cvv = cvv.reshape(-1, 3)
    print("overlay crest", len(cvv), np.round(cvv.min(0), 3), np.round(cvv.max(0), 3), flush=True); dots(cvv, (1.0, 0.9, 0.0))
    oi = bpy.data.images.new("overlay", ov.shape[1], ov.shape[0])
    oi.pixels.foreach_set(np.concatenate([ov[::-1], np.ones(ov.shape[:2] + (1,), np.float32)], 2).ravel())
    oi.filepath_raw = OPT["overlay"]; oi.file_format = "PNG"; oi.save()

# ------------------------------------------------------------------ matte, painted, the cyan its only light
for n in list(nt.nodes):
    if n.type == "NORMAL_MAP": nt.nodes.remove(n)
bsdf.inputs["Metallic"].default_value = 0.0
bsdf.inputs["Roughness"].default_value = 1.0
for k in ("Metallic", "Roughness"):
    for l in list(bsdf.inputs[k].links): nt.links.remove(l)
rgb = px[..., :3]
mx, mn = rgb.max(-1), rgb.min(-1)
glowm = (rgb[..., 2] > 0.55) & (rgb[..., 2] > rgb[..., 0] + 0.2) & (mx - mn > 0.25)
g = np.zeros_like(px); g[..., 3] = 1
g[..., :3] = rgb * glowm[..., None] * 0.9
gimg = bpy.data.images.new("athena_lueur", W, H); gimg.pixels.foreach_set(g.ravel()); gimg.pack()
tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = gimg
nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.0
nt.nodes.active = bsdf.inputs["Base Color"].links[0].from_node  # (the paint shown in the viewport, not the glow)
print("glow texels", int(glowm.sum()), flush=True)

# ------------------------------------------------------------------ the marks for the rig
z, ax = co[:, 2], np.abs(co[:, 0])
arm = ((ax > 0.33) & (z > 1.55) & (z < 2.85)).astype(np.float32)
fore = ((ax > 0.5) & (z > 1.55) & (z < 2.25)).astype(np.float32)
robe = ((arm == 0) & (z < 2.9)).astype(np.float32)
for n_, a_ in (("_arm", arm), ("_fore", fore), ("_robe", robe)):
    me.attributes.new(n_, "FLOAT", "POINT").data.foreach_set("value", a_)
hands = co[fore > 0]
for s in (-1, 1):
    hs = hands[hands[:, 0] * s > 0]
    lowh = hs[hs[:, 2] < hs[:, 2].min() + 0.12]
    print("hand", s, "fist (x, z, -y)", np.round([lowh[:, 0].mean(), lowh[:, 2].mean(), -lowh[:, 1].mean()], 3).tolist(), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
