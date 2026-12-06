import numpy as np, bpy, math
def load_img(path):
    im=bpy.data.images.load(path); w,h=im.size
    a=np.array(im.pixels[:],dtype=np.float32).reshape(h,w,4)[::-1]  # top row first
    bpy.data.images.remove(im); return a
def save_img(a,path):
    h,w=a.shape[:2]; im=bpy.data.images.new('o',w,h,alpha=True)
    if a.shape[2]==3: a=np.concatenate([a,np.ones((h,w,1),np.float32)],2)
    im.pixels.foreach_set(np.ascontiguousarray(a[::-1]).ravel()); im.filepath_raw=path
    im.file_format='PNG' if path.endswith('png') else 'JPEG'; im.save(); bpy.data.images.remove(im)
def cam_axes(az,el):
    a,e=math.radians(az),math.radians(el)
    d=np.array([math.cos(a)*math.cos(e),math.sin(a)*math.cos(e),math.sin(e)])  # toward camera
    r=np.cross(np.array([0,0,1.]),d); r/=np.linalg.norm(r)
    u=np.cross(d,r); return d,r,u
def project(V,az,el):
    d,r,u=cam_axes(az,el); return np.stack([V@r,-(V@u)],1), V@d   # x right, y down; depth toward cam
def raster(P,T,W,H,depth=None,attrs=None):
    """fill triangles; returns mask, zbuf (max depth = closest), tri id"""
    zb=np.full((H,W),-1e9,np.float32); tid=np.full((H,W),-1,np.int32)
    for i,(a,b,c) in enumerate(T):
        pa,pb,pc=P[a],P[b],P[c]
        x0=int(max(0,np.floor(min(pa[0],pb[0],pc[0])))); x1=int(min(W-1,np.ceil(max(pa[0],pb[0],pc[0]))))
        y0=int(max(0,np.floor(min(pa[1],pb[1],pc[1])))); y1=int(min(H-1,np.ceil(max(pa[1],pb[1],pc[1]))))
        if x1<x0 or y1<y0: continue
        xs,ys=np.meshgrid(np.arange(x0,x1+1)+0.5,np.arange(y0,y1+1)+0.5)
        den=(pb[1]-pc[1])*(pa[0]-pc[0])+(pc[0]-pb[0])*(pa[1]-pc[1])
        if abs(den)<1e-12: continue
        l0=((pb[1]-pc[1])*(xs-pc[0])+(pc[0]-pb[0])*(ys-pc[1]))/den
        l1=((pc[1]-pa[1])*(xs-pc[0])+(pa[0]-pc[0])*(ys-pc[1]))/den
        l2=1-l0-l1; m=(l0>=-1e-4)&(l1>=-1e-4)&(l2>=-1e-4)
        if not m.any(): continue
        z=l0*depth[a]+l1*depth[b]+l2*depth[c] if depth is not None else np.zeros_like(l0)
        sub=zb[y0:y1+1,x0:x1+1]; st=tid[y0:y1+1,x0:x1+1]; w=m&(z>sub)
        sub[w]=z[w]; st[w]=i
    return tid>=0, zb, tid
def mask2d(img):
    rgb=img[...,:3]; h,w=rgb.shape[:2]
    border=np.concatenate([rgb[:8].reshape(-1,3),rgb[-8:].reshape(-1,3),rgb[:,:8].reshape(-1,3),rgb[:,-8:].reshape(-1,3)])
    bg=np.median(border,0); dist=np.abs(rgb-bg).sum(2)
    mx=rgb.max(2); mn=rgb.min(2); sat=(mx-mn)/(mx+1e-6)
    return (dist>0.10)&((sat>0.14)|(mx>bg.max()+0.08)), bg

def raster_b(P,T,W,H,depth):
    """z-buffered fill with barycentrics; returns tid, b0, b1, zbuf"""
    zb=np.full((H,W),-1e9,np.float32); tid=np.full((H,W),-1,np.int32)
    B0=np.zeros((H,W),np.float32); B1=np.zeros((H,W),np.float32)
    for i,(a,b,c) in enumerate(T):
        pa,pb,pc=P[a],P[b],P[c]
        x0=int(max(0,np.floor(min(pa[0],pb[0],pc[0])))); x1=int(min(W-1,np.ceil(max(pa[0],pb[0],pc[0]))))
        y0=int(max(0,np.floor(min(pa[1],pb[1],pc[1])))); y1=int(min(H-1,np.ceil(max(pa[1],pb[1],pc[1]))))
        if x1<x0 or y1<y0: continue
        xs,ys=np.meshgrid(np.arange(x0,x1+1)+0.5,np.arange(y0,y1+1)+0.5)
        den=(pb[1]-pc[1])*(pa[0]-pc[0])+(pc[0]-pb[0])*(pa[1]-pc[1])
        if abs(den)<1e-12: continue
        l0=((pb[1]-pc[1])*(xs-pc[0])+(pc[0]-pb[0])*(ys-pc[1]))/den
        l1=((pc[1]-pa[1])*(xs-pc[0])+(pa[0]-pc[0])*(ys-pc[1]))/den
        l2=1-l0-l1; m=(l0>=-1e-3)&(l1>=-1e-3)&(l2>=-1e-3)
        if not m.any(): continue
        z=l0*depth[a]+l1*depth[b]+l2*depth[c]
        sl=(slice(y0,y1+1),slice(x0,x1+1)); w=m&(z>zb[sl])
        zb[sl][w]=z[w]; tid[sl][w]=i; B0[sl][w]=l0[w]; B1[sl][w]=l1[w]
    return tid,B0,B1,zb
def blur(a,r):
    """approx gaussian: 3 box passes, radius r px, on HxW or HxWxC"""
    r=max(1,int(r))
    for _ in range(3):
        for ax in (0,1):
            c=np.cumsum(np.pad(a,[(r+1,r) if i==ax else (0,0) for i in range(a.ndim)],mode='edge'),axis=ax)
            n=a.shape[ax]
            a=(np.take(c,np.arange(2*r+1,2*r+1+n),axis=ax)-np.take(c,np.arange(0,n),axis=ax))/(2*r+1)
    return a
def lum(rgb): return rgb[...,0]*0.3+rgb[...,1]*0.59+rgb[...,2]*0.11
def classes(rgb):
    """0 ground,1 rock,2 grass,3 gold,4 banner"""
    r,g,b=rgb[...,0],rgb[...,1],rgb[...,2]; mx=rgb.max(-1); mn=rgb.min(-1); sat=(mx-mn)/(mx+1e-6); L=lum(rgb)
    c=np.zeros(r.shape,np.int8)
    c[(L>0.55)&(sat<0.38)]=1
    c[(g>r*0.92)&(g>b*1.25)&(g>0.15)]=2
    c[(r>0.45)&(g>0.3)&(b<0.55*g)&(sat>0.5)]=3
    c[(r>0.35)&(r>1.9*g)&(r>1.9*b)]=4
    return c
