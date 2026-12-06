# blender -b -P cool.py -- in.png out.png: his skin and linen (the cream class) toward a cool marble white
import bpy, sys, numpy as np, importlib.util
a=sys.argv[sys.argv.index("--")+1:]
spec=importlib.util.spec_from_file_location("png",__file__.rsplit("/",1)[0]+"/png.py"); png=importlib.util.module_from_spec(spec); spec.loader.exec_module(png)
im=bpy.data.images.load(a[0]); w,h=im.size; px=np.array(im.pixels[:],np.float32).reshape(h,w,4)[:,:,:3]
r,g,b=px[...,0],px[...,1],px[...,2]
gold=(b<0.5*r)&(g>0.45*r)&(r>0.35); red=(r>0.25)&(r>2*g)&(r>2*b); navy=(b>r+0.05)&(b>g)
cream=~gold&~red&~navy&(r>0.3)
lum=(0.3*r+0.59*g+0.11*b)[...,None]
# FLAT=0.5: its light and dark patches (Meshy's paint where neither painting saw) half-way to one even white
flat=float(__import__("os").environ.get("FLAT","0")); lum=lum*(1-flat)+flat*np.median(lum[cream])
cool=np.clip(lum*np.array([1.0,0.975,0.93])*1.08,0,1)
cool[...,2]=np.minimum(cool[...,2],cool[...,0]*0.93); cool[...,1]=np.minimum(cool[...,1],cool[...,0]*0.98)
out=np.where(cream[...,None],0.25*px+0.75*cool,px)
png.save(a[1],np.clip(out,0,1)); print("cream",cream.mean())
