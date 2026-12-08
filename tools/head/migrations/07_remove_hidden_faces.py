"""head_v2.blend: remove faces that can never be seen, and clean the face's defects (2026-12-08).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/07_remove_hidden_faces.py -- [--out PATH] [--frames 24] [--cache JSON] [--dry-run]

Nothing visible changes: no vertex that stays moves by more than 0.001, and every corner keeps its normal and UVs.
- Hair: the strands run through each other and into the head (about 40% of the hair's area). Faces buried inside
  another strand or inside the head at every frame of the Wind (--frames of them) and with the brows both at rest
  and raised are deleted, with a margin. What is left is the surface that can be seen, so a bake no longer has
  to guess at enclosed faces. The hair's stray triangle goes too.
- Face: faces buried inside a hair strand the same way (scalp, temples, ears) are deleted. The centre seam (the
  two mirrored halves, 0.002 apart and never joined) is welded, each centre vertex taking the average of the two
  sides' weights, so a one-sided brow raise moves the seam as one. Edges shared by three faces are made manifold:
  a face that other faces already cover is deleted; otherwise the third sheet is detached along that edge (its
  copies of the two vertices stay where they are, with the same weights). Faces with five or more sides are cut
  into exactly the triangles the glTF export makes of them.
- UVs, painted textures, light-theme bakes and the dark shadow mask are untouched: deleting faces leaves the
  rest of each UV island where it was.
Saves in place unless --out is given (a path next to head_v2.blend, so relative texture paths still resolve).
"""
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import headlib
from themes import wind_frames

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[argv.index('--out') + 1] if '--out' in argv else None
FRAMES = int(argv[argv.index('--frames') + 1]) if '--frames' in argv else 24
DRY = '--dry-run' in argv
CACHE = argv[argv.index('--cache') + 1] if '--cache' in argv else None  # buried faces, to skip the slow part

MARGIN = 0.05        # how deep (scene units) a point must be buried, in every state, for its face to go
MIRROR_X = -0.475    # the face's plane of symmetry (world)
SEAM_DIST = 0.005    # centre-seam vertices closer than this across the plane are welded
COVER_TOL = 0.03     # a fold face counts as covered where another face lies within this
VIEW_RAYS = 96       # directions a buried face is checked for being seen from, every VIEW_EVERY-th state
VIEW_EVERY = 6
NORMAL_KEY = 'mig07_corner_normal'
RAYS = [Vector(d).normalized() for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1),
                                         (1, 1, 1), (-1, -1, 1))]
sc = bpy.context.scene
report = {}


# ---------------------------------------------------------------- burial
def inside(tree, p):
    """Most rays from p cross the surface an odd number of times (robust to open ends)."""
    odd = 0
    for d in RAYS:
        n, o = 0, p
        for _ in range(32):
            loc, _, _, _ = tree.ray_cast(o + d * 1e-4, d, 100.0)
            if loc is None:
                break
            n += 1; o = loc
        odd += n % 2
    return odd >= 6


def depth(tree, p, reach):
    """How far p is inside the closed-ish surface of tree (0 if outside or farther than reach from it)."""
    loc, n, _, d = tree.find_nearest(p, reach)
    if loc is None or (p - loc).dot(n) >= 0:
        return 0.0
    return d if inside(tree, p) else 0.0


def fibonacci(n):
    g = math.pi * (3 - math.sqrt(5))
    out = []
    for i in range(n):
        z = 1 - 2 * (i + 0.5) / n; r = math.sqrt(1 - z * z)
        out.append(Vector((r * math.cos(g * i), r * math.sin(g * i), z)))
    return out


VIEW_DIRS = fibonacci(VIEW_RAYS)


def seen(scene_tree, pts):
    """Some ray from one of the points escapes the whole head in some direction: the face can be seen (through
    an opening, past an open strand end), however buried the volume test says it is."""
    for p in pts:
        for d in VIEW_DIRS:
            if scene_tree.ray_cast(p + d * 2e-3, d, 200.0)[0] is None:
                return True
    return False


def probe_points(co, poly):
    c = sum((co[v] for v in poly), Vector()) / len(poly)
    return [c] + [co[v] + (c - co[v]) * 0.15 for v in poly]


def posed(name):
    ob = bpy.data.objects[name]
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    M = ob.matrix_world
    co = [M @ v.co for v in me.vertices]
    polys = [list(p.vertices) for p in me.polygons]
    ev.to_mesh_clear()
    return co, polys


def states():
    """Every pose the site shows that changes what touches what: the Wind's frames, brows at rest and raised."""
    arm = bpy.data.objects['Face Armature']
    ad = arm.animation_data
    for t in ad.nla_tracks:
        t.mute = True
    keep = ad.action

    def snap(action):
        ad.action = action
        if action:
            sc.frame_set(int(action.frame_range[1]))
        s = {b.name: (b.location.copy(), b.rotation_quaternion.copy(), b.rotation_euler.copy(), b.scale.copy())
             for b in arm.pose.bones}
        ad.action = None
        return s
    poses = [('rest', snap(None)), ('brows', snap(bpy.data.actions['Expr_BrowsUp']))]
    for tag, pose in poses:
        for fr in wind_frames(FRAMES):
            sc.frame_set(fr)
            for b in arm.pose.bones:
                b.location, b.rotation_quaternion, b.rotation_euler, b.scale = pose[b.name]
            bpy.context.view_layer.update()
            yield '%s@%d' % (tag, fr)
    ad.action = keep
    for b in arm.pose.bones:
        b.location, b.rotation_quaternion, b.rotation_euler, b.scale = poses[0][1][b.name]
    sc.frame_set(1)


def buried_faces():
    """Faces of Hair and Face whose corners and centre are buried at least MARGIN deep in every state."""
    hb = bmesh.new(); hb.from_mesh(bpy.data.objects['Hair'].data); hb.faces.ensure_lookup_table()
    strands = [[f.index for f in p] for p in headlib.components(hb)]
    hpolys = [[v.index for v in f.verts] for f in hb.faces]
    sid = np.zeros(len(hpolys), int)
    for i, p in enumerate(strands):
        sid[p] = i
    hb.free()
    fme = bpy.data.objects['Face'].data
    fpolys = [list(p.vertices) for p in fme.polygons]

    # points to test: every vertex and every face centre, per mesh; alive = still buried in all states so far
    def points(polys, nv):
        return {'v': np.ones(nv, bool), 'c': np.ones(len(polys), bool)}
    hair_alive = points(hpolys, len(bpy.data.objects['Hair'].data.vertices))
    face_alive = points(fpolys, len(fme.vertices))
    vstrand = np.full(len(hair_alive['v']), -1)
    for fi, p in enumerate(hpolys):
        vstrand[p] = sid[fi]

    for k, tag in enumerate(states()):
        hco, _ = posed('Hair'); fco, _ = posed('Face')
        trees = []
        for p in strands:
            vs = sorted({v for fi in p for v in hpolys[fi]}); m = {v: k for k, v in enumerate(vs)}
            trees.append(BVHTree.FromPolygons([hco[v] for v in vs], [[m[v] for v in hpolys[fi]] for fi in p]))
        head = BVHTree.FromPolygons(fco, fpolys)

        def hair_depth(p, own):
            best = depth(head, p, 5.0)
            for j, t in enumerate(trees):
                if j != own and best < MARGIN:
                    best = max(best, depth(t, p, 3.0))
            return best

        def face_depth(p):
            best = 0.0
            for t in trees:
                best = max(best, depth(t, p, 3.0))
                if best >= MARGIN:
                    break
            return best

        for v in np.nonzero(hair_alive['v'])[0]:
            if vstrand[v] < 0 or hair_depth(hco[v], vstrand[v]) < MARGIN:
                hair_alive['v'][v] = False
        for fi in np.nonzero(hair_alive['c'])[0]:
            if not all(hair_alive['v'][hpolys[fi]]):
                hair_alive['c'][fi] = False; continue
            c = sum((hco[v] for v in hpolys[fi]), Vector()) / len(hpolys[fi])
            if hair_depth(c, sid[fi]) < MARGIN:
                hair_alive['c'][fi] = False
        for v in np.nonzero(face_alive['v'])[0]:
            if face_depth(fco[v]) < MARGIN:
                face_alive['v'][v] = False
        for fi in np.nonzero(face_alive['c'])[0]:
            if not all(face_alive['v'][fpolys[fi]]):
                face_alive['c'][fi] = False; continue
            c = sum((fco[v] for v in fpolys[fi]), Vector()) / len(fpolys[fi])
            if face_depth(c) < MARGIN:
                face_alive['c'][fi] = False
        if k % VIEW_EVERY == 0:
            allco, allp = [], []
            for n in ('Hair', 'Face', 'Eyes', 'Sweater', 'Sweater_Black'):
                co, polys = posed(n); off = len(allco)
                allco += co; allp += [[v + off for v in p] for p in polys]
            everything = BVHTree.FromPolygons(allco, allp)
            for alive, co, polys in ((hair_alive, hco, hpolys), (face_alive, fco, fpolys)):
                for fi in np.nonzero(alive['c'])[0]:
                    if seen(everything, probe_points(co, polys[fi])):
                        alive['c'][fi] = False
        print('state %-10s hair faces still buried %5d | face faces %4d' % (tag, hair_alive['c'].sum(), face_alive['c'].sum()), flush=True)
    return set(np.nonzero(hair_alive['c'])[0].tolist()), set(np.nonzero(face_alive['c'])[0].tolist())


# ---------------------------------------------------------------- mesh edits
def store_normals(me):
    n = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get('vector', n)
    if NORMAL_KEY in me.attributes:
        me.attributes.remove(me.attributes[NORMAL_KEY])
    a = me.attributes.new(NORMAL_KEY, 'FLOAT_VECTOR', 'CORNER')
    a.data.foreach_set('vector', n)


def restore_normals(me):
    a = me.attributes[NORMAL_KEY]
    n = np.empty(len(me.loops) * 3, np.float32)
    a.data.foreach_get('vector', n)
    me.attributes.remove(a)
    me.normals_split_custom_set(n.reshape(-1, 3).tolist())
    me.update()


def triangulate_like_export(me, bm, rep):
    """Cut n-gons into the triangles Blender (and so the glTF export) already draws them as."""
    if hasattr(me, 'calc_loop_triangles'):
        me.calc_loop_triangles()
    tris = {}
    for lt in me.loop_triangles:
        if me.polygons[lt.polygon_index].loop_total > 4:
            tris.setdefault(lt.polygon_index, []).append(tuple(lt.loops))
    bm.faces.ensure_lookup_table()
    src_faces = {pi: bm.faces[pi] for pi in tris}  # adding faces outdates the lookup table
    old = []
    for pi, ts in tris.items():
        f = src_faces[pi]
        start = me.polygons[pi].loop_start
        by_loop = {start + k: l for k, l in enumerate(f.loops)}
        for t in ts:
            src = [by_loop[li] for li in t]
            nf = bm.faces.new([l.vert for l in src], f)
            for nl, sl in zip(nf.loops, src):
                nl.copy_from(sl)
        old.append(f)
    bmesh.ops.delete(bm, geom=old, context='FACES_ONLY')
    rep['n-gons triangulated'] = len(old)


def delete_faces(bm, faces):
    bmesh.ops.delete(bm, geom=list(faces), context='FACES_ONLY')
    loose_e = [e for e in bm.edges if not e.link_faces]
    bmesh.ops.delete(bm, geom=loose_e, context='EDGES')
    loose_v = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose_v, context='VERTS')


def weld_seam(bm, rep):
    """Join the two halves' centre vertices (boundary vertices facing each other across the plane)."""
    bnd = [v for v in bm.verts if v.is_boundary and abs(v.co.x - MIRROR_X) < SEAM_DIST]
    kd = KDTree(len(bnd))
    for i, v in enumerate(bnd):
        kd.insert(v.co, i)
    kd.balance()
    dl = bm.verts.layers.deform.active
    target, used = {}, set()
    for i, v in enumerate(bnd):
        if v in used or v.co.x > MIRROR_X:
            continue
        for co, j, d in kd.find_range(v.co, SEAM_DIST):
            w = bnd[j]
            if w is v or w in used or w.co.x <= MIRROR_X:
                continue
            if any(w in f.verts for f in v.link_faces):  # already share a face: not the two halves
                continue
            # average the weights, centre the position
            if dl is not None:
                a, b = v[dl], w[dl]
                keys = set(a.keys()) | set(b.keys())
                avg = {k: (a.get(k, 0.0) + b.get(k, 0.0)) / 2 for k in keys}
                for k, val in avg.items():
                    a[k] = val
            v.co = (v.co + w.co) / 2
            target[w] = v; used.update((v, w))
            break
    bmesh.ops.weld_verts(bm, targetmap=target)
    rep['centre seam vertices welded'] = len(target)


def coverage(bm, f, tree):
    vs = [v.co for v in f.verts]
    rng = np.random.default_rng(f.index)
    hit, N = 0, 64
    for _ in range(N):
        k = int(rng.integers(1, len(vs) - 1)); a, b = rng.random(2)
        if a + b > 1:
            a, b = 1 - a, 1 - b
        p = vs[0] + (vs[k] - vs[0]) * a + (vs[k + 1] - vs[0]) * b
        loc, _, _, _ = tree.find_nearest(p, COVER_TOL)
        hit += loc is not None
    return hit / N


def make_manifold(bm, rep):
    """Edges shared by three faces: delete a fold face that others already cover; else detach the odd sheet."""
    removed = 0
    while True:  # one at a time: deleting one fold face can make its neighbours' edges manifold
        bm.verts.index_update(); bm.faces.index_update()
        cos = [v.co.copy() for v in bm.verts]
        polys = [[v.index for v in f.verts] for f in bm.faces]
        pick = None
        for e in (e for e in bm.edges if len(e.link_faces) > 2):
            for f in e.link_faces:
                if f.calc_area() >= 0.02 or (pick and f.calc_area() >= pick.calc_area()):
                    continue
                t = BVHTree.FromPolygons(cos, [p if i != f.index else [p[0]] * 3 for i, p in enumerate(polys)])
                if coverage(bm, f, t) > 0.95:
                    pick = f
        if pick is None:
            break
        delete_faces(bm, [pick]); removed += 1
    rep['covered fold faces deleted'] = removed

    detached = 0
    left = None
    while True:  # detaching one sheet can re-pair a neighbouring edge's faces: passes until none is left
        nm = [e for e in bm.edges if len(e.link_faces) > 2]
        if not nm or (left is not None and len(nm) >= left):
            break
        left = len(nm)
        for e in nm:
            if e.is_valid and len(e.link_faces) > 2:
                detached += detach(bm, e)
    rep['fold sheets detached'] = detached
    rep['edges with 3+ faces left'] = sum(1 for e in bm.edges if len(e.link_faces) > 2)


def detach(bm, e):
    """Keep the two faces on e that continue each other most smoothly (opposite windings, least turn);
    split e off the others. Returns how many faces were split off."""
    fs = list(e.link_faces)

    def direction(f):
        for l in f.loops:
            if l.edge == e:
                return l.vert
    best = None
    for i in range(len(fs)):
        for j in range(i + 1, len(fs)):
            if direction(fs[i]) is not direction(fs[j]):
                ang = fs[i].normal.angle(fs[j].normal, 0.0)
                if best is None or ang < best[0]:
                    best = (ang, fs[i], fs[j])
    if best is None:
        return 0
    _, a, b = best
    # split the edge for every face, then join a and b again
    bmesh.ops.split_edges(bm, edges=[e])
    weld = {}
    for la in a.loops:
        for lb in b.loops:
            if la.vert is not lb.vert and (la.vert.co - lb.vert.co).length < 1e-7:
                weld[lb.vert] = la.vert
    for v in list(weld):
        if v.is_valid:
            bmesh.ops.weld_verts(bm, targetmap={v: weld[v]})
    return len(fs) - 2


def mark_strands(me):
    """Remember each face's strand (a face attribute; the glTF export leaves it out): deleting a strand's
    buried middle splits it into pieces, and tools/head/audit.py counts strands, not pieces."""
    bm = bmesh.new(); bm.from_mesh(me)
    sid = [0] * len(bm.faces)
    for i, part in enumerate(p for p in headlib.components(bm) if len(p) > 1):
        for f in part:
            sid[f.index] = i
    bm.free()
    a = me.attributes.get('strand') or me.attributes.new('strand', 'INT', 'FACE')
    a.data.foreach_set('value', sid)


def edit(name, buried, face_extras=False):
    ob = bpy.data.objects[name]
    me = ob.data
    rep = {'faces before': len(me.polygons), 'verts before': len(me.vertices)}
    store_normals(me)
    if name == 'Hair':
        mark_strands(me)
    bm = bmesh.new(); bm.from_mesh(me)
    tag = bm.faces.layers.int.new('mig07_doomed')  # before taking any face: a new layer invalidates them
    bm.faces.ensure_lookup_table()
    doomed = {bm.faces[i] for i in buried}
    # stray single faces (not the face's backing quad, which is one big quad)
    for part in headlib.components(bm):
        if len(part) == 1 and len(part[0].verts) == 3:
            doomed.add(part[0]); rep['stray triangles'] = rep.get('stray triangles', 0) + 1
    rep['buried faces deleted'] = len(buried)
    # triangulate first, while polygon and loop indices still match the mesh; tag the doomed faces meanwhile
    for f in doomed:
        f[tag] = 1
    triangulate_like_export(me, bm, rep)
    delete_faces(bm, [f for f in bm.faces if f[tag]])
    bm.faces.layers.int.remove(tag)
    if face_extras:
        weld_seam(bm, rep)
        bm.normal_update()
        make_manifold(bm, rep)
    bm.to_mesh(me); bm.free()
    restore_normals(me)
    rep['faces after'] = len(me.polygons); rep['verts after'] = len(me.vertices)
    report[name] = rep


if CACHE and os.path.exists(CACHE):
    with open(CACHE) as f:
        hair_buried, face_buried = (set(x) for x in json.load(f))
    print('buried faces from', CACHE)
else:
    hair_buried, face_buried = buried_faces()
    if CACHE:
        with open(CACHE, 'w') as f:
            json.dump([sorted(hair_buried), sorted(face_buried)], f)
edit('Hair', hair_buried)
edit('Face', face_buried, face_extras=True)
for k, v in report.items():
    print('REPORT', k, v)
if not DRY:
    if OUT:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT), copy=True)
    else:
        bpy.ops.wm.save_mainfile()
    print('saved', OUT or bpy.data.filepath)
