# The game model's points (export.py's, NAME-points.npz) along each validated movement, one Blender run per clip:
#   blender -b ../rendus/v7.blend --python poses.py -- MODEL-points.npz marche|deracinement|enracinement|claque|construction OUT.npz
import sys, os
import numpy as np
_a = sys.argv[sys.argv.index('--') + 1:]; _pts, _clip, _out = np.load(_a[0], allow_pickle=True), _a[1], os.path.abspath(_a[2])
_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); _file, _stop = {'marche': ('marche/marche.py', "if args[0] == 'diag'"), 'deracinement': ('racines/racines.py', "if args[0] == 'mesure'"), 'enracinement': ('racines/enracinement.py', "if args[0] == 'mesure'"), 'claque': ('racines/attaque.py', "if args[0] == 'mesure'"), 'construction': ('racines/construction.py', "if args[0] == 'mesure'")}[_clip]
__file__ = os.path.abspath(os.path.join(_dir, _file)); _s = open(__file__).read(); sys.argv = sys.argv[:sys.argv.index('--') + 1] + ['-']
exec(compile(_s[:_s.index("\n" + _stop) + 1], __file__, 'exec'))
_t = {'marche': lambda: np.arange(24) / 24, 'deracinement': lambda: np.append(np.arange(0, T, .05), T), 'enracinement': lambda: np.append(np.arange(0, T, .05), T), 'claque': lambda: np.arange(0, END + .301, 1 / 30), 'construction': lambda: np.linspace(0, 1, 61)}[_clip]()
_n, _k = _pts['nom'], _pts['point']; _by = {n: np.where(_n == n)[0] for n in set(_n.tolist())}; _wood = np.empty((len(_t), len(_n), 3), np.float32); _q = np.empty((len(_t), len(_pts['carte']) // 8, 4, 3), np.float32)
_rest = dict(meshes_by)['feuilles'].reshape(-1, 48, 3); _c = _pts['carte'].reshape(-1, 8, 3)
_A = np.concatenate([_rest - _rest.mean(1, keepdims=True), np.ones((len(_rest), 48, 1))], 2); _P = np.linalg.pinv(_A)          # each rosette: the affine move of its 48 points, given to its cards
_H = np.concatenate([_c - _rest.mean(1, keepdims=True), np.ones((len(_c), 8, 1))], 2); _cards = np.empty((len(_t), len(_c), 8, 3), np.float32)
for _i, _x in enumerate(_t):
    _o = pose(float(_x), False)
    for n, w in _by.items(): _wood[_i, w] = _o[n][_k[w]]
    _cards[_i] = _H @ (_P @ _o['feuilles'].reshape(-1, 48, 3))
_extra = {}
if _clip == 'deracinement':
    _extra = dict(trou=np.array([f.hole for r in roots for f in [r] + r.forks]), sens=np.array([(f.C[-1] - f.hole) * [1, 1, 0] for r in roots for f in [r] + r.forks]), quand=np.array([r.t0 for r in roots for f in [r] + r.forks]))
if _clip == 'enracinement': _extra = dict(quand=np.array([f.t1 for r in roots for f in [r] + r.forks]))
if _clip == 'marche':  # which root each point is of, how far along it, and the roots' rest lines
    _all = [f for r in roots for f in [r] + r.forks]; _ids = {id(f): i for i, f in enumerate(_all)}; g = np.full(len(_n), -1); u = np.zeros(len(_n))
    for n, w in _by.items():
        if n in bound: r, i = bound[n]; g[w] = _ids[id(r)]; u[w] = r.l[i[_k[w]]]
    _extra = dict(racine=g, long=u, lignes=np.array([np.stack([np.interp(np.linspace(0, f.l[-1], 9), f.l, f.C[:, j]) for j in range(3)], 1) for f in _all]), longueur=np.array([f.l[-1] for f in _all]))
np.savez(_out, t=_t, bois=_wood, cartes=_cards, **_extra); print('POSES', _clip, len(_t), 'images', flush=True)
