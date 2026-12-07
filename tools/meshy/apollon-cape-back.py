"""apollon-cape-back.py in.glb tex out.glb: the back of his cape carried up behind the shield with the folds it has lower down.

The user (07/12, six-angle board, back view): "this 'pocket' under the shield should not exist, the cape should rise
behind the shield with the same folds as below." Meshy left a round disc of smooth cloth behind the shield, its lower
lip (about YL high) hanging below the shield's rim, the folds starting from that lip. Deleting the disc bares the back,
so it is kept and lifted: in the band x in XR, the cape's vertices move up by LIFT * w(y), w rising from 0 at Y0 to 1
at the lip and back to 0 at the shoulders (Y1). The lip goes up behind the shield and the folds below stretch up after
it; the shoulders and the hem stay where they were, and the change fades out at the band's sides (FADE).
Only vertices on cloth faces alone, behind the body (z < ZB), move, and only in y. Paint is read from `tex`.

  blender -b --factory-startup --disable-autoexec --python tools/meshy/apollon-cape-back.py -- in.glb out.png out.glb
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
XR = f2('XR', '-0.22,0.42'); Y0, Y1 = f2('YB', '0.70,1.60')
FADE = float(os.environ.get('FADE', '0.12')); ZB = float(os.environ.get('ZB', '-0.13'))

live = I[:, 0] != I[:, 1]
uvc = U[I].mean(1); tx = T[np.clip((uvc[:, 1] * H).astype(int), 0, H - 1), np.clip((uvc[:, 0] * W).astype(int), 0, W - 1)]
blue = live & (tx[:, 2] > tx[:, 0] * 1.4) & (tx[:, 2] > 0.15)
_, wid = np.unique(np.round(P * 1e5).astype(np.int64), axis=0, return_inverse=True); wid = wid.ravel(); NW = wid.max() + 1
WP = np.zeros((NW, 3)); np.add.at(WP, wid, P); WP /= np.bincount(wid, minlength=NW)[:, None]
onb = np.zeros(NW, bool); onm = np.zeros(NW, bool)
for f in np.nonzero(live)[0]: (onb if blue[f] else onm)[wid[I[f]]] = True
cloth = onb & ~onm & (WP[:, 2] < ZB)

# the disc's lower lip lifted up behind the shield, the folds below stretched up after it: a vertex at height y
# goes up by LIFT * w(y), w rising from 0 at Y0 to 1 at the lip (YL) and back to 0 at the shoulders (Y1)
YL = float(os.environ.get('YL', '0.99')); LIFT = float(os.environ.get('LIFT', '0.2'))
ss = lambda t: (lambda u: u * u * (3 - 2 * u))(np.clip(t, 0, 1))
mv = cloth & (WP[:, 1] > Y0) & (WP[:, 1] < Y1) & (WP[:, 0] > XR[0]) & (WP[:, 0] < XR[1])
y = WP[mv, 1]; x = WP[mv, 0]
w = np.where(y < YL, ss((y - Y0) / (YL - Y0)), ss((Y1 - y) / (Y1 - YL)))
kx = ss((x - XR[0]) / FADE) * ss((XR[1] - x) / FADE)
Q = WP.copy(); Q[mv, 1] = y + LIFT * w * kx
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
