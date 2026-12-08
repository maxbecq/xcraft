"""apollon-cloth-mask.py in.glb out.glb: flags Apollon's tunic (the user, 08/12: « les parties sous vêtements : ses
épaules, son torse et son pagne » apart from « les parties nues : bras, avant-bras, mollets ») in a `_CLOTH` vertex
attribute (1 tunic, 0 bare skin), read by the game's shader (src/render/models.ts apollonSkin). His paint does not tell
them apart (Meshy painted both the same peach), so the mask comes from his rig and his rest shape: a vert led by his
trunk's bones is tunic, below its neckline; one led by a thigh is tunic above the hem; his arms, neck, head, calves and
feet are bare. Run with Blender's python (numpy): /Applications/Blender.app/Contents/Resources/*/python/bin/python3.*
"""
import json, os, struct, sys
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import gltf_nodes as g

HEM = float(os.environ.get('HEM', 0.74))  # his skirt's hem, model metres (he is 1.9 high)
NECK = float(os.environ.get('NECK', 1.47))  # his neckline
TRUNK = {'Hips', 'Spine', 'Spine01', 'Spine02', 'LeftShoulder', 'RightShoulder'}
THIGH = {'LeftUpLeg', 'RightUpLeg'}

src, dst = sys.argv[1:3]
J, BIN = g.load(src)
prim = J['meshes'][0]['primitives'][0]
at = prim['attributes']
P = g.acc(J, BIN, at['POSITION'])
JO = g.acc(J, BIN, at['JOINTS_0']).astype(int)
WE = g.acc(J, BIN, at['WEIGHTS_0'])
names = [J['nodes'][j]['name'] for j in J['skins'][0]['joints']]
lead = [names[JO[i, int(np.argmax(WE[i]))]] for i in range(len(P))]
y = P[:, 1]
cloth = np.array([(n in TRUNK and y[i] < NECK) or (n in THIGH and y[i] > HEM) for i, n in enumerate(lead)], np.float32)
print('cloth', int(cloth.sum()), 'of', len(cloth))

# appended as its own buffer view at the end of the one buffer (4-byte aligned)
assert '_CLOTH' not in at, 'already masked: run it on the glb without _CLOTH'
data = cloth.tobytes()
pad = (-len(BIN)) % 4
off = len(BIN) + pad
BIN = BIN + b'\0' * pad + data
J['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data)})
J['accessors'].append({'bufferView': len(J['bufferViews']) - 1, 'componentType': 5126, 'count': len(cloth), 'type': 'SCALAR', 'min': [float(cloth.min())], 'max': [float(cloth.max())]})
at['_CLOTH'] = len(J['accessors']) - 1
J['buffers'][0]['byteLength'] = len(BIN)

js = json.dumps(J, separators=(',', ':')).encode()
js += b' ' * ((-len(js)) % 4)
BIN += b'\0' * ((-len(BIN)) % 4)
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(BIN)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(BIN), 0x004E4942) + BIN
open(dst, 'wb').write(out)
print('wrote', dst, len(out))
