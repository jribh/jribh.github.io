"""The rounded edges of the face, hair and sweater: data the site's shader rounds the light with (src/edgeFillet.js).

    export.py calls apply() after brush.apply(); it works in memory, the .blend is left alone.

The model's outward (convex) creases stay exactly where they are: no surface, outline, texture or bone weight changes,
so nothing can fold, open or smear. Every corner of every face learns two things, kept in a vertex colour, 'Fillet':
  RGB  the direction halfway round the nearest convex crease of its own surface (as a normal in glTF's axes, 0..1 for
       -1..1);
  A    how far that crease is (model units; the square root of its share of REACH, so that small distances are fine).
The shader bends the normal toward that direction as the crease comes near, from both sides, so light rolls round the
edge as it would round a fillet of any width it likes.
Inward (concave) creases are left out: rounding them drew dark outlines (migrations/13 and 14). So is the upper lids' rim:
in shade while the eyes are open, it caught the red light as an orange spark in every blink.

Distances run straight across a triangle, so a face that spans two creases (most of a strand's sides) would read as
nought all over: its cross edges are split along the middle, until the distances are right to within TOL near the creases.
"""
import bpy, bmesh, math
import numpy as np
from mathutils import Vector
from curves import triangulate

OBJECTS = ('Face', 'Hair', 'Sweater')
LAYER = 'Fillet'
REACH = 8.0          # model units: the largest distance kept (must match edgeFillet.js)
MIN_ANGLE = 8.0      # degrees between the two sides' normals: gentler creases have no edge to round
NEAR = 0.08          # model units: distances matter up to here (the widest fillet the shader draws, one side)
TOL = {'Face': 0.03, 'Hair': 0.045, 'Sweater': 0.045}          # ... and may be this far out
ROUNDS = 6            # the first QUADS of them on the quads as they are (a strand's side is cut along its middle), then on triangles
QUADS = 3
SHARP_BONES = ('lidUpIn.L', 'lidUpOut.L', 'lidUpIn.R', 'lidUpOut.R')  # creases these hold (by SHARP_WEIGHT or more) stay sharp
SHARP_WEIGHT = 0.5
RIM_ONLY = ('Sweater',)  # of the trim's two lines on each side only the one behind, along the top: lit as a rim light
LIP = 8.0            # ... and none of the collar's lip: above this height the edges that run round it rather than up it (they join the lines)
KEY = 'fillet_corner_normal'


def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def coded(n):
    return 0.5 + 0.5 * n[0], 0.5 + 0.5 * n[2], 0.5 - 0.5 * n[1]


def nearest(P, seg):
    """For points P (n, 3): how far the nearest of the creases is, and the direction round it. Creases about as near as
    the nearest share the say, so halfway between two edges the direction is the surface's own."""
    A, B, NA, NB = seg
    d2 = np.empty((len(P), len(A))); t = np.empty_like(d2)
    AB = B - A; L2 = np.maximum((AB * AB).sum(1), 1e-12)
    for i in range(0, len(P), 2048):
        AP = P[i:i + 2048, None] - A[None]
        k = np.clip((AP * AB[None]).sum(2) / L2, 0, 1); r = AP - k[..., None] * AB[None]
        d2[i:i + 2048] = (r * r).sum(2); t[i:i + 2048] = k
    d = np.sqrt(d2.min(1))
    w = 1 / (d2 + 1e-8) ** 2
    w /= w.max(1, keepdims=True); w[w < 1e-3] = 0
    n = np.einsum('ij,ijk->ik', w, NA[None] * (1 - t[..., None]) + NB[None] * t[..., None]) if len(A) * len(P) < 4e6 else \
        np.stack([(w[i, :, None] * (NA * (1 - t[i, :, None]) + NB * t[i, :, None])).sum(0) for i in range(len(P))])
    return d, unit(n)


def behind(edges):
    """Of the lines these edges make, on each side of the model the one furthest back (+Y)."""
    lip = lambda e: min(v.co.z for v in e.verts) > LIP and abs(e.verts[0].co.z - e.verts[1].co.z) < 0.75 * e.calc_length()
    edges = [e for e in edges if not lip(e)]
    left, lines = set(edges), []
    while left:
        line, stack = [], [left.pop()]
        while stack:
            e = stack.pop(); line.append(e)
            for f in [f for v in e.verts for f in v.link_edges if f in left]:
                left.remove(f); stack.append(f)
        at = sum(((e.verts[0].co + e.verts[1].co) / 2 * e.calc_length() for e in line), Vector()) / sum(e.calc_length() for e in line)
        lines.append((at, line))
    middle = sum(at.x for at, _line in lines) / len(lines)
    pick = [max((q for q in lines if (q[0].x > middle) == right), key=lambda q: q[0].y)[1] for right in (False, True)]
    keep = set(pick[0]) | set(pick[1])
    print('rim: %d lines, kept %d of %d edges' % (len(lines), len(keep), len(edges)))
    return [e for e in edges if e in keep]


def build(ob):
    me = ob.data
    n = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', n)
    me.attributes.new(KEY, 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', n)
    before = (len(me.vertices), sum(len(p.vertices) - 2 for p in me.polygons))
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4], ngon_method='BEAUTY')
    nl = bm.loops.layers.float_vector[KEY]
    uvs = list(bm.loops.layers.uv.values())
    pl = bm.faces.layers.int.new('fillet_patch')
    for q in (bm.verts, bm.edges, bm.faces):
        q.ensure_lookup_table(); q.index_update()

    def sides(e):
        """The normals on either side of an edge, at its first and second vertex: ((a at v0, a at v1), (b ...))"""
        out = []
        for l in e.link_loops:
            a, b = l, l.link_loop_next
            if a.vert is not e.verts[0]:
                a, b = b, a
            out.append((a[nl].normalized(), b[nl].normalized()))
        return out

    held = {g.index for g in ob.vertex_groups if g.name in SHARP_BONES}; dl = bm.verts.layers.deform.active
    sharp = lambda e: held and dl and all(sum(w for g, w in v[dl].items() if g in held) >= SHARP_WEIGHT for v in e.verts)

    # creases: where the normals part. The convex ones are rounded.
    cos_min = math.cos(math.radians(MIN_ANGLE)); crease, convex = set(), []
    for e in bm.edges:
        if len(e.link_faces) != 2:
            crease.add(e); continue
        (a0, a1), (b0, b1) = sides(e)
        if min(a0.dot(b0), a1.dot(b1)) < math.cos(math.radians(2.0)):
            crease.add(e)
            if min(a0.dot(b0), a1.dot(b1)) < cos_min and e.is_convex and not sharp(e):
                convex.append(e)
    if ob.name in RIM_ONLY:
        convex = behind(convex)
    # surfaces: faces joined across everything else
    k = 0
    for f in bm.faces:
        f[pl] = -1
    for f in bm.faces:
        if f[pl] >= 0:
            continue
        f[pl] = k; stack = [f]
        while stack:
            x = stack.pop()
            for e in x.edges:
                if e not in crease:
                    for g in e.link_faces:
                        if g[pl] < 0:
                            g[pl] = k; stack.append(g)
        k += 1
    # the direction round the edge at each crease's ends: halfway between the sides that meet there across convex creases.
    # A side is a normal, not a surface: a crease that ends within a surface has the same one on both sides, and counted
    # once it gave one side's own direction, now this side's, now that one's, so the light hopped along the line.
    at = {}
    for e in convex:
        for v in e.verts:
            at.setdefault(v, []).append(e)
    turn = {}
    for v, es in at.items():
        group = {}
        def root(p):
            while group.setdefault(p, p) != p:
                p = group[p]
            return p
        normal = {}
        side = lambda l: tuple(round(x, 3) for x in (l if l.vert is v else l.link_loop_next)[nl].normalized())
        for e in es:
            ps = [side(l) for l in e.link_loops]
            for q in ps:
                normal.setdefault(q, Vector(q))
            group[root(ps[0])] = root(ps[1])
        total = {}
        for p, m in normal.items():
            r = root(p); total[r] = total[r] + m if r in total else m.copy()
        for e in es:
            m = total[root(side(e.link_loops[0]))]
            turn[e, v] = m.normalized() if m.length > 1e-3 else e.link_faces[0].normal
    segs = {}
    for e in convex:
        for p in {f[pl] for f in e.link_faces}:
            segs.setdefault(p, []).append(e)
    for p, es in segs.items():
        segs[p] = tuple(np.array([q(e) for e in es], float) for q in (
            lambda e: e.verts[0].co, lambda e: e.verts[1].co, lambda e: turn[e, e.verts[0]], lambda e: turn[e, e.verts[1]]))

    # cross edges split until straight interpolation is right near the creases
    S = np.linspace(0, 1, 9)[1:-1]; splits = 0; tol = TOL[ob.name]
    for turn_no in range(ROUNDS):
        if turn_no == QUADS:
            bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='FIXED', ngon_method='BEAUTY')
        todo = {}
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.link_faces[0][pl] == e.link_faces[1][pl] and e not in crease and e.link_faces[0][pl] in segs:
                todo.setdefault(e.link_faces[0][pl], []).append(e)
        cut = []
        for p, es in todo.items():
            A = np.array([e.verts[0].co for e in es]); B = np.array([e.verts[1].co for e in es])
            Q = (A[:, None] * (1 - S[None, :, None]) + B[:, None] * S[None, :, None]).reshape(-1, 3)
            d, _n = nearest(np.concatenate([A, B, Q]), segs[p]); m = len(es)
            da, db, dq = d[:m], d[m:2 * m], d[2 * m:].reshape(m, -1)
            line = da[:, None] * (1 - S) + db[:, None] * S
            err = np.abs(np.minimum(line, NEAR) - np.minimum(dq, NEAR))
            for i in np.flatnonzero(err.max(1) > tol):
                j = int(np.argmax(dq[i] - line[i])) if (dq[i] - line[i]).max() > tol / 2 else int(err[i].argmax())
                cut.append((es[i], float(S[j])))
        if not cut:
            if turn_no < QUADS:
                continue
            break
        touched, new = {}, set()  # (touched in order, so every build cuts alike)
        for e, t in cut:
            a, b = e.verts
            old = {l.face: [{x: c[x].copy() if x is nl else c[x].uv.copy() for x in [nl] + uvs} for c in
                            ((l, l.link_loop_next) if l.vert is a else (l.link_loop_next, l))] for l in e.link_loops}
            co = a.co.lerp(b.co, t)
            _e, v = bmesh.utils.edge_split(e, a, t)
            v.co = co; new.add(v)
            for l in v.link_loops:
                ca, cb = old[l.face]
                l[nl] = ca[nl].lerp(cb[nl], t).normalized()
                for u in uvs:
                    l[u].uv = ca[u].lerp(cb[u], t)
                touched[l.face] = 1
            splits += 1
        rest = []
        for f in touched:
            vs = list(f.verts); ns = [i for i, v in enumerate(vs) if v in new]
            if len(vs) == 6 and len(ns) == 2 and ns[1] - ns[0] == 3:  # a quad cut on two opposite sides: two quads
                bmesh.utils.face_split(f, vs[ns[0]], vs[ns[1]])
            else:
                rest.append(f)
        for f in rest:
            triangulate(bm, f)

    # flaps of no thickness (two faces back to back on the same three points, where a folded face was cut) go
    at = {}
    for f in bm.faces:
        at.setdefault(frozenset(f.verts), []).append(f)
    flaps = [f for fs in at.values() if len(fs) == 2 for f in fs]
    edges = {e for f in flaps for e in f.edges}
    bmesh.ops.delete(bm, geom=flaps, context='FACES_ONLY')
    bmesh.ops.delete(bm, geom=[e for e in edges if e.is_valid and not e.link_faces], context='EDGES')

    # every corner's distance and direction
    for q in (bm.verts, bm.faces):
        q.ensure_lookup_table(); q.index_update()
    col = bm.loops.layers.float_color.new(LAYER)
    faces = {}
    for f in bm.faces:
        faces.setdefault(f[pl], []).append(f)
    for p, fs in faces.items():
        vs = list(dict.fromkeys(v for f in fs for v in f.verts)); ix = {v: i for i, v in enumerate(vs)}
        if p in segs:
            d, dirs = nearest(np.array([v.co for v in vs]), segs[p]); a = np.sqrt(np.clip(d / REACH, 0, 1))
        for f in fs:
            for l in f.loops:
                if p in segs:
                    i = ix[l.vert]; l[col] = (*coded(dirs[i]), a[i])
                else:
                    l[col] = (*coded(l[nl].normalized()), 1.0)
    after = (len(bm.verts), len(bm.faces))
    bm.to_mesh(me); bm.free()
    a = me.attributes[KEY]; n = np.empty(len(me.loops) * 3, np.float32); a.data.foreach_get('vector', n)
    me.attributes.remove(a)
    if 'fillet_patch' in me.attributes:
        me.attributes.remove(me.attributes['fillet_patch'])
    me.normals_split_custom_set(n.reshape(-1, 3).tolist())
    me.color_attributes.active_color = me.color_attributes[LAYER]
    me.update()
    print('fillet %s: %d convex creases on %d surfaces; %d edges split; vertices %d -> %d, triangles %d -> %d' % (
        ob.name, len(convex), len(segs), splits, before[0], after[0], before[1], after[1]))


def apply():
    for name in OBJECTS:
        build(bpy.data.objects[name])
