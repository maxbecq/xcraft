"""The Sanctuaire's three ruins (backlog 690), built from their 2D boards: every stone is traced on the board, in its own
pixels, and put back in space through the game's camera, which never turns (src/camera.ts: orthographic, 35 down, 45 round).
The board itself is then the paint, light included, each point taking the pixel it was traced from.

blender -b --factory-startup -P ruines.py -- <basilique|racines|porte> <board.png> <out folder>
Writes <name>.glb (not packed), <name>.blend and <name>-vue.png, the model alone at the board's own framing.
"""
import math, os, sys
import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

NAME, BOARD, OUT = sys.argv[sys.argv.index('--') + 1:][:3]
SIN, COS, R2 = math.sin(math.radians(35)), math.cos(math.radians(35)), math.sqrt(2)
# px: the board's pixels per tile; zoom/off: the traces below were read on a doubled crop; origin: the ground pixel at (0,0)
SETUP = {
    'basilique': dict(px=93.2, off=(400, 200), origin=(840, 660)),
    'racines': dict(px=77.57, off=(300, 100), origin=(770, 560)),
    'porte': dict(px=77.57, off=(300, 200), origin=(745, 560)),
}[NAME]
S, OFF, ORG = SETUP['px'], SETUP['off'], SETUP['origin']
img = bpy.data.images.load(os.path.abspath(BOARD))
W, H = img.size

# --- board to space (x east, y up, z south, as in the game)
def uv(p):
    """A trace's offset from the origin, in tiles along the screen."""
    return (p[0] / 2 + OFF[0] - ORG[0]) / S, (ORG[1] - p[1] / 2 - OFF[1]) / S
def at(p, y):
    """The point seen at p, y high."""
    u, v = uv(p)
    d, s = R2 * u, -R2 * (v - y * COS) / SIN
    return Vector(((s + d) / 2, y, (s - d) / 2))
def over(p, foot):
    """The point seen at p whose depth is that of the ground seen at foot (the ray's point nearest above it)."""
    _, v = uv(p)
    g = at(foot, 0)
    return at(p, (v + (g.x + g.z) / R2 * SIN) / COS)
def onwall(p, a, b):
    """The point seen at p on the upright plane through the ground points a and b."""
    n = Vector((b.z - a.z, 0, a.x - b.x))
    p0, p1 = at(p, 0), at(p, 1)
    t = n.dot(a - p0) / n.dot(p1 - p0)
    return p0 + (p1 - p0) * t
def board(v):
    """Where a point falls on the board, in its pixels."""
    return ORG[0] + S * (v.x - v.z) / R2, ORG[1] - S * (-(v.x + v.z) / R2 * SIN + v.y * COS)

verts, faces, traced = [], [], []
def add(vs, fs):
    n = len(verts)
    verts.extend(vs)
    faces.extend(tuple(i + n for i in f) for f in fs)
def prism(ring, push, far=None):
    n = len(ring)
    far = far or [v + push for v in ring]
    tri = [tuple(t) for t in tessellate_polygon([ring])]
    add(ring + far, tri + [tuple(i + n for i in t) for t in tri] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)])
def wall(foot, ring, thick, top={}):
    """An upright wall: its near face traced on the plane through the two foot pixels, `thick` away from the camera; `top`:
    where the far edge of its top is seen, by the near edge's pixel."""
    a, b = at(foot[0], 0), at(foot[1], 0)
    n = Vector((b.z - a.z, 0, a.x - b.x)).normalized()
    if n.x + n.z > 0: n = -n
    far = [onwall(top[p], a + n * thick, b + n * thick) if p in top else onwall(p, a, b) + n * thick for p in ring]
    prism([onwall(p, a, b) for p in ring], n * thick, far)
def slab(ring, y, thick):
    """A flat stone: its top traced, y high, `thick` deep."""
    prism([at(p, y) for p in ring], Vector((0, -thick, 0)))
def box(edge, tall, left, right, base=0.0):
    """A block by its nearest upright edge: the pixel of its foot, then its height and its two faces' widths, in pixels."""
    c = at(edge, base)
    k = 2 * S / R2
    l, r, t = left / k, right / k, tall / (2 * S * COS)
    ring = [c, c - Vector((l, 0, 0)), c - Vector((l, 0, r)), c - Vector((0, 0, r))]
    prism([v + Vector((0, t, 0)) for v in ring], Vector((0, -t - 0.1, 0)))
def strip(a, b):
    n = len(a)
    add(a + b, [(i, i + 1, i + 1 + n, i + n) for i in range(n - 1)])
def tube(path, r0, r1, sides=7):
    pts = [at(p[:2], p[2]) for p in path]
    # rounded between its traced points
    fine = []
    for i in range(len(pts) - 1):
        p = [pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]]
        for k in range(3):
            t = k / 3
            fine.append(0.5 * (2 * p[1] + (p[2] - p[0]) * t + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * t * t + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * t ** 3))
    fine.append(pts[-1])
    rings = []
    for i, c in enumerate(fine):
        d = (fine[min(i + 1, len(fine) - 1)] - fine[max(i - 1, 0)]).normalized()
        a = d.cross(Vector((0, 1, 0))) if abs(d.y) < 0.95 else d.cross(Vector((1, 0, 0)))
        a.normalize()
        e = d.cross(a)
        r = r0 + (r1 - r0) * i / (len(fine) - 1)
        rings.append([c + (a * math.cos(q) + e * math.sin(q)) * r for q in (2 * math.pi * k / sides for k in range(sides))])
    for p, q in zip(rings, rings[1:]): strip(p + p[:1], q + q[:1])
def drum(a, b, r, sides=18):
    a, b = at(a, r), at(b, r)
    d = (b - a).normalized()
    e = d.cross(Vector((0, 1, 0))).normalized()
    f = e.cross(d)
    prism([a + (e * math.cos(q) + f * math.sin(q)) * r for q in (2 * math.pi * k / sides for k in range(sides))], b - a)

if NAME == 'basilique':
    # the west wall and its three arches, its near face
    wall([(200, 1030), (968, 696)], [
        (200, 1030), (202, 775), (305, 705), (310, 680), (410, 622), (440, 635), (515, 577), (600, 527), (700, 480), (740, 437), (835, 398), (955, 345),
        (962, 400), (972, 410), (968, 700), (905, 755), (905, 560), (885, 520), (850, 497), (815, 505), (785, 545), (768, 590), (768, 795), (682, 852),
        (682, 670), (668, 635), (640, 617), (605, 625), (570, 665), (548, 720), (548, 895), (458, 950), (458, 800), (440, 755), (410, 735), (375, 750),
        (345, 785), (325, 830), (325, 975)], 0.4,
        {(202, 775): (152, 752), (305, 705): (245, 711), (310, 680): (262, 689), (410, 622): (362, 607), (440, 635): (368, 585), (515, 577): (415, 551), (600, 527): (497, 513),
         (700, 480): (600, 469), (740, 437): (706, 409), (835, 398): (790, 363), (955, 345): (905, 300)})
    slab([(845, 392), (905, 300), (975, 262), (1092, 262), (1062, 310), (1035, 350), (962, 392)], 2.05, 0.3)
    # the front sill, the stones left on it, the corner
    wall([(200, 1040), (800, 1310)], [(200, 1040), (200, 1006), (345, 1055), (668, 1222), (668, 1252)], 0.3)
    box((270, 1025), 30, 62, 52); box((338, 1062), 32, 62, 34)
    wall([(660, 1245), (803, 1310)], [(660, 1245), (665, 1130), (715, 1108), (722, 1125), (770, 1142), (776, 1178), (803, 1188), (803, 1310)], 0.4)
    # the east wall, in steps
    wall([(803, 1310), (1345, 995)], [
        (803, 1310), (803, 1187), (868, 1150), (955, 1102), (968, 1088), (968, 1052), (1050, 1005), (1085, 992), (1185, 966), (1195, 958), (1200, 915),
        (1255, 882), (1262, 852), (1340, 808), (1345, 995)], 0.36)
    # the apse: its hollow side, its broken rim, its round back
    rim_in = [((960, 395), (968, 704)), ((1035, 350), (1034, 686)), ((1060, 310), (1070, 678)), ((1110, 262), (1110, 668)), ((1180, 250), (1180, 666)), ((1235, 280), (1230, 700)),
              ((1290, 330), (1290, 740)), ((1325, 385), (1340, 780)), ((1345, 440), (1370, 840)), ((1340, 520), (1370, 900)), ((1300, 600), (1300, 970))]
    rim_out = [((960, 262), (960, 640)), ((1030, 258), (1030, 620)), ((1092, 262), (1092, 610)), ((1098, 195), (1110, 608)), ((1145, 165), (1170, 610)), ((1250, 190), (1250, 640)),
               ((1340, 250), (1350, 680)), ((1400, 325), (1410, 720)), ((1445, 410), (1460, 780)), ((1475, 480), (1484, 830)), ((1487, 525), (1490, 880))]
    ri, ro = [over(*k) for k in rim_in], [over(*k) for k in rim_out]
    strip(ri, ro)
    strip(ri, [at(k[1], 0) for k in rim_in])
    strip(ro, [at(k[1], 0) for k in rim_out])
    ledge = [((1340, 612), (1345, 995)), ((1400, 600), (1410, 975)), ((1450, 565), (1460, 935)), ((1487, 525), (1496, 890))]
    le = [over(*k) for k in ledge]
    strip(le, [at(k[1], 0) for k in ledge])
    strip([ri[10], ri[9], ro[8], ro[10]], le)
    wall([(1300, 972), (1345, 995)], [(1300, 972), (1300, 600), (1340, 612), (1345, 995)], 0.3)
    # fallen blocks
    box((1305, 1082), 46, 42, 78); box((895, 1307), 28, 42, 38); box((1030, 1268), 28, 48, 40); box((107, 975), 28, 38, 40); box((160, 1040), 26, 88, 30)
    skirt = [(40, 1030), (100, 895), (190, 760), (330, 640), (560, 520), (800, 470), (1100, 430), (1400, 560), (1535, 800), (1520, 950), (1400, 1075), (1310, 1115), (1150, 1130), (1060, 1285), (900, 1335), (800, 1355), (560, 1260), (300, 1120)]
    mound = 0.0
elif NAME == 'racines':
    # the front: two door posts, the wall to their left, the dark between them
    wall([(125, 800), (820, 1185)], [(700, 1120), (700, 750), (825, 770), (820, 1185)], 0.87)
    wall([(125, 800), (820, 1185)], [(370, 960), (400, 880), (415, 630), (497, 640), (495, 880), (470, 995)], 0.68)
    wall([(125, 780), (820, 1165)], [(125, 800), (135, 690), (180, 520), (420, 560), (400, 890), (260, 880)], 1.5)
    wall([(330, 700), (900, 1016)], [(480, 980), (480, 640), (720, 700), (720, 1040)], 0.3)
    # the east wall
    wall([(820, 1185), (1420, 841)], [(900, 1150), (905, 740), (975, 660), (1000, 600), (1085, 600), (1235, 553), (1335, 570), (1420, 610), (1420, 841), (1130, 1110), (920, 1172)], 0.6)
    # the roof, in three
    slab([(185, 400), (305, 340), (420, 345), (1085, 548), (975, 578), (865, 605), (745, 570), (500, 490)], 4.9, 0.95)
    wall([(125, 800), (820, 1185)], [(408, 632), (410, 590), (850, 700), (945, 690), (943, 728), (830, 773), (705, 725)], 0.9)
    slab([(365, 297), (460, 250), (800, 380), (700, 430), (650, 405)], 5.2, 0.35)
    slab([(460, 240), (770, 101), (880, 125), (985, 160), (1040, 148), (1255, 222), (1265, 258), (1415, 310), (1385, 352), (1325, 347), (1318, 388), (1340, 425), (1325, 470), (1260, 540), (1150, 500), (1145, 455), (1095, 478), (895, 402)], 5.55, 0.6)
    # the hill side: what lies behind, the leaning stones
    slab([(1400, 390), (1490, 425), (1582, 375), (1425, 310), (1350, 345)], 4.3, 1.1)
    slab([(1600, 620), (1690, 665), (1758, 625), (1610, 560)], 2.4, 0.7)
    wall([(1290, 860), (1480, 900)], [(1300, 815), (1395, 668), (1462, 675), (1440, 760), (1375, 885), (1300, 855)], 0.5)
    wall([(1110, 1120), (1340, 1120)], [(1110, 1115), (1200, 905), (1235, 882), (1350, 930), (1345, 985), (1230, 1115)], 0.5)
    slab([(1215, 1172), (1365, 1088), (1445, 1108), (1285, 1200)], 0.75, 0.7)
    slab([(1400, 1012), (1440, 980), (1555, 1018), (1500, 1055)], 0.7, 0.6)
    slab([(1712, 1010), (1760, 1003), (1812, 1045), (1745, 1068)], 0.5, 0.45)
    # the stair, its two cheeks
    for ring, y in (([(345, 1142), (400, 1130), (590, 1190), (550, 1206)], 0.05), ([(380, 1100), (440, 1085), (640, 1145), (600, 1168)], 0.35), ([(428, 1050), (480, 1035), (690, 1095), (650, 1122)], 0.6), ([(480, 1010), (600, 930), (720, 1000), (705, 1070)], 0.85)):
        slab(ring, y, min(y + 0.05, 0.4))
    wall([(270, 1118), (460, 1118)], [(275, 1110), (395, 1000), (440, 975), (475, 995), (345, 1105)], 0.3)
    wall([(670, 1140), (830, 1190)], [(672, 1125), (680, 1050), (720, 1030), (815, 1070), (820, 1185)], 0.25)
    # the roots, from the roof down
    tube([(1345, 400, 4.9), (1420, 495, 4.1), (1510, 590, 3.2), (1515, 700, 2.5), (1492, 790, 2.0), (1530, 870, 1.5), (1600, 950, 0.95), (1598, 1060, 0.5), (1540, 1150, 0.25), (1440, 1300, 0.05)], 0.25, 0.07)
    tube([(1480, 560, 3.4), (1590, 640, 2.7), (1630, 760, 1.9), (1710, 820, 1.4), (1810, 870, 0.9), (1890, 1030, 0.05)], 0.2, 0.05)
    tube([(1490, 545, 3.5), (1600, 590, 2.9), (1660, 650, 2.4), (1700, 745, 1.8)], 0.15, 0.05)
    tube([(1625, 760, 1.9), (1620, 830, 1.4), (1670, 920, 0.8)], 0.12, 0.05)
    tube([(1510, 860, 1.4), (1440, 960, 0.8), (1350, 1050, 0.3)], 0.14, 0.05)
    tube([(1395, 500, 3.9), (1390, 600, 3.3), (1330, 690, 2.7)], 0.12, 0.05)
    tube([(1600, 1040, 0.5), (1680, 1110, 0.25), (1755, 1142, 0.05)], 0.14, 0.05)
    tube([(1560, 1140, 0.25), (1590, 1220, 0.12), (1650, 1262, 0.03)], 0.14, 0.05)
    tube([(1350, 350, 5.0), (1410, 430, 4.4), (1470, 500, 3.9)], 0.13, 0.08)
    tube([(375, 870, 0.9), (345, 930, 0.6), (300, 975, 0.35)], 0.1, 0.05)
    skirt = [(-20, 1000), (30, 840), (130, 620), (300, 500), (900, 330), (1500, 400), (1800, 690), (1920, 880), (1930, 1060), (1780, 1240), (1500, 1385), (1150, 1410), (800, 1380), (480, 1280), (150, 1150)]
    mound = 0.3
else:
    # the three steps, the last a landing that runs in under the door
    slab([(330, 705), (400, 690), (540, 590), (760, 590), (900, 640), (1100, 735), (995, 775), (890, 835), (840, 852), (740, 832), (560, 777), (425, 737)], 1.0, 1.05)
    slab([(235, 782), (300, 753), (830, 903), (765, 937), (655, 902), (495, 858), (380, 815)], 0.6, 0.7)
    slab([(253, 877), (300, 850), (745, 978), (700, 1007), (497, 952), (355, 905)], 0.26, 0.26)
    # the door: its near post, its lintel, its far post, the dark inside
    wall([(290, 745), (465, 845)], [(300, 700), (295, 450), (283, 430), (279, 345), (410, 350), (468, 365), (465, 720)], 0.8)
    slab([(277, 322), (345, 287), (540, 304), (468, 345), (410, 330)], 3.95, 0.7)
    slab([(343, 265), (455, 221), (500, 230), (600, 187), (700, 187), (760, 240), (645, 270), (545, 303), (410, 290)], 4.05, 0.72)
    slab([(597, 155), (690, 122), (745, 105), (825, 109), (890, 147), (815, 174), (790, 188), (710, 182)], 4.6, 0.3)
    slab([(763, 287), (760, 240), (715, 190), (900, 190), (900, 204), (1002, 240), (905, 268), (830, 302)], 3.5, 0.9)
    box((825, 615), 260, 58, 120, 1.0)
    box((740, 603), 275, 60, 30, 1.0)
    wall([(520, 745), (720, 630)], [(540, 690), (540, 395), (700, 320), (700, 610)], 0.2)
    wall([(220, 745), (340, 760)], [(228, 742), (250, 605), (300, 578), (335, 620), (335, 715)], 0.4)
    # the wall falling away to the east
    slab([(900, 372), (910, 310), (1000, 300), (1142, 350), (1100, 425), (1040, 427)], 2.1, 0.75)
    slab([(1000, 352), (1142, 350), (1365, 438), (1350, 452), (1238, 487), (1115, 452), (1080, 430)], 1.75, 0.65)
    slab([(1340, 485), (1385, 465), (1452, 497), (1420, 515)], 0.9, 0.5)
    slab([(1500, 560), (1535, 535), (1562, 560), (1530, 580)], 0.5, 0.4)
    # what came down: two long slabs, a fluted drum, smaller stones
    slab([(1070, 688), (1205, 540), (1390, 495), (1442, 515), (1445, 530), (1232, 662), (1150, 690)], 1.0, 0.75)
    slab([(1385, 768), (1480, 700), (1600, 648), (1665, 672), (1600, 740), (1535, 822), (1475, 825)], 0.65, 0.5)
    drum((1162, 945), (1338, 850), 0.6)
    slab([(818, 577), (940, 535), (1008, 562), (908, 602)], 0.8, 0.35)
    slab([(890, 937), (990, 880), (1020, 900), (950, 955)], 0.35, 0.3)
    slab([(925, 1052), (985, 985), (1040, 1010), (1000, 1042)], 0.12, 0.12)
    slab([(765, 1030), (795, 1018), (825, 1030), (800, 1045)], 0.15, 0.15)
    slab([(945, 642), (980, 620), (1015, 640), (985, 660)], 0.3, 0.2)
    slab([(1315, 737), (1345, 715), (1370, 735), (1343, 755)], 0.25, 0.2)
    slab([(1685, 712), (1740, 683), (1782, 712), (1738, 745)], 0.3, 0.3)
    skirt = [(110, 800), (200, 660), (280, 520), (800, 400), (1300, 380), (1560, 500), (1740, 620), (1840, 740), (1760, 850), (1500, 980), (1180, 1095), (850, 1110), (600, 1075), (220, 965)]
    mound = 0.15

# --- the earth it stands in: the board's own ground, fading out at its rim, a little raised under the stones
import numpy as np
px = np.empty(W * H * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(H, W, 4)
yy, xx = np.mgrid[0:H, 0:W]
ring = [(p[0] / 2 + OFF[0], H - (p[1] / 2 + OFF[1])) for p in skirt]
inside = np.zeros((H, W), bool)
for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
    if y0 == y1: continue
    inside ^= ((yy < y0) != (yy < y1)) & (xx < (x1 - x0) * (yy - y0) / (y1 - y0) + x0)
def blur(a, r):
    k = np.ones(2 * r + 1) / (2 * r + 1)
    for _ in range(3):
        a = np.apply_along_axis(np.convolve, 0, a, k, 'same'); a = np.apply_along_axis(np.convolve, 1, a, k, 'same')
    return a
FADE = 14
soft = np.clip(blur(inside.astype(np.float32), FADE) * 2 - 1, 0, 1)  # nothing of it past the traced rim
if mound:  # a ragged rim, never an even oval: worn away in patches and tufts, the moss holding on longest
    rng = np.random.default_rng(690)
    def patches(r):
        n = blur(rng.random((H, W)).astype(np.float32), r)
        return np.clip((n - n.mean()) / (4 * n.std()) + 0.5, 0, 1)
    moss = np.clip((px[..., 1] - np.maximum(px[..., 0], px[..., 2])) * 8, 0, 1)
    wide, deep, hold = (34, 0.95, 0.1) if NAME == 'racines' else (24, 0.6, 0.3)  # the door's earth is thin under its steps: less worn
    worn = 0.6 * patches(16) + 0.35 * patches(4) + 0.2 * patches(1) - hold * moss
    edge = np.clip(blur(inside.astype(np.float32), wide) * 2 - 1, 0, 1)
    soft = np.minimum(soft, np.clip((edge - deep * np.clip(worn, 0, 1)) / 0.1, 0, 1))
px[..., 3] = soft
pts = [board(v) for v in verts]
x0, x1 = min(p[0] for p in pts + [(r[0], 0) for r in ring]) - 4, max(p[0] for p in pts + [(r[0], 0) for r in ring]) + 4
top = min(min(p[1] for p in pts), H - max(r[1] for r in ring)) - 4
bot = max(max(p[1] for p in pts), H - min(r[1] for r in ring)) + 4
x0, x1, top, bot = max(0, int(x0)), min(W, int(x1)), max(0, int(top)), min(H, int(bot))
crop = px[H - bot:H - top, x0:x1].copy()
def as_lit(seen):
    """The colours to paint for the game to show `seen`: its last passes undone (render/ink.ts's richer colours, then three's
    ACES curve at the planet's exposure, render/biome.ts). The board was drawn over the game's own picture, those passes in it."""
    a = np.array([[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]])
    b = np.array([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]])
    lin = np.where(seen <= 0.04045, seen / 12.92, ((seen + 0.055) / 1.055) ** 2.4).astype(np.float64)
    y = np.clip(lin @ np.linalg.inv(b).T, 0, 0.95)
    p, q = 1 - 0.983729 * y, 0.0245786 - 0.432951 * y  # the curve's quadratic, its positive root
    c = ((-q + np.sqrt(q * q + 4 * p * (0.000090537 + 0.238081 * y))) / (2 * p)) @ np.linalg.inv(a).T * 0.6 / EXPOSURE
    l = (c @ np.array([0.299, 0.587, 0.114]))[:, None]
    c = np.clip(l + (c - l) / 1.22, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
EXPOSURE = 1.08
lit = crop.copy(); lit[..., :3] = as_lit(crop[..., :3].reshape(-1, 3)).reshape(crop[..., :3].shape)
game = bpy.data.images.new(NAME + '-jeu', x1 - x0, bot - top, alpha=True); game.alpha_mode = 'CHANNEL_PACKED'
game.pixels.foreach_set(lit.astype(np.float32).ravel()); game.filepath_raw = os.path.join(OUT, NAME + '-jeu.png'); game.file_format = 'PNG'; game.save()
tex = bpy.data.images.new(NAME, x1 - x0, bot - top, alpha=True); tex.alpha_mode = 'CHANNEL_PACKED'
tex.pixels.foreach_set(crop.ravel()); tex.filepath_raw = os.path.join(OUT, NAME + '-peinture.png'); tex.file_format = 'PNG'; tex.save()
tex = bpy.data.images.load(tex.filepath_raw); tex.alpha_mode = 'CHANNEL_PACKED'
def texel(v):
    p = board(v)
    return (p[0] - x0) / (x1 - x0), 1 - (p[1] - top) / (bot - top)

for o in list(bpy.data.objects): bpy.data.objects.remove(o)
def material(name, blend):
    m = bpy.data.materials.new(name); m.use_nodes = True
    t = m.node_tree; t.nodes.clear()
    i, e, o = t.nodes.new('ShaderNodeTexImage'), t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial')
    i.image = tex; i.extension = 'EXTEND'
    t.links.new(i.outputs[0], e.inputs[0])
    if blend:
        mix, clear = t.nodes.new('ShaderNodeMixShader'), t.nodes.new('ShaderNodeBsdfTransparent')
        t.links.new(i.outputs[1], mix.inputs[0]); t.links.new(clear.outputs[0], mix.inputs[1]); t.links.new(e.outputs[0], mix.inputs[2]); t.links.new(mix.outputs[0], o.inputs[0])
        m.surface_render_method = 'BLENDED'
    else: t.links.new(e.outputs[0], o.inputs[0])
    return m
def mesh(name, vs, fs, mat):
    me = bpy.data.meshes.new(name); me.from_pydata([(v.x, -v.z, v.y) for v in vs], [], fs); me.validate()
    l = me.uv_layers.new(name='UVMap')
    for loop in me.loops:
        c = me.vertices[loop.vertex_index].co
        l.data[loop.index].uv = texel(Vector((c.x, c.z, -c.y)))
    me.materials.append(mat); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return o
stone = mesh('pierre', verts, faces, material('pierre', False))
import bmesh
b = bmesh.new(); b.from_mesh(stone.data); bmesh.ops.recalc_face_normals(b, faces=b.faces); bmesh.ops.triangulate(b, faces=b.faces); b.to_mesh(stone.data)
g = [at(((r[0] - OFF[0]) * 2, (H - r[1] - OFF[1]) * 2), 0) for r in ring]
gx, gz = (min(v.x for v in g), max(v.x for v in g)), (min(v.z for v in g), max(v.z for v in g))
N = 14 if mound else 1
earth = []
def soft_at(v):
    p = board(v); i, j = int(min(max(p[0], 0), W - 1)), int(min(max(H - p[1], 0), H - 1))
    return float(wide[j, i])
wide = np.clip(blur(inside.astype(np.float32), 50) * 2 - 1, 0, 1)
for j in range(N + 1):
    for i in range(N + 1):
        v = Vector((gx[0] + (gx[1] - gx[0]) * i / N, 0, gz[0] + (gz[1] - gz[0]) * j / N))
        v.y = 0.04 + mound * soft_at(v)
        earth.append(v)
cells = [(j * (N + 1) + i, (j + 1) * (N + 1) + i, (j + 1) * (N + 1) + i + 1, j * (N + 1) + i + 1) for j in range(N) for i in range(N)]
cells = [c for c in cells if N == 1 or any(float(soft[int(min(max(H - board(earth[k])[1], 0), H - 1)), int(min(max(board(earth[k])[0], 0), W - 1))]) > 0 for k in c)]
ground = mesh('terre', earth, cells, material('terre', True))

lo, hi = [min(v[i] for v in verts) for i in range(3)], [max(v[i] for v in verts) for i in range(3)]
print(f'{NAME}: {sum(len(f) - 2 for f in faces)} triangles de pierre, {len(cells) * 2} de terre ; x {lo[0]:.2f} a {hi[0]:.2f}, z {lo[2]:.2f} a {hi[2]:.2f}, haut {hi[1]:.2f} ; peinture {x1 - x0}x{bot - top}')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.abspath(OUT), NAME + '.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, NAME + '.glb'), export_format='GLB', export_normals=False, export_yup=True)

# --- the model alone, framed as the board: magenta where nothing stands
sc = bpy.context.scene
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(W, H) / S
c = at(((W / 2 - OFF[0]) * 2, (H / 2 - OFF[1]) * 2), 0)
d = Vector((COS / R2, SIN, COS / R2))
p = c + d * 60
cam.location = (p.x, -p.z, p.y); cam.rotation_euler = (math.radians(55), 0, math.radians(45))
sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in sc.render.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.view_settings.view_transform = 'Standard'; sc.render.film_transparent = True
sc.render.filepath = os.path.join(os.path.abspath(OUT), NAME + '-vue.png'); bpy.ops.render.render(write_still=True)
