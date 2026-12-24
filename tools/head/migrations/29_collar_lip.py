"""The collar's lip with its thickness back (2026-12-24). Subdivided (migrations/27), the lip had drawn in to a point: the walls
met in a line, as thin as paper. It is a real edge again, THICK across: cut like the head's own planes, flat on top with a crisp
chamfer on each side. (Rounded corners came first: too curvy, the user said, they had lost all geometric touch.)

    blender -b blender_head/head_v2.blend --python tools/head/migrations/29_collar_lip.py -- [--out X.blend] [--thick 0.40] [--cut 0.12]

- The wall inside stays where it was, as the throat is just behind it; the outside moves out, less and less down to REACH.
- The sweater itself runs over the lip to its inner chamfer; its black lining starts there. They met on the
  lip's crown, where the lining drew a dark line in light mode. No further in: the lights behind the neck shine there, and
  the sweater's sheen caught them as an orange glow, which the lining doesn't have.
- Between the trim's two lines on each side the lip runs straight, a flat panel with a corner at either line; the front and
  the back stay one clean curve. The corners stand out a little for it, so the wall inside keeps clear of the neck.
- The old top rows shared a texel and a half, so nothing baked there could show. The lip is laid out afresh in the collar's
  hole in the middle of the texture (TEXELS), and the collar's colour in dark mode's paint is carried on over it, to black
  on the flat top: shade. Writes textures/dark/Sweater.png too (--paint: elsewhere).
Then bake the light theme's sweater again (themes.py bake light) and npm run head:build -- --grown Sweater.
"""
import bpy, bmesh, sys, os, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); sys.path.insert(0, os.path.join(os.getcwd(), 'site/tools/head'))
import headlib

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda k, d: args[args.index(k) + 1] if k in args else d
THICK, CUT = float(opt('--thick', 0.40)), float(opt('--cut', 0.12))
REACH = 2.6        # how far down the outside moves (units; the head is about 24 tall)
AXIS = (-0.48, -0.4)
SPREAD = 1.5       # columns: how far round the collar its shape is evened out
unit = lambda a: a / np.linalg.norm(a, axis=-1, keepdims=True)
sweater, lining = bpy.data.objects['Sweater'], bpy.data.objects['Sweater_Black']
if len(sweater.data.vertices) != 2616 or len(lining.data.vertices) != 504:
    raise SystemExit('not the sweater migrations/27 left')


def columns(bm):
    """The points down from the top border, column by column, in order round the collar."""
    border = [e for e in bm.edges if e.is_boundary]
    top = {}
    for e in border:
        for v in e.verts:
            top.setdefault(v, []).append(e)
    loops, left = [], set(top)
    while left:
        v = left.pop(); ring = [v]; e = top[v][0]
        while True:
            v = e.other_vert(v)
            if v is ring[0]:
                break
            ring.append(v); left.discard(v); e = next(x for x in top[v] if x is not e)
        loops.append(ring)
    ring = max(loops, key=lambda r: sum(v.co.z for v in r) / len(r))
    turn = lambda v: math.atan2(v.co.x - AXIS[0], AXIS[1] - v.co.y)
    ring.sort(key=turn)
    out = []
    for v in ring:
        col, e = [v], next(x for x in v.link_edges if not x.is_boundary)
        while True:
            v = e.other_vert(v); col.append(v)
            on = [x for x in v.link_edges if x is not e and not set(x.link_faces) & set(e.link_faces)]
            if len(on) != 1 or len(v.link_edges) != 4 or len(col) > 12:
                break
            e = on[0]
        out.append(col)
    return out


def even(a):
    """Evened out round the collar."""
    k = np.arange(-6, 7); w = np.exp(-(k / SPREAD) ** 2 / 2); w /= w.sum()
    return sum(q * np.roll(a, i, axis=0) for i, q in zip(k, w))


bo, bi = bmesh.new(), bmesh.new()
bo.from_mesh(sweater.data); bi.from_mesh(lining.data)
co, ci = columns(bo), columns(bi)
rows, inner = min(map(len, co)), min(map(len, ci)); n = len(co)
co, ci = [c[:rows] for c in co], [c[:inner] for c in ci]
O, I = (np.array([[v.co[:] for v in c] for c in q]) for q in (co, ci))
assert n == len(ci) == 56 and np.abs(O[:, 0] - I[:, 0]).max() < 1e-3
crown = O[:, 0]
print('%d columns; rows outside %s, inside %s' % (n, np.linalg.norm(O - crown[:, None], axis=2).mean(0).round(2), np.linalg.norm(I - crown[:, None], axis=2).mean(0).round(2)))


def at(P, depth):
    """Each column's point this far down from the crown."""
    d = np.linalg.norm(P - crown[:, None], axis=2)
    return np.array([[np.interp(depth, d[i], P[i, :, k]) for k in range(3)] for i in range(n)])


# Each column's own directions: up the wall, along the lip, and out through the wall.
up = unit(even(unit(at(O, 0.5) + at(I, 0.5) - at(O, 1.3) - at(I, 1.3))))
along = unit(np.roll(crown, -1, 0) - np.roll(crown, 1, 0))
out = np.cross(along, up); out = unit(out)
flat = crown - [AXIS[0], AXIS[1], 0]; flat[:, 2] = 0
if (out * flat).sum() < 0:
    out = -out
off = lambda P, d: ((P - crown) * d).sum(-1)
A = at(I, 0.45); lean = (at(I, 0.45) - at(I, 0.9)); lean = off(lean + crown, out) / off(lean + crown, up)  # the wall inside, run on up
inside = lambda s: even(off(A, out) + lean * 0.6 * (-off(A, up) - s))[:, None] * out  # (0.6: it straightens a little)
base = even(crown)                                                    # (the crown's own small steps go)
base = crown + ((base - crown) * up).sum(1, keepdims=True) * up
P = lambda s, across: base - s * up + inside(s) + across * out         # s: down from the top, across: from the wall inside

lip = []   # from the wall outside, over the top, to the wall inside: (down, across)
for down, across in ((0.34, 0), (0.23, 0), (CUT, 0), (0, CUT)):
    lip.append((down, THICK - across))
new = [(0.0, CUT)]

# The outside: its first two rows are the chamfer's edges now, the next two the wall under it; the ones below move out to meet it.
want = P(0.40, THICK); move = even(((want - at(O, 0.40)) * out).sum(1))
ease = lambda s: 1 - (lambda k: k * k * (3 - 2 * k))(np.clip((s - 0.35) / (REACH - 0.35), 0, 1))
print('the outside moves out by %.2f to %.2f' % (move.min(), move.max()))
O2 = O.copy()
for r in range(rows):
    if r < 4:
        s, x = lip[3 - r]; O2[:, r] = P(s, x)
    else:
        s = -((O[:, r] - crown) * up).sum(1)
        O2[:, r] = O[:, r] + (move * ease(s))[:, None] * out
if rows > 5:  # the row below the corner halfway between it and the next, on the wall's line
    O2[:, 4] = 0.5 * O2[:, 4] + 0.5 * (O2[:, 3] + (O2[:, 5] - O2[:, 3]) * 0.35)
N = [P(s, x) for s, x in new]
# The lining: the inner chamfer, then its rows spread evenly to where they are deep enough already.
I2 = I.copy(); foot = 5
I2[:, 0] = N[-1]; I2[:, 1] = start = P(CUT, 0)
for r in range(2, foot):
    k = (r - 1) / (foot - 1)
    line = start * (1 - k) + I[:, foot] * k
    d = np.linalg.norm(start - crown, axis=1) * (1 - k) + np.linalg.norm(I[:, foot] - crown, axis=1) * k
    was = np.array([[np.interp(d[i], np.linalg.norm(I[i] - crown[i], axis=1), I[i, :, j]) for j in range(3)] for i in range(n)])
    w = np.clip((d - 0.12) / 0.4, 0, 1)[:, None]
    I2[:, r] = line * (1 - w) + was * w

# The flat panels at the sides (all of it at the lip, none at PANEL down).
PANEL = 2.2
down = lambda i, r: next(e for e in co[i][r].link_edges if e.other_vert(co[i][r]) is co[i][r + 1])
crisp = [i for i in range(n) if any(not down(i, r).smooth for r in range(rows - 1))]
print('crisp', [(i, [r for r in range(rows - 1) if not down(i, r).smooth]) for i in crisp])
pairs = [(a, (b - a) % n) for a, b in zip(crisp, crisp[1:] + crisp[:1]) if (b - a) % n <= 6]
print('panels', [(a, a + m) for a, m in pairs]); assert len(pairs) == 2
def flatten(Q, share):
    """Q: a ring of points, share: how flat, per point."""
    R = Q.copy()
    for a, m in pairs:
        ix = [(a + k) % n for k in range(m + 1)]; A0, B0 = Q[ix[0]], Q[ix[-1]]
        bulge = max(((Q[i] - (A0 + (B0 - A0) * k / m)) * out[i]).sum() for k, i in enumerate(ix))
        a2, b2 = A0 + out[ix[0]] * bulge * 0.9, B0 + out[ix[-1]] * bulge * 0.9
        for k, i in enumerate(ix):
            R[i] = a2 + (b2 - a2) * k / m
        for far, part in ((1, 0.45), (2, 0.12)):  # the curve on either side runs up to the corner
            for i in ((ix[0] - far) % n, (ix[-1] + far) % n):
                R[i] = Q[i] + out[i] * bulge * 0.9 * part
    return Q + (R - Q) * share[:, None]
def depth(Q):
    k = np.clip(-((Q - base) * up).sum(1) / PANEL, 0, 1); return 1 - k * k * (3 - 2 * k)
for r in range(rows):
    O2[:, r] = flatten(O2[:, r], depth(O2[:, r]))
N = [flatten(q, np.ones(n)) for q in N]
for r in range(foot):
    I2[:, r] = flatten(I2[:, r], depth(I2[:, r]))

# The sweater's UVs down each strip of faces, by length, before anything moves.
uv = bo.loops.layers.uv.active; dl = bo.verts.layers.deform.active; strips = []
for i in range(n):
    j = (i + 1) % n; ends = []
    for r in range(rows - 1):
        f = next(f for f in co[i][r].link_faces if co[j][r] in f.verts and co[i][r + 1] in f.verts)
        loop = {l.vert: l for l in f.loops}; ends.append([loop[v] for v in (co[i][r], co[j][r], co[i][r + 1], co[j][r + 1])])
    side = [np.array([ends[0][q][uv].uv[:]] + [e[q + 2][uv].uv[:] for e in ends]) for q in (0, 1)]
    strips.append((ends, side))

HOLE = np.mean([side[0][0] for _e, side in strips], axis=0)
TEXELS = {3: 2, 2: 4, 1: 6, 0: 11, -1: 17}  # how far in from the fifth row each row of the lip lies (of 512 across; -1: the new one)
print('the hole: middle %s, radius %.3f' % (HOLE.round(3), min(np.linalg.norm(side[0][0] - HOLE) for _e, side in strips)))
rings = [[bo.verts.new(p) for p in ring] for ring in N]
for ring in rings:
    for i, v in enumerate(ring):
        for g, w in co[i][0][dl].items():
            v[dl][g] = w
for i in range(n):
    for r in range(rows):
        co[i][r].co = O2[i, r]
    for r in range(inner):
        ci[i][r].co = I2[i, r]
whole = [[ring[i] for ring in reversed(rings)] + co[i] for i in range(n)]  # each column, from inside over the lip and down
for i in range(n):
    j = (i + 1) % n; ends, side = strips[i]
    flip = ends[0][0].link_loop_next.vert is co[j][0]  # which way round the faces go
    for r in range(len(rings)):
        a, b, c, d = whole[i][r], whole[j][r], whole[j][r + 1], whole[i][r + 1]
        f = bo.faces.new((a, b, c, d) if flip else (d, c, b, a))
        f.smooth = True; f.material_index = ends[0][0].face.material_index
    assert len(rings) == 1
    for q, col in ((0, i), (1, j)):
        inward = HOLE - side[q][4]; inward /= np.linalg.norm(inward)
        place = {whole[col][r + 1]: side[q][4] + inward * t / 512 for r, t in TEXELS.items()}
        for r in range(4 + 1):
            f = next(f for f in whole[i][r].link_faces if whole[j][r] in f.verts and whole[i][r + 1] in f.verts)
            for l in f.loops:
                if l.vert in place: l[uv].uv = place[l.vert]
top = set(v for ring in rings for v in ring) | {c[0] for c in co}
for r in (0, 1):  # the chamfer's two edges, crisp
    for i in range(n):
        next(e for e in co[i][r].link_edges if e.other_vert(co[i][r]) is co[(i + 1) % n][r]).smooth = False
for i in crisp:  # and the panels' corners, on over the top
    next(e for e in co[i][0].link_edges if e.other_vert(co[i][0]) is rings[0][i]).smooth = False
    for r in range(rows - 1):
        down(i, r).smooth = False
bo.normal_update()
over = [f for f in bo.faces if all(v in top for v in f.verts)]
assert sum(f.normal.z > 0 for f in over) > 0.6 * len(over), 'the lip faces down'
for bm, ob in ((bo, sweater), (bi, lining)):
    bm.to_mesh(ob.data); bm.free(); ob.data.update(); assert not ob.data.validate()
loose = sum(not v.groups for v in sweater.data.vertices); assert not loose
print('sweater: %d points, %d faces' % (len(sweater.data.vertices), len(sweater.data.polygons)))

# Dark mode's paint: the collar's colour carried on over the lip.
master = os.path.join(os.path.dirname(bpy.data.filepath), 'textures', 'dark', 'Sweater.png'); master = opt('--from', master)
img = bpy.data.images.load(os.path.abspath(master), check_existing=False); img.colorspace_settings.name = 'sRGB'
w, h = img.size; px = headlib.pixels(img).copy(); old = px.copy()
a, t = np.meshgrid(np.linspace(0, 1, 160), np.linspace(0, TEXELS[-1] + 3, 260))
for _e, side in strips:
    edge = side[0][4] + (side[1][4] - side[0][4]) * a[..., None]
    inward = HOLE - edge; inward /= np.linalg.norm(inward, axis=2, keepdims=True)
    at_ = lambda p: (np.clip((p[..., 1] * h).astype(int), 0, h - 1), np.clip((p[..., 0] * w).astype(int), 0, w - 1))
    shade = np.clip(1 - (t - TEXELS[0]) / 2, 0, 1)[..., None]
    px[at_(edge + inward * t[..., None] / 512)] = np.concatenate([old[at_(edge)][..., :3] * shade, np.ones_like(shade)], 2)
paint = bpy.data.images.new('Sweater dark', w, h, alpha=True); paint.pixels.foreach_set(px.astype(np.float32).ravel())
paint.filepath_raw = os.path.abspath(opt('--paint', master)); paint.file_format = 'PNG'; paint.save()
bpy.data.images.remove(paint); bpy.data.images.remove(img)
bpy.data.collections['Theme Light']['bake_chamfer_light'] = 0.18  # themes.py paint_chamfer(): else the chamfer bakes in the wall's shade
if __name__ == '__main__':
    path = opt('--out', None)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(path)) if path else bpy.ops.wm.save_mainfile()
    print('saved', bpy.data.filepath)
