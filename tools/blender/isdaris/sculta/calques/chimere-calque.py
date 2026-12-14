# Calque de la Chimère : vue de dessus générée (codex-imagegen, 14/12) -> chimere-dessus.png (418 px, noir fond, blanc marbre, bleu gorge, cyan liseré).
# blender -b --factory-startup -P chimere-calque.py ; source : xcraft-revues/isdaris/sculta-1412/chimere-vues/chimere-dessus.png (hors dépôt).
import bpy, os, numpy as np
SRC = "/Users/keub/Documents/INFORMATIQUE/xcraft-revues/isdaris/sculta-1412/chimere-vues/chimere-dessus.png"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "chimere-dessus.png")
im=bpy.data.images.load(SRC); w,h=im.size; a=np.array(im.pixels[:]).reshape(h,w,4)[::-1,:,:3]*255
r,g,b=a[...,0],a[...,1],a[...,2]
# fond : interpolation bilinéaire des coins
bgL=np.linspace(a[8,8],a[h-8,8],h); bgR=np.linspace(a[8,w-8],a[h-8,w-8],h)
t=np.linspace(0,1,w)[None,:,None]; bg=bgL[:,None,:]*(1-t)+bgR[:,None,:]*t
d=np.abs(a-bg).max(-1)
blue=(b-r>70)&(r<120); cyan=(g>170)&(b>200)&(r<190)&(b-r>50)
m=(d>9)|blue|cyan
def er(m,n):
    for _ in range(n): m=m&np.roll(m,1,0)&np.roll(m,-1,0)&np.roll(m,1,1)&np.roll(m,-1,1)
    return m
def di(m,n):
    for _ in range(n): m=m|np.roll(m,1,0)|np.roll(m,-1,0)|np.roll(m,1,1)|np.roll(m,-1,1)
    return m
m=er(di(m,3),3); m=di(er(m,2),2)
lab=np.zeros((h,w),np.uint8); lab[m]=1; lab[m&blue]=2; lab[m&cyan]=3
m=lab>0
# moyeu retiré : nacelles, capsule, rayons (modelés à part)
for x0,x1,y0,y1 in [(290,410,490,695),(822,932,490,695),(535,712,425,800),(395,845,570,615)]: m[y0:y1,x0:x1]=False
def er(m,n):
    for _ in range(n): m=m&np.roll(m,1,0)&np.roll(m,-1,0)&np.roll(m,1,1)&np.roll(m,-1,1)
    return m
def di(m,n):
    for _ in range(n): m=m|np.roll(m,1,0)|np.roll(m,-1,0)|np.roll(m,1,1)|np.roll(m,-1,1)
    return m
m=er(di(m,7),7)
yy,xx=np.mgrid[0:h,0:w]; rr=np.hypot(xx-621,yy-625); th=np.arctan2(yy-625,xx-621)
for x0,x1,y0,y1 in [(290,410,490,695),(822,932,490,695)]:
    bx=np.zeros_like(m); bx[y0:y1,x0:x1]=True; m|=bx&(rr>=312)   # anneau derrière les nacelles
# trous des veines : remplissage depuis le bord (sur grille réduite)
k=3; ms=m[1::k,1::k]; L=lab[1::k,1::k].copy()
bg=np.zeros_like(ms); bg[0,:]=bg[-1,:]=bg[:,0]=bg[:,-1]=True; bg&=~ms
while True:
    n=(bg|np.roll(bg,1,0)|np.roll(bg,-1,0)|np.roll(bg,1,1)|np.roll(bg,-1,1))&~ms
    if (n==bg).all(): break
    bg=n
ring=~bg
# contour extérieur lissé (bord bruité par les ombres) : rayon max par angle, médiane glissante
ys,xs=np.nonzero(ring); R=np.hypot(xs-621/k,ys-625/k); A=((np.degrees(np.arctan2(ys-625/k,xs-621/k))+360)%360).astype(int)
ro=np.zeros(360)
np.maximum.at(ro,A,R)
ros=np.array([np.median(np.take(ro,range(i-6,i+7),mode='wrap')) for i in range(360)])
Y,X=np.mgrid[0:ring.shape[0],0:ring.shape[1]]; RR=np.hypot(X-621/k,Y-625/k); AA=((np.degrees(np.arctan2(Y-625/k,X-621/k))+360)%360).astype(int)
dro=np.array([np.median(np.take(ro,range(i-20,i+21),mode='wrap')) for i in range(360)])
cote=np.zeros(360,bool); cote[:70]=True; cote[290:]=True          # flanc droit, bord bruité par l ombre
ros[cote]=dro[cote]
ring&=RR<=ros[AA]+0.5
ring|=cote[AA]&(RR<=ros[AA])&(RR>=ros[AA]-14)
ring=di(er(ring,1),1)
# composante principale seulement
seed=np.zeros_like(ring); hh,ww=ring.shape; seed[int(110/k),int(640/k)]=True
c=seed&ring
while True:
    n=(c|np.roll(c,1,0)|np.roll(c,-1,0)|np.roll(c,1,1)|np.roll(c,-1,1))&ring
    if (n==c).all(): break
    c=n
out=np.zeros_like(L); out[c]=1; out[c&(L==2)]=2; out[c&(L==3)]=3
pal=np.array([[0,0,0,1],[1,1,1,1],[0,.25,1,1],[0,1,1,1]],np.float32)
img=bpy.data.images.new('c',ww,hh); img.pixels[:]=pal[out][::-1].ravel(); img.filepath_raw=OUT; img.file_format='PNG'; img.save()
print('calque',ww,hh,(out>0).sum())
