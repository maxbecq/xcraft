# fix.py in.glb out.glb: the shield's UV disc recentred on the texture's motif (it sat left of it and smaller, the meander cut on one side)
import json,struct,sys,numpy as np
A=sys.argv[sys.argv.index("--")+1:]
b=open(A[0],'rb').read(); n=struct.unpack('<I',b[12:16])[0]; J=json.loads(b[20:20+n]); bo=20+n; bl=struct.unpack('<I',b[bo:bo+4])[0]; BIN=bytearray(b[bo+8:bo+8+bl])
p=[p for m in J['meshes'] for p in m['primitives'] if J['materials'][p['material']]['name']=='bouclier'][0]
a=J['accessors'][p['attributes']['TEXCOORD_0']]; v=J['bufferViews'][a['bufferView']]; assert a['componentType']==5126 and not v.get('byteStride')
o=v.get('byteOffset',0)+a.get('byteOffset',0); U=np.frombuffer(bytes(BIN[o:o+a['count']*8]),np.float32).reshape(-1,2).astype(np.float64)
c=(U.min(0)+U.max(0))/2; r=((U.max(0)-U.min(0))/2).mean(); print('uv disc',c,r)
U2=(np.array([0.4995,0.501])+(U-c)*(0.497/r)).astype(np.float32); print('new',U2.min(0),U2.max(0))
BIN[o:o+a['count']*8]=U2.tobytes()
if 'min' in a: a['min']=U2.min(0).tolist(); a['max']=U2.max(0).tolist()
js=json.dumps(J,separators=(',',':')).encode()
while len(js)%4: js+=b' '
out=struct.pack('<III',0x46546C67,2,12+8+len(js)+8+len(BIN))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(BIN),0x004E4942)+bytes(BIN)
open(A[1],'wb').write(out); print('wrote',len(out),'was',len(b))
