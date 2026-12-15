"""Apollon B at rest, holding his bow (the user on v7, 15/12: « Fais en sorte qu'il tienne l'arc au repos, et donne lui
une posture de repos plus naturelle »): Meshy's A pose bent, no rig, by turning the arms' points about their joints
read off the mesh (apollonb.py's marks `_arm`, `_fore`, and the hands beyond them), each turn blended over a few cm
round its joint so the skin bends instead of tearing:
- both arms lowered at the shoulder, from about 32 degrees off his side to ARM_DOWN;
- the right hand first closed in the A pose, Seth's way (sethouas-grip.mjs): a rod across the palm, the four fingers
  rolled round it past the knuckles, the thumb turned at its base and middle joint round it the other way, its pad on
  the bow and its tip meeting the fingertips (the pinch);
- the right forearm raised forward at the elbow (ELBOW_R) as board B holds it, then turned about its length until the
  rod stands upright, thumb on top;
- the left elbow a little bent (ELBOW_L), the hand open by his thigh.
Writes out.glb and out.json: the grip's middle, its axis and the rod's radius, where apollonb-assemble.py puts the bow.
Usage: Blender -b --factory-startup -P apollonb-pose.py -- in.glb out.glb [--godfist]
  --godfist: the right hand left as it is, only the arm posed; out.json then gives godfist.py its elbow, wrist (just
  inside the bracer's end) and hand length, and the common fist is set on after (godfist.py, --axis=0,0,1)."""
import sys, json, math, bpy, numpy as np

ARGS = sys.argv[sys.argv.index("--") + 1:]
src, dst = ARGS[:2]
# --godfist: the right hand left as Meshy made it (godfist.py cuts it off at the bracer's end and sets the gods'
# common fist there, the user 15/12: « A refaire avec le poing validé »); only the arm posed, its marks written out
GODFIST = "--godfist" in ARGS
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
    track = np.zeros((0, 3))
    if s < 0 and not GODFIST:
        # 0. the fist, closed in the A pose, before the arm moves (the user on v8, 15/12: « il faut que l'arc soit dans
        # la paume, les quatre doigts repliés, le pouce en pince en opposition. S'inspirer d'Odin ou de Seth »), Seth's
        # way (sethouas-grip.mjs). The hand's frame: dh its length (the bracer's end, the wrist, to the fingertips), Nh
        # its palm's side (toward his thigh), Wh across it toward the thumb. A rod across the palm along Wh, before the
        # knuckles: the four fingers past them rolled round it by their length (their backs outside), the thumb rolled
        # round it the other way, by the wrist's side, its pad onto the fingertips over the index: the pinch.
        Bc = P[BR].mean(0); dh = (tip - Bc) / np.linalg.norm(tip - Bc)
        W0 = Bc + dh * np.percentile((P[BR] - Bc) @ dh, 99)
        Hm = ((P - W0) @ dh > -0.02) & (np.linalg.norm(P - W0, axis=1) < 0.45)
        hp = P[Hm]
        Nh = np.linalg.eigh(np.cov((hp - hp.mean(0)).T))[1][:, 0]
        Nh = Nh - dh * (Nh @ dh); Nh /= np.linalg.norm(Nh)
        if Nh[0] * -s < 0: Nh = -Nh  # (the palm toward his thigh)
        Wh = np.cross(dh, Nh)
        t_, w_, n_ = (hp - W0) @ dh, (hp - W0) @ Wh, (hp - W0) @ Nh
        HLh = float(t_.max()); KN = 0.52 * HLh  # the knuckles (Meshy's fingers part there)
        near = t_ < 0.62 * HLh
        # the palm shortened by a quarter (« vue de profil, la main est étirée alors que le poing devrait être fermé »):
        # everything past the wrist drawn back along the hand, the fingers keeping their length
        PALM = 0.75
        sh = (np.clip(t_, 0.03, KN) - 0.03) * (PALM - 1)
        hp = hp + np.outer(sh, dh); t_ = t_ + sh
        KN = 0.03 + (KN - 0.03) * PALM
        if np.percentile(w_[near], 99.5) < -np.percentile(w_[near], 0.5): Wh, w_ = -Wh, -w_  # (the thumb on +Wh)
        edge = float(np.percentile(w_[t_ > 0.75 * HLh], 98))  # the index's outer side
        mw = smooth(w_, edge - 0.015, edge + 0.01) * near * smooth(t_, 0.03, 0.07)  # the thumb (not the wrist's edge)
        fing = (t_ > KN) & (mw < 0.5)
        # each finger's middle line (Meshy's fingers lie fanned at several depths: their spread is not their
        # thickness), by its column across the hand and its length
        fi = np.flatnonzero(fing); n_mid = n_.copy()
        near_ = (np.abs(t_[fi][:, None] - t_[fi][None]) < 0.012) & (np.abs(w_[fi][:, None] - w_[fi][None]) < 0.008)
        nn = np.where(near_, n_[fi][None], np.nan)
        n_mid[fi] = (np.nanmax(nn, 1) + np.nanmin(nn, 1)) / 2  # (halfway between its back and its pad)
        for _ in range(3):  # (eased along its length)
            n_mid[fi] = np.array([n_mid[fi][row].mean() for row in near_])
        HT = float(np.percentile(np.abs(n_ - n_mid)[fing], 90))  # a finger's half thickness
        RM = 0.03  # the bow's grip, held tight (v9's 0.042, a wide loose ring: « la main ne serre pas assez »)
        n_pf = float(np.percentile(n_[(t_ > 0.3 * KN) & (t_ < KN) & (w_ < edge)], 95))  # the palm's face
        n_c = n_pf + RM
        C3 = W0 + dh * KN + Nh * n_c  # the rod's middle line, along Wh through it
        def at(phi, r): return C3 + np.outer(r * -np.cos(phi), Nh) + np.outer(r * np.sin(phi), dh)
        new = hp.copy()
        # bent about its middle line at RM + HT, so it keeps its length (v9 bent every depth by the rod's radius: the
        # finger's back, far out, stretched to three times its length, « les doigts sont étirés »)
        rc = RM + HT
        r = np.maximum(rc + (n_mid - n_)[fing], RM)  # the flesh pressed onto the rod, never into it
        th = np.minimum((t_[fing] - KN) / rc, 1.5 * math.pi)
        kb_ = smooth(t_[fing], KN, KN + 0.025)[:, None]  # (eased in over the knuckles: Meshy's fingers lie a little off the palm's plane)
        new[fing] = hp[fing] * (1 - kb_) + (at(th, r) + np.outer(w_[fing], Wh)) * kb_
        # the thumb: its base where it leaves the palm's edge, its length from there; rolled the other way round the
        # rod (by the wrist's side, then the far side), its radius from where it starts down to just over the curled
        # fingertips, drawn over the index's end
        thb = mw > 0.5
        B = hp[thb & (w_ < edge + 0.02)].mean(0); Tt = hp[thb][np.argmax(w_[thb])]
        A0 = (Tt - B) / np.linalg.norm(Tt - B)
        sl = (hp - B) @ A0; Lt = float(sl[thb].max())
        e1 = Nh - A0 * (Nh @ A0); e1 /= np.linalg.norm(e1); e2 = np.cross(A0, e1)
        rel = B - C3; phiB = math.atan2(rel @ dh, -(rel @ Nh)); rB = math.hypot(rel @ dh, rel @ Nh)
        c1 = (hp - B - np.outer(sl, A0)) @ e1; c2 = (hp - B - np.outer(sl, A0)) @ e2
        TH_HALF = float(np.percentile(np.abs(c1[thb & (sl > 0.3 * Lt)]), 90))  # the thumb's half thickness
        r_end = 0.92 * RM + TH_HALF  # its pad on the bow's grip
        wB = float((B - W0) @ Wh); w_end = edge + 0.3 * TH_HALF  # just over the index
        sm_ = np.clip(sl / Lt, 0, 1)
        rr = rB + (r_end - rB) * smooth(sm_, 0.0, 0.55)
        # round by its own length (not stretched): its tip then meets the fingertips from the other side
        ds = Lt / 200; ss = np.arange(201) * ds
        ph_tab = phiB - np.r_[0, np.cumsum(ds / (rB + (r_end - rB) * smooth(ss[1:] / Lt, 0.0, 0.55)))]
        PHI_END = float(ph_tab[-1])
        phi = np.interp(np.clip(sl, 0, Lt), ss, ph_tab)
        # bent as a thumb bends, not remapped point by point (that tore its skin into flaps): turned whole at its base
        # toward the curve's middle, then its end half turned at its middle joint toward the curve's end
        def Q(x):
            ph = float(np.interp(x, ss, ph_tab)); r_ = rB + (r_end - rB) * smooth(x / Lt, 0.0, 0.55)
            return C3 + (-math.cos(ph) * Nh + math.sin(ph) * dh) * r_ + Wh * (wB + (w_end - wB) * x / Lt)
        def turn(P_, c, a, b, w):
            k = np.cross(a, b); sn = np.linalg.norm(k)
            if sn < 1e-9: return P_
            return rot(P_, c, k, np.full(len(P_), math.atan2(sn, a @ b)), w)
        J1 = B; J2 = B + A0 * 0.5 * Lt
        w1 = mw * smooth(sl, -0.005, 0.03); w2 = mw * smooth(sl, 0.42 * Lt, 0.58 * Lt)
        d1 = (Q(0.5 * Lt) - J1); d1 /= np.linalg.norm(d1)
        th1 = turn(new, J1, A0, d1, w1)
        J2n = turn(J2[None], J1, A0, d1, np.ones(1))[0]
        d2 = Q(Lt) - J2n; d2 /= np.linalg.norm(d2)
        new = turn(th1, J2n, d1, d2, w2)
        bw = w1[:, None]
        P[np.flatnonzero(Hm)] = new
        track = np.array([C3, C3 + Wh, C3 + dh])
        print("fist: knuckles", round(KN, 3), "finger half", round(HT, 3), "of", round(HLh, 3), "rod radius", round(RM, 3), "thumb", int(thb.sum()),
              "long", round(Lt, 3), "from", round(math.degrees(phiB), 1), "to", round(math.degrees(PHI_END), 1),
              "radius", round(rB, 3), "to", round(r_end, 3), "thick", round(TH_HALF, 3), flush=True)
    # 1. lowered at the shoulder
    target = np.array([s * math.sin(math.radians(ARM_DOWN)), 0.0, -math.cos(math.radians(ARM_DOWN))])
    kax = np.cross(d, target); ang = math.asin(min(1.0, np.linalg.norm(kax)))
    t = (P - S) @ d
    w = smooth(t, -0.06, 0.12)
    P = rot(P, S, kax, np.full(len(P), ang), w)
    if len(track): track = rot(track, S, kax, np.full(3, ang), np.ones(3))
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
    if len(track): track = rot(track, E, kb, np.full(3, bend), np.ones(3))
    Wr = rot(Wr[None], E, kb, np.array([bend]), np.array([1.0]))[0]
    tip = rot(tip[None], E, kb, np.array([bend]), np.array([1.0]))[0]
    if s < 0 and GODFIST:
        # the bracer's end along the forearm (the wrist, where the common fist goes), the hand's length past it
        f = (Wr - E) / np.linalg.norm(Wr - E)
        Wb = E + f * float(np.percentile((P[BR] - E) @ f, 99))
        hand = float((tip - Wb) @ f)
        Wb = Wb - f * 0.045  # (the fist's cuff inside the bracer, kept whole: godfist.py --keep=_FORE)
        out = {"elbow": E.tolist(), "wrist": Wb.tolist(), "hand": hand, "radius": 0.03}
        print("godfist marks", {k: np.round(v, 3).tolist() for k, v in out.items()}, flush=True)
    if s < 0 and not GODFIST:
        # 3. the forearm turned about its length (from the elbow to the wrist) until the rod stands upright, the
        # thumb on top: the bow held upright at rest
        f = (Wr - E) / np.linalg.norm(Wr - E)
        Wd = track[1] - track[0]; Wp = Wd - f * (Wd @ f); zp = np.array([0, 0, 1.0]) - f * f[2]
        phi_t = math.atan2(np.cross(Wp, zp) @ f, Wp @ zp)
        tw = smooth((P - E) @ f, 0.0, float((Wr - E) @ f))
        P = rot(P, Wr, f, np.full(len(P), phi_t), tw)
        track = rot(track, Wr, f, np.full(3, phi_t), np.ones(3))
        ax_ = (track[1] - track[0]) / np.linalg.norm(track[1] - track[0])
        # 4. what the twist cannot reach (the rod leaning forward, as the planche holds it upright in profile too):
        # the hand bent at the wrist until the rod stands straight up
        kw = np.cross(ax_, np.array([0, 0, 1.0])); aw = math.asin(min(1.0, np.linalg.norm(kw)))
        if aw > 1e-4:
            ww = smooth((P - Wr) @ f, -0.02, 0.03)
            P = rot(P, Wr, kw, np.full(len(P), aw), ww)
            track = rot(track, Wr, kw, np.full(3, aw), np.ones(3))
            ax_ = (track[1] - track[0]) / np.linalg.norm(track[1] - track[0])
            print("wrist bent", round(math.degrees(aw), 1), flush=True)
        out = {"grip": track[0].tolist(), "axis": ax_.tolist(), "forward": ((track[2] - track[0])).tolist(), "radius": RM,
               "elbow": E.tolist(), "wrist": Wr.tolist(), "hand": float(HLh)}  # (for godfist.py, the common fist)
        print("forearm turned", round(math.degrees(phi_t), 1), "rod", np.round(ax_, 3).tolist(), "grip", np.round(track[0], 3).tolist(), flush=True)
    V[A] = P

me.vertices.foreach_set("co", V.ravel()); me.update()
if me.has_custom_normals: bpy.ops.object.select_all(action="SELECT"); bpy.context.view_layer.objects.active = o; bpy.ops.mesh.customdata_custom_splitnormals_clear()
for p in me.polygons: p.use_smooth = True
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
json.dump(out, open(dst.rsplit(".", 1)[0] + ".json", "w"))
print("->", dst)
