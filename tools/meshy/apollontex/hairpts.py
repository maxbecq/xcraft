import bpy, sys, numpy as np
a=sys.argv[sys.argv.index("--")+1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
arm = next(o for o in bpy.data.objects if o.type=="ARMATURE"); arm.data.pose_position="REST"; bpy.context.view_layer.update()
im=bpy.data.images.load(a[1]); w,h=im.size; px=np.array(im.pixels[:],np.float32).reshape(h,w,4)
o=bpy.data.objects["char1"]; me=o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
uv=me.uv_layers.active.data
V=np.array([o.matrix_world@v.co for v in me.vertices]); N=np.array([(o.matrix_world.to_3x3()@v.normal).normalized() for v in me.vertices])
col=np.zeros((len(V),3)); cnt=np.zeros(len(V))
for l in me.loops:
    u,v=uv[l.index].uv; col[l.vertex_index]+=px[int(np.clip(v,0,0.999)*h),int(np.clip(u,0,0.999)*w),:3]; cnt[l.vertex_index]+=1
col/=np.maximum(cnt,1)[:,None]
r,g,b=col.T
gold=(b<0.5*r)&(g>0.45*r)&(r>0.35)
H=np.array([0.057,0.031,1.70])  # head centre (blender)
d=V-H; rad=np.linalg.norm(d[:,:2],axis=1)
face=(d[:,1]<-0.04)&(V[:,2]<1.80)&(abs(d[:,0])<0.07)
sel=gold&(V[:,2]>1.60)&(rad<0.16)&~face
P=V[sel]; Nn=N[sel]; print("hair verts",sel.sum())
rng=np.random.default_rng(1); K=int(a[2]); C=P[rng.choice(len(P),K,replace=False)]
for _ in range(30):
    lab=((P[:,None]-C[None])**2).sum(-1).argmin(1)
    C=np.array([P[lab==k].mean(0) if (lab==k).any() else C[k] for k in range(K)])
out=[]
for k in range(K):
    m=lab==k; n=Nn[m].mean(0); n/=np.linalg.norm(n)+1e-9
    rr=np.sqrt(((P[m]-C[k])**2).sum(-1)).mean()
    c=C[k]; out.append([round(c[0],3),round(c[2],3),round(-c[1],3),round(n[0],2),round(n[2],2),round(-n[1],2),round(rr,3)])
print("CLUMPS",out)
