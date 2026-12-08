"""gltf_nodes.py a.glb ...: each node's world matrix read from the glTF itself (as three.js reads it); prints meshes' world bounds and Spine, Hips, Head."""
import json, struct, sys, numpy as np
def load(f):
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; J = json.loads(b[20:20 + n]); BIN = b[20 + n + 8:]
    return J, BIN
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
def acc(J, BIN, i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(BIN[o:o + a['count'] * NC[a['type']] * np.dtype(DT[a['componentType']]).itemsize], DT[a['componentType']]).reshape(a['count'], -1).astype(float) / (255.0 if a.get('normalized') and a['componentType'] == 5121 else 65535.0 if a.get('normalized') and a['componentType'] == 5123 else 1.0)
def local(n):
    if 'matrix' in n: return np.array(n['matrix']).reshape(4, 4).T
    t = n.get('translation', [0, 0, 0]); r = n.get('rotation', [0, 0, 0, 1]); s = n.get('scale', [1, 1, 1])
    x, y, z, w = r
    R = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
    M = np.eye(4); M[:3, :3] = R * s; M[:3, 3] = t; return M
def worlds(J):
    par = {c: i for i, n in enumerate(J['nodes']) for c in n.get('children', [])}
    W = {}
    def w(i):
        if i not in W: W[i] = (w(par[i]) if i in par else np.eye(4)) @ local(J['nodes'][i])
        return W[i]
    for i in range(len(J['nodes'])): w(i)
    return W
if __name__ == '__main__':
    for f in sys.argv[1:]:
        J, BIN = load(f); W = worlds(J); print('==', f)
        for i, n in enumerate(J['nodes']):
            if 'mesh' in n:
                P = acc(J, BIN, J['meshes'][n['mesh']]['primitives'][0]['attributes']['POSITION'])
                Q = (W[i] @ np.c_[P, np.ones(len(P))].T).T[:, :3]
                print(n.get('name'), 'skin' in n, np.round(Q.min(0), 3), np.round(Q.max(0), 3))
            if n.get('name') in ('Spine', 'Hips', 'Head'): print(n['name'], np.round(W[i][:3, 3], 3))
