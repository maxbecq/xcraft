"""apollon-collar-drop.py in.glb meshy_tex out.glb: his old collar dropped at his back, and what is left of it round his neck.

The user (07/12, board v3, d1): "La forme étrange de coussin ou capuche arrière est toujours là." The collar Meshy
modelled (dark in its paint, above y 1.4) made a cushion behind his shoulders even painted blue. Its faces behind
ZMAX go, and the cloth-blue faces left round the back of his neck (OUTTEX: the paint as apollon-blots-clean.py
wrote it), then the small loose pieces left up there. The front of the collar (blue, not rejected) stays.

  OUTTEX=out.png ZMAX=-0.07 blender -b --factory-startup --python tools/meshy/apollon-collar-drop.py -- in.glb tex.jpg out.glb
"""
import json,struct,sys,numpy as np,bpy
A=sys.argv[sys.argv.index('--')+1:]; MINY=float(A[3]) if len(A)>3 else 1.4
b=open(A[0],'rb').read(); n=struct.unpack('<I',b[12:16])[0]; J=json.loads(b[20:20+n]); BIN=bytearray(b[20+n+8:20+n+8+struct.unpack('<I',b[20+n:24+n])[0]])
DT={5126:np.float32,5125:np.uint32,5123:np.uint16}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def sp(i):
  a=J['accessors'][i]; v=J['bufferViews'][a['bufferView']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); return a,o,a['count']*NC[a['type']]*np.dtype(DT[a['componentType']]).itemsize
def acc(i):
  a,o,z=sp(i); return np.frombuffer(bytes(BIN[o:o+z]),DT[a['componentType']]).reshape(a['count'],-1).copy()
pr=J['meshes'][0]['primitives'][0]; P=acc(pr['attributes']['POSITION']).astype(float); U=acc(pr['attributes']['TEXCOORD_0']).astype(float); I=acc(pr['indices']).reshape(-1,3)
im=bpy.data.images.load(A[1]); W,H=im.size; T=np.array(im.pixels[:],np.float32).reshape(H,W,4)[::-1,:,:3]
bs=np.array([[1,1,1],[4,1,1],[1,4,1],[1,1,4]],float); bs/=bs.sum(1)[:,None]
pt=np.einsum('sk,fkc->fsc',bs,U[I]); tx=T[np.clip((pt[...,1]*H).astype(int),0,H-1),np.clip((pt[...,0]*W).astype(int),0,W-1)]
dark=(tx.max(-1)<0.5).mean(1)>0.5
tri=P[I]; live=I[:,0]!=I[:,1]
import os
ZMAX=float(os.environ.get('ZMAX','9'))
drop=np.nonzero(dark&(tri[:,:,1].min(1)>MINY)&(tri[:,:,1].max(1)<1.64)&live&(tri[:,:,2].mean(1)<ZMAX))[0]
if os.environ.get('OUTTEX'):  # what is left of it round the back of his neck, the cloth's blue in the paint as it now is
  im2=bpy.data.images.load(os.environ['OUTTEX']); W2,H2=im2.size; T2=np.array(im2.pixels[:],np.float32).reshape(H2,W2,4)[::-1,:,:3]
  t2=T2[np.clip((pt[...,1]*H2).astype(int),0,H2-1),np.clip((pt[...,0]*W2).astype(int),0,W2-1)]
  blu=((t2[...,2]>t2[...,0]*1.4)&(t2[...,2]>0.15)).mean(1)>0.5
  c_=tri.mean(1); ring=np.nonzero(blu&live&(tri[:,:,1].min(1)>float(os.environ.get('RINGY','1.5')))&(tri[:,:,1].max(1)<1.6)&(c_[:,2]<0)&(np.abs(c_[:,0])<0.11))[0]
  print('neck ring faces',len(ring)); drop=np.unique(np.r_[drop,ring])
print('collar faces dropped',len(drop),'y',np.round(tri[drop][:,:,1].min(),3),np.round(tri[drop][:,:,1].max(),3))
I[drop]=I[drop][:,:1]
# what the collar's removal left loose: small pieces (by shared edges, on the mesh welded by position) up there
_,wid=np.unique(np.round(P*1e5).astype(np.int64),axis=0,return_inverse=True); wid=wid.ravel()
live=np.nonzero(I[:,0]!=I[:,1])[0]; TW=wid[I[live]]
par=np.arange(len(live))
def fd(x):
  while par[x]!=x: par[x]=par[par[x]]; x=par[x]
  return x
ed={}
for k,t in enumerate(TW):
  for a_,b_ in ((t[0],t[1]),(t[1],t[2]),(t[2],t[0])):
    e=(min(a_,b_),max(a_,b_))
    if e in ed:
      r1,r2=fd(ed[e]),fd(k)
      if r1!=r2: par[r1]=r2
    else: ed[e]=k
root=np.array([fd(k) for k in range(len(live))]); u,inv_,cnt=np.unique(root,return_inverse=True,return_counts=True)
cyl=P[I[live]][:,:,1].mean(1); ymin=np.full(len(u),9.0); np.minimum.at(ymin,inv_,cyl)
small=(cnt[inv_]<int(A[4]) if len(A)>4 else cnt[inv_]<80)&(ymin[inv_]>1.36)
loose=live[small]; print('loose pieces dropped',len(np.unique(root[small])),'faces',len(loose))
drop=np.r_[drop,loose]
np.save(A[2]+'.drop.npy',drop)
I[drop]=I[drop][:,:1]
a,o,z=sp(pr['indices']); BIN[o:o+z]=I.ravel().astype(DT[a['componentType']]).tobytes()
js=json.dumps(J,separators=(',',':')).encode(); js+=b' '*(-len(js)%4)
open(A[2],'wb').write(struct.pack('<III',0x46546C67,2,28+len(js)+len(BIN))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(BIN),0x004E4942)+bytes(BIN))
