"""head_v2.blend: bones that turn the eyes' glowing discs, so the site can move the gaze (2026-12-11).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/21_eye_aim.py -- [--dry-run]

Each eye's glow (the materials Eyeball_ring and Eyeball_inner of the Eyes mesh: two flat discs, about 0.82 across)
rode on blink.L/R, which never move, so the eyes stared straight ahead whatever the head did. New bones eyeAim.L/R
(children of Chin, like the lids and blink.L/R) have their heads RADIUS behind each disc's centre, where an eyeball's
centre would be, and their tails pointing forward. The discs' vertices are weighted to them alone. Turning a bone
swings its disc across the eye opening, tilting it as an eyeball's front would. The socket lining (Eye outer) stays
on blink.L/R. No clip moves them: main.js aims them every frame (eyeLook.js). The rest pose and so the bakes are
unchanged.
"""
import bpy, sys
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRY = '--dry-run' in argv

MID = -0.476
RADIUS = 0.8          # world units behind the disc: an eyeball's radius for an opening about 1.85 wide
GLOW = ('Eyeball_ring', 'Eyeball_inner')
NAMES = {'L': 'eyeAim.L', 'R': 'eyeAim.R'}

arm = bpy.data.objects['Face Armature']
eyes = bpy.data.objects['Eyes']
me = eyes.data
Mw = arm.matrix_world.copy(); Mw_inv = Mw.inverted()
E = eyes.matrix_world
if any(n in arm.data.bones for n in NAMES.values()):
    raise SystemExit('already applied')
mod = next(m for m in eyes.modifiers if m.type == 'ARMATURE')
assert mod.object == arm, 'Eyes is not deformed by Face Armature'

glow_idx = {i for i, m in enumerate(me.materials) if m and m.name in GLOW}
verts = {s: set() for s in 'LR'}
for p in me.polygons:
    if p.material_index in glow_idx:
        for i in p.vertices:
            verts['L' if (E @ me.vertices[i].co).x > MID else 'R'].add(i)
centre = {}
for s, vs in verts.items():
    pts = np.array([tuple(E @ me.vertices[i].co) for i in vs])
    centre[s] = Vector(((pts[:, 0].min() + pts[:, 0].max()) / 2, pts[:, 1].mean(), (pts[:, 2].min() + pts[:, 2].max()) / 2))
    print('%s: %d glow vertices, disc centre %s' % (s, len(vs), tuple(round(x, 3) for x in centre[s])))

# ---------------------------------------------------------------- bones
bpy.context.view_layer.objects.active = arm
for o in bpy.context.view_layer.objects:
    o.select_set(o == arm)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
up_arm = (Mw_inv.to_3x3() @ Vector((0, 0, 1))).normalized()
for s, name in NAMES.items():
    pivot = centre[s] + Vector((0, RADIUS, 0))  # +y is into the head
    bone = eb.new(name)
    bone.head = Mw_inv @ pivot
    bone.tail = Mw_inv @ (pivot + Vector((0, -RADIUS, 0)))  # tail on the disc
    bone.align_roll(up_arm)
    bone.parent = eb['blink.' + s].parent; bone.use_connect = False; bone.use_deform = True
bpy.ops.object.mode_set(mode='OBJECT')
coll = arm.data.collections.get('Expressions') or arm.data.collections.new('Expressions')
for name in NAMES.values():
    coll.assign(arm.data.bones[name])

# ---------------------------------------------------------------- weights: the glow follows its bone alone
groups = {g.name: g for g in eyes.vertex_groups}
for s, name in NAMES.items():
    g = eyes.vertex_groups.new(name=name)
    vs = sorted(verts[s])
    for other in eyes.vertex_groups:
        if other.name != name:
            other.remove(vs)
    g.add(vs, 1.0, 'REPLACE')

# check: turn each bone and see the disc move across, the lining stay
for pb in arm.pose.bones:
    pb.rotation_mode = 'QUATERNION'
dg = bpy.context.evaluated_depsgraph_get()


def coords():
    dg = bpy.context.evaluated_depsgraph_get()
    ob = eyes.evaluated_get(dg); m = ob.to_mesh()
    co = np.array([tuple(E @ v.co) for v in m.vertices]); ob.to_mesh_clear()
    return co


rest = coords()
from mathutils import Quaternion
for name in NAMES.values():
    # turn about the armature's up axis (world z), in the bone's own frame
    pb = arm.pose.bones[name]
    axis = (pb.bone.matrix_local.to_3x3().inverted() @ (Mw_inv.to_3x3() @ Vector((0, 0, 1)))).normalized()
    pb.rotation_quaternion = Quaternion(axis, 0.14)
bpy.context.view_layer.update()
d = coords() - rest
for s in 'LR':
    vs = sorted(verts[s])
    others = [i for i in range(len(rest)) if i not in verts['L'] and i not in verts['R']]
    print('%s: turned 8 deg, disc moves x %.3f..%.3f; lining moves at most %.4f' % (
        s, d[vs, 0].min(), d[vs, 0].max(), np.abs(d[others]).max()))
for name in NAMES.values():
    arm.pose.bones[name].rotation_quaternion = (1, 0, 0, 0)
bpy.context.view_layer.update()

if not DRY:
    bpy.ops.wm.save_mainfile()
    print('saved', bpy.data.filepath)
