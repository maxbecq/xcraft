# The game model's points (export.py's, protecteur-a-points.npz) along each movement, one Blender run per clip (the Branche's
# own jeu/poses.py, with this tree's clips):
#   blender -b ../rendus/v8-h328.blend --python poses.py -- protecteur-a-points.npz marche|deracinement|enracinement|tir OUT.npz
import sys, os
import numpy as np
_a = sys.argv[sys.argv.index('--') + 1:]; _pts, _clip, _out = np.load(_a[0], allow_pickle=True), _a[1], os.path.abspath(_a[2])
_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); _file = {'marche': 'marche/marche.py', 'deracinement': 'racines/racines.py', 'enracinement': 'racines/enracinement.py', 'tir': 'racines/tir.py'}[_clip]
__file__ = os.path.abspath(os.path.join(_dir, _file)); _s = open(__file__).read(); sys.argv = sys.argv[:sys.argv.index('--') + 1] + ['-']
exec(compile(_s[:_s.index("\nif args[0] == 'mesure'") + 1], __file__, 'exec'))
_t = {'marche': lambda: np.arange(24) / 24, 'deracinement': lambda: np.append(np.arange(0, T, .05), T), 'enracinement': lambda: np.append(np.arange(0, T, .05), T), 'tir': lambda: np.append(np.arange(0, END, 1 / 30), END)}[_clip]()
_n, _k = _pts['nom'], _pts['point']; _by = {n: np.where(_n == n)[0] for n in set(_n.tolist())}; _wood = np.empty((len(_t), len(_n), 3), np.float32)
_rest = dict(meshes_by)['feuilles'].reshape(-1, 48, 3); _c = _pts['carte'].reshape(-1, 8, 3); assert len(_rest) == len(_c), (len(_rest), len(_c))
_A = np.concatenate([_rest - _rest.mean(1, keepdims=True), np.ones((len(_rest), 48, 1))], 2); _P = np.linalg.pinv(_A)          # each rosette: the affine move of its 48 points, given to its cards
_H = np.concatenate([_c - _rest.mean(1, keepdims=True), np.ones((len(_c), 8, 1))], 2); _cards = np.empty((len(_t), len(_c), 8, 3), np.float32)
# a stone: export.py closed each flat face onto its middle (36 points for v8's 24) and Blender renamed it; found again by its place
def _stone(q): c = q.reshape(4, 6, 3); return np.concatenate([np.repeat(c[:1].mean(1, keepdims=True), 6, 1), c, np.repeat(c[3:].mean(1, keepdims=True), 6, 1)]).reshape(-1, 3)
_v8 = {n: co.mean(0) for n, co in meshes_by if n.split('.')[0] == 'pierre'}; _was = {n: min(_v8, key=lambda m: np.linalg.norm(_v8[m] - _pts['repos'][w].mean(0))) for n, w in _by.items() if n.split('.')[0] == 'pierre'}; assert len(set(_was.values())) == len(_v8) == len(_was), _was
for _i, _x in enumerate(_t):
    _o = pose(float(_x), False); _o.update({n: _stone(_o[m]) for n, m in _was.items()})
    for n, w in _by.items(): _wood[_i, w] = _o[n][_k[w]]
    _cards[_i] = _H @ (_P @ _o['feuilles'].reshape(-1, 48, 3))
_extra = {}
if _clip == 'deracinement':
    _extra = dict(trou=np.array([f.hole for r in roots for f in [r] + r.forks]), sens=np.array([(f.C[-1] - f.hole) * [1, 1, 0] for r in roots for f in [r] + r.forks]), quand=np.array([r.t0 for r in roots for f in [r] + r.forks]))
if _clip == 'enracinement': _extra = dict(quand=np.array([float(STRIKE(r)) for r in roots for f in [r] + r.forks]))
if _clip == 'marche':  # which root each point is of, how far along it, and the walk's own measure
    _all = [f for r in roots for f in [r] + r.forks]; _ids = {id(f): i for i, f in enumerate(_all)}; g = np.full(len(_n), -1); u = np.zeros(len(_n))
    for n, w in _by.items():
        if n in bound: r, i = bound[n]; g[w] = _ids[id(r)]; u[w] = r.l[i[_k[w]]]
    _extra = dict(racine=g, long=u, cycle=CYCLE)
if _clip == 'tir': _extra = dict(coup=HIT)
np.savez(_out, t=_t, bois=_wood, cartes=_cards, **_extra); print('POSES', _clip, len(_t), 'images', flush=True)
