"""Kit Isdaris : solides propres (prismes, lofts, ogives), marbre blanc procédural, bleu, lueurs ; rendu iso et export glb."""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

MATS = {}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()


def _mat(name, build):
    if name not in MATS:
        m = bpy.data.materials.new(name); m.use_nodes = True
        build(m.node_tree); MATS[name] = m
    return MATS[name]


def marble():
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]
        p.inputs["Roughness"].default_value = 0.42
        tc = n.new("ShaderNodeTexCoord"); no = n.new("ShaderNodeTexNoise")
        no.inputs["Scale"].default_value = 0.9; no.inputs["Detail"].default_value = 8; no.inputs["Distortion"].default_value = 3.0
        L.new(tc.outputs["Object"], no.inputs["Vector"])
        r = n.new("ShaderNodeValToRGB"); L.new(no.outputs["Fac"], r.inputs[0])
        e = r.color_ramp.elements; L_ = (0.78, 0.78, 0.77, 1)
        e[0].position, e[0].color = 0.0, L_
        e[1].position, e[1].color = 1.0, L_
        for pos, c in ((0.485, L_), (0.5, (0.72, 0.73, 0.75, 1)), (0.515, L_)):
            x = e.new(pos); x.color = c
        L.new(r.outputs["Color"], p.inputs["Base Color"])
    m = _mat("marbre", b)
    return m


def flat(name, rgb, rough=0.45, emit=None, strength=0.0):
    def b(nt):
        p = nt.nodes["Principled BSDF"]
        p.inputs["Base Color"].default_value = (*rgb, 1); p.inputs["Roughness"].default_value = rough
        if emit:
            p.inputs["Emission Color"].default_value = (*emit, 1); p.inputs["Emission Strength"].default_value = strength
    return _mat(name, b)


def blue():
    return flat("bleu", (0.035, 0.1, 0.3), 0.35, (0.05, 0.25, 0.9), 0.08)


def glow(name="lueur", rgb=(0.35, 0.85, 1.0), strength=6.0):
    return flat(name, rgb, 0.3, rgb, strength)


def dark():
    return flat("sombre", (0.02, 0.04, 0.10), 0.6)


# ---------------- géométrie ----------------

def mesh(name, verts, faces, mat, bevel=0.02):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    me.materials.append(mat)
    if bevel:
        bv = o.modifiers.new("bevel", "BEVEL"); bv.width = bevel; bv.segments = 1
        bv.limit_method = "ANGLE"; bv.angle_limit = math.radians(30); bv.harden_normals = False
    for p in me.polygons: p.use_smooth = False
    return o


def loft(name, poly0, z0, poly1, z1, mat, bevel=0.02, cap_top=True):
    """Solide entre deux polygones de même nombre de sommets (x,y) aux hauteurs z0, z1 (z1 peut être une liste par sommet)."""
    n = len(poly0); z1s = z1 if isinstance(z1, (list, tuple)) else [z1] * n
    z0s = z0 if isinstance(z0, (list, tuple)) else [z0] * n
    v = [(x, y, z0s[i]) for i, (x, y) in enumerate(poly0)] + [(x, y, z1s[i]) for i, (x, y) in enumerate(poly1)]
    f = [list(range(n))[::-1]] + ([list(range(n, 2 * n))] if cap_top else [])
    f += [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    return mesh(name, v, f, mat, bevel)


def prism(name, poly, z0, z1, mat, bevel=0.02):
    return loft(name, poly, z0, poly, z1, mat, bevel)


def rect(cx, cy, w, d, ch=0.0):
    hw, hd = w / 2, d / 2
    if ch <= 0:
        return [(cx - hw, cy - hd), (cx + hw, cy - hd), (cx + hw, cy + hd), (cx - hw, cy + hd)]
    return [(cx - hw + ch, cy - hd), (cx + hw - ch, cy - hd), (cx + hw, cy - hd + ch), (cx + hw, cy + hd - ch),
            (cx + hw - ch, cy + hd), (cx - hw + ch, cy + hd), (cx - hw, cy + hd - ch), (cx - hw, cy - hd + ch)]


def ngon(cx, cy, r, n=8, rot=None):
    rot = math.pi / n if rot is None else rot
    return [(cx + r * math.cos(rot + 2 * math.pi * i / n), cy + r * math.sin(rot + 2 * math.pi * i / n)) for i in range(n)]


def box(name, cx, cy, z0, w, d, h, mat, bevel=0.02, ch=0.0):
    return prism(name, rect(cx, cy, w, d, ch), z0, z0 + h, mat, bevel)


def xz_prism(name, pts, y0, y1, mat, bevel=0.02):
    """Polygone dans le plan (x,z), extrudé de y0 à y1."""
    n = len(pts)
    v = [(x, y0, z) for x, z in pts] + [(x, y1, z) for x, z in pts]
    f = [list(range(n)), list(range(n, 2 * n))[::-1]] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    return mesh(name, v, f, mat, bevel)


def ogive(half, r, hs, z0=0.0, n=14):
    """Arc brisé : jambe gauche, arc jusqu'à la clé, arc, jambe droite (liste (x,z) de bas-gauche à bas-droite)."""
    cx = -half + r; ta = math.acos(-cx / r)
    left = [(-half, z0)] + [(cx + r * math.cos(math.pi - (math.pi - ta) * i / n), z0 + hs + r * math.sin(math.pi - (math.pi - ta) * i / n)) for i in range(n + 1)]
    right = [(-x, z) for x, z in reversed(left[:-1])]
    return left + right


def ogive_ring(name, half, r, hs, d_out, d_in, y0, y1, mat, z0=0.0, bevel=0.015, n=14):
    """Bande en arc brisé entre deux ogives concentriques (décalées de d_out et d_in vers l'intérieur)."""
    o = ogive(half - d_out, r - d_out, hs, z0, n); i_ = ogive(half - d_in, r - d_in, hs, z0, n)
    m = len(o); v = []
    for y in (y0, y1):
        v += [(x, y, z) for x, z in o] + [(x, y, z) for x, z in i_]
    A = lambda k, s: s * 2 * m + k; B = lambda k, s: s * 2 * m + m + k
    f = []
    for k in range(m - 1):
        f += [[A(k, 0), A(k + 1, 0), B(k + 1, 0), B(k, 0)], [A(k, 1), B(k, 1), B(k + 1, 1), A(k + 1, 1)],
              [A(k, 0), A(k, 1), A(k + 1, 1), A(k + 1, 0)], [B(k, 0), B(k + 1, 0), B(k + 1, 1), B(k, 1)]]
    for k in (0, m - 1):
        f.append([A(k, 0), B(k, 0), B(k, 1), A(k, 1)])
    return mesh(name, v, f, mat, bevel)


def stairs(name, x0, x1, y_start, y_end, z0, z1, steps, mat, bevel=0.01):
    """Marches pleines montant de y_start (bas, z0) vers y_end (haut, z1), le long de y."""
    obs = []; dy = (y_end - y_start) / steps; dz = (z1 - z0) / steps
    for i in range(steps):
        ya = y_start + dy * i; yb = y_end
        obs.append(prism(f"{name}_{i}", [(x0, min(ya, yb)), (x1, min(ya, yb)), (x1, max(ya, yb)), (x0, max(ya, yb))], z0, z0 + dz * (i + 1), mat, bevel))
    return join(name, obs)


def stairs_evase(name, w0, w1, y_start, y_end, z0, z1, steps, mat, bevel=0.01):
    """Comme stairs, centré sur x = 0, mais évasé : demi-largeur w0 en bas (y_start), w1 en haut (y_end)."""
    obs = []; dy = (y_end - y_start) / steps; dz = (z1 - z0) / steps
    for i in range(steps):
        ya = y_start + dy * i; w = w0 + (w1 - w0) * i / steps
        obs.append(prism(f"{name}_{i}", [(-w, ya), (w, ya), (w1, y_end), (-w1, y_end)], z0, z0 + dz * (i + 1), mat, bevel))
    return join(name, obs)


def join(name, obs):
    for o in obs:
        for m in o.modifiers:
            bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); obs[0].name = name
    return obs[0]


def transform(obs, M):
    for o in obs:
        o.data.transform(M) if o.type == "MESH" else None
        o.data.update()


def rotz(deg):
    return Matrix.Rotation(math.radians(deg), 4, "Z")


def place(o, M):
    o.data.transform(M); o.data.update(); return o


# ---------------- groupes, export, rendu ----------------

def group(name, obs):
    """Fusionne des objets en un seul nommé name (base, float_*, spin_*, fx_*), matières gardées."""
    return join(name, obs)


def export(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_apply=True, export_yup=True)


def render(out, az_deg=45, res=1536, el_deg=35):
    sc = bpy.context.scene
    ms = [o for o in sc.objects if o.type == "MESH"]
    pts = [o.matrix_world @ Vector(c) for o in ms for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
    ctr = (lo + hi) / 2; size = (hi - lo).length
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.view_settings.view_transform = "Standard"
    if not sc.world:
        w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
        w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.75, 0.75, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    az = math.radians(az_deg); el = math.radians(el_deg)
    d = Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el)))
    cam = sc.camera
    if not cam:
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
        sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sc.collection.objects.link(sun)
        sun.data.energy = 2.6; sun.rotation_euler = (math.radians(40), 0, math.radians(-30))
    cam.data.type = "ORTHO"; cam.data.ortho_scale = size * 1.05
    cam.location = ctr + d * size * 3; cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = out; bpy.ops.render.render(write_still=True)
    print("FACES", sum(len(o.data.polygons) for o in ms), "DIMS", tuple(round(x, 2) for x in (hi - lo)))


def finish(type_, here, match=None):
    """Export glb + rendus face (45°) et dos (225°) ; match=(az, el) : rendu sous l'angle de la planche 2D."""
    export(os.path.join(here, f"{type_}.glb"))
    if match:
        render(os.path.join(here, "rendus", f"{type_}-2d.png"), match[0], 1024, match[1])
    if os.environ.get("MATCH_ONLY"):
        return
    for az in (45, 225):
        render(os.path.join(here, "rendus", f"{type_}-{az}.png"), az)


def portal_glow(name="voile"):
    """Voile du portail : bleu lumineux, nervures claires (Voronoi, distance au bord)."""
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]
        tc = n.new("ShaderNodeTexCoord"); v = n.new("ShaderNodeTexVoronoi"); v.feature = "DISTANCE_TO_EDGE"
        v.inputs["Scale"].default_value = 2.2
        nz = n.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 3.0; L.new(tc.outputs["Object"], nz.inputs["Vector"])
        mx = n.new("ShaderNodeMix"); mx.data_type = "VECTOR"; mx.inputs["Factor"].default_value = 0.35
        L.new(tc.outputs["Object"], mx.inputs[4]); L.new(nz.outputs["Color"], mx.inputs[5]); L.new(mx.outputs[1], v.inputs["Vector"])
        r = n.new("ShaderNodeValToRGB"); L.new(v.outputs["Distance"], r.inputs[0])
        e = r.color_ramp.elements
        e[0].position, e[0].color = 0.0, (0.75, 0.95, 1.0, 1)
        e[1].position, e[1].color = 0.03, (0.01, 0.12, 0.75, 1)
        L.new(r.outputs["Color"], p.inputs["Base Color"]); L.new(r.outputs["Color"], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = 1.4
    return _mat(name, b)


def shot(out, az_deg, target, scale, res=1536, el_deg=30, sun=2.1, amb=0.7):
    """Rendu ortho au cadrage d'une planche 2D : azimut, élévation, cible (centre de l'image), largeur vue en unités. Lumière : haut gauche."""
    sc = bpy.context.scene
    sc.render.engine = os.environ.get("ENG","BLENDER_EEVEE"); sc.render.resolution_x = sc.render.resolution_y = res
    sc.view_settings.view_transform = "Standard"
    if not sc.world:
        w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
        bg = w.node_tree.nodes["Background"]; bg.inputs[0].default_value = (0.9, 0.9, 0.9, 1); bg.inputs[1].default_value = amb
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
        s = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sc.collection.objects.link(s)
        s.data.energy = sun; s.data.angle = math.radians(25)
    cam, s = sc.camera, bpy.data.objects["sun"]
    az, el = math.radians(az_deg), math.radians(el_deg)
    d = Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el)))
    right = Vector((math.cos(az), math.sin(az), 0))
    cam.data.type = "ORTHO"; cam.data.ortho_scale = scale; cam.data.clip_end = 200
    cam.location = Vector(target) + d * 50; cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    src = Vector((d.x, d.y, 0)) * 0.5 - right * 0.7 + Vector((0, 0, 0.95))
    s.rotation_euler = (-src).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = out; bpy.ops.render.render(write_still=True)


def marble_img(fichier="marbre.jpg"):
    """Marbre blanc veiné : texture partagée textures/marbre.jpg (voir marbre-texture.py), qui passe dans le glb. Demande des UV : box_uv.
    fichier : une autre version de la texture, par exemple marbre-v2.jpg."""
    def b(nt):
        n, L = nt.nodes, nt.links; p = n["Principled BSDF"]; p.inputs["Roughness"].default_value = 0.42
        t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures", fichier))
        L.new(t.outputs["Color"], p.inputs["Base Color"])
    return _mat("marbre", b)


def box_uv(o, tile=3.0):
    """UV en projection simple : chaque face est projetée le long de l'axe dominant de sa normale, une répétition de texture pour tile unités."""
    me = o.data
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i])); a, b = [i for i in range(3) if i != ax]
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv = (c[a] / tile, c[b] / tile)


def bbox_uv(o):
    """UV sur 0 à 1 dans la boîte englobante de l'objet, projetés sur ses deux plus grands axes (u : le premier dans l'ordre x, y, z)."""
    me = o.data; co = [v.co for v in me.vertices]
    lo = [min(c[i] for c in co) for i in range(3)]; ext = [max(c[i] for c in co) - lo[i] for i in range(3)]
    a, b = sorted(sorted(range(3), key=lambda i: -ext[i])[:2])
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="UVMap")
    for l in me.loops:
        c = me.vertices[l.vertex_index].co; uv.data[l.index].uv = ((c[a] - lo[a]) / (ext[a] or 1), (c[b] - lo[b]) / (ext[b] or 1))


def pol(r, a):
    """Point à la distance r de l'axe, à l'angle a en degrés compté depuis la façade (-y), positif vers +x."""
    return (r * math.sin(math.radians(a)), -r * math.cos(math.radians(a)))


def secteur(name, r0, r1, a0, a1, z0, z1, mat, n=None):
    """Portion de couronne pleine entre les rayons r0 et r1 (r0 > 0), des angles a0 à a1 (voir pol), de z0 à z1. 360° : couronne fermée."""
    full = abs(a1 - a0) >= 360; n = n or max(2, round(abs(a1 - a0) / 11.25)); m = n if full else n + 1; v, f = [], []
    for i in range(m):
        a = a0 + (a1 - a0) * i / n; v += [(*pol(r1, a), z0), (*pol(r1, a), z1), (*pol(r0, a), z1), (*pol(r0, a), z0)]
    for i in range(n):
        a, b = 4 * i, 4 * ((i + 1) % m); f += [[a + q, b + q, b + (q + 1) % 4, a + (q + 1) % 4] for q in range(4)]
    if not full: f += [[0, 1, 2, 3], [4 * n + 3, 4 * n + 2, 4 * n + 1, 4 * n]]
    return mesh(name, v, f, mat, 0)


def nappe(name, r, a0, a1, z0, z1, mat, n=None):
    """Paroi courbe sans épaisseur (vitre, voile, fond lumineux), visible des deux côtés. UV sur 0 à 1 : u le long de l'arc, v en hauteur."""
    n = n or max(2, round(abs(a1 - a0) / 11.25)); v = [(*pol(r, a0 + (a1 - a0) * i / n), z) for z in (z0, z1) for i in range(n + 1)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], [[i, i + 1, n + 2 + i, n + 1 + i] for i in range(n)]); uv = me.uv_layers.new(name="UVMap")
    for l in me.loops:
        i = l.vertex_index; uv.data[l.index].uv = ((i % (n + 1)) / n, i // (n + 1))
    me.materials.append(mat); mat.use_backface_culling = False
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def disque(name, r, z, mat, n=24, c=(0, 0)):
    """Disque horizontal sans épaisseur, UV sur 0 à 1 (centre au milieu de l'image). Pour un halo ou un bassin lumineux."""
    v = [(c[0] + r * math.cos(2 * math.pi * i / n), c[1] + r * math.sin(2 * math.pi * i / n), z) for i in range(n)] + [(c[0], c[1], z)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], [[i, (i + 1) % n, n] for i in range(n)]); uv = me.uv_layers.new(name="UVMap")
    for l in me.loops:
        co = me.vertices[l.vertex_index].co; uv.data[l.index].uv = (0.5 + (co.x - c[0]) / (2 * r), 0.5 + (co.y - c[1]) / (2 * r))
    me.materials.append(mat); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def fin(type_, here, corps, cyan, attendus, cam, res=None):
    """Fin commune : UV (marbre en projection simple, fx_cyan_* en boîte englobante), rendus face et dos, export, contrôle des noms.
    cam = (azimut, élévation, cible, largeur vue)."""
    for nm in corps: box_uv(bpy.data.objects[nm])
    for nm in cyan: bbox_uv(bpy.data.objects[nm])
    res = res or int(os.environ.get("RES", 1536)); az, el, cible, larg = cam
    shot(os.path.join(here, "rendus", f"{type_}-face.png"), az, cible, larg, res, el, sun=2.6, amb=0.3)
    shot(os.path.join(here, "rendus", f"{type_}-dos.png"), az + 180, cible, larg, res, el)
    export(os.path.join(here, f"{type_}.glb"))
    tris = sum(len(q.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for q in o.data.polygons)
    names = sorted(o.name for o in bpy.data.objects if o.type == "MESH")
    print("TRIS", tris, "OBJETS", names)
    assert names == sorted(attendus), (names, sorted(attendus))
