"""glb-drop-unread.py in.glb out.glb: a glb without the buffer views nothing reads.

A texture replaced by appending its new jpeg (apollon-cape-clean.py) leaves the old one's bytes in the file. This
rewrites the buffer with only the views an accessor, an image or a sparse accessor points at, and checks that every
one of them comes out byte for byte the same.
"""
import json, struct, sys


def read(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    start = 20 + n
    size = struct.unpack('<I', b[start:start + 4])[0]
    return json.loads(b[20:20 + n]), b[start + 8:start + 8 + size]


def views_read(j):
    used = {a['bufferView'] for a in j.get('accessors', []) if 'bufferView' in a}
    used |= {im['bufferView'] for im in j.get('images', []) if 'bufferView' in im}
    for a in j.get('accessors', []):
        s = a.get('sparse')
        if s:
            used |= {s['indices']['bufferView'], s['values']['bufferView']}
    return used


def main(src, dst):
    j, data = read(src)
    assert len(j['buffers']) == 1, 'one buffer only'
    assert 'KHR_draco_mesh_compression' not in j.get('extensionsUsed', []) and 'EXT_meshopt_compression' not in j.get('extensionsUsed', []), 'compressed views are read from extensions: not handled'
    used = views_read(j)
    old = [data[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in j['bufferViews']]
    out, remap, views, dropped = bytearray(), {}, [], 0
    for i, v in enumerate(j['bufferViews']):
        if i not in used:
            dropped += v['byteLength']
            continue
        while len(out) % 4:
            out.append(0)
        remap[i] = len(views)
        views.append({**v, 'byteOffset': len(out)})
        out += old[i]
    while len(out) % 4:
        out.append(0)
    for a in j.get('accessors', []):
        if 'bufferView' in a:
            a['bufferView'] = remap[a['bufferView']]
        s = a.get('sparse')
        if s:
            s['indices']['bufferView'] = remap[s['indices']['bufferView']]
            s['values']['bufferView'] = remap[s['values']['bufferView']]
    for im in j.get('images', []):
        if 'bufferView' in im:
            im['bufferView'] = remap[im['bufferView']]
    j['bufferViews'] = views
    j['buffers'][0]['byteLength'] = len(out)
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    blob = struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + bytes(out)
    open(dst, 'wb').write(blob)
    # Self-check: what is still read is the same bytes.
    j2, d2 = read(dst)
    for i, k in remap.items():
        v = j2['bufferViews'][k]
        assert d2[v['byteOffset']:v['byteOffset'] + v['byteLength']] == old[i], f'view {i} changed'
    print(f'{len(views)} views kept, {len(old) - len(views)} dropped ({dropped} bytes), {len(blob)} bytes written')


if __name__ == '__main__':
    main(*sys.argv[1:3])
