"""Apollon B at rest, holding his bow (the user on v7, 15/12: « Fais en sorte qu'il tienne l'arc au repos, et donne lui
une posture de repos plus naturelle »): Meshy's A pose bent, no rig, by turning the arms' points about their joints
read off the mesh (apollonb.py's marks `_arm`, `_fore`, and the hands beyond them), each turn blended over a few cm
round its joint so the skin bends instead of tearing:
- both arms lowered at the shoulder, from about 32 degrees off his side to ARM_DOWN;
- the right forearm raised forward at the elbow (ELBOW_R) as board B holds it, the fist before his hip, thumb up;
- its fingers curled round a vertical grip in the palm (a bend about an axis at the grip, their length laid round it),
  the thumb left over them;
- the left elbow a little bent (ELBOW_L), the hand open by his thigh.
Writes out.glb and out.json: the grip's middle and its axis, where apollonb-assemble.py puts the bow.
Usage: Blender -b --factory-startup -P apollonb-pose.py -- in.glb out.glb"""
import sys, json, math, bpy, numpy as np

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
ARM_DOWN = 10.0  # degrees off the vertical, both arms
ELBOW_R, ELBOW_L = 78.0, 14.0  # the elbows' bend, forward
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects["corps"]; me = o.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)


def attr(n):
    a = np.zeros(len(V), np.float32)
    if n in me.attributes: me.attributes[n].data.foreach_get("value", a)
    return a > 0.5


bracer = attr("_FORE")
marks = attr("_ARM") | bracer


def smooth(t, a, b): x = np.clip((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x)


def rot(P, c, axis, ang, w):
    """P turned about the line through c along axis by ang * w (Rodrigues, per point)."""
    k = axis / np.linalg.norm(axis); a = ang * w
    q = P - c; ca, sa = np.cos(a)[:, None], np.sin(a)[:, None]
    return c + q * ca + np.cross(k, q) * sa + k * (q @ k)[:, None] * (1 - ca)


out = {}
for side, s in (("right", -1), ("left", 1)):
    # the arm: its marks and the hand below them, out at its side
    # (the bracers' leather above the elbow carries neither mark: everything out past his flank there too, else it
    # stayed in the A pose and stretched)
    A = (marks | ((V[:, 0] * s > 0.5) & (V[:, 2] > 1.3) & (V[:, 2] < 2.45))) & (V[:, 0] * s > 0.3)
    P = V[A]; BR = bracer[A]
    # its axis: the middle of its points slice by slice down it (shoulder 2.6 to the fingertips)
    zs = np.arange(2.55, P[:, 2].min() - 0.01, -0.05)
    axis_pts = []
    for z in zs:
        q = P[np.abs(P[:, 2] - z) < 0.03]
        q = q[q[:, 0] * s > np.percentile(q[:, 0] * s, 30)] if len(q) > 20 else q  # (off the torso's edge)
        if len(q): axis_pts.append(q.mean(0))
    ax = np.array(axis_pts)
    S = ax[0]; tip = P[np.argmin(P[:, 2])]
    L = np.linalg.norm(tip - S)
    d = (tip - S) / L
    E = S + d * 0.42 * L; Wr = S + d * 0.72 * L  # elbow and wrist along it (the bracer starts at 0.5)
    print(side, "shoulder", np.round(S, 3).tolist(), "tip", np.round(tip, 3).tolist(), "length", round(L, 3),
          "off vertical", round(math.degrees(math.acos(-d[2])), 1), flush=True)
    # 1. lowered at the shoulder
    target = np.array([s * math.sin(math.radians(ARM_DOWN)), 0.0, -math.cos(math.radians(ARM_DOWN))])
    kax = np.cross(d, target); ang = math.asin(min(1.0, np.linalg.norm(kax)))
    t = (P - S) @ d
    w = smooth(t, -0.06, 0.12)
    P = rot(P, S, kax, np.full(len(P), ang), w)
    E = rot(E[None], S, kax, np.array([ang]), np.array([1.0]))[0]
    Wr = rot(Wr[None], S, kax, np.array([ang]), np.array([1.0]))[0]
    tip = rot(tip[None], S, kax, np.array([ang]), np.array([1.0]))[0]
    d = (tip - S) / np.linalg.norm(tip - S)
    # 2. the elbow bent forward (-y)
    bend = math.radians(ELBOW_R if s < 0 else ELBOW_L)
    kb = np.cross(d, np.array([0.0, -1.0, 0.0]))
    t2 = (P - E) @ d
    w2 = smooth(t2, -0.05, 0.06)
    P = rot(P, E, kb, np.full(len(P), bend), w2)
    Wr = rot(Wr[None], E, kb, np.array([bend]), np.array([1.0]))[0]
    tip = rot(tip[None], E, kb, np.array([bend]), np.array([1.0]))[0]
    if s < 0:
        # 3. the fist: the fingers curled round a vertical grip in the palm. The hand's frame: f its length (wrist to
        # fingertips, forward now), n its palm's side, v the thumb's side. Meshy's hand had its palm down once the
        # forearm was raised (its fingers then curled downward, round a level grip): the forearm first turned about
        # its own length, from the elbow to the wrist, until the palm faces his body (+x), the thumb up.
        f = (tip - Wr) / np.linalg.norm(tip - Wr)
        H = (P - Wr) @ f > -0.02
        HL = float(((P[H] - Wr) @ f).max())
        palm = P[H & ((P - Wr) @ f < 0.5 * HL)]
        c_ = palm.mean(0); ev, evec = np.linalg.eigh(np.cov((palm - c_).T))
        n0 = evec[:, 0]; n0 = n0 - f * (n0 @ f); n0 /= np.linalg.norm(n0)
        tipsP = P[H & ((P - Wr) @ f > 0.85 * HL)]
        if ((tipsP - c_) @ n0).mean() < 0: n0 = -n0  # (Meshy's relaxed fingers bend a little toward the palm)
        want = np.array([1.0, 0.0, 0.0]); want = want - f * (want @ f); want /= np.linalg.norm(want)
        phi = math.atan2(np.cross(n0, want) @ f, n0 @ want)
        tw = smooth((P - E) @ f, 0.0, float((Wr - E) @ f))  # (the forearm twists along its length)
        P = rot(P, Wr, f, np.full(len(P), phi), tw)
        print("forearm turned", round(math.degrees(phi), 1), "degrees: palm to +x", flush=True)
        n = want
        v = np.cross(f, n)
        if v[2] < 0: v = -v
        # the knuckles: the wrist where the bracer ends (its leather carries `_fore`), the palm 0.55 of the hand from
        # there (from 0.5 of the whole length they bent the palm too, and the back of the hand swept a wide arc ahead)
        wa = float(np.percentile(((P[BR] - Wr) @ f)[((P[BR] - Wr) @ f) > -0.3], 99)) if BR.any() else 0.0
        hl = HL - wa
        K = Wr + f * (wa + 0.55 * hl)
        hp = P[H]
        p_ = (hp - K) @ n; q_ = (hp - K) @ v; a_ = (hp - K) @ f
        # the thumb: of the hand's top and bottom edges past the knuckles, the one reaching less far (the palm's side
        # read off its PCA came out wrong: the thumb down, the palm turned out, the index taken for the thumb)
        fin = a_ > -0.03
        top_, bot_ = fin & (q_ > np.percentile(q_[fin], 85)), fin & (q_ < np.percentile(q_[fin], 15))
        if a_[bot_].max() < a_[top_].max():  # the thumb below: the hand turned a half turn more about its length
            P = rot(P, Wr, f, np.full(len(P), math.pi), tw)
            hp = P[H]
            p_ = (hp - K) @ n; q_ = (hp - K) @ v; a_ = (hp - K) @ f
            print("hand turned a half turn more: thumb up", flush=True)
        mid_p = np.median(p_[(a_ > 0) & (a_ < 0.04)]) if ((a_ > 0) & (a_ < 0.04)).any() else 0.0
        R = 0.05  # the bow's grip (0.035 across its half) and a finger's half thickness
        fin = a_ > 0
        thumb = fin & (q_ > np.percentile(q_[fin], 85)) & (a_ < 0.07)  # (its top edge near the knuckles: the thumb, left lying over the fist; further out on that edge, the index, curled)
        cur = fin & ~thumb
        pp = np.clip(p_ - mid_p, -0.025, 0.025)  # (the hand leans a little: its fingers lay at several depths, the
        # furthest swept round wide and stood out past the grip; each brought to a finger's thickness about the tube)
        th = np.minimum(a_ / R, 1.15 * math.pi)  # (no further round than the palm)
        # bent about the vertical line at K + n (mid_p + R): radius R - pp from it
        newp = (mid_p + R) - (R - pp) * np.cos(th)
        newa = (R - pp) * np.sin(th)
        hp2 = hp.copy()
        hp2[cur] = (K + np.outer(newp[cur], n) + np.outer(q_[cur], v) + np.outer(newa[cur], f))
        # (a few stray points of the lower fingers, outside the clamp, still stood out ahead of the fist as a spike:
        # nothing but the thumb past the tube's front)
        ah = (hp2 - K) @ f
        over = ~thumb & (ah > R + 0.02)
        hp2[over] -= np.outer(ah[over] - (R + 0.02), f)
        print("curl moved", round(float(np.linalg.norm(hp2 - hp, axis=1).max()), 3), "pulled in", int(over.sum()), flush=True)
        P[np.flatnonzero(H)] = hp2
        G = K + n * (mid_p + R)
        out = {"grip": G.tolist(), "axis": v.tolist(), "forward": f.tolist()}
        print("curl", int(cur.sum()), "of", len(hp), "a", np.round([a_.min(), a_.max()], 3).tolist(), "p", np.round([p_.min(), p_.max(), mid_p], 3).tolist(), "q", np.round([q_.min(), q_.max()], 3).tolist(), "f", np.round(f, 2).tolist(), "v", np.round(v, 2).tolist(), flush=True)
        print("fist: wrist at", round(wa, 3), "hand", round(HL, 3), "grip radius", round(R, 3), "grip at", np.round(G, 3).tolist(), flush=True)
    V[A] = P

me.vertices.foreach_set("co", V.ravel()); me.update()
if me.has_custom_normals: bpy.ops.object.select_all(action="SELECT"); bpy.context.view_layer.objects.active = o; bpy.ops.mesh.customdata_custom_splitnormals_clear()
for p in me.polygons: p.use_smooth = True
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
json.dump(out, open(dst.rsplit(".", 1)[0] + ".json", "w"))
print("->", dst)
