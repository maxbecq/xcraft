"""python3 tools/meshy/glbtexture.py IN.glb TEX.png OUT.glb [QUALITY] : replace the GLB's single webp image with TEX (lossless, so no other texel shifts), every other byte kept (meshopt views shifted)."""
import json, struct, sys, io
from PIL import Image
src, tex, dst = sys.argv[1:4]
b = open(src, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl])
bo = 20 + jl; bl = struct.unpack('<I', b[bo:bo + 4])[0]; bin_ = b[bo + 8:bo + 8 + bl]
img = j['images'][0]; assert img['mimeType'] == 'image/webp'; vi = img['bufferView']
buf = io.BytesIO(); q = sys.argv[4:]  # a quality: lossy WebP at it
Image.open(tex).convert('RGB').save(buf, 'WEBP', **({'quality': int(q[0])} if q else {'lossless': True}), method=6); new = buf.getvalue()
views = j['bufferViews']; old = views[vi]; delta = len(new) - old['byteLength']
pad = (-delta) % 4; new += b'\0' * pad; delta += pad
out = bin_[:old.get('byteOffset', 0)] + new + bin_[old.get('byteOffset', 0) + old['byteLength']:]
o0 = old.get('byteOffset', 0); assert old.get('buffer', 0) == 0
for i, v in enumerate(views):  # shift everything after the image in buffer 0, meshopt-compressed views included
    if i != vi and v.get('buffer', 0) == 0 and v.get('byteOffset', 0) > o0: v['byteOffset'] += delta
    m = v.get('extensions', {}).get('EXT_meshopt_compression')
    if m and m.get('buffer', 0) == 0 and m.get('byteOffset', 0) > o0: m['byteOffset'] += delta
old['byteLength'] = len(new) - pad
j['buffers'][0]['byteLength'] = len(out)
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4); out += b'\0' * ((-len(out)) % 4)
g = struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(js) + 8 + len(out)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(out), b'BIN\0') + out
open(dst, 'wb').write(g); print(len(b), '->', len(g))
