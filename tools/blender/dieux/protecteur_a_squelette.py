# Yggdrasill protecteur (589): bones for the game model, found from its points along its movements (poses/*.npz): each point carried
# by four bones at most, each bone's matrix at each picture by least squares (SSDR). At rest = planted (deracinement at 0).
# The Branche's own jeu/squelette.py, with this tree's parts: its sash's end, its creepers, its four rune stones each on bones of their own.
#   uv run --no-project --with numpy --with scipy python squelette.py protecteur-a OUT.bin OUT-poids.npz marche,deracinement,enracinement,tir [bones of the trunk and tiers]
import sys, json, numpy as np
from scipy.cluster.vq import kmeans2
from scipy.linalg import cho_factor, cho_solve
base, out, outw, clips = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4].split(',')
pt = np.load(base + '-points.npz', allow_pickle=True); S = float(pt['echelle']); D = {c: np.load(f'poses/{c}.npz', allow_pickle=True) for c in clips}
NW = len(pt['repos']); nom = pt['nom']; NR = len(pt['carte']) // 8
game = lambda a: np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1) * S    # y up, its front to +z, tiles
X = np.concatenate([np.concatenate([game(D[c]['bois'].astype(float)), game(D[c]['cartes'].astype(float)).reshape(len(D[c]['t']), -1, 3)], 1) for c in clips]); F = len(X)
P0 = np.concatenate([game(D['deracinement']['bois'][0].astype(float)), game(D['deracinement']['cartes'][0].astype(float)).reshape(-1, 3)]); print('IMAGES', F, 'points', X.shape[1])
unit_of = np.concatenate([np.arange(NW), NW + np.arange(NR).repeat(8)]); NU = NW + NR                  # a rosette is carried whole
mean_u = lambda a: np.concatenate([a[..., :NW, :], a[..., NW:, :].reshape(*a.shape[:-2], NR, 8, 3).mean(-2)], -2)
pick = np.linspace(0, F - 1, 36).astype(int); U = mean_u(X[pick]).transpose(1, 0, 2).reshape(NU, -1) / 6; U = np.concatenate([U, mean_u(P0)], 1)
racine, long_ = D['marche']['racine'], D['marche']['long']; cent = []
for g in range(racine.max() + 1):
    m = np.where(racine == g)[0]
    if not len(m): continue
    l = long_[m]; k = int(np.clip(round(np.ptp(l) / .20) + 1, 3, 8)); e = np.quantile(l, np.linspace(0, 1, k)); cent += [U[m[np.argsort(abs(l - x))[:8]]].mean(0) for x in np.linspace(l.min(), l.max(), k)]
rng = np.random.default_rng(3)
def cluster(m, k):
    c, _ = kmeans2(U[m], U[m][rng.choice(len(m), k, replace=False)], iter=25, minit='matrix', seed=1); return list(c)
tail = np.where(np.isin(nom, ('echarpe.002', 'echarpe.003')))[0]; hang = np.where([n.startswith('liane') for n in nom])[0]; rock = np.where([n.startswith(('pierre', 'rune')) for n in nom])[0]
rest = np.setdiff1d(np.arange(NU), np.concatenate([np.where(racine >= 0)[0], tail, hang, rock])); cent += cluster(tail, 5) + cluster(hang, 10) + cluster(rock, 4) + cluster(rest, int(sys.argv[5]) if len(sys.argv) > 5 else 62)
C = np.array(cent); B = len(C); print('OS', B)
def cands(C, k):
    out = np.empty((NU, k), int)
    for i in range(0, NU, 2000): d = ((U[i:i + 2000, None] - C[None]) ** 2).sum(2); out[i:i + 2000] = np.argsort(d, 1)[:, :k]
    return out
def simplex(v):
    u = -np.sort(-v, 1); c = np.cumsum(u, 1) - 1; k = np.arange(1, v.shape[1] + 1); r = (u - c / k > 0).sum(1); return np.maximum(v - (c[np.arange(len(v)), r - 1] / r)[:, None], 0)
J = cands(C, 4); d = np.stack([((U - C[J[:, i]]) ** 2).sum(1) for i in range(4)], 1); W = 1 / (d + 1e-3); W /= W.sum(1)[:, None]
one = np.concatenate([P0, np.ones((len(P0), 1))], 1); wp = np.ones(len(P0)); wp[NW:] = .5
def solve(J, W):
    """every bone at every picture, held lightly to the stiff motion of the points it carries"""
    j, w = J[unit_of], W[unit_of]; A = np.zeros((4 * B, 4 * B)); R = np.zeros((4 * B, F * 3)); XF = X.transpose(1, 0, 2).reshape(len(P0), -1)
    for a in range(4):
        for b in range(4): np.add.at(A.reshape(B, 4, B, 4).transpose(0, 2, 1, 3), (j[:, a], j[:, b]), (w[:, a] * w[:, b] * wp)[:, None, None] * one[:, :, None] * one[:, None, :]) if False else None
    Phi = np.zeros((len(P0), 4 * B), np.float32)
    for a in range(4): Phi[np.arange(len(P0))[:, None], j[:, a][:, None] * 4 + np.arange(4)] += w[:, a][:, None] * one
    A = Phi.T @ (Phi * wp[:, None]).astype(np.float32); R = (Phi * wp[:, None]).T @ XF.astype(np.float32); A = A.astype(float); R = R.astype(float)
    M0 = np.zeros((B, 4, F, 3)); cen = np.zeros((B, 3)); mass = np.zeros(B)
    for b in range(B):
        m, a = np.where(j == b); q = w[m, a] * wp[m]
        if q.sum() < 1e-6: M0[b, :3] = np.eye(3)[:, None]; continue
        mass[b] = q.sum(); c = (P0[m] * q[:, None]).sum(0) / q.sum(); cen[b] = c; Y = X[:, m]; cy = (Y * q[None, :, None]).sum(1) / q.sum(); H = np.einsum('m,mi,fmj->fij', q, P0[m] - c, Y - cy[:, None]); H += 1e-9 * np.eye(3); u, s, vt = np.linalg.svd(H); d_ = np.sign(np.linalg.det(np.einsum('fji,fkj->fik', vt, u))); vt[:, 2] *= d_[:, None]; r = np.einsum('fji,fkj->fik', vt, u)
        M0[b, :3] = r.transpose(2, 0, 1); M0[b, 3] = cy - np.einsum('fij,j->fi', r, c)
    G = np.zeros((4 * B, 4 * B))
    for b in range(B):  # its lever about its own middle: what a stiff bone would cost
        c = cen[b]; k = max(mass[b], .5); Q = np.zeros((4, 4)); Q[:3, :3] = np.outer(c, c) + .02 * np.eye(3); Q[:3, 3] = Q[3, :3] = c; Q[3, 3] = 1; G[4 * b:4 * b + 4, 4 * b:4 * b + 4] = LAM * k * Q
    M = cho_solve(cho_factor(A + G + 1e-9 * np.eye(4 * B)), R + G @ M0.reshape(4 * B, -1)); return M.reshape(B, 4, F, 3), cen
def moved(M, J, W): j, w = J[unit_of], W[unit_of]; return sum(np.einsum('n,nk,nkfi->fni', w[:, a], one, M[j[:, a]], optimize=True) for a in range(4))
def weigh(M, J):
    k = J.shape[1]; W = np.empty((NU, k)); fr = np.arange(0, F, 2)
    for i in range(0, NU, 1500):
        u = np.arange(i, min(NU, i + 1500))
        for grp, idx in (('w', u[u < NW]), ('r', u[u >= NW])):
            if not len(idx): continue
            pts = idx[:, None] if grp == 'w' else NW + (idx - NW)[:, None] * 8 + np.arange(0, 8, 2)
            Y = np.einsum('npk,nakfi->nafpi', one[pts], M[J[idx]][:, :, :, fr], optimize=True).reshape(len(idx), k, -1); T = X[fr][:, pts].transpose(1, 0, 2, 3).reshape(len(idx), -1); H = Y @ Y.transpose(0, 2, 1); g = np.einsum('naz,nz->na', Y, T); L = np.linalg.eigvalsh(H)[:, -1][:, None] + 1e-9
            # taken from the point itself: the sum is one
            Z = Y - T[:, None]; H = Z @ Z.transpose(0, 2, 1); L = np.linalg.eigvalsh(H)[:, -1][:, None] + 1e-9; w = np.full((len(idx), k), 1 / k); v = w.copy(); t = 1.
            for _ in range(250): n = simplex(v - np.einsum('nab,nb->na', H, v) / L); t2 = (1 + (1 + 4 * t * t) ** .5) / 2; v = n + (t - 1) / t2 * (n - w); w, t = n, t2
            W[idx] = w
    return W
LAM = 1e-2
for turn in range(7):
    M, cen = solve(J, W); E = np.linalg.norm(moved(M, J, W) - X, axis=2); print('TOUR', turn, 'ecart moyen %.4f, 99 %% %.4f, max %.4f' % (E.mean(), np.quantile(E, .99), E.max()), flush=True)
    if turn == 6: break
    Ucen = np.array([(U * (W * (J == b)).sum(1)[:, None]).sum(0) / max(1e-9, (W * (J == b)).sum()) for b in range(B)]); K = cands(Ucen, 9); w = weigh(M, K); o = np.argsort(-w, 1)[:, :4]; J = np.take_along_axis(K, o, 1); W = weigh(M, J)
q8 = np.round(W * 255).astype(int); q8[np.arange(NU), q8.argmax(1)] += 255 - q8.sum(1); W = q8 / 255; M, cen = solve(J, W); V = moved(M, J, W); E = np.linalg.norm(V - X, axis=2); i = 0; info = []
for c in clips: n = len(D[c]['t']); e = E[i:i + n]; print('CLIP %s : ecart moyen %.4f, 99 %% %.4f, max %.4f case' % (c, e.mean(), np.quantile(e, .99), e.max())); info.append(dict(nom=c, images=n, t=[round(float(x), 4) for x in D[c]['t']])); i += n
# planted: the matrices of the first picture of deracinement should be still
k = sum(x['images'] for x in info[:clips.index('deracinement')]); print('PLANTEE ecart a l identite %.5f' % np.linalg.norm(V[k] - P0, axis=1).max())
T = M[:, 3] + np.einsum('bifk,bi->bfk', M[:, :3], cen)   # where its middle goes
arr = np.concatenate([np.clip(np.round(M[:, :3].transpose(2, 0, 1, 3).reshape(F, B, 9) * 8192), -32767, 32767), np.clip(np.round(T.transpose(1, 0, 2) * 4096), -32767, 32767)], 2).astype('<i2')
extra = {}
if 'deracinement' in D: extra = dict(trous=(game(D['deracinement']['trou'])).round(4).tolist(), sens=(lambda a: a / np.linalg.norm(a, axis=1)[:, None])(game(D['deracinement']['sens'])).round(3).tolist(), sort=D['deracinement']['quand'].round(3).tolist())
if 'enracinement' in D: extra['plonge'] = (D['enracinement']['quand'] - .36 * .42 - .27).round(3).tolist()   # each claw's strike, as rootdive.ts counts it: its earth flies as it bites (enracinement.py: STRIKE - BITE * .42), .27 s after `plonge`
def entries():
    """where each root goes into the ground, picture by picture: its earth is thrown from there"""
    Y = game(D['enracinement']['bois'].astype(float)); way = []
    for g in range(racine.max() + 1):
        i_ = np.where(racine == g)[0]; i_ = i_[np.argsort(long_[i_])]; c = np.stack([Y[:, q].mean(1) for q in np.array_split(i_, max(4, round(np.ptp(long_[i_]) / .05)))], 1); row = []
        for p in c:
            up = np.where(p[:, 1] > 0)[0]
            if not len(up): row.append(row[-1]); continue
            a = up[-1]; at_ = p[a] if a + 1 == len(p) else p[a] + (p[a + 1] - p[a]) * p[a, 1] / (p[a, 1] - p[a + 1, 1]); row.append([round(float(at_[0]), 3), round(float(at_[2]), 3)])
        way.append(row)
    return way
if 'enracinement' in D: extra['entree'] = entries()
def heights():
    """how high each bone counts as the trunk twists (branchslap.ts): its own, but a creeper's that of what it hangs from, or it would come off it"""
    top = cen[:, 1].copy(); wood_ = np.where([n.startswith('bois') for n in nom])[0]; q = np.zeros(B); h = np.zeros(B)
    ls = [n for n in sorted(set(nom[hang])) if n.startswith('liane')]; at_ = [np.where(nom == n)[0] for n in ls]
    own = np.array([np.argmin([((P0[m] - P0[i]) ** 2).sum(1).min() for m in at_]) for i in hang])   # a bead: the creeper it is on
    for k, m in enumerate(at_):
        up = P0[m[P0[m, 1].argmax()]]; near = wood_[np.argsort(((P0[wood_] - up) ** 2).sum(1))[:6]]; y = (cen[J[near], 1] * W[near]).sum() / W[near].sum(); i = hang[own == k]
        for a in range(4): np.add.at(q, J[i, a], W[i, a]); np.add.at(h, J[i, a], W[i, a] * y)
    tot = np.zeros(B)
    for a in range(4): np.add.at(tot, J[:NW, a], W[:NW, a])
    m = q > .5 * np.maximum(tot, 1e-9); top[m] = h[m] / q[m]; print('LIANES', int(m.sum()), 'os', top[m].round(2)); return top.round(3).tolist()
if 'tir' in D: extra['coup'] = float(D['tir']['coup'])
extra['terre'] = .35   # of the Branche's earth at each root: these are claws, not roots drawn out of a bed
head = json.dumps(dict(os=B, clips=info, cycle=round(float(D['marche']['cycle']) * S, 5), **extra)).encode(); head += b' ' * (-len(head) % 4)
open(out, 'wb').write(np.uint32(len(head)).tobytes() + head + cen.astype('<f4').tobytes() + arr.tobytes())
# the normals, planted: v7's stand on the last picture of deracinement
A = M[:, :3, k + len(D['deracinement']['t']) - 1]; nn = np.concatenate([pt['normale'], pt['normcarte']]); nn = np.stack([nn[:, 0], nn[:, 2], -nn[:, 1]], 1); j, w = J[unit_of], W[unit_of]; L = np.einsum('na,naij->nij', w, A[j]); nn = np.einsum('nij,nj->ni', L, nn); nn /= np.linalg.norm(nn, axis=1)[:, None]
import os
np.savez(outw, os=J[unit_of], poids=q8[unit_of], place=P0, normale=nn, bois=NW)
for n, a, t in (('os', J[unit_of], 'u1'), ('poids', q8[unit_of], 'u1'), ('place', P0, '<f4'), ('normale', nn, '<f4')): a.astype(t).tofile(f'{outw[:-4]}-{n}.raw')
print('ECRIT', out, os.path.getsize(out), 'sommets', len(P0))
for q in np.argsort(-E.max(0))[:12]: print('PIRE', q, nom[q] if q < NW else 'rosette %d' % ((q - NW) // 8), 'image', E[:, q].argmax(), '%.3f' % E[:, q].max(), 'os', J[unit_of[q]], q8[unit_of[q]])
