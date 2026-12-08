"""Apollon v6 (08/12): the Meshy model regenerated with his cape on his back, blue, no wreath and no shield (task
01a2531b, references xcraft-revues/dieux/apollon/meshy-cape-dos/), packed as apollonpack.py packs v5, with:
  R_ELBOW, R_WRIST: his bent right arm's elbow and wrist on this mesh (defaults: v5's);
  SHIELD unset: no gold patch looked for on his back; SHIELD_FROM=game.glb: the game's Hoplon shield taken from that glb
  (its place read from the glTF, Blender misplaces a bone's child), scaled by the hips' heights, centred on his spine,
  SHIELD_GAP (0.02) off his cape;
  CAPE_BLUE=1 (default): his blue cape's texels turned red first, so the team pass below makes them the team blue.
The chain (08/12):
  blender -b --factory-startup --disable-autoexec --python tools/meshy/apollon6-idle-merge.py -- clips-tir-mort.glb attente.glb clips.glb   (DAMP=0.15)
  SHIELD_FROM=v5.glb (git show d467fda1^:public/models/apollon-meshy.glb) LAUREL_FROM=laurel_wreath_sleepingcattoo.glb LAUREL_AT=0.75 LAUREL_GAP=0 LAUREL_TILT=18 LAUREL_NARROW=0.88 BOW_UP=1 \
    blender ... --python tools/meshy/apollon6pack.py -- clips.glb marche.glb bow_from.glb packed.glb
  <Blender's python3, numpy> tools/meshy/glb-scale.py packed.glb public/models/apollon-meshy.glb 1.1176   (1.7 high to 1.9, the game's measures: eyes, halo, cape.ts)
bow_from.glb: git show 3c6c0c85:public/models/apollon-meshy.glb. The v5 notes follow.

Apollon v5 (05/12) packed for the game's clip path (models.ts CHARACTERS): the Meshy rig with its clips renamed to
the game's roles (idle, walk, attack, die), the shot (Archery Shot 1, the bow in its left hand) mirrored left to right
so the bow is in his right fist as on the ChatGPT views, and the v4 golden bow (material 'arc') bound whole to that
hand. The red cape turned to the team colour as tools/meshy/teamred.py does (not run after: Blender's reimport loses
the bow bound to the bone).
Usage: blender -b --factory-startup -P apollonpack.py -- clips.glb walk.glb bow_from.glb out.glb [texture_px [shot.glb]]
  clips.glb: the rig with Idle, Archery_Shot_1, dying_backwards (meshy_animate, actions 0, 225, 189)
  walk.glb: the rig's free walk; bow_from.glb: a model whose 'arc' object is the bow, standing upright (the v4 apollon-meshy.glb)
  APOLLON_PAINT=paint.png: his body's paint in place of Meshy's, on the same UVs (tools/meshy/apollontex/: T1 baked, T2
  painted and projected), 1024 px for the high quality.
  APOLLON_SHIELD_PAINT=face.png: the shield's face painted (tools/meshy/apollontex/shieldfit.py), its disc filling the square.
His body also carries its paint as one colour a vert (its colour attribute 'lowpaint', glTF COLOR_0): the low quality
draws that, with no texture (models.ts apollonLook), as the Fontaine du Nil carries its own colours.

DO NOT run this onto public/models/apollon-meshy.glb: the glb in the game is no longer what this script writes. Since the
pack it was retouched in place, and a repack loses all of it. In order (git log -- public/models/apollon-meshy.glb):
  1. the Hoplon shield in place of the packed disc (9c8cce09, CREDITS.md; no script in the repo)
  2. the wreath's leaves flagged in _LEAF, laurel v1 to v5 (1b322695 to 8acfea21; tools/meshy/apollon-laurel.py, its
     arguments not recorded)
  3. the shield's motif recentred on its disc (42286569; tools/meshy/apollon-shield-uv.py)
  4. the cape's paint cleaned of its dark stains (0d82002a; tools/meshy/apollon-cape-clean.py)
  5. the cape's old texture dropped (8b742c70; tools/meshy/glb-drop-unread.py)
  6. small dark blots filled, the cape made one sheet, the cloth behind his neck laid down (f0bcb2ff;
     tools/meshy/apollon-blots-clean.py, then apollon-cape-clean.py embed with ALL=1, glb-drop-unread.py, apollon-cape-sheet.py)
The script refuses that path unless APOLLON_REPACK=1 is set; write elsewhere, then redo the six steps and compare on stills.
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

args = sys.argv[sys.argv.index("--") + 1:]
clips, walk, bow_from, dst = args[:4]
tex_px = int(args[4]) if len(args) > 4 else 2048
if os.path.realpath(dst).endswith(os.path.join("public", "models", "apollon-meshy.glb")) and not os.environ.get("APOLLON_REPACK"):
    sys.exit("apollonpack: refusing to overwrite public/models/apollon-meshy.glb, retouched since the pack (see this file's header); APOLLON_REPACK=1 to force")
shot_from = args[5] if len(args) > 5 else None  # another shot clip from the same rig (Archery_Shot_3, action 227)
SHIELD_SIDES, SHIELD_DEPTH, SHIELD_DOME = 40, 0.012, 0.02  # its rim 1.2 cm thick, its face domed 2 cm (the user, 06/12: no thick medal)
DRAW_CLEAR = 0.13  # how far his string fist keeps from his head and neck while he draws
PIT_R, PIT_FADE, PIT_PASSES = 0.32, 0.12, 30  # round his left shoulder's joint, the skin and cape blended to his arm
PIT_ARM_OF = {  # ... from where along the arm, over how long, within how far of its axis, fading over
    "Left": (-0.04, 0.22, 0.17, 0.08),
    "Right": (0.0, 0.22, 0.17, 0.08),  # his bow arm, held out: begun before its joint, the top of it pinched seen from the front
}
PIT_SIGMA, PIT_SPACE = 0.03, 4  # ... then smoothed in space too, over neighbours this close however the mesh joins them, so many times
PIT_JOINT, PIT_BLEND = 0.03, 0.08  # how far past his shoulder's joint his upper arm takes back its shape, and over how long
DRAW_ASIDE = 0.08  # how far left of his head's middle his string fist's inner side stays while near his face
BOW_MODEL_HEIGHT = 3.5  # the v4 model the bow comes from, feet at 0

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=clips)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH")
sc = bpy.context.scene
roles = {"Idle": "idle", "Archery_Shot_1": "shot", "dying_backwards": "die"}
for a in list(bpy.data.actions):
    name = next((r for k, r in roles.items() if a.name.startswith(k)), None)
    if name: a.name = name
    else: bpy.data.actions.remove(a)

if shot_from:
    bpy.data.actions.remove(bpy.data.actions["shot"])
    before, objs = set(bpy.data.actions), set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=shot_from)
    for a in set(bpy.data.actions) - before: a.name = "shot"
    for o in set(bpy.data.objects) - objs: bpy.data.objects.remove(o, do_unlink=True)

# the walk, from the same rig
before, objs = set(bpy.data.actions), set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=walk)
for a in set(bpy.data.actions) - before: a.name = "walk"
for o in set(bpy.data.objects) - objs: bpy.data.objects.remove(o, do_unlink=True)


# His right arm as the drawings have it, bent, the fist up before him: Meshy's rig put a hanging arm in it (the forearm
# bone straight down, the hand bone 27 cm off the fist), so the walk and the shot twisted it. Its elbow and wrist moved
# to the mesh's (the centre line of its verts, 05/12), and the arms' verts shared out again along each arm: the weight
# Meshy gave the arm, forearm and hand together goes to whichever the vert lies along, blended at the joints; the
# shoulder's, the chest's and the rest are kept. The cape (red and night-blue texels) follows his back, not his arms.
R_ELBOW, R_WRIST = Vector(eval(os.environ.get("R_ELBOW", "(-0.25, 0.0, 1.04)"))), Vector(eval(os.environ.get("R_WRIST", "(-0.333, -0.165, 0.92)")))
for pb in arm.pose.bones: pb.matrix_basis = Matrix()
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
inv = arm.matrix_world.inverted()
eb = arm.data.edit_bones
rolls = {n: eb[n].z_axis.copy() for n in ("RightArm", "RightForeArm", "RightHand")}
eb["RightArm"].tail = eb["RightForeArm"].head = inv @ R_ELBOW
eb["RightForeArm"].tail = eb["RightHand"].head = inv @ R_WRIST
eb["RightHand"].tail = inv @ (R_WRIST + (R_WRIST - R_ELBOW) * 0.6)
for n, z in rolls.items(): eb[n].align_roll(z)
bpy.ops.object.mode_set(mode="OBJECT")

V = np.array([body.matrix_world @ v.co for v in body.data.vertices])
img = next(n for n in body.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE").image
W_, H_ = img.size
px = np.array(img.pixels[:], np.float32).reshape(H_, W_, 4)
uvs = body.data.uv_layers.active.data
col = np.zeros((len(V), 3))
for loop in body.data.loops:
    u, v = uvs[loop.index].uv
    col[loop.vertex_index] = px[min(int(v % 1 * H_), H_ - 1), min(int(u % 1 * W_), W_ - 1), :3]
r, g, b = col.T
cape = ((r > 0.25) & (r > 2 * g) & (r > 2 * b)) | ((b > r + 0.05) & (b > g))
# Meshy's mesh is split along its UV seams: the copies of a vert get one weight, or the skin cracks open there
_, same = np.unique(np.round(V, 5), axis=0, return_inverse=True)
same = same.ravel()
seam = np.zeros(same.max() + 1, bool)
np.logical_or.at(seam, same, cape)
cape = seam[same]
groups = {vg.name: vg for vg in body.vertex_groups}
W = np.zeros((len(V), len(body.vertex_groups)))
for v in body.data.vertices:
    for e in v.groups: W[v.index, e.group] = e.weight
def paint_face(poly, colour):
    """paints a face of the body its colour in the texture, a pixel and a half over its edges (no seam left)"""
    uv = np.array([uvs[li].uv for li in poly.loop_indices]) % 1 * [W_, H_]
    for k in range(1, len(uv) - 1):  # a fan of triangles over the face
        tri = uv[[0, k, k + 1]]
        T = np.array([tri[1] - tri[0], tri[2] - tri[0]]).T
        if abs(np.linalg.det(T)) < 1e-9: continue
        x0, y0 = np.floor(tri.min(0)).astype(int) - 1
        x1, y1 = np.ceil(tri.max(0)).astype(int) + 1
        xs, ys = np.meshgrid(np.arange(max(x0, 0), min(x1, W_)), np.arange(max(y0, 0), min(y1, H_)))
        l12 = np.linalg.solve(T, (np.stack([xs.ravel() + 0.5, ys.ravel() + 0.5], 1) - tri[0]).T).T
        pad = 1.5 / np.sqrt(abs(np.linalg.det(T)))
        inside = (l12 >= -pad).all(1) & (l12.sum(1) <= 1 + pad)
        px[ys.ravel()[inside], xs.ravel()[inside], :3] = colour


pits = [np.array(arm.matrix_world @ arm.data.bones[sd + "Arm"].head_local) for sd in ("Left", "Right")]


def head(n): return np.array(arm.matrix_world @ arm.data.bones[n].head_local)


def smooth(x): return np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))


x0_mesh = head("Hips")[0]  # his middle
spine = ["Hips", "Spine02", "Spine01", "Spine"]
zs = np.array([head(n)[2] for n in spine])


for side in ("Left", "Right"):
    chain = [side + k for k in ("Shoulder", "Arm", "ForeArm", "Hand")]
    idx = [groups[n].index for n in chain]
    pts = [head(n) for n in chain]
    pts.append(pts[3] + 0.15 * (pts[3] - pts[2]) / np.linalg.norm(pts[3] - pts[2]))  # the hand (leaf tails are anywhere)
    lens = [np.linalg.norm(pts[i + 1] - pts[i]) for i in range(4)]
    # each vert's place along the arm: on its nearest bone, measured from the collarbone's root
    best, along = np.full(len(V), np.inf), np.zeros(len(V))
    for i in range(4):
        d = pts[i + 1] - pts[i]
        t = np.clip((V - pts[i]) @ d / (d @ d), 0, 1)
        dist = np.linalg.norm(V - (pts[i] + t[:, None] * d), axis=1)
        closer = dist < best
        best[closer], along[closer] = dist[closer], (sum(lens[:i]) + t * lens[i])[closer]
    total = W[:, idx].sum(1)
    hit = (total > 0) & ~cape
    # the deltoid goes with the arm (Meshy left it on the collarbone, and it stretched as the arm rose), blended at the
    # shoulder joint 8 cm wide; the elbow 7 cm, the wrist 6 cm
    up = smooth((along - lens[0] + 0.04) / 0.08)
    fore = smooth((along - lens[0] - lens[1] + 0.035) / 0.07)
    hand = smooth((along - sum(lens[:3]) + 0.03) / 0.06)
    for j, w in zip(idx, (1 - up, up * (1 - fore), up * fore * (1 - hand), up * fore * hand)): W[hit, j] = (total * w)[hit]
    print("arm weights", side, "verts", int(hit.sum()), "lengths", np.round(lens, 3))

# The cape (it tore: Meshy hung its hem on his legs and its drape on his forearms): its weight by where it hangs only,
# down his spine from the shoulders to the hips, never on a forearm, its hem only a little on the thighs; the drape's
# sides a little on the collarbone and the upper arm, so it rides his shoulders without tearing.
cz = np.clip(V[cape, 2], zs[0], zs[-1])
W[cape] = 0
for k, n in enumerate(spine):
    hat = np.interp(cz, zs, np.eye(len(spine))[k])
    W[cape, groups[n].index] = hat
lateral = smooth((np.abs(V[cape, 0] - x0_mesh) - 0.08) / 0.15) * smooth((V[cape, 2] - 1.30) / 0.12)
for side, sg in (("Left", 1), ("Right", -1)):
    on = lateral * (np.sign(V[cape, 0] - x0_mesh) == sg)
    W[cape] *= (1 - on)[:, None]
    W[cape, groups[side + "Shoulder"].index] += on  # not the arm's: his arm drawing the string tore it
# its hem a little the thighs', blended across his back, so a leg striding back pushes it instead of going through it
leg = 0.35 * smooth((1.0 - V[cape, 2]) / 0.4)
left = smooth((V[cape, 0] - x0_mesh + 0.1) / 0.2)
W[cape] *= (1 - leg)[:, None]
W[cape, groups["LeftUpLeg"].index] += leg * left
W[cape, groups["RightUpLeg"].index] += leg * (1 - left)
print("cape verts", int(cape.sum()))
# smoothed over the mesh (half its neighbours' mean, three passes), no sharp seam between two bones; four bones a vert
# at most, as glTF skins have, summing to 1
n = same.max() + 1
U = np.zeros((n, W.shape[1]))
np.add.at(U, same, W)
U /= np.bincount(same, minlength=n)[:, None]
E = same[np.array([e.vertices[:] for e in body.data.edges])]
E = np.unique(np.sort(E[E[:, 0] != E[:, 1]], 1), axis=0)
deg = np.bincount(E.ravel(), minlength=n)[:, None].clip(1)
for _ in range(3):
    S = np.zeros_like(U)
    np.add.at(S, E[:, 0], U[E[:, 1]])
    np.add.at(S, E[:, 1], U[E[:, 0]])
    U = 0.5 * U + 0.5 * S / deg
# under his armpits, fifteen passes more over the skin within 22 cm of a point below the arm's root: the arm raised to draw tore
# the skin there into shards through the cape
pit = np.zeros(n, bool)
for sd in ("Left", "Right"):
    c0 = head(sd + "Arm") - np.array([0, 0, 0.08])
    near = (np.linalg.norm(V - c0, axis=1) < 0.22) & ~cape
    np.logical_or.at(pit, same, near)
for _ in range(15):
    S = np.zeros_like(U)
    np.add.at(S, E[:, 0], U[E[:, 1]])
    np.add.at(S, E[:, 1], U[E[:, 0]])
    U[pit] = 0.5 * U[pit] + 0.5 * (S / deg)[pit]
print("armpit verts", int(pit.sum()))
# the skin along the cape's edge below his shoulders loses his arms' weight, faded over three rings: the cape does not
# follow his arm, and the skin beside it tore through it as the arm drew back
capew = np.zeros(n, bool)
np.logical_or.at(capew, same, cape)
low = np.zeros(n, bool)
np.logical_or.at(low, same, V[:, 2] < head("LeftArm")[2] - 0.04)
armall = [groups[sd + k].index for sd in ("Left", "Right") for k in ("Arm", "ForeArm", "Hand")]
ring = capew.copy()
for k in range(3):
    nxt = ring.copy()
    np.logical_or.at(nxt, E[:, 0], ring[E[:, 1]])
    np.logical_or.at(nxt, E[:, 1], ring[E[:, 0]])
    on = nxt & ~ring & low
    keep = U[on].sum(1)
    U[np.ix_(on, armall)] *= k / 3
    rest = U[on].sum(1, keepdims=True).clip(1e-9)
    U[on] *= (keep[:, None] / rest)
    ring = nxt
# the cape's edge round his armpits: the weights smoothed across it, three rings each side, so the cape's edge and the
# skin beside it move as one (cut apart, the cape's edge read as teeth with the arm raised), within 30 cm of the arm's
# root, eight passes
skin_ring, cape_ring = capew.copy(), ~capew
for _ in range(3):
    for a in (skin_ring, cape_ring):
        nxt = a.copy()
        np.logical_or.at(nxt, E[:, 0], a[E[:, 1]])
        np.logical_or.at(nxt, E[:, 1], a[E[:, 0]])
        a[:] = nxt
band = skin_ring & cape_ring
armpits = np.zeros(n, bool)
for sd in ("Left", "Right"):
    np.logical_or.at(armpits, same, np.linalg.norm(V - head(sd + "Arm"), axis=1) < 0.3)
band &= armpits
for _ in range(8):
    S = np.zeros_like(U)
    np.add.at(S, E[:, 0], U[E[:, 1]])
    np.add.at(S, E[:, 1], U[E[:, 0]])
    U[band] = 0.5 * U[band] + 0.5 * (S / deg)[band]
print("cape edge band verts", int(band.sum()))
# his upper arms whole again: past the shoulder's joint, within the arm's girth, the skin goes back to the arm's own
# bone, faded in over PIT_BLEND and out at the elbow. The smoothing above had spread it over his shoulder and chest (the
# arm's own weight there no more than 0.6): as he drew, his upper arm's skin was dragged into a fan over his chest, its
# point a tooth over the cape (the user, 05/12). The armpit's own smoothing, at the joint, stays.
Vw = np.zeros((n, 3))
Vw[same] = V
for sd in ("Left", "Right"):
    col = groups[sd + "Arm"].index
    j0 = head(sd + "Arm")
    qd = head(sd + "ForeArm") - j0  # shoulder's joint to elbow
    elbow = np.linalg.norm(qd)
    qd /= elbow
    t_ = (Vw - j0) @ qd
    rad = np.linalg.norm(Vw - j0 - t_[:, None] * qd, axis=1)
    girth = np.percentile(rad[(t_ > 0.3 * elbow) & (t_ < 0.8 * elbow) & (rad < 0.2) & ~capew], 60)
    own = smooth((t_ - PIT_JOINT) / PIT_BLEND) * smooth((1.5 * girth - rad) / (0.5 * girth)) * (t_ < elbow) * ~capew
    one = np.zeros(U.shape[1])
    one[col] = 1
    U = U * (1 - own[:, None]) + own[:, None] * one
    print(sd, "upper arm made whole: verts", int((own > 0.5).sum()), "girth", round(float(girth), 3), "elbow", round(float(elbow), 3))
W = U[same]
# the sun shield on his back: the gold under his hair, behind him (his hair is gold too: as one rigid blend with it, it
# was glued to his chest as his head turned, and it tore from the cape under it as his chest turned). It keeps the
# smoothed weights his back has round it, without his arms' (his elbow drawing the string tore its corner), smoothed
# once more with the two rings round it, and stands 2 cm off his back so his shoulder moves under it.
gold = (r > 0.35) & (b < 0.5 * r) & (g > 0.35 * r)
gw = np.zeros(n, bool)
np.logical_or.at(gw, same, gold & (V[:, 1] > 0.05))
Pw = np.zeros((n, 3))
Pw[same] = V
lab = np.arange(n)  # gold components, labels propagated along gold edges
ge = E[gw[E[:, 0]] & gw[E[:, 1]]]
while True:
    m = np.minimum(lab[ge[:, 0]], lab[ge[:, 1]])
    new = lab.copy()
    np.minimum.at(new, ge[:, 0], m)
    np.minimum.at(new, ge[:, 1], m)
    new = new[new]
    if (new == lab).all(): break
    lab = new
comps = [c for c in np.unique(lab[gw]) if 1.1 < Pw[lab == c, 2].mean() < 1.6]
SHIELD = bool(os.environ.get("SHIELD"))  # v6 (08/12): no gold patch on his back, the shield is put on afterwards
if not SHIELD: comps = []
armcols = [groups[sd + k].index for sd in ("Left", "Right") for k in ("Arm", "ForeArm", "Hand")]
U = W[np.unique(same, return_index=True)[1]]  # one row per welded vert
sw = np.isin(lab, comps) & gw
U[np.ix_(sw, armcols)] = 0
# the gold of its painted sun that runs over the back of his upper arm had his arm's weight only (made whole above): with
# it taken away it had none left, and stayed where it stood as he moved, a tooth of gold by the cape's edge (the user,
# 05/12). It takes the rest of the shield's, painted the cape's colour that it lies on.
bare = sw & (U.sum(1) < 0.5)
U[bare] = U[sw & ~bare].mean(0)
pit_cape = cape & (np.linalg.norm(V - pits[0], axis=1) < 0.25)
cape_c = np.median(np.array([r, g, b]).T[pit_cape], axis=0)
bare_v = bare[same]
for poly in body.data.polygons:
    vs = list(poly.vertices)
    if not bare_v[vs].any(): continue
    paint_face(poly, cape_c)
img.pixels.foreach_set(px.ravel())
print("bare gold on his upper arm, given the shield's weights and the cape's colour", int(bare.sum()), np.round(cape_c, 2))
U[sw] /= U[sw].sum(1, keepdims=True)
zone = sw.copy()
for _ in range(2):
    nxt = zone.copy()
    np.logical_or.at(nxt, E[:, 0], zone[E[:, 1]])
    np.logical_or.at(nxt, E[:, 1], zone[E[:, 0]])
    zone = nxt
for _ in range(2):
    S_ = np.zeros_like(U)
    np.add.at(S_, E[:, 0], U[E[:, 1]])
    np.add.at(S_, E[:, 1], U[E[:, 0]])
    U[zone] = 0.5 * U[zone] + 0.5 * (S_ / deg)[zone]
    U[np.ix_(sw, armcols)] = 0
    U[sw] /= U[sw].sum(1, keepdims=True)
# his left shoulder and armpit, skin and cape alike, one smooth blend from his back and chest to his upper arm: by where
# each point is along the arm and how far off its axis, faded into the weights round it over PIT_FADE, then smoothed over
# the mesh. Cut apart there, his skin by the cape's edge, a vertex on his back beside one on his arm, went in teeth and
# spines as he drew, and the cape in strips (the user, 05/12: the cape's edge there should be a straight line).
for sd in ("Left", "Right"):
    pr, pf, pp, pa, ps, pn = PIT_R, PIT_FADE, PIT_PASSES, PIT_ARM_OF[sd], PIT_SIGMA, PIT_SPACE
    j0 = head(sd + "Arm")
    qd = head(sd + "ForeArm") - j0
    qd /= np.linalg.norm(qd)
    along = (Pw - j0) @ qd
    rad = np.linalg.norm(Pw - j0 - along[:, None] * qd, axis=1)
    on_arm = smooth((along - pa[0]) / pa[1]) * smooth((pa[2] - rad) / pa[3])
    torso = U.copy()
    torso[:, [groups[sd + k].index for k in ("Arm", "ForeArm", "Hand")]] = 0
    lone = torso.sum(1) < 1e-6
    torso[lone, groups[sd + "Shoulder"].index] = 1
    torso /= torso.sum(1, keepdims=True)
    one = np.zeros(U.shape[1])
    one[groups[sd + "Arm"].index] = 1
    f = smooth((pr - np.linalg.norm(Pw - j0, axis=1)) / pf) * ~sw
    U = (1 - f[:, None]) * U + f[:, None] * ((1 - on_arm[:, None]) * torso + on_arm[:, None] * one)
    for _ in range(pp):
        S_ = np.zeros_like(U)
        np.add.at(S_, E[:, 0], U[E[:, 1]])
        np.add.at(S_, E[:, 1], U[E[:, 0]])
        U += (0.5 * f)[:, None] * (S_ / deg - U)
    near = np.flatnonzero(f > 0)
    K = np.exp(-(np.linalg.norm(Pw[near, None] - Pw[None, near], axis=2) / ps) ** 2)
    K /= K.sum(1, keepdims=True)
    for _ in range(pn):
        U[near] += f[near, None] * (K @ U[near] - U[near])
    print(sd, "shoulder blended: verts", int((f > 0).sum()))
W = U[same]
lift = sw[same]
if lift.any(): print("shield verts", int(lift.sum()), "comps", len(comps), "z", np.round([V[lift, 2].min(), V[lift, 2].max()], 2))
W[W < np.sort(W, 1)[:, -4:-3]] = 0
W /= W.sum(1, keepdims=True).clip(1e-9)
for vg in body.vertex_groups:
    j = vg.index
    vg.remove(list(range(len(V))))
    for i in np.nonzero(W[:, j] > 1e-4)[0]: vg.add([int(i)], float(W[i, j]), "REPLACE")


def use(action):
    arm.animation_data_create()
    arm.animation_data.action = action
    if action.slots: arm.animation_data.action_slot = action.slots[0]


# the shot mirrored: each bone takes its twin's posed frame mirrored (armature space), turned about its own axis by the
# twist between the two rests. Not Blender's flipped paste: his arms' rests are not mirror images (the right one holds
# the drawings' fist up), and that paste mirrors local rotations as if they were.
shot = bpy.data.actions["shot"]
f0, f1 = map(int, shot.frame_range)
bones = arm.pose.bones
x0 = sum(b.head_local.x for b in arm.data.bones) / len(arm.data.bones)  # the rig's middle
S = Matrix.Translation((x0, 0, 0)) @ Matrix.Diagonal((-1, 1, 1, 1)) @ Matrix.Translation((-x0, 0, 0))
use(shot)
twist = {}
for pb in bones:
    q = ((S @ arm.data.bones[bpy.utils.flip_name(pb.name)].matrix_local @ S).to_3x3().inverted() @
         pb.bone.matrix_local.to_3x3()).to_quaternion()
    twist[pb.name] = Quaternion((q.w, 0, q.y, 0)).normalized().to_matrix().to_4x4()
frames = []
for fr in range(f0, f1 + 1):
    sc.frame_set(fr)
    frames.append({pb.name: pb.matrix.copy() for pb in bones})
attack = bpy.data.actions.new("attack")
use(attack)
order = sorted(bones, key=lambda pb: len(pb.parent_recursive))
for fr, posed in zip(range(f0, f1 + 1), frames):
    for pb in order:
        pb.matrix = S @ posed[bpy.utils.flip_name(pb.name)] @ S @ twist[pb.name]
        # each bone but the root keeps its own place on its parent: his right arm's rest was moved (the fist up), and
        # its places, mirrored, set his left elbow 10 cm off his shoulder, his upper arm's skin stretched into a fan
        if pb.parent: pb.location = (0, 0, 0)
        bpy.context.view_layer.update()
    for pb in bones:
        for path in ("location", "rotation_quaternion", "scale"): pb.keyframe_insert(path, frame=fr)
bpy.data.actions.remove(shot)

# his string fist off his chin and neck (the user, 05/12): each frame its fist is pushed to his left by what it lacks of
# DRAW_CLEAR from his head and neck (measured on his posed skin), or while it is near his face by what it lacks of
# standing DRAW_ASIDE left of his head's middle (only kept off it, it crossed in front of his chin), that push spread over the frames around so the draw
# stays smooth; a two-bone solve keeping the elbow's plane, the fist keeping its turn in the world
def verts_of(names, w=0.5):
    gs = {body.vertex_groups[n].index for n in names}
    return np.array([v.index for v in body.data.vertices if any(g.group in gs and g.weight > w for g in v.groups)])
fistv, facev = verts_of(["LeftHand"]), verts_of(["Head", "Neck" if "Neck" in body.vertex_groups else "neck"])
unit = arm.matrix_world.to_scale()[0]
# his own left as he stands, not his shoulders' line (drawing, they point at his foe) nor his head's (it turns to aim)
rest_left = (arm.data.bones["LeftArm"].head_local - arm.data.bones["RightArm"].head_local).normalized()
def his_left(): return rest_left
need = {}
for fr in range(f0, f1 + 1):
    sc.frame_set(fr)
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    P_ = np.array([body.matrix_world @ me.vertices[int(i)].co for i in np.concatenate([fistv, facev])])
    ev.to_mesh_clear()
    gap = np.linalg.norm(P_[:len(fistv), None] - P_[None, len(fistv)::3], axis=2).min()
    lat = np.array(arm.matrix_world.to_3x3() @ his_left())
    lat /= np.linalg.norm(lat)
    beside = (P_[:len(fistv)] @ lat).min() - np.array(arm.matrix_world @ bones["Head"].head) @ lat
    need[fr] = max(DRAW_CLEAR - gap, (DRAW_ASIDE - beside) if gap < 0.3 else 0, 0) / unit
pushes = {fr: max(need.get(k, 0) * (1 - abs(k - fr) / 4) for k in range(fr - 3, fr + 4)) for fr in need}
for fr in range(f0, f1 + 1):
    push = pushes[fr]
    if push <= 0: continue
    sc.frame_set(fr)
    lat = his_left()
    ua, fa, hd = bones["LeftArm"], bones["LeftForeArm"], bones["LeftHand"]
    Sh, El, Wr = ua.head.copy(), fa.head.copy(), hd.head.copy()
    a, b = (El - Sh).length, (Wr - El).length
    u = (Wr + lat * push - Sh).normalized()
    d = min((Wr + lat * push - Sh).length, (a + b) * 0.999)
    W2 = Sh + u * d
    x = (a * a - b * b + d * d) / (2 * d)
    p = (El - Sh) - u * (El - Sh).dot(u)
    E2 = Sh + u * x + p.normalized() * max(a * a - x * x, 0) ** 0.5
    hand_turn = hd.matrix.to_3x3().to_4x4()
    r1 = (El - Sh).rotation_difference(E2 - Sh).to_matrix().to_4x4()
    ua.matrix = Matrix.Translation(Sh) @ r1 @ Matrix.Translation(-Sh) @ ua.matrix
    bpy.context.view_layer.update()
    r2 = (fa.tail - fa.head).rotation_difference(W2 - fa.head).to_matrix().to_4x4()
    fa.matrix = Matrix.Translation(fa.head) @ r2 @ Matrix.Translation(-fa.head) @ fa.matrix
    bpy.context.view_layer.update()
    hd.matrix = Matrix.Translation(hd.head) @ hand_turn
    bpy.context.view_layer.update()
    for pb in (ua, fa, hd):
        for path in ("location", "rotation_quaternion", "scale"): pb.keyframe_insert(path, frame=fr)
print("draw push (world)", {fr: round(pushes[fr] * unit, 3) for fr in pushes if pushes[fr] > 0})

# his bow upright through the shot (08/12): raised, the mirrored clip turned his bow fist so the bow lay near flat across
# his body (frames 10 to 16). Each frame his right hand is swung about his wrist, least turn, so the bow's long axis (up,
# at rest, as it is placed below) stands up again, BOW_CANT degrees off toward his left
if os.environ.get("BOW_UP", "1") == "1":
    cant = np.radians(float(os.environ.get("BOW_CANT", "0")))
    hd = bones["RightHand"]
    rest_axis = hd.bone.matrix_local.to_3x3().inverted() @ Vector((0, 0, 1))
    up = (Vector((0, 0, 1)) * np.cos(cant) + rest_left * np.sin(cant)).normalized()
    use(attack); turned = {}
    for fr in range(f0, f1 + 1):
        sc.frame_set(fr)
        axis = (hd.matrix.to_3x3() @ rest_axis).normalized()
        q = axis.rotation_difference(up).to_matrix().to_4x4()
        turned[fr] = round(np.degrees(axis.angle(up)), 1)
        hd.matrix = Matrix.Translation(hd.head) @ q @ Matrix.Translation(-hd.head) @ hd.matrix
        bpy.context.view_layer.update()
        for path in ("location", "rotation_quaternion", "scale"): hd.keyframe_insert(path, frame=fr)
    print("bow upright, turned (deg)", turned)

# rest pose to place the bow
arm.animation_data.action = None
for pb in arm.pose.bones: pb.matrix_basis = Matrix()
bpy.context.view_layer.update()
V = np.array([body.matrix_world @ v.co for v in body.data.vertices])
height = V[:, 2].max() - V[:, 2].min()
gi = body.vertex_groups["RightHand"].index
fist = np.array([any(g.group == gi and g.weight > 0.6 for g in v.groups) for v in body.data.vertices])
centre = Vector(V[fist].mean(0))
print("height", round(height, 3), "fist verts", int(fist.sum()), "centre", [round(c, 3) for c in centre])

before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=bow_from)
new = set(bpy.data.objects) - before
bow = next(o for o in new if o.type == "MESH" and o.data.materials and o.data.materials[0].name == "arc")
for o in new:
    if o is not bow: bpy.data.objects.remove(o, do_unlink=True)
bow.parent = None
B = np.array([bow.matrix_world @ v.co for v in bow.data.vertices])
mid = (B[:, 2].min() + B[:, 2].max()) / 2
grip = Vector(B[np.abs(B[:, 2] - mid) < 0.06].mean(0))  # the stave's middle, where the fist closes
s = height / BOW_MODEL_HEIGHT
bow.matrix_world = Matrix.Translation(centre) @ Matrix.Diagonal((s, s, s, 1)) @ Matrix.Translation(-grip) @ bow.matrix_world
bow.name = "arc"
world = bow.matrix_world.copy()
bow.parent = arm
bow.parent_type = "BONE"
bow.parent_bone = "RightHand"
bpy.context.view_layer.update()
bow.matrix_world = world

if SHIELD:
    # the sun shield an artefact of its own, as the bow (the user, 05/12: flat, rigid, straight seen from the side): a disc
    # made anew, not Meshy's gold patch (flattened, its kidney outline still read as curved), on that patch's mean plane,
    # round enough to cover it, 1.5 cm past its most outward point, 2.5 cm thick, every face flat; bound rigid to his upper chest. The patch left in his skin, which bends with his back, sinks under it.
    import bmesh
    P = V[lift]
    c = P.mean(0)
    w_, ev = np.linalg.eigh(np.cov((P - c).T))
    nrm, e1, e2 = ev[:, 0] * np.sign(ev[1, 0]), ev[:, 2], ev[:, 1]  # its normal away from his back, its long axis, its short
    e2 = np.cross(nrm, e1)
    u, v_ = (P - c) @ e1, (P - c) @ e2
    mid = c + (u.max() + u.min()) / 2 * e1 + (v_.max() + v_.min()) / 2 * e2
    R = np.hypot((P - mid) @ e1, (P - mid) @ e2).max()
    front = mid + (((P - c) @ nrm).max() + 0.015) * nrm
    bm = bmesh.new()


    def ring(centre, radius, k=SHIELD_SIDES):
        return [bm.verts.new(Vector(centre + radius * (np.cos(t) * e1 + np.sin(t) * e2))) for t in np.linspace(0, 2 * np.pi, k, endpoint=False)]


    def slab(centre, radius, depth):  # a flat cylinder from centre back by depth: its back and its rim (its face domed below)
        a, b = ring(centre, radius), ring(centre - depth * nrm, radius)
        bm.faces.new(b[::-1])
        for i in range(len(a)): bm.faces.new((a[i], b[i], b[(i + 1) % len(b)], a[(i + 1) % len(a)]))


    slab(front, R, SHIELD_DEPTH)
    bm.normal_update()
    for f in bm.faces:  # all facing out of the disc
        f.smooth = False
        if f.normal.dot(f.calc_center_median() - Vector(front - SHIELD_DEPTH / 2 * nrm)) < 0: f.normal_flip()

    # Its face in relief after the user's pick A3 (05/12, bouclier-antique/piste-A3-soleil-meandre.png): a sun boss, eight
    # faceted rays standing out of the field (four long, four shorter between), the meander band sunk between a raised rim
    # and a thin ridge; the meander, the white of its band and the turquoise fillets painted (shield_texture below). In the
    # disc's frame: x along ax, y along ay (up on his back), radii in R, heights in metres.
    ax = np.array([-1.0, 0, 0]) - (-nrm[0]) * nrm
    ax /= np.linalg.norm(ax)
    ay = np.cross(nrm, ax)
    if ay[2] < 0: ay = -ay
    SH_RIM, SH_RIDGE, SH_BAND = (0.94, 1.0, 0.004), (0.705, 0.725, 0.003), (0.735, 0.935)
    SH_BOSS = (0.27, 0.235, 0.013, 20)  # base radius, top radius, height, sides
    SH_RAYS = ((0.70, 0.09, 0.011), (0.62, 0.075, 0.009))  # long, short: tip radius, half width at the boss, ridge height
    SH_RAY_FOOT = 0.25


    def sp(r, a, h):  # a point of the face at radius r, angle a from up (clockwise seen from the front), height h over the dome
        return front + R * r * (np.sin(a) * ax + np.cos(a) * ay) + (h + SHIELD_DOME * (1 - r * r)) * nrm


    # the face, a low dome from its rim (where the slab's rim wall ends) to its middle: rings of quads, a fan at the top
    DOME_RINGS = 8
    ts = np.linspace(0, 2 * np.pi, SHIELD_SIDES + 1)
    rs = np.linspace(1, 0, DOME_RINGS + 1)
    for r0, r1 in zip(rs[:-1], rs[1:]):
        for a, b in zip(ts[:-1], ts[1:]):
            pts = (sp(r0, a, 0), sp(r0, b, 0), sp(r1, b, 0)) if r1 == 0 else (sp(r0, a, 0), sp(r0, b, 0), sp(r1, b, 0), sp(r1, a, 0))
            f = bm.faces.new([bm.verts.new(Vector(p)) for p in pts])
            f.normal_update()
            if f.normal.dot(Vector(nrm)) < 0: f.normal_flip()
            f.smooth = False


    def sface(pts, hint):
        f = bm.faces.new([bm.verts.new(Vector(p)) for p in pts])
        f.normal_update()
        if f.normal.dot(Vector(hint)) < 0: f.normal_flip()
        f.smooth = False


    def annulus(r0, r1, h, k=SHIELD_SIDES):
        t = np.linspace(0, 2 * np.pi, k + 1)
        for a, b in zip(t[:-1], t[1:]):
            out = np.sin((a + b) / 2) * ax + np.cos((a + b) / 2) * ay
            sface((sp(r0, a, h), sp(r0, b, h), sp(r1, b, h), sp(r1, a, h)), nrm)
            sface((sp(r1, a, 0), sp(r1, b, 0), sp(r1, b, h), sp(r1, a, h)), out)
            sface((sp(r0, a, 0), sp(r0, b, 0), sp(r0, b, h), sp(r0, a, h)), -out)


    annulus(SH_RIM[0], SH_RIM[1], SH_RIM[2])
    annulus(SH_RIDGE[0], SH_RIDGE[1], SH_RIDGE[2])
    for i in range(8):  # the rays, under the boss's edge at their foot
        a = i * np.pi / 4
        tip, w, h = SH_RAYS[i % 2]
        side = np.cos(a) * ax - np.sin(a) * ay  # across the ray
        radial = np.sin(a) * ax + np.cos(a) * ay
        A, B = sp(SH_RAY_FOOT, a, 0) - w * R * side, sp(SH_RAY_FOOT, a, 0) + w * R * side
        T, H = sp(tip, a, 0), sp(SH_RAY_FOOT, a, h)
        sface((A, T, H), nrm - side)
        sface((H, T, B), nrm + side)
        sface((A, H, B), -radial)
    rb, rt, hb, kb = SH_BOSS
    tb = np.linspace(0, 2 * np.pi, kb + 1)
    for a, b in zip(tb[:-1], tb[1:]):
        sface((sp(rb, a, 0), sp(rb, b, 0), sp(rt, b, hb), sp(rt, a, hb)), nrm + np.sin((a + b) / 2) * ax + np.cos((a + b) / 2) * ay)
    sface([sp(rt, a, hb) for a in tb[:-1]], nrm)


    def shield_texture(n=1024, ss=2):
        """The face's paint in the disc's frame (u along ax, v along ay, the disc filling the square), sRGB."""
        m = n * ss
        c = (np.arange(m) + 0.5) / m * 2 - 1
        x, y = np.meshgrid(c, c)  # rows bottom to top, as Blender's pixels
        r, th = np.hypot(x, y), np.arctan2(x, y) % (2 * np.pi)
        GOLD, BOSS, WHITE, TURQ = np.array((0.96, 0.66, 0.14)), np.array((0.99, 0.74, 0.2)), np.array((0.95, 0.94, 0.9)), np.array((0.0, 0.8, 0.82))
        img = np.broadcast_to(GOLD, (m, m, 3)).copy()
        img[r < SH_BOSS[0]] = BOSS
        turq = np.zeros((m, m), bool)

        def seg(px, py, ax_, ay_, bx, by):  # distance to the segment a-b
            dx, dy = bx - ax_, by - ay_
            t = np.clip(((px - ax_) * dx + (py - ay_) * dy) / (dx * dx + dy * dy), 0, 1)
            return np.hypot(px - ax_ - t * dx, py - ay_ - t * dy)

        # the meander: a running key, 20 to the turn, gold on white with turquoise edges
        b0, b1 = SH_BAND
        band = (r >= b0) & (r < b1)
        img[band] = WHITE
        N = 20
        s = th / (2 * np.pi) * N
        cx, cy = s % 1, (r - b0) / (b1 - b0)
        sx, sy = 2 * np.pi * (b0 + b1) / 2 / N, b1 - b0  # a cell's size in R
        key = ((0, .12, 1, .12), (.2, .12, .2, .88), (.2, .88, .85, .88), (.85, .88, .85, .35), (.85, .35, .45, .35), (.45, .35, .45, .62), (.45, .62, .62, .62))
        d = np.min([seg(cx * sx, cy * sy, a * sx, b * sy, e * sx, f * sy) for a, b, e, f in key], axis=0)
        img[band & (d < 0.014)] = GOLD
        turq |= band & (d >= 0.014) & (d < 0.025)
        # the fillets: round the band, the ridge, the rim, the boss
        for rr in (0.70, 0.73, 0.935, SH_BOSS[0]):
            turq |= np.abs(r - rr) < 0.01  # the fillets marked (the user, 06/12)
        # each ray's outline, and two thin lines in the field between each pair of rays
        for i in range(8):
            a = i * np.pi / 4
            tip, w, _ = SH_RAYS[i % 2]
            ux, uy = np.sin(a), np.cos(a)
            fx, fy = SH_RAY_FOOT * ux, SH_RAY_FOOT * uy
            tx, ty = tip * ux, tip * uy
            for sgn in (-1, 1):
                ox, oy = fx + sgn * w * uy, fy - sgn * w * ux
                turq |= (seg(x, y, ox, oy, tx, ty) < 0.009) & (r > SH_BOSS[0])
            for k in (1, 2):
                b = a + k * np.pi / 12
                turq |= (seg(x, y, 0.3 * np.sin(b), 0.3 * np.cos(b), 0.695 * np.sin(b), 0.695 * np.cos(b)) < 0.006)
        img[turq] = TURQ
        img = img.reshape(n, ss, n, ss, 3).mean((1, 3))
        return np.concatenate([img, np.ones((n, n, 1))], 2)


    me = bpy.data.meshes.new("bouclier")
    bm.to_mesh(me)
    bm.free()
    uv = me.uv_layers.new(name="UVMap")
    for f in me.polygons:  # the paint laid flat over its face; its back and walls in the boss's gold
        front_ = np.array(f.normal) @ nrm > 0.3
        for li in f.loop_indices:
            p = np.array(me.vertices[me.loops[li].vertex_index].co) - front
            uv.data[li].uv = (0.5 + p @ ax / (2 * R), 0.5 + p @ ay / (2 * R)) if front_ else (0.5, 0.5)
    mat = bpy.data.materials.new("bouclier")
    mat.use_nodes = True
    tex = bpy.data.images.new("bouclier", 1024, 1024)
    shield_paint = os.environ.get("APOLLON_SHIELD_PAINT")  # a painted face (tools/meshy/apollontex/shieldfit.py) in place of the flat one
    if shield_paint:
        sp = bpy.data.images.load(shield_paint)
        sp.scale(1024, 1024)
        tex.pixels.foreach_set(np.array(sp.pixels[:], np.float32))
    else:
        tex.pixels.foreach_set(shield_texture().astype(np.float32).ravel())
    tex.filepath_raw = dst[:-4] + "-bouclier.png"
    tex.file_format = "PNG"
    tex.save()
    nt = mat.node_tree
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = tex
    nt.links.new(tn.outputs["Color"], next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    me.materials.append(mat)
    plate = bpy.data.objects.new("bouclier", me)
    sc.collection.objects.link(plate)
    plate.matrix_world = Matrix()  # its verts are in world space (V), not the body's (scaled) mesh space
    world = plate.matrix_world.copy()
    plate.parent = arm
    plate.parent_type = "BONE"
    plate.parent_bone = "Spine"
    bpy.context.view_layer.update()
    plate.matrix_world = world
    print("shield disc radius", round(float(R), 3), "normal", np.round(nrm, 2), "faces", len(me.polygons))
    # the copy left in his skin sunk 3 cm into his back, under the plate: its bulge stood out past the plate's rim seen
    # from the side
    # ... and takes the cape's colour (one cape texel for all its corners), so what shows of it past the disc as he turns
    # reads as his cape
    capet = np.nonzero(cape & (V[:, 1] > 0.1) & (r > 0.25) & (r > 2 * g))[0]
    cuv = next(uvs[lp.index].uv.copy() for lp in body.data.loops if lp.vertex_index == capet[len(capet) // 2])
    # ... and so do the faces round its lower rim left with a corner of the painted sun's gold (the main session, 05/12: little
    # teeth at the disc's lower right, seen from the back)
    rim = gold & (V[:, 1] > 0.05) & (V[:, 2] < mid[2]) & (np.hypot((V - mid) @ e1, (V - mid) @ e2) < R + 0.05)
    for poly in body.data.polygons:
        vs = list(poly.vertices)
        if any(lift[i] for i in vs) and gold[vs].mean() >= 0.5 or rim[vs].any():  # its gold rim's faces too
            for li in poly.loop_indices: uvs[li].uv = cuv
    sink = body.matrix_world.inverted().to_3x3() @ Vector(nrm * 0.03)  # 3 cm in world space, in the mesh's own (scaled)
    # ... and the cape round it eased down after it over SINK_EASE, or its rim pulled the cape round in sharp teeth below the
    # plate's lower edge (the main session, 05/12)
    SINK_EASE = 0.06
    Lp = V[lift]
    ease = np.zeros(len(V))
    for i in np.flatnonzero(cape & ~lift & (V[:, 1] > 0.05)):
        ease[i] = max(0.0, 1 - np.sqrt(((Lp - V[i]) ** 2).sum(1).min()) / SINK_EASE)
    ease = ease * ease * (3 - 2 * ease)
    for v in body.data.vertices:
        if lift[v.index]: v.co -= sink
        elif ease[v.index] > 0: v.co -= float(ease[v.index]) * sink

SHIELD_FROM = os.environ.get("SHIELD_FROM")
if not SHIELD and SHIELD_FROM:
    # v6 (08/12): the game's shield (the Hoplon, material 'bouclier', see this file's header) taken from the glb in the game,
    # scaled by the two bodies' heights about the Spine bone's head, then set SHIELD_GAP off his back (the cape) along +Y
    SHIELD_GAP = float(os.environ.get("SHIELD_GAP", "0.02"))
    before = set(bpy.data.objects); acts = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=SHIELD_FROM)
    new = set(bpy.data.objects) - before
    bpy.context.view_layer.update()
    # its place read from the glTF itself (as the game reads it): Blender's import puts a child of a bone at that bone's
    # tail, and this rig's bones are metres long, so its world matrix there is wrong
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import gltf_nodes as gl
    J, BIN = gl.load(SHIELD_FROM); GW = gl.worlds(J)
    gi_ = {n.get("name"): i for i, n in enumerate(J["nodes"])}
    C = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1.0]])  # glTF y up to Blender z up
    Wsh = C @ GW[gi_["bouclier"]] @ np.linalg.inv(C)
    ospine = Vector((C @ GW[gi_["Spine"]])[:3, 3]); ohips = (C @ GW[gi_["Hips"]])[2, 3]
    plate = next(o for o in new if o.type == "MESH" and o.data.materials and o.data.materials[0].name == "bouclier")
    world = Matrix(Wsh.tolist())
    plate.parent = None
    for o in new:
        if o is not plate: bpy.data.objects.remove(o, do_unlink=True)
    for a in set(bpy.data.actions) - acts: bpy.data.actions.remove(a)
    nspine = arm.matrix_world @ arm.data.bones["Spine"].head_local
    k = (arm.matrix_world @ arm.data.bones["Hips"].head_local)[2] / ohips
    plate.matrix_world = Matrix.Translation(nspine) @ Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation(-ospine) @ world
    bpy.context.view_layer.update()
    S = np.array([plate.matrix_world @ v.co for v in plate.data.vertices])
    print("shield debug: k", round(k, 3), "ospine", [round(x, 3) for x in ospine], "nspine", [round(x, 3) for x in nspine], "S lo", np.round(S.min(0), 3), "hi", np.round(S.max(0), 3), "body lo", np.round(V.min(0), 3), "hi", np.round(V.max(0), 3))
    sc_ = S.mean(0); rad = np.hypot(S[:, 0] - sc_[0], S[:, 2] - sc_[2]).max()
    under = V[(np.hypot(V[:, 0] - sc_[0], V[:, 2] - sc_[2]) < rad) & (V[:, 1] > sc_[1] - 0.3)]
    dy = under[:, 1].max() + SHIELD_GAP - S[:, 1].min()
    dx = nspine[0] - (S[:, 0].max() + S[:, 0].min()) / 2  # centred on his spine (on v5 it sat where Meshy's gold patch was, to his left)
    plate.matrix_world = Matrix.Translation((dx, dy, 0)) @ plate.matrix_world
    world = plate.matrix_world.copy()
    plate.name = "bouclier"
    plate.parent = arm; plate.parent_type = "BONE"; plate.parent_bone = "Spine"
    bpy.context.view_layer.update()
    plate.matrix_world = world
    print("shield from game: scale", round(k, 3), "centre", np.round(sc_ + [0, dy, 0], 3), "radius", round(float(rad), 3), "moved y", round(float(dy), 3))

# his hands cut from his thighs (08/12): Meshy's mesh joins each hanging hand to the thigh beside it; raised to draw,
# the faces between stretched into a plank of skin from his fist to his hip. Faces with a vert led by a hand or forearm
# and another led by his hips or a leg go.
import bmesh
lead = {}
for v in body.data.vertices:
    if v.groups: lead[v.index] = body.vertex_groups[max(v.groups, key=lambda g: g.weight).group].name
hand_side = {n for n in lead.values() if any(k in n for k in ("Hand", "ForeArm"))}
trunk_side = {n for n in lead.values() if n == "Hips" or "Leg" in n}
bm = bmesh.new(); bm.from_mesh(body.data)
cut = [f for f in bm.faces if {lead.get(v.index) for v in f.verts} & hand_side and {lead.get(v.index) for v in f.verts} & trunk_side]
bmesh.ops.delete(bm, geom=cut, context="FACES_ONLY")
bm.to_mesh(body.data); bm.free(); body.data.update()
uvs = body.data.uv_layers.active.data
print("hands cut from thighs: faces", len(cut))

# his laurel (08/12): LAUREL_FROM=wreath.glb (Sleepingcattoo's, CC BY, xcraft-revues/dieux/apollon/lauriers/) laid
# level, its leaves' tips meeting over his brow, LAUREL_TILT degrees lower behind, fitted round his head at LAUREL_AT of
# its height from chin to crown, LAUREL_GAP off it; joined to his body on the head bone, its UVs on one texel of his gold
# hair, its verts flagged in _LEAF (models.ts paints those leaves in his team's colour)
LAUREL_FROM = os.environ.get("LAUREL_FROM")
if LAUREL_FROM:
    L_AT, L_TILT, L_GAP = float(os.environ.get("LAUREL_AT", "0.8")), float(os.environ.get("LAUREL_TILT", "12")), float(os.environ.get("LAUREL_GAP", "0.012"))
    L_NARROW = float(os.environ.get("LAUREL_NARROW", "1"))  # its width only: seen from the front its sides stood out of his hair like horns
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=LAUREL_FROM)
    new = set(bpy.data.objects) - before
    wr = next(o for o in new if o.type == "MESH")
    WP = np.array([wr.matrix_world @ v.co for v in wr.data.vertices])
    for o in new - {wr}: bpy.data.objects.remove(o)
    # level it: its ring's plane (least spread) to z up
    c0 = WP.mean(0); _, _, vt = np.linalg.svd(WP - c0); nz = vt[2] * np.sign(vt[2][2])
    R = np.array(Matrix.Rotation(Vector((0, 0, 1)).angle(Vector(nz)), 3, Vector(np.cross(nz, [0, 0, 1])) if abs(nz[2]) < 0.9999 else Vector((1, 0, 0))))
    WP = (WP - c0) @ R.T
    # its opening (the tips) to his front, -y
    ang = np.arctan2(WP[:, 0], WP[:, 1]); h_, e_ = np.histogram(ang, 72, (-np.pi, np.pi)); gap = (e_[np.argmin(h_)] + e_[np.argmin(h_) + 1]) / 2
    rz = np.pi - gap; WP = WP @ np.array([[np.cos(rz), np.sin(rz), 0], [-np.sin(rz), np.cos(rz), 0], [0, 0, 1]])
    WP -= (WP.min(0) + WP.max(0)) / 2
    # his head at that height, by its verts on the head bone
    hg = body.vertex_groups["Head"].index
    BP = np.array([body.matrix_world @ v.co for v in body.data.vertices])
    onh = np.array([any(g.group == hg and g.weight > 0.5 for g in v.groups) for v in body.data.vertices])
    zc, zt = BP[onh, 2].min(), BP[onh, 2].max(); zh = zc + L_AT * (zt - zc)
    # ... all of it there, his hair's outer locks too (not all on the head bone), within 25 cm of its middle
    hc0 = BP[onh & (np.abs(BP[:, 2] - zh) < 0.012)].mean(0)
    sl = BP[(np.abs(BP[:, 2] - zh) < 0.012) & (np.hypot(BP[:, 0] - hc0[0], BP[:, 1] - hc0[1]) < 0.25)]
    hc = (sl.min(0) + sl.max(0)) / 2; half = (sl.max(0) - sl.min(0)) / 2
    # its stem's inner edge each way, fitted to his head's half width and half depth
    rin = np.percentile(np.hypot(WP[:, 0], WP[:, 1]), 2)
    s = np.array([(half[0] + L_GAP) * L_NARROW / rin, (half[1] + L_GAP) / rin, (half[0] + half[1] + 2 * L_GAP) / (2 * rin)])
    WP *= s
    t = np.radians(L_TILT)  # lower behind (+y)
    WP = WP @ np.array([[1, 0, 0], [0, np.cos(t), np.sin(t)], [0, -np.sin(t), np.cos(t)]]).T
    WP += [hc[0], hc[1], zh]
    wr.parent = None; wr.matrix_world = Matrix(); bpy.context.view_layer.update()  # its Sketchfab parents gone: its verts are the world's
    for v, p in zip(wr.data.vertices, WP): v.co = Vector(p)
    nb = len(body.data.vertices)
    bpy.ops.object.select_all(action="DESELECT"); wr.select_set(True); body.select_set(True); bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    me = body.data
    leaf = np.zeros(len(me.vertices), np.float32); leaf[nb:] = 1
    body.vertex_groups["Head"].add(list(range(nb, len(me.vertices))), 1.0, "REPLACE")
    lf = me.attributes.new("_LEAF", "FLOAT", "POINT"); lf.data.foreach_set("value", leaf)
    for p in me.polygons:
        if p.vertices[0] >= nb: p.material_index = 0
    while len(body.material_slots) > 1: body.active_material_index = len(body.material_slots) - 1; bpy.ops.object.material_slot_remove()
    uvs = me.uv_layers.active.data
    top = int(np.argmax(BP[:, 2] * onh))
    gold_uv = next(uvs[l.index].uv[:] for l in me.loops if l.vertex_index == top)
    for l in me.loops:
        if l.vertex_index >= nb: uvs[l.index].uv = gold_uv
    for n in [u.name for u in me.uv_layers if u != me.uv_layers.active]: me.uv_layers.remove(me.uv_layers[n])
    print("laurel at", np.round([hc[0], hc[1], zh], 3), "head half", np.round(half[:2], 3), "scale", np.round(s, 4), "verts", len(me.vertices) - nb, "gold uv", np.round(gold_uv, 3))

# His paint in place of Meshy's: the faces of bare gold over his upper arm (above) painted again, in this paint's cape
# colour by his armpit
body_img = img  # the loop over the images below takes the name
paint = os.environ.get("APOLLON_PAINT")
if paint:
    new_img = bpy.data.images.load(paint)
    W_, H_ = new_img.size
    px = np.array(new_img.pixels[:], np.float32).reshape(H_, W_, 4)
    pit_uv = np.array([uvs[lp.index].uv[:] for lp in body.data.loops if pit_cape[lp.vertex_index]]) % 1
    cape_c = np.median(px[np.minimum((pit_uv[:, 1] * H_).astype(int), H_ - 1), np.minimum((pit_uv[:, 0] * W_).astype(int), W_ - 1), :3], 0)
    for poly in body.data.polygons:
        if bare_v[list(poly.vertices)].any(): paint_face(poly, cape_c)
    img.scale(W_, H_)
    img.pixels.foreach_set(px.ravel())
    bpy.data.images.remove(new_img)
    print("paint", paint, W_, "cape", np.round(cape_c, 2))

arm.animation_data.action = None
for a in bpy.data.actions:
    a.use_fake_user = True
    for slot in a.slots:
        if slot.target_id_type == "OBJECT": slot.name_display = arm.name
# v6 (08/12): his cape is blue on Meshy's texture; the team mask reads red, so its texels turn red first (r and b swapped)
if os.environ.get("CAPE_BLUE", "1") == "1":
    W, H = body_img.size; px = np.array(body_img.pixels[:], np.float32).reshape(H, W, 4)
    bl = (px[..., 2] > px[..., 0] + 0.05) & (px[..., 2] > px[..., 1])
    px[bl, 0], px[bl, 2] = px[bl, 2].copy(), px[bl, 0].copy()
    body_img.pixels[:] = px.ravel(); print("cape blue to red texels", int(bl.sum()))
for img in bpy.data.images:
    if not img.size[0]: continue
    if img.size[0] > tex_px: img.scale(tex_px, tex_px)
    W, H = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
    r, g, b = px[..., 0], px[..., 1], px[..., 2]
    blue = (b - np.maximum(r * 1.5, g)) > 0.02  # teamred.py: blues out of the team mask, reds into it
    red = (r > 0.1) & (r > g * 2.2) & (r > b * 1.1)  # dark and purplish reds too: the painted shadow in the fold on his left shoulder stayed maroon
    lift = np.minimum(1.0, r * 1.4)
    px[..., 0] = np.where(red, lift * 0.15, np.where(blue, np.maximum(r, (b - 0.01) / 1.5), r))
    px[..., 1] = np.where(red, lift * 0.3, g)
    px[..., 2] = np.where(red, lift, b)
    print("team", img.name, "red", round(float(red.mean()), 4), "blue", round(float(blue.mean()), 4))
    img.pixels[:] = px.ravel()
    img.pack()
# the low quality's paint: each face of his body the mean of its texels (its middle and a point toward each corner), the
# texture as the team pass left it
W_, H_ = body_img.size
px = np.array(body_img.pixels[:], np.float32).reshape(H_, W_, 4)
me = body.data
luv = np.zeros(len(me.loops) * 2, np.float32); uvs.foreach_get("uv", luv); luv = luv.reshape(-1, 2) % 1
lfrom = np.zeros(len(me.polygons), np.int32); me.polygons.foreach_get("loop_start", lfrom)
lnum = np.zeros(len(me.polygons), np.int32); me.polygons.foreach_get("loop_total", lnum)
face = np.repeat(np.arange(len(me.polygons)), lnum)
mid = np.zeros((len(me.polygons), 2)); np.add.at(mid, face, luv); mid /= lnum[:, None]
pts = np.concatenate([mid, (luv + 2 * mid[face]) / 3])
own = np.concatenate([np.arange(len(me.polygons)), face])
texel = px[np.minimum((pts[:, 1] * H_).astype(int), H_ - 1), np.minimum((pts[:, 0] * W_).astype(int), W_ - 1)]
fc = np.zeros((len(me.polygons), 4)); np.add.at(fc, own, texel); fc /= (lnum + 1)[:, None]; fc[:, 3] = 1
# ... a vert the mean of the faces round it: one colour a face split every vert in three (11 600 verts to 32 000, the
# model twice as heavy to load) for the machines least able to
lv = np.zeros(len(me.loops), np.int32); me.loops.foreach_get("vertex_index", lv)
vc = np.zeros((len(me.vertices), 4)); np.add.at(vc, lv, fc[face]); vc /= np.maximum(vc[:, 3:], 1)
low = me.color_attributes.new("lowpaint", "BYTE_COLOR", "POINT")
low.data.foreach_set("color_srgb", vc.ravel())
me.color_attributes.active_color = low
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_animation_mode="ACTIONS", export_vertex_color="ACTIVE", export_attributes=bool(LAUREL_FROM))
print("packed", dst, sorted(a.name for a in bpy.data.actions))

