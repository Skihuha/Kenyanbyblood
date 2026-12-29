"""Red canvas shoes with a white toe, sole and laces. Local: x across, y towards the toe, z up."""
import numpy as np
from sdf import *
from body import N
YAW = np.radians(17); FWD = np.array([np.sin(YAW), -np.cos(YAW), 0]); ACROSS = np.array([np.cos(YAW), np.sin(YAW), 0]); O = np.array([N[0], N[1] - .006, 0])
local = lambda p: np.stack([(p - O) @ ACROSS, (p - O) @ FWD, p[:, 2]], 1)
world = lambda q: O + q[:, :1] * ACROSS + q[:, 1:2] * FWD + q[:, 2:] * [0, 0, 1.0]
def outline(q):
    f = q[:, :2]; c2 = lambda a, b, r, s: capsule(np.c_[f, np.zeros(len(f))], (*a, 0), (*b, 0), r, s); return smin(c2((0, -.042), (.002, .060), .0345, .0400), c2((.003, .080), (.000, .122), .0445, .0410), .03)
def upper(q):
    d = capsule(q, (0, .118, .034), (.001, .060, .050), .0350, .0390); d = smin(d, capsule(q, (.001, .060, .050), (0, .004, .080), .0385, .0400), .02); d = smin(d, capsule(q, (0, -.040, .040), (0, -.026, .100), .0335, .0360), .03); d = smin(d, capsule(q, (0, .004, .080), (0, -.008, .125), .040, .040), .02)
    d = np.maximum(d, outline(q) + .0025); d = smax(d, .018 - q[:, 2], .003); return np.maximum(d, q[:, 2] - .118)
def sole(q): d = np.maximum(outline(q) - .0030, np.abs(q[:, 2] - .0135) - .0115); d = smax(outline(q) - .0030, np.abs(q[:, 2] - .0135) - .0130, .005); return d + .0010 * bump(q[:, 2], .0185, .0016)
def toe(q): d = upper(q) - .0016; return smax(d, .112 + .6 * np.abs(q[:, 0]) ** 1.3 * 0 - q[:, 1] + 5.0 * q[:, 0] ** 2 * -1, .002)
def welt(q): return smax(np.abs(outline(q) - .0033) - .0007, np.abs(q[:, 2] - .0195) - .0010, .0006)
def laces(q):
    d = np.full(len(q), 1.0); top = lambda x, y: np.interp(y, [.02, .045, .07, .095, .11], [.1130, .1000, .0890, .0785, .0720]) - 9.0 * x * x
    for i in range(5):
        y = .034 + i * .0165; w = .0185 - i * .0006
        for s in (1, -1):
            X = np.linspace(-w, w, 7); Y = y + s * .0052 * X / w; Z = [ztop(a, b) for a, b in zip(X, Y)] ; P = np.c_[X, Y, np.array(Z) + (.0016 if s > 0 else .0006)]
            for a, b in zip(P[:-1], P[1:]): d = np.minimum(d, capsule(q, a, b, .0027))
    y = .0265
    for s in (1, -1):
        base = np.array([0, y, ztop(0, y) + .003]); loop = [base, base + [s * .011, .004, .006], base + [s * .021, .006, .001], base + [s * .016, .010, -.004], base + [s * .002, .003, .001]]
        for a, b in zip(loop[:-1], loop[1:]): d = smin(d, capsule(q, a, b, .0023), .002)
    return d
_z = {}
def ztop(x, y):
    k = (round(x, 5), round(y, 5))
    if k not in _z: z = np.linspace(.03, .13, 400); v = upper(np.c_[np.full(400, x), np.full(400, y), z]); i = np.where(v < 0)[0]; _z[k] = z[i[-1]] if len(i) else .05
    return _z[k]
