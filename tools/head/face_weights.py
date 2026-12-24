"""The face rig's bones and the skin each holds (migrations/26 puts them on the head).

Weights are solved over the surface, not painted: a bone holds its core fully, the skull (Chin) holds what stays still,
and between them each vertex takes the smoothest blend through those values (a biharmonic field: no peaks at the cores,
no creases at their edges). The brows and lips are held along their length by three bones that hand over to each other,
so they bend as one piece. u below is the distance from the face's middle; positions are world units, as in Blender.
"""
import bpy, math
import numpy as np
from mathutils import Vector

MID = -0.476
HINGE = (0.0, -3.5, 17.0)  # u, y, z: the jaw's, in front of the ears
KEEP = ('lidUpIn', 'lidUpOut', 'lidLo')  # their weights were made to close the eye (migrations/25) and stay
MAX = 4  # bones a vertex (what the site's model holds)
STIFF = 0.6  # how much the field pulls straight (0: swings past its ends; large: peaks at the cores)
# name: (u, y, z of its head, parent). .S: one each side.
BONES = {
    'glabella': ((0, -10.3, 21.8), 'Chin'),        # between the brows
    'browIn.S': ((0.95, -10.3, 22.2), 'Chin'), 'browMid.S': ((2.1, -10.1, 22.7), 'Chin'), 'browOut.S': ((3.4, -9.2, 22.4), 'Chin'),
    'squint.S': ((2.4, -9.2, 18.6), 'Chin'),       # under the eye
    'cheek.S': ((3.4, -8.7, 17.5), 'Chin'), 'cheekLow.S': ((3.55, -7.9, 15.0), 'Chin'),  # its apple; beside the mouth
    'sneer.S': ((1.6, -10.0, 17.3), 'Chin'),       # beside the nose
    'mouthCorner.S': ((2.05, -9.7, 13.7), 'Chin'),
    'lipUp': ((0, -10.8, 14.1), 'Chin'), 'lipUpSide.S': ((1.05, -10.5, 14.1), 'Chin'),
    'jaw': (HINGE, 'Chin'),
    'lipLow': ((0, -10.7, 13.4), 'jaw'), 'lipLowSide.S': ((1.05, -10.4, 13.5), 'jaw'),
    'chin': ((0, -10.5, 11.8), 'jaw'),
}
GONE = ('nose', 'lip.', 'brow.', 'lid.', 'forehead.', 'temple.', 'jaw.', 'chin.', 'cheek.', 'blink.', 'browLift.', 'jawOpen')  # the old rig's


def sided(names):
    return [n.replace('.S', s) for n in names for s in (('.L', '.R') if n.endswith('.S') else ('',))]


def ss(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def make_bones(face, arm):
    """The old face bones out, the new in. The old groups stay on the mesh until solve() has read them."""
    Mwi = arm.matrix_world.inverted()
    bpy.context.view_layer.objects.active = arm
    for o in bpy.context.view_layer.objects:
        o.select_set(o == arm)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    for b in list(eb):
        if b.name == 'lipUp' or b.name.startswith(GONE):
            eb.remove(b)
    up = (Mwi.to_3x3() @ Vector((0, 0, 1))).normalized()
    for key, (at, parent) in BONES.items():
        for n in sided([key]):
            hd = Vector((MID + at[0] * (-1 if n.endswith('.R') else 1), at[1], at[2]))
            b = eb.new(n)
            b.head = Mwi @ hd; b.tail = Mwi @ (hd + Vector((0, -0.6, 0))); b.align_roll(up)
            b.parent = eb[parent]; b.use_connect = False; b.use_deform = True
    bpy.ops.object.mode_set(mode='OBJECT')
    coll = arm.data.collections.get('Expressions') or arm.data.collections.new('Expressions')
    for n in sided(BONES):
        coll.assign(arm.data.bones[n]); arm.pose.bones[n].rotation_mode = 'QUATERNION'


def laplacian(co, tris, n):
    """Cotangent weights, held to a range (slivers): each vertex's row as {vertex: value}, and its area."""
    rows = [{} for _ in range(n)]; A = np.zeros(n)
    for k in range(3):
        i, j, o = tris[:, k], tris[:, (k + 1) % 3], tris[:, (k + 2) % 3]
        a, b = co[i] - co[o], co[j] - co[o]
        cr = np.linalg.norm(np.cross(a, b), axis=1)
        w = np.clip(0.5 * (a * b).sum(1) / np.maximum(cr, 1e-9), 0.03, 6.0)
        np.add.at(A, i, cr / 6)
        for p, q, x in zip(i.tolist(), j.tolist(), w.tolist()):
            for r, c, v in ((p, q, -x), (q, p, -x), (p, p, x), (q, q, x)): rows[r][c] = rows[r].get(c, 0.0) + v
    return rows, np.maximum(A, 1e-4)


def smoothest(L, A, free, F):
    """Fills F's free rows with the biharmonic field through the others: Q x = 0, Q = L' A^-1 L (and a little of L, which
    keeps the far ends from swinging past). Blender's numpy has no fast dense algebra, so Q is solved in bands: each step
    outward over the mesh only meets the one before and the one after."""
    n = len(L); Q = [{} for _ in range(n)]
    for k, row in enumerate(L):
        for i, a in row.items():
            q = Q[i]
            for j, b in row.items(): q[j] = q.get(j, 0.0) + a * b / A[k]
        for j, b in row.items(): Q[k][j] = Q[k].get(j, 0.0) + STIFF * b
    level = -np.ones(n, int); bands = []
    for s in np.flatnonzero(free):
        if level[s] >= 0: continue
        ring = [s]; level[s] = len(bands)
        while ring:
            bands.append(ring); nxt = []
            for i in ring:
                for j in Q[i]:
                    if free[j] and level[j] < 0: level[j] = len(bands); nxt.append(j)
            ring = nxt
    at = np.empty(n, int)
    for b in bands: at[b] = np.arange(len(b))
    keep = []; prev = None
    for k, b in enumerate(bands):
        D = np.zeros((len(b), len(b))); U = np.zeros((len(b), len(bands[k + 1]) if k + 1 < len(bands) else 0)); R = np.zeros((len(b), F.shape[1]))
        for r, i in enumerate(b):
            for j, v in Q[i].items():
                if not free[j]: R[r] -= v * F[j]
                elif level[j] == k: D[r, at[j]] += v
                elif level[j] == k + 1: U[r, at[j]] += v
        if prev is not None:
            Ub, (X, Y) = prev
            D -= Ub.T @ X; R -= Ub.T @ Y
        sol = np.linalg.solve(D, np.hstack([U, R])); X, Y = sol[:, :U.shape[1]], sol[:, U.shape[1]:]
        keep.append((X, Y)); prev = (U, (X, Y))
    last = None
    for b, (X, Y) in zip(reversed(bands), reversed(keep)):
        last = Y - X @ last if last is not None and X.shape[1] else Y
        F[b] = last
    print('solve: %d bands, widest %d' % (len(bands), max(map(len, bands))))


def cores(co, upper, lower, own, wing, names):
    """The values given: an array (vertex, field), and which vertices are given."""
    n = len(co); F = np.zeros((n, len(names))); given = np.zeros(n, bool)
    col = {k: i for i, k in enumerate(names)}
    x, y, z = co.T; u = np.abs(x - MID); S = np.where(x > MID, 0, 1)

    def give(mask, vals):
        """vals: {field: weight (number or array)}; '.S' goes to the vertex's own side."""
        F[mask] = 0; given[mask] = True
        for k, w in vals.items():
            w = np.broadcast_to(w, (n,))
            if k.endswith('.S'):
                for s, e in enumerate(('.L', '.R')):
                    m = mask & (S == s); F[m, col[k.replace('.S', e)]] += w[m]
            else: F[mask, col[k]] += w[mask]
    front = y < -7.0
    # what stays: the skull behind the face and above it, the nose's ridge and tip, the throat, the eyes' rims
    give((y > -3.2) | (z > 26.3) | (z < 7.0) | ((u > 5.0) & (z > 14.5)) | ((u > 4.75) & (z > 19.5)), {'Chin': 1})
    give(front & (u < 0.75) & (z > 17.0) & (z < 20.3), {'Chin': 1})
    give(front & (u < 0.62) & (z > 15.8) & (z <= 17.0), {'Chin': 1})
    # the nose's wings: what they held fully before; their edges had steps (0 to 0.9 within a tenth of a unit)
    give(wing > 0.85, {'nostril.S': 1})
    lid = np.array([any(k.startswith('lidUp') for k in w) for w in own])
    low = np.array([any(k.startswith('lidLo') for k in w) for w in own])
    give(lid | (front & (z > 19.55) & (z < 20.45) & (u > 1.15) & (u < 3.7)), {'Chin': 1})
    give(low, {'Chin': 0.7, 'squint.S': 0.3})
    # the brows: the plates and the ridge under them, along their length
    foot = np.interp(u, [0.3, 1.1, 2.25, 3.4, 4.36], [21.9, 21.35, 21.75, 21.7, 21.6])
    top = np.interp(u, [0.1, 2.2, 3.43, 4.2], [22.7, 23.8, 23.15, 22.6])
    mid_, out_ = ss(0.75, 2.05, u), ss(2.2, 3.4, u)
    give(front & (u > 0.7) & (u < 3.95) & (z > foot) & (z < top), {'browIn.S': 1 - mid_, 'browMid.S': mid_ - out_, 'browOut.S': out_})
    give(front & (u < 0.2) & (z > 21.3) & (z < 22.75), {'glabella': 1})
    # the cheeks
    ball = lambda at, r: (np.hypot(np.hypot(u - at[0], (y - at[1]) * 0.5), z - at[2]) < r) & (y < -5.5)
    give(front & (z > 18.25) & (z < 18.95) & (u > 1.5) & (u < 3.3), {'squint.S': 1})
    give(ball((3.35, -8.7, 17.45), 0.5), {'cheek.S': 1})
    give(ball((3.55, -7.9, 15.0), 0.75), {'cheekLow.S': 1})
    give(front & (y > -11) & (np.hypot(u - 1.6, z - 17.3) < 0.33), {'sneer.S': 1})
    # the jaw and the chin
    give((y < -6.5) & (z < 11.0) & (z > 10.0) & (u < 3.3), {'jaw': 1})
    give((y < -5.5) & (np.hypot(u - 3.6, z - 11.6) < 0.55), {'jaw': 1})
    give(front & (u < 0.75) & (np.abs(z - 11.75) < 0.4), {'chin': 1})
    # the lips: along the mouth's line from corner to corner, up and down from it as far as the red goes
    N = len(upper); arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(co[upper], axis=0), axis=1))]); arc /= arc[-1]
    for row, up in ((upper, True), (lower, False)):
        side, mid = ('lipUpSide.S', 'lipUp') if up else ('lipLowSide.S', 'lipLow')
        pts = co[row]; order = np.argsort(pts[:, 0])
        line = np.interp(x, pts[order, 0], pts[order, 2])
        d = np.linalg.norm(co[:, None] - pts[None], axis=2); k = d.argmin(1); d = d.min(1)
        t = 1 - np.abs(2 * arc[k] - 1)  # 0 at a corner, 1 in the middle
        reach = (0.66 if up else 0.74) * np.sin(np.pi * t / 2) ** 0.8 + 0.03
        m = front & (u < 2.2) & (d < reach) & ((z > line + 0.01) if up else (z < line - 0.01))
        m[row] = True; m[[i for i in (lower if up else upper) if i not in row]] = False
        c, h = np.clip(1 - t / 0.55, 0, 1) ** 1.25, ss(0.5, 1.0, t)
        give(m, {'mouthCorner.S': c, side: 1 - c - h, mid: h})
    return F, given


def solve(face, arm, rows):
    """rows: the mouth's vertices, from the upper lip's edge in over its roof, back and floor to the lower lip's edge."""
    me = face.data; M = np.array(face.matrix_world)
    n = len(me.vertices)
    co = np.empty(n * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    gname = {g.index: g.name for g in face.vertex_groups}
    deform = {b.name for b in arm.data.bones if b.use_deform}
    was = [{gname[g.group]: g.weight for g in v.groups if g.weight > 1e-5} for v in me.vertices]
    old = lambda k: k in deform or k == 'lipUp' or k.startswith(GONE)
    was = [{k: w for k, w in d.items() if old(k)} for d in was]
    was = [{k: w / s for k, w in d.items()} if (s := sum(d.values())) else {'Chin': 1.0} for d in was]
    kept = [{k: w for k, w in d.items() if k == 'Neck' or k.startswith(KEEP)} for d in was]

    wing = np.array([d.get('nostril.L', 0) + d.get('nostril.R', 0) for d in was])
    names = ['Chin', 'nostril.L', 'nostril.R'] + sided(BONES); col = {k: i for i, k in enumerate(names)}
    upper, lower = rows[0], rows[-1]
    hidden = np.zeros(n, bool)
    for r in rows[1:-1]: hidden[r[1:-1]] = True
    F, given = cores(co, upper, lower, kept, wing, names)
    me.calc_loop_triangles()
    tri = np.array([t.vertices for t in me.loop_triangles]); tri = tri[~hidden[tri].any(1)]
    area = {i for t in tri for i in t}
    loose = np.array([i not in area for i in range(n)])
    F[loose] = 0; F[loose, 0] = 1; given |= loose
    # Pieces that aren't joined to the face (the flat panel behind the eyes, a few under the hair) are the skull's.
    piece = np.arange(n); e = np.array([x.vertices[:] for x in me.edges])
    while True:
        low = np.minimum(piece[e[:, 0]], piece[e[:, 1]]); was_ = piece.copy()
        np.minimum.at(piece, e[:, 0], low); np.minimum.at(piece, e[:, 1], low)
        if (piece == was_).all(): break
    apart = piece != np.bincount(piece).argmax()
    F[apart] = 0; F[apart, 0] = 1; given |= apart
    # Only the free vertices and two rings of given ones matter.
    near = ~given
    for _ in range(2):
        t = tri[near[tri].any(1)]; near[t.ravel()] = True
    ids = np.flatnonzero(near); at = -np.ones(n, int); at[ids] = np.arange(len(ids))
    t = tri[near[tri].all(1)]
    L, A = laplacian(co[ids], at[t], len(ids))
    f = ~given[ids]; G = F[ids]
    smoothest(L, A, f, G)
    print('weights: %d free, %d given; overshoot %.3f .. %.3f' % (f.sum(), given.sum(), G.min(), G.max()))
    F[ids] = G
    F = np.clip(F, 0, None); F[F < 0.004] = 0; F /= F.sum(1, keepdims=True)
    # the mouth's inside: its first row goes with the lip, then more and more with the skull above and the jaw below
    up, lo = F[upper], F[lower]; skull, jaw = np.eye(len(names))[0], np.eye(len(names))[col['jaw']]
    for r, w in ((1, up), (5, lo), (2, 0.45 * up + 0.55 * skull), (4, 0.45 * lo + 0.55 * jaw), (3, np.broadcast_to(0.5 * skull + 0.5 * jaw, up.shape))):
        F[rows[r][1:-1]] = w[1:-1]

    for g in list(face.vertex_groups):  # the old bones' groups
        if old(g.name) and g.name != 'Neck' and not g.name.startswith(KEEP): face.vertex_groups.remove(g)
    G = {k: face.vertex_groups.get(k) or face.vertex_groups.new(name=k) for k in names}
    for i in range(n):
        own = kept[i]; room = MAX - len(own); share = 1 - sum(own.values())
        w = F[i].copy()
        order = np.argsort(-w)
        if room < len(names) and w[order[room]] > 0: w = np.clip(w - w[order[room]], 0, None)  # (the least kept fades out as another takes over: no step)
        if share < 1e-3 or w.sum() <= 0: continue
        w *= share / w.sum()
        for k in np.flatnonzero(w > 1e-4): G[names[k]].add([i], float(w[k]), 'REPLACE')
    most = max(sum(1 for g in v.groups if face.vertex_groups[g.group].name in deform and g.weight > 1e-5) for v in me.vertices)
    print('bones a vertex: at most', most)
