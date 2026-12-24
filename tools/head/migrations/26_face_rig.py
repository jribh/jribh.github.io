"""head_v2.blend: the face rigged afresh (2026-12-23). Run once; edits the file in place (or writes --out).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/26_face_rig.py [-- --out copy.blend]

The old rig was some eighty bones from a generic face layout, most of which nothing used; brows and cheeks were held
about half by the skull, the mouth's corners 70%, so nothing but small brow raises and blinks could be posed. Now:
- The mesh: long edges over the brow plates, the upper lip, the bands beside the mouth and round its corners are cut
  (each cut lies on the surface as it was, with its texture place and normal between its ends'), so they can bend.
  The resting face is the same surface.
- The mouth's inside: a rounded hollow that goes back into the head, its roof held by the upper lip and skull, its
  floor by the lower lip and jaw, instead of a shallow box.
- The bones (all children of Chin, but the lower lip's and the chin's, which are the jaw's): face_weights.BONES.
- The weights are solved, not painted: each bone holds a core of skin fully (face_weights.py), the skull holds what must stay
  still, and between them the skin is shared out by the smoothest surface through those values (a biharmonic field),
  cut down to four bones a vertex without steps. The lids' own weights (migrations/25) are kept as they were, and so is
  the neck's share.
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from headlib import MOUTH_PATCH
import face_weights, facepose

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[argv.index('--out') + 1]) if '--out' in argv else None
MID = -0.476

arm = bpy.data.objects['Face Armature']; face = bpy.data.objects['Face']; eyes = bpy.data.objects['Eyes']
me = face.data
M = face.matrix_world.copy(); Mi = M.inverted()
Mwi = arm.matrix_world.inverted()
if 'mouthCorner.L' in arm.data.bones:
    raise SystemExit('already applied')

# ---------------------------------------------------------------- the brow raise as it was, to be matched
POSE_FRAME = 11
ad = arm.animation_data
muted = [(c, c.mute) for pb in arm.pose.bones for c in pb.constraints]
for c, _ in muted: c.mute = True
for t in ad.nla_tracks: t.mute = True


def skin_with(action):
    for pb in arm.pose.bones: pb.matrix_basis = Matrix()
    ad.action = bpy.data.actions[action] if action else None
    bpy.context.scene.frame_set(POSE_FRAME if action else 1); bpy.context.view_layer.update()
    ob = face.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = ob.to_mesh()
    co = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', co); ob.to_mesh_clear()
    return co


rise = skin_with('Expr_BrowsUp') - skin_with(None)
me.attributes.new('old_rise', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', rise)

# ---------------------------------------------------------------- the mesh
nrm = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', nrm)
me.attributes.new('keep_normal', 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', nrm)
me.calc_loop_triangles()
tris = {}
for t in me.loop_triangles:
    tris.setdefault(t.polygon_index, []).append(tuple(t.vertices))
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
nl = bm.loops.layers.float_vector['keep_normal']; uvl = bm.loops.layers.uv['UVMap']; dl = bm.verts.layers.deform.active
P = lambda v: M @ v.co
in_patch = lambda uv: MOUTH_PATCH[0] < uv.x < MOUTH_PATCH[0] + MOUTH_PATCH[2] and MOUTH_PATCH[1] < uv.y < MOUTH_PATCH[1] + MOUTH_PATCH[2]


def longest(p):
    """The longest an edge may be here (world units), or None where the mesh is left alone."""
    u, z = abs(p.x - MID), p.z
    if p.y > -7.5: return None
    if math.hypot(u - 2.05, z - 13.75) < 0.9: return 0.42
    if u < 3.1 and 13.2 < z < 16.05: return 0.62
    if u < 3.75 and 21.45 < z < 23.9: return 0.85
    return None


# the flat panel behind the eyes (four corners, on its own) stays as it is
panel = {v for f in bm.faces for v in f.verts if len({w for x in f.verts for e in x.link_edges for w in e.verts}) == len(f.verts)}
print('panel: %d vertices left alone' % len(panel))

# the old cavity goes
old = [f for f in bm.faces if all(in_patch(l[uvl].uv) for l in f.loops)]
cav = {v for f in old for v in f.verts}
lip = {v for v in cav if any(f not in old for f in v.link_faces)}
order = {f: f.index for f in bm.faces}
bmesh.ops.delete(bm, geom=[v for v in cav if v not in lip], context='VERTS')
stray = [f for f in bm.faces if f in order and all(v in lip for v in f.verts) and all(in_patch(l[uvl].uv) for l in f.loops)]
if stray: bmesh.ops.delete(bm, geom=stray, context='FACES_ONLY')
print('cavity: %d faces out, %d lip vertices' % (len(old), len(lip)))
# faces that will be cut: into the triangles they are drawn as
byidx = {v.index: v for v in bm.verts}
work = [f for f in bm.faces if len(f.verts) > 3 and any((L := longest((P(e.verts[0]) + P(e.verts[1])) / 2)) and (P(e.verts[0]) - P(e.verts[1])).length > L for e in f.edges)]
work += [f for f in bm.faces if len(f.verts) > 4 and f not in work and P(f.verts[0]).y < -2]  # (many-sided: split as they are drawn, whichever way they bend)
for f in work:
    own = {frozenset((e.verts[0].index, e.verts[1].index)) for e in f.edges}
    diag = {frozenset((t[i], t[(i + 1) % 3])) for t in tris[order[f]] for i in range(3)} - own
    parts = [f]
    for d in diag:
        a, b = (byidx[i] for i in d)
        g = next((g for g in parts if a in g.verts and b in g.verts), None)
        if g:
            new, _ = bmesh.utils.face_split(g, a, b)
            parts.append(new)


def cut(e):
    a, b = e.verts; fs = list(e.link_faces)
    for f in fs:
        if len(f.verts) > 3:  # an untouched neighbour: triangles from here on
            t = tris.get(order.get(f))
            own = {frozenset((x.verts[0].index, x.verts[1].index)) for x in f.edges}
            parts = [f]
            for d in ({frozenset((q[i], q[(i + 1) % 3])) for q in t for i in range(3)} - own) if t else ():
                p, q = (byidx.get(i) for i in d)
                g = next((g for g in parts if p in g.verts and q in g.verts), None)
                if g: parts.append(bmesh.utils.face_split(g, p, q)[0])
    fs = list(e.link_faces)
    _, v = bmesh.utils.edge_split(e, a, 0.5)
    for f in fs:
        if len(f.verts) == 4:
            ls = list(f.verts); k = ls.index(v)
            bmesh.utils.face_split(f, v, ls[(k + 2) % 4])
    return v


n0 = len(bm.verts); idx = max(byidx) + 1
while True:
    long = []
    for e in bm.edges:
        L = longest((P(e.verts[0]) + P(e.verts[1])) / 2) if e.verts[0] not in panel else None
        if L and (d := (P(e.verts[0]) - P(e.verts[1])).length / L) > 1 and e.link_faces and not (e.verts[0] in lip and e.verts[1] in lip):
            long.append((d, e))
    if not long: break
    long.sort(key=lambda t: -t[0]); hit = set(); done = 0
    for d, e in long:  # the longest first, no two in one face
        if not e.is_valid or any(f in hit for f in e.link_faces): continue
        v = cut(e); v.index = idx; byidx[idx] = v; idx += 1; done += 1
        hit.update(v.link_faces)
    if len(bm.verts) - n0 > 900: raise SystemExit('too many cuts')
print('cuts: %d vertices added' % (len(bm.verts) - n0))

# the lips' edges, in order from the head's right corner; upper and lower
lipe = [e for e in bm.edges if e.is_boundary and e.verts[0] in lip and e.verts[1] in lip]
near = {}
for e in lipe:
    for v, w in (tuple(e.verts), tuple(e.verts)[::-1]): near.setdefault(v, []).append(w)
ends = sorted((v for v in lip), key=lambda v: P(v).x); c0, c1 = ends[0], ends[-1]
chains = []
for first in near[c0]:
    ch = [c0, first]
    while ch[-1] != c1 and len(ch) <= len(lip): ch.append(next(w for w in near[ch[-1]] if w != ch[-2]))
    chains.append(ch)
height = lambda ch: sum(sum((M @ f.calc_center_median()).z for f in v.link_faces) / len(v.link_faces) for v in ch[1:-1]) / (len(ch) - 2)
lower, upper = sorted(chains, key=height)
assert len(upper) == len(lower), (len(upper), len(lower))
N = len(upper)
arc = np.concatenate([[0], np.cumsum([(P(upper[i + 1]) - P(upper[i])).length for i in range(N - 1)])]); arc /= arc[-1]
print('lips: %d places; corners at %s, %s' % (N, [round(x, 2) for x in P(c0)], [round(x, 2) for x in P(c1)]))


def row(src, back, up):
    out = [src[0]]
    for i in range(1, N - 1):
        s = math.sin(math.pi * arc[i]); p = P(src[i])
        q = p + Vector((-(p.x - MID) * 0.12 * back, back * s ** 0.6, up * s))
        v = bm.verts.new(Mi @ q, src[i]); out.append(v)
    return out + [src[-1]]




up1, up2 = row(upper, 0.28, 0.05), row(upper, 1.0, 0.45)
lo1, lo2 = row(lower, 0.28, -0.05), row(lower, 1.0, -0.45)
back = row(upper, 1.9, 0.0)
rows = [upper, up1, up2, back, lo2, lo1, lower]
inner = []
heart = Mi @ (P(upper[N // 2]) + Vector((0, 0.8, -0.05)))


def quad(a, b):
    for i in range(N - 1):
        vs = []
        for v in (a[i], a[i + 1], b[i + 1], b[i]):
            if v not in vs: vs.append(v)
        if len(vs) < 3: continue
        f = bm.faces.new(vs); f.smooth = True; f.material_index = 0; f.normal_update()
        c = f.calc_center_median()
        if f.normal.dot(Vector((c.x, heart.y, heart.z)) - c) < 0: f.normal_flip()  # (they face into the hollow)
        inner.append(f)
for a, b in zip(rows, rows[1:]): quad(a, b)
for e in lipe: e.smooth = False
for f in inner: f.normal_update()
# Lit as if it faced the viewer: the red lights stand behind the head and nothing on the site shadows them, so
# surfaces that lean toward them inside the mouth glowed orange.
ahead = (M.to_3x3().transposed() @ Vector((0, -1, 0))).normalized()
vn = {l.vert for f in inner for l in f.loops}
pu, pv, ps = MOUTH_PATCH
xs = [P(v).x for v in vn]; x0, x1 = min(xs), max(xs)
depth = {v: k / 6 for k, r in enumerate(rows) for v in r[1:-1]}
for f in inner:
    for l in f.loops:
        l[nl] = ahead
        l[uvl].uv = (pu + ps * (0.25 + 0.5 * (P(l.vert).x - x0) / (x1 - x0)), pv + ps * (0.25 + 0.5 * depth.get(l.vert, 0.5)))
print('mouth: %d faces inside' % len(inner))

# two faces on the same corners: the one looking into the head goes, or the second of two alike
twins = {}
for f in bm.faces: twins.setdefault(frozenset(f.verts), []).append(f)
extra = [max(fs, key=lambda f: (round(f.normal.y, 3), f.index)) for fs in twins.values() if len(fs) > 1]
print('doubled faces out:', len(extra))
for f in extra: bm.faces.remove(f)

bm.verts.index_update(); bm.faces.index_update()
rowidx = [[v.index for v in r] for r in rows]
bm.normal_update(); bm.to_mesh(me); bm.free(); me.update()
keep = me.attributes['keep_normal']
nrm = np.empty(len(me.loops) * 3, np.float32); keep.data.foreach_get('vector', nrm)
nrm = nrm.reshape(-1, 3); nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
me.normals_split_custom_set(nrm.tolist())
me.attributes.remove(me.attributes['keep_normal'])

# ---------------------------------------------------------------- the weights
face_weights.make_bones(face, arm)
face_weights.solve(face, arm, rowidx)

# ---------------------------------------------------------------- the clips the site plays
# Expr_Blink and Expr_NostrilFlare move bones that stayed. Expr_BrowsUp: the moves of the new brow bones that come
# nearest to what the old clip did to the skin (least squares over the brows).
a = me.attributes['old_rise']; rise = np.empty(len(me.vertices) * 3, np.float32); a.data.foreach_get('vector', rise); me.attributes.remove(a)
R3 = np.array(M.to_3x3()); rise = rise.reshape(-1, 3) @ R3.T
co = np.array([tuple(M @ v.co) for v in me.vertices]); part = (co[:, 1] < -5) & (co[:, 2] > 20.6) & (co[:, 2] < 26.5)
BROWS = ['glabella'] + [n + s for n in ('browIn', 'browMid', 'browOut') for s in ('.L', '.R')]
ids = {face.vertex_groups[n].index: k for k, n in enumerate(BROWS)}; W = np.zeros((len(co), len(BROWS)))
for v in me.vertices:
    for g in v.groups:
        if g.group in ids: W[v.index, ids[g.group]] = g.weight
part &= W.sum(1) > 0.9  # (the brows themselves; the forehead above follows on its own weights)
A, B = W[part], rise[part]
moves = np.linalg.solve(A.T @ A + 1e-3 * np.eye(len(BROWS)), A.T @ B)
print('brow raise: the brows rose %.3f (mean) and rise %.3f now; left over %.3f (rms, %d vertices)' % (B[:, 2].mean(), (A @ moves)[:, 2].mean(), np.sqrt(((A @ moves - B) ** 2).sum(1).mean()), part.sum()))


def clip(name, pose):
    """The clip anew: rest at frame 1, pose() at POSE_FRAME; its bones are those pose() returns."""
    ad.action = None; old = bpy.data.actions[name]; old.name = name + ' old'
    act = bpy.data.actions.new(name); act.use_fake_user = True; ad.action = act
    for frame in (1, POSE_FRAME):
        for pb in arm.pose.bones: pb.matrix_basis = Matrix()
        names = pose()
        for n in names:
            pb = arm.pose.bones[n]
            if frame == 1: pb.matrix_basis = Matrix()
            for path in ('location', 'rotation_quaternion'): pb.keyframe_insert(path, frame=frame, group=n)
    slot = ad.action_slot; ad.action = None
    for t in ad.nla_tracks:
        for st in t.strips:
            if st.action == old: st.action = act; st.action_slot = slot
    bpy.data.actions.remove(old)
    for pb in arm.pose.bones: pb.matrix_basis = Matrix()


def brows():
    for n, mv in zip(BROWS, moves):
        pb = arm.pose.bones[n]; pb.location = pb.bone.matrix_local.to_3x3().inverted() @ (Mwi.to_3x3() @ Vector(mv))
    return BROWS


def lips():
    facepose.apply(facepose.settle({'jaw': [0, -0.07], 'lip': [0, 0.08]}))
    return ['jaw', 'mouthCorner.L', 'mouthCorner.R', 'lipUp', 'lipUpSide.L', 'lipUpSide.R']


clip('Expr_BrowsUp', brows)
facepose.setup()
clip('Expr_LipsPart', lips)
for c, was in muted: c.mute = was
bpy.context.scene.frame_set(1)

# the eyes' sockets were on the old blink bones, which never moved
gi = {g.name: g for g in eyes.vertex_groups}
chin = gi.get('Chin') or eyes.vertex_groups.new(name='Chin')
old_ids = {gi[n].index for n in ('blink.L', 'blink.R') if n in gi}
for v in eyes.data.vertices:
    w = sum(g.weight for g in v.groups if g.group in old_ids)
    if w > 0: chin.add([v.index], min(1.0, w), 'REPLACE')
for n in ('blink.L', 'blink.R'):
    if n in gi: eyes.vertex_groups.remove(eyes.vertex_groups[n])

if OUT:
    bpy.ops.wm.save_as_mainfile(filepath=OUT, copy=True); print('saved', OUT)
else:
    bpy.ops.wm.save_mainfile(); print('saved', bpy.data.filepath)
