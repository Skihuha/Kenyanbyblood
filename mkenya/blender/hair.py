"""Her afro: hundreds of round clumps, each covered with small tight coils. The master file places the coils as instances; the website version carries fewer, thicker ones."""
import numpy as np, head as M, sewing as Sw
from scipy.spatial import cKDTree
def places(gap, seed=5):
    """Where coils stand on the outside of the clumps, which way they point, and how deep they sit (for their shade)."""
    k = M.curls(); t = cKDTree(k[:, :3]); rng = np.random.default_rng(seed); P, N = [], []
    for c, r in zip(k[:, :3], k[:, 3]):
        n = max(5, int(4 * np.pi * r * r / gap ** 2)); i = np.arange(n); z = 1 - 2 * (i + .5) / n; a = i * 2.39996 + rng.uniform(0, 6.28); d = np.stack([np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z], 1); P.append(c + d * r * .965); N.append(d)
    P, N = np.concatenate(P), np.concatenate(N); dist, i = t.query(P, k=10); out = (dist - k[i, 3]).min(1) > -.0011; out &= M.skull(P + N * .003) > .0015; out &= (P - M.C)[:, 2] > -.10; P, N = P[out], N[out]
    e = M.oval(P); away = np.einsum('ij,ij->i', N, (P - M.HC) / np.linalg.norm(P - M.HC, axis=1)[:, None]); ok = away > -.35; ok &= np.linalg.norm((P - [0, .020, 1.455]) * [0, 1, .9], axis=1) > np.where((np.abs(P[:, 0]) > .07) & (P[:, 1] < .05), .026, 0); P, N, away = P[ok], N[ok], away[ok]
    keep = np.ones(len(P), bool); tr = cKDTree(P)                                                                           # no two in the same place
    for a_ in range(len(P)):
        if keep[a_]: near = np.array(tr.query_ball_point(P[a_], gap * .62)); keep[near[near > a_]] = False
    P, N, away = P[keep], N[keep], away[keep]; depth = np.clip((np.linalg.norm((P - M.HC) / M.HR, axis=1) - .80) / .20, 0, 1); dist, _ = t.query(P, k=6); i = t.query(P, k=6)[1]; e2 = np.sort(dist - k[i, 3], 1); part = np.clip((e2[:, 1] - e2[:, 0]) / .0100, 0, 1); return P, N, (.03 + .97 * part ** 1.7) * (.50 + .50 * depth * np.clip(.55 + .45 * away, 0, 1))      # darker where clumps meet
def turned(N, seed=9, lean=34):
    """A frame for each coil: along its clump's surface normal, tipped at random."""
    rng = np.random.default_rng(seed); n = N + np.tan(np.radians(lean)) * rng.normal(0, .62, N.shape); n /= np.linalg.norm(n, axis=1)[:, None]; a = np.cross(n, rng.normal(size=N.shape)); a /= np.linalg.norm(a, axis=1)[:, None]; return np.stack([a, np.cross(n, a), n], 2), rng.uniform(.82, 1.18, len(N))
def coils(gap, **shape):
    """All coils as one surface, with a shade for each point."""
    P, N, s = places(gap); F, k = turned(N); kinds = [Sw.coil(seed=i, **shape) for i in range(5)]; V, Fc, S, n = [], [], [], 0
    for i in range(len(P)): v, f = kinds[i % 5]; V.append(P[i] + (v * k[i]) @ F[i].T); Fc.append(f + n); S.append(np.full(len(v), s[i])); n += len(v)
    return np.concatenate(V), np.concatenate(Fc), np.concatenate(S)
