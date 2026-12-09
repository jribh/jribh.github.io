"""head_v2.blend: the nose's wings flare with the breath (2026-12-10). Run once; edits the file in place.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/19_nostril_flare.py -- [--dry-run]

Breathing in, the nose's wings (the alae) draw out a little and up, so the nostrils widen; breathing out they settle.
- New bones nostril.L/R (children of Chin), their heads in the groove where each wing meets the cheek.
- Their weights: full over the wing's lobe (an ellipse round the point just above each nostril's opening, found from
  the opening's rim), fading out over the groove onto the cheek a little, toward the nose's tip and the columella
  (the middle stays: only the outer side of each nostril moves, so it widens) and down to the upper lip. They are
  taken from the other bones in proportion.
- Expr_NostrilFlare: each wing moves OUT outward, UP up and BACK back (world units). The site plays it at a strength
  that follows the breathing (main.js), never as a look of its own.
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRY = '--dry-run' in argv
arg = lambda k, d: float(argv[argv.index(k) + 1]) if k in argv else d

MID = -0.476
OUT = arg('--out', 0.06)
UP = arg('--up', 0.02)
BACK = arg('--back', 0.015)
RX, RZ = 0.85, 0.62       # the wing's ellipse (world x, z) round its centre
FULL, ZERO = 0.45, 1.0    # in ellipse radii: full weight inside FULL, none past ZERO
INNER = (0.45, 1.05)      # distance from the middle (x): no weight inside the first, full past the second
ABOVE_HOLE = 0.28         # the wing's centre: this far above its opening's centre
MAX_INFLUENCES = 4
REST_FRAME, POSE_FRAME = 1, 11
NAMES = ('nostril.L', 'nostril.R')

arm = bpy.data.objects['Face Armature']
face = bpy.data.objects['Face']
me = face.data
Mw = arm.matrix_world.copy(); Mw_inv = Mw.inverted()
M = face.matrix_world.copy()
if any(n in arm.data.bones for n in NAMES):
    raise SystemExit('already applied')
deform = {b.name for b in arm.data.bones if b.use_deform}


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- the nostrils' openings
bm = bmesh.new(); bm.from_mesh(me)
seen, holes = set(), {}
for e in bm.edges:
    if not e.is_boundary or e in seen:
        continue
    comp, stack = [], [e]; seen.add(e)
    while stack:
        x = stack.pop(); comp.append(x)
        for v in x.verts:
            for e2 in v.link_edges:
                if e2.is_boundary and e2 not in seen:
                    seen.add(e2); stack.append(e2)
    pts = np.array([tuple(M @ v.co) for x in comp for v in x.verts])
    c = pts.mean(0)
    if 15.5 < c[2] < 16.4 and c[1] < -10 and 0.8 < abs(c[0] - MID) < 1.8 and len(comp) >= 15:
        holes['L' if c[0] > MID else 'R'] = c
bm.free()
assert set(holes) == {'L', 'R'}, 'expected a nostril opening each side, found %s' % sorted(holes)
centre = {s: Vector((c[0], c[1], c[2] + ABOVE_HOLE)) for s, c in holes.items()}
for s in 'LR':
    print('%s wing centre x %.2f z %.2f (opening at x %.2f)' % (s, centre[s].x, centre[s].z, holes[s][0]))

# ---------------------------------------------------------------- weights
groups = {g.name: g for g in face.vertex_groups}
for nm in NAMES:
    groups[nm] = face.vertex_groups.new(name=nm)
gname = {g.index: g.name for g in face.vertex_groups}
count = 0
for v in me.vertices:
    p = M @ v.co
    if p.y > -9.3:
        continue
    s = 'L' if p.x > MID else 'R'
    c = centre[s]
    e = math.hypot((p.x - c.x) / RX, (p.z - c.z) / RZ)
    w = 1 - smooth((e - FULL) / (ZERO - FULL))
    w *= smooth((abs(p.x - MID) - INNER[0]) / (INNER[1] - INNER[0]))
    if w <= 0.005:
        continue
    cur = {gname[g.group]: g.weight for g in v.groups if gname[g.group] in deform and g.weight > 0}
    total = sum(cur.values()) or 1.0
    items = [('nostril.' + s, w)] + [(k, x / total * (1 - w)) for k, x in cur.items()]
    items = sorted([kv for kv in items if kv[1] > 0.002], key=lambda kv: -kv[1])[:MAX_INFLUENCES]
    sw = sum(x for _, x in items)
    keep = {k: x / sw for k, x in items}
    for k in cur:
        if k not in keep:
            groups[k].remove([v.index])
    for k, x in keep.items():
        groups[k].add([v.index], x, 'REPLACE')
    count += 1
print('nostril weights on %d vertices' % count)

# ---------------------------------------------------------------- bones
bpy.context.view_layer.objects.active = arm
for o in bpy.context.view_layer.objects:
    o.select_set(o == arm)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
up_arm = (Mw_inv.to_3x3() @ Vector((0, 0, 1))).normalized()
for s in 'LR':
    sign = 1 if s == 'L' else -1
    hd = Vector((centre[s].x + sign * 0.5, centre[s].y + 0.3, centre[s].z))  # in the groove beside the wing
    bone = eb.new('nostril.' + s)
    bone.head = Mw_inv @ hd
    bone.tail = Mw_inv @ (hd + Vector((0, -0.6, 0)))
    bone.align_roll(up_arm)
    bone.parent = eb['Chin']; bone.use_connect = False; bone.use_deform = True
bpy.ops.object.mode_set(mode='OBJECT')
coll = arm.data.collections.get('Expressions') or arm.data.collections.new('Expressions')
for nm in NAMES:
    coll.assign(arm.data.bones[nm])

# ---------------------------------------------------------------- the clip
muted = [(c, c.mute) for pb in arm.pose.bones for c in pb.constraints]
for c, _ in muted:
    c.mute = True
ad = arm.animation_data
ad.action = None


def reset_pose():
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def flare():
    for s in 'LR':
        sign = 1 if s == 'L' else -1
        pb = arm.pose.bones['nostril.' + s]
        pb.matrix = (Mw_inv @ Matrix.Translation(Vector((sign * OUT, BACK, UP))) @ Mw) @ pb.bone.matrix_local
        bpy.context.view_layer.update()


def coords():
    dg = bpy.context.evaluated_depsgraph_get()
    ob = face.evaluated_get(dg); m = ob.to_mesh()
    co = np.array([tuple(M @ v.co) for v in m.vertices]); ob.to_mesh_clear()
    return co


name = 'Expr_NostrilFlare'
act = bpy.data.actions.new(name); act.use_fake_user = True
ad.action = act
reset_pose()
rest = coords()
pbs = [arm.pose.bones[n] for n in NAMES]
for pb in pbs:
    pb.rotation_mode = 'QUATERNION'
    for path in ('location', 'rotation_quaternion'):
        pb.keyframe_insert(path, frame=REST_FRAME, group=pb.name)
flare()
d = coords() - rest
for pb in pbs:
    for path in ('location', 'rotation_quaternion'):
        pb.keyframe_insert(path, frame=POSE_FRAME, group=pb.name)
ad.action = None
reset_pose()
track = ad.nla_tracks.new(); track.name = name
track.strips.new(name, REST_FRAME, act)
for t in ad.nla_tracks:
    t.mute = True
for c, m in muted:
    c.mute = m
mv = np.linalg.norm(d, axis=1)
print('flare: %d vertices move, most %.3f; nose tip moves %.4f' % (
    (mv > 0.002).sum(), mv.max(), mv[(np.abs(rest[:, 0] - MID) < 0.2) & (rest[:, 2] > 16) & (rest[:, 2] < 17.5) & (rest[:, 1] < -11.5)].max()))

if not DRY:
    bpy.ops.wm.save_mainfile()
    print('saved', bpy.data.filepath)
