"""Osiris v10's fists, cuffs, crook and flail bound to his hands (the user 16/12 on his blow: « Lorsqu'il monte les
bras, il faut que ses accessoires montent [avec] afin d'éviter de tordre l'avant bras et le poignet »). Meshy's auto-rig
weighted his fists to his thighs and the crook and flail to his chest and shoulders, so they stayed put as his arms
rose. Each fist and cuff now follows the hand on its side; the crook and flail, crossed in both fists, follow both
hands half and half. Only the skin's weights are rewritten, in place: the clips, the mesh and the rest are left byte
for byte. Front-facing glTF (+Z ahead, +X his left); the headdress's stripes, behind his head, keep their weights.
His body (the user 16/12 on the blow: « Des textures du corps se distordent lorsque les bras bougent », « Sans doute un
point du corps est attaché au bras »): Meshy gave his hips, belt and apron, where his fists rest, a share of his hands
and forearms, which tore them up with his arms, and bound his forearms' wrist end to his thighs. His forearm's skin is
bound again to his forearm and hand; the rest of his body loses its hand and forearm weights (and its upper arm's below
his chest); the faces Meshy fused between his forearms and hips are collapsed in place (indices only).
Usage: python3 tools/meshy/osirismains.py in.glb out.glb"""
import json, struct, sys

CT = {5121: 'B', 5123: 'H', 5125: 'I', 5126: 'f'}
SIZE = {'B': 1, 'H': 2, 'I': 4, 'f': 4}


def read(path):
    b = open(path, 'rb').read()
    assert b[:4] == b'glTF'
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    off = 20 + n
    m = struct.unpack('<I', b[off:off + 4])[0]
    return j, bytearray(b[off + 8:off + 8 + m]), b


# his forearm's skin: within FORE_R of the elbow-to-cuff line (shrinking to the wrist, from a share T0 of it on),
# bound again to his forearm and hand, the hand's share growing to the wrist (Meshy bound its wrist end to his thigh)
FORE_R0, FORE_R1, T0, T1 = 0.07, 0.05, 0.15, 1.2
OUT_X = 0.19  # m out from his middle: only his forearms' outer side, his hips and belt within it
CHEST_Y = 1.15  # body skin below this loses the upper arm's weights too (above: the shoulder and armpit bend with it)
BRIDGE_Y = 1.08  # below his elbows: faces joining his arm's skin to his body's are the fused forearm-to-hip ones


def seg_t(p, a, b):
    ab = [b[k] - a[k] for k in range(3)]
    return sum((p[k] - a[k]) * ab[k] for k in range(3)) / sum(c * c for c in ab)


def seg_dist(p, a, b):
    ab = [b[k] - a[k] for k in range(3)]
    t = sum((p[k] - a[k]) * ab[k] for k in range(3)) / sum(c * c for c in ab)
    t = max(0.0, min(1.0, t))
    return sum((p[k] - a[k] - t * ab[k]) ** 2 for k in range(3)) ** 0.5


def bind_heads(j, bin_):
    """Each joint's bind-pose head, from the inverse bind matrices (column-major; translation = -R^T t)."""
    sk = j['skins'][0]
    o, f, n = rows(j, bin_, sk['inverseBindMatrices'], 16)
    out = []
    for k in range(n):
        m = struct.unpack_from('<16f', bin_, o + 64 * k)
        r = [[m[c * 4 + rr] for c in range(3)] for rr in range(3)]
        t = m[12:15]
        out.append(tuple(-sum(r[rr][c] * t[rr] for rr in range(3)) for c in range(3)))
    return out


def rows(j, bin_, ai, n):
    a = j['accessors'][ai]
    bv = j['bufferViews'][a['bufferView']]
    f = CT[a['componentType']]
    assert bv.get('byteStride', SIZE[f] * n) == SIZE[f] * n, 'interleaved'
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    return off, f, a['count']


def body(j, bin_, p, joints, fore, low, upper):
    po, pf, n = rows(j, bin_, p['attributes']['POSITION'], 3)
    jo, jf, _ = rows(j, bin_, p['attributes']['JOINTS_0'], 4)
    wo, wf, _ = rows(j, bin_, p['attributes']['WEIGHTS_0'], 4)
    assert pf == 'f' and wf == 'f'
    k = [0, 0, 0]
    for i in range(n):
        q = struct.unpack_from('<3f', bin_, po + 12 * i)
        js = struct.unpack_from('<4' + jf, bin_, jo + SIZE[jf] * 4 * i)
        ws = list(struct.unpack_from('<4f', bin_, wo + 16 * i))
        for side, (e, c, fa, h) in fore.items():
            t = seg_t(q, e, c)
            if T0 <= t <= T1 and seg_dist(q, e, c) < FORE_R0 + (FORE_R1 - FORE_R0) * min(1, (t - T0) / (1 - T0)):
                s = min(1.0, max(0.0, (t - 0.5) / 0.5))
                struct.pack_into('<4' + jf, bin_, jo + SIZE[jf] * 4 * i, fa, h, 0, 0)
                struct.pack_into('<4f', bin_, wo + 16 * i, 1 - s, s, 0, 0)
                k[0] += 1
                break
        else:
            top = js[ws.index(max(ws))]
            if top in upper or (top in low and abs(q[0]) > OUT_X) or not any(w > 0 and (J in low or J in upper) for J, w in zip(js, ws)):
                continue  # (his upper arm's own skin, his forearm's outer side, or none of it bound to his arm)
            new = [0 if (J in low or (J in upper and q[1] < CHEST_Y)) else w for J, w in zip(js, ws)]
            tot = sum(new)
            if tot < 1e-6:
                continue
            struct.pack_into('<4f', bin_, wo + 16 * i, *[w / tot for w in new])
            k[1] += 1
    # Meshy fused his forearms' underside to his hips: the faces bridging the two would stretch into curtains as his
    # arms rise, so they are collapsed (their three corners made one: no other byte moves)
    arm = []
    for i in range(n):
        js = struct.unpack_from('<4' + jf, bin_, jo + SIZE[jf] * 4 * i)
        ws = struct.unpack_from('<4f', bin_, wo + 16 * i)
        arm.append(js[ws.index(max(ws))] in low | upper)
    io, if_, ni = rows(j, bin_, p['indices'], 1)
    for t in range(0, ni, 3):
        tri = struct.unpack_from('<3' + if_, bin_, io + SIZE[if_] * t)
        if len({arm[v] for v in tri}) == 2 and all(struct.unpack_from('<f', bin_, po + 12 * v + 4)[0] < BRIDGE_Y for v in tri):
            struct.pack_into('<3' + if_, bin_, io + SIZE[if_] * t, tri[0], tri[0], tri[0])
            k[2] += 1
    return tuple(k) + (n,)


if __name__ == '__main__':
    src, out = sys.argv[1:3]
    j, bin_, raw = read(src)
    names = [n.get('name') for n in j['nodes']]
    joints = [names[k] for k in j['skins'][0]['joints']]
    L, R = joints.index('LeftHand'), joints.index('RightHand')
    done = {}
    heads = bind_heads(j, bin_)
    cuff = {}
    for mesh in j['meshes']:
        for p in mesh['primitives']:
            name = j['materials'][p['material']]['name']
            if name != 'or-manchette':
                continue
            po, _, n = rows(j, bin_, p['attributes']['POSITION'], 3)
            for i in range(n):
                q = struct.unpack_from('<3f', bin_, po + 12 * i)
                c = cuff.setdefault('Left' if q[0] > 0 else 'Right', [0, 0, 0, 0])
                for k in range(3): c[k] += q[k]
                c[3] += 1
    cuff = {s: tuple(c[k] / c[3] for k in range(3)) for s, c in cuff.items()}
    fore = {s: (heads[joints.index(s + 'ForeArm')], cuff[s], joints.index(s + 'ForeArm'), joints.index(s + 'Hand'))
            for s in ('Left', 'Right')}
    low = {joints.index(s + b) for s in ('Left', 'Right') for b in ('ForeArm', 'Hand')}
    upper = {joints.index(s + 'Arm') for s in ('Left', 'Right')}
    for mesh in j['meshes']:
        for p in mesh['primitives']:
            mat = j['materials'][p['material']]['name']
            if mat == 'meshy':
                done[mat] = body(j, bin_, p, joints, fore, low, upper)
                continue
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
    assert set(done) == {'meshy', 'poing', 'poing.001', 'or-manchette', 'osiris_accessoires'}
    jl = struct.unpack('<I', raw[12:16])[0]
    with open(out, 'wb') as f:
        f.write(raw[:20 + jl + 8] + bytes(bin_) + raw[20 + jl + 8 + len(bin_):])
