"""The face is a net of rings that starts inside the mouth and spreads over the whole head, laid on a sculpted shape.
Because every expression is the same net with different numbers, expressions blend without tearing."""
import os
import numpy as np
from sdf import *

C = np.array([0, -.044, 1.443]); MOUTH = np.array([0, 0, 1.3905]); LITE = bool(os.environ.get('MK_LITE')); NPHI, NLIP, NIN, NFACE = (72, 6, 5, 42) if LITE else (112, 8, 6, 62)
EC, ER = np.array([.0440, -.0520, 1.4715]), .0304
def skull(p):
    P = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)
    d = ellipsoid(P, (0, .012, 1.512), (.0935, .108, .102)); d = smin(d, ellipsoid(P, (0, -.012, 1.4270), (.0900, .0850, .0815)), .035)
    d = smin(d, sphere(P, (.0490, -.0480, 1.4260), .0400), .022)                       # cheeks
    d = smin(d, ellipsoid(P, (0, -.064, 1.3640), (.032, .024, .021)), .026)          # chin
    d = smin(d, ellipsoid(P, (0, -.064, 1.394), (.034, .024, .022)), .020)          # muzzle
    d = smax(d, -ellipsoid(P, (.0400, -.1010, 1.4740), (.0260, .0160, .0170)), .018)   # sockets
    d = smin(d, capsule(P, (.018, -.0800, 1.5020), (.058, -.0660, 1.5030), .0085), .016)
    d = smin(d, sphere(P, EC, ER + .0016), .010)                                     # the skin always covers the eyeball
    d = smin(d, capsule(P, (0, -.0720, 1.482), (0, -.0930, 1.448), .0115, .0130), .024)   # nose
    d = smin(d, sphere(P, (0, -.1045, 1.4365), .0168), .014); d = smin(d, ellipsoid(P, (.0172, -.0955, 1.4310), (.0112, .0118, .0098)), .012)
    d = smax(d, -ellipsoid(P, (.0092, -.1035, 1.4190), (.0052, .0066, .0036)), .006)    # nostrils
    return smin(d, capsule(P, (0, .016, 1.24), (0, .010, 1.42), .0445, .046), .016)
def outer(o, dirs, far=.24, n=170):
    """Where rays from o leave the head for good."""
    t = np.linspace(.01, far, n); v = np.stack([skull(o + dirs * x) for x in t], 1); s = (v[:, :-1] < 0) & (v[:, 1:] >= 0); i = n - 2 - np.argmax(s[:, ::-1], 1); lo, hi = t[i], t[i + 1]
    for _ in range(12): m = (lo + hi) / 2; ins = skull(o + dirs * m[:, None]) < 0; lo, hi = np.where(ins, m, lo), np.where(ins, hi, m)
    return lo
def comes_out(o, dirs, far=.11, n=90):
    """Where rays from inside the head first come out."""
    t = np.linspace(0, far, n); v = np.stack([skull(o + dirs * x) for x in t], 1); i = np.maximum(1, np.argmax(v >= 0, 1)) - 1; lo, hi = t[i], t[i + 1]
    for _ in range(12): m = (lo + hi) / 2; ins = skull(o + dirs * m[:, None]) < 0; lo, hi = np.where(ins, m, lo), np.where(ins, hi, m)
    return lo
PHI = np.arange(NPHI) / NPHI * 2 * np.pi
def face_y(x, z):
    o = np.stack([x, np.full_like(x, .0), z], 1); return -outer(o, np.tile([0, -1.0, 0], (len(x), 1)), .16, 120)
def lips(e):
    """The mouth line and the lip outline, as x,z about the centre of the mouth, for an expression e."""
    c, s = np.cos(PHI), np.sin(PHI); up = s >= 0; wide = P_W * (1 + .10 * e['smile'] - .30 * e['round']); curl = .0070 + .0060 * e['smile']
    x = wide * np.sign(c) * np.abs(c) ** .92; k = np.abs(x) / wide; line = curl * (k ** 2.1 - .25) + .0011 * np.exp(-(x / .006) ** 2) * -1
    drop = e['open'] * .0225 * (1 - k ** 2.4) ** .75; lift = e['open'] * .0030 * (1 - k ** 2.4)
    inner = np.where(up, line + lift, line - drop); bow = 1 - .26 * np.exp(-(x / .0042) ** 2) + .10 * np.exp(-((np.abs(x) - .0095) / .006) ** 2); fat = 1 + .25 * e['round'] - .10 * e['open'] - .12 * e['smile']
    th = np.where(up, .0122 * bow * fat, -.0172 * fat) * np.where(up, np.abs(s) ** .78, np.abs(s) ** 1.05); out = np.stack([x * 1.035, inner + th], 1); return np.stack([x, inner], 1), out
P_W = .0355
REST = dict(smile=0., open=0., round=0., cheek=0., jaw=0.)
_cache = {}
def base():
    if _cache: return _cache
    _, out = lips(REST); o3 = np.stack([out[:, 0], face_y(out[:, 0], out[:, 1] + MOUTH[2]), out[:, 1] + MOUTH[2]], 1); ax = np.array([0, face_y(np.zeros(1), MOUTH[2:3])[0], MOUTH[2]]) - C; ax /= np.linalg.norm(ax); ex = np.array([1.0, 0, 0]); ez = np.cross(ex, ax); ez *= np.sign(ez[2])
    d0 = o3 - C; d0 /= np.linalg.norm(d0, axis=1)[:, None]; th0 = np.arccos(d0 @ ax); az0 = np.unwrap(np.arctan2(d0 @ ez, d0 @ ex)); rows = []
    for j in range(1, NFACE + 1):
        g = (j / NFACE); g = .55 * g ** 1.15 + .45 * g ** 2.0; th = th0 + (np.pi - .03 - th0) * g; az = az0 * (1 - step(0, .30, g)) + PHI * step(0, .30, g); d = np.cos(th)[:, None] * ax + np.sin(th)[:, None] * (np.cos(az)[:, None] * ex + np.sin(az)[:, None] * ez); rows.append(C + d * outer(C, d)[:, None])
    _cache['face'] = np.stack(rows); _cache['out'] = o3; return _cache
def move(p, e):
    """How the whole face follows the mouth: the jaw drops, the cheeks rise, the corners pull."""
    q = p.copy(); s = np.sign(p[..., 0]); ax = np.abs(p[..., 0]); front = step(.03, -.03, p[..., 1])
    jaw = e['open'] * front * step(1.402, 1.375, p[..., 2]) * step(1.325, 1.350, p[..., 2]); q[..., 2] -= .0165 * jaw; q[..., 1] += .0040 * jaw
    ch = np.exp(-((ax - .050) / .022) ** 2 - ((p[..., 2] - 1.424) / .020) ** 2) * front; lift = e['smile'] * .75 + e['cheek']; q[..., 2] += .0055 * ch * lift; q[..., 1] -= .0042 * ch * lift; q[..., 0] += s * .0022 * ch * lift
    near = np.exp(-((ax - .038) / .016) ** 2 - ((p[..., 2] - 1.394) / .014) ** 2) * front; q[..., 0] += s * near * (.0034 * e['smile'] - .0085 * e['round']); q[..., 2] += near * .0042 * e['smile']; q[..., 1] += near * (.0016 * e['smile'])
    return q
def eye_axes(side): f = np.array([.16 * side, -1, -.03]); f /= np.linalg.norm(f); r = np.cross(f, [0, 0, 1.0]); r /= np.linalg.norm(r); r *= side * np.sign(r[0]) ; return f, r, np.abs(np.cross(r, f)) * [0, 0, 1] + np.cross(r, f) * [1, 1, 0] * np.sign(np.cross(r, f)[2])
NPSI, NLID = (48, 12) if LITE else (72, 16)
PSI = np.arange(NPSI) / NPSI * 2 * np.pi
def almond(blink=0., wide=0., squint=0.):
    """Opening of the eye in degrees: across (outer corner is +) and up."""
    c, s = np.cos(PSI), np.sin(PSI); u = np.where(c > 0, 55, 47) * c; top = (19.0 + 8 * wide - 3 * squint); bot = -(19 + 3 * wide - 7 * squint); peak = 1 + .10 * np.cos(PSI - 1.2)
    v = np.where(s >= 0, top * np.abs(s) ** .80 * peak, bot * np.abs(s) ** .95); tilt = 6.5 * (u / 53); shut = -12 * (1 - (u / 53) ** 2)
    v = np.where(s >= 0, v * (1 - blink) + (shut - .8) * blink, v * (1 - blink) + (shut + .8) * blink); return u, v + tilt
def eye_dir(u, v, side): f, r, up = eye_axes(side); u, v = np.radians(u), np.radians(v); return (np.cos(v) * np.cos(u))[..., None] * f + (np.cos(v) * np.sin(u))[..., None] * r + np.sin(v)[..., None] * up
def patch(side, t, u, v):
    """A ring of the eyelid patch: t runs from the lashes (0) to the edge on the cheek, brow and side of the nose (1). Returned as seen from the front, x and z."""
    c, s = np.cos(PSI), np.sin(PSI); o = EC + eye_dir(u, v, 1) * ER; X = EC[0] + np.where(c > 0, .0370, .0305) * c; Z = EC[2] - .001 + np.where(s > 0, .0270, .0265) * s + .0030 * c
    return o[:, 0] + (X - o[:, 0]) * t, o[:, 2] + (Z - o[:, 2]) * t
def lids(side, e=None, **k):
    """Eyelids that rest on the eyeball and melt into the face around it."""
    c = EC * [side, 1, 1]; u, v = almond(**k); up = step(-.1, .5, np.sin(PSI)); rows = []; m = np.array([side, 1, 1])
    for i in range(NLID):
        s = i / (NLID - 1); g = s ** 1.1; x, z = patch(1, g, u, v); on = np.stack([x, face_y(x, z), z], 1); d = eye_dir(u * (1 + .5 * s), v * (1 + .5 * s) + 14 * s * np.sin(PSI), 1); shell = EC + d * (ER + .0022); w = step(.02, .50, s); q = shell * (1 - w)[..., None] + on * w if np.ndim(w) else shell * (1 - w) + on * w
        n = q - EC; n /= np.linalg.norm(n, axis=1)[:, None]; r = np.linalg.norm(q - EC, axis=1); lift = -.0020 * up * np.exp(-((s - .40) / .085) ** 2) + .0012 * up * np.exp(-((s - .20) / .11) ** 2) + .0008 * (1 - up) * np.exp(-((s - .16) / .10) ** 2) + .0002 - .0006 * step(.88, 1, s)
        q = (EC + n * np.maximum(r + lift, ER + .0010)[:, None]) * m; rows.append(q if e is None else q + (move(q, {**REST, **e}) - q) * step(.10, .60, s))
    first = c + eye_dir(u, v, side) * (ER - .0030); return np.stack([first] + rows)
def under_lids(p, s=.86):
    """Which points of the head lie behind the eyelids, so that part of the head can be left out."""
    u, v = almond(); a, b = patch(1, s ** 1.1, u, v); x, y = np.abs(p[:, 0]), p[:, 2]; ins = np.zeros(len(p), bool)
    for i in range(NPSI): j = i - 1; ins ^= ((b[i] > y) != (b[j] > y)) & (x < (a[j] - a[i]) * (y - b[i]) / (b[j] - b[i] + 1e-12) + a[i])
    return ins & (p[:, 1] < -.01)
def lashes(side, **k):
    """The dark line on the upper lid, ending in the little wing at the outer corner."""
    c = EC * [side, 1, 1]; u, v = almond(**k); i = np.arange(-1, NPSI // 2 + 1); n = len(i); t = np.linspace(0, 1, n); u, v = u[i], v[i]; wing = np.exp(-(t / .13) ** 2); L = .0022 + .0032 * step(1.02, .35, t) + .0048 * wing; comb = np.where(np.arange(n) % 2, 1.0, 1.0); a = eye_dir(u, v, side)
    r0 = c + a * (ER + .0012); r1 = c + eye_dir(u, v + 5.0 * step(1, .7, t), side) * (ER + .0030); lift = eye_dir(u + 10 * wing + 3 * (u / 53), v + 9 + 6 * wing, side); r2 = c + a * (ER + .0026) + (lift - a) * .035 * 0 + (a * .55 + eye_axes(side)[2] * .55 + eye_axes(side)[1] * .75 * wing[:, None]) * (L * comb)[:, None]; return np.stack([r0, r2, r1])
def brow(side, up=0., inner=0.):
    n = 26; t = np.linspace(0, 1, n); x = .0170 + .0560 * t; z = 1.5085 + .0090 * np.sin(2.8 * t ** 1.15) - .0070 * t ** 3 + .0022 * (1 - t) ** 2; th = .0057 * (1 - t ** 3.2) * (1 - .15 * t) + .0005; rows = []; y = {}
    for w in (-1, -.55, 0, .55, 1):
        X, Z = x - .0012 * w * (1 - t), z + th * w; d = np.stack([X, np.zeros(n), Z], 1) - [0, 0, 1.47]; d /= np.linalg.norm(d, axis=1)[:, None]; d[:, 1] = -np.sqrt(np.maximum(1e-4, 1 - 0 * x))
        yy = face_y(X, Z); rows.append(np.stack([X * side, yy - .0021 * (1 - w * w) - .0002, Z + up * .0085 * (1 - .3 * t) + inner * .006 * (1 - t) ** 2], 1))
    return np.stack(rows)
def head(e=REST, up=None):
    """All rings, from the back of the mouth to the back of the skull."""
    b = base(); e = {**REST, **e}; inn, out = lips(e); inn0, out0 = lips(REST); keep = b['out'] + 0; o = keep.copy(); o[:, 0] += out[:, 0] - out0[:, 0]; o[:, 2] += out[:, 1] - out0[:, 1]; o[:, 1] += .0035 * e['open'] * (PHI > np.pi) + .0030 * e['smile'] * (np.abs(out[:, 0]) / .036) ** 2 - .0045 * e['round']
    m = np.stack([inn[:, 0], np.zeros(NPHI), inn[:, 1] + MOUTH[2]], 1); k = np.abs(inn0[:, 0]) / P_W; m[:, 1] = o[:, 1] + .0004 + .0010 * k ** 3; rows = []; top = np.sin(PHI) >= 0
    for i in range(NIN): s = (NIN - i) / NIN; q = m.copy(); q[:, 0] *= 1 - .25 * s; q[:, 1] += .034 * s ** .8 + .001; mid = MOUTH[2] - .008 * e['open']; q[:, 2] = q[:, 2] + (mid - q[:, 2]) * (.55 * s ** 3) + np.where(top, .004, -.004) * np.sin(np.pi * min(1, s * 1.2)) * np.abs(np.sin(PHI)); rows.append(q)
    plump = np.where(top, .0072, .0088) * np.abs(np.sin(PHI)) ** .55 * (1 - .15 * e['smile'])
    for i in range(NLIP): s = i / (NLIP - 1); q = m * (1 - s) + o * s; arc = np.sin(np.pi * s ** .80) ; q[:, 1] -= plump * arc + .0002; q[:, 2] += np.where(top, -.0010, .0008) * np.sin(np.pi * s) * np.abs(np.sin(PHI)) * (1 - e['open']); rows.append(q)
    face = move(b['face'], e); shift = o - b['out']; near = np.array([(1 - j / 9) ** 2 if j < 9 else 0 for j in range(1, NFACE + 1)])[:, None, None]; still = move(b['out'], e) - b['out']; face = face + (shift - still) * near; rows = np.concatenate([np.stack(rows), face])
    return rows
def ear(p):
    q = (p - [.0925, .014, 1.4530]); a, b = np.radians(24), np.radians(-10); x = q[:, 0] * np.cos(a) - q[:, 1] * np.sin(a) * -1 * -1; x = q[:, 0] * np.cos(a) - q[:, 1] * np.sin(a); y = q[:, 0] * np.sin(a) + q[:, 1] * np.cos(a); z = q[:, 2]; y, z = y * np.cos(b) - z * np.sin(b), y * np.sin(b) + z * np.cos(b)
    v = np.stack([x, y, z], 1); w = 1 + z * 5.5; o = ellipsoid(v / np.stack([np.ones_like(w), np.clip(w, .6, 1.3), np.ones_like(w)], 1), (0.004, 0, 0), (.0095, .0185, .0300)); o = smin(o, ellipsoid(v, (.003, -.004, -.0235), (.0068, .0090, .0095)), .006)
    o = smax(o, -ellipsoid(v, (.0135, -.0015, .0040), (.0085, .0118, .0195)), .0035); o = smax(o, -ellipsoid(v, (.0100, -.0075, -.0040), (.0100, .0060, .0080)), .003)
    ridge = capsule(v, (.0052, .0065, -.010), (.0052, .0040, .014), .0028); o = smin(o, ridge, .004); o = smin(o, ellipsoid(v, (.0045, -.0140, -.0030), (.0045, .0040, .0062)), .003); return o
LOBE = np.array([.0992, .0045, 1.4275])
HC, HR = np.array([0, .034, 1.510]), np.array([.151, .143, .1425])
def hairline(x, y): ax = np.abs(x); return 1.560 - 5.5 * np.clip(ax - .034, 0, 1) ** 2 - 7.0 * np.clip(ax - .088, 0, 1)
def curls():
    g = (1 + 5 ** .5) / 2; pts = []; rng = np.random.default_rng(7); n = 400; i = np.arange(n); z = 1 - 2 * (i + .5) / n; a = 2 * np.pi * i / g; d = np.stack([np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z], 1); d += rng.normal(0, .035, d.shape); d /= np.linalg.norm(d, axis=1)[:, None]; r = rng.uniform(.0165, .0230, n); c = HC + d * (HR - r[:, None] * .92 + rng.uniform(-.004, .003, (n, 1)))
    keep = np.ones(n, bool); front = c[:, 1] < .012; to = np.array([0, -.10, 1.47]) - c; to /= np.linalg.norm(to, axis=1)[:, None]; tip = c + to * r[:, None] * .8; keep &= ~((tip[:, 1] < .018) & (tip[:, 2] < hairline(tip[:, 0], tip[:, 1]))); keep &= c[:, 2] > 1.380 + .02 * (c[:, 1] < .05); ear_ = (np.linalg.norm((c - [0, .010, 1.452]) * [0, 1, .95], axis=1) < .046 + r * .5) & (c[:, 1] < .05); keep &= ~ear_; pts.append(np.c_[c[keep], r[keep]])
    m = 560; i = np.arange(m); z = 1 - 2 * (i + .5) / m; a = 2 * np.pi * i / g; d = np.stack([np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z], 1); s = C + d * outer(C, d)[:, None]; h = hairline(s[:, 0], s[:, 1]); edge = (s[:, 1] < .012) & (s[:, 2] > h + .004) & (s[:, 2] > 1.462); r = rng.uniform(.0095, .0130, m); pts.append(np.c_[s[edge] + d[edge] * .006, r[edge]]); return np.concatenate(pts)
def hair_sdf():
    from scipy.spatial import cKDTree
    k = curls(); t = cKDTree(k[:, :3])
    def f(p):
        dist, i = t.query(p, k=8); d8 = dist - k[i, 3]; d = d8[:, 0]
        for j in range(1, 8): d = smin(d, d8[:, j], .0009)
        core = ellipsoid(p, HC, HR - .024); win = np.maximum(p[:, 1] - .020, p[:, 2] - hairline(p[:, 0], p[:, 1]) - .010); face = np.where(p[:, 1] < .030, (hairline(p[:, 0], p[:, 1]) + .008 - p[:, 2]), -1); face = np.maximum(face, 1.405 - p[:, 2]); core = np.maximum(core, face); eh = np.linalg.norm((p - [0, .012, 1.452]) * [0, 1, 1], axis=1); core = np.maximum(core, np.where(np.abs(p[:, 0]) > .07, .040 - eh, -1)); d = smin(d, core, .004)
        return d + .0014 * noise(p, 190, 3) + .0010 * noise(p, 360, 5)
    def shade(p):
        dist, i = t.query(p, k=2); d8 = np.sort(dist - k[i, 3], 1); return .30 + .95 * step(0, .0060, d8[:, 1] - d8[:, 0])
    f.shade = shade; return f
