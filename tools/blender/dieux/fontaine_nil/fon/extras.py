# ---------------- water, spout stream, papyrus (inserted before the export) ----------------
def mkobj(name,verts,faces,uvs,mat,uv2=None):
    me_=bpy.data.meshes.new(name); me_.from_pydata(verts,[],faces); me_.update()
    ul=me_.uv_layers.new(name='UVMap')
    for p in me_.polygons:
        for li in p.loop_indices: ul.data[li].uv=uvs[me_.loops[li].vertex_index]
    if uv2 is not None:
        u2=me_.uv_layers.new(name='sway')
        for p in me_.polygons:
            for li in p.loop_indices: u2.data[li].uv=uv2[me_.loops[li].vertex_index]
    me_.materials.append(mat); ob=bpy.data.objects.new(name,me_); bpy.context.scene.collection.objects.link(ob); return ob
def flatmat(name,rgb,emit=None,rough=0.2):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*rgb,1); b.inputs['Roughness'].default_value=rough
    if emit: b.inputs['Emission Color'].default_value=(*emit,1); b.inputs['Emission Strength'].default_value=0.6
    return m
# water: an ellipse just over the basin floor, reaching under the slabs; UV = its own square (centre 0.5, 0.5)
WZ=G+0.010; WRX,WRY=RX+0.035,RY+0.035; NW=64
wv=[(CX,CY,WZ)]+[(CX+WRX*math.cos(2*math.pi*i/NW),CY+WRY*math.sin(2*math.pi*i/NW),WZ) for i in range(NW)]
wf=[(0,1+i,1+(i+1)%NW) for i in range(NW)]
wuv=[(0.5+(x-CX)/(2*WRX),0.5+(y-CY)/(2*WRY)) for x,y,z in wv]
# the pool's still picture, for the low graphics level (no shader there): unitfx.ts nileWater frozen at one instant,
# its UVs the disc's square; on medium and high the shader paints over it
def nile_water_still(N=512,t=7.0,fall=(0.018,0.036)):
    def fr(x): return x-np.floor(x)
    def hsh(x,y): return fr(np.sin(x*127.1+y*311.7)*43758.5453)
    def noise(x,y):
        ix,iy=np.floor(x),np.floor(y); fx,fy=x-ix,y-iy; fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy)
        a=hsh(ix,iy); b=hsh(ix+1,iy); c=hsh(ix,iy+1); d=hsh(ix+1,iy+1)
        return (a*(1-fx)+b*fx)*(1-fy)+(c*(1-fx)+d*fx)*fy
    def ss(e0,e1,x): k=np.clip((x-e0)/(e1-e0),0,1); return k*k*(3-2*k)
    v,u=np.mgrid[0:N,0:N]; px=(u+0.5)/N*2-1; py=(v+0.5)/N*2-1; r=np.hypot(px,py)
    qx=px+0.04*np.sin(t*0.7+py*3); qy=py+0.04*np.cos(t*0.6+px*3)
    n1=noise(qx*4+t*0.22,qy*4+t*0.1); n2=noise(qx*5.3-t*0.15+3.7,qy*5.3-t*0.27+3.7)
    caustic=(1-np.minimum(1,np.abs(n1-n2)*3.2))**6
    gx,gy=qx*9,qy*9; cx0,cy0=np.floor(gx),np.floor(gy); f1=np.full_like(gx,9.0); f2=np.full_like(gx,9.0); pid=np.zeros_like(gx)
    for j in (-1,0,1):
        for i in (-1,0,1):
            ccx,ccy=cx0+i,cy0+j; ox=ccx+0.5+0.8*(hsh(ccx,ccy)-0.5); oy=ccy+0.5+0.8*(hsh(ccx+7.3,ccy+7.3)-0.5)
            dd=np.hypot(gx-ox,gy-oy); near=dd<f1
            f2=np.where(near,f1,np.minimum(f2,dd)); pid=np.where(near,hsh(ccx+3.1,ccy+3.1),pid); f1=np.where(near,dd,f1)
    stone=ss(0.02,0.16,f2-f1)[...,None]
    peb=(np.array([0.30,0.42,0.26])*(1-pid[...,None])+np.array([0.62,0.80,0.50])*pid[...,None])*(0.45+0.55*stone)
    sh=ss(0.15,0.95,r)[...,None]
    c=np.array([0.0,0.34,0.36])*(1-sh)+np.array([0.0,0.80,0.52])*sh
    k=0.25+0.45*sh; c=c*(1-k)+c*peb*1.9*k
    k=(ss(0.86,1.0,r)*0.5)[...,None]; c=c*(1-k)+np.array([0.62,0.58,0.36])*k
    c=c+np.array([0.6,1.0,0.7])*(caustic[...,None]*(0.08+0.14*sh))
    g=noise(qx*11+t*0.5,qy*11-t*0.35)*noise(qx*7-t*0.3+5.1,qy*7-t*0.4+5.1)
    c=c+np.array([0.7,1.0,0.95])*(ss(0.5,0.66,g)*0.3)[...,None]
    d=np.hypot(px-fall[0],py-fall[1])[...,None]
    c=c+np.array([0.0,0.6,0.5])*np.exp(-d*d*6)*0.3
    c=c+np.array([0.75,0.95,0.9])*(0.5+0.5*np.sin(d*26-t*4.2))**8*np.exp(-d*3)*0.45
    c=c+np.array([0.9,1.0,0.95])*np.exp(-d*d*90)*0.55
    out=np.ones((N,N,4),np.float32); out[...,:3]=np.clip(c*CFG.get('wstill',0.45),0,1)**(1/2.2)
    return out
WI=bpy.data.images.new('eau',512,512,alpha=True); WI.pixels.foreach_set(nile_water_still().ravel())
WI.filepath_raw=OUT+'-eau.png'; WI.file_format='PNG'; WI.save()
wm=flatmat('fontaine_eau',(1,1,1),(1,1,1),rough=0.85); wn=wm.node_tree.nodes.new('ShaderNodeTexImage'); wn.image=WI; wb=wm.node_tree.nodes['Principled BSDF']
wm.node_tree.links.new(wn.outputs['Color'],wb.inputs['Base Color']); wm.node_tree.links.new(wn.outputs['Color'],wb.inputs['Emission Color'])
wb.inputs['Emission Strength'].default_value=CFG.get('wemit',0.25)
eau=mkobj('fontaine_eau',wv,wf,wuv,wm)
# the stream from the spout's lower lip down to the water
RV=np.array([v.co[:] for v in ro.data.vertices])
sp=RV[(np.abs(RV[:,0])<0.09)&(RV[:,1]>0.0)&(RV[:,1]<0.2)&(RV[:,2]>ZMIN+0.30)]
ymin=sp[:,1].min(); lip=sp[sp[:,1]<ymin+0.025]
MX=float(lip[:,0].mean()); MY=float(ymin)+0.01; MZ=float(lip[:,2].min())+0.025
DY=CFG['fdy']; NR,NS_=16,8; fv=[]; fuv=[]; ff=[]
def fp(t): return Vector((MX,MY-DY*t,MZ-(MZ-WZ+0.005)*t*t))
for i in range(NR+1):
    t=i/NR; c=fp(t); tg=(fp(min(1,t+0.01))-fp(max(0,t-0.01))).normalized()
    a=Vector((1,0,0)); b=tg.cross(a).normalized(); r=0.014+0.010*t
    for k in range(NS_):
        ang=2*math.pi*k/NS_; fv.append(tuple(c+a*math.cos(ang)*r+b*math.sin(ang)*r*0.8)); fuv.append((k/NS_,1-t))
for i in range(NR):
    for k in range(NS_): ff.append((i*NS_+k,i*NS_+(k+1)%NS_,(i+1)*NS_+(k+1)%NS_,(i+1)*NS_+k))
filet=mkobj('fontaine_filet',fv,ff,fuv,flatmat('fontaine_filet',(0.6,0.85,0.82),(0.5,0.8,0.78)))
IMPACT=(0.5+(MX-CX)/(2*WRX),0.5+(MY-DY-CY)/(2*WRY))
log('spout mouth',round(MX,3),round(MY,3),round(MZ,3),'impact uv',[round(v,3) for v in IMPACT])

# papyrus atlas, 768 x 256: an umbel seen from the side (a fan of fine rays rising and drooping), the same seen from
# above (a star), and the stem's colours; a muted golden green
PA=np.zeros((256,768,4),np.float32); rng=np.random.default_rng(3)
BASEC=np.array([0.38,0.44,0.17]); TIPC=np.array([0.68,0.62,0.30])
def ray(ox,oy,ang,L,droop):
    for s_ in np.linspace(0,1,200):
        x=ox+math.cos(ang)*L*s_; y=oy-math.sin(ang)*L*s_+droop*(L*s_)**2/L
        xi,yi=int(x),int(y)
        if 1<=xi<255 and 1<=yi<255:
            c=BASEC*(1-s_)+TIPC*s_
            PA[yi-1:yi+1,xi-1:xi+1,:3]=c
            PA[yi-1:yi+1,xi-1:xi+1,3]=1
            if s_>0.96: PA[yi-2:yi+2,xi-2:xi+2,:3]=TIPC*1.1; PA[yi-2:yi+2,xi-2:xi+2,3]=1
for k in range(30):   # side fan, centre at (128,150)
    a=rng.uniform(0.06,math.pi-0.06); L=rng.uniform(88,124)
    ray(128,150,a,L,0.75*(1-math.sin(a))+rng.uniform(0.1,0.3))
side=PA[:,:256].copy(); PA[:,:256]=0
for k in range(36):   # star from above, centre at (128,128)
    a=rng.uniform(0,2*math.pi); L=rng.uniform(70,118)
    ray(128,128,a,L,0.0)
star=PA[:,:256].copy(); PA[:,:256]=side; PA[:,256:512]=star
gx=np.linspace(0,1,256)[None,:,None]
PA[:,512:,:3]=np.array([0.34,0.42,0.16])*(1-gx)+np.array([0.56,0.56,0.26])*gx; PA[:,512:,3]=1
pimg=bpy.data.images.new('papyrus',768,256,alpha=True); pimg.pixels.foreach_set(np.ascontiguousarray(PA[::-1]).ravel())
pimg.filepath_raw=OUT+'-papyrus.png'; pimg.file_format='PNG'; pimg.save()
pm=bpy.data.materials.new('fontaine_papyrus'); pm.use_nodes=True; pt=pm.node_tree; pb=pt.nodes['Principled BSDF']
ptn=pt.nodes.new('ShaderNodeTexImage'); ptn.image=pimg; pt.links.new(ptn.outputs['Color'],pb.inputs['Base Color']); pt.links.new(ptn.outputs['Alpha'],pb.inputs['Alpha'])
pb.inputs['Roughness'].default_value=0.8
try: pm.blend_method='CLIP'; pm.alpha_threshold=0.5
except Exception: pass
pv=[]; puv=[]; psw=[]; pf=[]
PX,PY=CFG['px'],CFG['py']; prng=random.Random(9)
for i in range(CFG['nstem']):
    a0=2*math.pi*i/CFG['nstem']+prng.uniform(-0.4,0.4); bx,by=PX+math.cos(a0)*prng.uniform(0.01,0.04),PY+math.sin(a0)*prng.uniform(0.01,0.04)
    h=prng.uniform(0.80,1.12); lean=Vector((math.cos(a0),math.sin(a0),0))*prng.uniform(0.12,0.30)
    ph=prng.random(); base=len(pv); SEG=6
    pts=[Vector((bx,by,G-0.01))+lean*(t*t)*h+Vector((0,0,h*t)) for t in np.linspace(0,1,SEG+1)]
    for j,c in enumerate(pts):
        t=j/SEG; r=0.0075*(1-0.4*t)
        for k in range(3):
            ang=2*math.pi*k/3; pv.append(tuple(c+Vector((math.cos(ang)*r,math.sin(ang)*r,0)))); puv.append((0.70+0.1*k,t)); psw.append((ph,t))
    for j in range(SEG):
        for k in range(3): pf.append((base+j*3+k,base+j*3+(k+1)%3,base+(j+1)*3+(k+1)%3,base+(j+1)*3+k))
    tip=pts[-1]; rr=prng.uniform(0.22,0.28); turn=prng.uniform(0,math.pi)
    for q in range(3):
        if q<2:  # upright, the side fan's root (v 0.41) on the tip
            u_=Vector((math.cos(turn+q*math.pi/2),math.sin(turn+q*math.pi/2),0))*rr; v_=Vector((0,0,rr)); ctr=tip+Vector((0,0,0.18*rr)); u0=0.0
        else:    # lying nearly flat: the star
            aa=prng.uniform(0,6.3); u_=Vector((math.cos(aa),math.sin(aa),0.10))*rr*0.9; v_=Vector((-math.sin(aa),math.cos(aa),0.06))*rr*0.9; ctr=tip; u0=1/3
        b0=len(pv)
        for (sa,sb) in ((-1,-1),(1,-1),(1,1),(-1,1)):
            pv.append(tuple(ctr+u_*sa+v_*sb)); puv.append((u0+(sa+1)/6,(sb+1)*0.5)); psw.append((ph,1.0))
        pf.append((b0,b0+1,b0+2,b0+3))
pap=mkobj('fontaine_papyrus',pv,pf,puv,pm,psw)
for f in pap.data.polygons: f.use_smooth=False
log('water r',round(WRX,3),round(WRY,3),'z',round(WZ,3),'stream faces',len(ff),'papyrus faces',len(pf))
