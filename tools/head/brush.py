"""The brush UVs of the face, the hair and the sweater: a second UV layer ('Brush'), which the site's brushed metal reads in
place of each mesh's own UVs, so its streaks follow each surface rather than one direction across the whole mesh.

    blender -b blender_head/head_v2.blend --python tools/head/brush.py   (writes the layers and saves, to look at them)

export.py makes the layers afresh on every build, so they always match the geometry; nothing else needs them.
Streaks run along U (lines of constant V), in units of the model (rescaled into the texture's 0-1 square, see apply()).

One method for every surface, however it is shaped:
- Surfaces: the face is cut at its creases, the hair at its UV islands (a strip of a strand each), the sweater at its
  trim's crisp lines and where its collar is sewn on (marked as a seam). Vertices are split there anyway, so each is laid out on its own.
- A direction for every triangle (Surface.relax): the smoothest field of lines that runs along the surface's edges. Only
  the edges nearly in line with it guide it (NEAR, FAR), so a strip follows its two long sides and its end caps have no
  say; which ones those are is settled over a few rounds, from several starting directions, and the best is kept
  (Surface.score: the most border run along rather than across, for the least turning). A long surface follows its edges
  closely (LONG); a round one (the jaw, the chin's disc, the forehead) keeps straight streaks along its length (ROUND),
  as a panel of that shape would be brushed. A fold inside a surface (FOLD) guides it too.
- UVs (Surface.solve): the values at the vertices whose gradients best match that field, triangle by triangle as the GPU
  interpolates them, with a cost on each bend from one triangle to the next (KINK), so the streaks don't zigzag.
The sweater is cloth, not panels: its grain runs down the collar (cloth()), along the trim, and along the narrow strip that
shows behind it over the shoulders (ledges()). On the front it follows the shoulders too, and flattens out into one wide arc
over the chest (shoulders()). Only the back, which is never seen, has it straight down.
What leans which way when the edges leave a choice: the face upright, a strand along its own UVs' U, the trim down and out. The nose with its nostrils, the groove under it and the lip's
wings are one surface that wraps round (WRAPPED): it leans upright throughout, and turns only where its edges say so.
"""
import bpy, bmesh, math, heapq, random
import numpy as np

LAYER = 'Brush'
UNITS = 80.0       # model units across the layer's 0-1 square (brushedMetal.js BRUSH_UV_UNITS)
MIRROR_X = -0.48   # the head's middle
# Surfaces laid out by hand: their middle (from the head's middle, along Y, height), how many there are, and how.
BY_HAND = (((4.48, -4.8, 14.7), 2, 'rings'),     # the large flat planes of the cheeks: see rings()
           ((4.58, -6.7, 16.9), 2, 'straight'),  # the wedges in front of them, under the cheekbones: straight along their length
           ((1.96, -9.93, 22.6), 2, 'edge'),     # the lower faces of the plates on the forehead: see edge()
           ((0.0, -4.7, 10.1), 1, 'neck'))       # the front of the neck: see neck()
DEEPER = 60.0      # where the neck's front is kept in the layer: U from here up (brushedMetal.js makes its streaks stronger: NECK)
RINGS_FROM, RINGS_AT = 70.0, 75.0  # where rings are kept in the layer: V from here up is theirs, their middle at (AT, AT) (brushedMetal.js too)
OUTWARD = 0.3      # how much the sweater's trim leans outward, away from the neck, against running straight down
STRIP = 7.5        # a sweater surface longer than this (as ROUND, LONG) is its trim, the rest is cloth
COLLAR_FROM = 5.0  # ... but the one that lies wholly above this is the collar: its middle (Y) and radius
COLLAR = (-0.4, 4.2)
TRIM_FROM = 4.15   # how far from its middle the front's border is its trim's line, not the collar's seam
LEDGE = 4          # rows of faces behind the trim that show over the shoulders from the front

NEAR, FAR = math.cos(math.radians(15.0)), math.cos(math.radians(42.0))  # an edge this close to the field guides it fully .. not at all
ROUND, LONG = 5.4, 7.0   # (half the border)^2 / area: 4 for a square, 5.3 for 3:1, 7.2 for 5:1
STIFF = 0.02             # how much a round surface's edges pull, against a long one's
FOLD = (math.cos(math.radians(20.0)), math.cos(math.radians(45.0)))     # a bend this sharp inside a surface starts to act as an edge .. does fully
WRAPPED, LEAN = 0.6, 0.6  # a face surface whose mean normal is shorter than this leans upright, this hard per unit of area
BEND = 0.05              # Surface.score: what turning costs against following more edge
ALIGN = 8.0              # Surface.solve: a streak off the field costs this much more than uneven spacing
KINK = 4.0               #   ... a bend between two triangles
HOLD = 1.0               #   ... an edge that guides, crossed by streaks
STEPS = (0.001, 0.004, 0.015, 0.05, 0.15)  # how much the edges pull, from hardly to nearly fully
STRAIGHT = {'Face': 7.0, 'Hair': 3.0, 'Sweater': 7.0}  # degrees: a surface whose edges straight streaks follow this well (on average) gets those
ROUNDER = 12.0           #   ... and a round one, which has no long sides to follow, this much sooner
EVEN = 0.6               # Surface.cut: the closest its streaks may come together, against their average


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def solve_links(diag, ia, ib, w, b, x, steps=400, tol=1e-6):
    """x with  diag x - (what its neighbours across the links ia-ib, weighted by w, give it) = b.  Complex; conjugate
    gradients for the large ones (Blender's Python has no sparse solver, and the nose alone has 3,600 triangles)."""
    n = len(diag)
    if n <= 260:  # (most surfaces: quicker outright)
        K = np.diag(diag.astype(complex)); np.add.at(K, (ia, ib), -w); np.add.at(K, (ib, ia), -np.conj(w))
        return np.linalg.solve(K, b)

    def A(y):
        t0, t1 = w * y[ib], np.conj(w) * y[ia]
        return (diag * y - np.bincount(ia, t0.real, n) - 1j * np.bincount(ia, t0.imag, n)
                - np.bincount(ib, t1.real, n) - 1j * np.bincount(ib, t1.imag, n))
    r = b - A(x); z = r / diag; p = z.copy(); rz = np.vdot(r, z).real
    stop = tol * max(np.linalg.norm(b), 1e-12)
    for _ in range(steps):
        if np.linalg.norm(r) < stop:
            break
        Ap = A(p); al = rz / max(np.vdot(p, Ap).real, 1e-30)
        x = x + al * p; r = r - al * Ap; z = r / diag; rn = np.vdot(r, z).real
        p = z + (rn / max(rz, 1e-30)) * p; rz = rn
    return x


class Surface:
    """P: vertices (n, 3), in model units; T: triangles (m, 3). Directions are complex numbers in each triangle's own
    plane (axes X, Y); as lines, not arrows, they are compared by their squares."""

    def __init__(s, P, T):
        s.P, s.T = P, T
        a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
        cr = np.cross(b - a, c - a); A2 = np.linalg.norm(cr, axis=1)
        s.ok = A2 > 1e-8
        s.A = np.maximum(A2 / 2, 1e-9); s.N = cr / np.maximum(A2, 1e-12)[:, None]; s.C = (a + b + c) / 3
        e = np.where((np.linalg.norm(b - a, axis=1) > np.linalg.norm(c - a, axis=1))[:, None], b - a, c - a)
        s.X = unit(e - s.N * (e * s.N).sum(1, keepdims=True)); s.Y = np.cross(s.N, s.X)
        inv = (1 / np.maximum(A2, 1e-8))[:, None]
        s.G = np.stack([np.cross(s.N, c - b) * inv, np.cross(s.N, a - c) * inv, np.cross(s.N, b - a) * inv], 1)  # a value's gradient, per corner
        m = len(T)
        ed = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1); tt = np.tile(np.arange(m), 3)
        k = ed[:, 0].astype(np.int64) * (len(P) + 1) + ed[:, 1]
        o = np.argsort(k, kind='stable'); tt, ed = tt[o], ed[o]
        _, at, cnt = np.unique(k[o], return_index=True, return_counts=True)
        two, one = at[cnt == 2], at[cnt == 1]
        # inner edges: the triangles either side, the edge's vertices, its length; rot takes a direction at eb into ea's axes
        s.ea, s.eb, s.ev = tt[two], tt[two + 1], ed[two]
        s.el, da = s.edge(s.ev, s.ea); _, db = s.edge(s.ev, s.eb)
        s.rot = da * np.conj(db)
        s.w = s.weight(s.el, s.A[s.ea] + s.A[s.eb])
        fold = np.clip((FOLD[0] - (s.N[s.ea] * s.N[s.eb]).sum(1)) / (FOLD[0] - FOLD[1]), 0, 1) * s.ok[s.ea] * s.ok[s.eb]
        s.w = s.w * (1 - 0.95 * fold)
        # guiding edges: the border's, and both sides of each fold: triangle, vertices, length, direction, pull
        s.bt, s.bv = tt[one], ed[one]
        s.bl, s.bd = s.edge(s.bv, s.bt); s.bw = s.weight(s.bl, s.A[s.bt])
        s.long = (s.bl.sum() / 2) ** 2 / s.A.sum()
        f = np.flatnonzero(fold > 0.3)
        for t in (s.ea[f], s.eb[f]):
            l, d = s.edge(s.ev[f], t)
            s.bw = np.concatenate([s.bw, fold[f] * s.weight(l, s.A[t])])
            s.bt = np.concatenate([s.bt, t]); s.bv = np.concatenate([s.bv, s.ev[f]])
            s.bl = np.concatenate([s.bl, l * fold[f]]); s.bd = np.concatenate([s.bd, d])
        s.flatness = float(np.linalg.norm((s.N * s.A[:, None]).sum(0)) / s.A.sum())
        s.pull = 1.0; s.hold = HOLD; s.align = ALIGN

    def edge(s, v, t):
        d = s.P[v[:, 1]] - s.P[v[:, 0]]; l = np.linalg.norm(d, axis=1)
        z = (d * s.X[t]).sum(1) + 1j * (d * s.Y[t]).sum(1)
        return l, z / np.maximum(np.abs(z), 1e-12)

    @staticmethod
    def weight(l, area):  # an edge's length over the distance across it
        return np.minimum(l / np.maximum(2 * area / np.maximum(l, 1e-9) / 3, 1e-9), 50.0)

    def flat(s, v):
        """Vectors (one, or one per triangle) as directions in each triangle's plane; 0 where they stand on end to it."""
        v = np.broadcast_to(np.asarray(v, float), (len(s.T), 3))
        z = (v * s.X).sum(1) + 1j * (v * s.Y).sum(1); a = np.abs(z)
        return np.where(a > 0.15 * np.linalg.norm(v, axis=1), z / np.maximum(a, 1e-12), 0)

    def relax(s, z, rounds, lean, weight, per_area, tol=1e-6):
        """The smoothest field through the edges near z, which are picked again each round."""
        m = len(s.T); q = z * z
        g = (weight / s.A.sum() + per_area) * s.A * (np.abs(lean) > 0)
        base = 1e-6 + np.bincount(s.ea, s.w, m) + np.bincount(s.eb, s.w, m) + g
        for _ in range(rounds):
            near = np.sqrt(np.clip(0.5 + 0.5 * (q[s.bt] * np.conj(s.bd ** 2)).real, 0, 1))
            s.guides = ease((near - FAR) / (NEAR - FAR))
            bw = s.bw * s.guides * s.pull; b = bw * s.bd ** 2
            b = np.bincount(s.bt, b.real, m) + 1j * np.bincount(s.bt, b.imag, m) + g * lean ** 2 + 1e-6 * q
            q = solve_links(base + np.bincount(s.bt, bw, m), s.ea, s.eb, s.w * s.rot ** 2, b, q, tol=tol)
            q = q / np.maximum(np.abs(q), 1e-9)
        return np.sqrt(q)

    def score(s, z, lean, weight):
        along = np.abs((z[s.bt] * np.conj(s.bd)).real) ** 4
        q = z * z
        turning = (s.w * np.abs(q[s.ea] - s.rot ** 2 * q[s.eb]) ** 2).sum() / 4
        return ((s.bl * along).sum() / max(s.bl.sum(), 1e-9) - BEND * turning
                + weight * (s.A * np.abs((z * np.conj(lean)).real) ** 2).sum() / s.A.sum())

    def comb(s, z):
        """The lines as arrows that agree from triangle to triangle, the surest links first. s.torn: the length of the
        edges across which they still meet head on (the field turns half round somewhere: no UVs can follow it)."""
        m = len(z); sg = np.zeros(m); nb = [[] for _ in range(m)]
        c = (z[s.ea] * np.conj(s.rot * z[s.eb])).real
        for a, b, x in zip(s.ea.tolist(), s.eb.tolist(), c.tolist()):
            nb[a].append((b, x)); nb[b].append((a, x))
        for t0 in np.argsort(-s.A).tolist():
            if sg[t0]:
                continue
            sg[t0] = 1; h = [(-abs(x), t, 1 if x >= 0 else -1) for t, x in nb[t0]]; heapq.heapify(h)
            while h:
                _, t, k = heapq.heappop(h)
                if sg[t]:
                    continue
                sg[t] = k
                for u, x in nb[t]:
                    if not sg[u]:
                        heapq.heappush(h, (-abs(x), u, k if x >= 0 else -k))
        s.torn = float((s.el * (c * sg[s.ea] * sg[s.eb] < -0.2)).sum())
        return z * sg

    def cut(s, z, side, level):
        """Streaks as parallel planes would cut them: straight from wherever they are seen, and unable to zigzag from one
        triangle to the next. The planes that fit the field best; None if the surface turns so far along them that the
        streaks would bunch up. Also how far off the edges they run (degrees, on average over side)."""
        d = z.real[:, None] * s.X + z.imag[:, None] * s.Y; r = np.cross(s.N, d); w = (s.A * s.ok)[:, None]
        M = (r * w).T @ r - 4 * (d * w).T @ d
        if level:  # its normal has no part along the view (Y)
            a = np.zeros(3); a[[0, 2]] = np.linalg.eigh(M[np.ix_([0, 2], [0, 2])])[1][:, 1]
        else:
            a = np.linalg.eigh(M)[1][:, 2]
        g = a - s.N * (s.N @ a)[:, None]; k = np.linalg.norm(g, axis=1); o = np.argsort(k); c = np.cumsum((s.A * s.ok)[o])
        mean = float((k * s.A * s.ok).sum() / max(c[-1], 1e-12))
        if k[o[min(len(o) - 1, int(np.searchsorted(c, 0.05 * c[-1])))]] < EVEN * mean:
            return None, 90.0
        e = 1j * ((g * s.X).sum(1) + 1j * (g * s.Y).sum(1)) / np.maximum(k, 1e-9)
        off = np.degrees(np.arccos(np.clip(np.abs((e[s.bt] * np.conj(s.bd)).real), 0, 1)))
        return s.P @ a / max(mean, 1e-6), float((off * side).sum() / max(side.sum(), 1e-9))

    def solve(s, z, along):
        """A value per vertex that rises evenly along the field (U) or across it (V), averaging 1 per model unit."""
        n = len(s.P)
        d = z.real[:, None] * s.X + z.imag[:, None] * s.Y; r = np.cross(s.N, d)
        if along:
            d, r = r, d
        gd, gr = (s.G * d[:, None]).sum(2), (s.G * r[:, None]).sum(2)
        w = s.A * s.ok
        at, by = [], []

        def cost(ix, c, wt):  # wt * (c . x[ix])^2
            at.append((ix[:, :, None] * n + ix[:, None, :]).ravel())
            by.append((wt[:, None, None] * c[:, :, None] * c[:, None, :]).ravel())
        cost(s.T, gd, s.align * w); cost(s.T, gr, w)
        b = sum(np.bincount(s.T[:, i], w * gr[:, i], n) for i in range(3))
        if not along:
            if len(s.ea):
                e = unit(s.P[s.ev[:, 1]] - s.P[s.ev[:, 0]]); mid = (s.P[s.ev[:, 0]] + s.P[s.ev[:, 1]]) / 2

                def out(t):
                    c = np.cross(e, s.N[t])
                    return c * np.sign((c * (mid - s.C[t])).sum(1))[:, None]
                jump = np.concatenate([(s.G[t] * out(t)[:, None]).sum(2) for t in (s.ea, s.eb)], 1)
                cost(np.concatenate([s.T[s.ea], s.T[s.eb]], 1), jump, KINK * (w[s.ea] + w[s.eb]) / 3 * (s.ok[s.ea] & s.ok[s.eb]))
            width = s.A.sum() / max((s.bl * s.guides).sum() / 2, 1e-6)
            cost(s.bv, np.tile([[1.0, -1.0]], (len(s.bl), 1)), s.hold * min(width, 1.0) * s.guides / np.maximum(s.bl, 1e-3))
        K = np.bincount(np.concatenate(at), np.concatenate(by), n * n).reshape(n, n); K[np.arange(n), np.arange(n)] += 1e-7 * max(np.trace(K) / n, 1e-9) + 1e-12
        x = np.linalg.solve(K, b)
        g = float((np.linalg.norm((x[s.T][:, :, None] * s.G).sum(1), axis=1) * w).sum() / max(w.sum(), 1e-12))
        if along and g < 0.4:  # a ring: nothing rises all the way round; the distance across it does for the pattern's length
            return np.linalg.norm(s.P - s.P[0], axis=1)
        return x / max(g, 1e-6)


def lay_out(P, T, kind, lean, straight=False):
    """(u, v) per vertex for one surface. lean: a direction (or one per triangle) to prefer where the edges leave a choice."""
    s = Surface(P, T)
    lz = s.flat(lean)
    long = float(ease((s.long - ROUND) / (LONG - ROUND)))
    s.pull = STIFF + (1 - STIFF) * long
    weight, per_area = {'Face': 0.05 + 0.15 * (1 - long), 'Hair': 0.3, 'Sweater': 1.0}[kind], 0.0
    Q = s.C - (s.C * s.A[:, None]).sum(0) / s.A.sum(); axes = np.linalg.eigh((Q * s.A[:, None]).T @ Q)[1]
    starts = [s.flat(math.cos(t) * axes[:, 2] + math.sin(t) * axes[:, 1]) for t in np.pi * np.arange(6) / 6] + [lz]
    if kind == 'Sweater':
        starts, s.pull = [lz], min(s.pull, 0.05)
    elif kind == 'Face' and s.flatness < WRAPPED:
        starts, s.pull, weight, per_area = [lz], 0.5, 0.05, LEAN
        s.align = 2.0  # even spacing first: it narrows and widens a lot
    for _ in range(4):
        best = None
        for z in starts:
            z = s.relax(np.where(np.abs(z) > 0, z, 1), 4, lz, weight, per_area, 1e-3); r = s.score(z, lz, weight)
            if best is None or r > best[0] + 1e-6:
                best = (r, z)
        z = s.comb(s.relax(best[1], 8, lz, weight, per_area))
        if s.torn < 1e-3:
            break
        s.pull *= 0.15  # it can't follow all its edges: straighter
    # Straight first: a border's small bulges and corners shouldn't bend the streaks. The stiffest field that still runs
    # along the edges it follows wins; only a surface that truly curves keeps a curved one.
    side, full = s.guides * s.bl, s.pull
    if s.torn < 1e-3:
        # (the face: planes that run front to back if they will do, so the streaks are straight from the front however the
        # surface swells)
        for level in ([True, False] if kind == 'Face' else [False]):
            v, off = s.cut(z, side, level)
            if v is not None and (straight or off < STRAIGHT[kind] + ROUNDER * (1 - long) * (kind == 'Face')):
                return s.solve(z, True), v, 0.0
    for pull in STEPS:
        if pull >= full or s.torn >= 1e-3 or side.sum() <= 0:
            break
        s.pull = pull
        y = s.comb(s.relax(z, 8, lz, weight * 0.2, per_area))
        off = np.degrees(np.arccos(np.clip(np.abs((y[s.bt] * np.conj(s.bd)).real), 0, 1)))
        if s.torn < 1e-3 and (off * side).sum() / side.sum() < STRAIGHT[kind]:
            s.hold = 0.0
            return s.solve(y, True), s.solve(y, False), s.torn
    s.pull = full; z = s.comb(s.relax(z, 8, lz, weight, per_area))
    return s.solve(z, True), s.solve(z, False), s.torn


def rings(P, T):
    """A cheek's plane, brushed in circles around the same middle as the curved strip along its top and front, whose edge is
    an arc of a circle. The values are the plane's own coordinates from that middle; the site takes the distance from it at
    each pixel, so the rings are round however few triangles there are."""
    s = Surface(P, T)
    n = unit((s.N * s.A[:, None]).sum(0)); y = np.array([0.0, 1.0, 0.0]); y = unit(y - n * (n @ y)); z = np.cross(n, y); z *= np.sign(z[2])
    c = P.mean(0); q = np.stack([(P - c) @ y, (P - c) @ z], 1)
    edge = q[np.unique(s.bv)]; edge = edge[(edge[:, 1] > -1.5) & (edge[:, 0] < 1.2) & ((edge[:, 1] > 1) | (edge[:, 0] < -1))]
    x = np.linalg.lstsq(np.c_[2 * edge, np.ones(len(edge))], (edge ** 2).sum(1), rcond=None)[0]
    middle, radius = x[:2], math.sqrt(x[2] + x[:2] @ x[:2])
    off = np.abs(np.linalg.norm(edge - middle, axis=1) - radius).max(); q = q - middle; reach = np.abs(q).max()
    if off > 0.1 or reach > UNITS - RINGS_AT:
        raise SystemExit('brush UVs: the cheek has changed: its edge is %.2f off a circle, %.1f across' % (off, reach))
    return q


def edge(P, T):
    """The lower face of a plate on the forehead: straight streaks, parallel to its long lower edge as seen from the front.
    (Left to its edges, they bent on their way toward the short one at its upper corner.)"""
    s = Surface(P, T); e = P[s.bv[:, 1]] - P[s.bv[:, 0]]; e *= np.sign(e[:, :1])
    below = np.cross(s.N[s.bt], e); mid = (P[s.bv[:, 0]] + P[s.bv[:, 1]]) / 2
    below *= np.sign((below * (mid - s.C[s.bt])).sum(1))[:, None]  # out of the surface, across each edge
    d = unit(e[unit(below)[:, 2] < -0.5].sum(0) * [1, 0, 1]); a = np.array([-d[2], 0, d[0]])
    v = P @ a; g = np.linalg.norm((v[T][:, :, None] * s.G).sum(1), axis=1)
    return P @ d, v / ((g * s.A).sum() / s.A.sum())


def neck(P, T):
    """The front of the neck, brushed parallel to its long curved outer edges: how far each vertex is from the edge on its
    side, seen from the front. The edge is first drawn as one smooth curve, so its corners don't show in the streaks."""
    s = Surface(P, T); x, y, h = np.abs(P[:, 0] - MIRROR_X), P[:, 1], P[:, 2]
    e = np.unique(s.bv); e = e[(h[e] > 7.3) & (h[e] < 12.2) & (y[e] > -4.85) & (x[e] < 3) & ((h[e] < 10) | (y[e] > -4.7))]
    if len(e) < 16:
        raise SystemExit('brush UVs: the neck has changed: %d vertices on its long edges' % len(e))
    k = np.polyfit(h[e], x[e], 3); d = np.polyder(k); lo, hi = h[e].min(), h[e].max()
    t = np.linspace(P[:, 2].min() - 2, P[:, 2].max() + 2, 1200); c = np.clip(t, lo, hi)
    curve = np.stack([np.polyval(k, c) + np.polyval(d, c) * (t - c), t], 1)  # (straight on past its ends)
    away = np.linalg.norm(np.stack([x, h], 1)[:, None] - curve[None], axis=2).min(1)
    return h, away * np.sign(np.interp(h, t, curve[:, 0]) - x)


def cloth(P, T):
    """The sweater's collar and body: (u, v) per vertex, or None for its trim and the collar's lip, long strips. The collar's grain runs down it,
    evenly spaced round it (it wraps at the back); the front's is shoulders()'s, the back's straight down."""
    s = Surface(P, T); x, y, h = P[:, 0] - MIRROR_X, P[:, 1], P[:, 2]
    if h.min() > COLLAR_FROM:
        if (s.N[:, 2] * s.A).sum() > 0.35 * s.A.sum():  # its lip: narrow planes, along them
            return None
        return h, COLLAR[1] * np.arctan2(x, COLLAR[0] - y)
    if s.long > STRIP:
        return None
    if (s.N[:, 1] * s.A).sum() < 0:
        return shoulders(s, x, h)
    return 0.8 * h - 0.6 * y, x


def shoulders(s, x, h):
    """The sweater's front: along the trim's line on each side, as the trim's own grain runs above it, and between the two the
    smoothest field there is. Directions here are arrows, from the left arm up over the chest and down the right one: as
    plain lines both arms pull the chest upright, and the grain swirled where that met the shoulders'. (Straight down, as it
    was, it stood against the shoulder's own like a comb.)"""
    a, b = s.bv[:, 0], s.bv[:, 1]; m = len(s.T)
    trim = (np.minimum(abs(x[a]), abs(x[b])) > TRIM_FROM - 0.01) & (np.maximum(h[a], h[b]) > h.min() + 0.01)
    if trim.sum() < 40:
        raise SystemExit("brush UVs: the sweater has changed: %d edges on its front's trim" % trim.sum())
    e = s.P[b] - s.P[a]; mid = (x[a] + x[b]) / 2
    way = np.sign(e[:, 0] + np.where(mid > 0, -1, 1) * e[:, 2])  # rightward, up on the left and down on the right
    w = np.where(trim, s.bw, 0.0); d = w * s.bd * way
    z = solve_links(1e-9 + np.bincount(s.ea, s.w, m) + np.bincount(s.eb, s.w, m) + np.bincount(s.bt, w, m), s.ea, s.eb, s.w * s.rot,
                    np.bincount(s.bt, d.real, m) + 1j * np.bincount(s.bt, d.imag, m), s.flat([1.0, 0.0, 0.0]).astype(complex), 4000, 1e-9)
    if np.abs(z).min() < 0.02:
        raise SystemExit("brush UVs: the sweater's front has a place without a direction (%.3f)" % np.abs(z).min())
    s.guides = trim.astype(float); z = z / np.abs(z)
    return s.solve(z, True), s.solve(z, False)


def ledges(bm, joined):
    """The strips of the sweater's back that show over the shoulders from the front, LEDGE rows from the trim's edge. Their
    grain follows the shoulder, as the trim's does: straight down like the rest of the back, it crossed them like a comb."""
    back = set(max(surfaces(bm, joined), key=len))
    row, out = {f for f in back if not all(e.smooth for e in f.edges)}, set()
    for _ in range(LEDGE):
        out |= row; row = {g for f in row for e in f.edges for g in e.link_faces if g in back} - out
    return out


def surfaces(bm, joined):
    """Faces grouped across the edges for which joined(edge, face, face)."""
    seen, out = set(), []
    for f in bm.faces:
        if f in seen:
            continue
        comp, stack = [], [f]; seen.add(f)
        while stack:
            x = stack.pop(); comp.append(x)
            for e in x.edges:
                if len(e.link_faces) == 2:
                    g = e.link_faces[0] if e.link_faces[1] is x else e.link_faces[1]
                    if g not in seen and joined(e, x, g):
                        seen.add(g); stack.append(g)
        out.append(comp)
    return out


def apply(ob=None, seed=7):
    """Writes the layer on the face, the hair and the sweater (or on ob alone). Returns UNITS."""
    if ob is None:
        for name in ('Face', 'Hair', 'Sweater'):
            apply(bpy.data.objects[name], seed)
        return UNITS
    kind, me, M = ob.name, ob.data, ob.matrix_world
    bm = bmesh.new(); bm.from_mesh(me)
    # before any loop is held: adding a layer moves them
    bl = bm.loops.layers.uv.get(LAYER) or bm.loops.layers.uv.new(LAYER)
    uvl = bm.loops.layers.uv['UVMap']
    tris_of = {}
    for t in bm.calc_loop_triangles():
        tris_of.setdefault(t[0].face, []).append(t)

    def same_uvs(e, f, g):
        at = lambda x, v: next(l for l in x.loops if l.vert is v)[uvl].uv
        return all((at(f, v) - at(g, v)).length < 1e-6 for v in e.verts)
    joined = {'Face': lambda e, f, g: e.smooth, 'Hair': same_uvs,
              'Sweater': lambda e, f, g: e.smooth and not e.seam}[kind]
    if kind == 'Sweater':
        cloth_, ledge = joined, ledges(bm, joined)
        joined = lambda e, f, g: cloth_(e, f, g) and (f in ledge) == (g in ledge)
    layouts, round_, found, torn = [], [], [], 0.0
    for faces in surfaces(bm, joined):
        tris = [t for f in faces for t in tris_of[f]]
        ix = {}
        T = np.array([[ix.setdefault(l.vert, len(ix)) for l in t] for t in tris])
        P = np.array([tuple(M @ v.co) for v in ix])
        lean = np.array([0.0, 0.0, 1.0])
        if kind == 'Hair':  # along the strand: which way U runs in its own UVs
            uv = np.array([[tuple(l[uvl].uv) for l in t] for t in tris])
            a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
            e1, e2 = P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]
            lean = unit((e1 * b[:, 1:] - e2 * a[:, 1:]) * np.sign(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0])[:, None])
        elif kind == 'Sweater':
            down = cloth(P, T)
            if down:
                u, v = down; layouts.append((faces, ix, u - u.min(), v - v.min(), 0.0)); continue
            c = P[T].mean(1); lean = np.array([0.0, 0.0, -1.0]) + OUTWARD * unit((c - np.array([MIRROR_X, 0, 0])) * [1, 1, 0])
            if P[:, 2].min() > COLLAR_FROM:  # the lip: round the collar
                lean = unit(np.cross([0.0, 0.0, 1.0], (c - np.array([MIRROR_X, COLLAR[0], 0])) * [1, 1, 0]))
        how = None
        if kind == 'Face':
            w = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1)
            c = (P[T].mean(1) * w[:, None]).sum(0) / max(w.sum(), 1e-9); c[0] = abs(c[0] - MIRROR_X)
            how = next((m for at, _, m in BY_HAND if len(P) > 12 and np.abs(c - at).max() < 0.25), None)
            if how:
                found.append(how)
        if how == 'rings':
            round_.append((faces, ix, rings(P, T) + RINGS_AT)); continue
        if how == 'edge':
            u, v = edge(P, T); layouts.append((faces, ix, u - u.min(), v - v.min(), 0.0)); continue
        if how == 'neck':
            u, v = neck(P, T); layouts.append((faces, ix, u - u.min(), v - v.min(), DEEPER)); continue
        u, v, tear = lay_out(P, T, kind, lean, how == 'straight'); torn += tear
        layouts.append((faces, ix, u - u.min(), v - v.min(), 0.0))
    # Into the texture's square: one scale for all (UNITS model units across it), each surface at its own random place, so
    # neighbours' streaks don't line up (the texture tiles: they may overlap). The site reads the layer in model units,
    # so UNITS is fixed (brushedMetal.js BRUSH_UV_UNITS).
    span = max(max(u.max(), v.max()) for _, _, u, v, _ in layouts)
    for at, n, how in BY_HAND if kind == 'Face' else ():
        if found.count(how) != n:
            raise SystemExit('brush UVs: %d of %d surfaces found for %r (BY_HAND)' % (found.count(how), n, how))
    if span > DEEPER:
        raise SystemExit('brush UVs: a surface spans %.1f model units, more than DEEPER (%g)' % (span, DEEPER))
    rnd = random.Random(seed)
    for faces, ix, u, v, at in layouts:
        ou, ov = at + rnd.uniform(0, (UNITS if at else DEEPER) - at - u.max()), rnd.uniform(0, RINGS_FROM - v.max())
        for f in faces:
            for l in f.loops:
                i = ix[l.vert]; l[bl].uv = ((u[i] + ou) / UNITS, (v[i] + ov) / UNITS)
    for faces, ix, q in round_:
        for f in faces:
            for l in f.loops:
                l[bl].uv = tuple(q[ix[l.vert]] / UNITS)
    bm.to_mesh(me); bm.free()
    me.uv_layers.active = me.uv_layers['UVMap']
    me.uv_layers['UVMap'].active_render = True
    print('brush UVs on %s: %d surfaces, torn along %.1f model units; widest %.1f of %g' % (kind, len(layouts), torn, span, UNITS))
    return UNITS


if __name__ == '__main__':
    apply()
    bpy.ops.wm.save_mainfile()
