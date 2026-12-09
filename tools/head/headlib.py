"""Shared tools for the head's meshes and textures (used by tools/head/migrations): finding parts and openings,
cutting seams, unwrapping, and moving a texture from one UV layout to another by baking.
All work on objects in the open .blend; nothing here saves."""
import bpy, bmesh, os
import numpy as np
from mathutils import Vector

HEAD_CENTRE = Vector((-0.45, -2.0, 18.0))  # world, roughly the middle of the skull
SITE_SIZE = {'Face': 1024, 'Face_Normal': 1024, 'Hair': 2048, 'Sweater': 512, 'Eyes': 256}  # each texture's side on the site (export.py)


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




def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def transfer(ob, src_img, size, out_path, old_layer='UV_old', data=False, samples=16):
    """Bake src_img, read through old_layer, onto a new image laid out on 'UVMap' (emission, no lighting)."""
    sc = bpy.context.scene
    keep = (sc.render.engine, sc.cycles.samples, sc.render.bake.margin, sc.render.bake.margin_type)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples
    sc.render.bake.margin = 16; sc.render.bake.margin_type = 'EXTEND'
    if data:
        src_img.colorspace_settings.name = 'Non-Color'
    tgt = bpy.data.images.new(os.path.splitext(os.path.basename(out_path))[0], size, size, alpha=True)
    tgt.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    mat = bpy.data.materials.new('transfer bake'); mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = old_layer
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = src_img; tex.interpolation = 'Cubic'
    em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(uvn.outputs['UV'], tex.inputs['Vector']); nt.links.new(tex.outputs['Color'], em.inputs['Color'])
    nt.links.new(em.outputs[0], out.inputs[0])
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = tgt; nt.nodes.active = tn
    saved = [(s.link, s.material) for s in ob.material_slots]
    for s in ob.material_slots:
        s.link = 'OBJECT'; s.material = mat
    ob.data.uv_layers.active = ob.data.uv_layers['UVMap']
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects:
        o.select_set(o == ob)
    bpy.ops.object.bake(type='EMIT', use_clear=True, target='IMAGE_TEXTURES')
    for s, (l, m) in zip(ob.material_slots, saved):
        s.material = None; s.link = l; s.material = m
    bpy.data.materials.remove(mat)
    tgt.filepath_raw = out_path; tgt.file_format = 'PNG'; tgt.save()
    sc.render.engine, sc.cycles.samples, sc.render.bake.margin, sc.render.bake.margin_type = keep
    return tgt


def grow(rgb, known, passes=2):
    """Each unknown texel next to known ones takes their mean, `passes` times: an island's own colour carried a few
    texels past its edge before fill_unknown, which averages over blocks and, with islands two texels apart, pulled a
    neighbouring island's colour into an edge (light and dark flecks along the hair's creases)."""
    col = rgb.copy(); k = known.copy()
    for _ in range(passes):
        acc = np.zeros_like(col); n = np.zeros(k.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ks = np.roll(k, (dy, dx), (0, 1)); cs = np.roll(col, (dy, dx), (0, 1))
            acc += cs * ks[..., None]; n += ks
        new = ~k & (n > 0)
        col[new] = acc[new] / n[new][:, None]
        k = k | new
    return col, k


def fill_unknown(rgb, known):
    """Give every texel that isn't known the colour of the known texels nearest it (pull-push): used for the
    space between UV islands and for texels a bake couldn't see."""
    levels = []
    c = rgb * known[..., None]
    w = known.astype(np.float32)
    while min(c.shape[:2]) > 1:
        levels.append((c, w))
        h, wd = c.shape[0] // 2 * 2, c.shape[1] // 2 * 2
        c = c[:h, :wd].reshape(h // 2, 2, wd // 2, 2, -1).sum((1, 3))
        w = w[:h, :wd].reshape(h // 2, 2, wd // 2, 2).sum((1, 3))
    col = c / np.maximum(w, 1e-8)[..., None]
    for cl, wl in reversed(levels):
        up = np.repeat(np.repeat(col, 2, 0), 2, 1)
        up = np.pad(up, ((0, cl.shape[0] - up.shape[0]), (0, cl.shape[1] - up.shape[1]), (0, 0)), mode='edge')
        a = np.clip(wl, 0, 1)[..., None]
        col = (cl / np.maximum(wl, 1e-8)[..., None]) * a + up * (1 - a)
    return col


def srgb_encode(lin):
    lin = np.clip(lin, 0, 1)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)


# The mouth's cavity (migrations/18): its faces' UVs fill the middle half of this square of the face texture
# (u, v of its corner, its side), laid out as seen from the front (x across, height up), so the lips' inner surfaces
# and the back wall share texels. Seen through parted lips, only its middle rows show.
MOUTH_PATCH = (0.77, 0.81, 0.06)


def paint_mouth(path, colour):
    """Paints the mouth's cavity into a face texture (an 8-bit sRGB PNG, in place). colour: '#rrggbb', the shade
    in the middle of the mouth; toward the corners, where the cavity is shallow and catches light from the lips, it
    lightens by half again. Returns the texels painted."""
    c = np.array([int(colour.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255
    img = bpy.data.images.load(path, check_existing=False)
    try:
        w, h = img.size
        px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
        pu, pv, ps = MOUTH_PATCH
        x0, x1 = int(pu * w), int(np.ceil((pu + ps) * w)); y0, y1 = int(pv * h), int(np.ceil((pv + ps) * h))
        u = (np.arange(x0, x1) + 0.5) / w
        t = np.clip(np.abs(u - (pu + ps / 2)) / (ps / 4), 0, 1)  # 0 mid-mouth .. 1 at the corners
        k = t * t * (3 - 2 * t)
        row = c[None, :] * (1 + 0.5 * k[:, None])
        px[y0:y1, x0:x1, :3] = np.clip(row, 0, 1)[None]
        px[y0:y1, x0:x1, 3] = 1.0
        img.pixels.foreach_set(px.ravel()); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
        return (x1 - x0) * (y1 - y0)
    finally:
        bpy.data.images.remove(img)
