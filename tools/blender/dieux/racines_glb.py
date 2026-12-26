"""Puts a repainted colour texture back into the Branche's .glb (the other images, the mesh and its compression are kept as they are).

  python3 racines_glb.py <in.glb> <painted.png> <out.glb>
"""
import io, json, struct, sys
from PIL import Image
src, png, dst = sys.argv[1:4]
b = open(src, 'rb').read()
jl = struct.unpack_from('<I', b, 12)[0]
j = json.loads(b[20:20 + jl]); base = 20 + jl + 8
im = next(i for i in j['images'] if i['name'].endswith('-diffuse'))
view = j['bufferViews'][im['bufferView']]
old, room = view.get('byteOffset', 0), view['byteLength']
o = io.BytesIO(); Image.open(png).convert('RGB').save(o, 'WEBP', quality=94, method=6)
new = o.getvalue(); size = len(new); new += bytes(-len(new) % 4)
grow = len(new) - (room + -room % 4)  # what follows the image moves by as much
for v in j['bufferViews']:
    for w in (v, v.get('extensions', {}).get('EXT_meshopt_compression', {})):
        if w.get('buffer') == 0 and w.get('byteOffset', 0) > old: w['byteOffset'] += grow
view['byteLength'] = size
data = b[base:base + struct.unpack_from('<I', b, 20 + jl)[0]]
data = data[:old] + new + data[old + room + -room % 4:]
assert len(data) % 4 == 0
j['buffers'][0]['byteLength'] = len(data)
js = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode(); js += b' ' * (-len(js) % 4)
open(dst, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(data)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(data), 0x004E4942) + data)
print(im['name'], room, '->', size, 'bytes')
