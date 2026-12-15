"""Frigg v5 : le tirage Meshy 7.1 multi-images (face, 3/4, profil, dos ; texture meshy-7 4K ; 2 M faces) réduit pour le jeu,
avant frigg-corps.py. Soudé, le visage lissé (Meshy 7.1 le rend en pans plats ; 30 passes à 0.5, devant de la tête
seulement), puis réduit par zones : le corps à NB faces, la tête et les mains à NH (l'utilisateur 15/12 : « la main est
mal faite, ainsi que le visage »).
Usage : Blender -b --factory-startup -P frigg-reduire.py -- essai2-m71.glb essai2-m71-z.glb 50000 30000 30"""
import sys, bpy, numpy as np
src, dst, nb, nh = sys.argv[sys.argv.index("--")+1:][:4]; nb, nh = int(nb), int(nh)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o=[o for o in bpy.context.scene.objects if o.type=="MESH"][0]
bpy.context.view_layer.objects.active=o; o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode="OBJECT")
print("soudé",len(o.data.vertices),flush=True)
def zone():
    me=o.data; c=np.array([p.center[:] for p in me.polygons]); v=np.empty(len(me.vertices)*3); me.vertices.foreach_get("co",v); v=v.reshape(-1,3)
    z0,H=v[:,2].min(),np.ptp(v[:,2]); t=(c[:,2]-z0)/H; hw=np.abs(c[:,0]-np.median(v[:,0]))
    return (t>0.84)|((t>0.36)&(t<0.56)&(hw>0.12*H))
def dec(mask, target):
    me=o.data; me.polygons.foreach_set("select", mask)
    li=np.empty(len(me.loops),int); me.loops.foreach_get("vertex_index",li); ls=np.empty(len(me.polygons),int); me.polygons.foreach_get("loop_total",ls)
    vs=np.zeros(len(me.vertices),bool); vs[li[np.repeat(mask,ls)]]=True
    ev=np.empty(len(me.edges)*2,int); me.edges.foreach_get("vertices",ev); ev=ev.reshape(-1,2)
    me.vertices.foreach_set("select",vs); me.edges.foreach_set("select",vs[ev[:,0]]&vs[ev[:,1]]); me.update()
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.decimate(ratio=target/max(1,mask.sum())); bpy.ops.object.mode_set(mode="OBJECT")
# lissage du visage seul (devant de la tête) avant réduction : Meshy 7.1 le rend en pans plats
SM=int(sys.argv[sys.argv.index("--")+1:][4]) if len(sys.argv[sys.argv.index("--")+1:])>4 else 0
if SM:
    me=o.data; v=np.empty(len(me.vertices)*3); me.vertices.foreach_get("co",v); v=v.reshape(-1,3)
    z0,H=v[:,2].min(),np.ptp(v[:,2]); t=(v[:,2]-z0)/H; hd=v[t>0.84]
    yc=np.median(hd[:,1]); xc=np.median(hd[:,0])
    fm=(t>0.86)&(t<0.965)&(v[:,1]<yc-0.01*H)&(np.abs(v[:,0]-xc)<0.045*H)
    me.vertices.foreach_set("select",fm); me.polygons.foreach_set("select",np.zeros(len(me.polygons),bool)); me.edges.foreach_set("select",np.zeros(len(me.edges),bool)); me.update()
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_mode(type="VERT")
    bpy.ops.mesh.vertices_smooth(factor=0.5, repeat=SM); bpy.ops.object.mode_set(mode="OBJECT")
    print("lissés",fm.sum(),flush=True)
k=zone(); print("avant tête+mains",k.sum(),"corps",(~k).sum(),flush=True)
dec(~k, nb); k=zone(); print("milieu",len(o.data.polygons),"tête+mains",k.sum(),flush=True); dec(k, nh); k=zone()
print("après",len(o.data.polygons),"tête+mains",k.sum(),flush=True)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=95)
