"""Everything fine that is laid on a surface: seams, stitches, zip teeth, flat laces, coils of hair. Each is a real shape, built along a line."""
import os, numpy as np
FULL = bool(os.environ.get('MK_MASTER'))          # stitches are rounder in the master file
def onto(f, p, n=14, keep=None):
    """Moves points onto the surface of f. keep: a direction in which they must not move."""
    p = np.array(p, float)
    for _ in range(n):
        d = f(p); g = np.stack([f(p + e) - f(p - e) for e in np.eye(3) * .0008], 1); g /= np.linalg.norm(g, axis=1)[:, None] + 1e-9
        if keep is not None: k = np.asarray(keep, float); k = k / np.linalg.norm(k); g = g - (g @ k)[:, None] * k; L = np.linalg.norm(g, axis=1)[:, None]; g = g / np.maximum(L, .25) ** 2
        p = p - np.clip(d, -.01, .01)[:, None] * g * .8
    return p
def normal(f, p, h=.0008): g = np.stack([f(p + e) - f(p - e) for e in np.eye(3) * h], 1); return g / (np.linalg.norm(g, axis=1)[:, None] + 1e-9)
def even(p, gap, *more):
    """The same line with points at equal distances."""
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; t = np.linspace(0, s[-1], max(3, int(round(s[-1] / gap)) + 1)); return [np.stack([np.interp(t, s, a[:, i]) for i in range(3)], 1) for a in (p, *more)]
def sweep(p, n, w, h, sides=6, closed=False):
    """A band that follows line p, lies flat against normals n, w wide and h high. Returns points and faces."""
    t = np.gradient(p, axis=0); t = (np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else t; t /= np.linalg.norm(t, axis=1)[:, None] + 1e-12; b = np.cross(t, n); b /= np.linalg.norm(b, axis=1)[:, None] + 1e-12; n = np.cross(b, t)
    a = np.arange(sides) / sides * 2 * np.pi + np.pi / sides; w, h = np.broadcast_to(w, len(p)), np.broadcast_to(h, len(p)); v = p[:, None] + b[:, None] * (np.cos(a)[None, :, None] * w[:, None, None] / 2) + n[:, None] * (np.sin(a)[None, :, None] * h[:, None, None] / 2)
    return tubes(v[None], closed)
def tubes(v, closed=False, cap=True):
    """v: many tubes at once, as tube x ring x side x 3."""
    m, r, s, _ = v.shape; i, j = np.meshgrid(np.arange(r if closed else r - 1), np.arange(s), indexing='ij'); q = np.stack([i * s + j, i * s + (j + 1) % s, ((i + 1) % r) * s + (j + 1) % s, ((i + 1) % r) * s + j], -1).reshape(-1, 4); f = [q]
    if cap and not closed and s == 4: f.append(np.array([[3, 2, 1, 0], [(r - 1) * s + k for k in range(4)]]))
    f = np.concatenate(f); return v.reshape(-1, 3), (f[None] + np.arange(m)[:, None, None] * r * s).reshape(-1, 4)
def join(parts): v, f, n = [], [], 0; [(v.append(a), f.append(b + n), n := n + len(a)) for a, b in parts]; return np.concatenate(v), np.concatenate(f)
def stitches(f, p, pitch=.0052, long=.0036, w=.00085, h=.0007, lift=.0002):
    """One small raised stitch after another along a line that lies on f."""
    q = even(p, pitch)[0]; n = normal(f, q); t = np.gradient(q, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; b = np.cross(t, n); u, k = (np.array([-.5, -.25, .25, .5]), np.array([.55, 1, 1, .55])) if FULL else (np.array([-.5, .5]), np.array([.9, .9])); a = np.arange(4) * np.pi / 2 + np.pi / 4; c = q[:, None] + t[:, None] * (u * long)[None, :, None] + n[:, None] * lift
    return tubes(c[:, :, None] + b[:, None, None] * (np.cos(a) * w / 1.4)[None, None, :, None] * k[None, :, None, None] + n[:, None, None] * (np.sin(a) * h / 1.4)[None, None, :, None] * k[None, :, None, None])
def seam(f, p, w=.0011, h=.0008, gap=.007, lift=0.): q = even(p, gap)[0]; return sweep(onto(f, q, 4) + normal(f, q) * lift, normal(f, q), w, h, 4)
def coil(turns=2.3, r=.0042, rise=.0075, tube=.00105, seg=34, sides=6, seed=0):
    """One little coil of hair, standing on the scalp, tightening towards its end."""
    g = np.random.default_rng(seed); t = np.linspace(0, 1, seg); a = t * turns * 2 * np.pi + g.uniform(0, 6.28); R = r * (1 - .42 * t ** 1.6) * (1 + .07 * np.sin(a * 1.7 + seed)); p = np.stack([R * np.cos(a), R * np.sin(a), rise * (t - .25)], 1); return sweep(p, np.tile([0, 0, 1.0], (seg, 1)), tube * 2 * (1 - .55 * t ** 4), tube * 2 * (1 - .55 * t ** 4), sides)
