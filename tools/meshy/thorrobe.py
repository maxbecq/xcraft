"""A decoration on the front of Thor's robe, to try (06/12, the user: "tester une décoration pour sa robe, visible sur
le devant … motifs un peu futuristes", after xcraft-revues/dieux/canon-david/thor/references-robe: a black armour
piped in gold, angular plates in chevrons on the chest, an apron of broad geometric plates with round studs down a
middle line). Taken as a spirit, in Thor's own colours, not copied line for line.
The robe and the skin are the same ivory in the texture, so the motif is not found by colour: it is drawn here in the
model's own frame (x from the body's middle, height z), thrown from the front onto the faces that look forwards (the
cape's aside), and baked as a mask into the atlas; the look is then laid over the texture through that mask.
The look (the user chose it of three, 06/12: "J'aime bien le look C"): the plates a dark steel grey, piped and
studded in gold. The first apron, a narrow band widening to a point, read as a necktie ("ça ressemble trop à une
cravate"): four shapes to try in its place, --shape=
  1  one broad apron over the skirt's front, its foot a wide chevron
  2  plates fitted together as on the reference: a middle plate, a tasset each side, a broad lower plate
  3  an armour skirt of four chevron lames, cloth showing between them
  4  a straight apron with a level foot, a side panel joined to it each side and a flared foot plate
A quieter look after that (06/12, the user: "un relooking plus discret sur le modèle de white.png", white guards with
gold only in fine edgings): no dark plate at all, fine gold lines on the robe's own ivory, in three doses
  5  two fine lines down the front, as a tabard's edges
  6  the same, and a small emblem on the chest
  7  the same, a chevron at the collar and the tabard's foot closed in a point
The gold pieces worked too, to try (06/12, the user's pins on shape 4: "Ornementations Vikings" on the bracer and on
the belt, "Ouvrager les bottes"). They are found by their gold in the texture and by where they sit; each texel's place
and normal are baked, so a band runs round the belt and round each bracer without a seam. --orne=
  1  an interlace: two gold strands crossing over and under on a dark band between two gold rails
  2  runes: angular strokes on the same dark band, one a cell
--fond=0 leaves the band's dark field out (the user's pins on the dark of the belt and of the bracer, 06/12: "Tâche
noire à enlever"): the strands and rails are then gold rimmed in dark bronze on the piece's own gold, as engraved.
--blanc=1 whitens the robe (06/12, the user: "Oui, blanchis"): robe and skin are one ivory, and without the dark plates
they ran together. The robe is what hangs under the belt about the body's axis, the gold and the cape aside; it takes
a cool white, its own shading kept but held light (a grey under 0.45 would be taken for steel by the game's skin).
--torse=A|B clothes the chest in the same white (06/12, the user: "le torse doit aussi être blanc"): A the trunk
alone, arms bare; B the trunk and a short sleeve over each shoulder. A fine gold line edges the garment at the armholes
or the sleeves' ends and at the neck, or the white reads as white skin. The cape's two round gold buttons, in that
white too, are flattened by thorfibule.py. --col=dz moves the collar chevron of look 7; --col=-9 leaves it out: the single brooch lies over it, and thrown from
the front it broke where the chest turns up to the neck (the user's pin, "Il y a une brisure du motif ici.").
--or=doux, a proposal to judge on white: every gold of the texture paler and less saturated.
and the boots, --bottes=
  1  gold lames: dark grooves across the foot, each lit along its edge, on a dark sole
  2  dark steel as the apron's plates, with a gold toe cap, a gold sole and a gold line down the foot
Usage: Blender -b --factory-startup -P thorrobe.py -- in.glb out.glb --shape=1..7 [--blanc=1] [--torse=A|B] [--col=dz] [--or=doux] [--orne=1|2] [--fond=0] [--bottes=1|2]
       [--motif=motif.png]"""
import sys, math, bpy, numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
SHAPE = int(next((a.split("=", 1)[1] for a in args if a.startswith("--shape=")), "2"))
ORNE, BOTTES = (int(next((a.split("=", 1)[1] for a in args if a.startswith(k)), "0")) for k in ("--orne=", "--bottes="))
FOND = next((a.split("=", 1)[1] for a in args if a.startswith("--fond=")), "1") != "0"
BLANC = next((a.split("=", 1)[1] for a in args if a.startswith("--blanc=")), "0") != "0"
TORSE = next((a.split("=", 1)[1] for a in args if a.startswith("--torse=")), "")
COL = float(next((a.split("=", 1)[1] for a in args if a.startswith("--col=")), "0"))
DOUX = next((a.split("=", 1)[1] for a in args if a.startswith("--or=")), "") == "doux"
MOTIF = next((a.split("=", 1)[1] for a in args if a.startswith("--motif=")), None)
src, dst = [a for a in args if not a.startswith("--")][:2]
CX, ZC, SPAN, S = 0.105, 2.2, 4.4, 2048  # the motif's square: SPAN metres about (CX, ZC), S texels

# --- the motif, one half (x >= 0 from the middle), mirrored: plates (closed, piped all round but along the middle),
# further lines (x, z), studs (x, z, r). The skirt's front is some 0.34 wide a side under the belt, 0.6 at z 0.6; the
# belt's lower edge is a V, 2.12 at the middle, 2.24 by x 0.2: the plates start just under it.
# chest: a diamond on the breastbone, a yoke line up to the brooches, a band of plates between two chevrons
LINES = [[(0.0, 3.08), (0.075, 2.98), (0.0, 2.88)], [(0.075, 2.98), (0.2, 2.95), (0.36, 3.05)], [(0.16, 2.87), (0.15, 2.73)]]
STUDS = [(0.0, 2.98, 0.03)]
PANELS = [[(0.0, 2.8), (0.16, 2.87), (0.37, 2.84), (0.35, 2.68), (0.15, 2.73), (0.0, 2.66)]]
TOP = [(0.0, 2.07), (0.13, 2.17)]  # under the belt's point
if SHAPE >= 5:
    PANELS, STUDS = [], []
    LINES = [[(0.17, 2.16), (0.25, 0.46)]]
    if SHAPE >= 6:  # a diamond between two pairs of short wings
        LINES += [[(0.0, 2.97), (0.055, 2.87), (0.0, 2.77)], [(0.09, 2.9), (0.21, 2.95)], [(0.09, 2.84), (0.18, 2.86)]]
        STUDS = [(0.0, 2.87, 0.016)]
    if SHAPE >= 7:
        LINES += ([] if COL <= -9 else [[(0.0, 3.1 + COL), (0.13, 3.2 + COL), (0.3, 3.12 + COL)]]) + [ [(0.25, 0.46), (0.0, 0.36)], [(0.215, 2.16), (0.3, 0.5), (0.0, 0.4)]]
if SHAPE >= 5: pass
elif SHAPE == 1:
    PANELS += [TOP + [(0.29, 2.2), (0.36, 1.5), (0.43, 0.66), (0.0, 0.44)]]
    LINES += [[(0.0, 1.98), (0.0, 1.8)], [(0.0, 1.64), (0.0, 0.52)],
              [(0.06, 1.72), (0.24, 1.9), (0.3, 2.1)], [(0.0, 1.3), (0.2, 1.42), (0.365, 1.4)],
              [(0.2, 1.42), (0.24, 0.9)], [(0.0, 0.78), (0.24, 0.9), (0.41, 0.84)]]
    STUDS += [(0.0, 1.72, 0.062)]
elif SHAPE == 2:
    PANELS += [TOP + [(0.2, 2.19), (0.235, 1.6), (0.0, 1.36)],
               [(0.245, 2.2), (0.36, 2.22), (0.44, 1.42), (0.32, 1.26), (0.28, 1.56)],
               [(0.0, 1.27), (0.245, 1.5), (0.29, 1.2), (0.42, 1.3), (0.47, 0.72), (0.26, 0.6), (0.0, 0.5)]]
    LINES += [[(0.0, 1.98), (0.0, 1.86)], [(0.0, 1.7), (0.0, 1.43)], [(0.06, 1.78), (0.22, 1.9)],
              [(0.0, 1.14), (0.0, 1.02)], [(0.0, 0.86), (0.0, 0.57)], [(0.06, 0.94), (0.28, 1.06), (0.44, 1.0)], [(0.28, 1.06), (0.26, 0.6)]]
    STUDS += [(0.0, 1.78, 0.058), (0.0, 0.94, 0.058)]
elif SHAPE == 3:
    xo = lambda z: 0.27 + (2.2 - z) * 0.14  # the lames' ends, widening with the skirt
    for zc in (2.05, 1.63, 1.21, 0.79):
        PANELS += [[(0.0, zc), (xo(zc + 0.13), zc + 0.13), (xo(zc - 0.17), zc - 0.17), (0.0, zc - 0.3)]]
        LINES += [[(0.0, zc - 0.21), (0.0, zc - 0.3)]] if zc < 2 else [[(0.0, zc - 0.24), (0.0, zc - 0.3)]]
    STUDS += [(0.0, 1.9, 0.05)]
else:
    PANELS += [TOP + [(0.2, 2.19), (0.25, 0.62), (0.0, 0.62)],
               [(0.245, 2.2), (0.36, 2.22), (0.47, 1.3), (0.34, 1.12), (0.275, 1.2)],
               [(0.25, 0.94), (0.43, 1.02), (0.47, 0.7), (0.25, 0.62)]]
    LINES += [[(0.0, 1.98), (0.0, 1.84)], [(0.0, 1.68), (0.0, 0.7)], [(0.06, 1.76), (0.21, 1.86)],
              [(0.0, 1.34), (0.225, 1.44)], [(0.0, 0.94), (0.24, 0.94)]]
    STUDS += [(0.0, 1.76, 0.058)]
for q in PANELS: LINES += [[a, b] for a, b in zip(q, q[1:] + q[:1]) if a[0] or b[0]]
PANELS += [[(-x, z) for x, z in q] for q in PANELS]
LW, EDGE = (0.006, 0.005) if SHAPE >= 5 else (0.0095, 0.007)  # half a line's breadth, and the dark rim outside it (the line's value falls across it)

yy, xx = np.mgrid[0:S, 0:S]
X = (xx + 0.5) / S * SPAN - SPAN / 2; Z = (yy + 0.5) / S * SPAN - SPAN / 2 + ZC  # row 0 is the bottom
AX = np.abs(X)
def seg(a, b):
    ax, az = a; bx, bz = b; dx, dz = bx - ax, bz - az
    t = np.clip(((AX - ax) * dx + (Z - az) * dz) / (dx * dx + dz * dz), 0, 1)
    return np.hypot(AX - ax - t * dx, Z - az - t * dz)
def inside(poly):
    r = np.zeros(X.shape, bool)
    for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1]):
        if z0 == z1: continue
        r ^= ((z0 > Z) != (z1 > Z)) & (X < x0 + (Z - z0) * (x1 - x0) / (z1 - z0))
    return r
d = np.full(X.shape, 9.0, np.float32)
for pl in LINES:
    for a, b in zip(pl, pl[1:]): d = np.minimum(d, seg(a, b))
stud = np.full(X.shape, 9.0, np.float32)
for sx, sz, sr in STUDS: stud = np.minimum(stud, np.hypot(AX - sx, Z - sz) - sr)
soft = lambda dist, w: np.clip((w - dist) / 0.003 + 0.5, 0, 1)
fall = lambda dist: np.clip((LW + EDGE - dist) / EDGE, 0, 1)  # 1 on the line, down to 0 across its rim
line = np.maximum(fall(d) * (stud > 0), fall(np.abs(stud)))  # the lines, and each stud's rim
disc = soft(stud, -LW)  # each stud's face, inside its rim
panel = np.zeros(X.shape, np.float32)
for p in PANELS: panel = np.maximum(panel, inside(p))
motif = np.stack([line, panel, disc, np.ones_like(line)], -1).astype(np.float32)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
mat = body.data.materials[0]; bsdf = mat.node_tree.nodes["Principled BSDF"]
atlas = bsdf.inputs["Base Color"].links[0].from_node.image
W, H = atlas.size
A = np.array(atlas.pixels[:], np.float32).reshape(H, W, 4)
mimg = bpy.data.images.new("motif", S, S, alpha=False, float_buffer=True); mimg.colorspace_settings.name = 'Non-Color'
mimg.pixels = motif.ravel(); mimg.update()
if MOTIF: mimg.filepath_raw = MOTIF; mimg.file_format = 'PNG'; mimg.save()

# --- the mask, baked: the motif thrown from the front on what faces forwards, the cape aside
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 4; sc.cycles.device = 'CPU'
bk = bpy.data.materials.new("bake"); bk.use_nodes = True; nt = bk.node_tree; N, L = nt.nodes, nt.links
for n in list(N): N.remove(n)
out = N.new("ShaderNodeOutputMaterial"); em = N.new("ShaderNodeEmission"); L.new(em.outputs[0], out.inputs[0])
tc = N.new("ShaderNodeTexCoord"); geo = N.new("ShaderNodeNewGeometry")
mp = N.new("ShaderNodeMapping"); mp.vector_type = 'POINT'; L.new(tc.outputs["Object"], mp.inputs[0])
# (x, y, z) -> (u, v) = ((x - CX) / SPAN + 0.5, (z - ZC) / SPAN + 0.5): z turned into the v axis
mp.inputs["Rotation"].default_value = (-math.pi / 2, 0, 0)
mp.inputs["Scale"].default_value = (1 / SPAN, 1 / SPAN, 1 / SPAN)
mp.inputs["Location"].default_value = (0.5 - CX / SPAN, 0.5 - ZC / SPAN, 0)
ti = N.new("ShaderNodeTexImage"); ti.image = mimg; ti.extension = 'CLIP'; L.new(mp.outputs[0], ti.inputs[0])
sep = N.new("ShaderNodeSeparateXYZ"); L.new(geo.outputs["Normal"], sep.inputs[0])
front = N.new("ShaderNodeMapRange"); L.new(sep.outputs["Y"], front.inputs[0])
front.inputs[1].default_value = -0.12; front.inputs[2].default_value = -0.3; front.inputs[3].default_value = 0; front.inputs[4].default_value = 1
cape = N.new("ShaderNodeAttribute"); cape.attribute_name = "_CAPE"
keep = N.new("ShaderNodeMath"); keep.operation = 'LESS_THAN'; L.new(cape.outputs["Fac"], keep.inputs[0]); keep.inputs[1].default_value = 0.5
both = N.new("ShaderNodeMath"); both.operation = 'MULTIPLY'; L.new(front.outputs[0], both.inputs[0]); L.new(keep.outputs[0], both.inputs[1])
mul = N.new("ShaderNodeMix"); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1.0
L.new(ti.outputs[0], mul.inputs[6]); L.new(both.outputs[0], mul.inputs[7]); L.new(mul.outputs[2], em.inputs[0])
tgt = N.new("ShaderNodeTexImage"); N.active = tgt
tgt.image = bpy.data.images.new("mask", W, H, alpha=False, float_buffer=True); tgt.image.colorspace_settings.name = 'Non-Color'
saved = list(body.data.materials); body.data.materials.clear(); body.data.materials.append(bk)
bpy.ops.object.select_all(action='DESELECT'); body.select_set(True); bpy.context.view_layer.objects.active = body
sc.render.bake.use_clear = True; sc.render.bake.margin = 2; sc.render.bake.target = 'IMAGE_TEXTURES'
bpy.ops.object.bake(type='EMIT')
M = np.array(tgt.image.pixels[:], np.float32).reshape(H, W, 4)
def baked(socket):  # a vector of the body, per texel of the atlas
    L.new(socket, em.inputs[0]); sc.render.bake.margin = 3; bpy.ops.object.bake(type='EMIT')
    return np.array(tgt.image.pixels[:], np.float32).reshape(H, W, 4)
P = baked(tc.outputs["Object"]) if ORNE or BOTTES or BLANC else None
CP = baked(cape.outputs["Fac"])[..., 0] if BLANC else None
NR = baked(tc.outputs["Normal"]) if ORNE else None
body.data.materials.clear()
for s in saved: body.data.materials.append(s)

# --- the look, over the texture through the mask (in the texture's own values)
rim, pn, dc = (np.clip(M[..., i], 0, 1)[..., None] for i in range(3))
ln = np.clip((rim - 0.6) / 0.3, 0, 1); rim = np.clip((rim - 0.05) / 0.35, 0, 1)  # the line itself, and line plus rim
print("mask: lines %.4f panels %.4f studs %.5f of the atlas" % (ln.mean(), pn.mean(), dc.mean()))
rgb = A[..., :3]; mx = rgb.max(-1); mn = rgb.min(-1); sat = (mx - mn) / (mx + 1e-6)
hue = np.degrees(np.arctan2(math.sqrt(3) * (rgb[..., 1] - rgb[..., 2]), 2 * rgb[..., 0] - rgb[..., 1] - rgb[..., 2])) % 360
GOLD = np.median(rgb[(sat > 0.62) & (hue > 36) & (hue < 62) & (mx > 0.25)], 0)  # the model's own gold
print("gold", GOLD)
C = rgb.copy()
if BLANC:
    m = (P[..., 3] > 0.5) & (CP < 0.5) & (P[..., 2] < 2.3) & ~((sat > 0.55) & (hue > 30) & (hue < 66) & (rgb[..., 1] > 1.8 * rgb[..., 2]))
    m &= np.hypot(P[..., 0] - CX, P[..., 1]) < 0.4 + (2.3 - P[..., 2]) * 0.2  # the hands hang further out
    m &= mx > 0.45  # the hammer's dark texels lie among the robe's in the atlas
    sh = mx[m] / np.median(mx[m])
    C[m] = np.array([0.82, 0.83, 0.86], np.float32) * np.clip(0.55 + 0.45 * sh, 0.72, 1.08)[:, None]
    print("robe whitened: %.3f of the atlas" % m.mean())
    if TORSE:
        px, py, pz = P[..., 0] - CX, P[..., 1], P[..., 2]; WHITE = np.array([0.82, 0.83, 0.86], np.float32)
        on = (P[..., 3] > 0.5) & (CP < 0.5) & (mx > 0.45)
        skin = on & (sat > 0.15) & (sat < 0.6) & (rgb[..., 0] > rgb[..., 1]) & (rgb[..., 1] > rgb[..., 2])
        button = on & (sat > 0.55) & (hue > 30) & (hue < 66) & (pz > 2.98) & (pz < 3.3) & (np.abs(np.abs(px) - 0.27) < 0.16) & (py < 0.1)
        # the armhole further in on the back: out there the white showed past the cape, behind the shoulder (the user, 06/12)
        NECK, ARM = 3.3, 0.47 - 0.1 * np.clip(py / 0.15, 0, 1)
        trunk = (pz > 2.3) & (pz < NECK) & (np.abs(px) < ARM)
        ds = np.sqrt((np.abs(px) - 0.6) ** 2 + (py - 0.08) ** 2 + (pz - 3.05) ** 2)  # from each shoulder
        sleeve = (np.abs(px) >= ARM) & (ds < 0.45) if TORSE == "B" else np.zeros_like(trunk)
        m = (skin & (trunk | sleeve)) | button
        sh = mx[m] / np.median(mx[skin & trunk])
        C[m] = WHITE * np.clip(0.55 + 0.45 * sh, 0.72, 1.08)[:, None]
        C[button] = WHITE  # flat: the gold's own shading would leave a grey disc
        # the garment's edge, a fine gold line rimmed in bronze: the neck, and the armholes or the sleeves' ends
        dd = np.abs(pz - NECK + 0.012) + 9 * ~(np.abs(px) < ARM)
        dd = np.minimum(dd, np.abs(ds - 0.438) + 9 * ~(np.abs(px) >= ARM) if TORSE == "B" else np.abs(np.abs(px) - ARM + 0.012) + 9 * ~((pz > 2.3) & (pz < NECK)))
        e = skin & (dd < 0.02); v = np.clip((0.006 + 0.005 - dd[e]) / 0.005, 0, 1)
        TORSO_EDGE = (e, v); print("torso whitened: %.3f of the atlas" % m.mean())
# a grey hardly blue: bluer (b over 1.5 r) and the game's team mask would repaint it in the team colour
STEEL = np.array([0.15, 0.165, 0.21], np.float32)
C = C * (1 - pn) + STEEL * (0.85 + 0.3 * rgb.mean(-1, keepdims=True)) * pn  # the cloth's own shading kept under it
C = C * (1 - dc) + GOLD * 0.8 * dc
C = C * (1 - rim) + GOLD * 0.42 * rim  # a dark bronze rim, or gold on ivory hardly shows
C = C * (1 - ln) + np.clip(GOLD * 1.12, 0, 1) * ln

# --- the gold pieces: a band round the belt and round each bracer, and the boots
LW2, EDGE2 = 0.0065, 0.006
fall2 = lambda dist: np.clip((LW2 + EDGE2 - dist) / EDGE2, 0, 1)
def lay(m, dark, val):  # over the texels m: a dark field, and lines (1 on the line, falling to 0 across its rim)
    c = C[m]; dark = dark[:, None]; rm = np.clip((val - 0.05) / 0.35, 0, 1)[:, None]; l = np.clip((val - 0.6) / 0.3, 0, 1)[:, None]
    c = c * (1 - dark) + STEEL * (0.8 + 0.35 * rgb[m].max(-1, keepdims=True)) * dark
    c = c * (1 - rm) + GOLD * 0.42 * rm
    C[m] = c * (1 - l) + np.clip(GOLD * 1.12, 0, 1) * l
def segd(a, b, p0, p1):
    dx, dz = p1[0] - p0[0], p1[1] - p0[1]
    t = np.clip(((a - p0[0]) * dx + (b - p0[1]) * dz) / (dx * dx + dz * dz), 0, 1)
    return np.hypot(a - p0[0] - t * dx, b - p0[1] - t * dz)
# runes, strokes in a cell one wide and two high (-1..1)
RUNES = [[((-0.2, -1), (-0.2, 1)), ((-0.2, 0.2), (0.3, 0.75)), ((-0.2, -0.35), (0.3, 0.2))],  # fehu
         [((0, -1), (0, 1)), ((0, 1), (-0.3, 0.45)), ((0, 1), (0.3, 0.45))],  # tiwaz
         [((-0.25, -1), (-0.25, 1)), ((-0.25, 1), (0.25, 0.5)), ((0.25, 0.5), (-0.25, 0)), ((-0.25, 0), (0.25, -1))],  # raido
         [((-0.3, 0), (0, 0.6)), ((0, 0.6), (0.3, 0)), ((0.3, 0), (0, -0.6)), ((0, -0.6), (-0.3, 0))],  # ingwaz
         [((0, -1), (0, 1)), ((0, 0.25), (-0.3, 0.9)), ((0, 0.25), (0.3, 0.9))],  # algiz
         [((-0.3, -1), (-0.3, 1)), ((0.3, -1), (0.3, 1)), ((-0.3, 0.6), (0.3, -0.1))]]  # hagalaz
def band(m, psi, vm, mper, hb):
    """A band over the texels m: psi along it in periods, vm across it in metres from its middle, mper metres a
    period, hb its half breadth."""
    av = np.abs(vm); dark = np.clip((hb - av) / 0.004 + 0.5, 0, 1) * FOND; val = fall2(np.abs(av - hb))
    if ORNE == 1:
        amp = hb * 0.56; over = np.where(np.floor(psi * 2 + 0.5) % 2 == 0, 1.0, -1.0)
        def strand(sg):
            sl = sg * amp * 2 * math.pi * np.cos(2 * math.pi * psi) / mper
            return np.abs(vm - sg * amp * np.sin(2 * math.pi * psi)) / np.sqrt(1 + sl * sl)
        do, du = strand(over), strand(-over)
        val = np.maximum(val, np.maximum(fall2(do), fall2(du) * (do > LW2 + EDGE2 * 1.5)))  # the under strand stops short
    else:
        cell = np.floor(psi); a = (psi - cell - 0.5) * mper / (hb * 0.9); b = vm / (hb * 0.62); k = cell.astype(int) % len(RUNES)
        dd = np.full(psi.shape, 9.0, np.float32)
        for i, g in enumerate(RUNES):
            sel = k == i
            for p0, p1 in g: dd[sel] = np.minimum(dd[sel], segd(a[sel], b[sel], p0, p1) * hb * 0.62)
        val = np.maximum(val, fall2(dd))
    lay(m, dark, val)
if ORNE or BOTTES:
    gold = (sat > 0.55) & (hue > 30) & (hue < 66) & (mx > 0.2) & (P[..., 3] > 0.5)
    px, py, pz = P[..., 0] - CX, P[..., 1], P[..., 2]
if ORNE:
    # the belt: round the body's upright axis, the band a set depth under the belt's top edge at each bearing
    m = gold & (pz > 1.9) & (pz < 2.75) & (np.abs(px) < 0.6)
    yc = float(np.median(py[m])); th = np.arctan2(px[m], -(py[m] - yc)); z = pz[m]; R = float(np.median(np.hypot(px[m], py[m] - yc)))
    bins = np.minimum(((th + math.pi) / (2 * math.pi) * 48).astype(int), 47)
    top = np.array([np.percentile(z[bins == i], 97) if (bins == i).sum() > 50 else np.nan for i in range(48)])
    top = np.where(np.isnan(top), np.nanmedian(top), top); top = (np.roll(top, 1) + top + np.roll(top, -1)) / 3
    f = (th + math.pi) / (2 * math.pi) * 48 - 0.5; i0 = np.floor(f).astype(int); w = f - i0
    ztop = top[i0 % 48] * (1 - w) + top[(i0 + 1) % 48] * w
    n = 2 * round(math.pi * R / 0.2) if ORNE == 1 else round(2 * math.pi * R / 0.11)  # whole periods, so no seam
    print("belt: R %.2f, top %.2f..%.2f, %d periods" % (R, top.min(), top.max(), n))
    band(m, (th / (2 * math.pi) + 0.5) * n + (0.25 if ORNE == 1 else 0), z - ztop + 0.125, 2 * math.pi * R / n, 0.068)  # up the belt, so the runes stand
    # each bracer: round its own axis, the direction its normals turn about
    for side in (-1, 1):
        m = gold & (pz > 0.9) & (pz < 2.9) & (px * side > 0.45) & (np.abs(py) < 0.6)
        q = P[m][:, :3]; c0 = np.median(q, 0); near = np.linalg.norm(q - c0, axis=1) < 0.5
        nr = NR[m][:, :3][near]; ax = np.linalg.eigh(nr.T @ nr)[1][:, 0]  # the normals lie across the axis
        ax = ax * (1 if ax[2] > 0 else -1); e1 = np.cross(ax, (0.0, 1.0, 0.3)); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1)
        r = q - c0; t = r @ ax; t0, t1 = np.percentile(t[near], (2, 98)); rad = float(np.median(np.hypot(r @ e1, r @ e2)[near]))
        ph = np.arctan2(r @ e2, r @ e1); n = 2 * round(math.pi * rad / 0.17) if ORNE == 1 else round(2 * math.pi * rad / 0.1)
        print("bracer %+d: axis %s, length %.2f, radius %.2f, %d periods" % (side, ax.round(2), t1 - t0, rad, n))
        idx = np.flatnonzero(m.ravel())[near]; mm = np.zeros(m.size, bool); mm[idx] = True; mm = mm.reshape(m.shape)
        band(mm, (ph[near] / (2 * math.pi) + 0.5) * n, t[near] - (t0 + t1) / 2, 2 * math.pi * rad / n, (t1 - t0) * 0.27)
if BOTTES:
    for side in (-1, 1):
        m = gold & (pz < 0.5) & (px * side > 0)
        y = py[m]; z = pz[m]; x = px[m]; yt = y - np.percentile(y, 0.5); xc = np.median(x[yt < 0.3])
        sole = np.clip((0.05 - z) / 0.004 + 0.5, 0, 1)
        if BOTTES == 1:
            g = (yt + 0.45 * z) / 0.115; fr = g - np.floor(g); d = np.minimum(fr, 1 - fr) * 0.115
            c = C[m]; lit = (np.clip((0.02 - d) / 0.006, 0, 1) * (fr < 0.5))[:, None]; gr = np.clip((0.0075 - d) / 0.003 + 0.5, 0, 1)[:, None]
            c = c * (1 - lit * 0.5) + np.clip(GOLD * 1.25, 0, 1) * lit * 0.5
            C[m] = c * (1 - gr) + GOLD * 0.3 * gr  # the groove, lit along its hind edge
            lay(m, sole, np.zeros_like(z))
        else:
            cap = 0.2 - 0.25 * np.abs(x - xc)  # the toe cap's hind edge, a chevron
            body_ = np.clip((yt - cap) / 0.004 + 0.5, 0, 1) * (1 - sole)
            val = np.maximum(fall2(np.abs(yt - cap)), fall2(np.abs(z - 0.05)))
            val = np.maximum(val, fall2(np.abs(x - xc)) * (yt > cap) * (z > 0.05))
            val = np.maximum(val, fall2(np.abs(z - 0.3)))
            lay(m, body_, val)
if DOUX:
    cx_, cn_ = C.max(-1), C.min(-1); g = ((cx_ - cn_) / (cx_ + 1e-6) > 0.62) & (C[..., 0] > C[..., 1]) & (C[..., 1] > 1.8 * C[..., 2]) & (cx_ > 0.3)  # not the skin
    l = C[g].mean(-1, keepdims=True); C[g] = np.clip((l + (C[g] - l) * 0.55) * 1.08, 0, 1)
if BLANC and TORSE:
    e, v = TORSO_EDGE; rm = np.clip((v - 0.05) / 0.35, 0, 1)[:, None]; l = np.clip((v - 0.6) / 0.3, 0, 1)[:, None]
    c = C[e] * (1 - rm) + GOLD * 0.42 * rm; C[e] = c * (1 - l) + np.clip(GOLD * 1.12, 0, 1) * l
A[..., :3] = C
atlas.pixels = A.ravel(); atlas.update(); atlas.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_apply=True, export_attributes=True)
print("->", dst, SHAPE)
