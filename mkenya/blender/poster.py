"""python poster.py : her picture with a clear background, shown while she loads and on devices without WebGL."""
import os; from assemble import *; from PIL import Image
bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, 'mkenya.blend')); s = bpy.context.scene; s.render.film_transparent = True; s.render.image_settings.color_mode = 'RGBA'; s.cycles.samples = 48; s.render.threads_mode = 'AUTO'
for ob in (bpy.data.objects['Mkenya'], bpy.data.objects['Face'].data.shape_keys):
    for t in ob.animation_data.nla_tracks: t.mute = True
import clips; set_pose(bpy.data.objects['Mkenya'], clips.pose('Idle', 0)); shoot('/tmp/mkenya-poster.png', 13, .83, 4.45, 720, 1200, 85); Image.open('/tmp/mkenya-poster.png').save(os.path.join(HERE, '..', '..', 'apps', 'web', 'public', 'mkenya', 'poster.webp'), quality=88)
