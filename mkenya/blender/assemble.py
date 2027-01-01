"""Puts Mkenya together in Blender: surfaces, materials, skeleton, expressions."""
import sys, os, time; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); import numpy as np, bpy
from mathutils import Matrix
from sdf import *; import body as B, head as M, shoes as Sh, rig as R, build as G, garment as Gm, hair as Hr, sewing as Sw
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
def one(eyes, s): return {k.split('_')[0]: v for k, v in eyes.items() if not k.endswith('_R' if s > 0 else '_L')}
def face_points(e={}, eyes={}, brows=((0, 0), (0, 0))):
    e = {**HERSELF, **e}; S = (1, -1); out = [M.head(e)] + [M.lids(s, e, **one(eyes, s)) for s in S] + [M.lashes(s, **one(eyes, s)) for s in S] + [M.brow(s, *b) for s, b in zip(S, brows)] + [teeth(e), tongue(e)] + [M.duct(s) for s in S] + [M.brow_hairs(s, *b) for s, b in zip(S, brows)] + [M.lash_hairs(s, **one(eyes, s)) for s in S]; return [o.reshape(-1, 3) for o in out], out
EXPRESSIONS = {'Smile': (dict(smile=1.35, cheek=.6), dict(squint=.35), ((.1, 0), (.1, 0))), 'Neutral': (dict(smile=-.25, cheek=0), {}, ((0, 0), (0, 0))), 'Happy': (dict(smile=1, open=.42, cheek=.55), dict(squint=.9), ((.35, .1), (.35, .1))), 'Surprised': (dict(open=.60, round=.55, smile=-.4), dict(wide=1), ((1, .2), (1, .2))), 'Blink': ({}, dict(blink=1), ((-.08, 0), (-.08, 0))), 'Blink_L': ({}, dict(blink_L=1), ((-.08, 0), (0, 0))), 'Blink_R': ({}, dict(blink_R=1), ((0, 0), (-.08, 0))), 'MouthOpen': (dict(open=1), {}, ((0, 0), (0, 0))),
    'Talk_A': (dict(open=.72), {}, ((0, 0), (0, 0))), 'Talk_E': (dict(open=.28, smile=.55), {}, ((0, 0), (0, 0))), 'Talk_O': (dict(open=.42, round=.85), {}, ((0, 0), (0, 0))), 'BrowsUp': ({}, dict(wide=.25), ((.8, 0), (.8, 0))), 'Thinking': (dict(smile=-.55, round=.25), dict(squint=.45), ((.85, 0), (-.25, -.25)))}
def material(name, color=(1, 1, 1), rough=.5, metal=0, normal=None, strength=1., tex=None, vc=True, alpha=False, double=False, shine=.5, flesh=0, sheen=0, clear=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Specular IOR Level'].default_value = shine; b.inputs['Base Color'].default_value = (*color, 1); m.use_backface_culling = not double
    img = lambda f, cs: (lambda n: (setattr(n, 'image', bpy.data.images.load(f'{TEX}/{f}.png', check_existing=True)), setattr(n.image.colorspace_settings, 'name', cs), n)[2])(t.nodes.new('ShaderNodeTexImage'))
    if flesh and G.MASTER: b.inputs['Subsurface Weight'].default_value = flesh; b.inputs['Subsurface Radius'].default_value = (1, .32, .16); b.inputs['Subsurface Scale'].default_value = .009      # light softens inside skin; only the master file shows it
    if sheen and G.MASTER: b.inputs['Sheen Weight'].default_value = sheen; b.inputs['Sheen Roughness'].default_value = .5
    if clear:                                                                     # a clear shell that only adds a wet highlight
        x, g_, tr, fr = (t.nodes.new('ShaderNode' + q) for q in ('MixShader', 'BsdfGlossy', 'BsdfTransparent', 'Fresnel')); g_.inputs['Roughness'].default_value = .04; fr.inputs['IOR'].default_value = 1.20; t.links.new(fr.outputs[0], x.inputs[0]); t.links.new(tr.outputs[0], x.inputs[1]); t.links.new(g_.outputs[0], x.inputs[2]); t.links.new(x.outputs[0], t.nodes['Material Output'].inputs['Surface'])
    if normal: i = img(normal, 'Non-Color'); n = t.nodes.new('ShaderNodeNormalMap'); n.inputs['Strength'].default_value = strength; t.links.new(i.outputs[0], n.inputs['Color']); t.links.new(n.outputs[0], b.inputs['Normal'])
    if tex: i = img(tex, 'sRGB'); t.links.new(i.outputs[0], b.inputs['Base Color'])
    if tex == 'face-paint': a = t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'; x = t.nodes.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.inputs[0].default_value = 1; t.links.new(i.outputs[0], x.inputs[6]); t.links.new(a.outputs[0], x.inputs[7]); t.links.new(x.outputs[2], b.inputs['Base Color'])
    if tex and alpha: t.links.new(i.outputs[1], b.inputs['Alpha'])
    if vc and not tex: a = t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'; t.links.new(a.outputs[0], b.inputs['Base Color'])
    if flesh and G.MASTER: h = t.nodes.new('ShaderNodeHueSaturation'); i = b.inputs['Base Color']; t.links.new(i.links[0].from_socket, h.inputs['Color']); h.inputs['Saturation'].default_value, h.inputs['Value'].default_value = (.95, .80) if tex else (.93, .67); t.links.new(h.outputs[0], i)          # the studio's film look adds colour; this takes it back to the brown of the picture
    return m
MATERIALS = dict(facep=('Skin_Face', dict(rough=.54, tex='face-paint', shine=.14, flesh=.10)), lips=('Skin_Lips', dict(rough=.34, tex='face-paint', shine=.34, flesh=.10)), skin=('Skin_Main', dict(rough=.50, normal='skin-normal', strength=.14, shine=.2, flesh=.10)), mouth=('Mouth', dict(rough=.35)), inside=('Mouth_Inside', dict(rough=1, shine=0, double=True)), lash=('Eye_Lashes', dict(rough=.8, double=True, shine=.05)), brow=('Brow_Base', dict(rough=.95, shine=.05)), browh=('Brow_Hairs', dict(rough=.8, double=True, shine=.1)),
    hair=('Hair_Base', dict(rough=.97, normal='hair-normal', strength=1.0, shine=.08)), curl=('Hair_Curls', dict(rough=.62, shine=.30) if G.MASTER else dict(rough=.95, shine=.08)), jacket=('Jacket_Red', dict(rough=.72, normal='jacket-normal', strength=.55, sheen=.06)), seam=('Jacket_Stitching', dict(rough=.8, shine=.2)), trousers=('Trousers_Charcoal', dict(rough=.86, normal='trousers-normal', strength=.6, sheen=.15)), tseam=('Trousers_Stitching', dict(rough=.8, shine=.2)), eye=('Eye_Iris_Sclera', dict(rough=.30, tex='eye', shine=.10)), cornea=('Eye_Cornea', dict(rough=.02, clear=True)), canvas=('Sneaker_Red', dict(rough=.80, normal='canvas-normal', strength=.6, sheen=.1)),
    white=('Sneaker_White', dict(rough=.42)), rubber=('Sole_Rubber', dict(rough=.55)), lace=('Laces_White', dict(rough=.85, normal='canvas-normal', strength=.5)), pearl=('Earring_Pearl', dict(rough=.16)), logo=('Logo_KBBF', dict(rough=.75, tex='jacket-logo', alpha=True)), tape=('Zipper_Tape', dict(rough=.9)), zipm=('Zipper_Metal', dict(rough=.32, metal=.85)), card=('Card_White', dict(rough=.62, normal='paper-normal', strength=.25)))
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
def press(o, weights, skin=False): n = len(o.data.vertices); p = np.empty(n * 3); o.data.vertices.foreach_get('co', p); p = p.reshape(-1, 3); o.data.vertices.foreach_set('co', R.press(p, weights(p), skin).astype('f').ravel()); o.data.update()
def ribbons(a): n, r = a.shape[:2]; i, j = np.meshgrid(np.arange(n), np.arange(r - 1), indexing='ij'); q = (i * r + j).ravel() * 2; return a.reshape(-1, 3), np.stack([q, q + 1, q + 3, q + 2], 1)
def outward(v, f):
    """Turns a closed shape so that its faces look out."""
    c = v - v.mean(0); return (v, f) if (np.cross(c[f[:, 0]], c[f[:, 1]]) * c[f[:, 2]]).sum() + (np.cross(c[f[:, 0]], c[f[:, 2]]) * c[f[:, -1]]).sum() > 0 else (v, f[:, ::-1])
def bind(o, w, arm):
    names = list(w); W = np.stack([np.clip(w[k], 0, 1) for k in names], 1); keep = np.argsort(-W, 1)[:, :4]; mask = np.zeros_like(W, bool); np.put_along_axis(mask, keep, True, 1); W = np.where(mask & (W > .004), W, 0); W /= W.sum(1, keepdims=True)
    for j, k in enumerate(names):
        g = o.vertex_groups.new(name=k)
        for i in np.where(W[:, j] > 0)[0]: g.add([int(i)], float(W[i, j]), 'REPLACE')
    o.parent = arm; m = o.modifiers.new('Armature', 'ARMATURE'); m.object = arm
def rounded(p, a, b, r): q = np.abs(p[:, [0, 2]]) - [a - r, b - r]; return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r
def grad(f, h=.0012):
    def g(p): v = np.stack([f(p + d) - f(p - d) for d in np.eye(3) * h], 1); return v / (np.linalg.norm(v, axis=1)[:, None] + 1e-12)
    return g
def instanced_hair(arm, mt):
    """Thousands of coils that share five shapes, placed by geometry nodes, so the master file stays small."""
    P, N, sh = Hr.places(.0050); F, k = Hr.turned(N); from mathutils import Matrix as Mx; me = bpy.data.meshes.new('HairPoints'); me.from_pydata(M.big(P).tolist(), [], []); o = bpy.data.objects.new('HairCoils', me); bpy.context.scene.collection.objects.link(o)
    for n, t, v in (('turn', 'FLOAT_VECTOR', np.array([Mx(x).to_euler() for x in F])), ('size', 'FLOAT', k * M.BIG), ('shade', 'FLOAT', sh), ('kind', 'INT', np.arange(len(P)) % 5)): a = me.attributes.new(n, t, 'POINT'); a.data.foreach_set('vector' if t == 'FLOAT_VECTOR' else 'value', np.asarray(v, 'i' if t == 'INT' else 'f').ravel())
    col = bpy.data.collections.new('MK_HAIR_COIL_SHAPES'); m = mt['curl']
    for i in range(5): v, f = Sw.coil(seed=i, turns=2.4, r=.0031, rise=.0052, tube=.00068, seg=34, sides=6); q = bpy.data.meshes.new(f'Coil_{i}'); q.from_pydata(v.tolist(), [], f.tolist()); q.shade_smooth(); q.materials.append(m); col.objects.link(bpy.data.objects.new(f'Coil_{i}', q))
    g = bpy.data.node_groups.new('MK_Place_Coils', 'GeometryNodeTree'); g.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); g.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry'); N_ = g.nodes.new; inn, out, ip, ci = N_('NodeGroupInput'), N_('NodeGroupOutput'), N_('GeometryNodeInstanceOnPoints'), N_('GeometryNodeCollectionInfo'); ci.inputs['Collection'].default_value = col; ci.inputs['Separate Children'].default_value = True; ci.inputs['Reset Children'].default_value = True; ip.inputs['Pick Instance'].default_value = True
    def att(n, t): a = N_('GeometryNodeInputNamedAttribute'); a.data_type = t; a.inputs['Name'].default_value = n; return next(s_ for s_ in a.outputs if s_.enabled and s_.name == 'Attribute')
    L = g.links.new; e = N_('FunctionNodeEulerToRotation'); L(att('turn', 'FLOAT_VECTOR'), e.inputs[0]); L(inn.outputs[0], ip.inputs['Points']); L(ci.outputs[0], ip.inputs['Instance']); L(att('kind', 'INT'), ip.inputs['Instance Index']); L(e.outputs[0], ip.inputs['Rotation']); L(att('size', 'FLOAT'), ip.inputs['Scale']); L(ip.outputs[0], out.inputs[0]); o.modifiers.new('Coils', 'NODES').node_group = g
    t = m.node_tree; b = t.nodes['Principled BSDF']; a = t.nodes.new('ShaderNodeAttribute'); a.attribute_type = 'INSTANCER'; a.attribute_name = 'shade'; r = t.nodes.new('ShaderNodeObjectInfo'); mr = t.nodes.new('ShaderNodeMath'); mr.operation = 'MULTIPLY_ADD'; mr.inputs[1].default_value = .3; mr.inputs[2].default_value = .85; mu = t.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; x = t.nodes.new('ShaderNodeVectorMath'); x.operation = 'SCALE'; x.inputs[0].default_value = (.0430, .0235, .0165); t.links.new(r.outputs['Random'], mr.inputs[0]); t.links.new(mr.outputs[0], mu.inputs[0]); t.links.new(a.outputs['Fac'], mu.inputs[1]); t.links.new(mu.outputs[0], x.inputs['Scale']); t.links.new(x.outputs[0], b.inputs['Base Color'])
    o.parent = arm; o.parent_type = 'BONE'; o.parent_bone = 'Head'; bpy.context.view_layer.update(); o.matrix_world = Matrix.Identity(4); return o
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
BUDGET = dict(Jacket=17000, Collar=2600, Trousers=11000, Hand=5200, Hair=15000, Ears=2600, Neck=3000, ShoeUpper=6500, ShoeTongue=1600, ShoeSole=4600, ShoeToe=1800)
def character(k=1.0):
    bpy.ops.wm.read_factory_settings(use_empty=True); import addon_utils; addon_utils.enable('cycles', default_set=True); G.PART.clear(); G.geometry(); P = G.PART; arm = armature(); say('rig'); T = {n: int(v * k) for n, v in BUDGET.items()}
    mt = {k_: material('MK_' + n_, **o_) for k_, (n_, o_) in MATERIALS.items()}
    lst, raw = face_points(); wrap = [True, True, True, False, False, False, False, False, True]; flip = [True, True, False, False, True, False, True, True, True]; F, off, MI = [], 0, []; mats = [mt[q_] for q_ in ('facep', 'mouth', 'lash', 'brow', 'inside', 'lips', 'browh')]; idx = [0, 0, 0, 2, 2, 3, 3, 1, 1]; main = sum(len(x) for x in lst[:9])
    for a, w, fl, mi in zip(raw, wrap, flip, idx):
        v, f = G.grid(a, w, fl); F.append(f + off); i = np.full(len(f), mi)
        if off == 0: i[:M.NIN * M.NPHI] = 4; i[M.NIN * M.NPHI:(M.NIN + M.NLIP - 1) * M.NPHI] = 5; hide = M.under_lids(v)[f].all(1); F[-1] = f[~hide]; i = i[~hide]
        MI.append(i); off += len(v)
    for a, mi in zip(raw[9:], (1, 1, 6, 6, 2, 2)): v, f = G.grid(a, True, True) if a.ndim == 3 else Sw.tubes(a, cap=False) if a.shape[2] > 2 else ribbons(a); F.append(f + off); MI.append(np.full(len(f), mi)); off += len(v)
    V = np.concatenate(lst); f = np.concatenate(F); mi = np.concatenate(MI); n0 = NR * M.NPHI; ring = np.arange(n0) // M.NPHI; c = np.zeros((len(V), 3)); c[:n0] = 1; lipw = np.interp(ring, [M.NIN - 1, M.NIN, M.NIN + M.NLIP - 2, M.NIN + M.NLIP], [1, 1, .92, 0]) * (ring >= M.NIN); up = np.sin(M.PHI)[np.arange(n0) % M.NPHI] > 0; inner = ring < M.NIN; c[:n0][inner] = INSIDE * (ring[inner][:, None] / M.NIN * .9 + .1); seam = ring == M.NIN; c[:n0][seam] = [.20, .09, .09]
    o = n0; nl = RINGS * M.NPSI
    for s in range(2): q = V[o:o + nl]; r = np.arange(nl) // M.NPSI; lc = np.ones((nl, 3)); rim = np.interp(r, [0, 1, 2.2, 5, 9], [1, .60, .14, .08, 0]) * (np.sin(M.PSI)[np.arange(nl) % M.NPSI] > -.2) + np.interp(r, [0, 1, 2], [.5, .3, 0]) * (np.sin(M.PSI)[np.arange(nl) % M.NPSI] <= -.2); rim = np.clip(rim, 0, 1)[:, None]; c[o:o + nl] = lc * (1 - rim) + np.array([.12, .08, .08]) * rim; o += nl
    if not G.MASTER: dim = np.array([.74, .79, .80]); c[:n0] *= 1 - (1 - dim) * (1 - lipw)[:, None]; c[n0:o] *= dim          # browsers light her more brightly than the studio; her face should match her hands
    k_ = [len(x) for x in lst]; c[o:o + k_[3] + k_[4]] = [.006, .004, .004]; o += k_[3] + k_[4]; bt = np.tile(np.linspace(0, 1, 26), (k_[5] + k_[6]) // 26); c[o:o + k_[5] + k_[6]] = np.array([.042, .019, .012]) + (SKIN * .45 - [.042, .019, .012]) * (.12 * step(.10, 0, bt))[:, None]; o += k_[5] + k_[6]; c[o:o + k_[7]] = [.86, .83, .77]; o += k_[7]; c[o:main] = [.50, .10, .09]; k_ = [len(x) for x in lst[9:]]; o = main; c[o:o + 2 * k_[0]] = [.55, .20, .15]; o += 2 * k_[0]; c[o:o + 2 * k_[2]] = np.repeat(np.array([.040, .019, .012]) * np.random.default_rng(3).uniform(.7, 1.5, (2 * k_[2] // 6, 1)), 6, 0); o += 2 * k_[2]; c[o:] = [.006, .004, .004]
    puv = np.stack([np.clip(np.abs(V[:, 0]) / .1, .002, .998), np.clip((V[:, 2] - 1.35) / .225, .002, .998)], 1); face = add('Face', V, f, mats, lambda p: R.face(p), lambda p: c, uv=puv, faces_mat=mi, arm=arm)
    g = np.empty(len(V) * 3); face.data.vertices.foreach_get('normal', g); g = g.reshape(-1, 3).copy(); sk = grad(M.skull)(V); w = np.zeros(len(V)); w[:n0] = np.interp(ring, [M.NIN + M.NLIP + 1, M.NIN + M.NLIP + 4], [0, 1])
    for s in range(2): a = n0 + s * nl; w[a:a + nl] = np.interp(np.arange(nl) // M.NPSI, [RINGS - 6, RINGS - 2], [0, 1])
    g = g * (1 - w[:, None]) + sk * w[:, None]; g /= np.linalg.norm(g, axis=1)[:, None]; face.data.normals_split_custom_set_from_vertices(g.tolist()); face.shape_key_add(name='Basis')
    for name, (e, ey, br) in EXPRESSIONS.items(): q = np.concatenate(face_points(e, ey, br)[0]); sh = face.shape_key_add(name=name, from_mix=False); sh.data.foreach_set('co', q.astype('f').ravel()); sh.value = 0
    say('face')
    red, dark = np.array([.62, .003, .007]), np.array([.07, .055, .055])
    press(add('Jacket', *P['Jacket'], [mt['jacket']], R.coat, red, grad(B.coat), T['Jacket'], tile=.045, arm=arm), R.coat); add('Collar', *P['Collar'], [mt['jacket']], lambda p: {'Chest': 1 - .45 * step(1.29, 1.335, p[:, 2]), 'Neck': .45 * step(1.29, 1.335, p[:, 2])}, red, grad(B.collar), T['Collar'], tile=.045, arm=arm)
    add('TeeNeck', *P['Tee'], [mt['card']], R.neck, (.74, .72, .70), None, int(2400 * k), tile=.03, arm=arm)
    add('Trousers', *P['Trousers'], [mt['trousers']], R.slacks, (.030, .024, .028), grad(B.slacks), T['Trousers'], tile=.030, arm=arm)
    hs = {'L': grad(lambda p: B.hand_local(B.to_hand(p))), 'R': grad(lambda p: B.hand_local(B.to_hand(p * R.X)))}
    def hand_c(s):
        def h(p): q = B.to_hand(p * (R.X if s == 'R' else 1)); w = B.nails(q)[:, None]; c = np.tile(SKIN * [.92, .90, .90], (len(p), 1)); c = c + (np.array([.50, .20, .11]) - c) * (step(-.002, -.009, q[:, 2]) * .55)[:, None]; return c * (1 - w) + np.array([.62, .27, .19]) * w
        return h
    hands = {s: add('Hand_' + s, *P['Hand' + s], [mt['skin']], lambda p, s=s: R.hand(p, s), hand_c(s), hs[s], T['Hand'], tile=.035, arm=arm) for s in 'LR'}; press(hands['R'], lambda p: R.hand(p, 'R'), True)
    add('Neck', *P['Neck'], [mt['skin']], R.neck, skin, None, T['Neck'], tile=.035, arm=arm); add('Ears', *P['Ears'], [mt['skin']], R.only('Head'), lambda p: (lambda w: SKIN * (1 - w) + np.array([.150, .020, .006]) * w)(.50 * M.ear_hollow(np.c_[np.abs(p[:, 0]), p[:, 1:]])[:, None]), grad(lambda p: M.ear(np.c_[np.abs(p[:, 0]), p[:, 1:]]), .0008), T['Ears'], tile=.035, arm=arm); H = M.hair_sdf(); add('Hair', *P['Hair'], [mt['hair']], R.only('Head'), lambda p: np.array([.0135, .0068, .0050]) * H.shade(p)[:, None], grad(H, .0010), T['Hair'], tile=.050, arm=arm)
    if G.MASTER: instanced_hair(arm, mt)
    elif not M.LITE: v, f, sh_ = Hr.coils(.0172, turns=1.8, r=.0068, rise=.0062, tube=.0018, seg=12, sides=3); add('HairCoils', v, f, [mt['curl']], R.only('Head'), lambda p: np.array([.0160, .0080, .0058]) * sh_[:, None], arm=arm)
    say('hair')
    loc = lambda fn: grad(lambda p: fn(Sh.local(np.c_[np.abs(p[:, 0]), p[:, 1:]])), .0008)
    for n, fn, m, col in (('ShoeUpper', Sh.upper, 'canvas', (.62, .014, .012)), ('ShoeTongue', Sh.tongue, 'canvas', (.55, .012, .011)), ('ShoeSole', Sh.sole, 'rubber', (.84, .82, .78)), ('ShoeToe', Sh.toe, 'white', (.86, .84, .81)), ('ShoeLaces', None, 'lace', (.88, .87, .85)), ('ShoeEyelets', None, 'zipm', (.60, .58, .57)), ('ShoeLines', None, 'seam', (.018, .014, .014)), ('ShoeStitches', None, 'seam', (.80, .60, .52))):
        if M.LITE and n == 'ShoeStitches': continue
        add(n, *P[n], [mt[m]], R.shoe, col, loc(fn) if fn else None, T.get(n), tile=.03, arm=arm)
    def lay(x, z, f, out): lo, hi = np.full(len(x), -.17), np.full(len(x), -.03); [None for _ in range(1)]; t = np.linspace(-.17, -.03, 160); v = np.stack([f(np.stack([x, np.full(len(x), y), z], 1)) for y in t], 1); return t[np.argmax(v < 0, 1)] - out
    nx, nz = 33, 29; u, w = np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, nz), indexing='xy'); cx, cz, wd = .0745, 1.1950, .1000; x, z = (cx + (u - .5) * wd).ravel(), (cz + (w - .5) * wd * 896 / 1024).ravel(); y = lay(x, z, B.coat, .0022).reshape(nz, nx); pv = np.stack([x, y.ravel(), z], 1).reshape(nz, nx, 3); v, f = G.grid(pv, False); add('LogoPatch', v, f, [mt['logo']], R.coat, None, uv=np.stack([u.ravel(), w.ravel()], 1), arm=arm)
    full = not M.LITE; deep = np.array([.16, .004, .004]); collar_w = lambda p: {'Chest': 1 - .45 * step(1.30, 1.345, p[:, 2]), 'Neck': .45 * step(1.30, 1.345, p[:, 2])}; cloth = lambda p: (lambda a, b, t: {k_: a.get(k_, 0) * (1 - t) + b.get(k_, 0) * t for k_ in {**a, **b}})(R.coat(p), collar_w(p), (np.hypot(p[:, 0], p[:, 1] - .01) < .085) * step(1.285, 1.295, p[:, 2]))
    dark, rows = Gm.sew(Gm.jacket_lines(), full); press(add('JacketSeams', *dark, [mt['seam']], cloth, deep, arm=arm), cloth); rows and press(add('JacketStitches', *rows, [mt['seam']], cloth, (.42, .012, .010), arm=arm), cloth)
    dark, rows = Gm.sew(Gm.trouser_lines(), full); add('TrouserSeams', *dark, [mt['tseam']], R.slacks, (.006, .005, .006), arm=arm); rows and G.MASTER and add('TrouserStitches', *rows, [mt['tseam']], R.slacks, (.060, .050, .058), arm=arm); say('stitching')
    tape, teeth_, slider = Gm.zipper(full); add('ZipperTape', *tape, [mt['tape']], cloth, (.045, .030, .030), arm=arm); add('ZipperTeeth', *teeth_, [mt['zipm']], cloth, (.30, .27, .26), arm=arm); add('ZipperPull', *slider, [mt['zipm']], R.only('Chest'), (.42, .40, .39), None, 2600 if full else 500, arm=arm)
    def ball(c, r, n, m): i, j = np.meshgrid(np.linspace(1e-4, np.pi - 1e-4, n + 1), np.linspace(0, 2 * np.pi, m + 1), indexing='ij'); return np.stack([np.sin(i) * np.cos(j), -np.cos(i), np.sin(i) * np.sin(j)], -1), i, j
    for s, m in (('L', 1), ('R', -1)):
        d, i, j = ball(0, 1, 22, 32); f_, r_, u_ = M.eye_axes(m, .06); W3 = np.stack([r_ * m, -f_, u_], 0); v, f = G.grid(M.EC * [m, 1, 1] + (d.reshape(-1, 3) @ W3).reshape(d.shape) * M.ER, False); v, f = outward(v, f); q = d.reshape(-1, 3); rr = np.degrees(np.arccos(np.clip(-q[:, 1], -1, 1))) / 56; h = np.hypot(q[:, 0], q[:, 2]) + 1e-9; uv = np.clip(.5 + .5 * np.stack([q[:, 0], q[:, 2]], 1) / h[:, None] * np.minimum(rr, .99)[:, None], .004, .996); add('Eye_' + s, v, f, [mt['eye']], R.only(f'Eye_{s}'), None, None, uv=uv, arm=arm)
        if G.MASTER: dd = d.reshape(-1, 3); rise = 1.006 + .035 * np.clip((dd @ [0, -1, 0] - .86) / .14, 0, 1) ** 1.5; v, f = G.grid(M.EC * [m, 1, 1] + ((dd * rise[:, None]) @ W3).reshape(d.shape) * M.ER, False); v, f = outward(v, f); add('Cornea_' + s, v, f, [mt['cornea']], R.only(f'Eye_{s}'), (1, 1, 1), arm=arm)
        d, i, j = ball(0, 1, 12, 16); v, f = G.grid(M.LOBE * [m, 1, 1] + d * .0052, False); v, f = outward(v, f); add('Earring_' + s, v, f, [mt['pearl']], R.only('Head'), (.88, .85, .80), arm=arm)
    w, t, h = R.CARD; side, up, mid = R.card_place(); v, f = mesh(lambda p: smax(rounded(p, w / 2, h / 2, .003), np.abs(p[:, 1]) - t / 2, .0004), (-w / 2 - .002, -t, -h / 2 - .002), (w / 2 + .002, t, h / 2 + .002), .0008 if k > 1 else .0014); q = B.from_hand(mid + v[:, :1] * side + v[:, 2:] * up + v[:, 1:2] * [0, 0, 1.0]) * R.X; q, f = outward(q, f); add('Card', q, f, [mt['card']], R.only('Prop_R'), (.88, .88, .88), None, int(1200 * k), tile=.04, arm=arm)
    for o in bpy.data.objects:                                                     # the head, at the size it has beside her body
        if o.name.split('_')[0] in ('Face', 'Ears', 'Hair', 'Eye', 'Cornea', 'Earring') or (o.name == 'HairCoils' and not G.MASTER):
            sh = o.data.shape_keys
            for d in ([o.data.vertices] + ([k_.data for k_ in sh.key_blocks] if sh else [])): q = np.empty(len(d) * 3, 'f'); d.foreach_get('co', q); d.foreach_set('co', M.big(q.reshape(-1, 3)).astype('f').ravel())
            o.data.update()
    say('assembled'); return arm, face
def occlusion(strength=.75):
    """Soft contact shadows worked out once in Blender and kept in the surface colour."""
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 48; w = bpy.data.worlds.new('w'); s.world = w; w.light_settings.distance = .10; s.render.bake.target = 'VERTEX_COLORS'
    for o in [x for x in s.objects if x.type == 'MESH' and 'Color' in x.data.color_attributes]:
        me = o.data; a = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = a; [x.select_set(False) for x in s.objects]; o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO'); n = len(me.vertices); a = me.color_attributes['AO']; v = np.empty(n * 4, 'f'); a.data.foreach_get('color', v); v = v.reshape(-1, 4)[:, :3]
        c = me.color_attributes['Color']; k = np.empty(n * 4, 'f'); c.data.foreach_get('color', k); k = k.reshape(-1, 4); st = strength * (1.0 if o.name not in ('Face', 'Ears') else .55); 
        if o.name == 'Face': p = np.empty(n * 3, 'f'); me.vertices.foreach_get('co', p); p = p.reshape(-1, 3); e = np.minimum(*[np.linalg.norm((p - M.big(M.EC * [s_, 1, 1])) * [1, .6, 1], axis=1) for s_ in (1, -1)]); v = 1 - (1 - v) * step(.046, .062, e)[:, None]
        if o.name == 'Jacket': v = np.maximum(v, .55)
        if o.name == 'Face': v = np.maximum(v, (np.arange(n) >= NR * M.NPHI + 2 * RINGS * M.NPSI)[:, None] * .9)
        k[:, :3] *= (1 - st) + st * np.clip(v, 0, 1) ** .9; c.data.foreach_set('color', k.ravel()); me.color_attributes.remove(me.color_attributes['AO']); me.color_attributes.active_color = me.color_attributes['Color']; me.color_attributes.render_color_index = 0
    s.world = None; say('occlusion')
