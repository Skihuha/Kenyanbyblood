import warnings; warnings.filterwarnings("ignore")
import sys, os, time; sys.path.insert(0, os.path.dirname(__file__)); import numpy as np, bpy
from sdf import *; import body as B, head as M, shoes as Sh
T0 = time.time(); PART = {}; MASTER = bool(os.environ.get('MK_MASTER')); FINE = .72 if MASTER else 1.0     # the master file is built finer
def say(*a): print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)
def grid(rows, wrap=True, flip=False):
    n, m = rows.shape[:2]; i, j = np.meshgrid(np.arange(n - 1), np.arange(m if wrap else m - 1), indexing='ij'); a = i * m + j; b = i * m + (j + 1) % m; f = np.stack([a, b, b + m, a + m], -1).reshape(-1, 4); return rows.reshape(-1, 3), (f[:, ::-1] if flip else f)
def mirror(v, f): return v * [-1, 1, 1], f[:, ::-1]
def two(v, f): a, b = mirror(v, f); return np.r_[v, a], np.r_[f, b + len(v)]
def neck(): z, a = np.meshgrid(np.linspace(1.235, 1.400, 9), np.arange(32) / 32 * 2 * np.pi, indexing='ij'); t = (z - 1.20) / .2; r = .0500 + .003 * np.clip((1.30 - z) / .06, 0, 1) ** 2; return grid(np.stack([r * np.cos(a), .018 - .005 * t + r * np.sin(a), z], -1))
def geometry():
    P = PART
    P['Jacket'] = mesh(B.coat, (-.56, -.17, .885), (.56, .17, 1.335), .0042 * FINE); say('jacket', len(P['Jacket'][1]))
    P['Tee'] = mesh(lambda p: smax(np.abs(np.hypot(p[:, 0], p[:, 1] - .013) - .0545) - .0022, np.abs(p[:, 2] - 1.276 - .10 * (p[:, 1] - .013)) - .0200, .002), (-.06, -.05, 1.245), (.06, .075, 1.31), .0016)
    P['Collar'] = mesh(B.collar, (-.1, -.11, 1.255), (.1, .12, 1.38), .0024 * FINE); P['Trousers'] = mesh(B.slacks, (-.26, -.19, .055), (.26, .19, .98), .0045 * FINE); say('trousers', len(P['Trousers'][1]))
    v, f = mesh(B.hand_local, (-.052, -.05, -.05), (.155, .075, .025), .0017 * FINE); P['HandL'] = (B.from_hand(v), f[:, ::-1]); P['HandR'] = mirror(*P['HandL']); PART['nail'] = B.nails(v); say('hand', len(f))
    P['Head'] = grid(M.head()); P['Neck'] = neck()
    for s, n in ((1, 'L'), (-1, 'R')): P['Lid' + n] = grid(M.lids(s), flip=s < 0); P['Lash' + n] = grid(M.lashes(s), wrap=False); P['Brow' + n] = grid(M.brow(s), wrap=False, flip=s > 0)
    P['Ears'] = two(*mesh(M.ear, (.070, -.030, 1.405), (.128, .060, 1.505), .0014 * FINE)); P['Hair'] = mesh(M.hair_sdf(), (-.175, -.135, 1.36), (.175, .20, 1.675), .0034); say('hair', len(P['Hair'][1]))
    for n, fn, h in (('ShoeUpper', Sh.upper, .0024), ('ShoeTongue', Sh.tongue, .0026), ('ShoeSole', Sh.sole, .0024), ('ShoeToe', Sh.toe, .0024), ('ShoeLaces', Sh.laces, 0), ('ShoeEyelets', Sh.eyelets, 0), ('ShoeLines', Sh.lines, 0), ('ShoeStitches', Sh.threads, 0)):
        v, f = mesh(fn, (-.056, -.09, -.004), (.056, .175, .13), h * FINE) if h else fn(); v = Sh.world(v); f = f[:, ::-1] if np.linalg.det(np.stack([Sh.ACROSS, Sh.FWD, [0, 0, 1]])) < 0 else f; P[n] = two(v, f)
    say('shoes')
COL = dict(Jacket=(.80, .025, .02), Collar=(.80, .025, .02), Trousers=(.030, .027, .032), Hand=(.30, .10, .045), Head=(.36, .125, .055), Neck=(.32, .105, .045), Lid=(.36, .12, .05), Lash=(.005, .004, .004), Brow=(.025, .012, .008), Ears=(.36, .125, .055), Hair=(.012, .007, .006), ShoeUpper=(.6, .02, .02), ShoeSole=(.85, .84, .82), ShoeToe=(.85, .84, .82), ShoeLaces=(.85, .84, .82))
def preview(out, views):
    import addon_utils; addon_utils.enable('cycles', default_set=True); bpy.ops.wm.read_factory_settings(use_empty=True); addon_utils.enable('cycles', default_set=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 24; s.cycles.use_denoising = True; s.view_settings.view_transform = 'Standard'
    for n, p in PART.items():
        if n == 'nail': continue
        me = bpy.data.meshes.new(n); me.from_pydata(p[0].tolist(), [], p[1].tolist()); me.shade_smooth(); o = bpy.data.objects.new(n, me); s.collection.objects.link(o); m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; c = next(v for k, v in COL.items() if n.startswith(k)); b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = .9 if n == 'Hair' else .5; me.materials.append(m)
    for sd in (1, -1): bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=24, radius=M.ER, location=M.EC * [sd, 1, 1]); o = bpy.context.object; bpy.ops.object.shade_smooth(); m = bpy.data.materials.new('e'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.9, .88, .85, 1); o.data.materials.append(m); bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=.0150, location=M.EC * [sd, 1, 1] + M.eye_axes(sd)[0] * .0137); o = bpy.context.object; m = bpy.data.materials.new('i'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.03, .012, .006, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .1; o.data.materials.append(m)
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.95, .95, .97, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .55
    for loc, e, z in (((-1.6, -2.2, 2.6), 60, 1.2), ((2, -1.2, 1.8), 18, 1.5), ((.8, 2, 2.4), 45, 1)): l = bpy.data.lights.new('a', 'AREA'); l.energy = e; l.size = z; o = bpy.data.objects.new('a', l); o.location = loc; s.collection.objects.link(o); c = o.constraints.new('TRACK_TO'); t = bpy.data.objects.get('T') or bpy.data.objects.new('T', None); t.location = (0, 0, 1.2); t.name = 'T'; (t.name in s.collection.objects) or s.collection.objects.link(t); c.target = t; c.track_axis = 'TRACK_NEGATIVE_Z'; c.up_axis = 'UP_Y'
    import math
    for k, (ang, tz, dist, W, H, lens) in views.items(): cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s.collection.objects.link(cam); cam.data.lens = lens; a = math.radians(ang); cam.location = (math.sin(a) * dist, -math.cos(a) * dist, tz); cam.rotation_euler = (math.pi / 2, 0, a); s.camera = cam; s.render.resolution_x, s.render.resolution_y = W, H; s.render.filepath = f'{out}/{k}.png'; bpy.ops.render.render(write_still=True)
    say('rendered')
if __name__ == '__main__':
    geometry(); print({k: len(v[1]) for k, v in PART.items() if k != 'nail'}); out = sys.argv[1]
    preview(out, dict(front=(0, .83, 4.6, 620, 1000, 90), side=(-38, .83, 4.6, 620, 1000, 90), face=(0, 1.485, 1.6, 760, 800, 120), face34=(-32, 1.485, 1.6, 760, 800, 120)))
