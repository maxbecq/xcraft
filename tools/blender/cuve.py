# Cuve lumineuse partagée (toutes les cuves du jeu : Concentrateur Isdaris, Extracteur humain...), d'après
# xcraft-revues/references-cuves-1412/techniques.md : trois couches lisibles plutôt qu'un cylindre émissif uni.
# - coque de verre presque invisible : liseré blanc-cyan au bord (fresnel), centre transparent ;
# - fluide dans un cylindre plus étroit : dégradé vertical (clair en haut, profond en bas), bruit lent qui monte, bulles
#   dessinées dans le shader (petits grains nets, pas de boules de lumière), seul son cœur brille fort ;
# - ménisque : disque clair au niveau du liquide, anneau brillant contre la paroi ;
# - bagues, chapeau et socle (matériaux passés par l'appelant : marbre et bleu pour Isdaris, or ou métal ailleurs) ;
# - lueur qui déborde : lampe au cœur du fluide, qui éclaire les bagues et le sol.
# Couleur, niveau et vitesse sont des paramètres. Le temps suit l'image courante (pilote « frame / 24 ») : rendu animé possible.
import math
import bpy

CLAIR, PROFOND = (0.3, 0.82, 1.0), (0.01, 0.1, 0.65)


def _lier(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def _cyl(nom, r, z0, h, seg=48, bouts=True):
    me = bpy.data.meshes.new(nom); vs, fs = [], []
    for k in range(seg):
        a = 2 * math.pi * k / seg; vs += [(r * math.cos(a), r * math.sin(a), z0), (r * math.cos(a), r * math.sin(a), z0 + h)]
    fs = [(2 * k, 2 * ((k + 1) % seg), 2 * ((k + 1) % seg) + 1, 2 * k + 1) for k in range(seg)]
    if bouts: fs += [tuple(2 * k for k in reversed(range(seg))), tuple(2 * k + 1 for k in range(seg))]
    me.from_pydata(vs, [], fs); me.update()
    for p in me.polygons: p.use_smooth = True
    return _lier(bpy.data.objects.new(nom, me))


def _bague(nom, re, ri, z0, h, seg=48):
    """Couronne pleine (chapeau ouvert) : on voit le ménisque par-dessus."""
    me = bpy.data.meshes.new(nom); vs = []
    for k in range(seg):
        a = 2 * math.pi * k / seg; c, s_ = math.cos(a), math.sin(a)
        vs += [(re * c, re * s_, z0), (re * c, re * s_, z0 + h), (ri * c, ri * s_, z0 + h), (ri * c, ri * s_, z0)]
    fs = []
    for k in range(seg):
        q = lambda j: 4 * ((k + 1) % seg) + j
        fs += [(4 * k + j, q(j), q((j + 1) % 4), 4 * k + (j + 1) % 4) for j in range(4)]
    me.from_pydata(vs, [], fs); me.update()
    for p in me.polygons: p.use_smooth = True
    return _lier(bpy.data.objects.new(nom, me))


def _tore(nom, R, r, z):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=(0, 0, z), major_segments=48, minor_segments=12)
    o = bpy.context.object; o.name = nom
    for p in o.data.polygons: p.use_smooth = True
    return o


def _temps(nt, vitesse):
    t = nt.nodes.new("ShaderNodeValue"); d = t.outputs[0].driver_add("default_value").driver
    d.expression = f"frame / 24 * {vitesse}"
    return t.outputs[0]


def _m(nt, op, a, b=None, c=None, clamp=False):
    n = nt.nodes.new("ShaderNodeMath"); n.operation = op; n.use_clamp = clamp
    for i, x in enumerate((a, b, c)):
        if x is None: continue
        if isinstance(x, (int, float)): n.inputs[i].default_value = x
        else: nt.links.new(x, n.inputs[i])
    return n.outputs[0]


def mat_verre(couleur=CLAIR):
    m = bpy.data.materials.new("fx_cuve_verre"); m.use_nodes = True; nt = m.node_tree; n, L = nt.nodes, nt.links
    for x in list(n):
        if x.type != "OUTPUT_MATERIAL": n.remove(x)
    lw = n.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.5
    fac = _m(nt, "POWER", lw.outputs["Facing"], 2.5)
    tr, em, gl = n.new("ShaderNodeBsdfTransparent"), n.new("ShaderNodeEmission"), n.new("ShaderNodeBsdfGlossy")
    em.inputs["Color"].default_value = (*couleur, 1); em.inputs["Strength"].default_value = 2.2
    gl.inputs["Roughness"].default_value = 0.05
    base = n.new("ShaderNodeMixShader"); base.inputs[0].default_value = 0.08     # reflets à peine
    L.new(tr.outputs[0], base.inputs[1]); L.new(gl.outputs[0], base.inputs[2])
    mx = n.new("ShaderNodeMixShader"); L.new(fac, mx.inputs[0]); L.new(base.outputs[0], mx.inputs[1]); L.new(em.outputs[0], mx.inputs[2])
    L.new(mx.outputs[0], n["Material Output"].inputs["Surface"])
    return m


def mat_fluide(z0, h, haut=CLAIR, bas=PROFOND, vitesse=1.0, coeur=1.6):
    m = bpy.data.materials.new("fx_cuve_fluide"); m.use_nodes = True; nt = m.node_tree; n, L = nt.nodes, nt.links
    for x in list(n):
        if x.type != "OUTPUT_MATERIAL": n.remove(x)
    t = _temps(nt, vitesse)
    tc = n.new("ShaderNodeTexCoord"); sep = n.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sep.inputs[0])
    hz = _m(nt, "DIVIDE", _m(nt, "SUBTRACT", sep.outputs["Z"], z0), h, clamp=True)
    rp = n.new("ShaderNodeValToRGB"); rp.color_ramp.elements[0].color = (*bas, 1); rp.color_ramp.elements[1].color = (*haut, 1)
    rp.color_ramp.elements[0].position = 0.0; rp.color_ramp.elements[1].position = 0.9; L.new(hz, rp.inputs[0])
    # bruit lent qui monte : coordonnées décalées vers le bas avec le temps
    def monte(v):
        cm = n.new("ShaderNodeCombineXYZ"); L.new(_m(nt, "MULTIPLY", t, -v), cm.inputs["Z"])
        ad = n.new("ShaderNodeVectorMath"); ad.operation = "ADD"; L.new(tc.outputs["Object"], ad.inputs[0]); L.new(cm.outputs[0], ad.inputs[1])
        return ad.outputs[0]
    nz = n.new("ShaderNodeTexNoise"); nz.noise_dimensions = "4D"; nz.inputs["Scale"].default_value = 2.5; nz.inputs["Detail"].default_value = 3
    L.new(monte(0.12), nz.inputs["Vector"]); L.new(_m(nt, "MULTIPLY", t, 0.15), nz.inputs["W"])
    mod = _m(nt, "MULTIPLY_ADD", nz.outputs["Fac"], 1.4, 0.3)                   # 0,3 à 1,7 : nappes plus claires et plus sombres
    col = n.new("ShaderNodeMix"); col.data_type = "RGBA"; col.blend_type = "MULTIPLY"; col.inputs["Factor"].default_value = 1
    L.new(rp.outputs["Color"], col.inputs["A"]); L.new(mod, col.inputs["B"])
    # bulles : cellules de Voronoï qui montent vite, seul le centre de chaque cellule (petit grain net) s'allume
    vo = n.new("ShaderNodeTexVoronoi"); vo.inputs["Scale"].default_value = 12; vo.inputs["Randomness"].default_value = 1
    L.new(monte(0.55), vo.inputs["Vector"])
    bul = _m(nt, "LESS_THAN", vo.outputs["Distance"], 0.09)
    tri = n.new("ShaderNodeSeparateColor"); L.new(vo.outputs["Color"], tri.inputs[0])
    bul = _m(nt, "MULTIPLY", bul, _m(nt, "GREATER_THAN", tri.outputs[0], 0.6))      # deux cellules sur cinq seulement : bulles éparses
    bul = _m(nt, "MULTIPLY", bul, _m(nt, "SUBTRACT", 1.0, _m(nt, "POWER", hz, 6)))   # pas de bulles collées au ménisque
    c2 = n.new("ShaderNodeMix"); c2.data_type = "RGBA"; L.new(bul, c2.inputs["Factor"]); L.new(col.outputs[2], c2.inputs["A"])
    c2.inputs["B"].default_value = (1, 1, 1, 1)
    # cœur : le centre du cylindre vu de face brille fort, les bords restent saturés et sombres
    lw = n.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.5
    k = _m(nt, "POWER", _m(nt, "SUBTRACT", 1.0, lw.outputs["Facing"]), 2.0)
    st = _m(nt, "MULTIPLY_ADD", k, coeur, 0.7)
    em = n.new("ShaderNodeEmission"); L.new(c2.outputs[2], em.inputs["Color"]); L.new(st, em.inputs["Strength"])
    L.new(em.outputs[0], n["Material Output"].inputs["Surface"])
    return m


def mat_eclair(z0, h, haut=CLAIR, bas=PROFOND, vitesse=1.0):
    """Fluide électrique (retour du 14/12 sur le Concentrateur) : plasma qui remplit la cuve, fond dégradé sombre parcouru de filaments
    d'éclairs nets (crêtes d'un bruit 4D : 1 - |2·bruit - 1|, élevé à une forte puissance), deux échelles, qui changent vite."""
    m = bpy.data.materials.new("fx_cuve_eclair"); m.use_nodes = True; nt = m.node_tree; n, L = nt.nodes, nt.links
    for x in list(n):
        if x.type != "OUTPUT_MATERIAL": n.remove(x)
    t = _temps(nt, vitesse)
    tc = n.new("ShaderNodeTexCoord"); sep = n.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sep.inputs[0])
    hz = _m(nt, "DIVIDE", _m(nt, "SUBTRACT", sep.outputs["Z"], z0), h, clamp=True)
    rp = n.new("ShaderNodeValToRGB"); rp.color_ramp.elements[0].color = (*bas, 1); rp.color_ramp.elements[1].color = (*haut, 1)
    rp.color_ramp.elements[0].color = (*(0.5 * (a + b) for a, b in zip(haut, bas)), 1)   # plasma : fond cyan saturé, pas de bas trop sombre
    rp.color_ramp.elements[0].position = 0.0; rp.color_ramp.elements[1].position = 1.0; L.new(hz, rp.inputs[0])
    def veines(echelle, w, puissance):
        nz = n.new("ShaderNodeTexNoise"); nz.noise_dimensions = "4D"; nz.inputs["Scale"].default_value = echelle
        nz.inputs["Detail"].default_value = 2; nz.inputs["Roughness"].default_value = 0.5
        L.new(tc.outputs["Object"], nz.inputs["Vector"]); L.new(_m(nt, "MULTIPLY", t, w), nz.inputs["W"])
        crete = _m(nt, "SUBTRACT", 1.0, _m(nt, "ABSOLUTE", _m(nt, "MULTIPLY_ADD", nz.outputs["Fac"], 2.0, -1.0)))
        return _m(nt, "POWER", crete, puissance)
    v = _m(nt, "ADD", veines(1.8, 0.8, 90.0), _m(nt, "MULTIPLY", veines(4.0, 1.3, 120.0), 0.7), clamp=True)
    col = n.new("ShaderNodeMix"); col.data_type = "RGBA"; L.new(v, col.inputs["Factor"]); L.new(rp.outputs["Color"], col.inputs["A"])
    col.inputs["B"].default_value = (0.85, 0.98, 1, 1)
    lw = n.new("ShaderNodeLayerWeight"); lw.inputs["Blend"].default_value = 0.5
    k = _m(nt, "POWER", _m(nt, "SUBTRACT", 1.0, lw.outputs["Facing"]), 2.0)
    st = _m(nt, "ADD", _m(nt, "ADD", _m(nt, "MULTIPLY_ADD", k, 1.1, 0.3), _m(nt, "MULTIPLY", hz, 0.5)), _m(nt, "MULTIPLY", v, 4.0))   # centre et haut plus clairs, bords plus sombres (planche)   # fond doux, filaments très lumineux
    em = n.new("ShaderNodeEmission"); L.new(col.outputs[2], em.inputs["Color"]); L.new(st, em.inputs["Strength"])
    L.new(em.outputs[0], n["Material Output"].inputs["Surface"])
    return m


def mat_menisque(r, couleur=CLAIR):
    m = bpy.data.materials.new("fx_cuve_menisque"); m.use_nodes = True; nt = m.node_tree; n, L = nt.nodes, nt.links
    for x in list(n):
        if x.type != "OUTPUT_MATERIAL": n.remove(x)
    tc = n.new("ShaderNodeTexCoord"); sep = n.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sep.inputs[0])
    rr = _m(nt, "DIVIDE", _m(nt, "SQRT", _m(nt, "ADD", _m(nt, "POWER", sep.outputs["X"], 2), _m(nt, "POWER", sep.outputs["Y"], 2))), r)
    anneau = _m(nt, "POWER", _m(nt, "MAXIMUM", _m(nt, "SUBTRACT", rr, 0.78), 0.0), 1.0)
    st = _m(nt, "MULTIPLY_ADD", anneau, 30.0, 0.9)                                # disque clair, anneau très brillant contre la paroi
    em = n.new("ShaderNodeEmission"); em.inputs["Color"].default_value = (0.85, 0.98, 1, 1); L.new(st, em.inputs["Strength"])
    L.new(em.outputs[0], n["Material Output"].inputs["Surface"])
    return m


def cuve(centre, r, z0, h, niveau=0.85, haut=CLAIR, bas=PROFOND, vitesse=1.0, marbre=None, bleu=None, bagues=(0.33, 0.66), lampe=12.0, fluide="liquide"):
    """Cuve debout de rayon r, de z0 à z0 + h, centrée en (x, y) = centre. Rend la liste des objets créés.
    niveau : part de la hauteur utile remplie (0 à 1) ; fluide « electrique » : plasma qui remplit toute la cuve, sans ménisque. Les pièces de marbre et de bleu ne sont créées que si leurs matériaux sont donnés."""
    x, y = centre; obs = []
    marge = 0.04 * h; zf, hf = z0 + marge, (h - 2 * marge) * niveau; rf = 0.78 * r
    v = _cyl("fx_cuve_verre", r, z0, h, bouts=False); v.data.materials.append(mat_verre(haut)); obs.append(v)
    if fluide == "electrique":
        rf, zf, hf = 0.96 * r, z0 + 0.01, h - 0.02
        f = _cyl("fx_cuve_fluide", rf, zf, hf); f.data.materials.append(mat_eclair(zf, hf, haut, bas, vitesse)); obs.append(f)
    else:
        f = _cyl("fx_cuve_fluide", rf, zf, hf); f.data.materials.append(mat_fluide(zf, hf, haut, bas, vitesse)); obs.append(f)
        bpy.ops.mesh.primitive_circle_add(vertices=48, radius=rf * 0.995, fill_type="NGON", location=(0, 0, zf + hf + 0.002))
        me = bpy.context.object; me.name = "fx_cuve_menisque"; me.data.materials.append(mat_menisque(rf, haut)); obs.append(me)
    if marbre:
        for i, b in enumerate(bagues):
            t = _tore(f"cuve_bague_{i}", r + 0.03, 0.03, z0 + b * h); t.data.materials.append(marbre); obs.append(t)
        for nom, za, hb in (("cuve_socle", z0 - 0.08, 0.08), ("cuve_chapeau", z0 + h - 0.01, 0.07)):
            c = _cyl(nom, r * 1.14, za, hb) if nom == "cuve_socle" else _bague(nom, r * 1.14, r * 0.86, za, hb)
            c.data.materials.append(marbre); obs.append(c)
            bv = c.modifiers.new("b", "BEVEL"); bv.width = 0.025; bv.segments = 3
    if bleu:
        for nom, za in (("cuve_filet_bas", z0 - 0.005), ("cuve_filet_haut", z0 + h - 0.025)):
            c = _cyl(nom, r * 1.08, za, 0.03, bouts=False); c.data.materials.append(bleu); obs.append(c)
    if lampe:
        bpy.ops.object.light_add(type="POINT", location=(0, 0, zf + 0.45 * hf)); l = bpy.context.object; l.name = "cuve_lueur"
        l.data.color = tuple(0.5 * (a + b) for a, b in zip(haut, bas)); l.data.energy = lampe; l.data.shadow_soft_size = rf * 0.8
        obs.append(l)
    for o in obs: o.location.x += x; o.location.y += y
    return obs
