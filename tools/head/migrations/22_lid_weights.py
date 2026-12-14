"""head_v2.blend: smoother upper-lid weights, so the whole lid comes down together (2026-12-14). Run once; edits the
file in place.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/22_lid_weights.py

migrations/17 thinned the upper lid's moving band toward the outer corner (OUT_TAPER 0.45, OUT_ZERO 0.2), so the
closed lid's outer end folded into the corner. In a partial closure (a squint, the intro's half-shut eyes) that
showed: the rim swung down along its whole length, but over the outer third the plate above it stayed (0.22 weight
0.27 above the rim, against 0.72 mid-lid), so the lid's outer part stayed up and folded over a step.

Now the lid's thickness row (within ROW of the rim) goes fully with the rim to the corner, as it does mid-lid, and
the plate above moves PLATE of the way from its old weight toward the band of even depth (thinning only over the
last TAPER of the lid's length, to ZERO_END at the corner). Vertices past the lid's own weights are left alone.
Tried and dropped: the whole even band (the closed lid's outer plate folded over toward the camera, face 2926, a
dark spike on the closed eye, as migrations/17 found), and relaxing the weights over the surface (the lid is a few
rows of vertices: it softened the thickness row, which must stay rigid). Check a change with the closed pose's
folds (faces turning from the camera that face it at rest), not only the partial ones. The split between lidUpIn and lidUpOut is
unchanged (along the lid), and so are the swings (Expr_Blink): the rim keeps full weight.
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
arg = lambda k, d: float(argv[argv.index(k) + 1]) if k in argv else d

UP_FULL, UP_ZERO = 0.19, 0.42       # as migrations/17: full weight up to UP_FULL above the rim, none past UP_ZERO
TAPER = arg('--taper', 0.1)         # share of the lid's length, from the outer corner, over which the band thins
ZERO_END = arg('--zeroend', 0.32)    # at the corner, no weight this far above the rim
ROW = 0.21                           # the thickness row lies within this height above the rim
PLATE = arg('--plate', 0.2)          # the plate's share of the way from its old weight to the even band
CORNER_FADE = 0.35
MAX_INFLUENCES = 4

arm = bpy.data.objects['Face Armature']
face = bpy.data.objects['Face']
M = face.matrix_world
deform = {b.name for b in arm.data.bones if b.use_deform}


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


bm = bmesh.new(); bm.from_mesh(face.data); bm.verts.ensure_lookup_table()
pos = lambda i: M @ bm.verts[i].co


def openings():
    seen, out = set(), []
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
        vs = {v.index for x in comp for v in x.verts}
        c = np.mean([tuple(pos(i)) for i in vs], 0)
        if 19.0 < c[2] < 20.5 and c[1] < -8.5 and 10 <= len(vs) <= 30:
            out.append(vs)
    assert len(out) == 2, 'expected two eye openings, found %d' % len(out)
    return out


gname = {g.index: g.name for g in face.vertex_groups}
groups = {g.name: g for g in face.vertex_groups}


def weights(i):
    return {gname[g.group]: g.weight for g in face.data.vertices[i].groups if gname[g.group] in deform and g.weight > 0}


changed = 0
for rim in openings():
    pts = {i: pos(i) for i in rim}
    s = 'L' if np.mean([p.x for p in pts.values()]) > 0 else 'R'
    inner = min(pts.values(), key=lambda p: abs(p.x)).copy(); outer = max(pts.values(), key=lambda p: abs(p.x)).copy()
    axis = (outer - inner); length = axis.length; axis.normalize()
    fwd = Vector((0, -1, 0)); fwd = (fwd - axis * fwd.dot(axis)).normalized(); up = axis.cross(fwd)
    if up.z < 0:
        up = -up
    UPS = ('lidUpIn.' + s, 'lidUpOut.' + s)

    def polar(p):
        t = (p - inner).dot(axis); r = p - (inner + axis * t)
        return t, math.degrees(math.atan2(r.dot(up), r.dot(fwd)))

    upper_rim = [pts[i] for i in rim if polar(pts[i])[1] > 0] + [inner, outer]
    upper_rim.sort(key=lambda p: p.x)
    ux = np.array([p.x for p in upper_rim]); uz = np.array([p.z for p in upper_rim])

    # The vertices the upper lid moves now, and a ring round them (which the new band may reach).
    region = {i for i in range(len(bm.verts)) if any(k in UPS for k in weights(i))}
    ring = set()
    area = region
    rim_up = {i for i in rim if polar(pts[i])[1] > -1e-6}

    target = {}
    for i in area:
        p = pos(i)
        t, ang = polar(p)
        if ang <= 0 and i not in rim_up:
            target[i] = 0.0
            continue
        hgt = p.z - float(np.interp(p.x, ux, uz))
        k = smooth((1 - t / length) / TAPER) if TAPER > 0 else 1.0
        full, zero = UP_FULL * k, ZERO_END + (UP_ZERO - ZERO_END) * k
        w = 1.0 - smooth((hgt - full) / max(zero - full, 1e-6))
        w *= 1.0 - smooth(max(-t, t - length) / CORNER_FADE)
        old = sum(weights(i).get(k, 0.0) for k in UPS)
        if t > length or t < 0:
            target[i] = old  # past the corners: as they were (raising them folded the closed lid's corner, face 3369)
        else:
            target[i] = max(old, w) if hgt < ROW else old + PLATE * (w - old)
    nbrs = {i: [v.index for e in bm.verts[i].link_edges for v in e.verts if v.index != i] for i in area}

    # Write: the lid's total becomes the target (split along the lid as before), the other bones share the rest in
    # their old proportions (from the neighbours when the vertex had none).
    for i in sorted(area):
        cur = weights(i)
        old_up = sum(cur.get(k, 0.0) for k in UPS)
        w = round(target[i], 4)
        if w < 0.005:
            w = 0.0
        if abs(w - old_up) < 0.005:
            continue
        others = {k: x for k, x in cur.items() if k not in UPS}
        if sum(others.values()) < 1e-6:
            acc = {}
            for j in nbrs.get(i, []):
                cj = {k: x for k, x in weights(j).items() if k not in UPS}
                tot = sum(cj.values())
                for k, x in cj.items():
                    acc[k] = acc.get(k, 0.0) + x / tot if tot > 0 else 0.0
            others = acc or {'Chin': 1.0}
        tot = sum(others.values())
        f = min(max((pos(i) - inner).dot(axis) / length, 0.0), 1.0)
        items = [(UPS[0], w * (1 - f)), (UPS[1], w * f)] + sorted(((k, x / tot * (1 - w)) for k, x in others.items()), key=lambda kv: -kv[1])
        items = [kv for kv in items if kv[1] > 0.002][:MAX_INFLUENCES]
        sw = sum(x for _, x in items)
        keep = {k: x / sw for k, x in items}
        for k in cur:
            if k not in keep:
                groups[k].remove([i])
        for k, x in keep.items():
            if k not in groups:
                groups[k] = face.vertex_groups.new(name=k)
            groups[k].add([i], x, 'REPLACE')
        changed += 1
    print('%s: upper lid weights over %d vertices (%d around)' % (s, len(region), len(ring)))

bm.free()
print('changed %d vertices; taper %.2f to %.2f at the corner' % (changed, TAPER, ZERO_END))
bpy.ops.wm.save_mainfile()
print('saved', bpy.data.filepath)
