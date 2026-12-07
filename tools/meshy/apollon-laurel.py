"""apollon-laurel.py in.glb out.glb plot.png [smooth_iters prot_thr band low drop fit depth]: his wreath's leaves flagged in a
_LEAF vertex attribute (models.ts reads it for the team-colour laurel).

Kept as the record of how public/models/apollon-meshy.glb got _LEAF (laurel v1 to v5, commits 1b322695 to 8acfea21). The
arguments and the MASK / PICKS environment of the v5 run were not recorded: the glb is the source, do not rebuild it from here
without comparing the leaves on stills. Needs numpy (Blender's python: blender -b --factory-startup --python ... -- args).
"""
import json,struct,sys,os
import numpy as np
A=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
sys.argv=['x']+A
src,dst,plot=sys.argv[1:4]; IT=int(sys.argv[4]) if len(sys.argv)>4 else 25; THR=float(sys.argv[5]) if len(sys.argv)>5 else 0.006; BAND=float(sys.argv[6]) if len(sys.argv)>6 else 0.05
b=open(src,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; J=json.loads(b[20:20+n]); bo=20+n; bl=struct.unpack('<I',b[bo:bo+4])[0]; BIN=bytearray(b[bo+8:bo+8+bl])
def acc(i):
  a=J['accessors'][i]; v=J['bufferViews'][a['bufferView']]; dt={5126:np.float32,5125:np.uint32,5123:np.uint16,5121:np.uint8}[a['componentType']]
  k={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0)
  st=v.get('byteStride',0); 
  assert st in (0,k*np.dtype(dt).itemsize)
  return np.frombuffer(bytes(BIN[o:o+a['count']*k*np.dtype(dt).itemsize]),dt).reshape(a['count'],k) if k>1 else np.frombuffer(bytes(BIN[o:o+a['count']*np.dtype(dt).itemsize]),dt)
pr=J['meshes'][0]['primitives'][0]; P=acc(pr['attributes']['POSITION']).astype(float); I=acc(pr['indices']).reshape(-1,3)
N=len(P)
# weld by position
key=np.round(P*1e5).astype(np.int64); _,wid,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); W=len(wid); Q=P[wid]
T=inv[I]; E=np.r_[T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]; E=np.r_[E,E[:,::-1]]
deg=np.bincount(E[:,0],minlength=W).astype(float)
S=Q.copy()
for _ in range(IT):
  acc_=np.zeros_like(S); np.add.at(acc_,E[:,0],S[E[:,1]]); S=0.5*S+0.5*acc_/np.maximum(deg,1)[:,None]
head=Q[:,1]>1.62
C=np.array([0.06,1.76,-0.02])
out=(Q-C); out/=np.linalg.norm(out,axis=1)[:,None]
prot=np.einsum('ij,ij->i',Q-S,out)
spk=head&(prot>THR)
# components over spike verts
parent=np.arange(W)
def f(x):
  while parent[x]!=x: parent[x]=parent[parent[x]]; x=parent[x]
  return x
for a,c in E[spk[E[:,0]]&spk[E[:,1]]]:
  ra,rc=f(a),f(c)
  if ra!=rc: parent[ra]=rc
root=np.array([f(i) for i in range(W)])
# grow each spike's tip down its body (multi-source BFS over verts still standing out), so touching spikes stay apart
LOW=float(sys.argv[7]) if len(sys.argv)>7 else 0.004
lab=np.where(spk,root,-1); body=head&(prot>LOW)
nb=[[] for _ in range(W)]
for a,c in E: nb[a].append(c)
front=list(np.nonzero(lab>=0)[0]); DEPTH=int(sys.argv[10]) if len(sys.argv)>10 else 99
for _d in range(DEPTH):
  if not front: break
  nxt=[]
  for a in front:
    for c in nb[a]:
      if lab[c]<0 and body[c]: lab[c]=lab[a]; nxt.append(c)
  front=nxt
leafW=np.zeros(W)
DROP=set(int(x) for x in (sys.argv[8].split(',') if len(sys.argv)>8 and sys.argv[8] else []))
wy=lambda z: 1.8+(z+0.04)*0.35
comps=np.unique(lab[lab>=0]); nl=0
cand=[]
for r in comps:
  m=lab==r; c=Q[spk&(root==r)].mean(0) if (spk&(root==r)).any() else Q[m].mean(0)
  if m.sum()>=4 and abs(c[1]-wy(c[2]))<BAND: cand.append((int(r),m,c))
# the wreath's plane, fitted to the leaves (y = a + b x + c z), twice, the strays (locks of hair) dropped
FIT=float(sys.argv[9]) if len(sys.argv)>9 else 0.02
keep=list(range(len(cand)))
for _ in range(3):
  A=np.array([[1,cand[k][2][0],cand[k][2][2]] for k in keep]); yv=np.array([cand[k][2][1] for k in keep])
  co=np.linalg.lstsq(A,yv,rcond=None)[0]
  res=[cand[k][2][1]-co@[1,cand[k][2][0],cand[k][2][2]] for k in range(len(cand))]
  keep=[k for k in range(len(cand)) if abs(res[k])<FIT]
print('plane',np.round(co,3))
for r,m,c in cand:
  X=Q[m]-Q[m].mean(0); sv=np.linalg.svd(X,compute_uv=False); print('SHAPE',r,int(m.sum()),round(float(sv[0]/sv[1]),2),round(float(sv[1]/max(sv[2],1e-9)),2),np.round(c,3))
import json as _j
_j.dump({str(r):[np.nonzero(m)[0].tolist(),c.tolist()] for k,(r,m,c) in enumerate(cand) if k in keep and r not in DROP},open(src+'.comps.json','w'))
_j.dump(inv.tolist(),open(src+'.inv.json','w'))
for k,(r,m,c) in enumerate(cand):
  print('ID',k,r)
  if k in keep and r not in DROP: leafW[m]=(1+k if os.environ.get('LEAFID') else 1); nl+=1
  else: print('DROP',r,np.round(c,3),round(float(res[k]),3))
print('verts',N,'welded',W,'head',head.sum(),'spike verts',spk.sum(),'spikes',len(comps),'leaves',nl)
leaf=leafW[inv].astype(np.float32)
for pk in filter(None,os.environ.get('VIDX','').split(';')):
  ids_=[int(x) for x in pk.split(',')]
  for k,(r,m,c) in enumerate(cand):
    hit=[i for i in ids_ if m[inv[i]]]
    if hit: print('VIDX',pk,'cand',r,'kept' if (k in keep and r not in DROP) else 'dropped',hit)
  print('VIDX',pk,'leaf',leaf[ids_].tolist(),'pos',np.round(P[ids_],4).tolist())
for pk in filter(None,os.environ.get('PICKS','').split(';')):
  q=np.array(list(map(float,pk.split(',')))); d=np.linalg.norm(P-q,axis=1); near=np.argsort(d)[:5]
  for k,(r,m,c) in enumerate(cand):
    wv=set(np.nonzero(m)[0].tolist()); hit=[int(i) for i in near if inv[i] in wv]
    if hit: print('PICK',pk,'cand',r,'kept' if (k in keep and r not in DROP) else 'dropped',len(hit),'/5',round(float(d[near[0]]),4))
  print('PICK',pk,'leaf now',leaf[near].tolist())
for mk in filter(None,os.environ.get('MASK','').split(';')):
  x,y,z,rad,val=map(float,mk.split(',')); d=np.linalg.norm(P-np.array([x,y,z]),axis=1)
  # flood over the welded mesh from the nearest vertex, within rad, through vertices currently != val
  W_=leafW.shape[0]; start=inv[np.argmin(d)]; near_w=set(inv[d<rad].tolist()); seen={start}; st=[start]
  while st:
    v=st.pop()
    for n_ in nb[v]:
      if n_ not in seen and n_ in near_w: seen.add(n_); st.append(n_)
  sel=np.isin(inv,list(seen)); leaf[sel]=val; print('MASK',mk,'verts',int(sel.sum()))
if plot!='-':
  h=head[inv]; R=360; img=np.full((R,3*R,3),40,np.uint8)
  cols=np.where(leaf[:,None]>0,[0,230,255],np.where(spk[inv][:,None],[255,150,0],[140,140,140])).astype(np.uint8)
  order=np.argsort(leaf)
  for k,(a,c,sg) in enumerate([(0,2,1),(2,1,-1),(0,1,-1)]):
    u=P[h][:,a]; v=P[h][:,c]*sg; cc=cols[h]
    mu,mv=(u.min()+u.max())/2,(v.min()+v.max())/2; sc=R*0.9/max(np.ptp(u),np.ptp(v))
    x=((u-mu)*sc+R/2).astype(int)+k*R; y=((v-mv)*sc+R/2).astype(int)
    o=np.argsort(leaf[h]); img[np.clip(y[o],0,R-1),np.clip(x[o],0,3*R-1)]=cc[o]
  with open(plot,'wb') as fh: fh.write(b'P6 %d %d 255\n'%(3*R,R)+img.tobytes())
if dst!='-':
  while len(BIN)%4: BIN.append(0)
  off=len(BIN); BIN+=leaf.tobytes()
  J['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':leaf.nbytes})
  J['accessors'].append({'bufferView':len(J['bufferViews'])-1,'componentType':5126,'count':N,'type':'SCALAR','min':[float(leaf.min())],'max':[float(leaf.max())]})
  pr['attributes']['_LEAF']=len(J['accessors'])-1
  J['buffers'][0]['byteLength']=len(BIN)
  js=json.dumps(J,separators=(',',':')).encode()
  while len(js)%4: js+=b' '
  out_=struct.pack('<III',0x46546C67,2,12+8+len(js)+8+len(BIN))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(BIN),0x004E4942)+bytes(BIN)
  open(dst,'wb').write(out_); print('wrote',dst,len(out_))
