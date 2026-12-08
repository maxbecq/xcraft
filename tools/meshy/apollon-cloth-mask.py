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
# a tank top (the user, 08/12: « enlever la tunique du haut des épaules … c'est comme un débardeur »): above his armpits
# its armholes: from WIDE either side of his trunk's middle at his armpits up to STRAP at his neckline, his shoulders
# bare outside them
ARMPIT = float(os.environ.get('ARMPIT', 1.36))
WIDE = float(os.environ.get('WIDE', 0.2))
STRAP = float(os.environ.get('STRAP', 0.12))
# his flanks under his armpits led by his upper arms' bones: tunic too where they lie against his trunk (the user, 08/12:
# « cette partie latérale du buste sous l'aisselle doit également être en tunique »), his arms themselves further out
FLANK = float(os.environ.get('FLANK', 0.2))
# the skirt's mask reaches a little below its hem: the shader cuts it there sharp, at HEM (the user, 08/12: the mask
# « ne s'arrête pas net au bord de la tunique »); interpolated between verts, its edge faded over a whole triangle
HEM_PAD = float(os.environ.get('HEM_PAD', 0.06))
ARM = {'LeftArm', 'RightArm', 'LeftShoulder', 'RightShoulder'}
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
cx = float(np.median(P[[i for i, n in enumerate(lead) if n == 'Spine'], 0]))  # his trunk's middle
side = np.abs(P[:, 0] - cx)
hole = WIDE + (STRAP - WIDE) * np.clip((y - ARMPIT) / (NECK - ARMPIT), 0, 1)
N = g.acc(J, BIN, at['NORMAL'])
out = np.sign(P[:, 0] - cx) * N[:, 0]  # his flank faces out, his arm's inner side in, toward him
cloth = np.array([(n in TRUNK and y[i] < NECK and (y[i] < ARMPIT or side[i] < hole[i])) or (n in ARM and y[i] < ARMPIT and side[i] < FLANK and out[i] > -0.2) or (n in THIGH and y[i] > HEM - HEM_PAD) for i, n in enumerate(lead)], np.float32)
print('trunk middle x', round(cx, 4))
print('cloth', int(cloth.sum()), 'of', len(cloth))

if '_CLOTH' in at:  # masked before: its values rewritten in place
    acc = J['accessors'][at['_CLOTH']]
    o = J['bufferViews'][acc['bufferView']].get('byteOffset', 0) + acc.get('byteOffset', 0)
    BIN = BIN[:o] + cloth.tobytes() + BIN[o + len(cloth) * 4:]
    acc['min'], acc['max'] = [float(cloth.min())], [float(cloth.max())]
else:  # appended as its own buffer view at the end of the one buffer (4-byte aligned)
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
