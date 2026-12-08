"""glscale.py in.glb out.glb k: the whole model k times bigger, every node's translation, every mesh's POSITION, the
skins' inverse bind matrices' translations and the clips' translations scaled (W' = S W S^-1, so the skinning holds)."""
import json, struct, sys, numpy as np
src, dst, k = sys.argv[1], sys.argv[2], float(sys.argv[3])
b = open(src, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n])
BIN = bytearray(b[20 + n + 8:20 + n + 8 + struct.unpack('<I', b[20 + n:24 + n])[0]])
def view(i):
    a = J['accessors'][i]; assert a['componentType'] == 5126 and 'sparse' not in a
    v = J['bufferViews'][a['bufferView']]; assert v.get('byteStride', 0) in (0, {'VEC3': 12, 'MAT4': 64}[a['type']])
    o = v.get('byteOffset', 0) + a.get('byteOffset', 0); c = {'VEC3': 3, 'MAT4': 16}[a['type']]
    return np.frombuffer(BIN, np.float32, a['count'] * c, o).reshape(a['count'], c)
done = set()
def scale(i, cols):
    if i in done: return
    done.add(i); x = view(i).copy(); x[:, cols] *= k
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    BIN[o:o + x.nbytes] = x.astype(np.float32).tobytes()
    if 'min' in a and len(a['min']) == x.shape[1]: a['min'], a['max'] = x.min(0).tolist(), x.max(0).tolist()
for nd in J['nodes']:
    if 'translation' in nd: nd['translation'] = [t * k for t in nd['translation']]
    assert 'matrix' not in nd
for m in J['meshes']:
    for p in m['primitives']:
        scale(p['attributes']['POSITION'], [0, 1, 2])
        for t in p.get('targets', []): scale(t['POSITION'], [0, 1, 2])
for s in J.get('skins', []): scale(s['inverseBindMatrices'], [12, 13, 14])  # column-major: the translation is 12..14
for an in J.get('animations', []):
    for c in an['channels']:
        if c['target']['path'] == 'translation': scale(an['samplers'][c['sampler']]['output'], [0, 1, 2])
js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(dst, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(BIN)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(BIN), 0x004E4942) + bytes(BIN))
print('scaled', k, 'accessors', len(done))
