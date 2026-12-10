"""head_v2.blend: the nostrils cleaned up: rounded openings, no hard edges, no cracks (2026-12-11).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/20_nostril_cleanup.py -- [--dry-run] [--out PATH]

Each nostril is a short funnel from its opening (under the nose) up to a hole inside, built of 40-vertex rings. Its
cross-section was a lens with a hard corner on the inner side (a fold of about 78 degrees down the whole funnel,
marked sharp, carrying on along the top of the opening as a hard edge), and at that corner the surface had a crack
(a hole of 5 vertices on the left, 3 on the right). Seen from below the opening came to a sharp point at the inner
end, and its rim drew a hard line.
- The cracks are filled (new faces take their vertices' UVs and colours).
- The sharp marks on the funnel and its rim (within RIM_RINGS rings of the inner hole) are cleared.
- Each ring of the funnel is faired along itself (Taubin smoothing: the outline keeps its size and overall shape,
  its corner rounds off), fully on the funnel and fading out at the rim.
- The funnel, the rim and the nose round them (within OUTER rings) are relaxed in 3D, fading out to nothing at the
  edge of that area, so the rim's profile rounds off; vertices on the remaining creases and the hole's edge stay.
- Corner normals there are the smooth ones of the new surface (blended into the authored ones at the edge).
Dark mode's shadow mask is rebuilt (themes.py mask). Light mode must be rebaked afterwards (themes.py bake light).
Saves in place; --out saves a copy instead, as a trial.
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRY = '--dry-run' in argv
OUT = argv[argv.index('--out') + 1] if '--out' in argv else None
arg = lambda k, d: type(d)(argv[argv.index(k) + 1]) if k in argv else d

MID = -0.476
RIM_RINGS = arg('--rim', 9)        # the opening's rim: sharp marks cleared up to this ring (0 = the inner hole's edge)
CORNER_R = arg('--corner-r', 0.35)  # and CORNER_RINGS rings further, this near the opening's corners
CORNER_RINGS = arg('--corner-rings', 2)
RING_FULL = arg('--ring-full', 9)  # rings faired fully up to this one...
RING_ZERO = arg('--ring-zero', 12)  # ...fading to none here
RING_STEPS = arg('--ring-steps', 80)
OUTER = arg('--outer', 16)         # the 3D relax reaches this ring, fading out from FADE
FADE = arg('--fade', 12)
STEPS = arg('--steps', 40)
LAMBDA, MU = 0.5, -0.53

ob = bpy.data.objects['Face']
me = ob.data
M = ob.matrix_world

n_old = np.empty(len(me.loops) * 3, np.float32)
me.corner_normals.foreach_get('vector', n_old)
me.attributes.new('mig20_normal', 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', n_old)

bm = bmesh.new(); bm.from_mesh(me)
bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
uvl = bm.loops.layers.uv['UVMap']
cols = list(bm.loops.layers.color.values())
nl = bm.loops.layers.float_vector['mig20_normal']


def boundary_loops():
    seen, out = set(), []
    for e in bm.edges:
        if not e.is_boundary or e in seen:
            continue
        comp, stack = [], [e]; seen.add(e)
        while stack:
            x = stack.pop(); comp.append(x)
            for v in x.verts:
                for e2 in v.link_edges:
                    if e2.is_boundary and e2 not in seen:
                        seen.add(e2); stack.append(e2)
        vs = {v for x in comp for v in x.verts}
        c = sum((M @ v.co for v in vs), Vector()) / len(vs)
        out.append((comp, vs, c))
    return out


def turn(a, b, c):
    return math.degrees((b.co - a.co).angle(c.co - b.co))


# ---------------------------------------------------------------- the funnels' inner holes and the cracks
tubes, cracks = {}, []
for comp, vs, c in boundary_loops():
    if c.y < -10 and 16.2 < c.z < 16.8 and 0.5 < abs(c.x - MID) < 1.2 and len(vs) >= 30:
        tubes['L' if c.x > MID else 'R'] = vs
    elif c.y < -11.3 and 15.8 < c.z < 16.5 and 0.5 < abs(c.x - MID) < 1.2 and len(vs) <= 6:
        cracks.append(comp)
assert set(tubes) == {'L', 'R'}, 'expected a funnel each side, found %s' % sorted(tubes)
print('cracks: %s vertices' % [len(c) for c in cracks])

# ---------------------------------------------------------------- 1. fill the cracks
for comp in cracks:
    vs = {v for x in comp for v in x.verts}
    # each vertex's UV, colour and normal as its existing corners have them
    # The crack runs along a UV seam: each vertex has a UV on either side. Take, for every vertex, its UV on the
    # side of one face bordering the crack (the one nearest that face's UVs), so the filled faces stay small in the
    # texture. (Mixing sides stretched a filled face across the texture, and the light bake painted its colour as a
    # long streak over the lip and cheek.)
    ref = next(iter(comp)).link_faces[0]
    at = sum((l[uvl].uv for l in ref.loops), Vector((0, 0))) / len(ref.loops)
    keep = {}
    for v in vs:
        l = min(v.link_loops, key=lambda l: (l[uvl].uv - at).length)
        keep[v] = (l[uvl].uv.copy(), [l[c] for c in cols], Vector(l[nl]))
    res = bmesh.ops.contextual_create(bm, geom=comp, mat_nr=ref.material_index, use_smooth=True)
    new = [f for f in res['faces']]
    if any(len(f.verts) > 3 for f in new):
        new = bmesh.ops.triangulate(bm, faces=new, quad_method='BEAUTY', ngon_method='BEAUTY')['faces']
    for f in new:
        f.smooth = True
        f.normal_update()
        if f.normal.dot(ref.normal) < 0:
            f.normal_flip()
        for l in f.loops:
            uv, cc, nn = keep[l.vert]
            l[uvl].uv = uv
            for c, val in zip(cols, cc):
                l[c] = val
            l[nl] = nn
    span = max(max((a[uvl].uv - b[uvl].uv).length for a in f.loops for b in f.loops) for f in new)
    print('crack of %d vertices filled with %d faces; largest UV span %.4f' % (len(vs), len(new), span))
    assert span < 0.02, 'a filled face spans %.3f of the texture' % span
bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()

# ---------------------------------------------------------------- rings: graph distance from each funnel's hole
dist = {}
for s, vs in tubes.items():
    d = {v: 0 for v in vs}; front = list(vs)
    while front:
        nxt = []
        for v in front:
            if d[v] >= OUTER:
                continue
            for e in v.link_edges:
                u = e.other_vert(v)
                if u not in d:
                    d[u] = d[v] + 1; nxt.append(u)
        front = nxt
    for v, k in d.items():
        dist[v] = min(k, dist.get(v, 99))


def rings_fold():
    out = []
    for e in bm.edges:
        a, b = (dist.get(v) for v in e.verts)
        if a is not None and b is not None and max(a, b) <= RIM_RINGS + 1 and len(e.link_faces) == 2:
            out.append(math.degrees(e.calc_face_angle()))
    return max(out), float(np.mean(out))


before_fold = rings_fold()
start = {v: v.co.copy() for v in dist}

# ---------------------------------------------------------------- 2. clear the sharp marks on the funnel and rim
# On the funnel and the opening's rim (up to RIM_RINGS), and CORNER_RINGS further round the opening's two corners (where
# the funnel's corner creases reach the rim): the nose's own creases beyond (the tip's plate, the wing) stay.
corners = [v for v, d in dist.items() if d == RIM_RINGS and any(
    not e.smooth and dist.get(e.other_vert(v)) == RIM_RINGS - 1 and math.degrees(e.calc_face_angle(0)) > 60
    for e in v.link_edges)]
print('opening corners: %s' % [tuple(round(x, 2) for x in M @ v.co) for v in corners])


def clear_here(e):
    d = [dist.get(v, 99) for v in e.verts]
    if max(d) <= RIM_RINGS:
        return True
    mid = (e.verts[0].co + e.verts[1].co) / 2
    return max(d) <= RIM_RINGS + CORNER_RINGS and any((mid - c.co).length < CORNER_R for c in corners)


cleared = 0
for e in bm.edges:
    if not e.smooth and clear_here(e):
        e.smooth = True; cleared += 1
print('sharp edges cleared: %d' % cleared)


def taubin(points, nbrs, steps, weight):
    for _ in range(steps):
        for k in (LAMBDA, MU):
            step = {}
            for v in points:
                nb = nbrs[v]
                step[v] = (sum((u.co for u in nb), Vector()) / len(nb) - v.co) * (k * weight[v])
            for v, d in step.items():
                v.co += d


def smoothstep(a, b, x):
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- 3. fair each ring along itself
ring_nbrs, ring_w = {}, {}
for k in range(0, RING_ZERO):
    ring = [v for v, d in dist.items() if d == k]
    nb = {v: [e.other_vert(v) for e in v.link_edges if dist.get(e.other_vert(v)) == k] for v in ring}
    if not ring or any(len(x) != 2 for x in nb.values()):
        print('ring %d is not a single loop; not faired' % k)
        continue
    w = 1 - smoothstep(RING_FULL, RING_ZERO, k)
    for v in ring:
        ring_nbrs[v] = nb[v]; ring_w[v] = w
def ring_turns():
    t = {}
    for v in ring_nbrs:
        k = dist[v]; t[k] = max(t.get(k, 0), turn(ring_nbrs[v][0], v, ring_nbrs[v][1]))
    return t


tb = ring_turns()
taubin(list(ring_nbrs), ring_nbrs, RING_STEPS, ring_w)
ta = ring_turns()
print('rings faired (%d vertices), sharpest turn per ring: %s' % (
    len(ring_nbrs), ', '.join('%d: %.0f -> %.0f' % (k, tb[k], ta[k]) for k in sorted(tb))))

# ---------------------------------------------------------------- 4. relax the funnel, the rim and round them in 3D
free = [v for v, d in dist.items() if d >= 1 and d < OUTER and not v.is_boundary
        and all(e.smooth for e in v.link_edges) and all(len(e.link_faces) == 2 for e in v.link_edges)]
nbrs = {v: [e.other_vert(v) for e in v.link_edges] for v in free}
wt = {v: 1 - smoothstep(FADE, OUTER, dist[v]) for v in free}
taubin(free, nbrs, STEPS, wt)
for f in bm.faces:
    f.normal_update()
after_fold = rings_fold()
moves = [(v.co - p).length for v, p in start.items()]
print('funnel and rim: sharpest fold %.0f -> %.0f deg, mean %.1f -> %.1f; largest move %.3f' % (
    before_fold[0], after_fold[0], before_fold[1], after_fold[1], max(moves)))

# ---------------------------------------------------------------- 5. corner normals
dist_i = {v.index: d for v, d in dist.items()}
bm.to_mesh(me); bm.free()
me.update()
tmp = me.copy()
if 'custom_normal' in tmp.attributes:
    tmp.attributes.remove(tmp.attributes['custom_normal'])
auto = np.empty(len(tmp.loops) * 3, np.float32); tmp.corner_normals.foreach_get('vector', auto)
bpy.data.meshes.remove(tmp)
auto = auto.reshape(-1, 3)
kept = np.empty(len(me.loops) * 3, np.float32); me.attributes['mig20_normal'].data.foreach_get('vector', kept)
kept = kept.reshape(-1, 3)
me.attributes.remove(me.attributes['mig20_normal'])
corner_vert = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', corner_vert)
w = np.array([1 - smoothstep(OUTER - 2, OUTER, dist_i.get(int(i), 99)) for i in corner_vert])[:, None]
n = kept * (1 - w) + auto * w
n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
me.normals_split_custom_set(n.tolist())
me.update()

if OUT and not DRY:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT), copy=True)
    print('saved', OUT)
elif not DRY:
    import themes
    themes.rebuild_mask()
    bpy.ops.wm.save_mainfile()
    print('saved', bpy.data.filepath)
