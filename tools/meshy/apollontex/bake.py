# blender -b -P bake.py -- clips.glb outdir [px]: bakes, on the Meshy body's own UVs, at its rest pose: AO, world
# position, world normal, pointiness, the base colour resampled. Writes outdir/*.npy (H, W, C) float32, row 0 = v 0.
import bpy, sys, numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
src, out = a[0], a[1]; N = int(a[2]) if len(a) > 2 else 1024
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["char1"]
for o in list(bpy.data.objects):
    if o.type == "MESH" and o is not body: bpy.data.objects.remove(o)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
arm.data.pose_position = "REST"
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(body.evaluated_get(dg))
me.transform(body.matrix_world)
ob = bpy.data.objects.new("bake", me); bpy.context.scene.collection.objects.link(ob)
bpy.data.objects.remove(body); bpy.data.objects.remove(arm)
src_img = next(i for i in bpy.data.images if i.size[0])
sw, sh = src_img.size
base = np.array(src_img.pixels[:], np.float32).reshape(sh, sw, 4)[..., :3]
k = sw // N; np.save(f"{out}/base.npy", base.reshape(N, k, N, k, 3).mean((1, 3)))
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 64
sc.render.bake.margin = 6
mat = bpy.data.materials.new("m"); mat.use_nodes = True; me.materials.clear(); me.materials.append(mat)
nt = mat.node_tree; nt.nodes.clear()
outn = nt.nodes.new("ShaderNodeOutputMaterial"); em = nt.nodes.new("ShaderNodeEmission"); geo = nt.nodes.new("ShaderNodeNewGeometry")
nt.links.new(em.outputs[0], outn.inputs[0])
img = bpy.data.images.new("t", N, N, float_buffer=True); img.colorspace_settings.name = "Non-Color"
tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = img; nt.nodes.active = tn
bpy.context.view_layer.objects.active = ob; ob.select_set(True)
def bake(name, kind, sock=None):
    if sock is not None:
        for l in list(em.inputs[0].links): nt.links.remove(l)
        nt.links.new(sock, em.inputs[0])
    img.pixels[:] = np.zeros(N * N * 4, np.float32)
    bpy.ops.object.bake(type=kind, use_clear=False)
    px = np.array(img.pixels[:], np.float32).reshape(N, N, 4)
    np.save(f"{out}/{name}.npy", px[..., :3]); print("baked", name)
mask = bpy.data.images.new("m", N, N)  # which texels belong to a face: emission 1
bake("pos", "EMIT", geo.outputs["Position"])
bake("nrm", "EMIT", geo.outputs["Normal"])
bake("pointy", "EMIT", geo.outputs["Pointiness"])
one = nt.nodes.new("ShaderNodeValue"); one.outputs[0].default_value = 1.0
sc.render.bake.margin = 0
bake("cover", "EMIT", one.outputs[0])
sc.render.bake.margin = 6
bake("ao", "AO")
