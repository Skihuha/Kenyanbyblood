"""Mkenya's proportions and every surface below the face. Metres. Z is up, she faces -Y, her left is +X."""
import numpy as np
from sdf import *

S = np.array([.142, .008, 1.236]); A = np.array([np.sin(np.radians(42)), 0, -np.cos(np.radians(42))])   # shoulder, and the way the arm hangs at rest
E = S + A * .228; W = E + A * .205 + np.array([0, -.012, 0]); F = (W - E) / np.linalg.norm(W - E)       # elbow, wrist, forearm
H = np.array([.092, .004, .815]); K = np.array([.126, -.008, .455]); N = np.array([.152, .014, .088])     # hip, knee, ankle
prof = lambda z, t: np.stack([np.interp(z, *zip(*[(r[0], r[i]) for r in t])) for i in range(1, len(t[0]))], 0)
def smooth_prof(t):
    from scipy.interpolate import PchipInterpolator
    t = sorted(t); z = [r[0] for r in t]; fs = [PchipInterpolator(z, [r[i] for r in t]) for i in range(1, len(t[0]))]
    return lambda q: [f(np.clip(q, z[0], z[-1])) for f in fs]
#            z     half width  half depth  centre y
COAT = smooth_prof([(.86, .150, .112, .004), (.905, .157, .117, .004), (.925, .163, .122, .004), (.955, .163, .122, .004), (1.0, .153, .113, .004), (1.05, .143, .104, .004), (1.1, .143, .104, .002), (1.15, .149, .108, .002), (1.2, .157, .104, .006), (1.235, .163, .092, .010), (1.262, .166, .080, .013), (1.278, .158, .074, .014), (1.293, .128, .069, .014), (1.308, .094, .066, .013), (1.325, .070, .064, .012), (1.36, .060, .058, .008)])
SEAT = smooth_prof([(.75, .200, .126, .012), (.80, .197, .134, .014), (.84, .184, .132, .012), (.88, .171, .121, .008), (.92, .158, .108, .006), (.96, .138, .100, .004), (1.0, .132, .095, .004)])
SET_C, SET_N = S + A * .004, (A * .55 + np.array([.84, 0, .10])) / np.linalg.norm(A * .55 + np.array([.84, 0, .10]))      # where the sleeve is set in
def tube(p, table):
    a, b, c = table(p[:, 2]); q = np.hypot(p[:, 0] / a, (p[:, 1] - c) / b); return (q - 1) * np.minimum(a, b) * .96
def folds(t, around, rows):
    """Soft creases: each row is place along, width, depth, how many, slant."""
    d = 0
    for c, w, amp, n, slant in rows: d = d + amp * bump(t, c, w) * (.35 + .65 * np.sin(around * .5 + slant * 2) ** 2) * np.sin((t - c) * n * 6.283 + np.sin(around + slant) * 2.6 + np.sin(around * 3 + slant) * .8 + slant)
    return d
def coat(p):
    q = p * [1, 1, 1]; side = np.where(p[:, 0] >= 0, 1.0, -1.0); m = np.abs(q[:, 0]); P = np.stack([m, q[:, 1], q[:, 2]], 1); z = P[:, 2]
    body = tube(P, COAT); body = np.maximum(body, z - 1.318)                                            # the neckline
    body = smax(body, -np.maximum(np.hypot(P[:, 0], P[:, 1] - .012) - .0595, 1.240 - z), .003); body = np.maximum(body, -np.maximum(P[:, 0] - .0040 - np.clip(z - 1.262, 0, 1) * .33, np.maximum(1.284 - z, P[:, 1])))      # room for the neck, open in front
    for c in (.058,): body = smin(body, ellipsoid(P, (c, -.070, 1.135), (.056, .050, .056)), .045)
    ang = np.arctan2(P[:, 1], P[:, 0] * side)
    body += folds(z, ang, [(.985, .030, .0030, 26, .4), (1.045, .045, .0022, 19, 2.1)]) * (.55 + .45 * np.abs(np.sin(ang * 1.5 + 1)))
    band = np.maximum(tube(P, COAT) - .001, np.maximum(.905 - z, z - .938)); body = smin(np.maximum(body, .93 - z), band, .006)   # the hem
    u = along(P, S, E); f = along(P, E, W); d1 = smin(capsule(P, S, E, .0500, .0455), capsule(P, (.050, .012, 1.262), S, .042, .050), .02); d2 = capsule(P, E, W, .0462, .0425); a1 = np.arctan2(P[:, 1], (P - S) @ np.cross(A, [0, 1, 0]))
    arm = smin(d1, d2, .03); arm = np.maximum(arm, (P - W) @ F + .004)
    arm += folds(u, a1, [(.90, .14, .0022, 4.2, .7), (.42, .22, .0012, 2.6, 2.3)]) + folds(f, a1, [(.10, .14, .0022, 4.5, 1.9), (.86, .12, .0024, 5.2, .3)])
    cuff = np.maximum(capsule(P, E, W + F * .05, .034, .034), np.maximum(-((P - W) @ F) - .022, (P - W) @ F - .010)); arm = smin(arm, cuff, .004)
    d = smin(body, arm, .034)
    crease = bump(np.abs((P - SET_C) @ SET_N), 0, .0035) * (z > 1.14) * step(.10, .13, m); d += .0022 * crease                       # armhole seam
    zipline = bump(p[:, 0], 0, .0045) * (P[:, 1] < 0); d += .0032 * zipline; return d
def collar(p):
    z = p[:, 2]; back = step(-.05, .05, p[:, 1]); top = 1.349 + .010 * back; lean = (z - 1.28) * .03; c = .012 - .10 * (z - 1.28)
    r = np.hypot(p[:, 0] / 1.03, p[:, 1] - c); mid = .0675 + lean; d = np.abs(r - mid) - .0052; d = smax(d, z - top, .006); d = smax(d, 1.262 - z, .004)
    open_ = .004 + np.clip(z - 1.262, 0, 1) * .33; gap = np.where(p[:, 1] < 0, open_ - np.abs(p[:, 0]), -1.0); return smax(d, gap, .005)
#           z    centre x  half width  half depth  centre y
LEG = smooth_prof([(.060, .154, .0590, .066, .016), (.105, .153, .0585, .064, .014), (.233, .146, .0590, .065, .006), (.376, .135, .0580, .066, -.004), (.455, .127, .0600, .070, -.007), (.52, .120, .0630, .075, -.006), (.66, .110, .0830, .096, 0), (.776, .1010, .0990, .116, .010), (.86, .094, .0960, .116, .010)])
def slacks(p):
    P = np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1); z = P[:, 2]; seat = tube(P, SEAT); seat = smax(seat, .778 - z, .06)
    seat = smin(seat, ellipsoid(P, (.078, .062, .800), (.082, .074, .080)), .05); cx, a, b, c = LEG(z); q = np.hypot((P[:, 0] - cx) / a, (P[:, 1] - c) / b); leg = (q - 1) * np.minimum(a, b) * .96; leg = smax(np.maximum(leg, .062 - z), z - .860, .03); a = np.arctan2(P[:, 1] - c, P[:, 0] - cx)
    leg += folds(z, a, [(.455, .060, .0030, 13, .6), (.12, .045, .0040, 21, 1.4), (.735, .035, .0026, 15, 2.5), (.30, .06, .0012, 9, .2)])
    leg -= .0014 * bump(np.abs(a + 1.571), 0, .10) * step(.10, .2, z); d = smin(seat, leg, .034)
    d += .0012 * bump(np.abs(np.abs(a) - .10), 0, .03) * step(.80, .70, z)                                                         # side seam
    d += .0016 * bump(np.hypot(P[:, 0] - .150, (z - .925) * .9), .078, .0022) * (P[:, 1] < -.01) * (z < .918)                         # pocket edge
    d += .0014 * bump(p[:, 0], .004, .0022) * (P[:, 1] < 0) * step(.800, .815, z); return np.maximum(d, z - .97)                    # fly

FINGERS = {'Index': ((.070, .0215, .001), (.98, .10, -.10), .058, .0084), 'Middle': ((.074, .0072, .002), (1, .02, -.12), .064, .0086), 'Ring': ((.071, -.0072, .001), (1, -.06, -.14), .059, .0083), 'Little': ((.064, -.0205, -.002), (.98, -.15, -.16), .046, .0074), 'Thumb': ((.016, .024, -.0035), (.70, .66, -.30), .062, .0102)}
def finger_joints(k):
    o, d, L, r = FINGERS[k]; o, d = np.array(o), np.array(d) / np.linalg.norm(d); out = [o]; bend = np.radians(9 if k != 'Thumb' else 6); dn = np.array([0, 0, -1.0])
    for s in (.44, .31, .25): out.append(out[-1] + d * L * s); side = np.cross(d, dn); side /= np.linalg.norm(side); d = d * np.cos(bend) + np.cross(side, d) * np.sin(bend)
    return out, r
HX, HY = F, np.array([0, -1.0, 0]); HY = HY - F * (HY @ F); HY /= np.linalg.norm(HY); HZ = np.array([-F[2], 0, F[0]]); HZ = HZ - HX * (HZ @ HX) - HY * (HZ @ HY); HZ /= np.linalg.norm(HZ); HAND = np.stack([HX, HY, HZ], 1); HS = 1.02
to_hand = lambda p: ((p - W) @ HAND) / HS
from_hand = lambda q: W + (np.asarray(q) * HS) @ HAND.T
def hand_local(q):
    d = box(q - [.040, .001, 0], (.036, .031, .0125), .012); d = smin(d, ellipsoid(q, (.030, .020, -.004), (.026, .016, .0098)), .010); d = smin(d, capsule(q, (-.05, 0, 0), (.012, 0, 0), .0205, .0195), .016)
    for k in FINGERS:
        j, r = finger_joints(k); f = capsule(q, j[0] - (j[1] - j[0]) * .35, j[1], r * 1.06, r)
        f = smin(f, capsule(q, j[1], j[2], r, r * .93), .003); f = smin(f, capsule(q, j[2], j[3] - (j[3] - j[2]) * .3, r * .95, r * .84), .003)
        d = smin(d, f, .0085 if k == 'Thumb' else .0045)
    return d
def nails(q):
    """0..1 where a nail is."""
    w = np.zeros(len(q))
    for k in FINGERS:
        j, r = finger_joints(k); d = j[3] - j[2]; d /= np.linalg.norm(d); up = np.array([0, 0, 1.0]) if k != 'Thumb' else np.array([-.45, .55, .7]); up = up - d * (up @ d); up /= np.linalg.norm(up); s = np.cross(d, up); c = j[2] + (j[3] - j[2]) * .72 + up * r * .8; v = q - c
        w = np.maximum(w, step(1.15, .95, np.sqrt(((v @ d) / (r * .82)) ** 2 + ((v @ s) / (r * .62)) ** 2)) * ((v @ up) > -r * .45))
    return w
