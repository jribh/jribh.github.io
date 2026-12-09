"""head_v2.blend: smooth creases round the mouth, and the face bevel taken out (2026-12-09).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/14_mouth_curves_no_bevel.py -- [--dry-run] [--out PATH]

1. The bands beside the mouth (from the nose's wings down past the mouth's corners, one each side) had crease lines
   drawn as a few long straight edges meeting at 20-40 degree kinks, so the curves read as polygons. Their crease
   lines are subdivided as a curve (the four-point scheme: each new point from the two ends of its edge and the
   points either side, so the line passes through its old points and bends smoothly between them): every edge
   longer than SPLIT_1, then every edge still longer than SPLIT_2. Real corners (turning more than CORNER) end a line
   and stay sharp. The new points take their faces' UVs, weights and corner normals from the ends of their edge.
2. The face's bevel (migrations/13) comes out: themes.remove_bevel. At the concave creases its bent normals baked as
   dark outlines, worst in light mode, and the rounding was uneven from edge to edge.
Dark mode's shadow mask is rebuilt for the new vertices (themes.py mask). Light mode must be rebaked afterwards
(themes.py bake light). Saves in place; --out saves the new geometry alone to a copy, as a trial.
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import themes

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRY = '--dry-run' in argv
OUT = argv[argv.index('--out') + 1] if '--out' in argv else None

SEEDS = ((-3.0, 13.0), (2.04, 13.0))  # world (x, z): a point on each band, seen from the front
CORNER = 60.0   # degrees: a line turning more than this at a point has a corner there
SPLIT_1 = 0.15  # edges longer than this get a midpoint
SPLIT_2 = 0.3   # and, after that, edges still longer than this another
NORMAL_KEY = 'mig14_corner_normal'

ob = bpy.data.objects['Face']
me = ob.data
before_f, before_v = len(me.polygons), len(me.vertices)
n = np.empty(len(me.loops) * 3, np.float32)
me.corner_normals.foreach_get('vector', n)
me.attributes.new(NORMAL_KEY, 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', n)

bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
cnl = bm.loops.layers.float_vector[NORMAL_KEY]
uvl = bm.loops.layers.uv['UVMap']
M = ob.matrix_world; Mi = M.inverted()
tree = BVHTree.FromBMesh(bm)


def region(f0):
    """Faces joined to f0 across smooth edges: one surface between creases."""
    seen, stack = {f0}, [f0]
    while stack:
        x = stack.pop()
        for e in x.edges:
            if e.smooth:
                for g in e.link_faces:
                    if g not in seen:
                        seen.add(g); stack.append(g)
    return seen


def boundary_loop(faces):
    edges = {e for f in faces for e in f.edges if sum(1 for g in e.link_faces if g in faces) == 1}
    at = {}
    for e in edges:
        for v in e.verts:
            at.setdefault(v, []).append(e)
    if any(len(es) != 2 for es in at.values()):
        raise SystemExit('band boundary is not a simple loop')
    e = next(iter(edges)); v = e.verts[0]; loop = [v]; used = {e}
    while True:
        v = e.other_vert(v)
        if v is loop[0]:
            break
        loop.append(v)
        e = next(x for x in at[v] if x not in used); used.add(e)
    if len(used) != len(edges):
        raise SystemExit('band boundary has more than one loop')
    return loop


def turn(a, b, c):
    return math.degrees((b.co - a.co).angle(c.co - b.co))


def lines(loop):
    """The loop cut at its corners: lists of vertices, each from one corner to the next."""
    k = len(loop)
    corners = [i for i in range(k) if turn(loop[i - 1], loop[i], loop[(i + 1) % k]) > CORNER]
    if not corners:
        return [loop + [loop[0]]]
    out = []
    for a, b in zip(corners, corners[1:] + [corners[0] + k]):
        out.append([loop[i % k] for i in range(a, b + 1)])
    return out


def four_point(p0, p1, p2, p3):
    return (-p0 + 9 * p1 + 9 * p2 - p3) / 16


def corner(f, v):
    return next(l for l in f.loops if l.vert is v)


def subdivide(line, limit):
    """Adds a point on each edge of the line longer than limit, placed on the curve. Returns the new line."""
    pts = [v.co.copy() for v in line]
    k = len(pts)
    closed = line[0] is line[-1]
    def p(i):
        if 0 <= i < k:
            return pts[i]
        if closed:
            return pts[i % (k - 1)]
        return 2 * pts[0] - pts[1] if i < 0 else 2 * pts[-1] - pts[-2]  # mirrored past an open end
    out = [line[0]]
    for i in range(k - 1):
        a, b = line[i], line[i + 1]
        if (b.co - a.co).length > limit:
            e = bm.edges.get((a, b))
            target = four_point(p(i - 1), pts[i], pts[i + 1], p(i + 2))
            sharp = not e.smooth
            seam = e.seam
            ne, nv = bmesh.utils.edge_split(e, a, 0.5)
            nv.co = target
            for x in (ne, e):
                x.smooth, x.seam = not sharp, seam
            for f in nv.link_faces:  # the new corner: the mean of its neighbours along the edge, in this face
                l = corner(f, nv)
                l[cnl] = (l.link_loop_prev[cnl] + l.link_loop_next[cnl]).normalized()
                l[uvl].uv = (l.link_loop_prev[uvl].uv + l.link_loop_next[uvl].uv) / 2
            out.append(nv)
        out.append(b)
    return out


report = []
for x, z in SEEDS:
    o = Mi @ Vector((x, -50, z)); d = (Mi.to_3x3() @ Vector((0, 1, 0))).normalized()
    hit = tree.ray_cast(o, d)
    if hit[2] is None:
        raise SystemExit('no face at %s' % ((x, z),))
    faces = region(bm.faces[hit[2]])
    loop = boundary_loop(faces)
    added, worst = 0, 0.0
    for line in lines(loop):
        for limit in (SPLIT_1, SPLIT_2):
            n0 = len(line)
            line = subdivide(line, limit)
            added += len(line) - n0
        worst = max([turn(a, b, c) for a, b, c in zip(line, line[1:], line[2:])] + [worst])
    report.append('band at x=%.2f: %d faces, %d boundary points, %d added; sharpest bend left inside a line %.0f deg' % (
        x, len(faces), len(loop), added, worst))

bm.to_mesh(me); bm.free()
a = me.attributes[NORMAL_KEY]
n = np.empty(len(me.loops) * 3, np.float32)
a.data.foreach_get('vector', n)
me.attributes.remove(a)
me.normals_split_custom_set(n.reshape(-1, 3).tolist())
me.update()
for r in report:
    print('REPORT', r)
print('REPORT Face faces %d -> %d, vertices %d -> %d' % (before_f, len(me.polygons), before_v, len(me.vertices)))

if OUT and not DRY:  # a trial: the geometry only, in a copy (the bevel and the mask touch texture files)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT), copy=True)
    print('saved', OUT)
elif not DRY:
    themes.remove_bevel()
    themes.rebuild_mask()
    bpy.ops.wm.save_mainfile()
    print('saved', bpy.data.filepath)
