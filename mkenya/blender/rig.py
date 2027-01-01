"""The skeleton, how each point of the surface follows it, and the poses. All in metres and world directions."""
import numpy as np
import body as B, head as M, shoes as Sh
from sdf import step, capsule, along
X = np.array([-1.0, 1, 1])
def bones():
    """name: (head, tail, parent)"""
    b = {'Root': ((0, 0, 0), (0, .15, 0), None), 'Hips': ((0, .012, .86), (0, .010, .96), 'Root'), 'Spine': ((0, .010, .96), (0, .008, 1.10), 'Hips'), 'Chest': ((0, .008, 1.10), (0, .012, 1.29), 'Spine'), 'Neck': ((0, .014, 1.29), (0, .010, 1.365), 'Chest'), 'Head': ((0, .010, 1.365), (0, .010, 1.62), 'Neck')}
    j = {k: [B.from_hand(q) for q in B.finger_joints(k)[0]] for k in B.FINGERS}; toe = Sh.O + Sh.FWD * .085 + [0, 0, .02]
    for s, m in (('L', 1), ('R', -1)):
        f = lambda p: tuple(np.asarray(p) * [m, 1, 1]); eye = M.big(M.EC * [m, 1, 1])
        b.update({f'Eye_{s}': (tuple(eye), tuple(eye + [0, -.03, 0]), 'Head'), f'Shoulder_{s}': (f((.03, .012, 1.255)), f(B.S), 'Chest'), f'UpperArm_{s}': (f(B.S), f(B.E), f'Shoulder_{s}'), f'LowerArm_{s}': (f(B.E), f(B.W), f'UpperArm_{s}'), f'Hand_{s}': (f(B.W), f(B.W + B.F * .07), f'LowerArm_{s}'),
                  f'UpperLeg_{s}': (f(B.H), f(B.K), 'Hips'), f'LowerLeg_{s}': (f(B.K), f(B.N), f'UpperLeg_{s}'), f'Foot_{s}': (f(B.N), f(toe), f'LowerLeg_{s}'), f'Toe_{s}': (f(toe), f(toe + Sh.FWD * .06), f'Foot_{s}')})
        for k, q in j.items():
            for i in range(3): b[f'{k}{i + 1}_{s}'] = (f(q[i]), f(q[i + 1]), f'Hand_{s}' if i == 0 else f'{k}{i}_{s}')
    b['Prop_R'] = (tuple((B.W + B.F * .08) * X), tuple((B.W + B.F * .12) * X), 'Hand_R'); return b
BONES = bones()
def spine(z, w=1.0): a, b, c, d, e = step(.93, 1.01, z), step(1.06, 1.15, z), step(1.275, 1.33, z), step(1.340, 1.385, z), 0; return {'Hips': w * (1 - a), 'Spine': w * a * (1 - b), 'Chest': w * b * (1 - c), 'Neck': w * c * (1 - d), 'Head': w * c * d}
def coat(p):
    out = {}; tot = np.zeros(len(p))
    for s, m in (('L', 1), ('R', -1)):
        P = p * [m, 1, 1]; armd = np.minimum(capsule(P, B.S, B.E, .053, .047), capsule(P, B.E, B.W, .05, .043)); w = step(-.020, .024, B.tube(np.c_[np.abs(P[:, 0]), P[:, 1:]], B.COAT) - armd * .6) * step(-.030, .055, (P - B.S) @ B.A) * step(.030, .085, P[:, 0]); mid = B.A + B.F; mid /= np.linalg.norm(mid); lo = step(-.036, .036, (P - B.E) @ mid) * w; hand = step(-.004, .016, (P - B.W) @ B.F) * lo * .5
        sh = step(.055, .125, P[:, 0]) * step(1.15, 1.225, P[:, 2]) * (1 - w) * .8; out[f'UpperArm_{s}'] = w - lo; out[f'LowerArm_{s}'] = lo - hand; out[f'Hand_{s}'] = hand; out[f'Shoulder_{s}'] = sh; tot += w + sh
    r = np.clip(1 - tot, 0, 1); sp = spine(np.minimum(p[:, 2], 1.27), r); return {**out, **sp}
def slacks(p):
    z = p[:, 2]; up = step(.885, .745, z); left = step(-.022, .022, p[:, 0]); lo = step(.505, .405, z); ft = step(.115, .055, z) * .25; rest = 1 - up; a = step(.93, 1.01, z); out = {'Hips': rest * (1 - a), 'Spine': rest * a}
    for s, w in (('L', left), ('R', 1 - left)): out[f'UpperLeg_{s}'] = up * w * (1 - lo); out[f'LowerLeg_{s}'] = up * w * lo * (1 - ft); out[f'Foot_{s}'] = up * w * lo * ft
    return out
def hand(p, s):
    q = B.to_hand(p * (X if s == 'R' else 1)); n = len(q); d = np.stack([capsule(q, B.finger_joints(k)[0][0], B.finger_joints(k)[0][3], .008) for k in B.FINGERS], 1); i = d.argmin(1); out = {f'Hand_{s}': np.ones(n)}; low = step(.004, -.014, q[:, 0])
    for f, k in enumerate(B.FINGERS):
        j, r = B.finger_joints(k); on = (i == f); prev = on * step(-.010 if k != 'Thumb' else -.012, .009, (q - j[0]) @ ((j[1] - j[0]) / np.linalg.norm(j[1] - j[0]))) * step(.007, .001, d[:, f]); out[f'Hand_{s}'] = out[f'Hand_{s}'] - prev; w = prev
        for g in (1, 2): t = step(-.005, .005, (q - j[g]) @ ((j[g + 1] - j[g - 1]) / np.linalg.norm(j[g + 1] - j[g - 1]))); out[f'{k}{g}_{s}'] = w * (1 - t); w = w * t
        out[f'{k}3_{s}'] = w
    out[f'LowerArm_{s}'] = out[f'Hand_{s}'] * low; out[f'Hand_{s}'] = out[f'Hand_{s}'] * (1 - low); return out
def shoe(p):
    out = {}
    for s, m in (('L', 1), ('R', -1)): q = Sh.local(p * [m, 1, 1]); on = (p[:, 0] * m > 0).astype(float); t = step(.070, .100, q[:, 1]); out[f'Foot_{s}'] = on * (1 - t); out[f'Toe_{s}'] = on * t
    return out
def face(p):
    r = np.hypot(p[:, 0], p[:, 1] - .012); low = step(1.385, 1.345, p[:, 2]) * step(.062, .050, r); return {'Head': 1 - low, 'Neck': low}
def neck(p): return spine(p[:, 2])
def only(name): return lambda p: {name: np.ones(len(p))}

# ---- poses ----
def rot(axis, deg): a = np.asarray(axis, float); a = a / np.linalg.norm(a); t = np.radians(deg); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K
def euler(pitch=0, yaw=0, roll=0): """Pitch: nod down. Yaw: turn to her left. Roll: lean to her left."""; return rot((0, 0, 1), yaw) @ rot((1, 0, 0), pitch) @ rot((0, 1, 0), roll)
def turn(a, b):
    a, b = np.asarray(a) / np.linalg.norm(a), np.asarray(b) / np.linalg.norm(b); c = np.cross(a, b); s = np.linalg.norm(c); return np.eye(3) if s < 1e-7 else rot(c, np.degrees(np.arctan2(s, a @ b)))
def frame(x, y): x = np.asarray(x, float); x = x / np.linalg.norm(x); y = np.asarray(y, float); y = y - x * (x @ y); y /= np.linalg.norm(y); return np.stack([x, y, np.cross(x, y)], 1)
def bend(a, target, l1, l2, hint):
    """Two bones reaching for a point: where the middle joint goes."""
    v = target - a; d = min(np.linalg.norm(v), (l1 + l2) * .9985); u = v / np.linalg.norm(v); h = np.asarray(hint, float); h = h - u * (h @ u); h /= np.linalg.norm(h); c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d); return a + u * l1 * c + h * l1 * np.sqrt(max(0, 1 - c * c)), a + u * d
REST = {n: np.array(v[0]) for n, v in BONES.items()}
class Pose:
    """Turns simple instructions into the turn of every bone, measured from the rest pose."""
    def __init__(s, hips=(0, 0, 0), pelvis=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0), eyes=(0, 0), shrug=(0, 0), R=None, L=None, curl_R=None, curl_L=None):
        G, P = {'Root': np.eye(3)}, {'Root': np.zeros(3)}; s.G, s.P = G, P; s.hips = np.array(hips, float)
        def put(n, r, at=None): p = BONES[n][2]; G[n] = r; P[n] = P[p] + G[p] @ (REST[n] - REST[p]) if at is None else at
        put('Hips', euler(*pelvis), REST['Hips'] + s.hips); put('Spine', G['Hips'] @ euler(*spine)); put('Chest', G['Spine'] @ euler(*chest)); put('Neck', G['Chest'] @ euler(*neck)); put('Head', G['Neck'] @ euler(*head))
        for i, (e, m) in enumerate((('L', 1), ('R', -1))):
            put(f'Eye_{e}', G['Head'] @ euler(eyes[0], eyes[1])); put(f'Shoulder_{e}', G['Chest'] @ rot((0, 1, 0), -m * shrug[i]))
            arm = (L if e == 'L' else R) or dict(to=(.226 * m, -.020, .820), pole=(m * .25, 1, -.1), point=(m * .02, -.16, -1), thumb=(-m * .15, -1, .2)); f = np.array([m, 1, 1.0]); Cg = G['Chest']; o = P['Chest'] - Cg @ REST['Chest'] if arm.get('local', True) else np.zeros(3); Cg = Cg if arm.get('local', True) else np.eye(3)
            sh = P[f'Shoulder_{e}'] + G[f'Shoulder_{e}'] @ (REST[f'UpperArm_{e}'] - REST[f'Shoulder_{e}']); el, wr = bend(sh, o + Cg @ np.array(arm['to'], float), .228, np.linalg.norm(B.W - B.E), Cg @ np.array(arm['pole'], float))
            hx, ht = Cg @ np.array(arm['point'], float), Cg @ np.array(arm['thumb'], float); u = turn(B.A * f, el - sh)
            if np.linalg.norm(np.cross(el - sh, wr - el)) > 1e-5: u = s.mix(u, frame(el - sh, wr - el) @ frame(B.A * f, [0, -1, 0]).T, arm.get('twist', .4), el - sh)
            put(f'UpperArm_{e}', u); hand = frame(hx, ht) @ frame(B.HX * f, B.HY * f).T; low = turn(u @ (B.F * f), wr - el) @ u; put(f'LowerArm_{e}', s.mix(low, turn(hx, wr - el) @ hand, .5, wr - el)); put(f'Hand_{e}', hand)
            c = {**dict(Index=(14, 20, 14), Middle=(18, 24, 16), Ring=(22, 26, 18), Little=(26, 28, 18), Thumb=(6, 10, 8), spread=0), **((curl_L if e == 'L' else curl_R) or {})}; ax = B.HY * f * m
            for k in B.FINGERS:
                j = B.finger_joints(k)[0]; r = hand
                for g in range(3): a = ax if k != 'Thumb' else (np.cross(B.HAND @ (j[1] - j[0]), B.HAND @ np.array([.1, -.75, -.65])) * f * m) ; r = r @ rot(a, -c[k][g] if k != 'Thumb' else c[k][g]) @ (rot(B.HZ * f, m * c['spread'] * {'Index': -1, 'Middle': -.2, 'Ring': .5, 'Little': 1.2, 'Thumb': -1.5}[k]) if g == 0 else np.eye(3)); put(f'{k}{g + 1}_{e}', r)
            hp = P['Hips'] + G['Hips'] @ (REST[f'UpperLeg_{e}'] - REST['Hips']); l1, l2 = np.linalg.norm(B.K - B.H), np.linalg.norm(B.N - B.K); kn, an = bend(hp, REST[f'Foot_{e}'], l1, l2, (m * .25, -1, 0)); put(f'UpperLeg_{e}', turn((B.K - B.H) * f, kn - hp)); put(f'LowerLeg_{e}', turn((B.N - B.K) * f, an - kn)); put(f'Foot_{e}', np.eye(3)); put(f'Toe_{e}', np.eye(3))
        put('Prop_R', G['Hand_R'])
    @staticmethod
    def mix(a, b, w, axis):
        """Part of the way from a to b, turning about the length of the bone."""
        axis = axis / np.linalg.norm(axis); d = b @ a.T; ang = np.degrees(np.arctan2(axis @ np.array([d[2, 1] - d[1, 2], d[0, 2] - d[2, 0], d[1, 0] - d[0, 1]]) / 2, (np.trace(d) - 1) / 2)); return rot(axis, ang * w) @ a
    def at(s, n, p): return s.P[n] + (p - REST[n]) @ s.G[n].T
HOLD = dict(to=(-.142, -.163, 1.082), pole=(-.62, .22, -.80), point=(.93, -.30, .36), thumb=(-.36, -.06, .93))
GRIP = dict(Index=(2, 64, 74), Middle=(6, 80, 80), Ring=(4, 80, 80), Little=(2, 74, 78), Thumb=(-24, 6, 12), spread=-13)
LEAN = 20                                                  # how far the fingers rise across the card, in degrees
def card_place():
    """Where the card sits in the hand's own space: against the palm, its edge in the bend of the fingers."""
    t = np.radians(LEAN); up, side = np.array([np.sin(t), np.cos(t), 0]), np.array([np.cos(t), -np.sin(t), 0]); edge = min(B.finger_joints(k)[0][1] @ side - B.FINGERS[k][3] - .0042 for k in ('Index', 'Middle', 'Ring', 'Little')); return side, up, side * (edge - CARD[0] / 2) + up * .054 + np.array([0, 0, -.0231])
CARD = np.array([.106, .0016, .232])
def press(p, w, skin=False):
    """Flattens the cuff against the card she holds, as cloth would: w are the bone weights of points p. Further than 58 mm outside the card nothing changes."""
    s = Pose(**STAND); i = np.flatnonzero((p[:, 0] < -.25) & (sum(x for k, x in w.items() if k.endswith('_R') and ('Arm' in k or 'Hand' in k)) > .5)); p = p.copy(); m = np.zeros((len(i), 3, 3)); q = np.zeros((len(i), 3)); tot = sum(w.values())[i]
    for k, x in w.items(): x = x[i] / tot; m += x[:, None, None] * s.G[k]; q += x[:, None] * s.at(k, p[i])
    side, up, mid = card_place(); h = B.to_hand((REST['Prop_R'] + (q - s.P['Prop_R']) @ s.G['Prop_R']) * X); d = h - mid * [1, 1, 0]; out = np.hypot(np.maximum(np.abs(d @ side) - CARD[0] / 2, 0), np.maximum(np.abs(d @ up) - CARD[2] / 2, 0)); top = mid[2] + CARD[1] / 2 + .0011
    z = h[:, 2]; t = (1 - step(.018, .058, out)) * (1 - step(.110, .140, top - z)) * (w['LowerArm_R'][i] / tot if skin else 1); h2 = h.copy(); h2[:, 2] = z + (top + .0025 * np.logaddexp(0, (z - top) / .0025) - z) * t; dq = ((B.from_hand(h2) - B.from_hand(h)) * X) @ s.G['Prop_R'].T; p[i] += np.linalg.solve(m, dq[:, :, None])[:, :, 0]; return p
STAND = dict(hips=(-.012, 0, 0), pelvis=(0, 0, -1.6), spine=(0, 0, 1.4), chest=(-1, 0, .8), neck=(2, 0, 0), head=(0, -3, 2.5), R=HOLD, curl_R=GRIP)
