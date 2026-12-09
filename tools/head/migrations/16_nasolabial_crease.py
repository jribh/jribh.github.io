"""head_v2.blend: a crease from the top of each fold beside the mouth up to the nose's wing (2026-12-09).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/16_nasolabial_crease.py -- [--dry-run]

Beside each side of the mouth, the cheek's band and the upper lip's side were one smooth surface, wrapping round the
top of the C-shaped fold (the muscle round the mouth's corner) and back down to the mouth: so the brush's streaks
(tools/head/brush.py, laid out per surface between creases) had to turn round with it, and the cheek's streaks bent
down at the top instead of running on straight to the nose. The edge from the fold's tip to the nose's wing already
folds 16 degrees, the most of any edge there; it is marked sharp (one edge each side), so the band and the lip's
side are two surfaces, and its corner normals are split: each side of it takes its own faces' normal (the mean of
the faces round the vertex up to the next crease, by angle), as every other crease does. No vertex moves.
Dark mode's shadow mask is rebuilt (themes.py mask). Light mode must be rebaked afterwards (themes.py bake light).
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import themes

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRY = '--dry-run' in argv

# world points: the fold's tip and the point on the nose's wing, on the head's right; the left is their mirror
EDGE = ((-1.472, -10.515, 15.226), (-1.334, -10.597, 15.523))
MIRROR_X = -0.48
NORMAL_KEY = 'mig16_corner_normal'

ob = bpy.data.objects['Face']
me = ob.data
n = np.empty(len(me.loops) * 3, np.float32)
me.corner_normals.foreach_get('vector', n)
me.attributes.new(NORMAL_KEY, 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', n)

bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
cnl = bm.loops.layers.float_vector[NORMAL_KEY]
M = ob.matrix_world
P = np.array([tuple(M @ v.co) for v in bm.verts])


def vert_at(p):
    d = ((P - np.array(p)) ** 2).sum(1)
    i = int(d.argmin())
    if d[i] > 1e-4:
        raise SystemExit('no vertex at %s (nearest %.3f away)' % (p, math.sqrt(d[i])))
    return bm.verts[i]


def fan(v, f0):
    """The faces round v reachable from f0 without crossing a sharp edge."""
    seen, stack = {f0}, [f0]
    while stack:
        f = stack.pop()
        for e in f.edges:
            if v in e.verts and e.smooth:
                for g in e.link_faces:
                    if g not in seen:
                        seen.add(g); stack.append(g)
    return seen


def corners_at(v, faces):
    return [c for f in faces for c in f.loops if c.vert is v]


report = []
for side in (1, -1):
    a, b = ((p[0] if side == 1 else 2 * MIRROR_X - p[0], p[1], p[2]) for p in EDGE)
    va, vb = vert_at(a), vert_at(b)
    e = bm.edges.get((va, vb))
    if e is None:
        raise SystemExit('no edge between %s and %s' % (a, b))
    if not e.smooth:
        report.append('edge at x=%.2f already sharp' % a[0]); continue
    report.append('edge at x=%.2f: folds %.1f degrees, marked sharp' % (a[0], math.degrees(e.calc_face_angle(0))))
    e.smooth = False
    for v in (va, vb):
        for f0 in e.link_faces:  # the two fans the new crease parts; the vertex's other corners keep their normals
            cs = corners_at(v, fan(v, f0))
            nrm = sum((c.face.normal * c.calc_angle() for c in cs), Vector()).normalized()
            for c in cs:
                c[cnl] = nrm

bm.to_mesh(me); bm.free()
a = me.attributes[NORMAL_KEY]
n = np.empty(len(me.loops) * 3, np.float32)
a.data.foreach_get('vector', n)
me.attributes.remove(a)
me.normals_split_custom_set(n.reshape(-1, 3).tolist())
me.update()
for r in report:
    print('REPORT', r)

if not DRY:
    themes.rebuild_mask()
    bpy.ops.wm.save_mainfile()
    print('saved', bpy.data.filepath)
