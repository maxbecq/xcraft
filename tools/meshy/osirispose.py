"""Osiris C with his arms crossed as on board C (the user, 15/12: « fais en sorte qu'il tienne ses bras et ses accessoires
croisés comme sur l'image 2D »): upper arms down at his sides, elbows out, forearms in front of him, fists before the belt,
the crook in his right fist (-x) rising to his left shoulder, the flail in his left fist rising to his right one, the crook
in front where they cross. The Meshy body has no rig: each arm gets a chain of bones (upper arm, forearm, hand, fingers)
weighted along the arm's own axis, posed (law of cosines, elbow out), the fingers curled shut, blended on the mesh.
Usage: Blender -b --factory-startup -P osirispose.py -- osiriscorps-out.glb out.glb [name=value ...]
The v3 stills (15/12): wy=-0.34 wz=1.70 lean=3 wx=0.24 gx=0.07 dy=0.03 bk=0.04 kn=0.45 curl=130 flip=1"""
import sys, math, bpy, numpy as np
from mathutils import Vector, Matrix
src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
A = dict(a.split("=") for a in sys.argv[sys.argv.index("--") + 3:])  # tuning, name=value
f = lambda k, d: float(A.get(k, d))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects["corps"]
for p in bpy.data.objects:
    if p.type == "MESH": p.parent = None
me = o.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)


def chain(sx):
    """shoulder, elbow, wrist, knuckles, fingertip of one arm (A-pose), from its slices"""
    arm = V[(sx * V[:, 0] > 0.36) & (V[:, 2] > 1.1) & (V[:, 2] < 2.05)]
    zs = np.arange(1.55, 2.0, 0.05)
    c = np.array([arm[(arm[:, 2] > z) & (arm[:, 2] < z + 0.05)].mean(0) for z in zs])
    d = c[0] - c[-1]; d /= np.linalg.norm(d)  # down the arm
    tip = arm[arm[:, 2] < arm[:, 2].min() + 0.02].mean(0)
    S = c[-1] - d * ((2.2 - c[-1][2]) / -d[2])  # the axis up to the shoulder's height
    W = c[-1] + d * ((1.46 - c[-1][2]) / d[2])
    E = S + (W - S) * 0.52
    K = W + (tip - W) * float(A.get("kn", 0.5))
    return [Vector(x) for x in (S, E, W, K, tip)]


J = {s: chain(sx) for sx, s in ((-1, "R"), (1, "L"))}
for s in "RL": print(s, "joints", [[round(v, 3) for v in p] for p in J[s]], flush=True)
FWD = np.array([0, -1.0, 0])
nz = lambda v: v / np.linalg.norm(v)


def rot(axis, deg):
    return np.array(Matrix.Rotation(math.radians(deg), 3, Vector(axis)))


def frame(a, h):
    """rotation whose columns are a, h, a x h"""
    a = nz(a); h = nz(h - a * (h @ a)); return np.column_stack([a, h, np.cross(a, h)])


# Weights: along each arm's polyline, a vertex near it (beyond the torso) belongs to the segment it projects on,
# blended across each joint; the rest stays.
R = 0.2
out = V.copy(); total = np.zeros(len(V))
moved = np.zeros_like(V)
FIST = {}
for sx, side in ((-1, "R"), (1, "L")):
    P = np.array([list(p) for p in J[side]]); S, E, W, K, T = P
    L = np.linalg.norm(np.diff(P, axis=0), axis=1); cum = np.concatenate([[0], np.cumsum(L)])
    best_d = np.full(len(V), 9.0); best_s = np.zeros(len(V))
    for i in range(4):
        a, b = P[i], P[i + 1]; ab = b - a
        t = np.clip(((V - a) @ ab) / (ab @ ab), -0.3 if i == 0 else 0, 1.2 if i == 3 else 1)
        d = np.linalg.norm(V - (a + t[:, None] * ab), axis=1)
        m = d < best_d; best_d[m] = d[m]; best_s[m] = cum[i] + t[m] * L[i]
    near = (best_d < R) & (sx * V[:, 0] > 0) & (V[:, 2] > 1.0)
    ws = np.clip((best_s + 0.06) / 0.14, 0, 1) * near  # the shoulder: none 0.06 above the joint, all 0.08 below
    seg = np.zeros((len(V), 4)); lo = np.zeros(len(V))
    for i, bl in enumerate((0.07, f("bw", 0.035), f("bk", 0.02))):
        u = np.clip((best_s - cum[i + 1]) / bl + 0.5, 0, 1)
        seg[:, i] = (1 - u) - lo; lo = 1 - u
    seg[:, 3] = 1 - lo
    seg = np.clip(seg, 0, 1) * ws[:, None]
    # The pose: the wrist to its target, the elbow out and back (law of cosines); each segment turned as a frame
    # (its direction and its bend axis) so the arm does not twist on itself.
    Wt = np.array([sx * f("wx", 0.22), f("wy", -0.2) + sx * f("dy", 0.0), f("wz", 1.66)])
    Lu, Lf = L[0], L[1]
    dv = Wt - S; dist = min(np.linalg.norm(dv), Lu + Lf - 1e-3); u = nz(dv)
    pole = nz(np.array([sx * f("px", 1.0), f("py", 0.6), f("pz", 0.0)]))
    n = nz(pole - u * (pole @ u))
    ca = (Lu * Lu + dist * dist - Lf * Lf) / (2 * Lu * dist); al = math.acos(max(-1, min(1, ca)))
    E2 = S + Lu * (math.cos(al) * u + math.sin(al) * n)
    W2 = E2 + Lf * nz(Wt - E2)
    h0 = np.cross(E - S, FWD); h1 = np.cross(E2 - S, W2 - E2)
    Ru = frame(E2 - S, h1) @ frame(E - S, h0).T
    Rf = frame(W2 - E2, h1) @ frame(W - E, Ru @ h0).T @ Ru
    # The hand: its own frame measured on the mesh (wrist to fingertips, and the palm's normal, the hand's thinnest
    # axis), set straight on the forearm, turned so the fingers close round the staff: the staff runs along
    # d x p, the palm faces the body. The forearm takes that turn little by little from the elbow to the wrist.
    hv = V[(seg[:, 2] + seg[:, 3]) > 0.5]
    ah = nz(T - W)
    ev = np.linalg.eigh(np.cov((hv - hv.mean(0)).T))[1][:, 0]
    nh = nz(ev - ah * (ev @ ah))
    # the eigenvector's sign is arbitrary: the right palm's (flip to turn it) mirrored for the left
    nh = nh * f("flip", 1) * np.sign(nh[1] or 1) if side == "R" else np.sign(PALM @ nh) * nh
    if side == "R": PALM = nh * [-1, 1, 1]
    g = np.array(Matrix.Rotation(math.radians(-f("lean", 7)), 3, "X") @ Matrix.Rotation(math.radians(-sx * f("tilt", 37)), 3, "Y") @ Vector((0, 0, 1)))
    d = nz(W2 - E2)
    pp = nz(np.cross(g, d))
    if pp[1] < 0: pp = -pp  # palm to the body, the back of the hand forward
    Rh = frame(d, pp) @ frame(ah, nh).T
    K2 = W2 + Rh @ (K - W)
    Rc = rot(np.cross(d, pp), f("curl", 90)) @ Rh
    qf, qh = Matrix(Rf.tolist()).to_quaternion(), Matrix(Rh.tolist()).to_quaternion()
    sf = np.clip((best_s - cum[1]) / L[1], 0, 1)  # how far down the forearm
    for q in range(11):
        m = (np.abs(sf * 10 - q) <= 0.5) if q else (sf * 10 <= 0.5)
        Rq = np.array(qf.slerp(qh, f("twf", 0.8) * q / 10).to_matrix())
        moved[m] += seg[m, 1:2] * ((V[m] - E) @ Rq.T + E2)
    for i, (Rm, p0, p1) in ((0, (Ru, S, S)), (2, (Rh, W, W2)), (3, (Rc, K, K2))):
        moved += seg[:, i:i + 1] * ((V - p0) @ Rm.T + p1)
    total += ws
    T2 = K2 + Rc @ (T - K)
    FIST[side] = Vector((K2 + (W2 + T2) / 2) / 2)
    print(side, "posed elbow", E2.round(3), "wrist", W2.round(3), "knuckles", K2.round(3), "tips", T2.round(3), flush=True)
out = moved + V * (1 - total)[:, None]
me.vertices.foreach_set("co", out.ravel()); me.update()

# The staffs through the fists, crossed: each tilted toward the other shoulder, its top leaning back a little;
# the crook in front where they cross. A staff's origin is its foot; the fist grips it `grip` up from there.
for name, side, tilt, grip in (("crosse", "R", f("tilt", 37), f("gc", 0.33)), ("fleau", "L", -f("tilt", 37), f("gf", 0.33))):
    p = bpy.data.objects[name]
    rm = Matrix.Rotation(math.radians(-f("lean", 7)), 3, "X") @ Matrix.Rotation(math.radians(tilt), 3, "Y")
    p.rotation_mode = "QUATERNION"; p.rotation_quaternion = rm.to_quaternion()
    p.location = FIST[side] + Vector(((-1 if side == "R" else 1) * f("gx", 0), f("gy", 0), 0)) - rm @ Vector((0, 0, grip))
    print(name, "foot", [round(v, 3) for v in p.location], "top", [round(v, 3) for v in p.location + rm @ Vector((0, 0, p.dimensions.z))], flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_apply=True, export_attributes=True)
print("->", dst)
