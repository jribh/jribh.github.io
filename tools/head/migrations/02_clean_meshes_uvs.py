"""head_v2.blend: clean meshes, new UVs, and the dark textures moved onto them (2026-12-08).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/02_clean_meshes_uvs.py -- [--dry-run] [--layouts DIR]

Face, Hair, Sweater:
- Junk out: loose vertices, wire edges, zero-area faces, duplicate vertices and faces, stray bits. (The
  quad behind the eyes stays: it is the backing that stops the eye openings showing through the head.)
- Shading kept exactly: every corner normal is compared with the original mesh and restored from it.
- New UVs with few islands: the face is a mask open at the back, so it unwraps as one piece with no cuts;
  each hair strand is a tube, cut once along its inner side; the sweater likewise.
- The textures as shipped are baked from the old UVs onto the new ones (texture to texture, no lighting),
  from the 4K masters: the face, sweater and eyes from blender_head/Baked Textures/GLTF Textures_Original,
  the hair from its original with the colour curve the shipped hair had (fitted here). The site's face
  shadow mask goes the same way. New masters go to blender_head/textures/dark/, and the materials use them.
--dry-run cleans and unwraps in memory, reports, and saves nothing (--layouts DIR writes the UV layouts).
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRY = '--dry-run' in argv
LAYOUTS = argv[argv.index('--layouts') + 1] if '--layouts' in argv else None

BLEND_DIR = os.path.dirname(bpy.data.filepath)
REPO = os.path.dirname(BLEND_DIR)
ORIG = os.path.join(BLEND_DIR, 'Baked Textures', 'GLTF Textures_Original')
COMP = os.path.join(BLEND_DIR, 'Baked Textures', 'GLTF Textures_Compressed')
OUT = os.path.join(BLEND_DIR, 'textures', 'dark')

HEAD_CENTRE = Vector((-0.45, -2.0, 18.0))  # world, roughly the middle of the skull
MERGE_DIST = 1e-5


# ---------------------------------------------------------------- helpers
def components(bm):
    seen, parts = set(), []
    for f in bm.faces:
        if f in seen:
            continue
        comp, stack = [], [f]; seen.add(f)
        while stack:
            x = stack.pop(); comp.append(x)
            for e in x.edges:
                for f2 in e.link_faces:
                    if f2 not in seen:
                        seen.add(f2); stack.append(f2)
        parts.append(comp)
    return parts


def boundary_loops(faces):
    fs = set(faces)
    edges = {e for f in faces for e in f.edges if sum(1 for lf in e.link_faces if lf in fs) == 1}
    seen, loops = set(), []
    for e in edges:
        if e in seen:
            continue
        comp, stack = [], [e]; seen.add(e)
        while stack:
            x = stack.pop(); comp.append(x)
            for v in x.verts:
                for e2 in v.link_edges:
                    if e2 in edges and e2 not in seen:
                        seen.add(e2); stack.append(e2)
        loops.append(comp)
    return loops


def genus(faces, nloops):
    vs = {v for f in faces for v in f.verts}
    es = {e for f in faces for e in f.edges}
    chi = len(vs) - len(es) + len(faces)
    return (2 - nloops - chi) / 2


def clean(ob, split_pinches=False):
    """Remove junk; return a report. Keeps UV layers and corner data on what remains."""
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    rep = {}
    wire = [e for e in bm.edges if not e.link_faces]
    rep['wire edges'] = len(wire)
    bmesh.ops.delete(bm, geom=wire, context='EDGES')
    loose = [v for v in bm.verts if not v.link_edges]
    rep['loose verts'] = len(loose)
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    # duplicate faces (same vertex set): keep one
    seen, dup = {}, []
    for f in bm.faces:
        k = frozenset(v.index for v in f.verts)
        if k in seen:
            dup.append(f)
        else:
            seen[k] = f
    rep['duplicate faces'] = len(dup)
    bmesh.ops.delete(bm, geom=dup, context='FACES_ONLY')
    n0 = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=MERGE_DIST)
    rep['merged verts'] = n0 - len(bm.verts)
    f0 = len(bm.faces)
    bmesh.ops.dissolve_degenerate(bm, dist=MERGE_DIST, edges=bm.edges[:])
    degen = [f for f in bm.faces if f.calc_area() < 1e-10]
    bmesh.ops.delete(bm, geom=degen, context='FACES_ONLY')
    rep['degenerate faces'] = f0 - len(bm.faces)
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    # tiny stray parts (a few faces, not the backing quad, which is a single big quad)
    tiny = [p for p in components(bm) if len(p) < 3 and sum(f.calc_area() for f in p) < 0.5]
    rep['stray parts'] = len(tiny)
    bmesh.ops.delete(bm, geom=[f for p in tiny for f in p], context='FACES')
    if split_pinches:
        # Pinch points (an edge shared by three faces, a vertex where two fans touch) stop a strand lying
        # flat. Split them: the copies sit in the same place, so nothing shows.
        nm = [e for e in bm.edges if len(e.link_faces) > 2]
        bmesh.ops.split_edges(bm, edges=nm)
        pinched = 0
        for v in list(bm.verts):
            if v.is_valid and not v.is_manifold and v.link_faces:
                if len(bmesh.utils.vert_separate(v, [])) > 1:
                    pinched += 1
        rep['pinch points split'] = len(nm) + pinched
    rep['nonmanifold edges left'] = sum(1 for e in bm.edges if len(e.link_faces) > 2)
    bm.to_mesh(me); bm.free(); me.update()
    return rep


def corner_normals(me):
    n = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get('vector', n) if hasattr(me, 'corner_normals') else me.loops.foreach_get('normal', n)
    return n.reshape(-1, 3)


def corner_keys(me, M):
    co = np.array([tuple(M @ me.vertices[l.vertex_index].co) for l in me.loops])
    # the face's centre identifies which face a corner belongs to
    fc = np.zeros((len(me.loops), 3))
    for p in me.polygons:
        c = M @ p.center
        for li in p.loop_indices:
            fc[li] = tuple(c)
    return np.hstack([np.round(co, 4), np.round(fc, 3)])


def compare_normals(old_me, new_me, M):
    """Worst angle (degrees) between each surviving corner's normal and the original's."""
    ko = corner_keys(old_me, M); kn = corner_keys(new_me, M)
    no = corner_normals(old_me); nn = corner_normals(new_me)
    index = {tuple(k): i for i, k in enumerate(ko)}
    worst, missing = 0.0, 0
    for i, k in enumerate(kn):
        j = index.get(tuple(k))
        if j is None:
            missing += 1; continue
        d = float(np.clip(np.dot(no[j], nn[i]), -1, 1))
        worst = max(worst, math.degrees(math.acos(d)))
    return worst, missing


def restore_normals(ob, ref_me):
    """Set every corner's normal to the original's (matched by vertex position and face), as explicit
    vectors: the old custom normals are stored relative to each vertex's fan of faces, so merging
    vertices would otherwise reinterpret them. Corners of changed faces take the original normal at the
    same position whose direction is closest to their face's."""
    M = ob.matrix_world
    me = ob.data
    ko = corner_keys(ref_me, M); no = corner_normals(ref_me)
    index = {tuple(k): i for i, k in enumerate(ko)}
    by_pos = {}
    for i, k in enumerate(ko):
        by_pos.setdefault(tuple(k[:3]), []).append(i)
    kn = corner_keys(me, M)
    out = np.zeros((len(me.loops), 3), np.float32)
    fn = np.zeros((len(me.loops), 3))
    for p in me.polygons:
        for li in p.loop_indices:
            fn[li] = tuple(p.normal)
    for i, k in enumerate(kn):
        j = index.get(tuple(k))
        if j is None:
            cands = by_pos.get(tuple(k[:3]), [])
            j = max(cands, key=lambda c: float(np.dot(no[c], fn[i]))) if cands else None
        out[i] = no[j] if j is not None else fn[i]
    me.normals_split_custom_set(out.tolist())
    me.update()


# ---------------------------------------------------------------- seams
def tube_seam(bm, faces, loops):
    """For a tube (two open ends): one seam between the ends, along the side facing the head."""
    fs = set(faces)
    a = {v for e in loops[0] for v in e.verts}
    b = {v for e in loops[1] for v in e.verts}

    def cost(e):
        mid = (e.verts[0].co + e.verts[1].co) / 2
        n = sum((f.normal for f in e.link_faces if f in fs), Vector())
        out = (mid - HEAD_LOCAL).normalized()
        facing = max(0.0, n.normalized().dot(out)) if n.length > 0 else 0.0
        return e.calc_length() * (1.0 + 3.0 * facing)
    import heapq
    dist = {v: 0.0 for v in a}; prev = {}
    heap = [(0.0, v.index, v) for v in a]; heapq.heapify(heap)
    end = None
    while heap:
        d, _, v = heapq.heappop(heap)
        if d > dist.get(v, 1e30):
            continue
        if v in b:
            end = v; break
        for e in v.link_edges:
            if not any(f in fs for f in e.link_faces) or e.is_boundary:
                continue
            w = e.other_vert(v)
            nd = d + cost(e)
            if nd < dist.get(w, 1e30):
                dist[w] = nd; prev[w] = (v, e); heapq.heappush(heap, (nd, w.index, w))
    n = 0
    while end in prev:
        v, e = prev[end]; e.seam = True; n += 1; end = v
    return n


HEAD_LOCAL = None


def old_island_seams(bm, part):
    """Seams where the old UVs were cut, within one part (the fallback for odd shapes)."""
    uvl = bm.loops.layers.uv[0]
    fs = set(part)
    n = 0
    for f in part:
        for l in f.loops:
            e = l.edge
            others = [lf for lf in e.link_faces if lf in fs and lf is not f]
            if len(others) != 1:
                continue
            l2 = next(ll for ll in others[0].loops if ll.edge == e)
            a = {(round(l[uvl].uv.x, 6), round(l[uvl].uv.y, 6)), (round(l.link_loop_next[uvl].uv.x, 6), round(l.link_loop_next[uvl].uv.y, 6))}
            b = {(round(l2[uvl].uv.x, 6), round(l2[uvl].uv.y, 6)), (round(l2.link_loop_next[uvl].uv.x, 6), round(l2.link_loop_next[uvl].uv.y, 6))}
            if a != b and not e.seam:
                e.seam = True; n += 1
    return n


def mark_seams(ob, strands=False):
    """Clear seams, then cut what can't lie flat. Strands (hair): every strand with two or more openings is cut
    from one to the next along its inner side, which makes it a single strip; a strand that isn't a clean
    surface falls back to its old cuts. Other meshes: tubes (two similar openings) are cut; sheets with holes,
    and anything odd, unwrap as they are."""
    global HEAD_LOCAL
    HEAD_LOCAL = ob.matrix_world.inverted() @ HEAD_CENTRE
    bm = bmesh.new(); bm.from_mesh(ob.data)
    for e in bm.edges:
        e.seam = False
    kinds = {}
    def count(k):
        kinds[k] = kinds.get(k, 0) + 1
    for part in components(bm):
        loops = boundary_loops(part)
        g = genus(part, len(loops))
        if g != 0:
            if strands:
                old_island_seams(bm, part); count('odd strand (old cuts)')
            else:
                count('genus %g (as is)' % g)
            continue
        if len(loops) >= 2 and (strands or (len(loops) == 2 and len(min(loops, key=len)) >= 0.35 * len(max(loops, key=len)))):
            ordered = sorted(loops, key=len, reverse=True)
            for a, b in zip(ordered, ordered[1:]):
                tube_seam(bm, part, [a, b])
            count('strip (%d openings)' % len(loops) if strands else 'tube')
            continue
        count('sheet (%d openings)' % len(loops))
    bm.to_mesh(ob.data); bm.free()
    return kinds


# ---------------------------------------------------------------- unwrap
def unwrap(ob, margin):
    me = ob.data
    if 'UV_old' not in me.uv_layers:
        me.uv_layers[0].name = 'UV_old'
    new = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    me.uv_layers.active = new
    new.active_render = True
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects:
        o.select_set(o == ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', fill_holes=True, correct_aspect=True, margin=margin)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    shrink_backing(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin=margin, shape_method='CONCAVE', scale=True)
    bpy.ops.object.mode_set(mode='OBJECT')


def shrink_backing(ob):
    """The quad behind the eyes is big but plain: give it a sliver of the texture."""
    if ob.name != 'Face':
        return
    me = ob.data
    uv = me.uv_layers['UVMap'].data
    bm = bmesh.new(); bm.from_mesh(me)
    for part in components(bm):
        if len(part) == 1 and len(part[0].verts) == 4:
            lis = [l.index for l in part[0].loops]
            pts = np.array([tuple(uv[i].uv) for i in lis]); c = pts.mean(0)
            for i, p in zip(lis, pts):
                uv[i].uv = tuple(c + (p - c) * 0.04)
    bm.free()


def island_count(me, layer):
    bm = bmesh.new(); bm.from_mesh(me)
    uvl = bm.loops.layers.uv[layer]
    seen, n = set(), 0
    key = lambda l: (round(l[uvl].uv.x, 6), round(l[uvl].uv.y, 6))
    for f in bm.faces:
        if f in seen:
            continue
        n += 1; stack = [f]; seen.add(f)
        while stack:
            x = stack.pop()
            for l in x.loops:
                for f2 in l.edge.link_faces:
                    if f2 in seen:
                        continue
                    l2 = next(ll for ll in f2.loops if ll.edge == l.edge)
                    if {key(l), key(l.link_loop_next)} == {key(l2), key(l2.link_loop_next)}:
                        seen.add(f2); stack.append(f2)
    bm.free()
    return n


def coverage(me, layer, res=512):
    """Share of the texture the UVs cover (rasterised at res)."""
    uv = np.array([tuple(d.uv) for d in me.uv_layers[layer].data])
    img = np.zeros((res, res), bool)
    for p in me.polygons:
        pts = uv[list(p.loop_indices)] * res
        for k in range(1, len(pts) - 1):
            tri = np.array([pts[0], pts[k], pts[k + 1]])
            x0, y0 = np.floor(tri.min(0)).astype(int); x1, y1 = np.ceil(tri.max(0)).astype(int)
            x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, res), min(y1, res)
            if x1 <= x0 or y1 <= y0:
                continue
            xs, ys = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
            (ax, ay), (bx, by), (cx, cy) = tri
            d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(d) < 1e-12:
                continue
            l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / d
            l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / d
            inside = (l1 >= 0) & (l2 >= 0) & (l1 + l2 <= 1)
            img[y0:y1, x0:x1] |= inside
    return img.mean()


def raster(me, layer, res=1024):
    """Per pixel: how many faces cover it, and which island (by face order) last did."""
    uv = np.array([tuple(d.uv) for d in me.uv_layers[layer].data])
    count = np.zeros((res, res), np.int16)
    for p in me.polygons:
        pts = uv[list(p.loop_indices)] * res
        cover = None
        for k in range(1, len(pts) - 1):
            tri = np.array([pts[0], pts[k], pts[k + 1]])
            x0, y0 = np.floor(tri.min(0)).astype(int); x1, y1 = np.ceil(tri.max(0)).astype(int)
            x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, res), min(y1, res)
            if x1 <= x0 or y1 <= y0:
                continue
            xs, ys = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
            (ax, ay), (bx, by), (cx, cy) = tri
            d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(d) < 1e-12:
                continue
            l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / d
            l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / d
            inside = (l1 > 1e-4) & (l2 > 1e-4) & (l1 + l2 < 1 - 1e-4)
            count[y0:y1, x0:x1] += inside
    return count


def layout_png(ob, layer, path):
    c = raster(ob.data, layer)
    res = c.shape[0]
    rgba = np.ones((res, res, 4), np.float32) * np.array([0.08, 0.08, 0.1, 1])
    rgba[c == 1] = (0.55, 0.62, 0.75, 1)
    rgba[c > 1] = (1.0, 0.15, 0.1, 1)
    img = bpy.data.images.new('layout', res, res)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)
    return float((c > 1).sum()) / max(1, float((c > 0).sum()))


def density_ratio(ob):
    """Per face, new texels per unit area over old (same texture size), weighted by 3D area: percentiles for
    the whole mesh and for the front of the face. Below 1 means blurrier than before there."""
    me = ob.data
    new = me.uv_layers['UVMap'].data; old = me.uv_layers['UV_old'].data
    M = ob.matrix_world
    def uv_area(layer, p):
        pts = [layer[i].uv for i in p.loop_indices]
        a = 0.0
        for k in range(1, len(pts) - 1):
            a += abs((pts[k] - pts[0]).cross(pts[k + 1] - pts[0])) / 2
        return a
    r, w, front = [], [], []
    for p in me.polygons:
        ao = uv_area(old, p); an = uv_area(new, p)
        if ao < 1e-12 or an < 1e-12:
            continue
        r.append(an / ao); w.append(p.area); front.append((M @ p.center).y < -7.0)
    r = np.array(r); w = np.array(w); front = np.array(front)
    if '--debug' in argv:
        cs = [M @ p.center for p in me.polygons if uv_area(old, p) > 1e-12 and uv_area(new, p) > 1e-12]
        low = [(cs[i], w[i]) for i in np.nonzero(r < 0.3)[0]]
        print('   low-density faces: %d, area %.1f of %.1f' % (len(low), sum(x[1] for x in low), w.sum()))
        cells = {}
        for c, a in low:
            k = (round(c.x), round(c.y), round(c.z)); cells[k] = cells.get(k, 0) + a
        for k, a in sorted(cells.items(), key=lambda kv: -kv[1])[:12]:
            print('      near', k, 'area %.2f' % a)
    def pct(mask):
        if not mask.any():
            return '-'
        o = np.argsort(r[mask]); cw = np.cumsum(w[mask][o]); cw /= cw[-1]
        return ' '.join('p%d %.2f' % (q, r[mask][o][np.searchsorted(cw, q / 100)]) for q in (5, 25, 50, 75))
    return 'all: %s | front: %s' % (pct(np.ones_like(front)), pct(front))


# ---------------------------------------------------------------- run: geometry and UVs
MARGINS = {'Face': 0.004, 'Hair': 0.006, 'Sweater': 0.01}
for name in ('Face', 'Hair', 'Sweater'):
    ob = bpy.data.objects[name]
    ref_me = ob.data.copy(); ref_me.name = name + '_original'
    ref_ob = bpy.data.objects.new(name + '_original', ref_me)
    ref_ob.matrix_world = ob.matrix_world.copy()
    bpy.context.scene.collection.objects.link(ref_ob)
    old_islands = island_count(ob.data, ob.data.uv_layers[0].name)
    old_cov = coverage(ob.data, ob.data.uv_layers[0].name)
    rep = clean(ob, split_pinches=(name == 'Hair'))
    worst, missing = compare_normals(ref_me, ob.data, ob.matrix_world)
    if worst > 0.01 or missing:
        restore_normals(ob, ref_me)
        worst2, _ = compare_normals(ref_me, ob.data, ob.matrix_world)
        rep['normals'] = 'restored from the original (worst %.2f deg -> %.3f deg; %d corners on changed faces)' % (worst, worst2, missing)
    else:
        rep['normals'] = 'unchanged (worst %.3f deg)' % worst
    kinds = mark_seams(ob, strands=(name == 'Hair'))
    unwrap(ob, MARGINS[name])
    rep['parts'] = kinds
    rep['islands'] = '%d -> %d' % (old_islands, island_count(ob.data, 'UVMap'))
    rep['coverage'] = '%.0f%% -> %.0f%%' % (100 * old_cov, 100 * coverage(ob.data, 'UVMap'))
    rep['texel density new/old'] = density_ratio(ob)
    rep['verts/faces'] = '%d/%d -> %d/%d' % (len(ref_me.vertices), len(ref_me.polygons), len(ob.data.vertices), len(ob.data.polygons))
    print('==', name)
    for k, v in rep.items():
        print('   %-24s %s' % (k, v))
    if LAYOUTS:
        os.makedirs(LAYOUTS, exist_ok=True)
        ov = layout_png(ob, 'UVMap', os.path.join(LAYOUTS, name + '_new.png'))
        layout_png(ob, 'UV_old', os.path.join(LAYOUTS, name + '_old.png'))
        print('   %-24s %.2f%% of covered texels' % ('UV overlap', 100 * ov))
    bpy.data.objects.remove(ref_ob)

if DRY:
    print('dry run: nothing saved')
    raise SystemExit(0)


# ---------------------------------------------------------------- run: textures onto the new UVs
VERIFY = argv[argv.index('--verify') + 1] if '--verify' in argv else None
sc = bpy.context.scene
SCENE_STATE = dict(engine=sc.render.engine, samples=sc.cycles.samples, device=sc.cycles.device,
                   margin=sc.render.bake.margin, margin_type=sc.render.bake.margin_type,
                   view=sc.view_settings.view_transform, rx=sc.render.resolution_x, ry=sc.render.resolution_y,
                   camera=sc.camera, filepath=sc.render.filepath,
                   hidden={o.name: o.hide_render for o in bpy.data.objects})
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 16  # per texel: averages the old texture over each new texel
sc.render.bake.margin = 16
sc.render.bake.margin_type = 'EXTEND'
os.makedirs(OUT, exist_ok=True)


def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def graded_hair_source():
    """The hair's 4K original with the colour curve the shipped hair had (fitted per channel)."""
    o_img = bpy.data.images.load(os.path.join(ORIG, 'Hair_Base.png'), check_existing=False)
    c_img = bpy.data.images.load(os.path.join(COMP, 'Hair_Base.png'), check_existing=False)
    O = pixels(o_img); C = pixels(c_img)
    k = O.shape[0] // C.shape[0]
    Od = O.reshape(C.shape[0], k, C.shape[1], k, 4).mean((1, 3))
    m = (C[..., 3] > 0.99) & (Od[..., 3] > 0.99)
    out = O.copy()
    centres = (np.arange(256) + 0.5) / 256
    for ch in range(3):
        x = Od[..., ch][m]; y = C[..., ch][m]
        bins = np.clip((x * 256).astype(int), 0, 255)
        sums = np.bincount(bins, y, 256); cnt = np.bincount(bins, minlength=256)
        ok = cnt > 20
        lut = np.interp(centres, centres[ok], sums[ok] / cnt[ok])
        lut = np.convolve(np.pad(lut, 2, mode='edge'), np.ones(5) / 5, mode='valid')
        lut = np.maximum.accumulate(lut)  # a grade never reverses order
        out[..., ch] = np.interp(O[..., ch], centres, lut)
    img = bpy.data.images.new('Hair_graded_source', O.shape[1], O.shape[0], alpha=True)
    img.pixels.foreach_set(out.astype(np.float32).ravel())
    for i in (o_img, c_img):
        bpy.data.images.remove(i)
    return img


def transfer(ob, src_img, size, out_name, data=False):
    """Bake src_img, read through the old UVs, onto a new image laid out on the new UVs."""
    if data:
        src_img.colorspace_settings.name = 'Non-Color'
    tgt = bpy.data.images.new(out_name, size, size, alpha=True)
    tgt.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    mat = bpy.data.materials.new('transfer bake')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'UV_old'
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = src_img; tex.interpolation = 'Cubic'
    em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(uvn.outputs['UV'], tex.inputs['Vector']); nt.links.new(tex.outputs['Color'], em.inputs['Color'])
    nt.links.new(em.outputs[0], out.inputs[0])
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = tgt
    nt.nodes.active = tn
    saved = [s.material for s in ob.material_slots]
    links = [s.link for s in ob.material_slots]
    for s in ob.material_slots:
        s.link = 'OBJECT'; s.material = mat
    ob.data.uv_layers.active = ob.data.uv_layers['UVMap']
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects:
        o.select_set(o == ob)
    bpy.ops.object.bake(type='EMIT', use_clear=True, target='IMAGE_TEXTURES')
    for s, m, l in zip(ob.material_slots, saved, links):
        s.material = None; s.link = l
    for s, m in zip(ob.material_slots, saved):
        s.material = m
    bpy.data.materials.remove(mat)
    path = os.path.join(OUT, out_name + '.png')
    tgt.filepath_raw = path; tgt.file_format = 'PNG'; tgt.save()
    print('   baked %s (%dx%d) -> %s' % (ob.name, size, size, os.path.relpath(path, REPO)))
    return tgt, path


def use_in_materials(ob, old_names, new_img_path):
    """Point the object's material image nodes that showed the old texture at the new master."""
    img = bpy.data.images.load(new_img_path, check_existing=True)
    img.filepath = bpy.path.relpath(new_img_path)
    for s in ob.material_slots:
        if not s.material or not s.material.node_tree:
            continue
        for n in s.material.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image and os.path.splitext(n.image.name)[0] in old_names:
                n.image = img
            if n.type == 'UVMAP' and n.uv_map == 'UV_old':
                n.uv_map = 'UVMap'
    return img


face = bpy.data.objects['Face']; hair = bpy.data.objects['Hair']; sweater = bpy.data.objects['Sweater']; eyes = bpy.data.objects['Eyes']
src_face = bpy.data.images.load(os.path.join(ORIG, 'Head_Combined.png'), check_existing=False)
src_sweater = bpy.data.images.load(os.path.join(ORIG, 'Sweater_Base.png'), check_existing=False)
src_mask = bpy.data.images.load(os.path.join(REPO, 'src', 'assets', 'Head_Shadowmask.png'), check_existing=False)
src_hair = graded_hair_source()
print('== textures')
jobs = [
    (face, src_face, 4096, 'Face', False, ('Head_Combined',)),
    (hair, src_hair, 4096, 'Hair', False, ('Hair_Base',)),
    (sweater, src_sweater, 2048, 'Sweater', False, ('Sweater_Base',)),
    (face, src_mask, 1024, 'Face_ShadowMask', True, ()),
]
baked = {}
for ob, src, size, name, data, old_names in jobs:
    img, path = transfer(ob, src, size, name, data)
    baked[name] = (ob, src, img, path, old_names)

# The eyes keep their UVs: their master is the 512 original.
import shutil
eye_path = os.path.join(OUT, 'Eyes.png')
shutil.copyfile(os.path.join(ORIG, 'Eye_Outer_Base.png'), eye_path)


# ---------------------------------------------------------------- verify: old texturing against new, rendered
def verify(outdir):
    """Front and side renders of each textured mesh, emission only: the old texture through the old UVs, then
    the new master through the new ones. Prints the mean and 99th-percentile difference (0-255)."""
    os.makedirs(outdir, exist_ok=True)
    sc.cycles.samples = 16
    sc.render.resolution_x = sc.render.resolution_y = 900
    try:
        sc.render.image_settings.media_type = 'IMAGE'
    except Exception:
        pass
    sc.render.image_settings.file_format = 'PNG'
    sc.view_settings.view_transform = 'Standard'
    for o in bpy.data.objects:
        if o.type == 'LIGHT':
            o.hide_render = True
    cams = {}
    for nm, yaw in (('front', 0), ('side', -55)):
        cd = bpy.data.cameras.new('v_' + nm); cd.type = 'ORTHO'; cd.ortho_scale = 26
        c = bpy.data.objects.new('v_' + nm, cd); sc.collection.objects.link(c)
        th = math.radians(yaw); d = Vector((-math.sin(th), math.cos(th), 0))
        c.location = Vector((-0.45, -2, 17)) - d * 200; c.rotation_euler = (math.radians(90), 0, th)
        cams[nm] = c
    results = []
    for name in ('Face', 'Hair', 'Sweater'):
        ob, src, img, path, _ = baked[name]
        others = [o for o in bpy.data.objects if o.type == 'MESH' and o != ob]
        for o in others:
            o.hide_render = True
        shots = {}
        for tag, image, layer in (('old', src, 'UV_old'), ('new', img, 'UVMap')):
            mat = bpy.data.materials.new('v'); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
            uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = layer
            tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = image
            em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial')
            nt.links.new(uvn.outputs['UV'], tex.inputs['Vector']); nt.links.new(tex.outputs['Color'], em.inputs['Color'])
            nt.links.new(em.outputs[0], out.inputs[0])
            saved = [(s.link, s.material) for s in ob.material_slots]
            for s in ob.material_slots:
                s.link = 'OBJECT'; s.material = mat
            for cn, c in cams.items():
                sc.camera = c
                fp = os.path.join(outdir, '%s_%s_%s.png' % (name, cn, tag))
                sc.render.filepath = fp
                bpy.ops.render.render(write_still=True)
                shots[(cn, tag)] = fp
            for s, (l, m) in zip(ob.material_slots, saved):
                s.material = None; s.link = l; s.material = m
            bpy.data.materials.remove(mat)
        for cn in cams:
            a = pixels(bpy.data.images.load(shots[(cn, 'old')], check_existing=False))
            b = pixels(bpy.data.images.load(shots[(cn, 'new')], check_existing=False))
            m = (a[..., 3] > 0.99) & (b[..., 3] > 0.99)
            d = np.abs(a[..., :3] - b[..., :3]).max(-1)[m] * 255
            results.append('%s %s: mean %.2f p99 %.1f (of %d px)' % (name, cn, d.mean(), np.percentile(d, 99), m.sum()))
        for o in others:
            o.hide_render = False
    print('== verify (old texture via old UVs vs new master via new UVs, 0-255)')
    for r in results:
        print('   ' + r)
    for c in cams.values():
        cd = c.data; bpy.data.objects.remove(c); bpy.data.cameras.remove(cd)


if VERIFY:
    verify(VERIFY)

# ---------------------------------------------------------------- the file as it was, with the new masters
sc.render.engine = SCENE_STATE['engine']; sc.cycles.samples = SCENE_STATE['samples']; sc.cycles.device = SCENE_STATE['device']
sc.render.bake.margin = SCENE_STATE['margin']; sc.render.bake.margin_type = SCENE_STATE['margin_type']
sc.view_settings.view_transform = SCENE_STATE['view']
sc.render.resolution_x = SCENE_STATE['rx']; sc.render.resolution_y = SCENE_STATE['ry']
sc.camera = SCENE_STATE['camera']; sc.render.filepath = SCENE_STATE['filepath']
for n, h in SCENE_STATE['hidden'].items():
    if n in bpy.data.objects:
        bpy.data.objects[n].hide_render = h

use_in_materials(face, ('Head_Combined',), baked['Face'][3])
use_in_materials(hair, ('Hair_Base',), baked['Hair'][3])
use_in_materials(sweater, ('Sweater_Base',), baked['Sweater'][3])
use_in_materials(eyes, ('Eye_Outer_Base',), eye_path)
for ob in (face, hair, sweater):
    ob.data.uv_layers.remove(ob.data.uv_layers['UV_old'])
    ob.data.uv_layers['UVMap'].active_render = True
for name in ('Head_Combined', 'Hair_Base', 'Sweater_Base', 'Eye_Outer_Base'):
    for img in [i for i in bpy.data.images if os.path.splitext(i.name)[0] == name and i.users == 0]:
        bpy.data.images.remove(img)
for img in [src_face, src_sweater, src_mask, src_hair] + [v[2] for v in baked.values()]:
    try:
        if img.users == 0:
            bpy.data.images.remove(img)
    except ReferenceError:  # already gone
        pass
bpy.ops.wm.save_mainfile()
print('saved', bpy.data.filepath)
