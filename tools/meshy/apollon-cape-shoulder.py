"""apollon-cape-shoulder.py in.glb tex out.glb: his cape's side panel at the left shoulder tucked back behind it.

The user (07/12, six-angle board, left profile): "bring his cape back towards the back of the shoulder here." The
panel of cape hanging at his left shoulder (x past X0, y from Y0 to Y1) wrapped round the back of the deltoid. Its
vertices are drawn in towards his back (x by A of their reach past X0) and back (z by DZ); the band round the neck
above Y1 and the cloth in front (z above ZF) are held, and the change fades in and out over FADE.
Only vertices on cloth faces alone move. Paint is read from `tex`.

  blender -b --factory-startup --disable-autoexec --python tools/meshy/apollon-cape-shoulder.py -- in.glb out.png out.glb
"""
import json, os, struct, sys
import numpy as np
import bpy

A = sys.argv[sys.argv.index('--') + 1:]
b = open(A[0], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n])
BIN = bytearray(b[20 + n + 8:20 + n + 8 + struct.unpack('<I', b[20 + n:24 + n])[0]])
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
def sp(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return a, o, a['count'] * NC[a['type']] * np.dtype(DT[a['componentType']]).itemsize
def acc(i):
    a, o, z = sp(i); return np.frombuffer(bytes(BIN[o:o + z]), DT[a['componentType']]).reshape(a['count'], -1).copy()
def put(i, x):
    a, o, z = sp(i); BIN[o:o + z] = x.astype(DT[a['componentType']]).ravel().tobytes()
pr = J['meshes'][0]['primitives'][0]
P = acc(pr['attributes']['POSITION']).astype(float); U = acc(pr['attributes']['TEXCOORD_0']).astype(float)
I = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
im = bpy.data.images.load(A[1]); W, H = im.size; T = np.array(im.pixels[:], np.float32).reshape(H, W, 4)[::-1, :, :3]

f2 = lambda k, d: tuple(map(float, os.environ.get(k, d).split(',')))
Y0, Y1 = f2('YB', '1.20,1.50')
FADE = float(os.environ.get('FADE', '0.08')); ZB = float(os.environ.get('ZB', '-0.13'))

live = I[:, 0] != I[:, 1]
uvc = U[I].mean(1); tx = T[np.clip((uvc[:, 1] * H).astype(int), 0, H - 1), np.clip((uvc[:, 0] * W).astype(int), 0, W - 1)]
blue = live & (tx[:, 2] > tx[:, 0] * 1.4) & (tx[:, 2] > 0.15)
_, wid = np.unique(np.round(P * 1e5).astype(np.int64), axis=0, return_inverse=True); wid = wid.ravel(); NW = wid.max() + 1
WP = np.zeros((NW, 3)); np.add.at(WP, wid, P); WP /= np.bincount(wid, minlength=NW)[:, None]
onb = np.zeros(NW, bool); onm = np.zeros(NW, bool)
for f in np.nonzero(live)[0]: (onb if blue[f] else onm)[wid[I[f]]] = True
cloth = onb & ~onm

# his left shoulder: the cape's side panel there tucked in towards his back (x drawn in by A of its reach past X0, z
# back by DZ), so it falls behind the shoulder instead of covering it; the band round the neck above Y1 and the cloth
# in front (z above ZF) are held, and the change fades in from Y0 and out towards Y1
X0 = float(os.environ.get('X0', '0.16')); AX = float(os.environ.get('A', '0.5')); DZ = float(os.environ.get('DZ', '0.04'))
ZF = float(os.environ.get('ZF', '-0.08'))
ss = lambda t: (lambda u: u * u * (3 - 2 * u))(np.clip(t, 0, 1))
mv = cloth & (WP[:, 0] > X0) & (WP[:, 1] > Y0) & (WP[:, 1] < Y1)
x, y, z = WP[mv, 0], WP[mv, 1], WP[mv, 2]
k = ss((y - Y0) / FADE) * ss((Y1 - y) / FADE) * ss((ZF - z) / 0.06)
Q = WP.copy(); Q[mv, 0] = x - AX * (x - X0) * k; Q[mv, 2] = z - DZ * k
d = np.linalg.norm(Q - WP, axis=1)
print('moved', int((d > 1e-6).sum()), 'max', round(float(d.max()), 4))
P2 = P + (Q - WP)[wid]
put(pr['attributes']['POSITION'], P2.astype(np.float32))
if 'NORMAL' in pr['attributes']:
    N = acc(pr['attributes']['NORMAL']).astype(float)
    t = P2[I[live]]; fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    WN = np.zeros((NW, 3))
    for j in range(3): np.add.at(WN, wid[I[live]][:, j], fn)
    WN /= np.maximum(1e-12, np.linalg.norm(WN, axis=1))[:, None]
    m = (d > 1e-6)[wid]; N[m] = WN[wid[m]]
    put(pr['attributes']['NORMAL'], N.astype(np.float32))
a = J['accessors'][pr['attributes']['POSITION']]; a['min'] = P2.min(0).tolist(); a['max'] = P2.max(0).tolist()
js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(A[2], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(BIN)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(BIN), 0x004E4942) + bytes(BIN))
print('wrote', A[2])
