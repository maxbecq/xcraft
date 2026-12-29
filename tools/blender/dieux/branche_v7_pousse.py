# The growth's pictures on the bones the other movements gave (their weights untouched): each bone's matrix by least squares, any shape (it swells and shortens)
import numpy as np, json, sys
w=np.load('essai-poids.npz'); pt=np.load('branche-v7-points.npz',allow_pickle=True); S=float(pt['echelle']); D=np.load('poses/construction.npz'); g=lambda a:np.stack([a[...,0],a[...,2],-a[...,1]],-1)*S
X=np.concatenate([g(D['bois'].astype(float)),g(D['cartes'].astype(float)).reshape(len(D['t']),-1,3)],1); J=w['os'].astype(int); W=w['poids']/255; P=w['place'].astype(float); N=len(P); B=J.max()+1; F=len(X); NW=int(w['bois'])
one=np.c_[P,np.ones(N)]; Phi=np.zeros((N,4*B),np.float32)
for a in range(4): Phi[np.arange(N)[:,None],J[:,a][:,None]*4+np.arange(4)]+=(W[:,a][:,None]*one).astype(np.float32)
use=np.ones(N); A=(Phi.T@(Phi*use[:,None])).astype(float); R=((Phi*use[:,None]).T@X.transpose(1,0,2).reshape(N,-1).astype(np.float32)).astype(float)
lam=float(sys.argv[1]) if len(sys.argv)>1 else 1e-3
M=np.linalg.solve(A+lam*np.eye(4*B),R); V=(Phi@M.astype(np.float32)).reshape(N,F,3).transpose(1,0,2); E=np.linalg.norm(V-X,axis=2)
for f in range(0,F,6): print('k %.2f bois moyen %.3f 99%% %.3f max %.2f | feuilles moyen %.3f 99%% %.3f'%(D['t'][f],E[f,:NW].mean(),np.quantile(E[f,:NW],.99),E[f,:NW].max(),E[f,NW:].mean(),np.quantile(E[f,NW:],.99)), 'coef max %.1f'%np.abs(M.reshape(B,4,F,3)[:,:3,f]).max())
M=M.reshape(B,4,F,3); b=open('essai.bin','rb').read(); n=int(np.frombuffer(b[:4],'u4')[0]); h=json.loads(b[4:4+n]); o=4+n; cen=np.frombuffer(b[o:o+h['os']*12],'<f4').reshape(-1,3).astype(float); assert h['os']==B and all(c['nom']!='construction' for c in h['clips'])
T=M[:,3]+np.einsum('bifk,bi->bfk',M[:,:3],cen)
arr=np.concatenate([np.clip(np.round(M[:,:3].transpose(2,0,1,3).reshape(F,B,9)*8192),-32767,32767),np.clip(np.round(T.transpose(1,0,2)*4096),-32767,32767)],2).astype('<i2')
h['clips'].append(dict(nom='construction',images=F,t=[round(float(x),4) for x in D['t']])); head=json.dumps(h).encode(); head+=b' '*(-len(head)%4)
open('essai-pousse.bin','wb').write(np.uint32(len(head)).tobytes()+head+b[o:]+arr.tobytes()); print('ECRIT', len(head)+4+len(b)-o+arr.nbytes)
