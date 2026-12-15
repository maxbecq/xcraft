"""Hadès v16: the junction between the v11 cuff and the common fist softened (user 15/12: « adoucir un peu cette
jonction ? Eviter les piques. Reprendre la couleur de la main. »): the fist's ragged wrist edge (the mould's cut, with
spikes) is smoothed, welded across UV seams: the rim along its own outline, a few rows of vertices round it fading out.
The cuff, wrist and plug (material 'brassard') take the hand's colour, sampled on the fist's own UVs.
Usage: Blender -b --factory-startup -P hadespoing-adoucir.py -- in.glb out.glb [rows] [passes]"""
import bpy,sys,numpy as np
from collections import Counter,defaultdict
a=sys.argv[sys.argv.index('--')+1:]; src,dst=a[0],a[1]
RINGS=int(a[2]) if len(a)>2 else 4; PASSES=int(a[3]) if len(a)>3 else 10
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
o=bpy.data.objects['corps']; me=o.data; assert np.allclose(np.array(o.matrix_world),np.eye(4))
names=[m.name for m in me.materials]; BI=names.index('brassard'); PI=names.index('poing')
V=np.array([v.co[:] for v in me.vertices])
isp=np.zeros(len(V),bool)
for p in me.polygons:
    if p.material_index==PI: isp[list(p.vertices)]=True
# the v11 cuff's frame (hadespoing-brassard.py made it on the forearm axis; measured on the v11 glb)
c=np.array([-0.6111,-0.3837,1.8265]); ax=np.array([0,-0.9928,0.1198]); end=0.035
# weld the fist across the mould's UV seams: its only open edges left are the wrist hole
key=np.round(V*1e5).astype(np.int64); _,grp,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel()
G=V[grp].copy(); ng=len(G)
fe=Counter(); nb=defaultdict(set)
for p in me.polygons:
    if p.material_index!=PI: continue
    g=[int(inv[v]) for v in p.vertices]
    for i in range(len(g)):
        u,v=g[i],g[(i+1)%len(g)]
        if u!=v: fe[(min(u,v),max(u,v))]+=1; nb[u].add(v); nb[v].add(u)
bnd=defaultdict(set)
for (u,v),k in fe.items():
    if k==1: bnd[u].add(v); bnd[v].add(u)
tg=(G-c)@ax-end
rim={u for u in bnd if tg[u]<0.15}   # the wrist end only
print('wrist rim vertices',len(rim),'open vertices in all',len(bnd))
row={u:0 for u in rim}; front=set(rim)
for k in range(1,RINGS+1):
    front={v for u in front for v in nb[u] if v not in row}
    for v in front: row[v]=k
for it in range(PASSES):
    NG=G.copy()
    for u,k in row.items():
        ns=list(bnd[u] & rim) if u in rim else list(nb[u])   # the rim follows its own outline, the rest its neighbours
        if ns: NG[u]=G[u]+0.5*(1.0-k/(RINGS+1))*(G[ns].mean(0)-G[u])
    G=NG
new=np.where(isp[:,None],G[inv],V)
mv=np.linalg.norm(new-V,axis=1); print('fist edge smoothed: vertices moved >1 mm',int((mv>0.001).sum()),'max',round(float(mv.max()),4))
me.vertices.foreach_set('co',new.ravel()); me.update()
# the hand's colour, sampled where the fist's faces map on its texture
pm=me.materials[PI]; img=next(n for n in pm.node_tree.nodes if n.type=='TEX_IMAGE').image
w,h=img.size; px=np.array(img.pixels[:]).reshape(h,w,4)
uv=me.uv_layers.active.data; S_=[]
for p in me.polygons:
    if p.material_index==PI:
        for li in p.loop_indices:
            x,y=uv[li].uv; S_.append(px[int(np.clip(y%1*h,0,h-1)),int(np.clip(x%1*w,0,w-1)),:3])
srgb=np.median(np.array(S_),0); lin=np.where(srgb<=0.04045,srgb/12.92,((srgb+0.055)/1.055)**2.4)
print('hand colour sRGB',srgb.round(3),'linear',lin.round(4))
bm_=me.materials[BI]; b=next(n for n in bm_.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
pb=next(n for n in pm.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
b.inputs['Base Color'].default_value=(*lin,1); b.inputs['Roughness'].default_value=pb.inputs['Roughness'].default_value; b.inputs['Metallic'].default_value=pb.inputs['Metallic'].default_value
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=dst,export_format='GLB',export_image_format='JPEG',export_jpeg_quality=90,export_apply=True,export_attributes=True)
print('->',dst)
