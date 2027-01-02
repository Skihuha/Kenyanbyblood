"""python studio.py <folder> [01 02 ...] [small] : the studio and the six fixed cameras. Every picture comes from the one master file, mkenya.blend."""
import sys, os, math; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); import numpy as np, bpy
# name: (degrees round her, height aimed at, x aimed at, height of the picture in metres, size)
CAMERAS = {'01_full_front': (0, .836, 0, 1.97, (2160, 3840)), '02_three_quarter': (38, .836, 0, 1.97, (2160, 3840)), '03_side': (90, .836, 0, 1.97, (2160, 3840)), '04_face': (17, 1.500, .004, .385, (2160, 2400)), '05_clothing_logo': (9, 1.130, .005, .56, (2400, 2400)), '06_shoes': (24, .085, .010, .33, (3200, 2000))}
def lights():
    s = bpy.context.scene; s.render.engine = 'CYCLES'; w = bpy.data.worlds.get('MK_World') or bpy.data.worlds.new('MK_World'); s.world = w; w.use_nodes = True; b = w.node_tree.nodes['Background']; b.inputs[0].default_value = (1, .985, .97, 1); b.inputs[1].default_value = .42
    t = bpy.data.objects.new('MK_LightTarget', None); t.location = (0, 0, 1.15); s.collection.objects.link(t)
    for n, loc, e, size, c in (('MK_Key_Softbox', (-1.9, -2.3, 2.45), 74, 1.3, (1, .965, .92)), ('MK_Fill_Softbox', (2.3, -2.0, 1.5), 19, 1.9, (1, .975, .95)), ('MK_Rim_Left', (-.9, 2.6, 2.7), 42, .7, (1, 1, 1)), ('MK_Rim_Right', (1.0, 2.6, 2.7), 42, .7, (1, 1, 1))):
        l = bpy.data.lights.new(n, 'AREA'); l.energy, l.size, l.color = e, size, c; l.specular_factor = .1 if 'Rim' in n else 1; o = bpy.data.objects.new(n, l); o.location = loc; s.collection.objects.link(o); k = o.constraints.new('TRACK_TO'); k.target = t; k.track_axis = 'TRACK_NEGATIVE_Z'; k.up_axis = 'UP_Y'
    me = bpy.data.meshes.new('MK_Floor'); me.from_pydata([(-4, -4, 0), (4, -4, 0), (4, 4, 0), (-4, 4, 0)], [], [(0, 1, 2, 3)]); f = bpy.data.objects.new('MK_Floor', me); s.collection.objects.link(f); f.is_shadow_catcher = True
    m = bpy.data.materials.new('MK_Floor_White'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.85, .85, .85, 1); me.materials.append(m)
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - High Contrast'; s.view_settings.exposure = .36
def cameras():
    s = bpy.context.scene
    for n, (ang, z, x, tall, size) in CAMERAS.items():
        c = bpy.data.objects.new('MK_Cam_' + n, bpy.data.cameras.new('MK_Cam_' + n)); s.collection.objects.link(c); a = math.radians(ang); c.data.type = 'ORTHO'; c.data.ortho_scale = tall * max(1, size[0] / size[1]); c.location = (math.sin(a) * 4 + x * math.cos(a), -math.cos(a) * 4 + x * math.sin(a), z); c.rotation_euler = (math.pi / 2, 0, a)
        if n.startswith('06'): d = 4; e = math.radians(17); c.location = (math.sin(a) * d * math.cos(e), -math.cos(a) * d * math.cos(e), z + d * math.sin(e)); c.rotation_euler = (math.pi / 2 - e, 0, a)
    s.camera = bpy.data.objects['MK_Cam_01_full_front']
def shoot(name, path, scale=1.0, samples=256):
    """One picture, on a light studio grey, with soft shadows under her shoes."""
    bpy.utils.expose_bundled_modules(); import OpenImageIO as oiio
    s = bpy.context.scene; s.camera = bpy.data.objects['MK_Cam_' + name]; w, h = CAMERAS[name][4]; r = s.render; r.resolution_x, r.resolution_y, r.resolution_percentage = int(w * scale), int(h * scale), 100; r.film_transparent = True; f = r.image_settings; f.file_format, f.color_mode, f.color_depth = 'PNG', 'RGBA', '16'; c = s.cycles; c.samples = samples; c.use_adaptive_sampling = True; c.adaptive_threshold = .012; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_prefilter = 'ACCURATE'; c.max_bounces = 8; c.transparent_max_bounces = 12
    look(CAMERAS[name][0]); r.filepath = path; bpy.ops.render.render(write_still=True); i = oiio.ImageBuf(path); a = i.get_pixels(oiio.FLOAT); h, w = a.shape[:2]; y = np.linspace(0, 1, h)[:, None, None]; bg = np.array([.957, .957, .962]) - .018 * y; rgb = a[..., :3] * 1.0 + bg * (1 - a[..., 3:4]) if PREMUL else a[..., :3] * a[..., 3:4] + bg * (1 - a[..., 3:4])
    o = oiio.ImageBuf(oiio.ImageSpec(w, h, 3, oiio.UINT16)); o.set_pixels(oiio.ROI(), np.clip(rgb, 0, 1).astype('f')); o.write(path)
PREMUL = False
def stand():
    import clips, assemble as A, rig as R
    for ob in (bpy.data.objects['Mkenya'], (bpy.data.objects.get('MK_Face') or bpy.data.objects['Face']).data.shape_keys):
        for t in (ob.animation_data.nla_tracks if ob.animation_data else []): t.mute = True
    A.set_pose(bpy.data.objects['Mkenya'], clips.pose('Idle', 0))
def look(deg):
    """Her eyes find the camera, as far as eyes comfortably turn."""
    import assemble as A, rig as R; A.set_pose(bpy.data.objects['Mkenya'], R.Pose(**{**R.STAND, 'eyes': (0, float(np.clip(deg, -17, 17)))}))
if __name__ == '__main__':
    out, want = sys.argv[1], [a for a in sys.argv[2:] if a.isdigit()]; small = 'small' in sys.argv; bpy.ops.wm.open_mainfile(filepath=os.environ.get('MK_FILE', os.path.join(HERE, 'mkenya.blend'))); stand()
    for n in CAMERAS:
        if not want or n[:2] in want: shoot(n, f'{out}/{n}.png', .32 if small else 1, 40 if small else 256); print(n, flush=True)
