"""Bakes, per texel of the Branche's trunk-and-roots part, its position, normal and occlusion: the maps racines_peinture.py paints from.
  Blender -b --factory-startup -P racines_bake.py -- <decoded.glb> <out.npz>      (decoded: tools/blender/glb2blend-decode.mjs)"""
import bpy, sys, numpy as np
glb,out=sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.device='CPU'
sc.world=bpy.data.worlds.new('w'); sc.world.light_settings.distance=0.3
o=bpy.data.objects['branche']
bpy.context.view_layer.objects.active=o; o.select_set(True)
nt=o.material_slots[0].material.node_tree
N=2*next(n.image for n in nt.nodes if n.type=='TEX_IMAGE' and 'diffuse' in n.image.name).size[0]  # twice the texture: the painting is done finer, then brought down, so its thin lines come out smooth
tex=nt.nodes.new('ShaderNodeTexImage'); nt.nodes.active=tex
em=nt.nodes.new('ShaderNodeEmission'); geo=nt.nodes.new('ShaderNodeNewGeometry')
outn=next(n for n in nt.nodes if n.type=='OUTPUT_MATERIAL'); surf=outn.inputs['Surface'].links[0].from_socket
res={}
def bake(name,kind,samples,init,src=None):
    im=bpy.data.images.new(name,N,N,alpha=False,float_buffer=True); im.colorspace_settings.name='Non-Color'
    im.pixels.foreach_set(np.tile(np.array(init+[1],dtype=np.float32),N*N)); tex.image=im
    if src: nt.links.new(geo.outputs[src],em.inputs['Color']); nt.links.new(em.outputs[0],outn.inputs['Surface'])
    else: nt.links.new(surf,outn.inputs['Surface'])
    sc.cycles.samples=samples
    bpy.ops.object.bake(type=kind,margin=0,use_clear=False)
    a=np.empty(N*N*4,dtype=np.float32); im.pixels.foreach_get(a); res[name]=a.reshape(N,N,4)[::-1,:,:3].copy()  # row 0 = top, as PIL
bake('all','EMIT',1,[-100.,-100.,-100.],'Position')  # every texel the model uses, arms and cloth included
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5)  # the glb splits vertices at UV seams
bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
main=max((p for p in bpy.data.objects if p.type=='MESH' and p.name!='leaves'),key=lambda p:len(p.data.vertices))
for p in bpy.data.objects: p.hide_render = p is not main; p.select_set(p is main)  # the arms move: no shadow of theirs painted on the roots
bpy.context.view_layer.objects.active=main
bake('pos','EMIT',1,[-100.,-100.,-100.],'Position')
bake('nrm','EMIT',1,[0.,0.,0.],'Normal')
bake('ao','AO',128,[1.,1.,1.])
np.savez_compressed(out,used=res['all'][...,0]>-50,pos=res['pos'],nrm=res['nrm'],ao=res['ao'][...,0])
v=res['pos'][...,0]>-50
print('texels: model',int((res['all'][...,0]>-50).sum()),'trunk and roots',int(v.sum()),'below z 0.6',int((v&(res['pos'][...,2]<0.6)).sum()),'ao mean',float(res['ao'][v,0].mean()))
