"""Small toolkit: shapes described by distance, and a mesher that turns them into smooth surfaces."""
import numpy as np
from skimage.measure import marching_cubes

def smin(a, b, k): h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def bump(x, c, w): return np.exp(-(((x - c) / w) ** 2))
def sphere(p, c, r): return np.linalg.norm(p - np.asarray(c), axis=-1) - r
def ellipsoid(p, c, r):
    r = np.asarray(r, float); q = p - np.asarray(c); k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1) + 1e-9
    return k0 * (k0 - 1.0) / k1
def capsule(p, a, b, ra, rb=None):
    rb = ra if rb is None else rb; a, b = np.asarray(a, float), np.asarray(b, float); ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1); return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)
def box(p, half, r): q = np.abs(p) - (np.asarray(half) - r); return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r
def along(p, a, b): a, b = np.asarray(a, float), np.asarray(b, float); ab = b - a; return ((p - a) @ ab) / (ab @ ab)

def mesh(f, lo, hi, h, chunk=400_000):
    lo, hi = np.asarray(lo, float), np.asarray(hi, float); n = np.ceil((hi - lo) / h).astype(int) + 1
    ax = [lo[i] + h * np.arange(n[i]) for i in range(3)]; g = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    v = np.concatenate([f(g[i:i + chunk]) for i in range(0, len(g), chunk)]).reshape(n)
    vert, face, _, _ = marching_cubes(v, 0.0, spacing=(h, h, h)); vert = vert + lo
    a, b, c = vert[face[:, 0]], vert[face[:, 1]], vert[face[:, 2]]
    if np.einsum('ij,ij->', a, np.cross(b, c)) < 0: face = face[:, ::-1]
    return vert, face

def noise(p, scale, seed=0):
    """Smooth value noise in -1..1."""
    q = p * scale; i = np.floor(q).astype(np.int64); f = q - i; f = f * f * (3 - 2 * f); out = 0
    def h(ix): x = (ix[..., 0] * 374761393 + ix[..., 1] * 668265263 + ix[..., 2] * 2147483647 + seed * 1274126177) & 0xffffffff; x = ((x ^ (x >> 13)) * 1274126177) & 0xffffffff; return ((x ^ (x >> 16)) & 0xffff) / 32767.5 - 1
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = np.abs(1 - dx - f[..., 0]) * np.abs(1 - dy - f[..., 1]) * np.abs(1 - dz - f[..., 2]); out = out + w * h(i + np.array([dx, dy, dz]))
    return out
