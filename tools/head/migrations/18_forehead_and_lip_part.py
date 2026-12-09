"""head_v2.blend: the forehead follows the brows, and the lips can part (2026-12-10). Run once; edits the file in place.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/18_forehead_and_lip_part.py -- [--dry-run]

The forehead. The brow raise moved the brows about 0.13 units but the forehead's two plates above them (and the
temples) hardly at all (0.01 to 0.03), so the brows slid up under a still forehead. Real brows are raised by the
forehead's muscle, which carries the skin above them most and the hairline not at all. Now:
- New bones browLift.L/R (children of Chin) move straight up LIFT x the brows' own rise in Expr_BrowsUp.
- Their weights: full (LIFT_W) from the top of the brows' weights up PLATEAU, then fading out over FADE, so the plates
  ride up a little and the skin above them gathers; out past the brows' ends to the temples (fading over SIDE), and
  fading behind the temples (under the hair). Each side's weight fades across the middle, so one brow raised lifts its
  own plate. The brows' own weights are left as they were; the new weight is taken from the other bones only.

The lips. The mouth was closed geometry, the lips one surface folding into a line. Now:
- The mouth's line is cut between its corners (MOUTH_ANGLE: the deep crease's edges), so the upper and lower lips are
  separate edges that meet at the corners. Corner normals are kept.
- Behind the cut, a small dark cavity: an inner surface for each lip going back from its edge, and a back wall
  between them, tapering to the corners. At rest it is shut behind the lips and can't be seen. Its UVs take a patch in
  the face texture's free top right corner (PATCH), painted dark in both themes' masters and fully shadowed in the
  shadow mask (and in the legacy mask a rebuild reads), so in either theme the opening shows dark.
- New bones: jawOpen (a child of Chin, its head on the jaw's hinge in front of the ears) turns the jaw down; lipUp
  lifts the upper lip a little. Their weights are harmonic (smooth over the surface): jawOpen 1 on the lower lip's
  edge, the lower lip and the chin, 0 on the upper lip's edge and lip, the face above the mouth, behind the hinge and
  down the throat; between them the cheeks, the jaw's sides and its underside stretch smoothly, and the mouth's
  corners take half. lipUp likewise, 1 at the upper lip's edge and 0 away from it. The cavity's vertices follow
  their lip's edge.
- Expr_LipsPart: jawOpen turns until the lower lip's middle drops JAW_DROP; lipUp rises LIP_UP and comes forward
  LIP_FWD.

After this the light theme can be rebaked (themes.py bake light) but needn't be: at rest nothing visible changes.
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRY = '--dry-run' in argv
arg = lambda k, d: float(argv[argv.index(k) + 1]) if k in argv else d

MID = -0.476  # the face's middle (x)
# forehead
LIFT = arg('--lift', 1.0)       # browLift's rise, as a share of the brows' mean rise
LIFT_W = arg('--liftw', 0.45)   # its weight just above the brows
PLATEAU, FADE = 0.8, 3.5        # full weight up this far above the brows' top, then fading out over this
SIDE = 2.0                      # past the brows' outer ends, fading out over this (world x)
# lips
MOUTH_ANGLE = -60.0             # the mouth line's edges fold more than this (degrees, concave)
MOUTH_HALF = 1.85               # and lie within this of the middle (x): the corners are the line's ends
HINGE = Vector((MID, -3.5, 17.0))  # the jaw's hinge, in front of the ears
JAW_DROP = arg('--drop', 0.10)  # how far the lower lip's middle drops
LIP_UP = arg('--up', 0.03)      # the upper lip's rise
LIP_FWD = arg('--lipfwd', 0.01)
CAV_DEPTH, CAV_HEIGHT = 0.45, 0.16  # the cavity: how far back it goes, how far each lip's inner surface rises/falls
PATCH = (0.77, 0.81, 0.06)      # the cavity's texture patch: u, v of its corner and its side (in the free top right)
DARK_SRGB = (6, 5, 7)           # dark mode's cavity colour (8-bit sRGB)
LIGHT_SRGB = (40, 36, 46)       # light mode's: a deep cool grey, as the pale room's shadows
MAX_INFLUENCES = 4
REST_FRAME, POSE_FRAME = 1, 11
NORMAL_KEY = 'mig18_corner_normal'

arm = bpy.data.objects['Face Armature']
face = bpy.data.objects['Face']
me = face.data
Mw = arm.matrix_world.copy(); Mw_inv = Mw.inverted()
M = face.matrix_world.copy(); M_inv = M.inverted()
deform = {b.name for b in arm.data.bones if b.use_deform}
NEW_BONES = ('browLift.L', 'browLift.R', 'jawOpen', 'lipUp')
if any(n in arm.data.bones for n in NEW_BONES):
    raise SystemExit('already applied: %s exist' % ', '.join(n for n in NEW_BONES if n in arm.data.bones))


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def fcurves(act):
    return [fc for l in act.layers for s in l.strips for b in s.channelbags for fc in b.fcurves]


def reset_pose():
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def set_world(pb, A):
    """Pose a bone by a world-space transform A (about its head, and any move)."""
    pb.matrix = (Mw_inv @ A @ Mw) @ pb.bone.matrix_local
    pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


muted = [(c, c.mute) for pb in arm.pose.bones for c in pb.constraints]
for c, _ in muted:
    c.mute = True
ad = arm.animation_data
ad.action = None
for t in ad.nla_tracks:
    t.mute = True
reset_pose()


def evaluated_coords():
    dg = bpy.context.evaluated_depsgraph_get()
    ob = face.evaluated_get(dg)
    m = ob.to_mesh()
    co = np.array([tuple(M @ v.co) for v in m.vertices])
    ob.to_mesh_clear()
    return co


def apply_action(act, w=1.0):
    from mathutils import Quaternion
    vals = {}
    for fc in fcurves(act):
        vals.setdefault(fc.data_path, {})[fc.array_index] = (fc.evaluate(REST_FRAME), fc.evaluate(POSE_FRAME))
    for path, comps in vals.items():
        pb = arm.pose.bones[path.split('"')[1]]; prop = path.rsplit('.', 1)[1]
        if prop == 'rotation_quaternion':
            d = Quaternion([comps[i][0] for i in range(4)]).inverted() @ Quaternion([comps[i][1] for i in range(4)])
            pb.rotation_quaternion = pb.rotation_quaternion @ Quaternion((1, 0, 0, 0)).slerp(d, w)
        elif prop == 'location':
            for i in range(3):
                pb.location[i] += (comps[i][1] - comps[i][0]) * w
    bpy.context.view_layer.update()


# ---------------------------------------------------------------- the brows' rise (before any change)
gi = {g.name: g.index for g in face.vertex_groups}
gname = {i: n for n, i in gi.items()}
brow_ids = {i for n, i in gi.items() if n.startswith('brow.')}
rest_co = evaluated_coords()
apply_action(bpy.data.actions['Expr_BrowsUp'])
brow_rise = evaluated_coords() - rest_co
reset_pose()
browsum = np.array([sum(g.weight for g in v.groups if g.group in brow_ids) for v in me.vertices])
core = browsum >= 0.9 * browsum.max()
BROW_RISE = float(brow_rise[core, 2].mean())
print('brows rise %.3f (mean over %d vertices at full brow weight, %.2f)' % (BROW_RISE, core.sum(), browsum.max()))


# ---------------------------------------------------------------- cut the mouth, build the cavity
n = np.empty(len(me.loops) * 3, np.float32)
me.corner_normals.foreach_get('vector', n)
me.attributes.new(NORMAL_KEY, 'FLOAT_VECTOR', 'CORNER').data.foreach_set('vector', n)

bm = bmesh.new(); bm.from_mesh(me)
bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table()
cnl = bm.loops.layers.float_vector[NORMAL_KEY]
uvl = bm.loops.layers.uv['UVMap']
dl = bm.verts.layers.deform.active
W = lambda v: M @ v.co

line = []
for e in bm.edges:
    a, b = W(e.verts[0]), W(e.verts[1])
    if len(e.link_faces) != 2 or not all(abs(p.x - MID) < MOUTH_HALF and 13.3 < p.z < 14.2 and p.y < -9.5 for p in (a, b)):
        continue
    if math.degrees(e.calc_face_angle_signed()) < MOUTH_ANGLE:
        line.append(e)
deg = {}
for e in line:
    for v in e.verts:
        deg[v] = deg.get(v, 0) + 1
ends = [v for v, d in deg.items() if d == 1]
assert len(ends) == 2 and all(d <= 2 for d in deg.values()), 'the mouth line is not one chain: %s' % sorted(deg.values())
# order it from the head's right corner (x below the middle) to its left
start = min(ends, key=lambda v: W(v).x)
chain = [start]; used = set()
while len(chain) < len(deg):
    v = chain[-1]
    e = next(e for e in v.link_edges if e in line and e not in used)
    used.add(e); chain.append(e.other_vert(v))
print('mouth line: %d vertices from x=%.2f to %.2f' % (len(chain), W(chain[0]).x, W(chain[-1]).x))
chain_idx = [v.index for v in chain]

bmesh.ops.split_edges(bm, edges=line)
bm.verts.ensure_lookup_table()
# After the cut each inner vertex of the line is two: the one whose faces lie above the line is the upper lip's.
pos = [W(v).copy() for v in chain]


def lip_copies(p):
    near = [v for v in bm.verts if (W(v) - p).length < 1e-5]
    def side(v):
        return sum((M @ f.calc_center_median()).z for f in v.link_faces) / max(1, len(v.link_faces)) - p.z
    near.sort(key=side, reverse=True)
    return near


upper, lower = [chain[0]], [chain[0]]
for p in pos[1:-1]:
    cp = lip_copies(p)
    assert len(cp) == 2, 'expected the cut to split each inner vertex in two, found %d' % len(cp)
    upper.append(cp[0]); lower.append(cp[1])
corner_r, corner_l = lip_copies(pos[0]), lip_copies(pos[-1])
assert len(corner_r) == 1 and len(corner_l) == 1, 'the corners must stay joined'
upper.append(corner_l[0]); lower.append(corner_l[0])
upper[0] = lower[0] = corner_r[0]

# The cavity: an inner surface back from each lip's edge and a back wall, shrinking to the corners.
L = len(upper)
arc = np.concatenate([[0], np.cumsum([(pos[i + 1] - pos[i]).length for i in range(L - 1)])])
t = arc / arc[-1]
up_in, lo_in = [upper[0]], [lower[0]]
for i in range(1, L - 1):
    s = math.sin(math.pi * t[i])
    d = CAV_DEPTH * (0.35 + 0.65 * s)
    for src, sign, out in ((upper[i], 1, up_in), (lower[i], -1, lo_in)):
        nv = bm.verts.new(M_inv @ (W(src) + Vector((0, d, sign * CAV_HEIGHT * s))), src)  # with src's weights
        out.append(nv)
up_in.append(upper[-1]); lo_in.append(lower[-1])
bm.verts.ensure_lookup_table()

centre = M_inv @ (pos[L // 2] + Vector((0, CAV_DEPTH * 0.5, 0)))
new_faces = []


def add(vs, inward):
    vs = [v for k, v in enumerate(vs) if v not in vs[:k]]  # the corners' quads become triangles
    if len(vs) < 3:
        return
    f = bm.faces.new(vs)
    f.smooth = False
    f.normal_update()
    # the inner surfaces face into the cavity
    if (f.normal.dot(centre - f.calc_center_median()) < 0) == inward:
        f.normal_flip()
    new_faces.append(f)


for i in range(L - 1):
    add([upper[i], upper[i + 1], up_in[i + 1], up_in[i]], True)
    add([lower[i], lower[i + 1], lo_in[i + 1], lo_in[i]], True)
    add([up_in[i], up_in[i + 1], lo_in[i + 1], lo_in[i]], True)
for f in new_faces:
    f.material_index = 0
    for c in f.loops:
        c[cnl] = f.normal
# Their texture: the patch's middle half, by the cavity's own layout (x across, height up).
pu, pv, ps = PATCH
xs = [W(v).x for f in new_faces for v in f.verts]; zs = [W(v).z for f in new_faces for v in f.verts]
x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
for f in new_faces:
    for c in f.loops:
        p = W(c.vert)
        c[uvl].uv = (pu + ps * (0.25 + 0.5 * (p.x - x0) / (x1 - x0)), pv + ps * (0.25 + 0.5 * (p.z - z0) / (z1 - z0)))
print('cavity: %d faces, %d new vertices' % (len(new_faces), 2 * (L - 2)))
bm.verts.index_update(); bm.edges.index_update(); bm.faces.index_update()  # as to_mesh will number them

upper_idx = [v.index for v in upper[1:-1]]; lower_idx = [v.index for v in lower[1:-1]]
up_in_idx = [v.index for v in up_in[1:-1]]; lo_in_idx = [v.index for v in lo_in[1:-1]]
corner_idx = [upper[0].index, upper[-1].index]
edges = np.array([(e.verts[0].index, e.verts[1].index) for e in bm.edges])
elen = np.array([e.calc_length() for e in bm.edges])
cavity_verts = set(up_in_idx + lo_in_idx)

bm.to_mesh(me); bm.free()
a = me.attributes[NORMAL_KEY]
n = np.empty(len(me.loops) * 3, np.float32)
a.data.foreach_get('vector', n)
me.attributes.remove(a)
me.normals_split_custom_set(n.reshape(-1, 3).tolist())
me.update()


# ---------------------------------------------------------------- the patch must be free in the texture
def patch_is_free():
    """None if no face but the cavity's has UVs in the patch (each new face has a cavity vertex)."""
    uv = me.uv_layers['UVMap'].data
    for p in me.polygons:
        if any(v in cavity_verts for v in p.vertices):
            continue
        us = [uv[l].uv for l in p.loop_indices]
        if min(u.x for u in us) < pu + ps and max(u.x for u in us) > pu and min(u.y for u in us) < pv + ps and max(u.y for u in us) > pv:
            return p.index
    return None


hit = patch_is_free()
assert hit is None, 'the texture patch overlaps face %d' % hit


# ---------------------------------------------------------------- harmonic weights
nv = len(me.vertices)
co = np.array([tuple(M @ v.co) for v in me.vertices])
# The surface only: the cavity's back wall joins the two lips, which must stay apart (its vertices follow their lip).
skin = np.array([a not in cavity_verts and b not in cavity_verts for a, b in edges])
ei, ej = edges[skin, 0], edges[skin, 1]
ew = 1.0 / np.maximum(elen[skin], 1e-4)


def harmonic(fixed):
    """Smooth weights over the surface: the fixed vertices keep their values ({index: value}), the rest are the
    weighted mean of their neighbours (solved by conjugate gradients). Vertices joined to none of the fixed ones get 0."""
    x = np.zeros(nv)
    is_fixed = np.zeros(nv, bool)
    for k, val in fixed.items():
        x[k] = val; is_fixed[k] = True
    deg = np.bincount(ei, ew, nv) + np.bincount(ej, ew, nv)

    def Lx(v):  # the graph Laplacian times v
        return deg * v - np.bincount(ei, ew * v[ej], nv) - np.bincount(ej, ew * v[ei], nv)
    free = ~is_fixed
    b = -Lx(np.where(is_fixed, x, 0.0))
    b[is_fixed] = 0
    y = np.zeros(nv)
    r = b.copy(); r[is_fixed] = 0
    p = r.copy(); rr = r @ r
    for _ in range(5000):
        Ap = Lx(p); Ap[is_fixed] = 0
        al = rr / max(p @ Ap, 1e-30)
        y += al * p; r -= al * Ap
        rn = r @ r
        if rn < 1e-14:
            break
        p = r + (rn / rr) * p; rr = rn
    x[free] = y[free]
    return np.clip(x, 0, 1)


groups = {g.name: g for g in face.vertex_groups}
lipT = np.zeros(nv); lipB = np.zeros(nv)
for v in me.vertices:
    for g in v.groups:
        nm = gname.get(g.group, '')
        if nm.startswith('lip.T'): lipT[v.index] += g.weight
        if nm.startswith('lip.B'): lipB[v.index] += g.weight
dx = np.abs(co[:, 0] - MID)
fwd = HINGE.y - co[:, 1]  # in front of the hinge
mouth_z = float(np.mean([p.z for p in pos]))

jaw_fixed = {}
for i in range(nv):
    if i in cavity_verts:
        continue
    if co[i, 2] > 15.3 or fwd[i] < 0.5 or co[i, 2] < 8.0:  # the face above the mouth, behind the hinge, the throat
        jaw_fixed[i] = 0.0
    elif lipT[i] > 0.3 and co[i, 2] > mouth_z - 0.05:
        jaw_fixed[i] = 0.0
    elif (lipB[i] > 0.3 and co[i, 2] < mouth_z + 0.05) or (dx[i] < 1.4 and 9.6 < co[i, 2] < 12.6 and co[i, 1] < -9.4):
        jaw_fixed[i] = 1.0  # the lower lip, the chin's front
for i in upper_idx: jaw_fixed[i] = 0.0
for i in lower_idx: jaw_fixed[i] = 1.0
w_jaw = harmonic(jaw_fixed)

up_fixed = {}
for i in range(nv):
    if i in cavity_verts:
        continue
    if co[i, 2] > 15.0 or dx[i] > 2.6 or co[i, 2] < mouth_z - 0.05 or fwd[i] < 5.0:
        up_fixed[i] = 0.0
for i in upper_idx: up_fixed[i] = 1.0
for i in lower_idx: up_fixed[i] = 0.0
w_up = harmonic(up_fixed) * (1 - w_jaw)
for src, dst in zip(upper_idx + lower_idx, up_in_idx + lo_in_idx):
    w_jaw[dst] = w_jaw[src]; w_up[dst] = w_up[src]
print('jawOpen: %d vertices over 0.01, corners %.2f %.2f; lipUp: %d over 0.01' % (
    (w_jaw > 0.01).sum(), w_jaw[corner_idx[0]], w_jaw[corner_idx[1]], (w_up > 0.01).sum()))


# ---------------------------------------------------------------- forehead weights
front = co[:, 1] < -6.0
bins = np.arange(-6.0, 5.01, 0.25)
tops = []
browsum = np.zeros(nv)
for v in me.vertices:
    browsum[v.index] = sum(g.weight for g in v.groups if g.group in brow_ids)
for b in bins:
    m = front & (np.abs(co[:, 0] - b) < 0.25) & (browsum > 0.5 * browsum.max()) & (co[:, 2] > 19.5)
    tops.append(co[m, 2].max() if m.any() else np.nan)
tops = np.array(tops); ok = ~np.isnan(tops)
brow_x = bins[ok]
top_z = np.convolve(np.pad(tops[ok], 2, mode='edge'), np.ones(5) / 5, mode='valid')  # smoothed along the brows
x_out_l, x_out_r = brow_x.max(), brow_x.min()
print('brows top: z %.2f (middle) to %.2f / %.2f (ends at x %.2f, %.2f)' % (
    float(np.interp(MID, brow_x, top_z)), top_z[0], top_z[-1], x_out_r, x_out_l))
w_lift = np.zeros(nv)
for i in range(nv):
    x, y, z = co[i]
    zt = float(np.interp(x, brow_x, top_z))
    if z < zt - 0.3 or y > -2.0:
        continue
    h = z - zt
    w = LIFT_W * (1 - smooth((h - PLATEAU) / FADE))
    past = max(x - x_out_l, x_out_r - x, 0.0)
    w *= 1 - smooth(past / SIDE)
    w *= smooth((-2.0 - y) / 2.5)  # behind the temples, under the hair
    w_lift[i] = w
side_L = np.array([smooth((x - MID) / 1.2 + 0.5) for x in co[:, 0]])


# ---------------------------------------------------------------- weights into the groups
for nm in NEW_BONES:
    if nm not in groups:
        groups[nm] = face.vertex_groups.new(name=nm)
gname = {g.index: g.name for g in face.vertex_groups}
changed = 0
for v in me.vertices:
    i = v.index
    add_w = {}
    if w_jaw[i] > 0.002: add_w['jawOpen'] = w_jaw[i]
    if w_up[i] > 0.002: add_w['lipUp'] = w_up[i]
    cur = {gname[g.group]: g.weight for g in v.groups if gname[g.group] in deform and g.weight > 0}
    keep_brows = {}
    if w_lift[i] > 0.002:
        # taken from the bones other than the brows': the brows keep theirs
        keep_brows = {k: x for k, x in cur.items() if k.startswith('brow.')}
        other = sum(x for k, x in cur.items() if not k.startswith('brow.'))
        lift = min(w_lift[i] * (1 - sum(keep_brows.values())), other)
        if lift > 0.002:
            add_w['browLift.L'] = lift * side_L[i]
            add_w['browLift.R'] = lift * (1 - side_L[i])
    if not add_w:
        continue
    total = sum(cur.values()) or 1.0
    wa = min(1.0, sum(add_w.values()))
    rest_scale = 1.0 - wa
    if keep_brows:  # the brows' weights stay; only the others give way
        other = {k: x for k, x in cur.items() if k not in keep_brows}
        so = sum(other.values()) or 1.0
        others_after = max(0.0, so / total - wa)
        rest = [(k, x / total) for k, x in keep_brows.items()] + [(k, x / so * others_after) for k, x in other.items()]
    else:
        rest = [(k, x / total * rest_scale) for k, x in cur.items()]
    items = sorted([kv for kv in add_w.items() if kv[1] > 0.002] + [kv for kv in rest if kv[1] > 0.002], key=lambda kv: -kv[1])
    items = items[:MAX_INFLUENCES]
    sw = sum(x for _, x in items)
    keep = {k: x / sw for k, x in items}
    for k in cur:
        if k not in keep:
            groups[k].remove([i])
    for k, x in keep.items():
        groups[k].add([i], x, 'REPLACE')
    changed += 1
print('weights changed on %d vertices' % changed)


# ---------------------------------------------------------------- bones
bpy.context.view_layer.objects.active = arm
for o in bpy.context.view_layer.objects:
    o.select_set(o == arm)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
up_arm = (Mw_inv.to_3x3() @ Vector((0, 0, 1))).normalized()
plate = lambda s: Vector((MID + s * 2.8, -9.4, 23.3))
lip_mid = pos[L // 2]
heads = {'browLift.L': plate(1), 'browLift.R': plate(-1), 'jawOpen': HINGE, 'lipUp': lip_mid + Vector((0, 0, 0.3))}
for nm, hd in heads.items():
    bone = eb.new(nm)
    bone.head = Mw_inv @ hd
    bone.tail = Mw_inv @ (hd + Vector((0, -0.6, 0)))
    bone.align_roll(up_arm)
    bone.parent = eb['Chin']; bone.use_connect = False; bone.use_deform = True
bpy.ops.object.mode_set(mode='OBJECT')
coll = arm.data.collections.get('Expressions') or arm.data.collections.new('Expressions')
for nm in NEW_BONES:
    coll.assign(arm.data.bones[nm])


# ---------------------------------------------------------------- the clips
def key_pose(act, pose, names):
    """Keys the named bones in act: rest at REST_FRAME, pose() at POSE_FRAME."""
    ad.action = act
    reset_pose()
    pbs = [arm.pose.bones[nm] for nm in names]
    for pb in pbs:
        pb.rotation_mode = 'QUATERNION'
        for path in ('location', 'rotation_quaternion'):
            pb.keyframe_insert(path, frame=REST_FRAME, group=pb.name)
    pose()
    for pb in pbs:
        for path in ('location', 'rotation_quaternion'):
            pb.keyframe_insert(path, frame=POSE_FRAME, group=pb.name)
    ad.action = None
    reset_pose()


def pose_lift():
    for s in 'LR':
        set_world(arm.pose.bones['browLift.' + s], Matrix.Translation(Vector((0, 0, LIFT * BROW_RISE))))


key_pose(bpy.data.actions['Expr_BrowsUp'], pose_lift, ['browLift.L', 'browLift.R'])

# the jaw's turn for the lower lip's middle to drop JAW_DROP
lo_mid = co[lower_idx[len(lower_idx) // 2]]
lo_mid = Vector(lo_mid)


def jaw_turn(deg):
    return Matrix.Translation(HINGE) @ Matrix.Rotation(math.radians(deg), 4, 'X') @ Matrix.Translation(-HINGE)


sense = 1.0 if (jaw_turn(1.0) @ lo_mid).z < lo_mid.z else -1.0
lo_ang, hi_ang = 0.0, 10.0
for _ in range(40):
    mid_ang = (lo_ang + hi_ang) / 2
    if lo_mid.z - (jaw_turn(sense * mid_ang) @ lo_mid).z < JAW_DROP:
        lo_ang = mid_ang
    else:
        hi_ang = mid_ang
JAW_DEG = sense * lo_ang
print('jawOpen turns %.2f degrees' % abs(JAW_DEG))


def pose_lips():
    set_world(arm.pose.bones['jawOpen'], jaw_turn(JAW_DEG))
    set_world(arm.pose.bones['lipUp'], Matrix.Translation(Vector((0, -LIP_FWD, LIP_UP))))


name = 'Expr_LipsPart'
act = bpy.data.actions.new(name); act.use_fake_user = True
key_pose(act, pose_lips, ['jawOpen', 'lipUp'])
track = ad.nla_tracks.new(); track.name = name
track.strips.new(name, REST_FRAME, act)
for t in ad.nla_tracks:
    t.mute = True
for c, m in muted:
    c.mute = m

# what the clips do, measured
rest_co = evaluated_coords()
apply_action(act)
d = evaluated_coords() - rest_co
reset_pose()
gap = [(d[u, 2] - d[l, 2]) for u, l in zip(upper_idx, lower_idx)]
print('lips part: gap %.3f at the middle (max %.3f); chin moves %.3f' % (
    gap[len(gap) // 2], max(gap), np.abs(d[(dx < 1.0) & (co[:, 2] < 11) & (co[:, 1] < -9)]).max()))
apply_action(bpy.data.actions['Expr_BrowsUp'])
d = evaluated_coords() - rest_co
reset_pose()
for zlo, zhi, label in ((21.0, 22.0, 'brows'), (22.3, 23.0, "plates' foot"), (23.5, 24.3, "plates' top"), (26.0, 27.0, 'hairline')):
    m = (co[:, 1] < -7) & (co[:, 2] > zlo) & (co[:, 2] < zhi) & (dx < 4.5)
    print('brows up: %-13s rises %.3f' % (label, d[m, 2].mean()))
m = (np.abs(dx - 5.2) < 0.4) & (co[:, 2] > 21) & (co[:, 2] < 24) & (co[:, 1] < -3.5)
print('brows up: temples       rise %.3f' % d[m, 2].mean())


# ---------------------------------------------------------------- the patch in the textures
def paint(rel, rgb, alpha=1.0):
    path = os.path.join(os.path.dirname(bpy.data.filepath), 'textures', rel)
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
    x0, x1 = int(pu * w), int(math.ceil((pu + ps) * w)); y0, y1 = int(pv * h), int(math.ceil((pv + ps) * h))
    px[y0:y1, x0:x1, :3] = rgb; px[y0:y1, x0:x1, 3] = alpha
    if not DRY:
        img.pixels.foreach_set(px.ravel()); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)
    print('painted %s: %dx%d texels' % (rel, x1 - x0, y1 - y0))


paint('dark/Face.png', np.array(DARK_SRGB) / 255)
paint('light/Face.png', np.array(LIGHT_SRGB) / 255)  # (the bake's own darkest texels are a brown that read as olive)
paint('dark/Face_ShadowMask.png', 1.0)
if os.path.exists(os.path.join(os.path.dirname(bpy.data.filepath), 'textures', 'dark', 'Face_ShadowMask_legacy.png')):
    paint('dark/Face_ShadowMask_legacy.png', 1.0)

if not DRY:
    bpy.ops.wm.save_mainfile()
    print('saved', bpy.data.filepath)
