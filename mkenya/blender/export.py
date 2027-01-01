"""python export.py <folder> : builds everything and writes the raw GLB for the website. MK_LITE=1 makes the light version. MK_MASTER=1 writes the detailed Blender file instead."""
import sys, os; from assemble import *; import clips, studio, controls
out = sys.argv[1]; lite = M.LITE; arm, face = character(2.0 if G.MASTER else .30 if lite else .80); occlusion(.5 if G.MASTER else .75); clips.make(arm, face, set_pose); set_pose(arm, clips.pose('Idle', 0)); sc = bpy.context.scene; sc.render.fps = 30; sc.frame_start, sc.frame_end = 0, 180
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in sc.objects if o.type == 'MESH'); print('triangles', tris)
arm['character'] = 'Mkenya'; arm['made_for'] = 'Kenyan By Blood Foundation, Mkenya Diary'
if G.MASTER:
    controls.handles(arm); studio.lights(); studio.cameras(); print('not sorted:', controls.tidy()); bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=os.environ.get('MK_FILE', os.path.join(HERE, 'mkenya.blend')), compress=True)
else: bpy.ops.export_scene.gltf(filepath=f"{out}/raw{'-lite' if lite else ''}.glb", export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS', export_morph=True, export_morph_normal=False, export_skins=True, export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_force_sampling=False, export_optimize_animation_size=False, export_extras=True, export_tangents=False, export_def_bones=False, export_influence_nb=4)
say('exported')
