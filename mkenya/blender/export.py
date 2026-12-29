"""python export.py <folder> : builds everything and writes the Blender file and the raw GLB. MK_LITE=1 makes the light version."""
import sys, os; from assemble import *; import clips
out = sys.argv[1]; lite = M.LITE; arm, face = character(.30 if lite else .72); occlusion(); clips.make(arm, face, set_pose); set_pose(arm, clips.pose('Idle', 0)); sc = bpy.context.scene; sc.render.fps = 30; sc.frame_start, sc.frame_end = 0, 180
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'); print('triangles', tris)
arm['character'] = 'Mkenya'; arm['made_for'] = 'Kenyan By Blood Foundation, Mkenya Diary'
bpy.ops.export_scene.gltf(filepath=f"{out}/raw{'-lite' if lite else ''}.glb", export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS', export_morph=True, export_morph_normal=False, export_skins=True, export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_force_sampling=False, export_optimize_animation_size=False, export_extras=True, export_tangents=False, export_def_bones=False, export_influence_nb=4)
if not lite:
    studio(); sc.render.resolution_x, sc.render.resolution_y = 1080, 1440; cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera')); sc.collection.objects.link(cam); cam.data.lens = 85; cam.location = (0, -5.2, .86); cam.rotation_euler = (np.pi / 2, 0, 0); sc.camera = cam
    bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'mkenya.blend'), compress=True)
say('exported')
