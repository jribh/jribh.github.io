"""head_v2.blend: remove the hair's inward-facing copies of its surface (2026-12-09).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/09_remove_inward_faces.py -- [--out PATH] [--dry-run]

Some faces lie back to back on another face of the same strand: a copy of the surface turned to face into the
strand. The "stray black triangle" at the top left of the hair is one, at a step where two pieces of a strand meet.
It fights the real surface for the same pixels, and lit or baked from inside the strand it is black. Each such
inward face is deleted (8 of them). The surface it lay on stays, so nothing else changes: UVs, textures, weights
and corner normals are kept.
(Thin strips where two rows of a strand meet at a small step also show dark, as dashed lines; they are part of the
surface, so the bake handles them, not this script: themes.py, slivers.)
Saves in place unless --out is given.
"""
import bpy, bmesh, sys, os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[argv.index('--out') + 1] if '--out' in argv else None
DRY = '--dry-run' in argv
NEAR = 0.003         # a face lies on another where its points are within this of it
PARALLEL = 0.95      # |cos| of the angle between their normals
NORMAL_KEY = 'mig09_corner_normal'
RAYS = [Vector(d).normalized() for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1),
        (1, 1, 1), (-1, 1, 1), (1, -1, 1), (1, 1, -1), (-1, -1, 1), (-1, 1, -1))]


def inside(tree, p):
    """Most rays from p cross the surface an odd number of times. Two faces lying back to back are crossed
    together, so they don't change the count."""
    odd = 0
    for d in RAYS:
        n, o = 0, p
        for _ in range(64):
            loc = tree.ray_cast(o + d * 1e-5, d, 100.0)[0]
            if loc is None:
                break
            n += 1; o = loc
        odd += n % 2
    return odd > len(RAYS) // 2


def folds(bm, strand):
    tree = BVHTree.FromBMesh(bm)
    trees = {}

    def strand_tree(s):
        if s not in trees:
            vs = [v.co.copy() for v in bm.verts]
            trees[s] = BVHTree.FromPolygons(vs, [[v.index for v in f.verts] for f in bm.faces if strand[f.index] == s])
        return trees[s]

    back = set()
    for f in bm.faces:
        if f.calc_area() < 1e-7:
            continue
        c = f.calc_center_median()
        pts = [c] + [c.lerp(v.co, 0.6) for v in f.verts]
        opp = {}
        for p in pts:
            for loc, nrm, j, d in tree.find_nearest_range(p, NEAR):
                if j == f.index:
                    continue
                g = bm.faces[j]
                k = g.normal.dot(f.normal)
                if k < -PARALLEL:
                    opp[j] = opp.get(j, 0) + 1
        need = len(pts) // 2 + 1
        if any(k >= need for k in opp.values()) and inside(strand_tree(strand[f.index]), c + f.normal * 0.02):
            back.add(f.index)
    return back


def store_normals(me):
    n = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get('vector', n)
    a = me.attributes.new(NORMAL_KEY, 'FLOAT_VECTOR', 'CORNER')
    a.data.foreach_set('vector', n)


def restore_normals(me):
    a = me.attributes[NORMAL_KEY]
    n = np.empty(len(me.loops) * 3, np.float32)
    a.data.foreach_get('vector', n)
    me.attributes.remove(a)
    me.normals_split_custom_set(n.reshape(-1, 3).tolist())
    me.update()


ob = bpy.data.objects['Hair']
me = ob.data
strand = [0] * len(me.polygons)
me.attributes['strand'].data.foreach_get('value', strand)
before = len(me.polygons)
store_normals(me)
bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
back = folds(bm, strand)
print('back-to-back (inward) faces:', sorted(back))
bmesh.ops.delete(bm, geom=[bm.faces[i] for i in back], context='FACES_ONLY')
loose = [e for e in bm.edges if not e.link_faces]
bmesh.ops.delete(bm, geom=loose, context='EDGES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bm.to_mesh(me); bm.free()
restore_normals(me)
print('REPORT Hair faces %d -> %d (%d inward copies deleted)' % (before, len(me.polygons), len(back)))
if not DRY:
    if OUT:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT), copy=True)
    else:
        bpy.ops.wm.save_mainfile()
    print('saved', OUT or bpy.data.filepath)
