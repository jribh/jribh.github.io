"""head_v2.blend: UVs with a direction, for brushed metal, and hair islands cut at the creases (2026-12-09).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/12_uv_directions.py -- [--dry-run] [--no-textures] [--layouts DIR] [--out PATH] [--tex-out DIR]

Brushed metal runs along U on the site (a streak texture tiled over the UVs), so U must mean something:
- Hair: the strands' creases (where a strand's top meets its sides: the edges where its shading splits) become seams,
  so a crease no longer runs diagonally through the texels of one strip, which baked as a staircase along the strands'
  front edges. A crease that stops partway along a surface is left out: as a slit, the unwrap splayed it open into
  branching webs. Islands that are grids of quads are laid out straight (Follow Active Quads); the rest are
  straightened along their strand (each vertex placed by how far along its bone chain it lies, and how far from the
  island's centre line); one that comes out folded, torn or stretched keeps its unwrap. Islands that still sprawl
  (a strand's top and sides joined where a crease fades out) are cut into sides (faces within SIDE_ANGLE of each
  other) and then at their folds, and straightened again. Every island is then turned so U runs along the strand:
  the direction of the bones its vertices follow (each strand has its own chain in "Hair Armature").
- Face: the same islands as before, each turned so that U runs up the face (world +Z, as each island lies).
Packing: islands keep one texel density per mesh, except hair islands the site's camera never sees (no ray towards
it escapes the head, over the look-around), which get HIDDEN_SCALE of it. Blender's packer left two thirds of the
texture empty with hundreds of long strips it may not turn, so the islands are packed here, as they lie: a skyline
on their actual outlines, longest first, at the largest scale that fits.
Textures follow (unless --no-textures): the dark masters (Face, Hair, and the shadow mask's hand-made design) are
moved onto the new layout by baking them through the old one (headlib.transfer); dark mode's shadow mask is rebuilt
from the design (themes.py mask). Light mode must be rebaked afterwards (themes.py bake light).
Saves in place unless --out or --dry-run is given.
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import headlib

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRY = '--dry-run' in argv
TEXTURES = '--no-textures' not in argv
LAYOUTS = argv[argv.index('--layouts') + 1] if '--layouts' in argv else None
OUT = argv[argv.index('--out') + 1] if '--out' in argv else None
TEX_OUT = argv[argv.index('--tex-out') + 1] if '--tex-out' in argv else None  # textures elsewhere (a trial run)
MARGINS = {'Face': 0.004, 'Hair': 0.001}  # hair: 2 texels on the site; its strips are thin
ROOT = os.path.dirname(bpy.data.filepath)
DARK = os.path.join(ROOT, 'textures', 'dark')


def select_only(ob):
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects:
        o.select_set(o == ob)


def corner_normals(me):
    n = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get('vector', n)
    return n.reshape(-1, 3)


def islands(bm, uvl):
    """Faces joined across edges whose two sides share UVs."""
    def at(f, v):
        return next(l for l in f.loops if l.vert is v)
    seen, out = set(), []
    for f in bm.faces:
        if f in seen:
            continue
        comp, stack = [], [f]; seen.add(f)
        while stack:
            x = stack.pop(); comp.append(x)
            for l in x.loops:
                e = l.edge
                for g in e.link_faces:
                    if g in seen or g is x:
                        continue
                    if all((at(x, v)[uvl].uv - at(g, v)[uvl].uv).length < 1e-6 for v in e.verts):
                        seen.add(g); stack.append(g)
        out.append(comp)
    return out


def uv_jacobian_dir(f, uvl, d3):
    """The UV direction that a 3D direction d3 (in the face's plane) maps to on face f."""
    ls = f.loops
    p0, p1, p2 = ls[0].vert.co, ls[1].vert.co, ls[2].vert.co
    t0, t1, t2 = ls[0][uvl].uv, ls[1][uvl].uv, ls[2][uvl].uv
    e1, e2 = p1 - p0, p2 - p0
    a = np.array([[e1.dot(e1), e1.dot(e2)], [e1.dot(e2), e2.dot(e2)]])
    b = np.array([d3.dot(e1), d3.dot(e2)])
    try:
        k = np.linalg.solve(a, b)
    except np.linalg.LinAlgError:
        return None
    return (t1 - t0) * k[0] + (t2 - t0) * k[1]


def turn(comp, uvl, dirs):
    """Turn an island so the mean of its UV directions (each a 2D vector, weighted by its length; sign ignored)
    lies along +U."""
    s = c = 0.0
    for v in dirs:
        if v is None:
            continue
        L2 = v.x * v.x + v.y * v.y
        if L2 < 1e-20:
            continue
        a = math.atan2(v.y, v.x)
        s += math.sqrt(L2) * math.sin(2 * a); c += math.sqrt(L2) * math.cos(2 * a)
    if s == 0 and c == 0:
        return 0.0
    ang = 0.5 * math.atan2(s, c)
    loops = [l for f in comp for l in f.loops]
    ctr = sum((l[uvl].uv for l in loops), Vector((0, 0))) / len(loops)
    ca, sa = math.cos(-ang), math.sin(-ang)
    for l in loops:
        p = l[uvl].uv - ctr
        l[uvl].uv = Vector((ctr.x + ca * p.x - sa * p.y, ctr.y + sa * p.x + ca * p.y))
    return math.degrees(ang)


def strand_dirs(ob):
    """Per vertex, the direction (object space) of the bones it follows, weighted."""
    arm = next(m.object for m in ob.modifiers if m.type == 'ARMATURE')
    to_ob = ob.matrix_world.inverted().to_3x3() @ arm.matrix_world.to_3x3()
    bone_dir = {}
    for b in arm.data.bones:
        d = to_ob @ (b.tail_local - b.head_local)
        if d.length > 1e-8:
            bone_dir[b.name] = d.normalized()
    names = {g.index: g.name for g in ob.vertex_groups}
    out = []
    for v in ob.data.vertices:
        acc = Vector()
        for g in v.groups:
            d = bone_dir.get(names.get(g.group))
            if d is not None:
                acc += d * g.weight
        out.append(acc)
    return out


def flipped(comp, uvl):
    """Faces turned over in UV (against the island's majority)."""
    signs = []
    for f in comp:
        ls = f.loops
        a = 0.0
        for k in range(1, len(ls) - 1):
            a += (ls[k][uvl].uv - ls[0][uvl].uv).cross(ls[k + 1][uvl].uv - ls[0][uvl].uv)
        signs.append(a)
    pos = sum(1 for a in signs if a > 0); neg = sum(1 for a in signs if a < 0)
    return min(pos, neg)


def continuous(comp, uvl):
    """Within an island, every vertex has one UV."""
    seen = {}
    for f in comp:
        for l in f.loops:
            u = seen.setdefault(l.vert.index, l[uvl].uv.copy())
            if (u - l[uvl].uv).length > 1e-5:
                return False
    return True


def self_overlap(comp, uvl, res=160):
    """Share of an island's texels covered twice (it folds over itself), rasterised at res across its longer side."""
    P = [np.array([tuple(l[uvl].uv) for l in f.loops]) for f in comp]
    allp = np.concatenate(P); lo = allp.min(0); span = max((allp.max(0) - lo).max(), 1e-12)
    W, H = (np.ceil((allp.max(0) - lo) / span * res).astype(int) + 2)
    cnt = np.zeros((H, W), np.int16)
    for poly in P:
        q = (poly - lo) / span * res
        for k in range(1, len(q) - 1):
            tri = np.array([q[0], q[k], q[k + 1]])
            x0, y0 = np.maximum(np.floor(tri.min(0)).astype(int), 0); x1, y1 = np.ceil(tri.max(0)).astype(int) + 1
            xs, ys = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
            def sd(a, b):
                return (b[0] - a[0]) * (ys - a[1]) - (b[1] - a[1]) * (xs - a[0])
            s0, s1, s2 = sd(tri[0], tri[1]), sd(tri[1], tri[2]), sd(tri[2], tri[0])
            ins = ((s0 > 0) & (s1 > 0) & (s2 > 0)) | ((s0 < 0) & (s1 < 0) & (s2 < 0))
            cnt[y0:y1, x0:x1] += ins
    return float((cnt > 1).sum()) / max(float((cnt > 0).sum()), 1.0)


def stretch_ok(comp, uvl, limit=10.0):
    r = []
    for f in comp:
        ls = f.loops
        a = 0.0
        for k in range(1, len(ls) - 1):
            a += abs((ls[k][uvl].uv - ls[0][uvl].uv).cross(ls[k + 1][uvl].uv - ls[0][uvl].uv)) / 2
        A = f.calc_area()
        if A > 1e-9:
            r.append(a / A)
    if not r:
        return True
    r = np.array(r); m = np.median(r)
    return m > 0 and r.max() / m < limit and r.min() / m > 1 / limit


REASONS = {}


def straighten(ob, uvl_name='UVMap'):
    """Follow Active Quads on every island that is mostly quads; an island that comes out folded, torn or stretched
    keeps its unwrap. Triangles inside an island take the UVs of the quads round them."""
    me = ob.data
    select_only(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.context.tool_settings.use_uv_select_sync = False
    bm = bmesh.from_edit_mesh(me); bm.faces.ensure_lookup_table()
    uvl = bm.loops.layers.uv[uvl_name]
    comps = [[f.index for f in c] for c in islands(bm, uvl)]
    done = kept = 0
    for ids in comps:
        bm = bmesh.from_edit_mesh(me); bm.faces.ensure_lookup_table(); uvl = bm.loops.layers.uv[uvl_name]
        comp = [bm.faces[i] for i in ids]
        quads = [f for f in comp if len(f.verts) == 4]
        if len(quads) < 4 or len(quads) < 0.9 * len(comp):
            continue
        before = {l.index: l[uvl].uv.copy() for f in comp for l in f.loops}
        ctr = sum((f.calc_center_median() for f in comp), Vector()) / len(comp)
        act = min(quads, key=lambda f: (f.calc_center_median() - ctr).length)
        for f in bm.faces:
            f.select_set(False)
        for f in comp:
            f.select_set(True)
        bm.faces.active = act
        bmesh.update_edit_mesh(me)
        bpy.ops.uv.follow_active_quads(mode='LENGTH_AVERAGE')
        bm = bmesh.from_edit_mesh(me); bm.faces.ensure_lookup_table(); uvl = bm.loops.layers.uv[uvl_name]
        comp = [bm.faces[i] for i in ids]
        at = {}
        for f in comp:
            if len(f.verts) == 4:
                for l in f.loops:
                    at.setdefault(l.vert.index, l[uvl].uv.copy())
        ok = True
        for f in comp:
            if len(f.verts) != 4:
                for l in f.loops:
                    if l.vert.index in at:
                        l[uvl].uv = at[l.vert.index]
                    else:
                        ok = False
        why = ('tri' if not ok else 'torn' if not continuous(comp, uvl) else 'folded' if flipped(comp, uvl) or self_overlap(comp, uvl) >= 0.002 else
               'stretched' if not stretch_ok(comp, uvl) else None)
        if why is None:
            done += 1
        else:
            for f in comp:
                for l in f.loops:
                    l[uvl].uv = before[l.index]
            kept += 1
            REASONS[why] = REASONS.get(why, 0) + 1
        bmesh.update_edit_mesh(me)
    bpy.ops.object.mode_set(mode='OBJECT')
    return done, kept


def visible_faces(ob):
    """Faces the site's camera can see in some pose: a ray from the face towards the camera, over the head's
    look-around (yaw and pitch up to 30 degrees), escapes the head (hair, face and sweater at rest)."""
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    vs, ps = [], []
    for nm in ('Hair', 'Face', 'Sweater'):
        o = bpy.data.objects[nm]; m = o.evaluated_get(dg).to_mesh()
        k = len(vs); vs += [o.matrix_world @ v.co for v in m.vertices]; ps += [[k + i for i in p.vertices] for p in m.polygons]
        o.evaluated_get(dg).to_mesh_clear()
    tree = BVHTree.FromPolygons(vs, ps)
    dirs = []
    for yaw in (-30, -15, 0, 15, 30):
        for pitch in (-30, -15, 0, 15, 30):
            y, p = math.radians(yaw), math.radians(pitch)
            dirs.append(Vector((math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p))))
    M = ob.matrix_world; N = M.inverted().transposed().to_3x3()
    out = set()
    for f in ob.data.polygons:
        c = M @ f.center; n = (N @ f.normal).normalized()
        for d in dirs:
            for side in (n, -n):  # faces are drawn from both sides
                if side.dot(d) <= 0:
                    continue
                if tree.ray_cast(c + side * 0.01, d, 100.0)[0] is None:
                    out.add(f.index); break
            if f.index in out:
                break
    return out


HIDDEN_SCALE = 0.4  # texel density of islands the camera never sees, against the rest


def scale_hidden(ob, uvl_name='UVMap'):
    vis = visible_faces(ob)
    bm = bmesh.new(); bm.from_mesh(ob.data); uvl = bm.loops.layers.uv[uvl_name]
    n = 0
    for comp in islands(bm, uvl):
        if any(f.index in vis for f in comp):
            continue
        loops = [l for f in comp for l in f.loops]
        ctr = sum((l[uvl].uv for l in loops), Vector((0, 0))) / len(loops)
        for l in loops:
            l[uvl].uv = ctr + (l[uvl].uv - ctr) * HIDDEN_SCALE
        n += 1
    bm.to_mesh(ob.data); bm.free()
    return n


def pack(ob, margin, hidden_smaller=False):
    select_only(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    if hidden_smaller:
        bpy.ops.object.mode_set(mode='OBJECT')
        print('   %d islands never seen by the camera packed at %g of the density' % (scale_hidden(ob), HIDDEN_SCALE))
        select_only(ob)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    profile_pack(ob, margin)


def profiles(polys, cols):
    """An island's outline per column: lowest and highest v it covers in each of `cols` columns of its width.
    polys: its faces' UV polygons, already scaled so a column is one unit wide."""
    lo = np.full(cols, np.inf); hi = np.full(cols, -np.inf)
    for P in polys:
        xs = P[:, 0]
        c0, c1 = max(int(np.floor(xs.min())), 0), min(int(np.ceil(xs.max())), cols)
        for c in range(c0, c1):
            ys = []
            for xc in (c, c + 0.5, c + 1):  # the column's edges and middle
                for k in range(len(P)):
                    a, b = P[k], P[(k + 1) % len(P)]
                    if (a[0] - xc) * (b[0] - xc) <= 0 and a[0] != b[0]:
                        t = (xc - a[0]) / (b[0] - a[0]); ys.append(a[1] + t * (b[1] - a[1]))
                    elif a[0] == b[0] == xc:
                        ys += [a[1], b[1]]
            ys += [y for x, y in P if c <= x <= c + 1]
            if ys:
                lo[c] = min(lo[c], min(ys)); hi[c] = max(hi[c], max(ys))
    # a column the island skips (it never does, being one piece) blocks nothing
    lo[np.isinf(lo)] = np.inf; hi[np.isinf(hi)] = -np.inf
    return lo, hi


def profile_fit(isl, scale, margin, R):
    """Skyline packing on the islands' outlines (columns of 1/R): each island, longest first, goes where its
    underside sits lowest on what is already packed. Returns offsets in UV, or None if they don't fit."""
    from numpy.lib.stride_tricks import sliding_window_view
    sky = np.zeros(R)
    m = margin * R
    pos = [None] * len(isl)
    order = sorted(range(len(isl)), key=lambda i: -isl[i][1][0] * isl[i][1][1])
    for i in order:
        polys, (w, h), lo0 = isl[i]
        cols = int(np.ceil(w * scale * R + m)) + 1
        if cols > R:
            return None
        sp = [(P - lo0) * scale * R + m / 2 for P in polys]
        lo, hi = profiles(sp, cols)
        lo_f = np.where(np.isinf(lo), np.inf, lo - m / 2)
        hi_f = np.where(np.isinf(hi), -np.inf, hi + m / 2)
        win = sliding_window_view(sky, cols)
        need = np.where(np.isinf(lo_f), -np.inf, win - lo_f[None, :])
        y = np.maximum(need.max(1), 0)
        top = y + hi_f.max()
        ok = top <= R + 1e-6
        if not ok.any():
            return None
        x = int(np.argmin(np.where(ok, top, np.inf)))
        pos[i] = (x / R, y[x] / R)
        seg = sky[x:x + cols]
        sky[x:x + cols] = np.where(np.isinf(hi_f), seg, np.maximum(seg, y[x] + hi_f))
    return pos


def profile_pack(ob, margin, R=1024):
    bm = bmesh.new(); bm.from_mesh(ob.data); uvl = bm.loops.layers.uv['UVMap']
    comps = islands(bm, uvl)
    isl = []
    for c in comps:
        polys = [np.array([tuple(l[uvl].uv) for l in f.loops]) for f in c]
        allp = np.concatenate(polys)
        lo0 = allp.min(0)
        isl.append((polys, tuple(allp.max(0) - lo0), lo0))
    a, b = 0.0, 1.0 / max(max(w, h) for _, (w, h), _ in isl)
    best = None
    for _ in range(12):
        mid = (a + b) / 2
        p = profile_fit(isl, mid, margin, R)
        if p is None:
            b = mid
        else:
            a, best = mid, p
    for c, (_, _, lo0), (x, y) in zip(comps, isl, best):
        off = Vector((x + margin / 2, y))
        for f in c:
            for l in f.loops:
                l[uvl].uv = (l[uvl].uv - Vector(lo0)) * a + off + Vector((0, margin / 2))
    bm.to_mesh(ob.data); bm.free()


def coverage(me, layer='UVMap', res=512):
    img = np.zeros((res, res), np.uint8)
    uv = me.uv_layers[layer].data
    for p in me.polygons:
        pts = np.array([tuple(uv[i].uv) for i in p.loop_indices]) * res
        for k in range(1, len(pts) - 1):
            tri = np.array([pts[0], pts[k], pts[k + 1]])
            x0, y0 = np.floor(tri.min(0)).astype(int); x1, y1 = np.ceil(tri.max(0)).astype(int)
            x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, res), min(y1, res)
            if x1 <= x0 or y1 <= y0:
                continue
            xs, ys = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
            def side(a, b):
                return (b[0] - a[0]) * (ys - a[1]) - (b[1] - a[1]) * (xs - a[0])
            s0, s1, s2 = side(tri[0], tri[1]), side(tri[1], tri[2]), side(tri[2], tri[0])
            inside = ((s0 >= 0) & (s1 >= 0) & (s2 >= 0)) | ((s0 <= 0) & (s1 <= 0) & (s2 <= 0))
            img[y0:y1, x0:x1][inside] += 1
    return img


def layout_png(ob, path, res=1024):
    """UV layout with a stripe along U, to check directions: islands grey, U-lines dark."""
    c = coverage(ob.data, 'UVMap', res)
    rgb = np.zeros((res, res, 4), np.float32); rgb[..., 3] = 1
    rgb[c > 0, :3] = 0.75
    rgb[c > 1, :3] = (1, 0, 0)
    stripe = (np.arange(res) // 4) % 2 == 0
    rgb[(c > 0) & stripe[:, None], :3] *= 0.7
    img = bpy.data.images.new('layout', res, res); img.pixels.foreach_set(rgb.ravel())
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()


def report(ob, tag):
    me = ob.data
    c = coverage(me)
    bm = bmesh.new(); bm.from_mesh(me)
    n = len(islands(bm, bm.loops.layers.uv['UVMap']))
    bm.free()
    print('   %-8s islands %d, coverage %.0f%%, overlap %.2f%%' % (tag, n, 100 * (c > 0).mean(), 100 * (c > 1).mean()))


# ---------------------------------------------------------------- hair
hair = bpy.data.objects['Hair']; face = bpy.data.objects['Face']
for ob in (hair, face):
    me = ob.data
    if 'UV_old' not in me.uv_layers:
        me.uv_layers.active = me.uv_layers['UVMap']
        old = me.uv_layers.new(name='UV_old', do_init=True)
    me.uv_layers.active = me.uv_layers['UVMap']
    me.uv_layers['UVMap'].active_render = True

print('== Hair')
report(hair, 'before')
me = hair.data
cn = corner_normals(me)
bm = bmesh.new(); bm.from_mesh(me)
headlib.HEAD_LOCAL = hair.matrix_world.inverted() @ headlib.HEAD_CENTRE
creases = 0
for e in bm.edges:
    if len(e.link_faces) != 2:
        continue
    f1, f2 = e.link_faces
    split = False
    for v in e.verts:
        l1 = next(l for l in f1.loops if l.vert is v); l2 = next(l for l in f2.loops if l.vert is v)
        if np.linalg.norm(cn[l1.index] - cn[l2.index]) > 1e-3:
            split = True
    if split and not e.seam:
        e.seam = True; e.tag = True; creases += 1
    else:
        e.tag = False
# A crease that stops partway along a surface would be a slit, which the unwrap splays open into branching webs:
# only creases that separate two islands stay seams.
region = {}
for f in bm.faces:
    if f in region:
        continue
    stack = [f]; region[f] = f.index
    while stack:
        x = stack.pop()
        for e in x.edges:
            if e.seam:
                continue
            for g in e.link_faces:
                if g not in region:
                    region[g] = f.index; stack.append(g)
slits = [e for e in bm.edges if e.tag and len(e.link_faces) == 2 and region[e.link_faces[0]] == region[e.link_faces[1]]]
for e in slits:
    e.seam = False
creases -= len(slits)
# Regions between seams that are tubes get one more cut, along their inner side.
tubes = 0
seen = set()
for f in bm.faces:
    if f in seen:
        continue
    comp, stack = [], [f]; seen.add(f)
    while stack:
        x = stack.pop(); comp.append(x)
        for e in x.edges:
            if e.seam:
                continue
            for g in e.link_faces:
                if g not in seen:
                    seen.add(g); stack.append(g)
    fs = set(comp)
    bedges = [e for g in comp for e in g.edges if e.seam or sum(1 for h in e.link_faces if h in fs) == 1]
    # boundary loops of the region (seams count as boundary)
    es = set(bedges); loops = []; done_e = set()
    for e in es:
        if e in done_e:
            continue
        lp, st = [], [e]; done_e.add(e)
        while st:
            x = st.pop(); lp.append(x)
            for v in x.verts:
                for e2 in v.link_edges:
                    if e2 in es and e2 not in done_e:
                        done_e.add(e2); st.append(e2)
        loops.append(lp)
    if len(loops) >= 2:
        loops.sort(key=len, reverse=True)
        for a, b in zip(loops, loops[1:]):
            headlib.tube_seam(bm, comp, [a, b])
        tubes += 1
bm.to_mesh(me); bm.free()
print('   seams: %d crease edges added to the strand cuts (%d left out: slits); %d tube-shaped regions cut once more' % (creases, len(slits), tubes))

select_only(hair)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', fill_holes=True, correct_aspect=True, margin=MARGINS['Hair'])
bpy.ops.object.mode_set(mode='OBJECT')
done, kept = straighten(hair)
print('   straightened %d islands (Follow Active Quads); %d kept their unwrap %s' % (done, kept, REASONS))



def strand_param(ob):
    """Per vertex, how far along its strand it lies: its position projected on the bones it follows, measured from
    the root of their chain (weighted)."""
    arm = next(m.object for m in ob.modifiers if m.type == 'ARMATURE')
    M = ob.matrix_world.inverted() @ arm.matrix_world
    seg, start = {}, {}
    for b in arm.data.bones:
        h, t = M @ b.head_local, M @ b.tail_local
        seg[b.name] = (h, t)
        s, p = 0.0, b.parent
        while p is not None:
            s += (p.tail_local - p.head_local).length * M.to_3x3().median_scale; p = p.parent
        start[b.name] = s
    names = {g.index: g.name for g in ob.vertex_groups}
    out = np.zeros(len(ob.data.vertices))
    for v in ob.data.vertices:
        acc = wsum = 0.0
        for g in v.groups:
            nm = names.get(g.group)
            if nm not in seg or g.weight <= 0:
                continue
            h, t = seg[nm]; d = t - h; L = d.length
            k = min(max((v.co - h).dot(d) / max(L * L, 1e-12), 0.0), 1.0)
            acc += g.weight * (start[nm] + k * L); wsum += g.weight
        out[v.index] = acc / wsum if wsum else np.nan
    return out


def medial_straighten(comp, uvl, tpar):
    """Lay a curved strip out straight: its centre line is found by binning its vertices by how far along the strand
    they lie; each vertex then goes to (distance along that line, signed distance across it). False if that folds
    the strip (the strip keeps its layout)."""
    vs = {}
    for f in comp:
        for l in f.loops:
            vs.setdefault(l.vert.index, l[uvl].uv.copy())
    ids = list(vs)
    t = np.array([tpar[i] for i in ids]); P = np.array([tuple(vs[i]) for i in ids])
    if np.isnan(t).any() or len(ids) < 8:
        return False
    k = max(3, min(40, len(ids) // 6))
    edges = np.linspace(t.min(), t.max() + 1e-9, k + 1)
    cs, ts = [], []
    for a, b in zip(edges, edges[1:]):
        m = (t >= a) & (t < b)
        if m.sum():
            cs.append(P[m].mean(0)); ts.append(t[m].mean())
    if len(cs) < 3:
        return False
    C = np.array(cs); T = np.array(ts)
    C = np.array([C[max(0, i - 1):i + 2].mean(0) for i in range(len(C))])  # smoothed
    S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))])
    new = {}
    for i, tv, p in zip(ids, t, P):
        j = int(np.clip(np.searchsorted(T, tv) - 1, 0, len(T) - 2))
        w = float(np.clip((tv - T[j]) / max(T[j + 1] - T[j], 1e-12), 0, 1))
        c = C[j] * (1 - w) + C[j + 1] * w
        tan = C[j + 1] - C[j]; tan = tan / max(np.linalg.norm(tan), 1e-12)
        nrm = np.array([-tan[1], tan[0]])
        new[i] = Vector((S[j] * (1 - w) + S[j + 1] * w + (p - c).dot(tan), (p - c).dot(nrm)))
    old = {l.index: l[uvl].uv.copy() for f in comp for l in f.loops}
    for f in comp:
        for l in f.loops:
            l[uvl].uv = new[l.vert.index]
    if flipped(comp, uvl) == 0 and stretch_ok(comp, uvl) and self_overlap(comp, uvl) < 0.002:
        return True
    for f in comp:
        for l in f.loops:
            l[uvl].uv = old[l.index]
    return False


def box_fill(comp, uvl):
    uv = np.array([tuple(l[uvl].uv) for f in comp for l in f.loops])
    bb = uv.max(0) - uv.min(0)
    a = 0.0
    for f in comp:
        ls = f.loops
        for k in range(1, len(ls) - 1):
            a += abs((ls[k][uvl].uv - ls[0][uvl].uv).cross(ls[k + 1][uvl].uv - ls[0][uvl].uv)) / 2
    return a / max(bb[0] * bb[1], 1e-12)


# Strips Follow Active Quads couldn't straighten (holes, triangles, steps) are straightened along their strand.
tpar = strand_param(hair)


def straighten_curved():
    bm = bmesh.new(); bm.from_mesh(me); uvl = bm.loops.layers.uv['UVMap']
    fixed = tried = 0
    for comp in islands(bm, uvl):
        if len(comp) < 4 or box_fill(comp, uvl) > 0.6:
            continue
        tried += 1
        fixed += medial_straighten(comp, uvl, tpar)
    bm.to_mesh(me); bm.free()
    return fixed, tried


print('   straightened %d of %d more curved strips along their strands' % straighten_curved())

# A few strips still sprawl: where a strand's crease stops short of its tip, its top and its underside stay one
# island, folded round the tip. Those islands are cut between the faces turned away from the head and those turned
# towards it, then (if still sprawling) at their folds; each time unwrapped again and straightened.
SPRAWL = 0.4
SIDE_ANGLE = 50.0


def sprawling():
    bm = bmesh.new(); bm.from_mesh(me); uvl = bm.loops.layers.uv['UVMap']
    out = [{f.index for f in c} for c in islands(bm, uvl) if len(c) >= 12 and box_fill(c, uvl) < SPRAWL]
    bm.free()
    return out


def redo(faces, how):
    for p in me.polygons:
        p.select = p.index in faces
    select_only(hair)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', fill_holes=True, correct_aspect=True, margin=MARGINS['Hair'])
    bpy.ops.object.mode_set(mode='OBJECT')
    REASONS.clear()
    d, k = straighten(hair)
    f2, t2 = straighten_curved()
    print('   %d faces of sprawling strips %s; straightened %d + %d' % (len(faces), how, d, f2))


steps = [('sides', None), ('folds', 30.0)]
for kind, limit in steps:
    spr = sprawling()
    if not spr:
        break
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    cut = 0
    for fs in spr:
        if kind == 'sides':
            # grow patches of faces turned within SIDE_ANGLE of the patch's first face: the top, each side band
            lab, nxt = {}, 0
            for i0 in sorted(fs, key=lambda i: -bm.faces[i].calc_area()):
                if i0 in lab:
                    continue
                n0 = bm.faces[i0].normal; lab[i0] = nxt; st = [i0]
                while st:
                    i = st.pop()
                    for e in bm.faces[i].edges:
                        for g in e.link_faces:
                            if g.index in fs and g.index not in lab and g.normal.dot(n0) > math.cos(math.radians(SIDE_ANGLE)):
                                lab[g.index] = nxt; st.append(g.index)
                nxt += 1
        for i in fs:
            for e in bm.faces[i].edges:
                if e.seam or len(e.link_faces) != 2:
                    continue
                a, b = (g.index for g in e.link_faces)
                if a in fs and b in fs and ((kind == 'sides' and lab[a] != lab[b]) or (kind == 'folds' and math.degrees(e.calc_face_angle(0)) >= limit)):
                    e.seam = True; cut += 1
    bm.to_mesh(me); bm.free()
    redo(set().union(*spr), 'cut %s (%d edges)' % ('into sides' if kind == 'sides' else 'at folds over %g deg' % limit, cut))


sd = strand_dirs(hair)
bm = bmesh.new(); bm.from_mesh(me); uvl = bm.loops.layers.uv['UVMap']
angles = []
for comp in islands(bm, uvl):
    dirs = []
    for f in comp:
        d = sum((sd[v.index] for v in f.verts), Vector())
        d = d - f.normal * d.dot(f.normal)
        if d.length < 1e-8:
            continue
        v2 = uv_jacobian_dir(f, uvl, d.normalized() * f.calc_area())
        dirs.append(v2)
    angles.append(turn(comp, uvl, dirs))
bm.to_mesh(me); bm.free()
pack(hair, MARGINS['Hair'], hidden_smaller=True)
report(hair, 'after')

# ---------------------------------------------------------------- face
print('== Face')
report(face, 'before')
me = face.data
bm = bmesh.new(); bm.from_mesh(me); uvl = bm.loops.layers.uv['UVMap']
up = face.matrix_world.inverted().to_3x3() @ Vector((0, 0, 1))
for comp in islands(bm, uvl):
    dirs = []
    for f in comp:
        d = up - f.normal * up.dot(f.normal)
        if d.length < 1e-3:
            continue
        dirs.append(uv_jacobian_dir(f, uvl, d.normalized() * f.calc_area()))
    turn(comp, uvl, dirs)
bm.to_mesh(me); bm.free()
pack(face, MARGINS['Face'])
headlib.shrink_backing(face)
report(face, 'after')

if LAYOUTS:
    os.makedirs(LAYOUTS, exist_ok=True)
    for ob in (face, hair):
        layout_png(ob, os.path.join(LAYOUTS, ob.name + '_uv.png'))

# ---------------------------------------------------------------- textures
if TEXTURES:
    sc = bpy.context.scene
    keep_dev = sc.cycles.device
    try:
        sys.path.insert(0, os.path.dirname(HERE))
        import themes
        themes.gpu_if_any()
    except Exception as ex:
        print('   (no GPU setup: %s)' % ex)
    out_dir = TEX_OUT or DARK
    os.makedirs(out_dir, exist_ok=True)
    jobs = [(face, 'Face', 4096, False), (hair, 'Hair', 4096, False), (face, 'Face_ShadowMask_legacy', 1024, True)]
    for ob, name, size, data in jobs:
        src = bpy.data.images.load(os.path.join(DARK, name + '.png'), check_existing=False)
        size = src.size[0]
        path = os.path.join(out_dir, name + '.png')
        tgt = headlib.transfer(ob, src, size, path + '.tmp.png', data=data)
        bpy.data.images.remove(src)
        bpy.data.images.remove(tgt)
        os.replace(path + '.tmp.png', path)
        print('   %s moved onto the new UVs (%d px) -> %s' % (name, size, path))
    for img in bpy.data.images:
        if img.source == 'FILE' and os.path.normpath(bpy.path.abspath(img.filepath)).startswith(os.path.normpath(DARK)):
            img.reload()
    sc.cycles.device = keep_dev

for ob in (face, hair):
    ob.data.uv_layers.remove(ob.data.uv_layers['UV_old'])
    ob.data.uv_layers['UVMap'].active_render = True

if TEXTURES and not TEX_OUT:
    import themes
    themes.rebuild_mask()

if OUT:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT), copy=True)
    print('saved copy', OUT)
elif not DRY:
    bpy.ops.wm.save_mainfile()
    print('saved', bpy.data.filepath)
