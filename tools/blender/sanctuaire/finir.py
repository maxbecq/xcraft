"""The temples' finished paint (backlog 690), from the image tool's repaint of habiller.py's base: how far its edges moved is
measured and printed, its background is cut from the chipped outlines, its tone brought to the board's.
finir.py <racines|porte> <repaint.png> <base.png> <habiller's .png, its alpha> <out.png, for temples.py>"""
import sys; import numpy as np; from PIL import Image, ImageFilter
n,paint,base,hab,out=sys.argv[1:6]
b=Image.open(base).convert('RGB'); a=Image.open(paint).convert('RGB'); print(n, a.size)
if a.size!=b.size: a=a.resize(b.size,Image.LANCZOS)
g=lambda i: np.asarray(i.convert('L').filter(ImageFilter.FIND_EDGES).filter(ImageFilter.GaussianBlur(1.5)),np.float32)
A,B=g(a),g(b); al=np.asarray(Image.open(hab).getchannel('A'),np.float32)/255
T=96; res=[]
for y in range(0,B.shape[0]-T,T//2):
    for x in range(0,B.shape[1]-T,T//2):
        if al[y:y+T,x:x+T].mean()<.6: continue
        p,q=(k[y:y+T,x:x+T]-k[y:y+T,x:x+T].mean() for k in (A,B)); w=np.outer(np.hanning(T),np.hanning(T))
        f=np.fft.ifft2(np.fft.fft2(p*w)*np.conj(np.fft.fft2(q*w))).real; i,j=np.unravel_index(f.argmax(),f.shape)
        i,j=(i+T//2)%T-T//2,(j+T//2)%T-T//2; res.append((i,j,x,y))
r=np.array(res); d=np.hypot(r[:,0],r[:,1]); print('median shift',np.median(r[:,:2],0),'median distance %.1f px, 90%% %.1f px'%(np.median(d),np.percentile(d,90)))
from scipy import ndimage as nd
c=np.asarray(a).astype(float); bg=np.median(c[:40,:40].reshape(-1,3),0); fond=np.abs(c-bg).max(2)<12
mer,_=nd.label(fond&True); mer=mer==mer[5,5]; mer=nd.binary_dilation(mer,iterations=2)&(al>0)&(nd.distance_transform_edt(al>0)<7)
i=nd.distance_transform_edt(mer|(al==0),return_distances=False,return_indices=True); c[mer]=c[i[0],i[1]][mer]; al=np.where(mer,0,al); print('chipped',int(mer.sum()),'px')
# stone's and grass's gains, to the board's own
ka,kb=[np.array(k) for k in {'racines':((.96,1.06,1.14),(.72,.85,1.0)),'porte':((.77,.8,.8),(.68,.74,.82))}[n]]
v=np.clip((c[...,1:2]/np.maximum(c[...,2:3],1)-1.1)/.5,0,1); c=np.clip(c*(ka*(1-v)+kb*v),0,255); a=c.astype(np.uint8)
o=np.dstack([np.asarray(a),(al*255).astype(np.uint8)]); Image.fromarray(o,'RGBA').save(out)
