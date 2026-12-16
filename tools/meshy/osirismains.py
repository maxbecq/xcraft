"""Osiris v10's fists, cuffs, crook and flail bound to his hands (the user 16/12 on his blow: « Lorsqu'il monte les
bras, il faut que ses accessoires montent [avec] afin d'éviter de tordre l'avant bras et le poignet »). Meshy's auto-rig
weighted his fists to his thighs and the crook and flail to his chest and shoulders, so they stayed put as his arms
rose. Each fist and cuff now follows the hand on its side; the crook and flail, crossed in both fists, follow both
hands half and half. Only the skin's weights are rewritten, in place: the clips, the mesh and the rest are left byte
for byte. Front-facing glTF (+Z ahead, +X his left); the headdress's stripes, behind his head, keep their weights.
Usage: python3 tools/meshy/osirismains.py in.glb out.glb"""
import json, struct, sys

CT = {5121: 'B', 5123: 'H', 5126: 'f'}
SIZE = {'B': 1, 'H': 2, 'f': 4}


def read(path):
    b = open(path, 'rb').read()
    assert b[:4] == b'glTF'
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    off = 20 + n
    m = struct.unpack('<I', b[off:off + 4])[0]
    return j, bytearray(b[off + 8:off + 8 + m]), b


def rows(j, bin_, ai, n):
    a = j['accessors'][ai]
    bv = j['bufferViews'][a['bufferView']]
    f = CT[a['componentType']]
    assert bv.get('byteStride', SIZE[f] * n) == SIZE[f] * n, 'interleaved'
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    return off, f, a['count']


if __name__ == '__main__':
    src, out = sys.argv[1:3]
    j, bin_, raw = read(src)
    names = [n.get('name') for n in j['nodes']]
    joints = [names[k] for k in j['skins'][0]['joints']]
    L, R = joints.index('LeftHand'), joints.index('RightHand')
    done = {}
    for mesh in j['meshes']:
        for p in mesh['primitives']:
            mat = j['materials'][p['material']]['name']
            if mat not in ('poing', 'poing.001', 'or-manchette', 'osiris_accessoires'):
                continue
            po, pf, n = rows(j, bin_, p['attributes']['POSITION'], 3)
            jo, jf, _ = rows(j, bin_, p['attributes']['JOINTS_0'], 4)
            wo, wf, _ = rows(j, bin_, p['attributes']['WEIGHTS_0'], 4)
            assert pf == 'f' and wf == 'f'
            k = 0
            for i in range(n):
                x, y, z = struct.unpack_from('<3f', bin_, po + 12 * i)
                if mat == 'osiris_accessoires':
                    if z < 0.05:  # (behind: the headdress)
                        continue
                    js, ws = (L, R, 0, 0), (0.5, 0.5, 0, 0)
                else:
                    js, ws = ((L if x > 0 else R), 0, 0, 0), (1, 0, 0, 0)
                struct.pack_into('<4' + jf, bin_, jo + SIZE[jf] * 4 * i, *js)
                struct.pack_into('<4f', bin_, wo + 16 * i, *ws)
                k += 1
            done[mat] = (k, n)
    print(done)
    assert set(done) == {'poing', 'poing.001', 'or-manchette', 'osiris_accessoires'}
    jl = struct.unpack('<I', raw[12:16])[0]
    with open(out, 'wb') as f:
        f.write(raw[:20 + jl + 8] + bytes(bin_) + raw[20 + jl + 8 + len(bin_):])
