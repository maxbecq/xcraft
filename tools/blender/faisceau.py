# Faisceau peint « Thresh » (piste A du Laser lourd Z, mise de côté le 13/12 : xcraft-revues/z/laser-lourd/piste-A.png) :
# rayon large et clair à la source, effilé jusqu'à une pointe ; cœur blanc brûlant ; enveloppe de brume sarcelle en volutes
# superposées, parcourues de traînées qui filent vers la cible ; à l'impact, ellipse au sol à liseré cyan net et fond
# sombre translucide, bandes courbes qui tournent. Pas de boule de lumière.
# Le temps suit l'image courante (pilote « frame / 24 ») : rendu animé possible. Utilisé par la Chimère (tir, rayons du pod).
import math
import bpy, bmesh
from mathutils import Vector

SARCELLE, CYAN, BLANC = (0.02, 0.62, 0.62), (0.2, 0.9, 1.0), (0.85, 1.0, 1.0)


def _temps(nt, vitesse=1.0):
    t = nt.nodes.new("ShaderNodeValue"); d = t.outputs[0].driver_add("default_value").driver
    d.expression = f"frame / 24 * {vitesse}"
    return t.outputs[0]


def _m(nt, op, a, b=None, clamp=False):
    n = nt.nodes.new("ShaderNodeMath"); n.operation = op; n.use_clamp = clamp
    for i, x in enumerate((a, b)):
        if x is None: continue
        if isinstance(x, (int, float)): n.inputs[i].default_value = x
        else: nt.links.new(x, n.inputs[i])
    return n.outputs[0]


def _cone(nom, A, B, r0, forme=0.7, seg=24, anneaux=24):
    """Cône de A (rayon r0) à B (pointe) ; axe local z de 0 à L : les coordonnées objet donnent s = z / L le long du rayon."""
    A, B = Vector(A), Vector(B); L = (B - A).length
    me = bpy.data.meshes.new(nom); bm = bmesh.new(); prev = None
    for i in range(anneaux + 1):
        s = i / anneaux; r = max(r0 * (1 - s) ** forme, 1e-4)
        ring = [bm.verts.new((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), s * L)) for k in range(seg)]
        if prev:
            for k in range(seg): bm.faces.new((prev[k], prev[(k + 1) % seg], ring[(k + 1) % seg], ring[k]))
        prev = ring
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(nom, me); bpy.context.scene.collection.objects.link(o); o.visible_shadow = False
    o.location = A; o.rotation_euler = (B - A).to_track_quat("Z", "Y").to_euler()
    return o, L


def mat_brume(nom, L, couleur, force, densite, echelle=(5.0, 5.0, 0.9), vitesse=2.5, graine=0.0, net=1.5, fondu=1.0):
    """Volute : émission dont l'opacité suit le regard (centre plein, bords fondus), un bruit étiré le long du rayon qui file
    vers la cible (traînées), et la pointe qui s'éteint. Nœud « visibilite » (0 à 1) à animer."""
    m = bpy.data.materials.new(nom); m.use_nodes = True
    nt = m.node_tree; n, Lk = nt.nodes, nt.links
    for x in list(n):
        if x.type != "OUTPUT_MATERIAL": n.remove(x)
    t = _temps(nt)
    tc = n.new("ShaderNodeTexCoord"); sep = n.new("ShaderNodeSeparateXYZ"); Lk.new(tc.outputs["Object"], sep.inputs[0])
    s = _m(nt, "DIVIDE", sep.outputs["Z"], L, clamp=True)
    # traînées : bruit étiré le long de l'axe, coordonnée reculée avec le temps (le motif avance vers la cible)
    cm = n.new("ShaderNodeCombineXYZ")
    Lk.new(_m(nt, "MULTIPLY", sep.outputs["X"], echelle[0]), cm.inputs["X"]); Lk.new(_m(nt, "MULTIPLY", sep.outputs["Y"], echelle[1]), cm.inputs["Y"])
    Lk.new(_m(nt, "MULTIPLY", _m(nt, "SUBTRACT", s, _m(nt, "MULTIPLY", t, vitesse)), echelle[2] * 6), cm.inputs["Z"])
    nz = n.new("ShaderNodeTexNoise"); nz.noise_dimensions = "4D"; nz.inputs["Scale"].default_value = 1.0; nz.inputs["Detail"].default_value = 3
    Lk.new(cm.outputs[0], nz.inputs["Vector"]); Lk.new(_m(nt, "ADD", _m(nt, "MULTIPLY", t, 0.6), graine), nz.inputs["W"])
    trainee = _m(nt, "POWER", _m(nt, "MULTIPLY", _m(nt, "SUBTRACT", nz.outputs["Fac"], 0.3), 2.5, clamp=True), 2.0)   # volutes nettes, vides entre elles
    lw = n.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.5
    face = _m(nt, "POWER", _m(nt, "SUBTRACT", 1.0, lw.outputs["Facing"]), net)       # 1 au centre du rayon, 0 au bord
    pointe = _m(nt, "SUBTRACT", 1.0, _m(nt, "POWER", s, 3.0))
    alpha = _m(nt, "MULTIPLY", _m(nt, "MULTIPLY", _m(nt, "MULTIPLY", face, trainee), pointe), densite, clamp=True)
    vis = n.new("ShaderNodeValue"); vis.name = "visibilite"; vis.outputs[0].default_value = 1.0
    # fondu > 1 : la brume colorée, plus sombre qu'un sol clair, s'efface avant le cœur blanc (sinon le rayon noircit en s'éteignant)
    alpha = _m(nt, "MULTIPLY", alpha, _m(nt, "POWER", vis.outputs[0], fondu) if fondu != 1.0 else vis.outputs[0])
    em = n.new("ShaderNodeEmission"); em.inputs["Color"].default_value = (*couleur, 1)
    Lk.new(_m(nt, "MULTIPLY", _m(nt, "ADD", 0.6, trainee), force), em.inputs["Strength"])
    tr = n.new("ShaderNodeBsdfTransparent"); mx = n.new("ShaderNodeMixShader")
    Lk.new(alpha, mx.inputs[0]); Lk.new(tr.outputs[0], mx.inputs[1]); Lk.new(em.outputs[0], mx.inputs[2])
    Lk.new(mx.outputs[0], n["Material Output"].inputs["Surface"])
    return m


def faisceau(nom, A, B, r0=0.16, vitesse=2.5, force=1.0):
    """Faisceau complet de A à B : trois volutes de brume (sarcelle, cyan) et un cœur blanc. Rend la liste des objets."""
    obs = []
    for i, (r, coul, f, dens, ech, g, rot) in enumerate((
            (1.7, SARCELLE, 1.5, 0.75, (3.0, 3.0, 0.7), 0.0, 0),
            (1.2, CYAN, 1.9, 0.7, (5.0, 5.0, 1.2), 3.7, 40),
            (1.4, SARCELLE, 1.3, 0.6, (4.0, 4.0, 0.9), 7.1, 80))):
        o, L = _cone(f"{nom}_brume{i}", A, B, r0 * r, forme=0.75)
        o.rotation_euler.rotate_axis("Z", math.radians(rot))
        o.data.materials.append(mat_brume(f"{nom}_brume{i}", L, coul, f * force, dens, ech, vitesse, g, fondu=4.0)); obs.append(o)
    o, L = _cone(f"{nom}_coeur", A, B, r0 * 0.28, forme=1.0)
    o.data.materials.append(mat_brume(f"{nom}_coeur", L, BLANC, 4.0 * force, 1.6, (8.0, 8.0, 2.0), vitesse * 1.6, 11.3, net=0.8)); obs.append(o)
    return obs


def impact(nom, P, r=0.6):
    """Ellipse d'impact au sol : liseré cyan fin et net, fond sombre translucide, bandes courbes (tourner l'objet pour les animer)."""
    bpy.ops.mesh.primitive_circle_add(vertices=64, radius=r, fill_type="TRIFAN", location=(P[0], P[1], P[2] + 0.01))
    o = bpy.context.object; o.name = nom; o.visible_shadow = False
    m = bpy.data.materials.new(nom); m.use_nodes = True; nt = m.node_tree; n, Lk = nt.nodes, nt.links
    for x in list(n):
        if x.type != "OUTPUT_MATERIAL": n.remove(x)
    tc = n.new("ShaderNodeTexCoord"); sep = n.new("ShaderNodeSeparateXYZ"); Lk.new(tc.outputs["Object"], sep.inputs[0])
    rr = _m(nt, "DIVIDE", _m(nt, "SQRT", _m(nt, "ADD", _m(nt, "POWER", sep.outputs["X"], 2), _m(nt, "POWER", sep.outputs["Y"], 2))), r)
    bord = _m(nt, "GREATER_THAN", rr, 0.955)
    ang = _m(nt, "ARCTAN2", sep.outputs["Y"], sep.outputs["X"])
    bandes = _m(nt, "POWER", _m(nt, "ABSOLUTE", _m(nt, "SINE", _m(nt, "ADD", _m(nt, "MULTIPLY", ang, 3.0), _m(nt, "MULTIPLY", rr, 9.0)))), 6.0)
    sombre = n.new("ShaderNodeEmission"); sombre.inputs["Color"].default_value = (0.0, 0.04, 0.05, 1); sombre.inputs["Strength"].default_value = 1.0
    bleu = n.new("ShaderNodeEmission"); bleu.inputs["Color"].default_value = (*CYAN, 1); bleu.inputs["Strength"].default_value = 3.0
    tr = n.new("ShaderNodeBsdfTransparent")
    fond = n.new("ShaderNodeMixShader"); Lk.new(_m(nt, "ADD", 0.45, _m(nt, "MULTIPLY", bandes, 0.07)), fond.inputs[0])
    Lk.new(tr.outputs[0], fond.inputs[1]); Lk.new(sombre.outputs[0], fond.inputs[2])
    mx = n.new("ShaderNodeMixShader"); Lk.new(bord, mx.inputs[0]); Lk.new(fond.outputs[0], mx.inputs[1]); Lk.new(bleu.outputs[0], mx.inputs[2])
    vis = n.new("ShaderNodeValue"); vis.name = "visibilite"; vis.outputs[0].default_value = 1.0
    fin = n.new("ShaderNodeMixShader"); Lk.new(vis.outputs[0], fin.inputs[0]); Lk.new(tr.outputs[0], fin.inputs[1]); Lk.new(mx.outputs[0], fin.inputs[2])
    Lk.new(fin.outputs[0], n["Material Output"].inputs["Surface"])
    o.data.materials.append(m)
    return o


def visibilite(o):
    """Sortie du nœud « visibilite » du matériau de o (default_value à animer par keyframe_insert)."""
    return o.data.materials[0].node_tree.nodes["visibilite"].outputs[0]
