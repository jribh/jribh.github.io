"""head_v2.blend: narrow bevels on the face's and hair's creases (2026-12-08). Run once; edits the file in place.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/04_bevel.py -- [--dry-run]

Sharp creases render as hairline steps (and shimmer as the head moves); real edges are never perfectly sharp, and a
narrow rounded edge catches the light in a line that runs along it. So every crease, an edge where the shading
breaks and the faces meet at more than ANGLE, gets a one-segment chamfer WIDTH wide:
- The original faces keep their exact normals (so the look doesn't change); the chamfer's corners take the
  normals of the side they sit on, so across it the normal turns smoothly from one face's to the other's: a
  rounded edge's highlight, without the geometry of one.
- Few extra vertices on the site: a crease was already two vertices (one normal each side) in the GLB, and a
  chamfer's two edges are the same two. Triangles grow by two per crease edge.
- UVs, weights and normals carry over; weights are limited to 4 again.
- The face's chamfers get UV area of their own. Many of the hair's don't (the bevel kept their neighbours' UVs):
  they show the colour along their edge, and their highlight comes from the live light in dark mode; in a baked
  theme they take their edge's colour. (Unwrapping the bevelled hair again, or borrowing the neighbours' UVs, was
  tried and failed: the solver gave up on thin strips, and the neighbours had no area to spare.)
"""
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector, kdtree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRY = '--dry-run' in argv
SPEC = {'Face': dict(width=0.08, angle=20), 'Hair': dict(width=0.05, angle=30)}  # width in world units
MAX_INFLUENCES = 4


def corner_normals(me):
    n = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get('vector', n)
    return n.reshape(-1, 3)


def creases(bm, n, angle):
    out = []
    for e in bm.edges:
        if len(e.link_faces) != 2 or e.is_boundary:
            continue
        fa, fb = e.link_faces
        if math.degrees(fa.normal.angle(fb.normal, 0)) <= angle:
            continue
        brk = True
        for v in e.verts:
            la = next(l for l in fa.loops if l.vert == v)
            lb = next(l for l in fb.loops if l.vert == v)
            if math.degrees(math.acos(max(-1.0, min(1.0, float(np.dot(n[la.index], n[lb.index])))))) < angle:
                brk = False
        if brk:
            out.append(e)
    return out


def glb_vertices(me, n):
    """Vertices as the GLB will have them: distinct (position, normal, uv) per corner."""
    uv = np.array([tuple(d.uv) for d in me.uv_layers['UVMap'].data])
    co = np.array([tuple(me.vertices[l.vertex_index].co) for l in me.loops])
    key = np.hstack([np.round(co, 5), np.round(n, 3), np.round(uv, 5)])
    return len({tuple(k) for k in key})


def limit_weights(ob, bones):
    names = {g.index: g.name for g in ob.vertex_groups}
    for v in ob.data.vertices:
        ws = [(g.group, g.weight) for g in v.groups if names[g.group] in bones and g.weight > 0]
        if len(ws) <= MAX_INFLUENCES and abs(sum(w for _, w in ws) - 1) < 1e-4:
            continue
        ws.sort(key=lambda x: -x[1])
        keep = ws[:MAX_INFLUENCES]; s = sum(w for _, w in keep) or 1
        for gi, _ in ws[MAX_INFLUENCES:]:
            ob.vertex_groups[gi].remove([v.index])
        for gi, w in keep:
            ob.vertex_groups[gi].add([v.index], w / s, 'REPLACE')


def bevel(ob, width, angle):
    me = ob.data
    scale = ob.matrix_world.to_scale()[0]
    w = width / scale
    n0 = corner_normals(me)
    tris0 = sum(len(p.vertices) - 2 for p in me.polygons)
    glb0 = glb_vertices(me, n0)
    # The original: per vertex, its corners (normal, face plane), to give the new corners their normals.
    orig_co = [v.co.copy() for v in me.vertices]
    corners_at = {i: [] for i in range(len(me.vertices))}
    for p in me.polygons:
        c = p.center.copy(); fn = p.normal.copy()
        for li in p.loop_indices:
            corners_at[me.loops[li].vertex_index].append((Vector(n0[li]), c, fn))
    kd = kdtree.KDTree(len(orig_co))
    for i, co in enumerate(orig_co):
        kd.insert(co, i)
    kd.balance()

    bm = bmesh.new(); bm.from_mesh(me)
    edges = creases(bm, n0, angle)
    verts = list({v for e in edges for v in e.verts})
    bmesh.ops.bevel(bm, geom=edges + verts, offset=w, offset_type='OFFSET', segments=1, profile=0.5,
                    affect='EDGES', clamp_overlap=True, loop_slide=True, mark_seam=False, mark_sharp=False,
                    harden_normals=False, face_strength_mode='NONE', miter_outer='SHARP', miter_inner='SHARP')
    bm.to_mesh(me); bm.free(); me.update()

    normals = []
    for p in me.polygons:
        fn = p.normal
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            _, src, _ = kd.find(co)
            best, best_key = None, None
            for cn, c, pn in corners_at[src]:
                k = (round(abs((co - c).dot(pn)), 6), -pn.dot(fn))  # on its plane first, then the same facing
                if best_key is None or k < best_key:
                    best, best_key = cn, k
            normals.append(tuple(best))
    me.normals_split_custom_set(normals)
    me.update()
    n1 = corner_normals(me)
    return dict(creases=len(edges), tris='%d -> %d' % (tris0, sum(len(p.vertices) - 2 for p in me.polygons)),
                glb_vertices='%d -> %d' % (glb0, glb_vertices(me, n1)), width_world=width)


for name, spec in SPEC.items():
    ob = bpy.data.objects[name]
    arm = next((m.object for m in ob.modifiers if m.type == 'ARMATURE' and m.object), None)
    rep = bevel(ob, **spec)
    if arm:
        limit_weights(ob, {b.name for b in arm.data.bones})
    unweighted = sum(1 for v in ob.data.vertices if not v.groups)
    print('==', name, rep, 'vertices without weights:', unweighted)

if DRY:
    print('dry run: nothing saved')
else:
    bpy.ops.wm.save_mainfile()
    print('saved', bpy.data.filepath)
