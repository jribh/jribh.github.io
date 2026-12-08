"""head_v2.blend, expressions round 2 (2026-12-08). Run once; edits the file in place.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/01_expressions_round2.py

- The smile goes: its action, its NLA track and the smile.L/R bones (their weights back to Chin).
- The brow raise no longer lifts the eyelids: brow and forehead weights fade to nothing at the top of
  each eye opening, reaching full strength about 0.8 units above it (the brow line). What they lose
  goes to Chin, which moves with the head.
- The brow raise is 60% of what it was.
"""
import bpy, bmesh
import numpy as np
from mathutils import Vector

arm = bpy.data.objects['Face Armature']
face = bpy.data.objects['Face']
ad = arm.animation_data


# ---------------------------------------------------------------- smile out
act = bpy.data.actions.get('Expr_Smile')
if ad:
    tr = ad.nla_tracks.get('Expr_Smile')
    if tr:
        ad.nla_tracks.remove(tr)
if act:
    bpy.data.actions.remove(act)

for ob in (face,):
    groups = {g.name: g for g in ob.vertex_groups}
    chin = groups['Chin']
    for side in ('L', 'R'):
        g = groups.get('smile.' + side)
        if not g:
            continue
        for v in ob.data.vertices:
            for vg in v.groups:
                if vg.group == g.index and vg.weight > 0:
                    cur = next((x.weight for x in v.groups if x.group == chin.index), 0.0)
                    chin.add([v.index], cur + vg.weight, 'REPLACE')
        ob.vertex_groups.remove(g)

bpy.context.view_layer.objects.active = arm
for o in bpy.context.view_layer.objects:
    o.select_set(o == arm)
bpy.ops.object.mode_set(mode='EDIT')
for side in ('L', 'R'):
    eb = arm.data.edit_bones.get('smile.' + side)
    if eb:
        arm.data.edit_bones.remove(eb)
bpy.ops.object.mode_set(mode='OBJECT')
print('smile removed')


# ---------------------------------------------------------------- brows off the eyelids
def eye_openings():
    """The face's two eye openings: boundary loops near eye height, in front."""
    M = face.matrix_world
    bm = bmesh.new(); bm.from_mesh(face.data)
    seen, loops = set(), []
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
        if 19.0 < c[2] < 20.5 and c[1] < -8.5 and 10 <= len(comp) <= 30 and abs(c[0] + 0.48) > 1.0:
            loops.append(pts)
    bm.free()
    assert len(loops) == 2, 'expected two eye openings, found %d' % len(loops)
    return loops


def upper_edge(pts):
    """The top edge of an opening as (x, z) samples: the upper half of its outline."""
    xs = pts[:, 0]; zs = pts[:, 2]
    x0, x1 = xs.min(), xs.max()
    z0, z1 = zs[xs.argmin()], zs[xs.argmax()]
    mid = z0 + (z1 - z0) * (xs - x0) / max(1e-6, x1 - x0)
    up = pts[zs >= mid - 1e-6]
    order = np.argsort(up[:, 0])
    return up[order, 0], up[order, 2]


ux, uz, spans = [], [], []
for pts in eye_openings():
    x, z = upper_edge(pts)
    ux.append(x); uz.append(z)
    spans.append((pts[:, 0].min(), pts[:, 0].max(), pts[:, 2].max()))
UX = np.concatenate(ux); UZ = np.concatenate(uz)
o = np.argsort(UX); UX, UZ = UX[o], UZ[o]
BAND = 0.8
spans.sort()
BRIDGE = (spans[0][1], spans[1][0], min(spans[0][2], spans[1][2]) - 0.1)  # between the eyes: the nose's bridge


def fade_start(x):
    z = float(np.interp(x, UX, UZ))
    if BRIDGE[0] <= x <= BRIDGE[1]:  # the openings' inner corners dip; keep the bridge still up to eye-top height
        z = max(z, BRIDGE[2])
    return z

groups = {g.index: g.name for g in face.vertex_groups}
byname = {g.name: g for g in face.vertex_groups}
browish = {i for i, n in groups.items() if n.startswith(('brow.', 'forehead.'))}
M = face.matrix_world
changed = 0
for v in face.data.vertices:
    p = M @ v.co
    if p.y > -6.0:  # front of the face only
        continue
    zlow = fade_start(p.x)
    if p.z >= zlow + BAND:
        continue
    t = min(max((p.z - zlow) / BAND, 0.0), 1.0)
    f = t * t * (3 - 2 * t)
    moved = 0.0
    for vg in v.groups:
        if vg.group in browish and vg.weight > 0:
            new = vg.weight * f
            moved += vg.weight - new
            byname[groups[vg.group]].add([v.index], new, 'REPLACE')
    if moved > 0:
        chin = byname['Chin']
        cur = next((x.weight for x in v.groups if x.group == chin.index), 0.0)
        chin.add([v.index], cur + moved, 'REPLACE')
        changed += 1
print('brow weights faded off the eyelids on %d vertices' % changed)


# ---------------------------------------------------------------- brow raise at 60%
SCALE = 0.6
act = bpy.data.actions['Expr_BrowsUp']


def fcurves(a):
    try:
        return list(a.fcurves)
    except AttributeError:
        return [fc for l in a.layers for s in l.strips for b in s.channelbags for fc in b.fcurves]


fcs = fcurves(act)
last = max(kp.co.x for fc in fcs for kp in fc.keyframe_points)
quats = {}
for fc in fcs:
    if fc.data_path.endswith('rotation_quaternion'):
        quats.setdefault(fc.data_path, {})[fc.array_index] = fc
        continue
    rest = 1.0 if fc.data_path.endswith('scale') else 0.0
    for kp in fc.keyframe_points:
        if kp.co.x == last:
            kp.co.y = rest + (kp.co.y - rest) * SCALE
from mathutils import Quaternion
for path, comps in quats.items():
    kps = {i: next(kp for kp in fc.keyframe_points if kp.co.x == last) for i, fc in comps.items()}
    q = Quaternion([kps[i].co.y for i in range(4)])
    q = Quaternion((1, 0, 0, 0)).slerp(q, SCALE)
    for i in range(4):
        kps[i].co.y = q[i]
for fc in fcs:
    fc.update()
print('brow raise scaled to %d%%' % round(SCALE * 100))

bpy.ops.wm.save_mainfile()
print('saved', bpy.data.filepath)
