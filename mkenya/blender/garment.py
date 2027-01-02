"""The sewn parts of her clothes: seam lines, rows of stitches, the zip with its teeth, slider and pull. All follow the surface they are sewn to."""
import numpy as np, body as B, rig as R, sewing as Sw
from sdf import *
X = np.array([-1.0, 1, 1]); both = lambda p: (p, p * X)
def front(x, z, f): t = np.linspace(-.20, .02, 240); v = np.stack([f(np.stack([x, np.full(len(x), y), z], 1)) for y in t], 1); return Sw.onto(f, np.stack([x, t[np.argmax(v < 0, 1)], z], 1), 8, None)
def round_(c, axis, r, f, a0=0, a1=2 * np.pi, n=90):
    """A line round a limb or the waist, in the plane through c across axis."""
    k = np.asarray(axis, float); k = k / np.linalg.norm(k); u = np.cross(k, [0, 1, 0]) if abs(k[1]) < .9 else np.cross(k, [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(k, u); a = np.linspace(a0, a1, n); p = np.asarray(c) + np.cos(a)[:, None] * u * np.broadcast_to(r, 2)[0] + np.sin(a)[:, None] * w * np.broadcast_to(r, 2)[1]; return Sw.onto(f, p, 30, k)
def jacket_lines():
    """(line, sewn on, one row of stitches or two, dark seam under it)"""
    C, K = B.coat, B.collar; z = np.linspace(.944, 1.276, 60); o = []
    for s in (1, -1): o.append((front(np.full(60, s * .0130), z, C), C, 1, 1))                                                     # beside the zip
    o.append((round_((0, .004, .9425), (0, 0, 1), (.17, .125), C, n=200), C, 1, 1))                                               # above the hem
    for p in both(round_(B.SET_C, B.SET_N, .052, C, n=80)): q = p * [np.sign(p[:, 0].mean()), 1, 1]; on = (q[:, 2] > 1.150) & (np.linalg.norm(q - B.SET_C, axis=1) < .095); i = np.where(on)[0]; gaps = np.where(np.diff(i) > 1)[0]; runs = np.split(i, gaps + 1); r = max(runs, key=len); i = np.r_[runs[-1], runs[0]] if len(runs) > 1 and runs[0][0] == 0 and runs[-1][-1] == len(p) - 1 else r; o.append((p[i], C, 1, 1))     # where the sleeve is set in
    x = np.linspace(.073, .162, 24)
    for p in both(np.stack([x, .004 + 0 * x, 1.33 - .55 * (x - .073)], 1)): o.append((Sw.onto(C, p, 24, (1, 0, 0)), C, 1, 1))                             # along the shoulder
    for p in both(round_(B.W - B.F * .0245, B.F, .040, C, n=60)): o.append((p, C, 1, 1))                                            # where the cuff begins
    for zc, a in ((1.3405, .36),): o.append((round_((0, .008, zc), (0, 0, 1), .078, K, -np.pi / 2 + a + np.pi, 3 * np.pi / 2 - a + np.pi, 110), K, 1, 0))      # top and foot of the collar
    return o
def trouser_lines():
    T = B.slacks; o = []; z = np.linspace(.090, .880, 130)
    for p in both(np.stack([.26 + 0 * z, .010 + 0 * z, z], 1)): o.append((Sw.onto(T, p, 40, (0, 0, 1)), T, 1, 1))                    # outer seam
    a = np.linspace(0, 1, 30); z = .905 - .100 * a; x = np.where(a < .8, .0165, .0165 * np.sqrt(np.clip(1 - ((a - .8) / .2) ** 2, 0, 1))); o.append((front(x, z, T), T, 1, 0))      # fly
    t = np.linspace(.1, 1.35, 30)
    for p in both(front(.150 - .078 * np.cos(t) + .0, .925 - .078 * np.sin(t) / .9, T)): o.append((p, T, 1, 1))                         # pocket
    for s in (1, -1): o.append((round_((s * .153, .016, .078), (0, 0, 1), .065, T, n=80), T, 1, 0))                                  # foot of the leg
    return o
def sew(lines, stitched=True, gap=.008):
    dark = [Sw.seam(f, p, .0013 if stitched else .0017, .0007, gap, 0. if stitched else .0011) for p, f, n, d in lines if d]; rows = []
    for p, f, n, d in lines:
        if stitched: q = Sw.even(p, .004)[0]; nn = Sw.normal(f, q); t = np.gradient(q, axis=0); side = np.cross(t, nn); side /= np.linalg.norm(side, axis=1)[:, None] + 1e-9; rows.append(Sw.stitches(f, Sw.onto(f, q + side * (.0030 if d else 0), 4)))
    return Sw.join(dark) if dark else None, Sw.join(rows) if rows else None
def zip_line():
    """The open edge of the front: straight up the middle, then along both sides of the open collar."""
    z = np.linspace(.9165, 1.277, 120); mid = front(0 * z, z, B.coat); tz = np.linspace(1.281, 1.342, 26); tx = .0040 + np.clip(tz - 1.262, 0, 1) * .33; up = []
    for s in (1, -1): x = s * (tx + .0014); t = np.linspace(-.12, 0, 200); v = np.stack([B.collar(np.stack([s * (tx + .0075), np.full(26, y), tz], 1)) for y in t], 1); up.append(np.stack([x, t[np.argmax(v < 0, 1)] + .0008, tz], 1))
    return mid, up
def zipper(fine=True):
    """Tape, teeth, and the slider with its pull."""
    mid, up = zip_line(); tape = []; teeth = []; n = Sw.normal(B.coat, mid); tape.append(Sw.sweep(mid + n * .0008, n, .0110, .0012, 4))
    for u in up: tape.append(Sw.sweep(u, np.tile([0, -1.0, .25], (len(u), 1)), .0052, .0018, 4))
    def rowof(line, nn, sides, pitch=.0031):
        q, m = Sw.even(line, pitch, nn) if fine else Sw.even(line, pitch * 3, nn); m /= np.linalg.norm(m, axis=1)[:, None]; t = np.gradient(q, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; b = np.cross(t, m)
        for s in sides: c = q + b * (s * .0011) + m * .0017 + t * (pitch * .25 * s); v = np.stack([c - b * .0017, c + b * .0017], 1)[:, :, None] + (t[:, None] * np.array([-1, 1, 1, -1])[None, :, None] * .00082 + m[:, None] * np.array([-1, -1, 1, 1])[None, :, None] * .00085)[:, None]; teeth.append(Sw.tubes(v))
    rowof(mid, n, (1, -1)); [rowof(u + np.array([-np.sign(u[0, 0]) * .0016, -.0004, 0]), np.tile([0, -1.0, .25], (len(u), 1)), (0,)) for u in up]
    z0 = mid[-4, 2]; y = mid[-4, 1]; hang = lambda p: p * [1, 1, 1] + np.stack([0 * p[:, 0], y - np.interp(p[:, 2], mid[:, 2], mid[:, 1]), 0 * p[:, 0]], 1); body = lambda p: smax(smin(box(p - [0, y - .0046, z0], (.0052, .0030, .0070), .0016), box(p - [0, y - .0082, z0 + .001], (.0013, .0018, .0042), .0008), .0008), -box(p - [0, y - .0040, z0 - .006], (.0030, .0010, .0060), .0004), .0006)
    pull = lambda p: smax(smax(rounded2(p - [0, y - .0088, z0 - .0125], .0044, .0125, .0030), np.abs(p[:, 1] - y + .0088 - .10 * (p[:, 2] - z0 + .0125) * 0) - .0008, .0005), -rounded2(p - [0, y - .0088, z0 - .0045], .0021, .0022, .0015), .0005)
    slider = mesh(lambda p: (lambda q: np.minimum(body(q), pull(q)))(hang(p)), (-.007, y - .0300, z0 - .028), (.007, y + .001, z0 + .010), .0006 if fine else .0011); return Sw.join(tape), Sw.join(teeth), slider
def rounded2(p, a, b, r): q = np.abs(p[:, [0, 2]]) - [a - r, b - r]; return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r
