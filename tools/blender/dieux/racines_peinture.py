"""Repaints the roots of the Branche d'Yggdrasill in its colour texture: furrowed bark, grain, knots, earth in the hollows, painted shade between the roots.
Only texels of the trunk-and-roots part below the skirt are touched; the arms, the cloth (team colour) and the leaves keep their pixels.

  Blender -b --factory-startup -P racines_peinture.py -- <maps.npz from racines_bake.py> <diffuse.png> <option A|B|C> <out.png>

The pattern is computed from each texel's 3D position and drawn out along the root it sits on, so it runs unbroken across the many small UV islands.
"""
import bpy, sys, os, numpy as np
maps,src,opt,out=sys.argv[-4:]
Z_FULL,Z_NONE=0.42,0.80  # roots painted in full below Z_FULL, fading out up the skirt to nothing at Z_NONE
OPTIONS={  # gain: lifts the wood so that the roots stay as light as before at game size, furrows and shade included
 'A':dict(furrow=0.80,fine=0.9,grain=0.07,rough=0.09,tone=0.2,shade=0.50,earth=0.25,moss=0.0,knots=0.0,gain=1.05),  # deep furrowed bark
 'B':dict(furrow=0.60,fine=0.6,grain=0.07,rough=0.08,tone=0.2,shade=0.50,earth=0.55,moss=0.8,knots=0.0,gain=1.05),  # mossy and earthy
 'C':dict(furrow=0.55,fine=0.4,grain=0.14,rough=0.06,tone=0.3,shade=0.45,earth=0.25,moss=0.0,knots=1.0,gain=1.04),  # pale knotty wood
}[opt]
P=OPTIONS; m=np.load(maps); used=m['used']
im=bpy.data.images.load(src); N=im.size[0]; K=used.shape[0]//N  # the maps are K times finer than the texture
px=np.empty(N*N*4,dtype=np.float32); im.pixels.foreach_get(px); O1=px.reshape(N,N,4)[::-1,:,:3].astype(np.float64)
O=O1.repeat(K,0).repeat(K,1); N1,N=N,N*K
blue=O[...,2]>O[...,0]+12/255; near_blue=blue.copy()
for _ in range(2*K): near_blue|=np.roll(near_blue,1,0)|np.roll(near_blue,-1,0)|np.roll(near_blue,1,1)|np.roll(near_blue,-1,1)
sel=(m['pos'][...,0]>-50)&(m['pos'][...,2]<Z_NONE)&~near_blue  # the texels this script may paint
p=m['pos'][sel].astype(np.float64); n=m['nrm'][sel].astype(np.float64); ao=m['ao'][sel].astype(np.float64); o=O[sel]
x,y,z=p.T

def h(i,j,k,seed):
    v=(i.astype(np.uint32)*np.uint32(374761393)+j.astype(np.uint32)*np.uint32(668265263)+k.astype(np.uint32)*np.uint32(2147483647)+np.uint32(seed*144665))
    v=(v^(v>>np.uint32(13)))*np.uint32(1274126177); return ((v^(v>>np.uint32(16)))&np.uint32(0xffff))/65535.0
def vnoise(q,seed=1):
    i=np.floor(q); f=q-i; f=f*f*(3-2*f); i=i.astype(np.int64)+1000; r=0
    for di in (0,1):
        for dj in (0,1):
            for dk in (0,1):
                r=r+(f[:,0] if di else 1-f[:,0])*(f[:,1] if dj else 1-f[:,1])*(f[:,2] if dk else 1-f[:,2])*h(i[:,0]+di,i[:,1]+dj,i[:,2]+dk,seed)
    return r
def fbm(q,seed=1,octs=4): return sum(vnoise(q*2**k,seed+k)/2**k for k in range(octs))/(2-2**(1-octs))
def step(lo,hi,v): t=np.clip((v-lo)/(hi-lo),0,1); return t*t*(3-2*t)
def rank(v): r=np.empty(len(v)); r[np.argsort(v)]=np.linspace(0,1,len(v)); return r

# the way the wood runs: along a root the surface normal does not change, round it the normal turns.
# A pattern read from the normal is therefore a line running the length of the root; a little of the position makes it wander and fork.
up=n[:,2]
def lines(turns,wander,seed): return rank(vnoise(n*turns+p*wander,seed)+0.3*vnoise(n*turns*2.1+p*wander*2,seed+1))
def stroke(f,width):  # a line `width` texels wide (texels of the texture) drawn where f crosses 0.5, whatever the slope of f there
    img=np.full((N,N),np.nan); img[sel]=f; slope=np.zeros((N,N))
    for ax in (0,1):
        for sh in (1,-1): slope=np.fmax(slope,np.abs(np.roll(img,sh,ax)-img))
    slope=slope[sel]; return np.exp(-(np.abs(f-0.5)/np.maximum(slope,0.6*np.median(slope))/(width*K))**4)  # a hard-edged line; where f lies flat, no pool of ink
wide=step(0.3,0.75,fbm(p*1.7,41))  # furrows come in patches: deep and wide here, hair thin there
f1=lines(1.3,1.2,23); f2=lines(2.6,2.4,31); f3=lines(4.2,3.5,37)
furrow=np.maximum.reduce([stroke(f1,0.45+0.45*wide),0.75*stroke(f2,0.4)*(0.5+0.5*wide),0.5*stroke(f3,0.35)*P['fine']])
lip=np.clip(stroke(f1,1.8)-furrow,0,1)  # the lighter raised edge beside a furrow
grain=lines(5,5,11)-0.5
rough=0.6*(lines(7,16,13)-0.5)+0.4*(rank(fbm(p*42,17,2))-0.5)  # the bark's small scales and pits
tone=lines(0.6,0.5,47)-0.5  # long bands of greyer, weathered wood beside warmer wood
under=step(0.25,-0.55,up)  # painted light from above: flanks and undersides in shade
cav=np.clip((0.95-ao)/0.42,0,1)  # hollows between the roots, from the baked occlusion
earth=np.clip(step(0.09,0.0,z)*(0.35+0.65*fbm(p*6,61,3))+0.5*cav*step(0.3,0.03,z),0,1)  # the tips and the lowest hollows only
moss=step(0.56,0.60,fbm(p*6,71,4)+0.45*cav-0.25*np.abs(grain))*step(-0.2,0.4,up)*step(0.62,0.25,z)*(1-0.6*furrow)*step(0.25,0.55,vnoise(p*70,73)+0.4)
knot=np.zeros(len(p)); rng=np.random.default_rng(5); ok=np.flatnonzero((z<0.6)&(z>0.08)&(up>0.2)&(cav<0.2))
for c in p[rng.choice(ok,16,replace=False)]:  # a dark eye, two rings round it
    dist=np.linalg.norm(p-c,axis=1); rad=rng.uniform(0.06,0.10)
    knot=np.maximum(knot,np.where(dist<rad*0.3,1.0,step(rad,rad*0.3,dist)*(0.3+0.5*np.cos(dist/rad*np.pi*4)**2)))

print('layers, mean over the roots:',{k:round(float((v*step(Z_NONE,Z_FULL,z)).sum()/step(Z_NONE,Z_FULL,z).sum()),3) for k,v in dict(furrow=furrow,lip=lip,cav=cav,under=under,earth=earth,moss=moss,knot=knot).items()})
lum=lambda c:c@np.array([0.2126,0.7152,0.0722])
def mix(c,to,t): return c+(to-c)*np.clip(t,0,1)[:,None]
c=o*(1+P['grain']*grain*2+P['rough']*rough*2)[:,None]
c=mix(c,lum(c)[:,None]*np.array([1.02,0.97,0.88]),P['tone']*step(0.05,0.4,tone))  # weathered grey
c=mix(c,c*np.array([1.0,0.90,0.74]),P['tone']*step(-0.05,-0.4,tone))  # warmer heartwood
c=c*(1+0.12*lip*P['furrow'])[:,None]
c=mix(c,np.array([0.22,0.15,0.10]),P['knots']*knot*0.75)
c=mix(c,np.array([0.36,0.26,0.16])*(0.85+0.3*vnoise(p*50,81))[:,None],P['earth']*earth*0.8)
c=mix(c,np.array([0.38,0.42,0.20])*(0.8+0.4*vnoise(p*45,75))[:,None],P['moss']*moss)
c=mix(c,c*np.array([0.36,0.31,0.29]),P['furrow']*furrow)  # a cool brown-grey line, as on the board
c=mix(c,c*np.array([0.50,0.42,0.38]),P['shade']*np.maximum(cav*1.3,under*0.15))  # painted shade: darker and warmer
c=np.clip(c,0,1)
w=step(Z_NONE,Z_FULL,z); g=P['gain']
R=O.copy(); R[sel]=mix(o,np.clip(c*g,0,1),w)
if os.environ.get('DEBUG'): R[sel]=np.stack([furrow<0.5,f1>0.5,f1>0.5],1)*1.0
# the texels round each island (what the filter reads at a seam) take their painted neighbour, where the old texture had a margin and no part lives
done=np.zeros((N,N),bool); done[sel]=w>0; fill=R.copy()
for _ in range(3*K):
    acc=np.zeros_like(R); cnt=np.zeros((N,N))
    for ax,sh in ((0,1),(0,-1),(1,1),(1,-1)):
        dd=np.roll(done,sh,ax); acc+=np.roll(fill,sh,ax)*dd[...,None]; cnt+=dd
    new=(cnt>0)&~done&~used&~near_blue&(lum(O)>0.06)
    fill[new]=acc[new]/cnt[new][...,None]; done|=new
R=np.where((done&~used)[...,None],fill,R)
W=np.zeros((N,N)); W[sel]=w
down=lambda a:a.reshape(N1,K,N1,K,-1).mean((1,3))
R1=O1+down(R-O); ch=np.abs(R1-O1).max(-1)>1e-6; blue1=O1[...,2]>O1[...,0]+12/255; arms=down((used&(m['pos'][...,0]<-50))[...,None]*1.0)[...,0]>0
assert not (ch&blue1).any() and not (ch&arms).any(), 'a texel of the cloth or of an arm was touched'
W1=down(W[...,None])[...,0]
print(f'option {opt}: texels changed {int(ch.sum())} of {N1*N1}, blue texels changed 0, arm texels changed 0, texture lightness of the roots x{(lum(R1)*W1).sum()/(lum(O1)*W1).sum():.3f}')
def save(a,path):
    i=bpy.data.images.new(path,N1,N1,alpha=False); i.pixels.foreach_set(np.concatenate([a[::-1],np.ones((N1,N1,1))],-1).astype(np.float32).ravel()); i.filepath_raw=path; i.file_format='PNG'; i.save()
save(R1,out); save(np.repeat((W1>0.5)[...,None],3,-1).astype(float),out.replace('.png','-mask.png'))
