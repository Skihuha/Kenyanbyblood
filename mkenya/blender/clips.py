"""The six clips. Each starts and ends in her standing pose, so any clip loops and any clip can follow another."""
import numpy as np, bpy, rig as R
from mathutils import Quaternion
FPS, STEP = 30, 3
DOWN = dict(to=(.226, -.020, .820), pole=(.25, 1, -.1), point=(.02, -.16, -1), thumb=(-.15, -1, .2)); LIFT = dict(to=(.285, -.230, 1.060), pole=(.7, .5, -.8), point=(.10, -1, .25), thumb=(-.45, .1, .9))
RELAX = dict(Index=(14, 20, 14), Middle=(18, 24, 16), Ring=(22, 26, 18), Little=(26, 28, 18), Thumb=(6, 10, 8), spread=0); OPEN = dict(Index=(2, 4, 3), Middle=(2, 4, 3), Ring=(3, 5, 3), Little=(4, 6, 4), Thumb=(0, 0, 0), spread=7); FIST = dict(Index=(72, 88, 50), Middle=(74, 90, 52), Ring=(76, 90, 52), Little=(78, 90, 52), Thumb=(26, 34, 30), spread=0); POINT = {**FIST, 'Index': (2, 3, 2), 'Thumb': (22, 30, 24)}; SOFT = dict(Index=(20, 34, 22), Middle=(48, 62, 40), Ring=(56, 68, 44), Little=(60, 70, 44), Thumb=(4, 8, 6), spread=0)
BASE = dict(hips=R.STAND['hips'], pelvis=R.STAND['pelvis'], spine=R.STAND['spine'], chest=R.STAND['chest'], neck=R.STAND['neck'], head=R.STAND['head'], eyes=(0, 0), shrug=(0, 0), R=R.HOLD, L=DOWN, curl_R=dict(R.GRIP), curl_L=RELAX)
UP = lambda x=0.0: dict(to=(.300 + .035 * x, -.150, 1.375), pole=(.8, .25, -1), point=(.10 + .42 * x, -.16, 1), thumb=(-1, .10, .10 + .42 * x))
TALK = lambda a=0.0, b=0.0: dict(to=(.225 + .03 * a, -.215, 1.065 + .03 * b), pole=(.6, .4, -1), point=(.35 + .2 * a, -.9, .30 + .2 * b), thumb=(.95, .30, .15))
AIM = dict(to=(.445, -.215, 1.255), pole=(.3, .4, -1), point=(.88, -.45, .10), thumb=(-.05, -.1, 1)); CHEER = lambda k=0.0: dict(to=(.262, -.075, 1.500 + .03 * k), pole=(1, .1, -.5), point=(-.05, -.12, 1), thumb=(-1, -.2, 0)); CARD_UP = lambda k=0.0: dict(to=(-.205, -.190, 1.215 + .025 * k), pole=(-1, .3, -.6), point=(.70, -.12, .68), thumb=(-.58, -.10, .78))
CHIN = dict(to=(.106, -.160, 1.262), pole=(.7, .1, -1), point=(-.74, .06, .62), thumb=(.52, -.20, .80))
CLIPS = {
 'Blinking': (5, [(0, {}), (2.4, dict(head=(1, -1, 2), eyes=(1, -3))), (5, {})], {}, [.7, 2.3, 2.62, 4.1]),
 'Idle': (6, [(0, {}), (2.2, dict(hips=(-.006, 0, 0), head=(-1, 4, 1), eyes=(0, 3))), (3.2, dict(hips=(-.004, 0, 0), head=(-1, 4, 1), eyes=(0, 0))), (6, {})], {}, [1.5, 4.3]),
 'Wave': (4, [(0, {}), (.35, dict(L=LIFT, curl_L=OPEN)), (.75, dict(L=UP(-.6), curl_L=OPEN, head=(-2, 6, 5), chest=(-2, 2, -1.5), shrug=(6, 0)))] + [(1.05 + .30 * i, dict(L=UP(1 if i % 2 == 0 else -.6), curl_L=OPEN, head=(-2, 6, 5 + (i % 2)), chest=(-2, 2, -1.5), shrug=(6, 0))) for i in range(6)] + [(3.05, dict(L=UP(0), curl_L=OPEN, head=(-1, 4, 4), shrug=(4, 0))), (3.5, dict(L=LIFT, curl_L=RELAX)), (4, {})], {'Happy': [(.3, 0), (.8, .85), (2.8, .85), (3.5, 0)]}, [3.3]),
 'Talking': (6, [(0, {}), (.6, dict(L=TALK(), curl_L=OPEN, head=(2, 2, 2))), (1.3, dict(L=TALK(1, .8), curl_L=OPEN, head=(-3, 5, 3), chest=(-2, 2, 0))), (2.0, dict(L=TALK(.2, -.6), curl_L=RELAX, head=(4, 0, 0))), (2.8, dict(L=TALK(.8, .6), curl_L=OPEN, head=(-2, -6, -1), chest=(-1, -2, 1))), (3.6, dict(L=TALK(-.4, .2), curl_L=OPEN, head=(3, -3, 2))), (4.4, dict(L=TALK(1, .3), curl_L=OPEN, head=(-1, 4, 4), chest=(-2, 2, 0))), (5.2, dict(L=TALK(0, -1), curl_L=RELAX, head=(3, 0, 2))), (6, {})], 'speech', [1.0, 3.2, 5.0]),
 'Pointing': (4, [(0, {}), (.40, dict(L=LIFT, curl_L=RELAX, head=(0, 4, 2))), (.85, dict(L=AIM, curl_L=POINT, head=(1, 28, 2), chest=(-1, 7, 0), eyes=(0, 10), hips=(.004, 0, 0))), (1.7, dict(L=AIM, curl_L=POINT, head=(0, 5, 4), chest=(-1, 6, 0), eyes=(0, 0), hips=(.006, 0, 0))), (2.6, dict(L=AIM, curl_L=POINT, head=(1, 18, 2), chest=(-1, 7, 0), eyes=(0, 6), hips=(.004, 0, 0))), (3.4, dict(L=LIFT, curl_L=RELAX, head=(0, 4, 2))), (4, {})], {'Smile': [(.4, 0), (1, .8), (3, .8), (3.8, 0)], 'BrowsUp': [(.4, 0), (.9, .7), (1.8, .2), (3.2, 0)]}, [.55, 3.2]),
 'Celebrating': (4, [(0, {}), (.35, dict(L=LIFT, curl_L=RELAX, hips=(-.008, 0, -.022), spine=(4, 0, 0)))] + [(.8 + .32 * i, dict(L=CHEER(1 if i % 2 == 0 else -.6), R=CARD_UP(1 if i % 2 == 0 else -.4), curl_L=FIST, hips=(.010 * (-1) ** (i // 2), 0, -.002 if i % 2 == 0 else -.020), chest=(-5, 0, 3 * (-1) ** (i // 2)), head=(-5, 3, 4 * (-1) ** (i // 2)), shrug=(12, 6))) for i in range(8)] + [(3.5, dict(L=LIFT, curl_L=RELAX, hips=(-.010, 0, -.008))), (4, {})], {'Happy': [(.25, 0), (.8, 1), (3.1, 1), (3.8, 0)]}, [3.45]),
 'Thinking': (6, [(0, {}), (.5, dict(L=LIFT, curl_L=RELAX)), (1.1, dict(L=CHIN, curl_L=SOFT, head=(-1, 6, 6), eyes=(-11, 10), chest=(1, 2, 0), hips=(-.016, 0, 0))), (2.6, dict(L=CHIN, curl_L=SOFT, head=(-3, 9, 7), eyes=(-13, 12), chest=(1, 2, 0), hips=(-.018, 0, 0))), (3.4, dict(L=CHIN, curl_L=SOFT, head=(1, -4, 5), eyes=(-9, -11), chest=(1, 1, 0), hips=(-.016, 0, 0))), (4.8, dict(L=CHIN, curl_L=SOFT, head=(0, 2, 5), eyes=(0, 0), chest=(1, 2, 0), hips=(-.014, 0, 0))), (5.5, dict(L=LIFT, curl_L=RELAX, head=(-2, 2, 3))), (6, {})], {'Thinking': [(.5, 0), (1.2, 1), (4.2, 1), (4.8, 0)], 'Smile': [(4.3, 0), (4.8, .8), (5.4, .6), (6, 0)], 'BrowsUp': [(4.4, 0), (4.8, .8), (5.4, 0)]}, [1.0, 3.0, 4.6])}
def lerp(a, b, t): return {k: lerp(a[k], b[k], t) for k in a} if isinstance(a, dict) else np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t
def at(keys, t):
    i = max(k for k in range(len(keys)) if keys[k][0] <= t + 1e-9); a = {**BASE, **keys[i][1]}
    if i == len(keys) - 1: return lerp(a, a, 0)
    b = {**BASE, **keys[i + 1][1]}; u = (t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]); return lerp(a, b, u * u * (3 - 2 * u))
def pose(name, t):
    T, keys, _, _ = CLIPS[name]; k = at(keys, t); br = np.sin(2 * np.pi * t / T * round(T / 3)); sw = np.sin(2 * np.pi * t / T); k['chest'] = k['chest'] + [-.9 * br, 0, .3 * sw]; k['spine'] = k['spine'] + [.35 * br, .4 * sw, 0]; k['head'] = k['head'] + [.6 * br, .7 * sw, .4 * np.sin(4 * np.pi * t / T)]; k['shrug'] = k['shrug'] + [.8 * br, .8 * br]; k['hips'] = k['hips'] + [.0015 * sw, 0, -.0010 + .0010 * np.cos(2 * np.pi * t / T)]
    for a in 'LR': k[a]['to'] = k[a]['to'] + [0, -.0015 * br, .0022 * br]
    return R.Pose(**k)
def faces(name):
    """{shape: [(second, value)]}"""
    T, _, f, blinks = CLIPS[name]; out = {k: list(v) for k, v in f.items()} if isinstance(f, dict) else {}
    if f == 'speech':
        rng = np.random.default_rng(11); out = {'Talk_A': [], 'Talk_E': [], 'Talk_O': [], 'BrowsUp': [(0, 0), (1.2, .6), (1.8, 0), (2.6, .5), (3.2, 0), (4.2, .6), (5, 0)]}; t = .20; last = ''
        for k in ('Talk_A', 'Talk_E', 'Talk_O'): out[k].append((0, 0))
        while t < 5.55:
            pick = rng.choice([k for k in ('Talk_A', 'Talk_E', 'Talk_O') if k != last]); last = pick; v = float(rng.uniform(.45, .95)) if not (2.05 < t < 2.35 or 3.75 < t < 4.0) else 0
            for k in ('Talk_A', 'Talk_E', 'Talk_O'): out[k].append((t, v if k == pick else 0))
            t += float(rng.uniform(.13, .20))
        for k in ('Talk_A', 'Talk_E', 'Talk_O'): out[k].append((5.75, 0))
    out['Blink'] = [p for b in blinks for p in ((b - .10, 0), (b, 1), (b + .05, 1), (b + .20, 0))]; return {k: ([(0, v[0][1])] if v[0][0] > 0 else []) + v + ([(T, v[0][1])] if v[-1][0] < T else []) for k, v in out.items()}
def make(arm, face, set_pose):
    sk = face.data.shape_keys
    for ob in (arm, sk): ob.animation_data_create()
    for name, (T, *_ ) in CLIPS.items():
        act = bpy.data.actions.new(name); arm.animation_data.action = act; last = {}
        for fr in range(0, T * FPS + 1, STEP):
            p = pose(name, 0 if fr == T * FPS else fr / FPS)
            for n, m in ASM.basis(arm, p).items():
                b = arm.pose.bones[n]; q = m.to_quaternion(); q = -q if n in last and last[n].dot(q) < 0 else q; last[n] = q; b.rotation_quaternion = q
                if n not in ('Root', 'Prop_R'): b.keyframe_insert('rotation_quaternion', frame=fr)
                if n == 'Hips': b.location = m.translation; b.keyframe_insert('location', frame=fr)
        fa = bpy.data.actions.new(name + '_face'); sk.animation_data.action = fa
        shown = faces(name)
        for kb in sk.key_blocks[1:]:
            for t, v in shown.get(kb.name, [(0, 0), (T, 0)]): kb.value = v; kb.keyframe_insert('value', frame=round(t * FPS))
        for ob, a in ((arm, act), (sk, fa)):
            ob.animation_data.action = None; tr = ob.animation_data.nla_tracks.new(); tr.name = name; st = tr.strips.new(name, 0, a); st.name = name; tr.mute = name != 'Idle'
        for a in (act, fa):
            a.use_fake_user = True
            for c in a.layers[0].strips[0].channelbags[0].fcurves:
                for kp in c.keyframe_points: kp.interpolation = 'LINEAR'
    [setattr(kb, 'value', 0) for kb in sk.key_blocks]
import assemble as ASM
