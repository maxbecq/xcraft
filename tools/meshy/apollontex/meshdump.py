import bpy, sys, numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE"); arm.data.pose_position = "REST"
body = bpy.data.objects["char1"]; bpy.context.view_layer.update()
me = bpy.data.meshes.new_from_object(body.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.transform(body.matrix_world)
me.calc_loop_triangles()
V = np.array([v.co[:] for v in me.vertices], np.float32); T = np.array([t.vertices[:] for t in me.loop_triangles], np.int32)
np.save(a[1] + "/V.npy", V); np.save(a[1] + "/T.npy", T); print("dump", V.shape, T.shape)
