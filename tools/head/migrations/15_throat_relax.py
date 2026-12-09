"""head_v2.blend: the throat's surfaces relaxed, so their folds stop reading as seams (2026-12-09).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/15_throat_relax.py -- [--dry-run] [--out PATH] [--report]

Under the chin, the U-shaped surface below the jaw, the band below it and the plate above the collar each carried
folds of 10-24 degrees on edges meant to be smooth: the lines of the throat notch's sides carried on down across
them as a fan. Lit and baked, every fold drew a seam. Each of these surfaces (faces joined across smooth edges,
picked by a point on it) is relaxed, as is the notch's own surface (its walls and the floor between them, whose
walls carried short stepped folds): its inner vertices (not on a crease or an edge of the surface) move along
their normal only, by Taubin smoothing (a shrinking step, then a growing one), so the folds even out while the
surface keeps its overall curve and its vertices keep their place across it (UVs and the painted textures still
fit). The creases between surfaces do not move. The authored corner normals turn with the surface under them.
Dark mode's shadow mask is rebuilt (themes.py mask). Light mode must be rebaked afterwards (themes.py bake light).
Saves in place; --out saves the geometry alone to a copy, as a trial.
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

# world points, one on each surface: (x, z) seen from the front, or (x, y, z) found as the nearest face
# surfaces relaxed: the notch's walls and floor (free to move in 3D), the U below the jaw (along its normals only)
SEEDS = (((-0.5, 9.0), False), ((-2.0, 9.0), True))
OUTLINES = ((-0.5, 9.0), (-0.5, 9.8))  # surfaces whose outlines are faired: the walls and floor, the keyhole
CORNER = 45.0   # degrees: an outline turning more than this keeps a corner there
LINE_STEPS = 12
STEPS = 40
LAMBDA, MU = 0.5, -0.53

ob = bpy.data.objects['Face']
me = ob.data
bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bm.verts.ensure_lookup_table()
M = ob.matrix_world; Mi = M.inverted()
tree = BVHTree.FromBMesh(bm)


def region(f0):
    seen, stack = {f0}, [f0]
    while stack:
        x = stack.pop()
        for e in x.edges:
            if e.smooth:
                for g in e.link_faces:
                    if g not in seen:
                        seen.add(g); stack.append(g)
    return seen


def seed_face(s):
    if len(s) == 2:
        o = Mi @ Vector((s[0], -50, s[1])); d = (Mi.to_3x3() @ Vector((0, 1, 0))).normalized()
        hit = tree.ray_cast(o, d)
    else:
        hit = tree.find_nearest(Mi @ Vector(s))
    if hit[2] is None:
        raise SystemExit('no face at %s' % (s,))
    return bm.faces[hit[2]]


def folds(faces):
    a = [math.degrees(e.calc_face_angle(0)) for e in {e for f in faces for e in f.edges}
         if e.smooth and len(e.link_faces) == 2 and all(g in faces for g in e.link_faces)]
    return max(a), sum(1 for x in a if x > 10)


def vnormal(v, faces):
    n = Vector()
    for l in v.link_loops:
        if l.face in faces:
            n += l.face.normal * l.calc_angle()
    return n.normalized()


def boundary_loops(faces):
    edges = {e for f in faces for e in f.edges if sum(1 for g in e.link_faces if g in faces) == 1}
    at = {}
    for e in edges:
        for v in e.verts:
            at.setdefault(v, []).append(e)
    used, loops = set(), []
    for e0 in edges:
        if e0 in used:
            continue
        v = e0.verts[0]; loop = [v]; e = e0; used.add(e)
        while True:
            v = e.other_vert(v)
            if v is loop[0]:
                break
            loop.append(v)
            e = next(x for x in at[v] if x not in used); used.add(e)
        loops.append(loop)
    return loops


def turn(a, b, c):
    return math.degrees((b.co - a.co).angle(c.co - b.co))


def lines(loop):
    k = len(loop)
    corners = [i for i in range(k) if turn(loop[i - 1], loop[i], loop[(i + 1) % k]) > CORNER]
    if not corners:
        return [loop + [loop[0]]]
    return [[loop[i % k] for i in range(a, b + 1)] for a, b in zip(corners, corners[1:] + [corners[0] + k])]


def taubin(points, neighbours, steps, normal=None):
    """Taubin smoothing (a shrinking step, then a growing one): each point towards the mean of its neighbours,
    or only along normal(v) when given."""
    for _ in range(steps):
        for k in (LAMBDA, MU):
            step = {}
            for v in points:
                d = sum((u.co for u in neighbours(v)), Vector()) / len(neighbours(v)) - v.co
                if normal:
                    nv = normal(v); d = nv * d.dot(nv)
                step[v] = d * k
            for v, d in step.items():
                v.co += d


surfaces = [(region(seed_face(s)), along) for s, along in SEEDS]
outlined = [region(seed_face(s)) for s in OUTLINES]
everything = []
for r in [r for r, _ in surfaces] + outlined:
    if not any(r == t for t in everything):
        everything.append(r)
# every surface touching a vertex that may move: their corner normals turn with them
touched = set()
for r in everything:
    for f in r:
        for v in f.verts:
            touched.update(v.link_faces)
regions_touched = []
for f in touched:
    if not any(f in r for r in regions_touched):
        regions_touched.append(region(f))
was = {}
for r in regions_touched:
    for f in r:
        for v in f.verts:
            if (id(r), v) not in was:
                was[(id(r), v)] = vnormal(v, r)
start = {v: v.co.copy() for f in touched for v in f.verts}

n = np.empty(len(me.loops) * 3, np.float32)
me.corner_normals.foreach_get('vector', n)
n = n.reshape(-1, 3)

report = []
# 1. the outlines: each line between corners faired, its ends fixed
done = set()
for r in outlined:
    for loop in boundary_loops(r):
        for line in lines(loop):
            key = frozenset(line)
            if key in done or len(line) < 3:
                continue
            done.add(key)
            inner = line[1:-1]
            nbs = {v: (line[i], line[i + 2]) for i, v in enumerate(inner)}
            before = max(turn(a, b, c) for a, b, c in zip(line, line[1:], line[2:]))
            taubin(inner, lambda v: nbs[v], LINE_STEPS)
            after = max(turn(a, b, c) for a, b, c in zip(line, line[1:], line[2:]))
            report.append('outline of %d points: sharpest bend %.0f -> %.0f deg' % (len(line), before, after))
# 2. the surfaces: inner vertices relaxed in 3D
for faces, along in surfaces:
    before = folds(faces)
    moved = {v: v.co.copy() for f in faces for v in f.verts}
    inner = [v for v in {v for f in faces for v in f.verts}
             if all(l.face in faces for l in v.link_loops) and all(e.smooth and len(e.link_faces) == 2 for e in v.link_edges)]
    def normal(v):
        for f in v.link_faces:
            f.normal_update()
        return vnormal(v, faces)
    taubin(inner, lambda v: [e.other_vert(v) for e in v.link_edges], STEPS, normal if along else None)
    for f in faces:
        f.normal_update()
    after = folds(faces)
    report.append('surface of %d faces, %d inner vertices: sharpest fold %.1f -> %.1f deg, folds over 10 deg %d -> %d; largest move %.3f' % (
        len(faces), len(inner), before[0], after[0], before[1], after[1], max((v.co - p).length for v, p in moved.items())))
for f in touched:
    f.normal_update()
report.append('largest move %.3f' % max((v.co - p).length for v, p in start.items()))
# the authored corner normals turn with the surface under them
for r in regions_touched:
    for f in r:
        for l in f.loops:
            q = was[(id(r), l.vert)].rotation_difference(vnormal(l.vert, r))
            n[l.index] = q @ Vector(n[l.index])

bm.to_mesh(me); bm.free()
me.normals_split_custom_set(n.tolist())
me.update()
for r in report:
    print('REPORT', r)

if OUT and not DRY:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT), copy=True)
    print('saved', OUT)
elif not DRY:
    themes.rebuild_mask()
    bpy.ops.wm.save_mainfile()
    print('saved', bpy.data.filepath)
