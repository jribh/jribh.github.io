"""head_v2.blend: the hair's last stray triangle and its broken crease lines (2026-12-09).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/11_hair_step_and_creases.py -- [--out PATH] [--dry-run]

1. The stray triangle at the top left of the hair (lighter since migrations/09, still there): a triangle of a
   strand lies on another face of the same strand, facing the same way, with UVs of its own, at the step where two
   pieces of the strand meet. The two draw the same pixels with different texels. The smaller of each such pair is
   deleted, and the step is closed: the strand's vertices within STEP of each other around it are welded, which
   also folds away the step's sliver faces (a short end face that showed grey).
2. Crease lines along the strands (where a strand's top meets its sides) are split shading edges, but some run
   smooth for an edge or two where the crease is shallower: the side blends into the top there. An edge that
   continues a crease line (it meets a crease edge end to end, nearly straight on) and bends at least MIN_ANGLE
   becomes part of it: marked sharp, with the corners round it shaded per side (each side's faces averaged).
   Repeated until the lines stop growing. Edges across a strand never qualify: they meet the lines side on.
Everything else keeps its corner normals; UVs are redone after this (migrations/12).
Saves in place unless --out is given.
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[argv.index('--out') + 1] if '--out' in argv else None
DRY = '--dry-run' in argv
NEAR = 0.004        # a face lies on another where its points are within this of it
MIN_AREA = 0.02     # both faces of a pair are real faces, not slivers at a joint
STEP = 0.035        # welding distance round a deleted copy
STEP_RADIUS = 0.6   # ... within this of it
MIN_ANGLE = 20.0    # degrees: a crease edge bends at least this much
STRAIGHT = 0.8      # cos: an edge continues a line when it meets it end to end, this straight
NORMAL_KEY = 'mig11_corner_normal'

ob = bpy.data.objects['Hair']
me = ob.data
before_f, before_v = len(me.polygons), len(me.vertices)
strand = np.zeros(len(me.polygons), np.int32)
me.attributes['strand'].data.foreach_get('value', strand)

n = np.empty(len(me.loops) * 3, np.float32)
me.corner_normals.foreach_get('vector', n)
me.attributes.new(NORMAL_KEY, 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', n)

bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
sl = bm.faces.layers.int['strand']
cnl = bm.loops.layers.float_vector[NORMAL_KEY]

# ---------------------------------------------------------------- 1. same-facing copies and the step
tree = BVHTree.FromBMesh(bm)
pairs = set()
for f in bm.faces:
    if f.calc_area() < MIN_AREA:
        continue
    c = f.calc_center_median()
    pts = [c] + [c.lerp(v.co, 0.6) for v in f.verts]
    hits = {}
    for p in pts:
        for loc, nrm, j, d in tree.find_nearest_range(p, NEAR):
            g = bm.faces[j]
            if j != f.index and g[sl] == f[sl] and g.calc_area() >= MIN_AREA and g.normal.dot(f.normal) > 0.9:
                hits[j] = hits.get(j, 0) + 1
    for j, k in hits.items():
        if k >= len(pts) // 2 + 1:
            pairs.add(tuple(sorted((f.index, j))))
drop = {min(p, key=lambda i: bm.faces[i].calc_area()) for p in pairs}
centres = [(bm.faces[i].calc_center_median(), bm.faces[i][sl]) for i in drop]
print('same-facing copies:', sorted(pairs), '-> deleting', sorted(drop))
bmesh.ops.delete(bm, geom=[bm.faces[i] for i in drop], context='FACES_ONLY')
bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context='EDGES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
welded = 0
for c, s in centres:
    vs = [v for v in bm.verts if (v.co - c).length < STEP_RADIUS and any(f[sl] == s for f in v.link_faces)]
    k = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=vs, dist=STEP)
    welded += k - len(bm.verts)
# Welding collapses the step's slivers to lines: drop what's left of them.
bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges[:])
bad = [f for f in bm.faces if f.calc_area() < 1e-7]
bmesh.ops.delete(bm, geom=bad, context='FACES_ONLY')
bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context='EDGES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
print('step: %d vertices welded, %d degenerate faces removed' % (welded, len(bad)))

# ---------------------------------------------------------------- 2. crease lines
bm.edges.ensure_lookup_table(); bm.faces.ensure_lookup_table()


def corner(f, v):
    return next(l for l in f.loops if l.vert is v)


def split(e):
    if len(e.link_faces) != 2:
        return False
    f1, f2 = e.link_faces
    return any((corner(f1, v)[cnl] - corner(f2, v)[cnl]).length > 1e-3 for v in e.verts)


crease = {e for e in bm.edges if split(e)}
cand = {e for e in bm.edges if len(e.link_faces) == 2 and e not in crease and math.degrees(e.calc_face_angle(0)) >= MIN_ANGLE}


def continues(e, v, lines):
    d = (e.other_vert(v).co - v.co).normalized()
    return any((s.other_vert(v).co - v.co).normalized().dot(d) < -STRAIGHT for s in v.link_edges if s is not e and s in lines)


added = set()
while True:
    grow = {e for e in cand - added if any(continues(e, v, crease | added) for v in e.verts)}
    if not grow:
        break
    added |= grow
print('crease edges added:', len(added), 'to', len(crease))
for e in crease | added:
    e.smooth = False
# Corners round the new crease edges: each side's faces averaged (by corner angle), split at every crease.
touched = {v for e in added for v in e.verts}
for v in touched:
    loops = list(v.link_loops)
    seen = set()
    for l0 in loops:
        if l0 in seen:
            continue
        fan, stack = [], [l0]; seen.add(l0)
        while stack:
            l = stack.pop(); fan.append(l)
            for e in (l.edge, l.link_loop_prev.edge):
                if e.smooth and len(e.link_faces) == 2:
                    for g in e.link_faces:
                        if g is not l.face:
                            l2 = corner(g, v)
                            if l2 not in seen:
                                seen.add(l2); stack.append(l2)
        nn = sum((l.face.normal * l.calc_angle() for l in fan), Vector()).normalized()
        for l in fan:
            l[cnl] = nn

bm.to_mesh(me); bm.free()
a = me.attributes[NORMAL_KEY]
n = np.empty(len(me.loops) * 3, np.float32)
a.data.foreach_get('vector', n)
me.attributes.remove(a)
me.normals_split_custom_set(n.reshape(-1, 3).tolist())
me.update()
print('REPORT Hair faces %d -> %d, vertices %d -> %d; %d crease edges added' % (
    before_f, len(me.polygons), before_v, len(me.vertices), len(added)))
if not DRY:
    if OUT:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT), copy=True)
    else:
        bpy.ops.wm.save_mainfile()
    print('saved', OUT or bpy.data.filepath)
