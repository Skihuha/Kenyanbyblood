"""Low red canvas sneakers: upper with a tongue and eyelet panels, white toe cap, rubber sole with two dark lines, flat laces through metal eyelets, stitching. Local: x across, y towards the toe, z up."""
import numpy as np
from sdf import *
from body import N
import sewing as Sw
YAW = np.radians(17); FWD = np.array([np.sin(YAW), -np.cos(YAW), 0]); ACROSS = np.array([np.cos(YAW), np.sin(YAW), 0]); O = np.array([N[0], N[1] - .006, 0])
local = lambda p: np.stack([(p - O) @ ACROSS, (p - O) @ FWD, p[:, 2]], 1)
world = lambda q: O + q[:, :1] * ACROSS + q[:, 1:2] * FWD + q[:, 2:] * [0, 0, 1.0]
def outline(q):
    f = q[:, :2]; c2 = lambda a, b, r, s: capsule(np.c_[f, np.zeros(len(f))], (*a, 0), (*b, 0), r, s); return smin(c2((0, -.042), (.002, .060), .0345, .0400), c2((.003, .080), (.000, .122), .0445, .0410), .03)
def last(q):
    """The foot-shaped body of the shoe, before anything is cut into it."""
    d = capsule(q, (0, .118, .030), (.001, .066, .046), .0410, .0395); d = smin(d, capsule(q, (.001, .066, .048), (0, .008, .076), .0385, .0385), .022); d = smin(d, capsule(q, (0, -.040, .042), (0, -.030, .100), .0335, .0345), .03); d = smin(d, capsule(q, (0, .008, .076), (0, -.006, .125), .0385, .0385), .022)
    d = smin(d, smax(outline(q) + .0010, q[:, 2] - .046 + .010 * step(.05, .12, q[:, 1]), .012), .016); d = smax(d, outline(q) + .0006, .004); return smax(d, .015 - q[:, 2], .003)
SLOT = lambda y: .0085 + .035 * np.clip(y - .034, 0, 1) * 0 + .0035 * step(.100, .040, y)              # half the gap between the eyelet panels
CAP = lambda x: .1080 - 9.0 * x * x                                                                    # where the white toe cap begins
def upper(q):
    d = last(q); y, x = q[:, 1], np.abs(q[:, 0]); slot = np.maximum(x - SLOT(y), np.maximum(.030 - y, y - .0965)); d = smax(d, -np.maximum(slot, -d - .0042), .0016)       # opening
    stay = np.maximum(np.maximum(x - SLOT(y) - .0135, SLOT(y) - x), np.maximum(.030 - y, y - .1000)); d = smin(d, np.maximum(last(q) - .0011, stay), .0008)                       # eyelet panels
    heel = np.maximum(last(q) - .0010, np.maximum(y + .046, q[:, 2] - .096)); d = smin(d, heel, .0008)                                                                         # heel panel
    hole = ellipsoid(q, (0, -.006, .150), (.0265, .0345, .0560)); return np.maximum(smax(d, -hole, .004), q[:, 2] - .112 + .05 * np.clip(y, -.05, .03))
def tongue(q): d = np.maximum(last(q) + .0020, -last(q) - .0062); y, x = q[:, 1], np.abs(q[:, 0]); d = smax(d, np.maximum(x - .0195, np.maximum(.006 - y, y - .1000)), .003); return smin(d, smax(box(q - [0, .012, .108], (.0190, .0042, .0150), .0035), -1 + 0 * x, .001), .006)
def toe(q): d = last(q) - .0024; return smax(d, CAP(q[:, 0]) - q[:, 1], .0022)
def sole(q):
    o = outline(q); z = q[:, 2]; bump_ = .0030 * step(.090, .125, q[:, 1]); d = smax(o - .0022, np.abs(z - .0127 - bump_ / 2) - .0123 - bump_ / 2, .0045); tread = .0008 * np.maximum(0, np.sin(q[:, 1] * 900)) * step(.0016, .0004, z); return d + tread + .0007 * bump(z, .0110, .0008) * (q[:, 1] < .085)
def ring(z, out=.0022, n=150):
    """A line round the shoe at height z, on the outside of the sole."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False); p = np.stack([np.cos(a) * .05, .035 + np.sin(a) * .11, np.full(n, z)], 1)
    for _ in range(30): d = outline(p) - out; g = np.stack([outline(p + e) - outline(p - e) for e in np.eye(3)[:2] * .0008], 1); g /= np.linalg.norm(g, axis=1)[:, None] + 1e-9; p[:, :2] -= d[:, None] * g * .8
    return p
ROWS = [.0395 + .0132 * i for i in range(5)]
def top(x, y, f=None, out=0.): P = np.stack([x, y, np.full(len(x), .0)], 1); z = np.linspace(.02, .125, 260); v = np.stack([(f or last)(P + [0, 0, h]) for h in z], 1); i = 259 - np.argmax(v[:, ::-1] < 0, 1); P[:, 2] = z[i]; P = Sw.onto(f or last, P, 6); return P + Sw.normal(f or last, P) * out
def laces(q=None):
    parts = []
    for i, y in enumerate(ROWS):
        w = SLOT(np.array([y]))[0] + .0068; x = np.linspace(-w, w, 15); arch = .0013 + .0016 * np.cos(x / w * np.pi / 2); p = top(x, np.full(15, y) + .0016 * np.sin(x / w * 1.5), out=arch[:, None]); parts.append(Sw.sweep(p, Sw.normal(last, p), .0066, .0021, 8))                  # straight across
        if i:                                                                                                                                                            # the crossing below
            for s in (1, -1): x = np.linspace(-w, w, 13) * .92; p = top(x, y - .0066 + s * x / w * .0066, out=.0004); parts.append(Sw.sweep(p, Sw.normal(last, p), .0056, .0016, 8))
    return Sw.join(parts)
def eyelets():
    parts = []
    for y in ROWS:
        for s in (1, -1): x = s * (SLOT(np.array([y]))[0] + .0072); c = top(np.array([x]), np.array([y]), upper, .0004); n = Sw.normal(upper, c)[0]; a = np.cross(n, [0, 1, 0]); a /= np.linalg.norm(a); b = np.cross(n, a); t = np.arange(14) / 14 * 2 * np.pi; r = np.cos(t)[:, None] * a + np.sin(t)[:, None] * b; parts.append(Sw.sweep(c + r * .0029, np.tile(n, (14, 1)), .0014, .0012, 6, True))
    return Sw.join(parts)
def lines():
    """The dark lines round the rubber, and the one along the edge of the toe cap."""
    o = []
    for z, w, lo in ((.0238, .0016, -1), (.0146, .0013, -1)): p = ring(z); p = p[p[:, 1] < .088] if z < .02 else p; p = np.roll(p, -int(np.argmax(np.linalg.norm(np.roll(p, 1, 0) - p, axis=1))), 0) if z < .02 else p; n = np.stack([p[:, 0] * 2.5, p[:, 1] - .035, 0 * p[:, 0]], 1); n = Sw.normal(outline, p); p = p + (n * .0002); p[:, 2] += (.0030 * step(.090, .125, p[:, 1])) if z > .02 else 0; o.append(Sw.sweep(p, n, w, .0010, 4, z > .02))
    return Sw.join(o)
def threads():
    on = lambda f, x, y: top(np.asarray(x, float), np.asarray(y, float), f); o = []; side = lambda y, z, s: Sw.onto(upper, np.stack([np.full(len(y), s * .045), y, z], 1), 24, (0, 0, 1))
    for s in (1, -1):
        y = np.linspace(.034, .0965, 24); o.append(Sw.stitches(upper, on(upper, s * (SLOT(y) + .0120), y))); o.append(Sw.stitches(upper, on(upper, s * (SLOT(y) + .0017), y)))
        z = np.linspace(.032, .090, 20); o.append(Sw.stitches(upper, side(np.full(20, -.0435), z, s))); y = np.linspace(-.042, .020, 20); o.append(Sw.stitches(upper, side(y, .1035 - .05 * np.clip(y, -.05, .03), s)))
    x = np.linspace(-.030, .030, 26); o.append(Sw.stitches(upper, on(upper, x, CAP(x) - .0032))); return Sw.join(o)
