"""The creases of the face, hair and sweater as smooth curves, for the desktop model (its rounded edges draw a line of
light along every one of them: fillet.py, and a line of light shows each straight piece an edge is modelled from).

    export.py calls apply() after brush.apply() and before fillet.apply(); it works in memory, the .blend is left alone.

Creases that run on into each other are followed as one line, from corner to corner (CORNER: a designed corner stays one).
Each line is faired (its points move by FAIR at most, until none stands out from its neighbours), and between its points it
follows a curve through them: edges that bend by more than TOL are cut, and the cuts put on the curve. The faces beside
them are cut to match, and keep their texture, brush direction, bone weights and shading, so the surfaces stay as they
were: only their edges bend. The upper lids are left alone (their shape makes the blink shut), and so are open borders.
"""
import bpy, bmesh, math
import numpy as np

OBJECTS = ('Face', 'Hair', 'Sweater')
CREASE = 2.0         # degrees between the two sides' normals: more is a crease
CORNER = 48.0        # degrees a line may turn at one point; beyond, it is a corner
CROSSING = 32.0      # ... and where three or more creases meet
FAIR = {'Face': 0.035, 'Hair': 0.02, 'Sweater': 0.03}      # model units (the head is about 20 tall)
TOL = {'Face': 0.004, 'Hair': 0.012, 'Sweater': 0.012}     # how far the cut edge may be from its curve
MOST = 6             # pieces an edge is cut into at most
SHARE = 0.3          # a point moves at most this share of the narrowest face beside its crease
STILL = ('lidUpIn.L', 'lidUpOut.L', 'lidUpIn.R', 'lidUpOut.R')
KEY = 'fillet_corner_normal'


def unit(a):
    return a / max(np.linalg.norm(a), 1e-12)


def triangulate(bm, f):
    """Cuts a face with extra points on its sides into the best-shaped triangles (none flat or turned over, if possible;
    Blender's own left some of both where points lie on a line). Returns the triangles."""
    vs = [l.vert for l in f.loops]; n = len(vs)
    if n == 3:
        return [f]
    P = np.array([v.co for v in vs]); N = np.cross(P, np.roll(P, -1, 0)).sum(0); N = unit(N)
    D = ((P[:, None] - P[None]) ** 2).sum(2)
    cost = np.zeros((n, n)); mid = np.zeros((n, n), int)
    for span in range(2, n):
        for i in range(n - span):
            j = i + span; best = np.inf
            for k in range(i + 1, j):
                a = float(np.cross(P[k] - P[i], P[j] - P[i]) @ N)
                m = D[i, k] + D[k, j] + D[i, j]
                c = cost[i, k] + cost[k, j] + (m / a if a > 1e-4 * m else 1e5 + 1e5 * max(-a / max(m, 1e-12), 0))
                if c < best:
                    best, mid[i, j] = c, k
            cost[i, j] = best
    pieces, todo = [f], [(0, n - 1)]
    while todo:
        i, j = todo.pop(); k = mid[i, j]
        for a, b in ((i, k), (k, j)):
            if b - a > 1:
                todo.append((a, b))
                g = next(x for x in pieces if vs[a] in x.verts and vs[b] in x.verts)
                new, _l = bmesh.utils.face_split(g, vs[a], vs[b])
                pieces.append(new)
    return pieces


def lines(bm, crease, still):
    """The creases as lines: [(points, edges, closed)], cut at corners."""
    nxt = {}
    at = {}
    for e in crease:
        for v in e.verts:
            at.setdefault(v, []).append(e)
    for v, es in at.items():
        if v in still:
            continue
        d = {e: (e.other_vert(v).co - v.co).normalized() for e in es}
        pairs = sorted(((180 - math.degrees(d[a].angle(d[b])), i, j) for i, a in enumerate(es) for j, b in enumerate(es) if i < j))
        used = set()
        for turn, i, j in pairs:
            if turn < (CORNER if len(es) == 2 else CROSSING) and i not in used and j not in used:
                nxt[v, es[i]] = es[j]; nxt[v, es[j]] = es[i]; used |= {i, j}
    out, seen = [], set()
    for e in crease:
        if e in seen:
            continue
        a, b = e.verts; walk = []
        for v in (b, a):  # forwards from b, then backwards from a
            run, x, p = [], e, v
            while (y := nxt.get((p, x))) is not None and y is not e and y not in seen:
                seen.add(y); run.append(y); x = y; p = y.other_vert(p)
            walk.append((run, y is e if run or y is not None else False))
            if walk[0][1]:
                break
        closed = walk[0][1]
        back = [] if closed else walk[1][0]
        es = back[::-1] + [e] + walk[0][0]
        seen.add(e)
        p = a
        for x in back:
            p = x.other_vert(p)
        pts = [p]
        for x in es:
            p = x.other_vert(p); pts.append(p)
        if closed:
            pts.pop()
        out.append((pts, es, closed))
    return out, at


def fair(P, free, cap, closed):
    """Each free point toward where its neighbours' curve passes, a little at a time."""
    n = len(P); Q = P.copy()
    if n < 4:
        return Q
    for _ in range(30):
        R = Q.copy()
        for i in range(n):
            if not free[i]:
                continue
            ks = [i + o for o in (-2, -1, 1, 2)]
            if closed:
                if n < 6:
                    continue
            else:
                ks = [k for k in ks if 0 <= k < n]
                if len(ks) < 3:
                    continue
            path = [Q[k % n] for k in sorted(ks + [i])]
            s = np.concatenate([[0], np.cumsum([max(np.linalg.norm(b - a), 1e-9) for a, b in zip(path, path[1:])])])
            me = sorted(ks + [i]).index(i); t = s[me]
            want = sum(path[a] * np.prod([(t - s[b]) / (s[a] - s[b]) for b in range(len(path)) if b not in (a, me)])
                       for a in range(len(path)) if a != me)
            R[i] = Q[i] + 0.3 * (want - Q[i])
            off = R[i] - P[i]; far = np.linalg.norm(off)
            if far > cap[i]:
                R[i] = P[i] + off * (cap[i] / far)
        Q = R
    return Q


def tangents(P, closed):
    n = len(P); segs = n if closed else n - 1
    C = [P[(i + 1) % n] - P[i] for i in range(segs)]; L = [max(np.linalg.norm(c), 1e-9) for c in C]; U = [c / l for c, l in zip(C, L)]
    T = [None] * n
    for i in range(n):
        if not closed and i in (0, n - 1):
            continue
        a, b = (i - 1) % segs, i % segs
        r = max(L[a], L[b]) / min(L[a], L[b])
        round_ = unit(U[a] * L[b] + U[b] * L[a])                 # the tangent of the circle through the three points
        long_ = U[a] if L[a] > L[b] else U[b]                     # beside a long straight run: along it
        k = min(max((r - 2.5) / 3.5, 0), 1)
        T[i] = unit(round_ * (1 - k) + long_ * k)
    if not closed:
        if n == 2:
            return [U[0], U[0]], L
        T[0] = 2 * (T[1] @ U[0]) * U[0] - T[1]
        T[-1] = 2 * (T[-2] @ U[-1]) * U[-1] - T[-2]
    return T, L


def bend(a, b, ta, tb, l, t):
    t = np.asarray(t)[:, None]
    return ((2 * t**3 - 3 * t**2 + 1) * a + (t**3 - 2 * t**2 + t) * l * ta + (-2 * t**3 + 3 * t**2) * b + (t**3 - t**2) * l * tb)


def build(ob):
    me = ob.data; kind = ob.name
    n = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', n)
    me.attributes.new(KEY, 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', n)
    before = (len(me.vertices), sum(len(p.vertices) - 2 for p in me.polygons))
    bm = bmesh.new(); bm.from_mesh(me)
    nl = bm.loops.layers.float_vector[KEY]; uvs = list(bm.loops.layers.uv.values())
    for q in (bm.verts, bm.edges, bm.faces):
        q.ensure_lookup_table(); q.index_update()
    held = {g.index for g in ob.vertex_groups if g.name in STILL}; dl = bm.verts.layers.deform.active
    still = {v for v in bm.verts if held and dl and sum(w for g, w in v[dl].items() if g in held) > 0.02}
    border = {v for e in bm.edges if len(e.link_faces) != 2 for v in e.verts}
    crease = []
    for e in bm.edges:
        if len(e.link_faces) != 2 or all(v in still for v in e.verts):
            continue
        s = []
        for l in e.link_loops:
            a, b = (l, l.link_loop_next) if l.vert is e.verts[0] else (l.link_loop_next, l)
            s.append((a[nl].normalized(), b[nl].normalized()))
        if min(s[0][0].dot(s[1][0]), s[0][1].dot(s[1][1])) < math.cos(math.radians(CREASE)):
            crease.append(e)
    # how narrow the faces beside a crease are: what its points may move by
    room = {}
    for e in crease:
        a, b = e.verts; d = (b.co - a.co).normalized()
        w = min(max(((v.co - a.co) - d * (v.co - a.co).dot(d)).length for v in f.verts) for f in e.link_faces)
        for v in e.verts:
            room[v] = min(room.get(v, 9.0), SHARE * w)
        room[e] = SHARE * w
    found, at = lines(bm, crease, still)

    moved, cuts = {}, []
    for pts, es, closed in found:
        P = np.array([v.co for v in pts])
        free = [len(at[v]) == 2 and v not in border and v not in still for v in pts]
        if not closed:
            free[0] = free[-1] = False
        Q = fair(P, free, [min(FAIR[kind], room[v]) for v in pts], closed)
        for v, q, f in zip(pts, Q, free):
            if f:
                moved[v] = q
    here = lambda v: moved.get(v, np.array(v.co))
    for pts, es, closed in found:
        Q = np.array([here(v) for v in pts]); T, L = tangents(Q, closed); n = len(Q)
        for i, e in enumerate(es):
            j = (i + 1) % n; a, b = Q[i], Q[j]
            line = lambda k: bend(a, b, T[i], T[j], L[i], np.linspace(0, 1, k + 1))
            fine = bend(a, b, T[i], T[j], L[i], np.linspace(0, 1, 25)); chord = a + np.linspace(0, 1, 25)[:, None] * (b - a)
            off = np.linalg.norm(fine - chord, axis=1).max()
            if off < TOL[kind]:
                continue
            k = min(MOST, max(2, math.ceil(math.sqrt(off / TOL[kind]))))
            pull = min(1.0, max(room[e], 1e-6) / off)
            t = np.linspace(0, 1, k + 1)[1:-1]
            cuts.append((e, pts[i], pts[j], t, (a + t[:, None] * (b - a)) * (1 - pull) + line(k)[1:-1] * pull, off * pull))
    far = max((np.linalg.norm(q - np.array(v.co)) for v, q in moved.items()), default=0)
    touched = {}  # (kept in order, so every build cuts alike)
    for e, a, b, t, at_, _off in cuts:
        ends = {}
        for l in e.link_loops:
            m = l.link_loop_next
            ends[l.face] = [([c[nl].copy()] + [c[u].uv.copy() for u in uvs]) for c in ((l, m) if l.vert is a else (m, l))]
        x, p, done = e, a, 0.0
        for tk, co in zip(t, at_):
            _e, v = bmesh.utils.edge_split(x, p, (tk - done) / (1 - done))
            for l in v.link_loops:
                ca, cb = ends[l.face]
                l[nl] = ca[0].lerp(cb[0], tk).normalized()
                for u, ua, ub in zip(uvs, ca[1:], cb[1:]):
                    l[u].uv = ua.lerp(ub, tk)
            moved[v] = co; p, done = v, tk
            x = next(y for y in v.link_edges if y.other_vert(v) is b)
        touched.update(dict.fromkeys(ends))
    for v, q in moved.items():
        v.co = q
    for f in touched:
        triangulate(bm, f)
    # any face turned over? (against the shading it carries)
    turned = [f for f in bm.faces if f.calc_area() > 1e-7 and f.normal_update() is None and f.normal.dot(sum((l[nl] for l in f.loops), f.normal * 0)) < 0]
    after = (len(bm.verts), sum(len(f.verts) - 2 for f in bm.faces))
    bm.to_mesh(me); bm.free()
    at = me.attributes[KEY]; n = np.empty(len(me.loops) * 3, np.float32); at.data.foreach_get('vector', n)
    me.attributes.remove(at)
    me.normals_split_custom_set(n.reshape(-1, 3).tolist())
    me.update()
    print('curves %s: %d creases in %d lines; points faired by %.3f at most; %d edges cut, bent by %.3f at most; %d faces turned over; vertices %d -> %d, triangles %d -> %d' % (
        kind, len(crease), len(found), far, len(cuts), max((c[5] for c in cuts), default=0), len(turned), before[0], after[0], before[1], after[1]))


def apply():
    for name in OBJECTS:
        build(bpy.data.objects[name])
