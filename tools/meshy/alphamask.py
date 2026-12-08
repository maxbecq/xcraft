"""Sets alphaMode MASK (cutoff 0.5) on the named materials of a .glb, in place: Blender 4.2+ exports an alpha-tested
material (grass tufts, leaf cards) as BLEND, which three sorts and draws without depth writes.
Usage: python3 tools/meshy/alphamask.py model.glb material [material ...]
"""
import json
import struct
import sys

path, names = sys.argv[1], set(sys.argv[2:])
b = open(path, 'rb').read()
n = struct.unpack('<I', b[12:16])[0]
j = json.loads(b[20:20 + n])
rest = b[20 + n:]
hit = 0
for m in j['materials']:
    if m.get('name') in names:
        m['alphaMode'] = 'MASK'
        m['alphaCutoff'] = 0.5
        hit += 1
s = json.dumps(j, separators=(',', ':')).encode()
s += b' ' * (-len(s) % 4)
out = b[:8] + struct.pack('<I', 12 + 8 + len(s) + len(rest)) + struct.pack('<I', len(s)) + b'JSON' + s + rest
open(path, 'wb').write(out)
print(path, 'MASK on', hit, 'materials')
assert hit == len(names), 'a material was not found'
