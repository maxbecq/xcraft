"""The Fontaine du Nil « Mare aux papyrus » (piste D, the user, 05/12), rebuilt in Blender to the dry board
(xcraft-revues/dieux/batiments/fontaine-nil/brut/v2-roche-*.png): Rodin Low Poly's spout rock (rodin/fontaine-D-roche-rodin-2.glb)
kept for its spout, gold ring and banner; behind it oblique strata; round the basin nine flat slabs placed from the
board's face view; a ragged ground with grass and gravel; ivory-sand stone with fine scales and gold veins (textures/
from Codex); then the pool's water, the spout's stream and six tall papyrus with star umbels (fon/extras.py), which the game animates
(unitfx.ts fontaineFx). Renders with the cameras fitted to the board (cams.json) for the side-by-side checks.
Usage: blender -b -P fon/fontaine.py -- <this folder> <the review folder> <out prefix> [game=<raw glb>] [key=value ...]
then tools/meshy/teamred.py, SIZE=1024 tools/meshy/compress.sh, tools/meshy/alphamask.py <glb> fontaine_papyrus fontaine_touffe.
"""
import sys; A=sys.argv[sys.argv.index('--')+1:]; sys.path.insert(0,A[0]+'/fon')
from fonlib import *; import numpy as np, json, bpy, bmesh, math, mathutils, random, time
from mathutils import noise, Vector, Matrix
SP,ROOT,OUT=A[0],A[1],A[2]
CFG=dict(seed=5,tr=0.81,tg=0.66,tb=0.46,rk=2.6,ek=1.4,rs=0.16,es=0.22,vein=1.0,ntuft=22,tmin=0.11,tmax=0.17,npeb=9,ss=1.0,kx=0.34,ky=0.60,vw=0.22,vf=34,grav=26,ro=0.88,ntuft2=56,cell=0.045,crev=0.25,fdy=0.16,px=-0.68,py=0.32,nstem=6,lift=0.07)
for kv in A[3:]:
    k,v=kv.split('=',1)
    if k!='game': CFG[k]=type(CFG[k])(v)
random.seed(CFG['seed']); t0=time.time()
def log(*a): print('LOG',round(time.time()-t0,1),*a,flush=True)
TARGET=np.array([CFG['tr'],CFG['tg'],CFG['tb']],np.float32)
# ---------------- rock (Rodin, spout + banner) ----------------
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=f'{ROOT}/rodin/fontaine-D-roche-rodin-2.glb')
ro=[x for x in bpy.context.scene.objects if x.type=='MESH'][0]
bpy.context.view_layer.objects.active=ro; ro.select_set(True)
if ro.parent: mw=ro.matrix_world.copy(); ro.parent=None; ro.matrix_world=mw
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
for x in list(bpy.context.scene.objects):
    if x!=ro: bpy.data.objects.remove(x)
ro.name='fontaine_roche'
bm=bmesh.new(); bm.from_mesh(ro.data); ZMIN=min(v.co.z for v in bm.verts)
KX,KY=CFG['kx'],CFG['ky']
def keep(f):
    c=f.calc_center_median()
    if c.z<ZMIN+0.02: return False
    if c.y>0.0 and abs(c.x)<0.17 and c.z>ZMIN+0.25 and c.y<0.45: return True   # spout
    return abs(c.x)<KX and c.y<KY and (c.x/0.46)**2+((c.y-0.62)/0.48)**2<1
bmesh.ops.delete(bm,geom=[f for f in bm.faces if not keep(f)],context='FACES')
bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
for v in bm.verts:
    if v.co.z<ZMIN+0.07: v.co.z=ZMIN-0.01
for f in bm.faces: f.smooth=False
BACK=[v.co.copy() for v in bm.verts if v.co.y>0.42 and v.co.z>ZMIN+0.03]
bm.to_mesh(ro.data); bm.free()
G=ZMIN+0.018   # ground level
rmat=ro.data.materials[0]; rtex=[n for n in rmat.node_tree.nodes if n.type=='TEX_IMAGE'][0]
TW,TH=rtex.image.size; RT=np.array(rtex.image.pixels[:],np.float32).reshape(TH,TW,4)[...,:3]
log('rock faces',len(ro.data.polygons))
# ---------------- new mesh: ground + blocks + pebbles ----------------
nb=bmesh.new(); KIND=nb.faces.layers.int.new('kind')   # 0 ground, 1 block
CX,CY,RX,RY=0.0,-0.07,0.57,0.40
def hull(points,kind,smooth=False):
    vs=[nb.verts.new(p) for p in points]
    r=bmesh.ops.convex_hull(nb,input=vs)
    loose=list({v for v in vs if v.is_valid and not v.link_faces})
    if loose: bmesh.ops.delete(nb,geom=loose,context='VERTS')
    fs=[g for g in r['geom'] if isinstance(g,bmesh.types.BMFace)]
    for f in fs: f[KIND]=kind; f.smooth=smooth
    return fs
def slab(cx,cy,z0,L,W,H,yaw,tilt=0.0,jit=0.16,extra=9,npts=26):
    """chunky faceted boulder: hull of points on a rounded box, jittered"""
    pts=[]; e=random.uniform(2.6,4.0)
    for _ in range(npts):
        u=Vector((random.gauss(0,1),random.gauss(0,1),random.gauss(0,1))).normalized()
        sgn=lambda q: math.copysign(abs(q)**(2/e),q)
        p=Vector((sgn(u.x)*L/2,sgn(u.y)*W/2,(sgn(u.z)*0.5+0.5)*H))
        p*=1+random.uniform(-jit,jit)*0.6
        pts.append(p)
    # a flat-ish sloping top: clip z of upper points to a tilted plane
    a,b=random.uniform(-0.25,0.25),random.uniform(-0.25,0.25)
    for p in pts:
        lim=H*(0.92+a*p.x/L+b*p.y/W)
        if p.z>lim: p.z=lim+(p.z-lim)*0.25
        if p.z<0: p.z=0
    R=Matrix.Rotation(yaw,3,'Z')@Matrix.Rotation(tilt,3,'Y')
    return hull([R@p+Vector((cx,cy,z0)) for p in pts],1)
def dalle(x,y,L,W,H,yaw,layers=2,tilt=0.0,z=None):
    """flat stratified slab: 1-3 stacked soft hulls, each a bit smaller and shifted"""
    z=G-0.03 if z is None else z; hs=[1.0] if layers==1 else [0.72,0.28] if layers==2 else [0.45,0.32,0.23]
    l,w=L,W; yaw=math.radians(yaw)
    for i,f in enumerate(hs):
        h=H*f+(0.03 if i==0 else 0.0)
        soft(x,y,z,l,w,h+0.01,yaw+random.uniform(-0.08,0.08),tilt)
        z+=h-0.006; dx,dy=random.uniform(-0.04,0.04)*L,random.uniform(-0.05,0.05)*W
        x+=dx; y+=dy; l*=random.uniform(0.82,0.94); w*=random.uniform(0.80,0.92)
def soft(cx,cy,z0,L,W,H,yaw,tilt=0.0,npts=34):
    pts=[]
    for _ in range(npts):
        u=Vector((random.gauss(0,1),random.gauss(0,1),random.gauss(0,0.6))).normalized()
        e=2.4; sg=lambda q: math.copysign(abs(q)**(2/e),q)
        p=Vector((sg(u.x)*L/2,sg(u.y)*W/2,(sg(u.z)*0.5+0.5)*H)); p.x*=1+random.uniform(-0.05,0.05); pts.append(p)
    a,b=random.uniform(-0.3,0.3),random.uniform(-0.2,0.2)
    for p in pts:
        lim=H*(0.9+a*p.x/L+b*p.y/W)
        if p.z>lim: p.z=lim+(p.z-lim)*0.2
        p.z=max(0,p.z)
    Rm=Matrix.Rotation(yaw,3,'Z')@Matrix.Rotation(tilt,3,'X')
    return hull([Rm@p+Vector((cx,cy,z0)) for p in pts],1)
def block(theta,dist,L,W,H,layers=2,face=True,dx=0,dy=0,lean=0.0):
    t=math.radians(theta)
    x=CX+(RX+dist)*math.cos(t)+dx; y=CY+(RY+dist)*math.sin(t)+dy
    yaw=t+math.pi/2+random.uniform(-0.25,0.25)
    z=G-0.03; h_each=[H*w for w in ([1.0] if layers==1 else [0.58,0.42] if layers==2 else [0.42,0.33,0.25])]
    l,w=L,W
    for i,h in enumerate(h_each):
        ox,oy=random.uniform(-0.03,0.03),random.uniform(-0.03,0.03)
        slab(x+ox,y+oy,z,l,w,h+0.012+(0.03 if i==0 else 0),yaw+random.uniform(-0.12,0.12),tilt=lean+random.uniform(-0.06,0.06))
        z+=h+(0.03 if i==0 else 0)-0.004; l*=random.uniform(0.78,0.92); w*=random.uniform(0.8,0.95)
# rock mass: oblique strata stacked behind the kept Rodin front (planche: layers rising to the back-right)
st=random.getstate(); random.seed(CFG['seed']+11)
ROCK=[ # x, y, L, W, H, yaw, layers, tilt, z-offset: few thick oblique strata, overlapping
 (0.02,0.76,0.94,0.54,0.30,10,1,0.0,0.0),
 (0.07,0.80,0.74,0.46,0.30,16,1,0.22,0.16),
 (0.12,0.84,0.50,0.36,0.26,22,1,0.32,0.32),
 (0.42,0.50,0.32,0.27,0.24,70,1,0.10,0.0),
 (-0.38,0.56,0.32,0.26,0.22,-60,1,0.10,0.0),(-0.31,0.66,0.26,0.22,0.20,-50,1,0.18,0.14),
]
for (x,y,L,W,H,yw,n,tl,zo) in ROCK: dalle(x,y,L,W,H,yw,n,tl,z=G-0.03+zo)
random.setstate(st)
# ring of slabs, read off the planche face view (unprojected on the ground)
LAYOUT=[ # x, y, L, W, H, yaw, layers
 (-0.08,-0.58,0.62,0.30,0.20,2,2),
 (0.29,-0.46,0.13,0.10,0.07,30,1),
 (0.62,-0.12,0.40,0.24,0.24,84,2),
 (0.62,-0.36,0.12,0.10,0.07,10,1),
 (0.58,0.44,0.34,0.24,0.18,40,2),
 (-0.64,-0.12,0.40,0.23,0.26,96,2),
 (-0.55,-0.34,0.11,0.09,0.06,-20,1),
 (-0.78,0.22,0.28,0.18,0.16,70,1),
 (-0.58,0.42,0.40,0.24,0.22,25,2),
]
for (x,y,L,W,H,yw,n) in LAYOUT: dalle(x,y,L,W,H,yw,n)
nblk=len(nb.faces)
# pebbles
placed=0; tries=0
while placed<CFG['npeb']+CFG['grav'] and tries<900:
    tries+=1; t=random.uniform(0,2*math.pi); d=random.uniform(0.10,0.34)
    x=CX+(RX+d)*math.cos(t); y=CY+(RY+d)*math.sin(t)
    if (x/0.52)**2+((y-0.60)/0.40)**2<1.1: continue
    s=random.uniform(0.03,0.06) if placed<CFG['npeb'] else random.uniform(0.012,0.022)
    slab(x,y,G-0.01,s*random.uniform(1,1.6),s,s*random.uniform(0.5,0.8),random.uniform(0,6.3),jit=0.3,npts=12 if s>0.025 else 7); placed+=1
log('blocks faces',nblk,'pebbles',placed,'total',len(nb.faces))
# ground
NS=72; rings=[0.0,0.45,0.8,1.0,1.2,1.45,1.75,2.0]
ctr=nb.verts.new((CX,CY,G-0.016)); ringv=[]
for k,s in enumerate(rings[1:]):
    row=[]
    for i in range(NS):
        t=2*math.pi*i/NS; c,sn=math.cos(t),math.sin(t)
        if s<=1.0:
            x=CX+RX*s*c; y=CY+RY*s*sn; z=G-0.016+0.012*s
        else:
            RO=CFG['ro']; ox,oy=RO*c,RO*0.92*sn+0.06
            n_=1+0.10*noise.noise(Vector((c*2.3,sn*2.3,0.7)))+0.06*noise.noise(Vector((c*7,sn*7,1.9)))*(s>1.9)
            f=(s-1)/1.0; bx=CX+RX*c; by=CY+RY*sn
            x=bx+(ox*n_-bx)*f; y=by+(oy*n_-by)*f
            z=G-0.004+0.004*math.sin(f*math.pi)-0.016*f**3
        row.append(nb.verts.new((x,y,z)))
    ringv.append(row)
for i in range(NS):
    f=nb.faces.new((ctr,ringv[0][i],ringv[0][(i+1)%NS])); f[KIND]=0
for r in range(len(ringv)-1):
    for i in range(NS):
        f=nb.faces.new((ringv[r][i],ringv[r+1][i],ringv[r+1][(i+1)%NS],ringv[r][(i+1)%NS])); f[KIND]=0
for f in nb.faces:
    if f[KIND]==0: f.smooth=True
bmesh.ops.recalc_face_normals(nb,faces=list(nb.faces))
me=bpy.data.meshes.new('anneau'); nb.to_mesh(me); nb.free()
an=bpy.data.objects.new('fontaine_anneau',me); bpy.context.scene.collection.objects.link(an)
# UVs: smart project
bpy.ops.object.select_all(action='DESELECT'); an.select_set(True); bpy.context.view_layer.objects.active=an
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=0.004)
bpy.ops.object.mode_set(mode='OBJECT')
log('anneau faces',len(me.polygons))
# ---------------- texture helpers ----------------
def uv_raster(me_,S_,use=None):
    me_.calc_loop_triangles()
    Vv=np.array([v.co[:] for v in me_.vertices]); Tt=np.array([t.vertices[:] for t in me_.loop_triangles])
    TLl=np.array([t.loops[:] for t in me_.loop_triangles]); TPp=np.array([t.polygon_index for t in me_.loop_triangles])
    UVv=np.array([l.uv[:] for l in me_.uv_layers.active.data]); FNn=np.array([me_.polygons[p].normal[:] for p in TPp])
    Puv=UVv[TLl]*S_; tid=np.full((S_,S_),-1,np.int32); B0=np.zeros((S_,S_),np.float32); B1=np.zeros((S_,S_),np.float32)
    for i in range(len(Tt)):
        if use is not None and not use[i]: continue
        pa,pb,pc=Puv[i]
        x0=int(max(0,np.floor(min(pa[0],pb[0],pc[0])-1))); x1=int(min(S_-1,np.ceil(max(pa[0],pb[0],pc[0])+1)))
        y0=int(max(0,np.floor(min(pa[1],pb[1],pc[1])-1))); y1=int(min(S_-1,np.ceil(max(pa[1],pb[1],pc[1])+1)))
        if x1<x0 or y1<y0: continue
        xs_,ys_=np.meshgrid(np.arange(x0,x1+1)+0.5,np.arange(y0,y1+1)+0.5)
        den=(pb[1]-pc[1])*(pa[0]-pc[0])+(pc[0]-pb[0])*(pa[1]-pc[1])
        if abs(den)<1e-12: continue
        l0=((pb[1]-pc[1])*(xs_-pc[0])+(pc[0]-pb[0])*(ys_-pc[1]))/den
        l1=((pc[1]-pa[1])*(xs_-pc[0])+(pa[0]-pc[0])*(ys_-pc[1]))/den
        l2=1-l0-l1; mk=(l0>=-0.03)&(l1>=-0.03)&(l2>=-0.03)
        sl=(slice(y0,y1+1),slice(x0,x1+1)); w=mk&(tid[sl]<0)
        tid[sl][w]=i; B0[sl][w]=l0[w]; B1[sl][w]=l1[w]
    cov=tid>=0; ti=tid[cov]; b0=B0[cov]; b1=B1[cov]; b2=1-b0-b1
    pos=Vv[Tt[ti,0]]*b0[:,None]+Vv[Tt[ti,1]]*b1[:,None]+Vv[Tt[ti,2]]*b2[:,None]
    return cov,ti,TPp,pos,FNn[ti]
def tile(path,scale,pos,nrm):
    t=load_img(path)[...,:3][::-1]; th,tw=t.shape[:2]
    def samp(a,b):
        def mir(q): q=np.abs(q/scale)%2; return np.where(q>1,2-q,q)
        return t[np.clip((mir(b)*(th-1)).astype(int),0,th-1),np.clip((mir(a)*(tw-1)).astype(int),0,tw-1)]
    wn=np.abs(nrm)**4; wn/=wn.sum(1,keepdims=True); wn=wn[...,None]
    return samp(pos[:,1],pos[:,2])*wn[:,0]+samp(pos[:,0],pos[:,2])*wn[:,1]+samp(pos[:,0],pos[:,1])*wn[:,2], t.reshape(-1,3).mean(0)
def scales(pos):
    """F2-F1 of a jittered 3D grid: ~0 on a cell border (a crevice), plus a per-cell brightness"""
    q=pos/CFG['cell']; b=np.floor(q).astype(np.int64); f1=np.full(len(q),9.0); f2=np.full(len(q),9.0); idv=np.zeros(len(q))
    for dx in (-1,0,1):
        for dy in (-1,0,1):
            for dz in (-1,0,1):
                c=b+np.array([dx,dy,dz]); h=(c[:,0]*73856093)^(c[:,1]*19349663)^(c[:,2]*83492791)
                j=np.stack([(h>>s_)&1023 for s_ in (0,10,20)],1)/1023.0
                d=np.sqrt(((c+0.15+0.7*j-q)**2).sum(1))
                m=d<f1; f2=np.where(m,f1,np.minimum(f2,d)); idv=np.where(m,j[:,0],idv); f1=np.where(m,d,f1)
    edge=np.clip((f2-f1)/0.09,0,1)
    return (1-CFG['crev']*(1-edge)**2)*(1.0+0.12*idv)
def veins(pos,amt):
    nz=np.array([noise.noise(Vector((p[0]*3,p[1]*3,p[2]*3))) for p in pos],np.float32)
    nz2=np.array([noise.noise(Vector((p[0]*2.2+7,p[1]*2.2,p[2]*2.2))) for p in pos],np.float32)
    st=np.sin((pos[:,2]+0.35*pos[:,0]+0.15*pos[:,1])*CFG['vf']+nz*2)
    return np.clip(1-np.abs(st)/CFG['vw'],0,1)**0.7*np.clip((nz2+0.45)/0.25,0,1)*amt
GOLD=np.array([0.95,0.70,0.26],np.float32)
def dilate(at,filled,n=8):
    for _ in range(n):
        nb_=np.zeros_like(at); cnt=np.zeros(filled.shape,np.float32)
        for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
            f=np.roll(np.roll(filled,dy,0),dx,1); nb_+=np.roll(np.roll(at,dy,0),dx,1)*f[...,None]; cnt+=f
        new=(~filled)&(cnt>0); at[new]=nb_[new]/cnt[new][:,None]; filled|=new
    return at
def to_image(at,name,path):
    S_=at.shape[0]; img=bpy.data.images.new(name,S_,S_); img.pixels.foreach_set(np.concatenate([at,np.ones((S_,S_,1),np.float32)],2).ravel())
    img.filepath_raw=path; img.file_format='PNG'; img.save(); return img
RTEX=f'{ROOT}/textures/tex-roche-1.png'; ETEX=f'{ROOT}/textures/tex-terre-1.png'
# ---------------- bake rock atlas ----------------
cov,ti,TPp,pos,nrm=uv_raster(ro.data,TW)
base=RT[cov]; bcls=classes(base)
mxb=base.max(1); mnb=base.min(1); satb=(mxb-mnb)/(mxb+1e-6)
keepc=((bcls==4)&(pos[:,0]>0.05)&(pos[:,1]<0.50))|((satb>0.40)&(base[:,0]>base[:,1])&(base[:,1]>base[:,2])&(base[:,0]>0.32)&(pos[:,2]>ZMIN+0.30)&(np.abs(pos[:,0])<0.22)&(pos[:,1]>0.12)&(pos[:,1]<0.46))|((satb>0.40)&(base[:,0]>base[:,1])&(base[:,1]>base[:,2])&(base[:,0]>0.32)&(pos[:,0]>0.06)&(pos[:,0]<0.32)&(pos[:,1]<0.50)&(pos[:,2]>ZMIN+0.30))
dR,mR=tile(RTEX,CFG['rs'],pos,nrm); dR=np.clip(dR/mR,0.2,3)**CFG['rk']
rmean=base[~keepc].mean(0)
col=TARGET*0.95*(np.clip(lum(base)/lum(rmean[None])[0],0.3,2.0)**0.12)[:,None]*dR
col=col*np.where(keepc,1.0,scales(pos))[:,None]
v=veins(pos,CFG['vein']); col=col*(1-v[:,None]*0.9)+GOLD*v[:,None]*0.9
spz=(np.abs(pos[:,0])<0.17)&(pos[:,1]<0.45)&(pos[:,2]>ZMIN+0.25)
rl=np.clip(lum(base)/lum(rmean[None])[0],0.15,2.0)
col=np.where(spz[:,None],TARGET*0.95*(np.minimum(rl,1.0)**1.4)[:,None]*dR,col)
col=np.where(keepc[:,None],base,np.clip(col,0,1))
at=RT.copy(); at[cov]=col; at=dilate(at,cov.copy())
rtex.image=to_image(at,'roche_albedo',OUT+'-roche.png')
log('rock atlas, rodin rock mean',rmean.round(2))
# ---------------- bake ring/ground atlas ----------------
S2=2048
cov2,ti2,TP2,pos2,nrm2=uv_raster(me,S2)
kd=np.array([d.value for d in me.attributes['kind'].data])[TP2[ti2]]
tr,mr=tile(RTEX,CFG['rs'],pos2,nrm2); te,me_=tile(ETEX,CFG['es'],pos2,nrm2)
rockc=TARGET*np.clip(tr/mr,0.2,3)**CFG['rk']
# darken block bottoms (contact) and top facets brighter
hgt=np.clip((pos2[:,2]-G)/0.12,0,1)
rockc=rockc*(0.92+0.12*hgt)[:,None]
rockc=rockc*scales(pos2)[:,None]
v2=veins(pos2,CFG['vein']); rockc=rockc*(1-v2[:,None]*0.9)+GOLD*v2[:,None]*0.9
earth=te*(np.array([0.68,0.54,0.38])/me_)**1.0
gn=np.array([noise.noise(Vector((p[0]*6,p[1]*6,3.3))) for p in pos2],np.float32)
gr=np.clip((gn+0.05)/0.2,0,1)*np.clip((eb_:=((pos2[:,0]-CX)/RX)**2+((pos2[:,1]-CY)/RY)**2)-1.15,0,1)
earth=earth*(1-gr[:,None]*0.6)+np.array([0.42,0.46,0.16])*gr[:,None]*0.6
# basin floor a bit darker (under water), soft edge
eb=((pos2[:,0]-CX)/RX)**2+((pos2[:,1]-CY)/RY)**2
earth=earth*np.where(eb<1,0.90,1.0)[:,None]
col2=np.where((kd==1)[:,None],rockc,earth)
at2=np.zeros((S2,S2,3),np.float32); at2[cov2]=np.clip(col2,0,1); at2=dilate(at2,cov2.copy(),10)
nimg=to_image(at2,'anneau_albedo',OUT+'-anneau.png')
am=bpy.data.materials.new('anneau'); am.use_nodes=True; an_t=am.node_tree; ab=an_t.nodes['Principled BSDF']
tn=an_t.nodes.new('ShaderNodeTexImage'); tn.image=nimg; an_t.links.new(tn.outputs['Color'],ab.inputs['Base Color'])
ab.inputs['Roughness'].default_value=0.92; me.materials.append(am)
rb=[n for n in rmat.node_tree.nodes if n.type=='BSDF_PRINCIPLED'][0]; rb.inputs['Roughness'].default_value=0.92
if rb.inputs['Metallic'].is_linked: rmat.node_tree.links.remove(rb.inputs['Metallic'].links[0])
rb.inputs['Metallic'].default_value=0.0
log('ring atlas')
# ---------------- tufts at block bases ----------------
tf=load_img(f'{ROOT}/textures/tex-touffe-1.png'); th,tw=tf.shape[:2]
mag=(tf[...,0]>0.75)&(tf[...,2]>0.75)&(tf[...,1]<0.35)
al=np.clip(blur((~mag).astype(np.float32),1)*1.4-0.2,0,1)
rgba=np.concatenate([np.where(al[...,None]>0.01,np.clip(tf[...,:3]*1.2,0,1),np.array([0.45,0.5,0.15])),al[...,None]],2).astype(np.float32)
timg=bpy.data.images.new('touffe',tw,th,alpha=True); timg.pixels.foreach_set(np.ascontiguousarray(rgba[::-1]).ravel())
timg.filepath_raw=OUT+'-touffe.png'; timg.file_format='PNG'; timg.save()
dg=bpy.context.evaluated_depsgraph_get()
bvh_a=mathutils.bvhtree.BVHTree.FromObject(an,dg); bvh_r=mathutils.bvhtree.BVHTree.FromObject(ro,dg)
def top(x,y):
    hs=[b.ray_cast(Vector((x,y,2)),Vector((0,0,-1)))[0] for b in (bvh_a,bvh_r)]
    return max([h.z for h in hs if h is not None],default=None)
picks=[]; tries=0
while len(picks)<CFG['ntuft'] and tries<6000:
    tries+=1; t=random.uniform(0,2*math.pi); d=random.uniform(-0.03,0.30)
    x=CX+(RX+d)*math.cos(t); y=CY+(RY+d)*math.sin(t); z=top(x,y)
    if z is None or z>G+0.012: continue
    near=[top(x+a,y+b) for a,b in ((0.06,0),(-0.06,0),(0,0.06),(0,-0.06))]
    if not any(n is not None and n>z+0.05 for n in near): continue
    if all(math.hypot(x-p[0],y-p[1])>0.10 for p in picks): picks.append((x,y,z))
k2=0
while k2<CFG['ntuft2'] and tries<12000:
    tries+=1; t=random.uniform(0,2*math.pi); d=random.uniform(0.08,0.40)
    x=CX+(RX+d)*math.cos(t); y=CY+(RY+d)*math.sin(t); z=top(x,y)
    if z is None or z>G+0.012: continue
    if all(math.hypot(x-p[0],y-p[1])>0.09 for p in picks): picks.append((x,y,z)); k2+=1
tm=bpy.data.materials.new('touffe'); tm.use_nodes=True; nt=tm.node_tree; bs=nt.nodes['Principled BSDF']
tnn=nt.nodes.new('ShaderNodeTexImage'); tnn.image=timg
nt.links.new(tnn.outputs['Color'],bs.inputs['Base Color']); nt.links.new(tnn.outputs['Alpha'],bs.inputs['Alpha']); bs.inputs['Roughness'].default_value=0.9
try: tm.blend_method='CLIP'; tm.alpha_threshold=0.5
except Exception: pass
gm=bpy.data.meshes.new('touffes'); gb=bmesh.new(); guv=gb.loops.layers.uv.new()
for (x,y,z) in picks:
    s=random.uniform(CFG['tmin'],CFG['tmax']); a0=random.uniform(0,math.pi)
    for a in (a0,a0+math.pi/2):
        dx,dy=math.cos(a)*s/2,math.sin(a)*s/2
        vs=[gb.verts.new((x-dx,y-dy,z-0.004)),gb.verts.new((x+dx,y+dy,z-0.004)),gb.verts.new((x+dx,y+dy,z+s*0.85)),gb.verts.new((x-dx,y-dy,z+s*0.85))]
        f=gb.faces.new(vs)
        for l,uv in zip(f.loops,((0,0),(1,0),(1,1),(0,1))): l[guv].uv=uv
gb.to_mesh(gm); gb.free(); go=bpy.data.objects.new('fontaine_touffes',gm); bpy.context.scene.collection.objects.link(go); gm.materials.append(tm)
log('tufts',len(picks))
nf=len(ro.data.polygons)+len(me.polygons); log('FACES rock',len(ro.data.polygons),'ring+ground',len(me.polygons),'total',nf,'tufts',len(gm.polygons))
exec(open(SP+'/fon/extras.py').read())
if 'kind' in me.attributes: me.attributes.remove(me.attributes['kind'])
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT+'.glb',export_format='GLB',use_selection=True,export_image_format='JPEG')
# ---------------- renders matched to the sheet ----------------
C=json.load(open(SP+'/cams.json'))
sc=bpy.context.scene
eng=[e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
sc.render.engine='BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in eng else 'BLENDER_EEVEE'
sc.view_settings.view_transform='Standard'
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(0.2,0.2,0.2,1)
sun=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); sun.data.energy=3.2; sun.data.angle=0.2; sc.collection.objects.link(sun)
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera=cam; cam.data.type='ORTHO'
for k,c in C.items():
    W,H=c['W'],c['H']; sc.render.resolution_x=W; sc.render.resolution_y=H
    d,r,u=cam_axes(c['az'],c['el'])
    ld=-r*0.6+u*0.5+d*0.6; sun.rotation_euler=Vector((-ld).tolist()).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=W/c['s']; off=np.array(c['off']); cx3=(W/2-off[0])/c['s']; cy3=(H/2-off[1])/c['s']
    cam.location=(r*cx3-u*cy3+d*5).tolist(); cam.rotation_euler=Vector((-d).tolist()).to_track_quat('-Z','Y').to_euler()
    sc.render.filepath=f'{OUT}-rendu-{k}.png'; bpy.ops.render.render(write_still=True)
log('done')
# ---------------- the game's form (GAME=path): 2 wide on X (its 2 tiles), centred, the ground at 0 ----------------
GAME=dict(kv.split('=',1) for kv in A[3:] if kv.startswith('game=')).get('game')
if GAME:
    rmat.name='meshy'; am.name='fontaine_sol'; tm.name='fontaine_touffe'
    xs=[v.co.x for v in an.data.vertices]; ys=[v.co.y for v in an.data.vertices]
    s_=2.0/(max(xs)-min(xs)); cx_,cy_=(max(xs)+min(xs))/2,(max(ys)+min(ys))/2
    for ob in [o for o in bpy.context.scene.objects if o.type=='MESH']:
        for v in ob.data.vertices:
            # a low mound over the game's terrain (which hid the pool at 0), its ragged edge sinking under it
            q=math.hypot(v.co.x/CFG['ro'],(v.co.y-0.06)/(CFG['ro']*0.92)); k=min(1,max(0,(q-0.80)/0.25)); k=k*k*(3-2*k)
            v.co=Vector(((v.co.x-cx_)*s_,(v.co.y-cy_)*s_,(v.co.z-G)*s_+CFG['lift']-(CFG['lift']+0.04)*k))
    bpy.ops.object.select_all(action='DESELECT')
    for ob in [o for o in bpy.context.scene.objects if o.type=='MESH']: ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=GAME,export_format='GLB',use_selection=True,export_image_format='AUTO')
    log('GAME scale',round(s_,3),'centre',round(cx_,3),round(cy_,3),'water z',round((WZ-G)*s_+CFG['lift'],4),'impact uv',[round(v,3) for v in IMPACT])
