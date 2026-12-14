# Vidéo de validation d'une animation fx_* (muette, 10 s) : blender -b --factory-startup -P anime.py -- <nom> <sortie.mp4>
# L'effet est peint dans le matériau (bruit, vagues, intensité) ; seule la cuve bouge et le rayon s'allume.
import os, sys, math, subprocess, tempfile, bpy, numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from kit import reset, shot
nom, mp4 = sys.argv[sys.argv.index("--") + 1:][:2]
ICI = os.path.dirname(os.path.abspath(__file__))
reset(); bpy.ops.import_scene.gltf(filepath=os.path.join(ICI, "modeles", f"{nom}.glb"))
sc = bpy.context.scene; FPS, N = 24, 240
sc.render.fps = FPS; sc.frame_start, sc.frame_end = 1, N
T = f"(frame/{FPS})"

def drv(owner, path, expr, index=-1):
    d = owner.driver_add(path, index).driver if index >= 0 else owner.driver_add(path).driver
    d.type = "SCRIPTED"; d.expression = expr

def emis(o, coul=(0.3, 0.85, 1.0)):
    """Remplace le matériau par une émission dont la force et la couleur passent par un facteur F (0..1) peint."""
    m = bpy.data.materials.new(o.name + "_anim"); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); em = nt.nodes.new("ShaderNodeEmission")
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
    mix.inputs[6].default_value = (*coul, 1); mix.inputs[7].default_value = (0.55, 0.93, 1, 1)
    force = nt.nodes.new("ShaderNodeMapRange"); force.inputs[3].default_value = 0.4; force.inputs[4].default_value = 2.2
    nt.links.new(mix.outputs[2], em.inputs[0]); nt.links.new(force.outputs[0], em.inputs[1]); nt.links.new(em.outputs[0], out.inputs[0])
    o.data.materials.clear(); o.data.materials.append(m)
    return nt, mix, force

def facteur(nt, mix, force, sock):
    nt.links.new(sock, mix.inputs[0]); nt.links.new(sock, force.inputs[0])

def valeur(nt, expr):
    v = nt.nodes.new("ShaderNodeValue"); drv(v.outputs[0], "default_value", expr); return v.outputs[0]

def bruit(nt, scale, vitesse, coord="Object"):
    tc = nt.nodes.new("ShaderNodeTexCoord"); n = nt.nodes.new("ShaderNodeTexNoise"); n.noise_dimensions = "4D"
    n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = 3
    nt.links.new(tc.outputs[coord], n.inputs["Vector"]); drv(n.inputs["W"], "default_value", f"{T}*{vitesse}")
    r = nt.nodes.new("ShaderNodeMapRange"); r.inputs[1].default_value = 0.35; r.inputs[2].default_value = 0.65
    nt.links.new(n.outputs[0], r.inputs[0]); return r.outputs[0]

fx = {o.name: o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("fx_")}
if nom == "pyramide":            # lueur de la pointe : oscillation douce, période 3 s
    nt, mix, force = emis(fx["fx_pointe"]); facteur(nt, mix, force, valeur(nt, f"0.65+0.35*sin({T}*2*pi/3)"))
elif nom == "autel":             # halo de l'anneau : bruit 4D lent, fluide instable ; léger frémissement d'échelle
    o = fx["fx_anneau"]; nt, mix, force = emis(o); facteur(nt, mix, force, bruit(nt, 6, 0.6))
    for i in range(3): drv(o, "scale", f"1+0.025*sin({T}*5.1+{i})*sin({T}*1.7)", i)
elif nom == "concentrateur":     # cuve suspendue : flotte de ±4 cm, tourne lentement, contenu en remous
    o = fx["fx_cuve"]; nt, mix, force = emis(o); facteur(nt, mix, force, bruit(nt, 4, 0.4))
    z0 = o.location.z; drv(o, "location", f"{z0}+0.04*sin({T}*2*pi/4)", 2); drv(o, "rotation_euler", f"{T}*0.4", 2)
elif nom == "porte":             # rideau d'eau : vagues verticales qui descendent en permanence
    o = fx["fx_rideau"]; nt, mix, force = emis(o)
    tc = nt.nodes.new("ShaderNodeTexCoord"); mp = nt.nodes.new("ShaderNodeMapping"); w = nt.nodes.new("ShaderNodeTexWave")
    w.wave_type = "BANDS"; w.bands_direction = "Z"; w.inputs["Scale"].default_value = 3; w.inputs["Distortion"].default_value = 6
    w.inputs["Detail"].default_value = 4
    nt.links.new(tc.outputs["Object"], mp.inputs[0]); nt.links.new(mp.outputs[0], w.inputs["Vector"])
    drv(mp.inputs["Location"], "default_value", f"{T}*0.35", 2)
    r = nt.nodes.new("ShaderNodeMapRange"); r.inputs[1].default_value = 0.2; r.inputs[2].default_value = 0.9
    nt.links.new(w.outputs[1], r.inputs[0]); facteur(nt, mix, force, r.outputs[0])
elif nom == "relais":            # rayon éteint, tir de 4 s à 7 s ; le cristal monte en lumière pendant le tir
    tir = f"(({T}>4)*({T}<7))"
    o = fx["fx_rayon"]; o.hide_render = True
    for f, h in ((1, True), (4 * FPS, False), (7 * FPS, True)):
        o.hide_render = h; o.keyframe_insert("hide_render", frame=f)
    nt, mix, force = emis(o); facteur(nt, mix, force, valeur(nt, "0.8+0.2*sin(frame*1.3)"))
    nt, mix, force = emis(fx["fx_cristal"]); facteur(nt, mix, force, valeur(nt, f"0.15+0.85*{tir}"))
    for i in range(2): drv(o, "scale", f"1+0.6*sin(frame*0.9)", i)

# cadrage 3/4 du planche, Cycles léger
obs = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("fx_rayon")]
lo = np.min([[min((o.matrix_world @ Vector(c))[i] for c in o.bound_box) for i in range(3)] for o in obs], 0)
hi = np.max([[max((o.matrix_world @ Vector(c))[i] for c in o.bound_box) for i in range(3)] for o in obs], 0)
os.environ["ENG"] = "CYCLES"; sc.cycles.samples = 24; sc.cycles.use_denoising = True
tmp = tempfile.mkdtemp(); shot(os.path.join(tmp, "cadre.png"), 45, tuple((lo + hi) / 2), float(max(hi - lo)) * 1.6, res=640, el_deg=28)
sc.render.image_settings.file_format = "PNG"; sc.render.filepath = os.path.join(tmp, "f_")
bpy.ops.render.render(animation=True)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", os.path.join(tmp, "f_%04d.png"),
                "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", mp4], check=True)
print("ok", mp4)
