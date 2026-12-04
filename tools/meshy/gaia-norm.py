"""Gaïa F (Meshy t2.5, from the OpenAI board after E2d) for the game: one mesh, H high, feet at 0, centred; the grey studio background that bled into the hem repainted as root brown. Usage: Blender -b --factory-startup -P gaia-norm.py -- in.glb out.glb H"""
import sys, bpy
src, dst, H, *rest = sys.argv[sys.argv.index("--")+1:]; H=float(H)
# Optional final height: the robe below the hips squashed to it, bust and head kept (the user, 03/12: "sur des échasses").
T = float(rest[0]) if rest else H
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
ms=[o for o in bpy.context.scene.objects if o.type=="MESH"]
for o in ms: o.select_set(True)
bpy.context.view_layer.objects.active=ms[0]
if len(ms)>1: bpy.ops.object.join()
o=bpy.context.view_layer.objects.active; o.parent=None
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
vs=o.data.vertices; xs=[v.co.x for v in vs]; ys=[v.co.y for v in vs]; zs=[v.co.z for v in vs]
s=H/(max(zs)-min(zs)); cx,cy,z0=(max(xs)+min(xs))/2,(max(ys)+min(ys))/2,min(zs)
for v in vs: v.co.x=(v.co.x-cx)*s; v.co.y=(v.co.y-cy)*s; v.co.z=(v.co.z-z0)*s
# Squash: factor a under z1, easing to 1 at z2, untouched above; a so that H maps to T.
z1, z2 = 0.43*H, 0.61*H
a = (T - (H - z2) - 0.5*(z2 - z1)) / (z1 + 0.5*(z2 - z1))
def warp(z):
    if z < z1: return a*z
    if z < z2: return a*z + (1-a)*(z-z1)**2/(2*(z2-z1))
    return warp(z2 - 1e-9) + (z - z2)
if T != H:
    for v in vs: v.co.z = warp(v.co.z)
    print('squash', round(a, 4), 'shoulder 3.4 ->', round(warp(3.4*H/4.6), 3), 'hands 2.3 ->', round(warp(2.3*H/4.6), 3), 'hip 1.5 ->', round(warp(1.5*H/4.6), 3))
for img in bpy.data.images:
    if img.size[0]>1024: img.scale(1024,1024)
    import numpy as np
    px=np.array(img.pixels[:],dtype=np.float32).reshape(-1,4); r,g,b=px[:,0],px[:,1],px[:,2]
    mx=np.maximum(np.maximum(r,g),b); mn=np.minimum(np.minimum(r,g),b)
    # the grey studio background bled into the hem's roots: a dark root brown, its shading kept
    grey=(mx-mn<0.08)&(mx>0.12)
    k=mx[grey]; px[grey,0],px[grey,1],px[grey,2]=0.55*k,0.38*k,0.22*k
    print('grey texels',int(grey.sum()))
    # The robe's own leaves darkened: under the branches and leaf clumps (render/leaves.ts gaiaFoliage) its gaps read as depth.
    green=(g>r*1.08)&(g>b*1.15)
    px[green,:3]*=0.7
    print('green texels',int(green.sum()))
    img.pixels=px.ravel().tolist(); img.pack()
for m in bpy.data.materials: m.name="meshy"
print("faces",len(o.data.polygons),"width",(max(xs)-min(xs))*s,"depth",(max(ys)-min(ys))*s)
bpy.ops.export_scene.gltf(filepath=dst,export_format="GLB",export_image_format="JPEG",export_jpeg_quality=85,export_apply=True)
