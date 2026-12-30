"""Puts Mkenya together in Blender: surfaces, materials, skeleton, expressions."""
import sys, os, time; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); import numpy as np, bpy
from mathutils import Matrix
from sdf import *; import body as B, head as M, shoes as Sh, rig as R, build as G
TEX = os.path.join(HERE, '..', 'textures'); say = G.say
SKIN, BLUSH, LIP, INSIDE = np.array([.440, .098, .026]), np.array([.560, .092, .036]), np.array([.500, .044, .034]), np.array([.10, .012, .012])
def skin(p):
    c = np.tile(SKIN, (len(p), 1)); ax = np.abs(p[:, 0]); front = step(.02, -.04, p[:, 1]); mixin = lambda c, t, w: c * (1 - w[:, None]) + np.asarray(t) * w[:, None]
    c = mixin(c, BLUSH, .42 * front * np.exp(-((ax - .054) / .022) ** 2 - ((p[:, 2] - 1.4400) / .015) ** 2)); c = mixin(c, BLUSH, .28 * front * np.exp(-(p[:, 0] / .012) ** 2 - ((p[:, 2] - 1.4360) / .010) ** 2))
    c = mixin(c, [.060, .012, .008], .92 * front * step(1.25, .70, np.hypot((ax - .0078) / .0044, (p[:, 1] + .0985) / .0056)) * step(1.4295, 1.4265, p[:, 2]) * step(1.415, 1.418, p[:, 2]))
    crease = np.exp(-((np.hypot((ax - .0150) / 1.0, (p[:, 2] - 1.4335) / 1.0) - .0105) / .0022) ** 2) * step(.012, .019, ax); c = mixin(c, SKIN * .45, .32 * front * crease); c = mixin(c, SKIN * .50, .50 * front * np.exp(-(p[:, 0] / .017) ** 4 - ((p[:, 2] - 1.4225) / .0035) ** 2))
    c = mixin(c, [.230, .050, .016], .70 * front * np.exp(-((ax - .042) / .024) ** 2 - ((p[:, 2] - 1.4870) / .0075) ** 2)); c = mixin(c, [.22, .055, .020], .65 * step(1.368, 1.335, p[:, 2])); return mixin(c, [.42, .130, .048], .5 * front * np.exp(-(p[:, 0] / .035) ** 2 - ((p[:, 2] - 1.530) / .022) ** 2))
NR = M.NIN + M.NLIP + M.NFACE; RINGS = 1 + M.NLID
def teeth(e):
    a = np.radians(np.linspace(-68, 68, 33)); y0 = M.face_y(np.zeros(1), M.MOUTH[2:3] + .0015)[0] + .0125; rows = []
    for z, k in ((1.4090, 1), (1.4005, 1), (1.3920, .97), (1.3900, .90)): gap = 1 - .035 * np.abs(np.sin(a * 5.2)); rows.append(np.stack([.0290 * k * np.sin(a) * gap, y0 + .036 * (1 - np.cos(a) * k * gap), np.full(33, z)], 1))
    return np.stack(rows)
def tongue(e): i, j = np.meshgrid(np.linspace(.03, np.pi - .03, 9), np.arange(16) / 16 * 2 * np.pi, indexing='ij'); return np.stack([.0165 * np.sin(i) * np.cos(j), -.066 - .016 * np.cos(i), 1.3850 - .010 * e.get('open', 0) + .0055 * np.sin(i) * np.sin(j)], -1)
HERSELF = dict(smile=.80, cheek=.15)     # the friendly smile she always wears
def face_points(e={}, eyes={}, brows=((0, 0), (0, 0))):
    e = {**HERSELF, **e}; out = [M.head(e)] + [M.lids(s, e, **eyes) for s in (1, -1)] + [M.lashes(s, **eyes) for s in (1, -1)] + [M.brow(s, *b) for s, b in zip((1, -1), brows)] + [teeth(e), tongue(e)]; return [o.reshape(-1, 3) for o in out], out
EXPRESSIONS = {'Smile': (dict(smile=1.35, cheek=.6), dict(squint=.35), ((.1, 0), (.1, 0))), 'Neutral': (dict(smile=-.25, cheek=0), {}, ((0, 0), (0, 0))), 'Happy': (dict(smile=1, open=.42, cheek=.55), dict(squint=.9), ((.35, .1), (.35, .1))), 'Surprised': (dict(open=.60, round=.55, smile=-.4), dict(wide=1), ((1, .2), (1, .2))), 'Blink': ({}, dict(blink=1), ((-.08, 0), (-.08, 0))),
    'Talk_A': (dict(open=.72), {}, ((0, 0), (0, 0))), 'Talk_E': (dict(open=.28, smile=.55), {}, ((0, 0), (0, 0))), 'Talk_O': (dict(open=.42, round=.85), {}, ((0, 0), (0, 0))), 'BrowsUp': ({}, dict(wide=.25), ((.8, 0), (.8, 0))), 'Thinking': (dict(smile=-.55, round=.25), dict(squint=.45), ((.85, 0), (-.25, -.25)))}
def material(name, color=(1, 1, 1), rough=.5, metal=0, normal=None, strength=1., tex=None, vc=True, alpha=False, double=False, shine=.5):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Specular IOR Level'].default_value = shine; b.inputs['Base Color'].default_value = (*color, 1); m.use_backface_culling = not double
    img = lambda f, cs: (lambda n: (setattr(n, 'image', bpy.data.images.load(f'{TEX}/{f}.png', check_existing=True)), setattr(n.image.colorspace_settings, 'name', cs), n)[2])(t.nodes.new('ShaderNodeTexImage'))
    if normal: i = img(normal, 'Non-Color'); n = t.nodes.new('ShaderNodeNormalMap'); n.inputs['Strength'].default_value = strength; t.links.new(i.outputs[0], n.inputs['Color']); t.links.new(n.outputs[0], b.inputs['Normal'])
    if tex: i = img(tex, 'sRGB'); t.links.new(i.outputs[0], b.inputs['Base Color'])
    if tex == 'face-paint': a = t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'; x = t.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; t.links.new(i.outputs[0], x.inputs[6]); t.links.new(a.outputs[0], x.inputs[7]); t.links.new(x.outputs[2], b.inputs['Base Color'])
    if tex and alpha: t.links.new(i.outputs[1], b.inputs['Alpha'])
    if vc and not tex: a = t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'; t.links.new(a.outputs[0], b.inputs['Base Color'])
    return m
def add(name, v, f, mats, weights, colour=None, normals=None, tris=None, uv=None, tile=None, faces_mat=None, arm=None, look=None):
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(v).tolist(), [], np.asarray(f).tolist()); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if tris and len(f) > tris:
        d = o.modifiers.new('d', 'DECIMATE'); d.ratio = tris / len(f); dg = bpy.context.evaluated_depsgraph_get(); new = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = new; bpy.data.meshes.remove(me); me = new; me.name = name; me.validate()
    for m in mats: me.materials.append(m)
    if faces_mat is not None: me.polygons.foreach_set('material_index', np.asarray(faces_mat, 'i'))
    me.shade_smooth(); n = len(me.vertices); p = np.empty(n * 3); me.vertices.foreach_get('co', p); p = p.reshape(-1, 3)
    if tile or uv is not None:
        li = np.empty(len(me.loops), 'i'); me.loops.foreach_get('vertex_index', li); u = me.uv_layers.new(name='UVMap')
        if uv is not None: q = uv[li]
        else:
            fi = np.repeat(np.arange(len(me.polygons)), [x.loop_total for x in me.polygons]); fn = np.empty(len(me.polygons) * 3); me.polygons.foreach_get('normal', fn); ax = np.abs(fn.reshape(-1, 3)).argmax(1)[fi]; P = p[li]; q = np.where((ax == 0)[:, None], P[:, [1, 2]], np.where((ax == 1)[:, None], P[:, [0, 2]], P[:, [0, 1]])) / tile
        u.data.foreach_set('uv', q.astype('f').ravel())
    if normals is not None: nn = normals(p); me.normals_split_custom_set_from_vertices(nn.tolist())
    if colour is not None: c = np.c_[np.clip(colour(p) if callable(colour) else np.tile(colour, (n, 1)), 0, 1), np.ones(n)]; a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', c.astype('f').ravel())
    bind(o, weights(p), arm); return o
def outward(v, f):
    """Turns a closed shape so that its faces look out."""
    c = v - v.mean(0); return (v, f) if (np.cross(c[f[:, 0]], c[f[:, 1]]) * c[f[:, 2]]).sum() + (np.cross(c[f[:, 0]], c[f[:, 2]]) * c[f[:, 3]]).sum() > 0 else (v, f[:, ::-1])
def bind(o, w, arm):
    names = list(w); W = np.stack([np.clip(w[k], 0, 1) for k in names], 1); keep = np.argsort(-W, 1)[:, :4]; mask = np.zeros_like(W, bool); np.put_along_axis(mask, keep, True, 1); W = np.where(mask & (W > .004), W, 0); W /= W.sum(1, keepdims=True)
    for j, k in enumerate(names):
        g = o.vertex_groups.new(name=k)
        for i in np.where(W[:, j] > 0)[0]: g.add([int(i)], float(W[i, j]), 'REPLACE')
    o.parent = arm; m = o.modifiers.new('Armature', 'ARMATURE'); m.object = arm
def grad(f, h=.0012):
    def g(p): v = np.stack([f(p + d) - f(p - d) for d in np.eye(3) * h], 1); return v / (np.linalg.norm(v, axis=1)[:, None] + 1e-12)
    return g
def armature():
    a = bpy.data.objects.new('Mkenya', bpy.data.armatures.new('MkenyaRig')); bpy.context.scene.collection.objects.link(a); bpy.context.view_layer.objects.active = a; bpy.ops.object.mode_set(mode='EDIT')
    for n, (h, t, p) in R.BONES.items(): b = a.data.edit_bones.new(n); b.head, b.tail = h, t; b.parent = a.data.edit_bones[p] if p else None
    bpy.ops.object.mode_set(mode='OBJECT'); [setattr(b, 'rotation_mode', 'QUATERNION') for b in a.pose.bones]; return a
def basis(arm, pose):
    out = {}; M4 = {n: Matrix.Translation(pose.P[n]) @ Matrix(pose.G[n]).to_4x4() @ arm.data.bones[n].matrix_local.to_3x3().to_4x4() for n in R.BONES}
    for n, (_, _, p) in R.BONES.items(): L = arm.data.bones[n].matrix_local; out[n] = L.inverted() @ M4[n] if not p else (arm.data.bones[p].matrix_local.inverted() @ L).inverted() @ (M4[p].inverted() @ M4[n])
    return out
def set_pose(arm, pose, frame=None):
    for n, m in basis(arm, pose).items():
        b = arm.pose.bones[n]; b.matrix_basis = m
        if frame is not None: b.keyframe_insert('rotation_quaternion', frame=frame); n in ('Hips',) and b.keyframe_insert('location', frame=frame)
BUDGET = dict(Jacket=17000, Collar=2600, Trousers=11000, Hand=5200, Hair=27000, Ears=2600, Neck=3000, ShoeUpper=4200, ShoeSole=4200, ShoeToe=1800, ShoeLaces=5200)
def character(k=1.0):
    bpy.ops.wm.read_factory_settings(use_empty=True); import addon_utils; addon_utils.enable('cycles', default_set=True); G.PART.clear(); G.geometry(); P = G.PART; arm = armature(); say('rig'); T = {n: int(v * k) for n, v in BUDGET.items()}
    mt = dict(facep=material('FacePaint', rough=.50, tex='face-paint', shine=.16), skin=material('Skin', rough=.46, normal='skin-normal', strength=.14, shine=.2), mouth=material('Mouth', rough=.45), inside=material('MouthInside', rough=1, shine=0, double=True), lash=material('Lashes', rough=.9, double=True, shine=.05), brow=material('Brows', rough=.95, normal='hair-normal', strength=.4, shine=.1), hair=material('Hair', rough=.97, normal='hair-normal', strength=1.0, shine=.12), jacket=material('Jacket', rough=.62, normal='jacket-normal', strength=.45), trousers=material('Trousers', rough=.80, normal='trousers-normal', strength=.5), eye=material('Eyes', rough=.45, tex='eye', shine=.12), canvas=material('ShoeCanvas', rough=.75, normal='jacket-normal', strength=.7), rubber=material('ShoeRubber', rough=.45), pearl=material('Pearl', rough=.18), logo=material('JacketLogo', rough=.7, tex='jacket-logo', alpha=True), zipm=material('Zip', rough=.35, tex='zip'), card=material('Card', rough=.55))
    lst, raw = face_points(); wrap = [True, True, True, False, False, False, False, False, True]; flip = [True, True, False, False, True, False, True, True, True]; F, off, MI = [], 0, []; mats = [mt['facep'], mt['mouth'], mt['lash'], mt['brow'], mt['inside']]; idx = [0, 0, 0, 2, 2, 3, 3, 1, 1]
    for a, w, fl, mi in zip(raw, wrap, flip, idx):
        v, f = G.grid(a, w, fl); F.append(f + off); i = np.full(len(f), mi)
        if off == 0: i[:M.NIN * M.NPHI] = 4; hide = M.under_lids(v)[f].all(1); F[-1] = f[~hide]; i = i[~hide]
        MI.append(i); off += len(v)
    V = np.concatenate(lst); f = np.concatenate(F); mi = np.concatenate(MI); n0 = NR * M.NPHI; ring = np.arange(n0) // M.NPHI; c = np.zeros((len(V), 3)); c[:n0] = 1; lipw = np.interp(ring, [M.NIN - 1, M.NIN, M.NIN + M.NLIP - 2, M.NIN + M.NLIP], [1, 1, .92, 0]) * (ring >= M.NIN); up = np.sin(M.PHI)[np.arange(n0) % M.NPHI] > 0; inner = ring < M.NIN; c[:n0][inner] = INSIDE * (ring[inner][:, None] / M.NIN * .9 + .1); seam = ring == M.NIN; c[:n0][seam] = [.20, .09, .09]
    o = n0; nl = RINGS * M.NPSI
    for s in range(2): q = V[o:o + nl]; r = np.arange(nl) // M.NPSI; lc = np.ones((nl, 3)); rim = np.interp(r, [0, 1, 2.2, 5, 9], [1, .60, .14, .08, 0]) * (np.sin(M.PSI)[np.arange(nl) % M.NPSI] > -.2) + np.interp(r, [0, 1, 2], [.5, .3, 0]) * (np.sin(M.PSI)[np.arange(nl) % M.NPSI] <= -.2); rim = np.clip(rim, 0, 1)[:, None]; c[o:o + nl] = lc * (1 - rim) + np.array([.12, .08, .08]) * rim; o += nl
    k_ = [len(x) for x in lst]; c[o:o + k_[3] + k_[4]] = [.006, .004, .004]; o += k_[3] + k_[4]; bt = np.tile(np.linspace(0, 1, 26), (k_[5] + k_[6]) // 26); c[o:o + k_[5] + k_[6]] = np.array([.030, .013, .008]) + (SKIN * .45 - [.030, .013, .008]) * (.12 * step(.10, 0, bt))[:, None]; o += k_[5] + k_[6]; c[o:o + k_[7]] = [.86, .83, .77]; o += k_[7]; c[o:] = [.50, .10, .09]
    puv = np.stack([np.clip(np.abs(V[:, 0]) / .1, .002, .998), np.clip((V[:, 2] - 1.35) / .225, .002, .998)], 1); face = add('Face', V, f, mats, lambda p: R.face(p), lambda p: c, uv=puv, faces_mat=mi, arm=arm)
    g = np.empty(len(V) * 3); face.data.vertices.foreach_get('normal', g); g = g.reshape(-1, 3).copy(); sk = grad(M.skull)(V); w = np.zeros(len(V)); w[:n0] = np.interp(ring, [M.NIN + M.NLIP + 1, M.NIN + M.NLIP + 4], [0, 1])
    for s in range(2): a = n0 + s * nl; w[a:a + nl] = np.interp(np.arange(nl) // M.NPSI, [RINGS - 6, RINGS - 2], [0, 1])
    g = g * (1 - w[:, None]) + sk * w[:, None]; g /= np.linalg.norm(g, axis=1)[:, None]; face.data.normals_split_custom_set_from_vertices(g.tolist()); face.shape_key_add(name='Basis')
    for name, (e, ey, br) in EXPRESSIONS.items(): q = np.concatenate(face_points(e, ey, br)[0]); sh = face.shape_key_add(name=name, from_mix=False); sh.data.foreach_set('co', q.astype('f').ravel()); sh.value = 0
    say('face')
    red, dark = np.array([.70, .012, .009]), np.array([.07, .055, .055])
    add('Jacket', *P['Jacket'], [mt['jacket']], R.coat, red, grad(B.coat), T['Jacket'], tile=.045, arm=arm); add('Collar', *P['Collar'], [mt['jacket']], lambda p: {'Chest': 1 - .45 * step(1.29, 1.335, p[:, 2]), 'Neck': .45 * step(1.29, 1.335, p[:, 2])}, red, grad(B.collar), T['Collar'], tile=.045, arm=arm)
    add('Trousers', *P['Trousers'], [mt['trousers']], R.slacks, (.026, .021, .025), grad(B.slacks), T['Trousers'], tile=.030, arm=arm)
    hs = {'L': grad(lambda p: B.hand_local(B.to_hand(p))), 'R': grad(lambda p: B.hand_local(B.to_hand(p * R.X)))}
    def hand_c(s):
        def h(p): q = B.to_hand(p * (R.X if s == 'R' else 1)); w = B.nails(q)[:, None]; c = np.tile(SKIN * [.92, .90, .90], (len(p), 1)); c = c + (np.array([.50, .20, .11]) - c) * (step(-.002, -.009, q[:, 2]) * .55)[:, None]; return c * (1 - w) + np.array([.62, .27, .19]) * w
        return h
    for s in 'LR': add('Hand_' + s, *P['Hand' + s], [mt['skin']], lambda p, s=s: R.hand(p, s), hand_c(s), hs[s], T['Hand'], tile=.035, arm=arm)
    add('Neck', *P['Neck'], [mt['skin']], R.neck, skin, None, T['Neck'], tile=.035, arm=arm); add('Ears', *P['Ears'], [mt['skin']], R.only('Head'), lambda p: (lambda w: SKIN * (1 - w) + np.array([.150, .020, .006]) * w)(.85 * M.ear_hollow(np.c_[np.abs(p[:, 0]), p[:, 1:]])[:, None]), grad(lambda p: M.ear(np.c_[np.abs(p[:, 0]), p[:, 1:]]), .0008), T['Ears'], tile=.035, arm=arm); H = M.hair_sdf(); add('Hair', *P['Hair'], [mt['hair']], R.only('Head'), lambda p: np.array([.0135, .0068, .0050]) * H.shade(p)[:, None], grad(H, .0010), T['Hair'], tile=.034, arm=arm); say('hair')
    loc = lambda fn: grad(lambda p: fn(Sh.local(np.c_[np.abs(p[:, 0]), p[:, 1:]])), .0008)
    for n, fn, m, col in (('ShoeUpper', Sh.upper, 'canvas', (.60, .016, .016)), ('ShoeSole', Sh.sole, 'rubber', None), ('ShoeToe', Sh.toe, 'rubber', (.84, .82, .79)), ('ShoeLaces', Sh.laces, 'rubber', (.86, .84, .81))): line = (lambda p: np.where((np.abs(p[:, 2] - .0190) < .0021)[:, None], [.05, .035, .035], [.84, .82, .79])) if col is None else col; add(n, *P[n], [mt[m]], R.shoe, line, loc(fn), T[n], tile=.04, arm=arm)
    def lay(x, z, f, out): lo, hi = np.full(len(x), -.17), np.full(len(x), -.03); [None for _ in range(1)]; t = np.linspace(-.17, -.03, 160); v = np.stack([f(np.stack([x, np.full(len(x), y), z], 1)) for y in t], 1); return t[np.argmax(v < 0, 1)] - out
    nx, nz = 21, 19; u, w = np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, nz), indexing='xy'); cx, cz, wd = .0735, 1.1660, .1000; x, z = (cx + (u - .5) * wd).ravel(), (cz + (w - .5) * wd * 896 / 1024).ravel(); y = lay(x, z, B.coat, .0022).reshape(nz, nx); y = np.minimum(y, (np.roll(y, 1, 1) + np.roll(y, -1, 1)) / 2) if False else y; pv = np.stack([x, y.ravel(), z], 1).reshape(nz, nx, 3); v, f = G.grid(pv, False); add('LogoPatch', v, f, [mt['logo']], R.coat, None, uv=np.stack([u.ravel(), w.ravel()], 1), arm=arm)
    zz = np.linspace(.9075, 1.2850, 60); xs = np.linspace(-.0042, .0042, 5); X_, Z_ = np.meshgrid(xs, zz); y = lay(X_.ravel(), Z_.ravel(), B.coat, .0012); v, f = G.grid(np.stack([X_.ravel(), y, Z_.ravel()], 1).reshape(60, 5, 3), False); add('Zip', v, f, [mt['zipm']], R.coat, None, uv=np.stack([(X_.ravel() / .0084) + .5, Z_.ravel() / .0085], 1), arm=arm)
    tz = np.linspace(1.284, 1.3275, 9); tx = .0050 + (tz - 1.262) * .33 + .0022; ty = lay(tx + .0030, tz, B.collar, -.0030); tp = np.stack([tx, ty, tz], 1)
    v, f = mesh(lambda p: np.min([capsule(np.c_[np.abs(p[:, 0]), p[:, 1:]], a, b, .0026) for a, b in zip(tp[:-1], tp[1:])], 0), (-.036, -.085, 1.278), (.036, -.03, 1.334), .0016); add('ZipTape', v, f, [mt['canvas']], lambda p: {'Chest': 1 - .45 * step(1.29, 1.335, p[:, 2]), 'Neck': .45 * step(1.29, 1.335, p[:, 2])}, (.055, .042, .042), None, 900, tile=.045, arm=arm)
    py = lay(np.zeros(1), np.array([1.278]), B.coat, 0)[0]; v, f = mesh(lambda p: smin(box(p - [0, py - .0052, 1.279], (.0042, .0030, .0052), .0012), smax(box(p - [0, py - .0072, 1.2640], (.0036, .0011, .0110), .0010), -box(p - [0, py - .0072, 1.2570], (.0014, .004, .0024), .0008), .0005), .001), (-.007, py - .012, 1.249), (.007, py + .001, 1.288), .0009); add('ZipPull', v, f, [mt['pearl']], R.coat, (.33, .31, .31), None, 700, arm=arm)
    def ball(c, r, n, m): i, j = np.meshgrid(np.linspace(1e-4, np.pi - 1e-4, n + 1), np.linspace(0, 2 * np.pi, m + 1), indexing='ij'); return np.stack([np.sin(i) * np.cos(j), -np.cos(i), np.sin(i) * np.sin(j)], -1), i, j
    for s, m in (('L', 1), ('R', -1)):
        d, i, j = ball(0, 1, 22, 32); f_, r_, u_ = M.eye_axes(m, .06); W3 = np.stack([r_ * m, -f_, u_], 0); v, f = G.grid(M.EC * [m, 1, 1] + (d.reshape(-1, 3) @ W3).reshape(d.shape) * M.ER, False); v, f = outward(v, f); q = d.reshape(-1, 3); rr = np.degrees(np.arccos(np.clip(-q[:, 1], -1, 1))) / 56; h = np.hypot(q[:, 0], q[:, 2]) + 1e-9; uv = np.clip(.5 + .5 * np.stack([q[:, 0], q[:, 2]], 1) / h[:, None] * np.minimum(rr, .99)[:, None], .004, .996); add('Eye_' + s, v, f, [mt['eye']], R.only(f'Eye_{s}'), None, None, uv=uv, arm=arm)
        d, i, j = ball(0, 1, 12, 16); v, f = G.grid(M.LOBE * [m, 1, 1] + d * .0052, False); v, f = outward(v, f); add('Earring_' + s, v, f, [mt['pearl']], R.only('Head'), (.88, .85, .80), arm=arm)
    pose = R.Pose(**R.STAND); hb = pose; Cd = np.array([-.092, -.1485, 1.1500]); tilt = R.rot((0, 1, 0), 4) @ R.rot((1, 0, 0), 9) @ R.rot((0, 0, 1), -5); v, f = mesh(lambda p: box(p, (.0510, .0013, .1090), .0012), (-.053, -.0024, -.111), (.053, .0024, .111), .0012); v2 = Cd + v @ tilt.T; rest = R.REST['Prop_R'] + (v2 - pose.P['Prop_R']) @ pose.G['Prop_R']; add('Card', rest, f, [mt['card']], R.only('Prop_R'), (.88, .88, .88), None, 700, arm=arm); say('assembled'); return arm, face
def occlusion(strength=.75):
    """Soft contact shadows worked out once in Blender and kept in the surface colour."""
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 48; w = bpy.data.worlds.new('w'); s.world = w; w.light_settings.distance = .10; s.render.bake.target = 'VERTEX_COLORS'
    for o in [x for x in s.objects if x.type == 'MESH' and 'Color' in x.data.color_attributes]:
        me = o.data; a = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = a; [x.select_set(False) for x in s.objects]; o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO'); n = len(me.vertices); a = me.color_attributes['AO']; v = np.empty(n * 4, 'f'); a.data.foreach_get('color', v); v = v.reshape(-1, 4)[:, :3]
        c = me.color_attributes['Color']; k = np.empty(n * 4, 'f'); c.data.foreach_get('color', k); k = k.reshape(-1, 4); st = strength * (1.0 if o.name not in ('Face', 'Ears') else .55); 
        if o.name == 'Face': p = np.empty(n * 3, 'f'); me.vertices.foreach_get('co', p); p = p.reshape(-1, 3); e = np.minimum(*[np.linalg.norm((p - M.EC * [s_, 1, 1]) * [1, .6, 1], axis=1) for s_ in (1, -1)]); v = 1 - (1 - v) * step(.046, .062, e)[:, None]
        if o.name == 'Jacket': v = np.maximum(v, .55)
        if o.name == 'Face': v = np.maximum(v, (np.arange(n) >= NR * M.NPHI + 2 * RINGS * M.NPSI)[:, None] * .9)
        k[:, :3] *= (1 - st) + st * np.clip(v, 0, 1) ** .9; c.data.foreach_set('color', k.ravel()); me.color_attributes.remove(me.color_attributes['AO']); me.color_attributes.active_color = me.color_attributes['Color']; me.color_attributes.render_color_index = 0
    s.world = None; say('occlusion')
def studio(bg=(.93, .93, .94), k=1.0):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 40; s.cycles.use_denoising = True; s.view_settings.view_transform = 'Standard'; w = bpy.data.worlds.new('studio'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (*bg, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .62 * k
    t = bpy.data.objects.new('T', None); t.location = (0, 0, 1.2); s.collection.objects.link(t)
    for loc, e, z in (((-1.7, -2.4, 2.5), 52 * k, 1.4), ((2.2, -1.4, 1.7), 16 * k, 1.6), ((.9, 2, 2.4), 40 * k, 1)): l = bpy.data.lights.new('a', 'AREA'); l.energy = e; l.size = z; o = bpy.data.objects.new('a', l); o.location = loc; s.collection.objects.link(o); c = o.constraints.new('TRACK_TO'); c.target = t; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
def shoot(path, ang=0, tz=.83, dist=4.6, W=620, H=1000, lens=90, x=0):
    import math; s = bpy.context.scene; cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); cam.data.lens = lens; a = math.radians(ang); cam.location = (x + math.sin(a) * dist, -math.cos(a) * dist, tz); cam.rotation_euler = (math.pi / 2, 0, a); s.camera = cam; s.render.resolution_x, s.render.resolution_y = W, H; s.render.filepath = path; bpy.ops.render.render(write_still=True)
if __name__ == '__main__':
    arm, face = character(); occlusion(); out = sys.argv[1]; bpy.ops.wm.save_as_mainfile(filepath=out + '/work.blend', compress=True); set_pose(arm, R.Pose(**R.STAND)); studio()
    
    if len(sys.argv) > 2:
        for n in EXPRESSIONS: face.data.shape_keys.key_blocks[n].value = 1; shoot(f'{out}/x_{n}.png', -8, 1.47, 1.2, 380, 400, 120); face.data.shape_keys.key_blocks[n].value = 0
    print('triangles', sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')); shoot(out + '/front.png'); shoot(out + '/side.png', -38); shoot(out + '/face.png', 0, 1.485, 1.6, 760, 800, 120); shoot(out + '/face34.png', -28, 1.485, 1.6, 760, 800, 120); say('done')
