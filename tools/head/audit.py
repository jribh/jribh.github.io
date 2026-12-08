"""Geometry report for the head: where parts cut into each other, and mesh defects. Never saves the .blend.

    blender -b blender_head/head_v2.blend --python tools/head/audit.py [-- --frames 8]

Without --frames it measures the meshes as modelled (unposed). With --frames N it also measures the posed
meshes at N frames across the hair's Wind, which is what the site shows.
"""
import bpy, bmesh, os, sys
from collections import Counter
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import headlib
from themes import wind_frames

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FRAMES = int(args[args.index('--frames') + 1]) if '--frames' in args else 0


def mesh_bm(name, posed):
    ob = bpy.data.objects[name]
    bm = bmesh.new()
    if posed:
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        bm.from_mesh(ev.to_mesh())
        ev.to_mesh_clear()
    else:
        bm.from_mesh(ob.data)
    bm.transform(ob.matrix_world)
    bm.normal_update()
    bm.faces.ensure_lookup_table()
    return bm


def crossings(label, posed):
    hair, face = mesh_bm('Hair', posed), mesh_bm('Face', posed)
    th, tf = BVHTree.FromBMesh(hair), BVHTree.FromBMesh(face)
    me = bpy.data.objects['Hair'].data
    if 'strand' in me.attributes:  # since migrations/07 a strand can be in pieces; the attribute keeps whole strands
        sid = [0] * len(me.polygons)
        me.attributes['strand'].data.foreach_get('value', sid)
        strand = dict(enumerate(sid))
    else:
        strand = {f.index: i for i, part in enumerate(headlib.components(hair)) for f in part}
    inter = [(a, b) for a, b in th.overlap(th) if strand[a] != strand[b]]
    crossed = {a for a, _ in inter}
    area = sum(f.calc_area() for f in hair.faces)
    pairs = {tuple(sorted((strand[a], strand[b]))) for a, b in inter}
    print('REPORT %-10s strand pairs intersecting %3d | hair area on crossing faces %4.1f%% | hair faces into the head %d'
          % (label, len(pairs), 100 * sum(hair.faces[i].calc_area() for i in crossed) / area,
             len({a for a, _ in th.overlap(tf)})))
    hair.free(); face.free()


def defects(name):
    bm = mesh_bm(name, False)
    sides = Counter(len(f.verts) for f in bm.faces)
    thin = sum(1 for f in bm.faces
               if f.calc_area() < 1e-6 or max(e.calc_length() for e in f.edges) ** 2 / f.calc_area() > 40)
    print('REPORT %-5s %d verts, %d faces | %d parts | %d edges with 3+ faces | %d faces with 5+ sides | %d long thin faces'
          % (name, len(bm.verts), len(bm.faces), len(headlib.components(bm)),
             sum(1 for e in bm.edges if len(e.link_faces) > 2), sum(n for s, n in sides.items() if s > 4), thin))
    bm.free()


defects('Face')
defects('Hair')
crossings('modelled', False)
if FRAMES:
    for f in wind_frames(FRAMES):
        bpy.context.scene.frame_set(f)
        crossings('frame %d' % f, True)
