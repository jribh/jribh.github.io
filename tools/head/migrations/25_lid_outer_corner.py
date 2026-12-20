"""head_v2.blend: the upper lid is one piece, from corner to corner (2026-12-20). Run once; edits the file in place (or
writes --out).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/25_lid_outer_corner.py [-- --out copy.blend]

The lid's front is a slim strip between the fold above it (FOLD) and its lower edge (EDGE), which run on past the lid's
last full column along the socket to a point in front of the outer corner; the underside goes from the edge back to
the rim. Two things were wrong with it:
- migrations/24 raised its outer part too far (up to 0.23, where the rim rose 0.06), so the strip was pinched to
  nothing two thirds of the way along. The outer part now rises as the rim does, along one curve (SHAPE), and the long
  last stretch has three columns instead of none.
- the edge swung with the blink only up to that last column; from there on it was the socket's. So in a blink half the
  strip came down and the other half stayed up, with the lid's dark underside gaping between them. Now all of the edge
  swings, each place as far as it takes to come to rest along the lower lid's edge (COVER below it), from corner to
  corner, and the fold above follows it evenly (FOLLOW).
The colours and the light on it are as they were: its texture places (but for INSET) and normals carry over.
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[argv.index('--out') + 1]) if '--out' in argv else None
POSE_FRAME = 11
MID = -0.476  # the face's middle
COVER, TAPER = 0.11, (0.7, 0.26)  # how far the edge comes to rest below the lower lid's, fading out over this far from the inner and the outer corner
BEHIND = 0.05  # the rim comes to rest this far above the edge, so the lid's underside is hidden when it is shut

# The left eye's vertices by place (the right one's are found by mirroring), from the inner corner out.
RIM = {'R0': (0.892, -9.096, 19.659), 'R12': (2.730, -9.216, 20.084), 'R13': (2.823, -8.940, 19.992), 'R14': (2.916, -8.665, 19.860), 'R15': (3.009, -8.389, 19.589)}
EDGE = [('E0', (1.084, -9.313, 19.913)), ('E1', (1.259, -9.511, 20.060)), ('E2', (1.426, -9.700, 20.192)), ('E3', (1.565, -9.712, 20.252)),
        ('E4', (1.704, -9.723, 20.294)), ('E5', (1.843, -9.727, 20.326)), ('E6', (1.982, -9.732, 20.349)), ('E7', (2.125, -9.714, 20.355)),
        ('E8', (2.267, -9.696, 20.358)), ('E9', (2.391, -9.659, 20.342)), ('E10', (2.514, -9.622, 20.319)), ('E11', (2.645, -9.581, 20.284)),
        ('E12', (2.775, -9.540, 20.299)), ('E13', (2.941, -9.386, 20.277)), ('E14', (3.006, -9.264, 20.196)), ('E17', (3.288, -8.738, 19.665))]
FOLD = [('F0', (0.882, -9.371, 19.998)), ('F1', (1.193, -9.550, 20.227)), ('F2', (1.423, -9.683, 20.391)), ('F3', (1.720, -9.706, 20.452)),
        ('F4', (1.970, -9.724, 20.489)), ('F5', (2.294, -9.700, 20.519)), ('F6', (2.535, -9.588, 20.480)), ('F7', (2.739, -9.479, 20.389)),
        ('F8', (2.886, -9.375, 20.327)), ('F9', (2.998, -9.270, 20.178)), ('F10', (3.073, -9.157, 20.145)), ('F12', (3.259, -8.849, 19.880))]
BROW = {'B0': (3.673, -8.479, 19.821), 'B1': (3.511, -8.982, 20.057)}  # the socket's plate beside the fold's new column
# heights along one curve (E15, E16, F11: the new columns, with where along their edge they are cut)
SHAPE = {'E11': 20.280, 'E12': 20.236, 'E13': 20.140, 'E14': 20.066, 'E15': 19.944, 'E16': 19.816,
         'F8': 20.292, 'F9': 20.186, 'F10': 20.114, 'F11': 20.012, 'F12': 19.902}
CUTS = {'E15': ('E14', 'E17', 1 / 3), 'E16': ('E14', 'E17', 2 / 3), 'F11': ('F10', 'F12', 0.5)}
EDGE_ROW = [k for k, _ in EDGE[:-1]] + ['E15', 'E16', 'E17']
FOLD_ROW = [k for k, _ in FOLD[:-1]] + ['F11', 'F12']
INSET = 1.2  # texels, of 1024
# the fold's share of the swing
FOLLOW = {'F0': 0.12, 'F1': 0.18, 'F2': 0.235, 'F3': 0.27, 'F4': 0.29, 'F5': 0.285, 'F6': 0.265, 'F7': 0.235, 'F8': 0.20, 'F9': 0.15, 'F10': 0.12, 'F11': 0.08, 'F12': 0.035}

arm = bpy.data.objects['Face Armature']; face = bpy.data.objects['Face']
M = face.matrix_world.copy(); Mi = M.inverted()
me = face.data
groups = {g.name: g.index for g in face.vertex_groups}
deform = {b.name for b in arm.data.bones if b.use_deform}


def read_blink():
    """The lids' turns with the eyes shut, in world space (constraints play no part)."""
    ad = arm.animation_data; was = ad.action
    muted = [(c, c.mute) for pb in arm.pose.bones for c in pb.constraints]
    for c, _ in muted: c.mute = True
    def rest():
        for pb in arm.pose.bones:
            pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
    rest(); ad.action = bpy.data.actions['Expr_Blink']; bpy.context.scene.frame_set(POSE_FRAME); bpy.context.view_layer.update()
    W = arm.matrix_world
    out = {pb.name: W @ pb.matrix @ pb.bone.matrix_local.inverted() @ W.inverted() for pb in arm.pose.bones if pb.name.startswith(('lidUp', 'lidLo'))}
    ad.action = was; rest(); bpy.context.scene.frame_set(1); bpy.context.view_layer.update()
    for c, m in muted: c.mute = m
    return out
BLINK = read_blink()


def closed(p, weights):
    q = Vector()
    for name, w in weights.items():
        q += float(w) * ((BLINK[name] @ p) if name in BLINK else p)
    return q / sum(weights.values())


n_attr = me.attributes.new('keep_normal', 'FLOAT_VECTOR', 'CORNER')
n_attr.data.foreach_set('vector', np.array([tuple(c.vector) for c in me.corner_normals], np.float32).ravel())
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
nl = bm.loops.layers.float_vector['keep_normal']; uvs = [bm.loops.layers.uv[k] for k in bm.loops.layers.uv.keys()]
dl = bm.verts.layers.deform.active
P = lambda v: M @ v.co

for s in 'LR':
    side = lambda p: Vector(p) if s == 'L' else Vector((2 * MID - p[0], p[1], p[2]))
    out_x = lambda p: abs(p.x - MID)  # how far from the face's middle
    V = {}
    for k, p in [*RIM.items(), *EDGE, *FOLD, *BROW.items()]:
        v = min(bm.verts, key=lambda v: (P(v) - side(p)).length)
        assert (P(v) - side(p)).length < 0.03, (s, k, (P(v) - side(p)).length)
        V[k] = v
    lo_name, in_name, out_name = 'lidLo.' + s, 'lidUpIn.' + s, 'lidUpOut.' + s

    # ---- the outer end, cut again with its new columns
    find = lambda *ks: next(f for f in bm.faces if {V[k] for k in ks} <= set(f.verts))
    plate = {V[k] for k in ('E12', 'R12', 'R13', 'R14', 'R15', 'E17', 'E14', 'E13')}
    under = [f for f in bm.faces if all(v in plate for v in f.verts)]
    front = [find('F10', 'E14', 'F12'), find('E17', 'F12', 'E14')]
    beside = find('B0', 'B1', 'F10', 'F12')
    assert len(under) == 6 and len(set(front)) == 2 and len(beside.verts) == 4, (len(under), len(beside.verts))
    look = {}  # (kind, vertex) -> its texture places and normal
    for kind, fs in (('under', under), ('front', front), ('beside', [beside])):
        for f in fs:
            for l in f.loops: look.setdefault((kind, l.vert), ([l[u].uv.copy() for u in uvs], l[nl].copy()))
    turned = {kind: any(l.vert == V[a] and l.link_loop_next.vert == V[b] for l in f.loops) for kind, f, a, b in
              (('under', find('E12', 'R12', 'E13'), 'R12', 'E12'), ('front', front[0], 'E14', 'F10'), ('beside', beside, 'F10', 'F12'))}
    material, smooth = under[0].material_index, under[0].smooth
    bmesh.ops.delete(bm, geom=list({*under, *front, beside}), context='FACES_ONLY')
    for e in (bm.edges.get((V['E14'], V['E17'])), bm.edges.get((V['F10'], V['F12'])), bm.edges.get((V['E14'], V['F12']))):
        if e and not e.link_faces: bm.edges.remove(e)
    for k, (a, b, f) in CUTS.items():
        v = V[k] = bm.verts.new(V[a].co.lerp(V[b].co, f))
        for kind in ('under', 'front', 'beside'):
            if (kind, V[a]) in look and (kind, V[b]) in look:
                (ua, na), (ub, nb) = look[kind, V[a]], look[kind, V[b]]
                look[kind, v] = ([x.lerp(y, f) for x, y in zip(ua, ub)], na.lerp(nb, f).normalized())
    for kind, fs in (('under', (('E12', 'R12', 'E13'), ('E13', 'R12', 'E14'), ('E14', 'R12', 'R13', 'E15'), ('E15', 'R13', 'R14', 'E16'), ('E16', 'R14', 'R15', 'E17'))),
                     ('front', (('F10', 'E14', 'E15', 'F11'), ('F11', 'E15', 'E16', 'F12'), ('F12', 'E16', 'E17'))),
                     ('beside', (('B0', 'B1', 'F10', 'F11'), ('B0', 'F11', 'F12')))):
        for ks in fs:
            vs = [V[k] for k in ks]
            if kind == 'beside': flip = turned[kind] is False
            else: flip = turned[kind]
            f = bm.faces.new(vs[::-1] if flip else vs); f.material_index = material; f.smooth = smooth
            for l in f.loops:
                uv, n = look[kind, l.vert]
                for u, x in zip(uvs, uv): l[u].uv = x
                l[nl] = n
    for k, z in SHAPE.items():
        p = P(V[k]); p.z = z; V[k].co = Mi @ p

    # ---- the strip's paint: three or four texels from fold to edge, drawn over the whole lid when it is shut, so at
    # its edge it keeps a little inside its own colour, off the dark underside's
    tex = bm.loops.layers.uv[me.uv_layers[0].name]
    fold, edge = [V[k] for k in FOLD_ROW], {V[k] for k in EDGE_ROW}
    strip = [f for f in bm.faces if any(v in fold for v in f.verts) and any(v in edge for v in f.verts) and all(v in edge or v in fold for v in f.verts)]
    assert len(strip) == 22, len(strip)
    above = {l.vert: l[tex].uv.copy() for f in strip for l in f.loops if l.vert in fold}
    line = [above[v] for v in fold if v in above]
    for f in strip:
        for l in f.loops:
            if l.vert not in edge: continue
            uv = l[tex].uv.copy()
            near = min((a + (b - a) * min(max((uv - a).dot(b - a) / (b - a).length_squared, 0), 1) for a, b in zip(line, line[1:])), key=lambda q: (q - uv).length)
            l[tex].uv = uv + (near - uv).normalized() * INSET / 1024

    # ---- the swing
    corner_in, corner_out = P(V['R0']), P(V['R15'])
    along = lambda p: min(max((out_x(p) - out_x(corner_in)) / (out_x(corner_out) - out_x(corner_in)), 0.0), 1.0)
    def lids(v, share):
        """The vertex's lid weights: share of the swing, split between the inner and outer bone by its place; the rest is the skull's, as it was."""
        d = v[dl]
        still = {i: w for n, i in groups.items() if (w := d.get(i, 0)) > 0 and n in deform and n not in (in_name, out_name)} or {groups['Chin']: 1.0}
        for n in (in_name, out_name):
            if groups[n] in d: del d[groups[n]]
        k = (1 - share) / sum(still.values())
        for i, w in still.items():
            if w * k > 1e-4: d[i] = w * k
            elif i in d: del d[i]
        t = along(P(v))
        if share * (1 - t) > 1e-4: d[groups[in_name]] = share * (1 - t)
        if share * t > 1e-4: d[groups[out_name]] = share * t
    # the lower lid's edge with the eyes shut, on from the corner to the strip's end
    lower = [v for v in bm.verts if v[dl].get(groups[lo_name], 0) > 0.01 and any(e.is_boundary for e in v.link_edges)]
    line = [closed(P(v), {n: w for n, i in groups.items() if n in deform and (w := v[dl].get(i, 0)) > 0}) for v in lower] + [corner_in, corner_out, P(V['E17'])]
    line.sort(key=out_x)
    lx, lz = [out_x(p) for p in line], [p.z for p in line]
    def land(v, floor):
        """The share of the swing that takes the vertex down to the height floor(distance out)."""
        p = P(v); t = along(p)
        for w in np.arange(0.0, 1.0001, 0.005):
            q = closed(p, {in_name: w * (1 - t) + 1e-9, out_name: w * t + 1e-9, 'Chin': 1 - w + 1e-9})
            if q.z <= floor(out_x(q)): break
        return float(w)
    def even(row, floor):
        row = sorted(row, key=lambda v: out_x(P(v)))
        raw = np.array([land(v, floor) for v in row]); pad = np.array([raw[0], *raw, raw[-1]])
        out = np.maximum(0.25 * pad[:-2] + 0.5 * pad[1:-1] + 0.25 * pad[2:], raw - 0.02)
        for v, w in zip(row, out): lids(v, float(w))
        return out
    soft = lambda x: (lambda t: t * t * (3 - 2 * t))(min(max(min((x - lx[0]) / TAPER[0], (lx[-1] - x) / TAPER[1]), 0), 1))
    edge = [V[k] for k, _ in EDGE[:-1]] + [V['E15'], V['E16']]
    swing = lambda v: v[dl].get(groups[in_name], 0) + v[dl].get(groups[out_name], 0)
    rim = [v for v in bm.verts if swing(v) > 0.95 and v not in edge and v not in (V['R0'], V['R15'])]
    assert len(rim) == 15, len(rim)
    shares = even(edge, lambda x: np.interp(x, lx, lz) - COVER * soft(x))
    down = sorted((closed(P(v), {n: w for n, i in groups.items() if n in deform and (w := v[dl].get(i, 0)) > 0}) for v in edge), key=out_x)
    ex, ez = [out_x(p) for p in down], [p.z for p in down]
    back = even(rim, lambda x: np.interp(x, ex, ez) + BEHIND * soft(x))
    lids(V['E17'], 0.0)
    for k, w in FOLLOW.items(): lids(V[k], w)
    print(s, 'shares of the swing: edge', ' '.join('%.2f' % w for w in shares), '| rim', ' '.join('%.2f' % w for w in back))

bm.normal_update(); bm.to_mesh(me); bm.free(); me.update()
keep = me.attributes['keep_normal']
nrm = np.empty(len(me.loops) * 3, np.float32); keep.data.foreach_get('vector', nrm)
nrm = nrm.reshape(-1, 3); nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
me.normals_split_custom_set(nrm.tolist())
me.attributes.remove(me.attributes['keep_normal'])
# every face here must look the way its normals do
bad = [p.index for p in me.polygons if p.area > 1e-5 and (c := M @ p.center).y < -8 and 19.2 < c.z < 20.6
       and p.normal.dot(sum((me.corner_normals[l].vector for l in p.loop_indices), Vector())) < -0.2]
print('faces turned against their normals:', bad)

if OUT:
    bpy.ops.wm.save_as_mainfile(filepath=OUT, copy=True); print('saved', OUT)
else:
    bpy.ops.wm.save_mainfile(); print('saved', bpy.data.filepath)
