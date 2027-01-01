"""Handles for animators, and a tidy file. Only the master file has them; the website version carries the plain skeleton.
Each hand and foot has a handle (CTRL_...) and an elbow or knee handle. On the Mkenya object, set the property IK_Hand_L and so on to 1 to move by the handle, 0 to turn each bone by itself (the clips use 0)."""
import numpy as np, bpy, math
LIMBS = {'Hand': ('UpperArm', 'LowerArm', 'Elbow', (0, .45, 0)), 'Foot': ('UpperLeg', 'LowerLeg', 'Knee', (0, -.50, 0))}
def handles(arm):
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT'); eb = arm.data.edit_bones; names = []
    for limb, (up, low, mid, off) in LIMBS.items():
        for s in 'LR':
            b = eb.new(f'CTRL_{limb}_{s}'); src = eb[f'{limb}_{s}']; b.head, b.tail, b.roll = src.head, src.tail, src.roll; b.parent = eb['Root']; b.use_deform = False; p = eb.new(f'CTRL_{mid}_{s}'); j = np.array(eb[f'{low}_{s}'].head) + off; p.head, p.tail = j, j + [0, 0, .06]; p.parent = eb['Root']; p.use_deform = False; names += [b.name, p.name]
    bpy.ops.object.mode_set(mode='OBJECT')
    def driven(c, prop): d = c.driver_add('influence').driver; v = d.variables.new(); v.targets[0].id = arm; v.targets[0].data_path = f'["{prop}"]'; d.expression = v.name
    for limb, (up, low, mid, off) in LIMBS.items():
        for s in 'LR':
            prop = f'IK_{limb}_{s}'; arm[prop] = 0.0; arm.id_properties_ui(prop).update(min=0, max=1, description='1: follow the handle. 0: turn each bone by itself'); k = arm.pose.bones[f'{low}_{s}'].constraints.new('IK'); k.name = 'MK_IK'; k.target = arm; k.subtarget = f'CTRL_{limb}_{s}'; k.pole_target = arm; k.pole_subtarget = f'CTRL_{mid}_{s}'; k.chain_count = 2; best = None
            for a in range(-180, 180, 15): k.pole_angle = math.radians(a); bpy.context.view_layer.update(); d = (arm.pose.bones[f'{low}_{s}'].head - arm.data.bones[f'{low}_{s}'].head_local).length; best = min(best or (d, a), (d, a))
            k.pole_angle = math.radians(best[1]); driven(k, prop); r = arm.pose.bones[f'{limb}_{s}'].constraints.new('COPY_ROTATION'); r.target = arm; r.subtarget = f'CTRL_{limb}_{s}'; driven(r, prop)
    sets = {n: arm.data.collections.new(n) for n in ('Controls', 'Body', 'Fingers', 'Face and props')}
    for b in arm.data.bones: n = b.name; sets['Controls' if n.startswith('CTRL') or n == 'Root' else 'Fingers' if any(n.startswith(f) for f in ('Index', 'Middle', 'Ring', 'Little', 'Thumb')) else 'Face and props' if n.startswith(('Eye', 'Prop')) else 'Body'].assign(b)
    bpy.context.view_layer.update(); return names
GROUPS = {'MK_CHARACTER_BODY': ('Hand', 'Neck', 'Ears'), 'MK_CHARACTER_FACE': ('Face', 'Eye', 'Cornea'), 'MK_CHARACTER_HAIR': ('Hair',), 'MK_CHARACTER_CLOTHING': ('Jacket', 'Collar', 'Tee', 'Trouser', 'Shoe', 'Zipper', 'Logo'), 'MK_CHARACTER_ACCESSORIES': ('Card', 'Earring'), 'MK_CHARACTER_RIG': ('Mkenya',), 'MK_CHARACTER_CAMERAS': ('MK_Cam',), 'MK_CHARACTER_LIGHTING': ('MK_Key', 'MK_Fill', 'MK_Rim', 'MK_Light'), 'MK_CHARACTER_ENVIRONMENT': ('MK_Floor',)}
def tidy():
    sc = bpy.context.scene; left = []
    for g in GROUPS: c = bpy.data.collections.new(g); sc.collection.children.link(c)
    for o in list(sc.collection.objects):
        g = next((g for g in sorted(GROUPS, key=lambda g: -max([len(p) for p in GROUPS[g] if o.name.startswith(p)] or [0])) if any(o.name.startswith(p) for p in GROUPS[g])), None)
        if g: bpy.data.collections[g].objects.link(o); sc.collection.objects.unlink(o)
        else: left.append(o.name)
    for o in bpy.data.objects:
        if o.type == 'MESH' and not o.name.startswith(('MK_', 'Coil_')): o.name = 'MK_' + o.name
    return left
