"""The brush UVs of the face, the hair and the sweater: a second UV layer ('Brush'), which the site's brushed metal reads in place
of each mesh's own UVs, so its streaks follow each surface rather than one direction across the whole mesh.

    blender -b blender_head/head_v2.blend --python tools/head/brush.py   (writes the layers and saves, to look at them)

export.py makes the layers afresh on every build, so they always match the geometry; nothing else needs them.
Streaks run along U (lines of constant V), in units of the model (rescaled into the texture's 0-1 square, see the
end). UVs are set at the vertices and run straight across each triangle, so a layout must be smooth at the scale of
the triangles, or its streaks zigzag from one to the next (as a distance computed at each vertex did).
On the face, each surface (faces joined across smooth edges, so its border is creases, where the vertices are split
anyway) is laid out on its own; on the hair, each UV island (a strip of a strand, cut at its creases):
- A strip (one border, long for its area: length squared over area above STRIP; and narrow: mean width at most
  STRIP_WIDTH, HAIR_STRIP_WIDTH on the hair) runs along its length. Its two ends are the two points of its border
  farthest apart over the surface; the border between them is its two long sides.
  On the face, the streaks follow the strip's flow: the direction of its two long sides held along them (each
  smoothed a little), blended across the strip as a harmonic field, so a strip that curves (the muscles beside the
  lips, the bands under the eyes) streaks along its curve and one whose sides draw apart fans out between them. The
  caps round its ends are left free, so the streaks don't turn to follow them. A strip with corners may run another
  way: of every pair of runs of its border between corners (each pair longer than what is left, the caps), the one
  whose flow bends least is taken, so a wedge runs from its point and fans out (the cheekbone's lower facet). U and V
  are solved on the mesh itself (flow_field): the values at the vertices whose gradients, triangle by triangle, best
  match the flow. A straight strip that runs upright (the nose's sides) takes the upright layout (below) instead, so
  its streaks run on into its neighbours'.
  On the hair, the same flow layout, with each long side drawn a little toward one streak (HAIR_HOLD), so the
  streaks follow the strand and bend with it, straight from one triangle to the next. (V harmonic across the strip,
  0 on one side and 1 on the other, kept them inside the edges but kinked them at every diagonal: wavy streaks on the
  wide front strands. It is still the fallback.)
- A small flat facet with two long, nearly parallel edges (EDGE_PAIR: the brow plates' long faces) runs along them,
  blended from one to the other. (As a strip, the long lower face of a plate took the flow of two other runs of its
  border, and its streaks crossed its long edges at 15 degrees.)
- A ring (two borders: the band round the chin) runs round: V is harmonic from the inner border to the outer.
- A small facet longer than it is wide (AXIS, AXIS_AREA: the brow plates' faces), flat or, lying sideways, gently
  curved (AXIS_BULGE: the lower lip's), runs straight along its long axis.
- Anything else on the face (the forehead, the nose, broad planes) streaks upright: U is height and V the angle round
  the head times the surface's distance from its axis. Where that spaces the streaks unevenly (UNEVEN: the axis runs
  through the front of the neck, so they fanned out from a point and the neck looked smooth), they run up the
  surface instead, evenly spaced, along its edges that run upward (edge_flow), or straight up it. Anything else
  on the hair keeps its own UVs (whose U already runs along the strand), scaled to model units.
V is scaled so that its streaks keep one spacing on average over each surface. The texture tiles, so the surfaces'
layouts may overlap: each is moved by a random offset, which also sets neighbouring surfaces' streaks apart.
The sweater is brushed a flat panel at a time (sweater()): straight streaks along each panel's edge that runs most
nearly down, so they come down the collar and run out along the shoulders.
"""
import bpy, bmesh, math, heapq, random
import numpy as np
from mathutils import Vector

LAYER = 'Brush'
UNITS = 80.0       # model units across the layer's 0-1 square (main.js BRUSH_UV_UNITS)
STRIP = 5.0        # length squared over area above which a surface is a strip
STRIP_WIDTH = 1.3  # and its mean width (area over length, model units) at most this
HAIR_STRIP_WIDTH = 4.0  # the same for the hair's strips
AXIS = 1.6         # a flat surface this many times longer than wide (spread along its axes) streaks along its length
AXIS_AREA = 4.0    # if no larger than this (model units squared)
AXIS_BULGE = 0.25  # and flat (bulging less than 0.1 of its size), or bulging less than this and lying sideways
EDGE_PAIR = 12.0   # degrees: a small flat facet whose two longest straight edges run this close to parallel streaks along them
EDGE_PAIR_LONG = 0.5  # if the shorter of the two is at least this share of the longer
EDGE_STRAIGHT = 15.0  # degrees: an edge is straight while its steps keep within this of its direction
MAX_SOLVE = 1500   # vertices: a larger surface is laid out upright (no harmonic solve)
CAP = 0.5          # border points within this many strip widths of an end are free (not on either side)
MIRROR_X = -0.48   # the face's middle; the head's upright axis passes through it


def uv_islands(bm, uvl):
    """Faces joined across edges whose two sides share UVs (the hair's strips, cut at its creases)."""
    def at(f, v):
        return next(l for l in f.loops if l.vert is v)
    seen, out = set(), []
    for f in bm.faces:
        if f in seen:
            continue
        comp, stack = [], [f]; seen.add(f)
        while stack:
            x = stack.pop(); comp.append(x)
            for e in x.edges:
                for g in e.link_faces:
                    if g in seen or g is x:
                        continue
                    if all((at(x, v)[uvl].uv - at(g, v)[uvl].uv).length < 1e-6 for v in e.verts):
                        seen.add(g); stack.append(g)
        out.append(comp)
    return out


def smooth_line(pts, width, step=0.05):
    """The polyline through pts, resampled every step, smoothed over about the strip's width (ends held; a bend
    much tighter than the strip is wide folds the streaks inside it) and run on past each end by 3 widths along its
    end direction."""
    passes = int(min(3000, 2 * (width / step) ** 2))
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    if s[-1] < 1e-9:
        return pts
    t = np.linspace(0, s[-1], max(3, int(s[-1] / step) + 1))
    q = np.stack([np.interp(t, s, pts[:, k]) for k in range(3)], 1)
    for _ in range(passes):
        q[1:-1] = 0.25 * q[:-2] + 0.5 * q[1:-1] + 0.25 * q[2:]
    k = min(len(q) - 1, max(1, int(width / step)))
    d0 = q[0] - q[k]; d1 = q[-1] - q[-1 - k]
    d0 /= max(np.linalg.norm(d0), 1e-12); d1 /= max(np.linalg.norm(d1), 1e-12)
    return np.concatenate([[q[0] + 3 * width * d0], q, [q[-1] + 3 * width * d1]])


def regions(bm):
    seen, out = set(), []
    for f in bm.faces:
        if f in seen:
            continue
        comp, stack = [], [f]; seen.add(f)
        while stack:
            x = stack.pop(); comp.append(x)
            for e in x.edges:
                if e.smooth and e.is_manifold:
                    for g in e.link_faces:
                        if g not in seen:
                            seen.add(g); stack.append(g)
        out.append(comp)
    return out


def dijkstra(adj, src):
    d = {s: 0.0 for s in src}
    h = [(0.0, i) for i in src]
    while h:
        dv, v = heapq.heappop(h)
        if dv > d.get(v, 1e30):
            continue
        for w, l in adj[v]:
            nd = dv + l
            if nd < d.get(w, 1e30):
                d[w] = nd; heapq.heappush(h, (nd, w))
    return d


def border(faces):
    fs = set(faces)
    edges = [e for f in faces for e in f.edges if sum(1 for g in e.link_faces if g in fs) == 1]
    edges = list(dict.fromkeys(edges))
    at = {}
    for e in edges:
        for v in e.verts:
            at.setdefault(v, []).append(e)
    if any(len(x) != 2 for x in at.values()):
        return None  # pinched: not simple loops
    loops, used = [], set()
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


def laplacian(n, tris, P):
    """The mesh's Laplacian, with mean-value weights: always positive, and steady on the long thin triangles that fan
    out across many of the face's surfaces (cotangent weights zigzagged there)."""
    W = np.zeros((n, n))
    for a, b, c in tris:
        for i, j, k in ((a, b, c), (b, c, a), (c, a, b)):
            # at corner i: the angle between edges to j and k; tan(angle/2) feeds both edges' weights
            u, v = P[j] - P[i], P[k] - P[i]
            lu, lv = np.linalg.norm(u), np.linalg.norm(v)
            if lu < 1e-9 or lv < 1e-9:
                continue
            ang = math.acos(max(-1.0, min(1.0, float(np.dot(u, v)) / (lu * lv))))
            t = math.tan(ang / 2)
            W[i, j] += t / lu; W[i, k] += t / lv
    return np.diag(W.sum(1)) - W


def harmonic(verts, tris, P, fixed, L=None):
    """Values at verts (numbers or vectors), harmonic (laplacian()) with fixed: {index: value} held."""
    n = len(verts)
    if L is None:
        L = laplacian(n, tris, P)
    free = [i for i in range(n) if i not in fixed]
    x = np.zeros((n,) + np.shape(next(iter(fixed.values()))))  # (values may be vectors: each part solved alike)
    for i, val in fixed.items():
        x[i] = val
    if free:
        fi = np.array(free); ki = np.array(list(fixed))
        A = L[np.ix_(fi, fi)] + 1e-9 * np.eye(len(fi))
        rhs = -L[np.ix_(fi, ki)] @ x[ki]
        x[fi] = np.linalg.solve(A, rhs)
    return x


def mean_gradient(tris, P, f):
    tot, area = 0.0, 0.0
    for a, b, c in tris:
        n = np.cross(P[b] - P[a], P[c] - P[a])
        A2 = np.linalg.norm(n)
        if A2 < 1e-12:
            continue
        n /= A2
        g = (f[a] * np.cross(n, P[c] - P[b]) + f[b] * np.cross(n, P[a] - P[c]) + f[c] * np.cross(n, P[b] - P[a])) / A2
        tot += np.linalg.norm(g) * A2 / 2; area += A2 / 2
    return tot / max(area, 1e-12)


# The face's strips, along their flow (flow_field):
FLOW_SMOOTH = 0.5   # the sides are smoothed over this many strip widths (their steps between vertices)
FLOW_CAP = 1.0     # strip widths round each end left free in the flow (the cap turns across the strip)
CORNER = 45.0      # degrees: a border turning more than this is a corner (where a strip's side may end)
CORNER_SPAN = 0.5  # strip widths either side over which a turn is measured
FLOW_ALIGN = 20.0  # in the flow layout, how much more a streak turned off the flow costs than uneven spacing
HAIR_HOLD = 1.0    # a hair strip's sides drawn toward one streak each (flow_field's hold, per strip width): more
                   # keeps streaks off the edges but bends them between triangles again (4: kinks up a third)


def side_vectors(P, sides, width):
    """{vertex: unit direction} along each side (a run of border vertices, all running the same way: from one end
    to the other), each smoothed over FLOW_SMOOTH strip widths. A vertex on both (a wedge's point) takes their mean."""
    vec = {}
    for sd in sides:
        if len(sd) < 2 or np.linalg.norm(P[sd[-1]] - P[sd[0]]) < 1e-9:
            continue
        line = smooth_line(P[sd], FLOW_SMOOTH * width)
        seg = line[1:] - line[:-1]; mid = 0.5 * (line[1:] + line[:-1])
        for i in sd:
            t = seg[int(((mid - P[i]) ** 2).sum(1).argmin())]
            vec[i] = vec.get(i, 0) + t / max(np.linalg.norm(t), 1e-12)
    return {i: t / max(np.linalg.norm(t), 1e-12) for i, t in vec.items()}


def corners(P, lp, width):
    """Positions in the border loop lp where it turns more than CORNER degrees (measured over CORNER_SPAN strip
    widths either side, so a ragged edge has none), one per turn."""
    m = len(lp)
    Q = P[lp]
    seg = np.linalg.norm(np.roll(Q, -1, 0) - Q, axis=1)
    span = CORNER_SPAN * width
    turn = np.zeros(m)
    for k in range(m):
        b, d = k, 0.0
        while d < span and (k - b) < m - 1:
            b -= 1; d += seg[b % m]
        f, d = k, 0.0
        while d < span and (f - k) < m - 1:
            d += seg[f % m]; f += 1
        u, v = Q[k] - Q[b % m], Q[f % m] - Q[k]
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        if lu > 1e-9 and lv > 1e-9:
            turn[k] = math.degrees(math.acos(max(-1.0, min(1.0, float(u @ v) / (lu * lv)))))
    out = []
    for k in np.argsort(-turn):
        if turn[k] < CORNER:
            break
        if all(min(abs(k - c), m - abs(k - c)) > 2 and not near_arc(seg, k, c, span) for c in out):
            out.append(int(k))
    return sorted(out), seg


def near_arc(seg, a, b, span):
    """Whether positions a and b of a loop (seg: its steps' lengths) are less than span apart along it."""
    m = len(seg)
    lo, hi = min(a, b), max(a, b)
    return min(seg[lo:hi].sum(), seg.sum() - seg[lo:hi].sum()) < span


def flow_choices(P, lp, width):
    """The ways a strip with corners can run: two caps (a corner, or a run of the border between two corners) and the
    two sides between them, together at least 1.5 times as long as the caps. Yields (side 1, side 2) as vertex runs
    from one cap to the other."""
    cs, seg = corners(P, lp, width)
    m, k = len(lp), len(cs)
    if k < 3 or k > 6:
        return
    done = set()
    arc = lambda a, b: seg[np.arange(a, a + (b - a) % m) % m].sum()  # from position a to b, forwards
    run = lambda a, b: [lp[t % m] for t in range(a, a + (b - a) % m + 1)]
    for a0 in range(k):
        for na in range(k):
            for s1 in range(1, k):
                for nb in range(k):
                    a1, b0, b1 = a0 + na, a0 + na + s1, a0 + na + s1 + nb
                    if b1 >= a0 + k:  # side 2 needs at least one step
                        continue
                    A0, A1, B0, B1 = (cs[t % k] for t in (a0, a1, b0, b1))
                    key = frozenset(((A0, A1), (B0, B1)))
                    if key in done:
                        continue
                    done.add(key)
                    caps = arc(A0, A1) + arc(B0, B1)
                    if arc(A1, B0) + arc(B1, A0) < 1.5 * caps:
                        continue
                    yield run(A1, B0), run(B1, A0)[::-1]


def flow_energy(L, vec, n):
    """How much a flow (unit vectors per vertex, harmonic from vec) bends: sum over the mesh's edges of the squared
    change of direction, weighted as the Laplacian weighs them."""
    d = vec / np.maximum(np.linalg.norm(vec, axis=1, keepdims=True), 1e-9)
    W = -L.copy(); np.fill_diagonal(W, 0)
    i, j = np.nonzero(np.triu(W))
    return float((W[i, j] * ((d[i] - d[j]) ** 2).sum(1)).sum())


def flow_tangents(verts, tris, P, lp, side_a, side_b, width, free):
    """The flow of a strip, per vertex: on its two long sides, their direction, and inside, the harmonic blend of
    those (a smooth field that bends only as the sides do). The sides are side_a and side_b (between the two points
    farthest apart, leaving the caps round them free: free(i)), or, for a strip with corners (a wedge), whichever
    two runs of its border between corners make the flow bend least: so a wedge fans out from its point."""
    n = len(verts)
    L = laplacian(n, tris, P)
    held = [[i for i in side_a if not free(i)], [i for i in side_b[::-1] if not free(i)]]
    if len(side_vectors(P, held, width)) < 3:
        held = [side_a, side_b[::-1]]  # a strip too small to leave its caps free
    best = None
    for sides in [held] + [list(o) for o in flow_choices(P, lp, width)]:
        vec = side_vectors(P, sides, width)
        if len(vec) < 3:
            continue
        f = harmonic(verts, tris, P, vec, L)
        e = flow_energy(L, f, n)
        if best is None or e < best[0] - 1e-9:
            best = (e, f)
    return None if best is None else best[1]


def edge_pair(P, lp):
    """The two longest straight runs of a facet's border (lp), as vertex runs pointing the same way, if they run nearly
    parallel and are both long (EDGE_PAIR, EDGE_PAIR_LONG); else None."""
    m = len(lp)
    step = [P[lp[(i + 1) % m]] - P[lp[i]] for i in range(m)]
    unit = [s / max(np.linalg.norm(s), 1e-12) for s in step]
    cs = math.cos(math.radians(EDGE_STRAIGHT))
    first = next((i for i in range(m) if float(unit[i - 1] @ unit[i]) < cs), None)  # (start at a corner)
    if first is None:
        return None
    runs, cur = [], [lp[first]]
    way = np.zeros(3)
    for k in range(m):
        i = (first + k) % m
        if len(cur) > 1 and float(unit[i] @ way) < cs * np.linalg.norm(way):
            runs.append(cur); cur = [lp[i]]; way = np.zeros(3)
        cur.append(lp[(i + 1) % m]); way = way + step[i]
    runs.append(cur)
    if len(runs) < 3:
        return None
    ends = lambda r: P[r[-1]] - P[r[0]]
    a, b = sorted(runs, key=lambda r: -np.linalg.norm(ends(r)))[:2]
    la, lb = np.linalg.norm(ends(a)), np.linalg.norm(ends(b))
    c = float(ends(a) @ ends(b)) / max(la * lb, 1e-12)
    if lb < EDGE_PAIR_LONG * la or abs(c) < math.cos(math.radians(EDGE_PAIR)):
        return None
    return a, (b if c > 0 else b[::-1])


def main_edge(P, side_a, side_b, width):
    """The direction at x of a strip's main edge (its longer side, smoothed over its width), at the edge's nearest
    point: what decides whether the strip runs upright."""
    arc = lambda sd: sum(np.linalg.norm(P[sd[i + 1]] - P[sd[i]]) for i in range(len(sd) - 1))
    edge = smooth_line(P[side_a if arc(side_a) >= arc(side_b) else side_b], width)
    seg, mid = edge[1:] - edge[:-1], 0.5 * (edge[1:] + edge[:-1])
    return lambda x: seg[int(((mid - x) ** 2).sum(1).argmin())]


def straight(P, side_a, side_b, width):
    """Whether a strip's long sides each keep one direction (smoothed over STRAIGHT_SMOOTH widths, within STRAIGHT degrees of
    their mean everywhere): a strip that curves (the muscles beside the lips) is not, a wedge (the nose's bridge) is."""
    for sd in (side_a, side_b):
        l = smooth_line(P[sd], STRAIGHT_SMOOTH * width)[1:-1]  # (not its run-on past the ends)
        seg = l[1:] - l[:-1]; ls = np.linalg.norm(seg, axis=1)
        s_ = np.concatenate([[0], np.cumsum(ls)])[:-1]
        keep = (s_ > END * width) & (s_ < s_[-1] + ls[-1] - END * width)  # nor round the ends' corners
        seg, ls = seg[keep], ls[keep]
        if not (ls > 1e-9).any():
            return False
        t = seg[ls > 1e-9] / ls[ls > 1e-9, None]
        m = seg.sum(0); m /= max(np.linalg.norm(m), 1e-12)
        if float((t @ m).min()) < math.cos(math.radians(STRAIGHT)):
            return False
    return True


def flow_field(P, tris, flow, sides=(), hold=0.0):
    """U and V for a strip whose streaks should run along flow (a vector per vertex): the values at the vertices whose gradients,
    triangle by triangle (as the GPU interpolates them), best match it: V's gradient across the flow and U's along
    it, a streak turned off the flow costing FLOW_ALIGN times more than uneven spacing. Solved on the mesh itself,
    so its streaks bend with the flow and can't zigzag from one triangle to the next. With sides (runs of vertices)
    and hold, each side is also drawn toward one streak (V's change along it costs hold per unit of length, against
    the flow's cost per unit of area), so streaks don't run out across a strip's edges. Returns u, v (V's gradient
    averages 1: model units), or None."""
    n = len(P)
    KU = np.zeros((n, n)); KV = np.zeros((n, n)); bu = np.zeros(n); bv = np.zeros(n)
    wsum = 0.0
    for a, b, c in tris:
        nr = np.cross(P[b] - P[a], P[c] - P[a]); A2 = np.linalg.norm(nr)
        if A2 < 1e-10:
            continue
        nr /= A2
        d = flow[a] + flow[b] + flow[c]; d = d - nr * np.dot(d, nr); ld = np.linalg.norm(d)
        if ld < 1e-9:
            continue
        d /= ld; m = np.cross(nr, d)
        G = np.stack([np.cross(nr, P[c] - P[b]), np.cross(nr, P[a] - P[c]), np.cross(nr, P[b] - P[a])], 1) / A2
        gd, gm = d @ G, m @ G  # the gradient's part along the flow and across it, per vertex value
        w = A2 / 2; wsum += w; ix = [a, b, c]
        KV[np.ix_(ix, ix)] += w * (FLOW_ALIGN * np.outer(gd, gd) + np.outer(gm, gm)); bv[ix] += w * gm
        KU[np.ix_(ix, ix)] += w * (FLOW_ALIGN * np.outer(gm, gm) + np.outer(gd, gd)); bu[ix] += w * gd
    if wsum <= 0:
        return None
    for sd in sides:
        for a, b in zip(sd[:-1], sd[1:]):
            ln = float(np.linalg.norm(P[b] - P[a]))
            if ln < 1e-9:
                continue
            w = hold / ln  # (v_a - v_b)^2 / ln^2, over the edge's length
            KV[a, a] += w; KV[b, b] += w; KV[a, b] -= w; KV[b, a] -= w
    out = []
    for K, bb in ((KU, bu), (KV, bv)):
        K = K + 1e-9 * wsum * np.eye(n); K[0, :] = 0; K[0, 0] = 1; bb = bb.copy(); bb[0] = 0  # one value held
        out.append(np.linalg.solve(K, bb))
    u, v = out
    g = mean_gradient(tris, P, v); gu = mean_gradient(tris, P, u)
    if g < 1e-6 or gu < 1e-6:
        return None
    return u / gu, v / g


STRAIGHT = 12.0      # degrees: a strip whose sides turn less than this is straight
STRAIGHT_SMOOTH = 2.5  # strip widths the sides are smoothed over for that
END = 1.5            # strip widths at each end of a side that the test leaves out (they turn round the end)
UPRIGHT_ANGLE = 20.0  # degrees: a strip that runs this close to upright takes the upright layout
KINDS = ('upright', 'strip', 'ring', 'axis', 'own', 'flow', 'up-flow', 'edges')  # (for debug)


def flat_bulge(P, faces, M, area):
    """How far a surface bulges from its own plane, as a share of its size."""
    nrm = sum((np.array(tuple(f.normal)) * f.calc_area() for f in faces), np.zeros(3))
    nrm = np.array(M.to_3x3().inverted().transposed() @ Vector(nrm)); nrm /= max(np.linalg.norm(nrm), 1e-12)
    return float(np.abs((P - P.mean(0)) @ nrm).max()) / float(np.sqrt(max(area, 1e-12)))


def lay_out(faces, M, tris_of, axis, hair=False, uvl=None):
    """Per corner (u, v) for one surface, and its kind."""
    verts = list(dict.fromkeys(v for f in faces for v in f.verts))
    ix = {v: i for i, v in enumerate(verts)}
    P = np.array([tuple(M @ v.co) for v in verts])
    tris = [tuple(ix[l.vert] for l in t) for f in faces for t in tris_of[f]]
    area = sum(f.calc_area() for f in faces) * abs(M.determinant()) ** (2 / 3)
    adj = {i: [] for i in range(len(verts))}
    fs = set(faces)
    for e in {e for f in faces for e in f.edges}:
        a, b = ix[e.verts[0]], ix[e.verts[1]]
        l = float(np.linalg.norm(P[a] - P[b]))
        adj[a].append((b, l)); adj[b].append((a, l))
    loops = border(faces)
    kind = 'upright'

    rim = [ix[v] for v in loops[0]] if loops and len(loops) == 1 else None

    def along_edges():
        # A small flat facet with two long edges side by side (a brow plate's long faces): along them, blended across.
        if hair or area > AXIS_AREA or rim is None or flat_bulge(P, faces, M, area) >= 0.1:
            return None
        pair = edge_pair(P, rim)
        if not pair:
            return None
        vec = side_vectors(P, pair, area / max(np.linalg.norm(P[pair[0][-1]] - P[pair[0][0]]), 1e-9))
        fl = flow_field(P, tris, harmonic(verts, tris, P, vec)) if len(vec) >= 3 else None
        return {l: (float(fl[0][ix[l.vert]]), float(fl[1][ix[l.vert]])) for f in faces for l in f.loops} if fl else None

    if loops is not None and len(verts) <= MAX_SOLVE and area > 1e-6:
        loops = [[ix[v] for v in lp] for lp in loops]
        if len(loops) == 2 and not hair:
            lens = [sum(np.linalg.norm(P[lp[i]] - P[lp[i - 1]]) for i in range(len(lp))) for lp in loops]
            inner, outer = (loops[0], loops[1]) if lens[0] < lens[1] else (loops[1], loops[0])
            fixed = {i: 0.0 for i in inner}; fixed.update({i: 1.0 for i in outer})
            kind, start = 'ring', inner[0]
        elif len(loops) == 1:
            lp = loops[0]
            d0 = dijkstra(adj, [lp[0]])
            e1 = max(lp, key=lambda i: d0[i])
            d1 = dijkstra(adj, [e1])
            e2 = max(lp, key=lambda i: d1[i])
            length = d1[e2]
            if length * length / area > STRIP and area / length <= (HAIR_STRIP_WIDTH if hair else STRIP_WIDTH):
                d2 = dijkstra(adj, [e2])
                width = area / length
                k = lp.index(e1); lp = lp[k:] + lp[:k]
                j = lp.index(e2)
                side_a, side_b = lp[:j + 1], lp[j:] + [lp[0]]
                near = lambda i: min(d1[i], d2[i]) < CAP * width
                if not hair:
                    # A face strip: along its flow, its two long sides' direction blended across it (flow_field).
                    # A straight one that runs upright (the nose's bridge) takes the upright layout instead, which
                    # all such surfaces share, so their streaks run on across the creases between them.
                    flow = flow_tangents(verts, tris, P, lp, side_a, side_b, width,
                                         lambda i: min(d1[i], d2[i]) < FLOW_CAP * width)
                    if straight(P, side_a, side_b, width) and (
                            upright_share(P, tris, main_edge(P, side_a, side_b, width), axis)
                            >= math.cos(math.radians(UPRIGHT_ANGLE))
                            or long_upright(P, tris, axis)):
                        return upright(faces, M, P, axis), 'upright'
                    uv = along_edges()
                    if uv:
                        return uv, 'edges'
                    fl = flow_field(P, tris, flow) if flow is not None else None
                    if fl is not None:
                        u, v = fl
                        return {l: (float(u[ix[l.vert]]), float(v[ix[l.vert]])) for f in faces for l in f.loops}, 'flow'
                else:
                    # A hair strip: along its flow too, its long sides each drawn a little toward one streak
                    # (HAIR_HOLD). V held at 0 and 1 along the sides (below) bent the streaks at every triangle's
                    # diagonal, 5-9 degrees from one triangle to the next on the wide front strands, which read as
                    # wavy; this bends them 2-4 degrees, and a streak leaves a side only where the strand narrows.
                    cap = lambda i: min(d1[i], d2[i]) < FLOW_CAP * width
                    flow = flow_tangents(verts, tris, P, lp, side_a, side_b, width, cap)
                    held = [[i for i in sd if not cap(i)] for sd in (side_a, side_b)]
                    fl = flow_field(P, tris, flow, held, HAIR_HOLD * width) if flow is not None else None
                    if fl is not None:
                        u, v = fl
                        return {l: (float(u[ix[l.vert]]), float(v[ix[l.vert]])) for f in faces for l in f.loops}, 'flow'
                fixed = {i: 0.0 for i in side_a[1:-1] if not near(i)}
                fixed.update({i: 1.0 for i in side_b[1:-1] if not near(i)})
                if 0.0 in fixed.values() and 1.0 in fixed.values():
                    kind, start = 'strip', e1
    if kind != 'upright':
        # V harmonic between the two sides (a curved strip, a band, a hair strand): streaks bend with the surface
        # and never run out of its edges.
        v = harmonic(verts, tris, P, fixed)
        g = mean_gradient(tris, P, v)
        if g > 1e-6:
            u = dijkstra(adj, [start])
            return {l: (u[ix[l.vert]], v[ix[l.vert]] / g) for f in faces for l in f.loops}, kind
    if hair:
        # A hair surface that isn't a plain strip keeps its own UVs (U runs along the strand, migrations/12), in
        # model units.
        a_uv = 0.0
        for f in faces:
            uv = [l[uvl].uv for l in f.loops]
            for i in range(1, len(uv) - 1):
                a_uv += abs((uv[i] - uv[0]).cross(uv[i + 1] - uv[0])) / 2
        sc = math.sqrt(area / a_uv) if a_uv > 1e-12 else 1.0
        return {l: (l[uvl].uv.x * sc, l[uvl].uv.y * sc) for f in faces for l in f.loops}, 'own'
    # A small facet longer than it is wide (the brow plates' faces, the lower lip's): straight along its long axis.
    if area <= AXIS_AREA:
        w = np.zeros(len(verts))
        for a_, b_, c_ in tris:
            A_ = np.linalg.norm(np.cross(P[b_] - P[a_], P[c_] - P[a_])) / 6
            w[[a_, b_, c_]] += A_
        c0 = (P * w[:, None]).sum(0) / max(w.sum(), 1e-12)
        Q = P - c0
        nrm = sum((np.array(tuple(f.normal)) * f.calc_area() for f in faces), np.zeros(3))
        nrm = np.array(M.to_3x3().inverted().transposed() @ Vector(nrm)); nrm /= max(np.linalg.norm(nrm), 1e-12)
        bulge = float(np.abs(Q @ nrm).max()) / float(np.sqrt(area))
        Qp = Q - np.outer(Q @ nrm, nrm)
        ev, evec = np.linalg.eigh((Qp * w[:, None]).T @ Qp)
        a1 = evec[:, -1]
        # flat, or gently curved and lying sideways (the lower lip's facets: upright streaks would cross them)
        if (bulge < 0.1 or bulge < AXIS_BULGE and abs(a1[2]) < 0.5) and ev[-1] > AXIS * AXIS * max(ev[-2], 1e-12):
            uv = along_edges()
            if uv:
                return uv, 'edges'
            a2 = np.cross(nrm, a1)
            return {l: (float(Q[ix[l.vert]] @ a1), float(Q[ix[l.vert]] @ a2)) for f in faces for l in f.loops}, 'axis'
    out = upright(faces, M, P, axis)
    if len(verts) <= MAX_SOLVE and uneven(P, tris, np.array([out[next(l for l in v.link_loops if l.face in fs)][1] for v in verts])):
        # The head's axis runs through or near the surface (the front of the neck): angles round it fan out from a
        # point, packed near it and far apart elsewhere, and the surface looked smooth. Streaks run up the surface
        # instead, evenly spaced, along its edges that run upward (edge_flow: the neck's faces narrow toward the
        # collar, and its streaks slant with them), or, with no such edge, straight up it.
        up = upright_flow(verts, M)
        flow = edge_flow(verts, tris, P, [[ix[v] for v in lp] for lp in border(faces) or []], up)
        fl = flow_field(P, tris, up if flow is None else flow)
        if fl is not None:
            u, v = fl
            return {l: (float(u[ix[l.vert]]), float(v[ix[l.vert]])) for f in faces for l in f.loops}, 'up-flow'
    return out, 'upright'


UNEVEN = (0.6, 1.6)  # the upright layout's streak spacing over a surface (10th and 90th percentiles, against its mean)


def uneven(P, tris, v):
    """Whether V's gradient (the streaks' density) varies over the surface more than UNEVEN allows."""
    g, w = [], []
    for a, b, c in tris:
        n = np.cross(P[b] - P[a], P[c] - P[a]); A2 = np.linalg.norm(n)
        if A2 < 1e-10:
            continue
        n /= A2
        gr = (v[a] * np.cross(n, P[c] - P[b]) + v[b] * np.cross(n, P[a] - P[c]) + v[c] * np.cross(n, P[b] - P[a])) / A2
        g.append(np.linalg.norm(gr)); w.append(A2)
    if not g:
        return False
    g, w = np.array(g), np.array(w)
    o = np.argsort(g); cw = np.cumsum(w[o]) / w.sum()
    p10, p90 = g[o][np.searchsorted(cw, 0.1)], g[o][min(len(g) - 1, np.searchsorted(cw, 0.9))]
    m = float((g * w).sum() / w.sum())
    return p10 < UNEVEN[0] * m or p90 > UNEVEN[1] * m


def upright_flow(verts, M):
    """Per vertex, the way up along the surface: the upright projected onto it (by the vertex's normal); where the
    surface lies nearly flat, front to back along it instead (which is upright on the screen)."""
    N = M.to_3x3().inverted().transposed()
    out = []
    for v in verts:
        n = np.array(N @ v.normal); n /= max(np.linalg.norm(n), 1e-12)
        d = np.array([0.0, 0.0, 1.0]) - n * n[2]
        if np.linalg.norm(d) < 0.3:
            d = np.array([0.0, 1.0, 0.0]) - n * n[1]
        out.append(d / max(np.linalg.norm(d), 1e-12))
    return np.array(out)


EDGE_FLOW = 45.0  # degrees: a border running this close to the upright (along the surface) guides edge_flow
EDGE_SPAN = 0.6   # model units either side of a border vertex over which its direction is measured


def edge_flow(verts, tris, P, loops, up):
    """A flow along a surface's edges that run upward: at each border vertex whose border runs within EDGE_FLOW of up
    (per vertex), the border's direction, pointed up; inside, the harmonic blend of those, so the streaks run along
    each such edge near it and turn smoothly from one to the next. Corners (the border turning more than CORNER
    within EDGE_SPAN) and edges running across (the caps) are left free. None if fewer than 3 vertices qualify."""
    vec = {}
    for lp in loops:
        m = len(lp)
        if m < 3:
            continue
        Q = P[lp]
        seg = np.linalg.norm(np.roll(Q, -1, 0) - Q, axis=1)
        for k in range(m):
            b, d = k, 0.0
            while d < EDGE_SPAN and k - b < m - 1:
                b -= 1; d += seg[b % m]
            f, d = k, 0.0
            while d < EDGE_SPAN and f - k < m - 1:
                d += seg[f % m]; f += 1
            t0, t1 = Q[k] - Q[b % m], Q[f % m] - Q[k]
            l0, l1 = np.linalg.norm(t0), np.linalg.norm(t1)
            if l0 < 1e-9 or l1 < 1e-9 or float(t0 @ t1) < math.cos(math.radians(CORNER)) * l0 * l1:
                continue
            t = t0 / l0 + t1 / l1; t /= max(np.linalg.norm(t), 1e-12)
            c = float(t @ up[lp[k]])
            if abs(c) >= math.cos(math.radians(EDGE_FLOW)):
                vec[lp[k]] = t if c > 0 else -t
    if len(vec) < 3:
        return None
    return harmonic(verts, tris, P, vec)


def round_dir(x, axis):
    """The way round the head's upright axis at x (horizontal). The upright layout's streaks run across it."""
    d = np.array([-(x[1] - axis[1]), x[0] - axis[0], 0.0])
    return d / max(np.linalg.norm(d), 1e-12)


def long_upright(P, tris, axis):
    """Whether the surface itself is long (AXIS times longer than wide) and runs upright: its length within
    UPRIGHT_ANGLE of the plane through the head's axis (the nose's bridge leans forward, and is upright all the
    same)."""
    w = np.zeros(len(P))
    for a, b, c in tris:
        w[[a, b, c]] += np.linalg.norm(np.cross(P[b] - P[a], P[c] - P[a])) / 6
    if w.sum() <= 0:
        return False
    c0 = (P * w[:, None]).sum(0) / w.sum()
    Q = P - c0
    ev, evec = np.linalg.eigh((Q * w[:, None]).T @ Q)
    return (ev[-1] > AXIS * AXIS * max(ev[-2], 1e-12)
            and abs(float(np.dot(evec[:, -1], round_dir(c0, axis)))) <= math.sin(math.radians(UPRIGHT_ANGLE)))


def upright_share(P, tris, along, axis):
    """How upright the streaks would run: the mean |cos| between along() and the upright layout's streaks, by area."""
    tot = wsum = 0.0
    for a, b, c in tris:
        n = np.cross(P[b] - P[a], P[c] - P[a]); A2 = np.linalg.norm(n)
        if A2 < 1e-10:
            continue
        n /= A2
        x = (P[a] + P[b] + P[c]) / 3
        up = np.cross(n, round_dir(x, axis)); lu = np.linalg.norm(up)
        s_ = along(x); s_ = s_ - n * np.dot(s_, n); ls = np.linalg.norm(s_)
        if lu < 0.3 or ls < 1e-9:
            continue  # facing round the axis: no upright there
        tot += abs(np.dot(up / lu, s_ / ls)) * A2; wsum += A2
    return tot / wsum if wsum > 0 else 0.0


def upright(faces, M, P, axis):
    # Upright: height, and the angle round the head's axis (kept continuous across each face).
    cx, cy = axis
    r = float(np.mean(np.hypot(P[:, 0] - cx, P[:, 1] - cy)))
    # angles from the surface's own middle, so one at the back of the head doesn't wrap round
    th0 = math.atan2(float(P[:, 0].mean()) - cx, -(float(P[:, 1].mean()) - cy))
    out = {}
    for f in faces:
        for l in f.loops:
            p = M @ l.vert.co
            t = (math.atan2(p.x - cx, -(p.y - cy)) - th0 + math.pi) % (2 * math.pi) - math.pi
            out[l] = (p.z, r * (t + th0))
    return out


SWEATER_OUT = 0.3   # how much the sweater's streaks lean outward, away from the neck, against running straight down
SWEATER_FLAT = 2.0  # degrees: faces meeting flatter than this are one panel


def sweater(bm, M):
    """The sweater's layout: each flat panel (faces meeting at less than SWEATER_FLAT) brushed on its own, in straight
    streaks parallel to its edge that runs most nearly down and a little outward (SWEATER_OUT: down the collar, out
    over the shoulders and down the body), so they follow its edges; two panels that both take the edge they share
    streak the same way across it. (One field solved over the whole sweater bent them at every crease
    and fanned them out from the collar: wavy, and unevenly spaced.) Returns a list of {loop: (u, v)}, one per panel,
    in model units."""
    cx = MIRROR_X
    cy = float(np.mean([(M @ v.co).y for v in bm.verts]))
    N = M.to_3x3().inverted().transposed()
    seen, out = set(), []
    for f0 in bm.faces:
        if f0 in seen:
            continue
        panel, stack = [], [f0]; seen.add(f0)
        while stack:
            f = stack.pop(); panel.append(f)
            for e in f.edges:
                if len(e.link_faces) == 2 and math.degrees(e.calc_face_angle()) < SWEATER_FLAT:
                    for g in e.link_faces:
                        if g not in seen:
                            seen.add(g); stack.append(g)
        nrm = sum((np.array(N @ f.normal) * f.calc_area() for f in panel), np.zeros(3))
        nrm /= max(np.linalg.norm(nrm), 1e-12)
        pf = set(panel)
        c = np.mean([tuple(M @ v.co) for f in panel for v in f.verts], 0)
        r = np.array([c[0] - cx, c[1] - cy, 0.0]); r /= max(np.linalg.norm(r), 1e-12)
        flow = np.array([0.0, 0.0, -1.0]) + SWEATER_OUT * r
        flow -= nrm * float(flow @ nrm)
        if np.linalg.norm(flow) < 1e-6:
            flow = r - nrm * float(r @ nrm)  # (a level panel: straight outward)
        flow /= max(np.linalg.norm(flow), 1e-12)
        # its border edges, the one best along the flow (by how well it lines up, and its length) sets the direction
        best, d = -1.0, flow
        for f in panel:
            for e in f.edges:
                if sum(g in pf for g in e.link_faces) != 1:
                    continue
                t = np.array(tuple(M @ e.verts[1].co)) - np.array(tuple(M @ e.verts[0].co))
                t -= nrm * float(t @ nrm); lt = float(np.linalg.norm(t))
                if lt < 1e-9:
                    continue
                cs = float(t @ flow) / lt
                score = cs * cs * cs * cs * lt
                if score > best:
                    best, d = score, (t if cs > 0 else -t) / lt
        w = np.cross(nrm, d)
        out.append({l: (float(np.array(tuple(M @ l.vert.co)) @ d), float(np.array(tuple(M @ l.vert.co)) @ w))
                    for f in panel for l in f.loops})
    return out


def apply(ob=None, seed=7, debug=None):
    """Writes the layer on the face, the hair and the sweater (or on ob alone). Returns UNITS."""
    if ob is None:
        for name in ('Face', 'Hair', 'Sweater'):
            apply(bpy.data.objects[name], seed, debug if name == 'Face' else None)
        return UNITS
    hair = ob.name == 'Hair'
    me = ob.data
    M = ob.matrix_world
    bm = bmesh.new(); bm.from_mesh(me)
    # before any loop is held: adding a layer moves them
    bl = bm.loops.layers.uv.get(LAYER) or bm.loops.layers.uv.new(LAYER)
    if ob.name == 'Sweater':
        layouts = sweater(bm, M)
        kinds = {'panel': len(layouts)}
    else:
        tris_of = {}
        for t in bm.calc_loop_triangles():
            tris_of.setdefault(t[0].face, []).append(t)
        co = np.array([tuple(M @ v.co) for v in bm.verts])
        axis = (MIRROR_X, float(co[:, 1].mean()))
        layouts, kinds = [], {}
        uvl = bm.loops.layers.uv['UVMap']
        for faces in (uv_islands(bm, uvl) if hair else regions(bm)):
            uv, kind = lay_out(faces, M, tris_of, axis, hair, uvl)
            layouts.append(uv); kinds[kind] = kinds.get(kind, 0) + 1
            if debug:
                for f in faces:
                    debug[f.index] = KINDS.index(kind)
    # Into the texture's square: one scale for all (UNITS model units across it), each surface at its own random
    # place. The site reads the layer in model units, so UNITS is fixed (main.js BRUSH_UV_UNITS).
    span = max(max(max(c[0] for c in uv.values()) - min(c[0] for c in uv.values()),
                   max(c[1] for c in uv.values()) - min(c[1] for c in uv.values())) for uv in layouts)
    if span > UNITS:
        raise SystemExit('brush UVs: a surface spans %.1f model units, more than UNITS (%g)' % (span, UNITS))
    k = 1.0 / UNITS
    rnd = random.Random(seed)
    for uv in layouts:
        u0 = min(c[0] for c in uv.values()); v0 = min(c[1] for c in uv.values())
        eu = (max(c[0] for c in uv.values()) - u0) * k; ev = (max(c[1] for c in uv.values()) - v0) * k
        ou = rnd.uniform(0, 1 - eu); ov = rnd.uniform(0, 1 - ev)
        for l, (u, v) in uv.items():
            l[bl].uv = ((u - u0) * k + ou, (v - v0) * k + ov)
    bm.to_mesh(me); bm.free()
    me.uv_layers.active = me.uv_layers['UVMap']
    me.uv_layers['UVMap'].active_render = True
    print('brush UVs on %s: %s surfaces; widest %.1f model units of %g' % (
        ob.name, ', '.join('%d %s' % (n, k_) for k_, n in sorted(kinds.items())), span, UNITS))
    return UNITS

if __name__ == '__main__':
    apply()
    bpy.ops.wm.save_mainfile()
