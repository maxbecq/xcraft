"""Thor David's helmet made anew in Blender (05/12): the user found the generated one (thor-david-e2) not straight where
it should be. Built from the board's views (xcraft-revues/dieux/canon-david/thor/chatgpt-fiche-david) out of flat
facets: a closed dome with a ridge down its front, a black visor in a flared Y, two wings of four thick feathers.
v3 (05/12, the user): fitted facet by facet to a Codex turnaround of the helmet alone by overlaying renders in a loop
(xcraft-revues/dieux/thor/david/casque-ref). v2 (05/12, the main session's review of v1: too big, a straight T, flat wings, paper-thin facets, a massive back):
sized and set by the brooches against the board, the visor flared, the wings in volume, a keel and a brow ridge, a
thin nape over a thinned neck.
It replaces the generated helmet on the game model, as made by tools/meshy/thordavid.py: the old helmet's faces (all
above the chin, the cape's aside) are deleted, the new one joined to the body (the rig moves it with the head) and
coloured from texels of the body's own texture (its gold, the visor's black), so the model keeps one material.
v8 (06/12, the user: let Codex help): the whole helmet written by Codex from the six reference views, every vertex
explicit (dome, prow, T, feathers), checked by it in a render loop; the best on the face and the 3/4.
v7 (06/12, the user: redo the dome and the wings against Codex's views from above and below): a ridged dome, a prow
in front, the feathers straighter, tipped up and broader (flat from above, a fan), the underside open. v6.2 (06/12, against Codex views from above and below): the cheeks' outer corners set back (the face a prow from
above), the feathers tipped up. v6.1 (06/12, the user: a flat panel at the T's edge, the board's are diagonal): each cheek in facets meeting at a proud
point. v6 (05/12): curved feathers, four a wing, staggered (the front's fan back). v5 (05/12): the wings' blades each in the plane least edge-on from every side (one was a thin spike at 3/4), a narrower
low back, a rounder profile; an optional gold (r,g,b), looked for over the whole texture.
Usage: Blender -b --factory-startup -P thorhelmet.py -- in.glb out.glb [r,g,b]"""
import sys, math, bpy, bmesh, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
me = body.data

# Blender frame: z up, front -y. The helmet's place, read off the generated one: centred on x 0.11, y 0.20, its chin
# at 3.24; made a little higher and broader than it (the board's helmet, beside its brooches), the wings' tips at 4.1.
CX, Z0 = 0.105, 3.29  # the neck's middle; Z0 bounds the old helmet's search
cape = np.zeros(len(me.vertices)); me.attributes["_CAPE"].data.foreach_get("value", cape)

# Texels to colour it with: the generated helmet's gold (its faces above the brow) and its visor's black.
img = me.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
uv = me.uv_layers["UVMap"].data
gold_uv = black_uv = None
best_gold = 9
BOARD_GOLD = np.array([0.97, 0.70, 0.20])  # the board's helmet, lit side
for p in me.polygons:
    c = p.center
    if c.z < Z0 + 0.1 or abs(c.x - CX) > 0.25 or cape[p.vertices[0]] > 0.5: continue
    u = sum((uv[li].uv for li in p.loop_indices), Vector((0, 0))) / p.loop_total
    r, g, b = px[min(h - 1, int(u.y * h)), min(w - 1, int(u.x * w)), :3]
    if r + g + b < 0.12 and black_uv is None: black_uv = u.copy()
    d = float(np.abs(np.array([r, g, b]) - BOARD_GOLD).sum())
    if d < best_gold: best_gold, gold_uv = d, u.copy()
if len(args) > 2:  # another gold: the texel nearest it, over the whole texture, in the middle of a block of 4x4 as like
    want = np.array([float(c) for c in args[2].split(",")])
    blocks = px[:h // 4 * 4, :w // 4 * 4, :3].reshape(h // 4, 4, w // 4, 4, 3)
    spread = blocks.max(axis=(1, 3)) - blocks.min(axis=(1, 3))
    cost = np.abs(blocks.mean(axis=(1, 3)) - want).sum(-1) + 2 * spread.sum(-1)
    by, bx = np.unravel_index(np.argmin(cost), cost.shape)
    gold_uv = Vector(((bx * 4 + 2) / w, (by * 4 + 2) / h))
    best_gold = float(np.abs(blocks[by, :, bx].mean(axis=(0, 1)) - want).sum())
    print("gold asked", want, "got", blocks[by, :, bx].mean(axis=(0, 1)))
print("gold uv", gold_uv, "gold off by %.2f" % best_gold, "black uv", black_uv)

# The generated helmet out: its gold and black faces above the shoulders, wings and all (not the cape, nor the neck's
# skin, which goes up into the new one).
def texel(f):
    u = sum((l[uvl].uv for l in f.loops), Vector((0, 0))) / len(f.loops)
    return px[min(h - 1, int(u.y * h)), min(w - 1, int(u.x * w)), :3]
bm = bmesh.new(); bm.from_mesh(me)
uvl = bm.loops.layers.uv["UVMap"]
def helmet_colour(f):
    r, g, b = texel(f)
    return (r > 0.5 and b < 0.35) or r + g + b < 0.3
old = [f for f in bm.faces if all(v.co.z > 3.2 and abs(v.co.x - CX) < 0.75 and cape[v.index] < 0.5 for v in f.verts)
       and (helmet_colour(f) or f.calc_center_median().z > Z0 + 0.12)]
print("old helmet faces", len(old))
bmesh.ops.delete(bm, geom=old, context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bm.to_mesh(me); bm.free()

# The neck under it thinned (05/12, v2: the board's is about half as deep as the generated one): above 3.30, out of
# sight but for the nape, its back drawn in towards the front, so the helmet's back can be thin and stop above the cape.
bm = bmesh.new(); bm.from_mesh(me)
for v in bm.verts:
    x, y, z = v.co
    if z > 3.30 and y > 0.15 and abs(x - 0.10) < 0.3 and cape[v.index] < 0.5:
        v.co.y = 0.15 + (y - 0.15) * (1 - 0.45 * min(1.0, (z - 3.30) / 0.1))
# the old neck's ragged back edge (skin, some of it on the cape's edge), which would stick out between the nape and the cape
uvl = bm.loops.layers.uv["UVMap"]
def shard(f):
    c = f.calc_center_median()
    if c.z < 3.28 or c.y < 0.22 or abs(c.x - 0.10) > 0.3: return False
    r, g, b = texel(f)
    return r > 0.5 and b < r
bmesh.ops.delete(bm, geom=[f for f in bm.faces if shard(f)], context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bm.to_mesh(me); bm.free()

# --- the new helmet, in its own mesh (joined at the end) ---
# v8 (06/12): written by Codex (codex exec, gpt) from the six reference views, every vertex given by hand, checked by it
# against the views in a render loop; its data and builder taken as written (scratchpad casque_codex.py), only fed into
# this bmesh. Points are (out from the axis, absolute y, height); faces of material OR gold, NOIR black.
hb = bmesh.new()
gold, black = [], []
AXE = 0.105
OR = 0
NOIR = 1

# Demi-coques de la proue à la nuque. Chaque triplet donne la distance
# à l'axe, la profondeur (l'avant est en -Y) et l'altitude.
DOME = (
    (0.000, 0.220, 3.905),
    (0.000, 0.072, 3.849),
)
EPAULE_DOME = (
    (0.000, -0.024, 3.745),
    (0.047, 0.018, 3.766),
    (0.092, 0.074, 3.754),
    (0.135, 0.163, 3.810),
    (0.123, 0.258, 3.810),
    (0.109, 0.335, 3.796),
    (0.067, 0.400, 3.781),
    (0.000, 0.414, 3.761),
)
SOURCIL = (
    (0.000, -0.062, 3.615),
    (0.061, -0.006, 3.635),
    (0.130, 0.090, 3.670),
    (0.179, 0.169, 3.715),
    (0.193, 0.247, 3.725),
    (0.179, 0.353, 3.718),
    (0.116, 0.405, 3.680),
    (0.000, 0.433, 3.664),
)
HAUT_JOUE = (
    (0.047, -0.043, 3.567),
    (0.078, -0.013, 3.584),
    (0.146, 0.085, 3.618),
    *SOURCIL[3:],
)
PAN_JOUE = (
    (0.047, -0.043, 3.431),
    (0.104, 0.006, 3.448),
    (0.157, 0.102, 3.463),
    (0.175, 0.174, 3.510),
    (0.188, 0.260, 3.522),
    (0.171, 0.354, 3.507),
    (0.108, 0.406, 3.486),
    (0.000, 0.429, 3.462),
)
OURLET = (
    (0.047, -0.043, 3.297),
    (0.058, -0.043, 3.297),
    (0.155, 0.103, 3.382),
    (0.212, 0.202, 3.423),
    (0.215, 0.281, 3.438),
    (0.207, 0.367, 3.433),
    (0.148, 0.415, 3.412),
    (0.000, 0.430, 3.379),
)
# Périmètre continu d'une aile, du haut de l'emplanture à son talon.
BORD_AILE = (
    (.152, .178, 3.775),
    (.174, .215, 3.786),
    (.194, .365, 3.907),
    (.416, .640, 4.188),
    (.398, .544, 3.977),
    (.310, .381, 3.838),
    (.434, .505, 3.954),
    (.399, .432, 3.795),
    (.269, .213, 3.696),
    (.409, .371, 3.756),
    (.354, .277, 3.640),
    (.264, .164, 3.613),
    (.337, .278, 3.599),
    (.267, .179, 3.544),
    (.217, .157, 3.544),
    (.159, .224, 3.571),
)
# Arête saillante de chaque plume sur ses faces avant et arrière.
ARETES_PLUMES = (
    ((.239, .301, 3.869), (.232, .402, 3.873)),
    ((.276, .263, 3.785), (.284, .344, 3.771)),
    ((.274, .198, 3.652), (.285, .292, 3.655)),
    ((.237, .143, 3.591), (.243, .244, 3.587)),
)
PLUMES = ((1, 2, 3, 4, 5), (5, 6, 7, 8), (8, 9, 10, 11), (11, 12, 13, 14))
MOYEUX = ((.204, .164, 3.694), (.221, .289, 3.692))



class Casque:
    def __init__(self):
        self.sommets = []
        self.faces = []
        self.materiaux = []
        self.indices = {}

    def sommet(self, point):
        point = tuple(round(valeur, 6) for valeur in point)
        if point not in self.indices:
            self.indices[point] = len(self.sommets)
            self.sommets.append((AXE + point[0], point[1], point[2]))
        return self.indices[point]

    def face(self, points, materiau=OR):
        indices = tuple(dict.fromkeys(self.sommet(point) for point in points))
        if len(indices) >= 3:
            self.faces.append(indices)
            self.materiaux.append(materiau)

    def panneaux(self, a, b, materiau=OR):
        for i in range(len(a) - 1):
            self.face((a[i], b[i], b[i + 1], a[i + 1]), materiau)

    def calotte(self, cote):
        apex, crete = DOME
        for dedans in (False, True):
            materiau = NOIR if dedans else OR

            def section(points):
                return tuple(
                    (cote * (x * .91 if dedans else x),
                     .22 + (y - .22) * (.947 if dedans else 1),
                     z - .018 if dedans and z > 3.64 else z)
                    for x, y, z in points
                )

            a, c = section((apex, crete))
            epaule, front, joue, pan, bas = map(
                section, (EPAULE_DOME, SOURCIL, HAUT_JOUE, PAN_JOUE, OURLET)
            )
            self.face((a, c, epaule[1]), materiau)
            self.face((c, epaule[0], epaule[1]), materiau)
            for i in range(1, len(epaule) - 1):
                self.face((a, epaule[i], epaule[i + 1]), materiau)
            self.panneaux(epaule, front, materiau)
            self.panneaux(joue[2:], front[2:], materiau)
            self.panneaux(joue, pan, materiau)
            self.panneaux(pan, bas, materiau)
            # Le bord du T rejoint le bord libre de la nuque par l'ourlet.
            bord = front[:3] + joue[2::-1] + (pan[0],) + bas
            if dedans:
                self.panneaux(dehors, bord)
            else:
                dehors = bord

    def fond_visiere(self, cote):
        # Écran intérieur en retrait des arêtes du T, au-dessus du
        # bord libre. Le volume de la calotte reste creux.
        centrale = (
            (0.000, -.022, 3.298),
            (0.000, -.021, 3.556),
            (0.000,  .003, 3.632),
        )
        laterale = (
            (.072, -.018, 3.298),
            (.073, -.011, 3.576),
            (.072,  .048, 3.653),
        )
        tempe = (
            (.139,  .143, 3.595),
            (.142,  .170, 3.670),
        )
        milieu, bord, patte = (
            tuple((x * cote, y, z) for x, y, z in profil)
            for profil in (centrale, laterale, tempe)
        )
        self.panneaux(milieu, bord, NOIR)
        self.panneaux(bord[1:], patte, NOIR)

    def aile(self, cote):
        def miroir(point):
            x, y, z = point
            return cote * x, y, z

        bord = tuple(map(miroir, BORD_AILE))
        for face_aile, moyeu in enumerate(MOYEUX):
            centre = miroir(moyeu)
            for chemin, cretes in zip(PLUMES, ARETES_PLUMES):
                crete = miroir(cretes[face_aile])
                contour = (centre, *(bord[i] for i in chemin))
                for a, b in zip(contour, contour[1:] + contour[:1]):
                    self.face((crete, a, b))
            emplanture = (bord[14], bord[15], bord[0], bord[1])
            for a, b in zip(emplanture, emplanture[1:]):
                self.face((centre, a, b))


_c = Casque()
for _cote in (-1, 1):
    _c.calotte(_cote); _c.fond_visiere(_cote); _c.aile(_cote)
_vs = [hb.verts.new(p) for p in _c.sommets]
for _f, _m in zip(_c.faces, _c.materiaux):
    try:
        hb.faces.new([_vs[i] for i in _f]).material_index = _m
    except ValueError:  # a face already there (the lining meets the shell on the middle line)
        pass
bmesh.ops.triangulate(hb, faces=list(hb.faces), quad_method='FIXED')
bmesh.ops.recalc_face_normals(hb, faces=list(hb.faces))
for _f in hb.faces:
    (black if _f.material_index == NOIR else gold).append(_f); _f.material_index = 0

helm_me = bpy.data.meshes.new("casque"); hb.to_mesh(helm_me)
helm_me.uv_layers.new(name="UVMap")
bi = {f.index for f in black}
for p in helm_me.polygons:
    p.use_smooth = False
    for li in p.loop_indices:
        helm_me.uv_layers["UVMap"].data[li].uv = black_uv if p.index in bi else gold_uv
hb.free()
helm = bpy.data.objects.new("casque", helm_me); bpy.context.scene.collection.objects.link(helm)
helm_me.materials.append(me.materials[0])
print("helmet faces", len(helm_me.polygons))

bpy.ops.object.select_all(action="DESELECT")
helm.select_set(True); body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_apply=True, export_attributes=True)
print("->", dst)
