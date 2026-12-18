"""Add the animations of one .glb to another, its nodes matched by name, without touching anything already in it: the
target's JSON and binary kept as they are, the new samplers' data appended to its buffer (Osiris's hand-keyed attack
added to his packed model, his validated walk left byte for byte, 16/12).
Usage: python3 tools/meshy/glbaddanim.py target.glb anims.glb out.glb"""
import json, struct, sys

def read(path):
    b = open(path, 'rb').read()
    assert b[:4] == b'glTF'
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    off = 20 + n
    m = struct.unpack('<I', b[off:off + 4])[0]
    assert b[off + 4:off + 8] == b'BIN\0'
    return j, bytearray(b[off + 8:off + 8 + m])

def write(path, j, bin_):
    js = json.dumps(j, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    bin_ += b'\0' * (-len(bin_) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_)
    with open(path, 'wb') as f:
        f.write(b'glTF' + struct.pack('<II', 2, total))
        f.write(struct.pack('<I', len(js)) + b'JSON' + js)
        f.write(struct.pack('<I', len(bin_)) + b'BIN\0' + bytes(bin_))

if __name__ == '__main__':
    tgt, src, out = sys.argv[1:4]
    T, tb = read(tgt)
    S, sb = read(src)
    names = {n.get('name'): i for i, n in enumerate(T['nodes'])}
    have = {a.get('name') for a in T.get('animations', [])}
    acc_map = {}
    def accessor(i):
        if i in acc_map: return acc_map[i]
        a = dict(S['accessors'][i]); v = S['bufferViews'][a['bufferView']]
        while len(tb) % 4: tb.append(0)
        start = len(tb)
        tb.extend(sb[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
        nv = {'buffer': 0, 'byteOffset': start, 'byteLength': v['byteLength']}
        if 'byteStride' in v: nv['byteStride'] = v['byteStride']
        T['bufferViews'].append(nv)
        a['bufferView'] = len(T['bufferViews']) - 1
        T['accessors'].append(a)
        acc_map[i] = len(T['accessors']) - 1
        return acc_map[i]
    for anim in S.get('animations', []):
        assert anim.get('name') not in have, 'already there: %s' % anim.get('name')
        samplers = [{**s, 'input': accessor(s['input']), 'output': accessor(s['output'])} for s in anim['samplers']]
        channels = []
        for c in anim['channels']:
            name = S['nodes'][c['target']['node']].get('name')
            assert name in names, 'no node %s in the target' % name
            channels.append({'sampler': c['sampler'], 'target': {**c['target'], 'node': names[name]}})
        T.setdefault('animations', []).append({'name': anim.get('name'), 'samplers': samplers, 'channels': channels})
        print('ADDED', anim.get('name'), len(channels), 'channels')
    T['buffers'][0]['byteLength'] = len(tb) + (-len(tb) % 4)
    write(out, T, tb)
