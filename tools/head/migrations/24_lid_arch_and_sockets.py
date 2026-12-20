"""head_v2.blend: a curved upper lid, and eyes that fill their sockets (2026-12-20). Run once; edits the file in place
(or writes --out).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/24_lid_arch_and_sockets.py [-- --out copy.blend]

The upper lid's edge was six straight segments, level within 0.1 over two thirds of the eye's width, then straight
down to the corners: a straight line over the eye. Now:
- its edge follows an arch between the corners (ARCH_H high, ARCH_E: 0.5 an ellipse, 1 a parabola), with twice the
  vertices: each segment of the edge and of the crease in front of it is split, the two at the corners in three.
  What lies above moves with it, less with height (full up to LIFT_FULL above the edge, nothing from LIFT_ZERO), so
  the lid's thickness keeps its width and the plate above takes up the change. Corner normals and UVs carry over.
- the edge's vertices are the lid bones' alone (split along the lid as before), so the new ones swing with the rest.
- Expr_Blink's upper-lid swings are measured again for the new edge (as migrations/17, whose lower lid is kept).

The eyes' dark dome (the material Eye outer) ended just at the opening's edge, so from any side but the front there
was a gap to the inside of the head. It now runs on behind the lids: one more ring of faces (SKIRT: how far out and
back it goes), with the colour of the dome's edge. Its corners share their normals, so it costs the GPU 152 vertices.
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[argv.index('--out') + 1]) if '--out' in argv else None
DRY = '--dry-run' in argv
arg = lambda k, d: float(argv[argv.index(k) + 1]) if k in argv else d

ARCH_H, ARCH_E = arg('--h', 0.585), arg('--e', 0.65)
LIFT_FULL, LIFT_ZERO = 0.21, 0.62
SKIRT = ((0.42, 0.26),)
OVERLAP, LO_DEG, LO_FWD = 0.02, 10.0, 0.24   # as migrations/17
REST_FRAME, POSE_FRAME = 1, 11

arm = bpy.data.objects['Face Armature']; face = bpy.data.objects['Face']; eyes = bpy.data.objects['Eyes']
Mw = arm.matrix_world.copy(); Mw_inv = Mw.inverted()
M = face.matrix_world.copy(); Mi = M.inverted()


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


class Hinge:  # as migrations/17
    def __init__(self, inner, outer):
        self.a, self.len = inner, (outer - inner).length
        self.axis = (outer - inner).normalized()
        fwd = Vector((0, -1, 0))
        self.fwd = (fwd - self.axis * fwd.dot(self.axis)).normalized()
        self.up = self.axis.cross(self.fwd)
        if self.up.z < 0:
            self.up = -self.up

    def polar(self, p):
        t = (p - self.a).dot(self.axis); r = p - (self.a + self.axis * t)
        return t, r.length, math.degrees(math.atan2(r.dot(self.up), r.dot(self.fwd)))

    def place(self, t, r, ang):
        ang = math.radians(ang)
        return self.a + self.axis * t + r * (math.cos(ang) * self.fwd + math.sin(ang) * self.up)

    def rotation(self, deg):
        sense = 1.0
        probe = self.place(self.len / 2, 1.0, 0.0)
        if (Matrix.Rotation(0.1, 4, self.axis) @ (probe - self.a)).z < 0:
            sense = -1.0
        return Matrix.Translation(self.a) @ Matrix.Rotation(math.radians(deg) * sense, 4, self.axis) @ Matrix.Translation(-self.a)


def openings(bm):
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
        c = np.mean([tuple(M @ v.co) for v in vs], 0)
        if 19.0 < c[2] < 20.5 and c[1] < -8.5 and 10 <= len(vs) <= 40:
            out.append((vs, comp))
    assert len(out) == 2, 'expected two eye openings, found %d' % len(out)
    return out


def blink_folds():
    """Faces that face the camera at rest and turn from it with the eyes closed (dark spikes), and the closed gap."""
    act = bpy.data.actions['Expr_Blink']; ad = arm.animation_data
    def mesh_now():
        dg = bpy.context.evaluated_depsgraph_get(); o = face.evaluated_get(dg); m = o.to_mesh()
        co = [M @ v.co for v in m.vertices]; fs = [tuple(p.vertices) for p in m.polygons]; o.to_mesh_clear()
        return co, fs
    def normal(co, f):
        n = Vector()
        for i in range(len(f)):
            a, b = co[f[i]], co[f[(i + 1) % len(f)]]
            n += a.cross(b)
        return n.normalized() if n.length > 1e-9 else n
    co0, fs = mesh_now()
    ad.action = act; bpy.context.scene.frame_set(POSE_FRAME); bpy.context.view_layer.update()
    co1, _ = mesh_now()
    ad.action = None
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
    bpy.context.scene.frame_set(REST_FRAME); bpy.context.view_layer.update()
    bad = []
    for k, f in enumerate(fs):
        c = sum((co0[i] for i in f), Vector()) / len(f)
        if not (18.5 < c.z < 21.5 and c.y < -8 and max((co1[i] - co0[i]).length for i in f) > 0.02):
            continue
        n0, n1 = normal(co0, f), normal(co1, f)
        if n0.y < -0.05 and n1.y > 0.05:
            bad.append((k, round(n1.y, 2), [round(x, 2) for x in c]))
    return bad, co1, fs


muted = [(c, c.mute) for pb in arm.pose.bones for c in pb.constraints]
for c, _ in muted:
    c.mute = True
print('before: faces folding in the closed pose', len(blink_folds()[0]))

# ---------------------------------------------------------------- the lid's arch
me = face.data
n_attr = me.attributes.new('keep_normal', 'FLOAT_VECTOR', 'CORNER')
n_attr.data.foreach_set('vector', np.array([tuple(c.vector) for c in me.corner_normals], np.float32).ravel())

bm = bmesh.new(); bm.from_mesh(me)
groups = {g.name: g.index for g in face.vertex_groups}
moved_total = 0
eyes_info = []
P = lambda v: M @ v.co


def opening(side):
    """(Found afresh each time: cutting edges moves bmesh's vertices.)"""
    rim, comp = next(o for o in openings(bm) if (np.mean([P(v).x for v in o[0]]) > 0) == (side == 'L'))
    inner = min(rim, key=lambda v: abs(P(v).x)); outer = max(rim, key=lambda v: abs(P(v).x))
    return rim, comp, inner, outer


for s in 'LR':
    rim, comp, inner, outer = opening(s)
    h = Hinge(P(inner).copy(), P(outer).copy())
    upper = [e for e in comp if all(h.polar(P(v))[2] > -0.5 or v in (inner, outer) for v in e.verts)
             and any(v not in (inner, outer) and h.polar(P(v))[2] > 0.5 for v in e.verts)]
    ends = [e for e in upper if inner in e.verts or outer in e.verts]
    mids = [e for e in upper if e not in ends]
    assert len(ends) == 2 and len(mids) >= 4, (len(ends), len(mids))
    # the crease in front of each middle segment: the far side of the four-cornered face it belongs to
    fronts = []
    for e in mids:
        f = e.link_faces[0]
        if len(f.verts) == 4:
            fronts.append(next(x for x in f.edges if not set(x.verts) & set(e.verts)))
    old = sorted((P(v) for e in upper for v in e.verts), key=lambda p: p.x)
    ox = np.array([p.x for p in old]); oz = np.array([p.z for p in old])
    n_old = len(bm.verts)
    bmesh.ops.subdivide_edges(bm, edges=mids + fronts, cuts=1, use_grid_fill=True)
    rim, comp, inner, outer = opening(s)
    ends = [e for e in comp if (inner in e.verts or outer in e.verts) and h.polar(P(e.other_vert(inner if inner in e.verts else outer)))[2] > 0.5]
    assert len(ends) == 2, len(ends)
    bmesh.ops.subdivide_edges(bm, edges=ends, cuts=2, use_grid_fill=False)
    many = [f for f in bm.faces if len(f.verts) > 4 and 19 < P(f.verts[0]).z < 21 and P(f.verts[0]).y < -8]
    bmesh.ops.triangulate(bm, faces=many, quad_method='BEAUTY', ngon_method='BEAUTY')
    rim, comp, inner, outer = opening(s)
    mid_t = h.len / 2
    cz = lambda p: h.a.z + (h.axis.z * ((p - h.a).dot(h.axis)))  # the corners' line, at p's place along it

    def lift(p):
        t = (p - h.a).dot(h.axis); u = abs(t - mid_t) / mid_t
        if u >= 1:
            return 0.0
        return cz(p) + ARCH_H * (1 - u * u) ** ARCH_E - float(np.interp(p.x, ox, oz))
    dl = bm.verts.layers.deform.verify()
    up_in, up_out = groups['lidUpIn.' + s], groups['lidUpOut.' + s]
    rim_new = rim
    n_moved = 0
    for v in bm.verts:
        p = P(v)
        if not (19.4 < p.z < 21.2 and p.y < -8 and (p.x > 0) == (s == 'L')):
            continue
        t, r, ang = h.polar(p)
        if ang < -0.5 or t <= 0 or t >= h.len or r > 1.6:
            continue
        hgt = p.z - float(np.interp(p.x, ox, oz))
        if hgt < -0.05:
            continue
        w = 1 - smooth((hgt - LIFT_FULL) / (LIFT_ZERO - LIFT_FULL))
        d = lift(p) * w
        if v in rim_new and v not in (inner, outer):
            f = min(max(t / h.len, 0), 1)
            for k in list(v[dl].keys()):
                del v[dl][k]
            v[dl][up_in], v[dl][up_out] = 1 - f, f
        if abs(d) < 1e-4:
            continue
        v.co = Mi @ (p + Vector((0, 0, d))); n_moved += 1
    up_z = [round((M @ v.co).z, 3) for v in sorted(rim_new, key=lambda v: (M @ v.co).x) if h.polar(M @ v.co)[2] > 0.5]
    print('%s: %d vertices added, %d moved; the edge\'s heights %s' % (s, len(bm.verts) - n_old, n_moved, up_z))
bm.verts.index_update(); bm.faces.index_update()
bm.to_mesh(me); bm.free(); me.update()
keep = me.attributes['keep_normal']
nrm = np.empty(len(me.loops) * 3, np.float32); keep.data.foreach_get('vector', nrm)
nrm = nrm.reshape(-1, 3); nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
me.normals_split_custom_set(nrm.tolist())
me.attributes.remove(me.attributes['keep_normal'])
# a new face must not span the texture
uv = me.uv_layers['UVMap'].data
span = max(max((uv[a].uv - uv[b].uv).length for a in p.loop_indices for b in p.loop_indices) for p in me.polygons)
print('largest UV span of a face %.3f' % span)

# ---------------------------------------------------------------- the blink, for the new edge
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
gi = {g.index: g.name for g in face.vertex_groups}
swings = {}
for rim, comp in openings(bm):
    s = 'L' if np.mean([P(v).x for v in rim]) > 0 else 'R'
    inner = min(rim, key=lambda v: abs(P(v).x)); outer = max(rim, key=lambda v: abs(P(v).x))
    h = Hinge(P(inner).copy(), P(outer).copy())
    dl = bm.verts.layers.deform.active
    lower = []
    for v in rim:
        if h.polar(P(v))[2] < -0.5:
            w = v[dl].get(face.vertex_groups['lidLo.' + s].index, 0.0)
            q = (Matrix.Translation(Vector((0, -LO_FWD, 0))) @ h.rotation(LO_DEG)) @ P(v)
            lower.append(P(v).lerp(q, w))
    lower += [h.a, h.a + h.axis * h.len]
    lower.sort(key=lambda q: h.polar(q)[0])
    lt = np.array([h.polar(q)[0] for q in lower]); lz = np.array([q.z for q in lower])
    ts, need = [], []
    for v in rim:
        t, r, ang = h.polar(P(v))
        if ang <= 0.5 or v in (inner, outer):
            continue
        zl = float(np.interp(t, lt, lz)) - OVERLAP * smooth(min(t, h.len - t) / (0.2 * h.len))
        d = next(d for d in np.arange(0, 140, 0.25) if h.place(t, r, ang - d).z <= zl)
        ts.append(t / h.len); need.append(d)
    inside = [k for k, t in enumerate(ts) if 0.12 < t < 0.92]
    k, c = np.polyfit([ts[i] for i in inside], [need[i] for i in inside], 1)
    c += max(need[i] - (k * ts[i] + c) for i in inside)
    swings[s] = (h, c, k + c)
    print('%s: upper lid swings %.1f deg (inner) to %.1f (outer); needs %s' % (s, c, k + c, ' '.join('%.2f:%.0f' % x for x in sorted(zip(ts, need)))))
bm.free()


def pose_lids():
    out = []
    for s, (h, a, b) in swings.items():
        for name, A in (('lidUpIn.', h.rotation(-a)), ('lidUpOut.', h.rotation(-b)), ('lidLo.', Matrix.Translation(Vector((0, -LO_FWD, 0))) @ h.rotation(LO_DEG))):
            pb = arm.pose.bones[name + s]
            pb.matrix = (Mw_inv @ A @ Mw) @ pb.bone.matrix_local
            pb.scale = (1, 1, 1); out.append(pb)
    return out


def reset_pose():
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


ad = arm.animation_data
act = bpy.data.actions['Expr_Blink']
ad.action = act
reset_pose(); pose_lids(); bpy.context.view_layer.update()
for pb in [arm.pose.bones[n + s] for s in swings for n in ('lidUpIn.', 'lidUpOut.', 'lidLo.')]:
    for path in ('location', 'rotation_quaternion'):
        pb.keyframe_insert(path, frame=POSE_FRAME, group=pb.name)
ad.action = None; reset_pose()
bad, closed, fs = blink_folds()
print('after: faces folding in the closed pose', len(bad), bad[:8])

# ---------------------------------------------------------------- the sockets
E = eyes.matrix_world.copy(); Ei = E.inverted()
me = eyes.data
mat = [m.name for m in me.materials].index('Eye outer')
n_attr = me.attributes.new('keep_normal', 'FLOAT_VECTOR', 'CORNER')
n_attr.data.foreach_set('vector', np.array([tuple(c.vector) for c in me.corner_normals], np.float32).ravel())
bm = bmesh.new(); bm.from_mesh(me)
keep_l = bm.loops.layers.float_vector['keep_normal']; uv_l = bm.loops.layers.uv.active; dl = bm.verts.layers.deform.active
dome = [f for f in bm.faces if f.material_index == mat]
for s in 'LR':
    mine = [f for f in dome if ((E @ f.calc_center_median()).x > 0) == (s == 'L')]
    fset = set(mine)
    border = [e for f in mine for e in f.edges if sum(x in fset for x in e.link_faces) == 1]
    # vertices at the same place (the flat faces don't share them) as one
    h = swings[s][0]
    out_n = h.fwd.copy()  # the opening's front, level with its corners
    centre = sum((E @ v.co for e in border for v in e.verts), Vector()) / (2 * len(border))
    key = lambda v: tuple(round(x, 3) for x in (E @ v.co))
    ring = {}
    for e in border:
        for v in e.verts:
            ring.setdefault(key(v), v)
    made = []
    for out, back in SKIRT:
        lay = {}
        for k, v in ring.items():
            p = E @ v.co; d = p - centre; d -= out_n * d.dot(out_n); d.normalize()
            nv = bm.verts.new(Ei @ (p + d * out - out_n * back)); nv[dl].clear()
            for g, w in v[dl].items():
                nv[dl][g] = w
            lay[k] = nv
        made.append(lay)
    edge_uv = {}
    for e in border:
        f = next(x for x in e.link_faces if x in fset)
        a, b = e.verts
        ua, ub = (next(l[uv_l].uv.copy() for l in f.loops if l.vert == v) for v in (a, b))
        mid = sum((l[uv_l].uv for l in f.loops), type(ua)((0, 0))) / len(f.loops)
        ua, ub = ua.lerp(mid, 0.15), ub.lerp(mid, 0.15)
        # the dome's own winding along this edge, reversed for the neighbour
        loop = next(l for l in f.loops if l.vert == a)
        if loop.link_loop_next.vert != b:
            a, b, ua, ub = b, a, ub, ua
        prev = (a, b)
        for lay in made:
            na, nb = lay[key(a)], lay[key(b)]
            nf = bm.faces.new((prev[1], prev[0], na, nb))
            nf.material_index = mat; nf.smooth = f.smooth
            for l, v in zip(nf.loops, (b, a, a, b)):  # one normal and one UV a corner, so neighbours share its vertices
                d = E @ v.co - centre; d -= out_n * d.dot(out_n)
                l[keep_l] = (Ei.to_3x3() @ (d.normalized() + out_n)).normalized()
                l[uv_l].uv = edge_uv.setdefault(key(v), ua if v == a else ub)
            prev = (na, nb)
    print('%s: the dome goes on behind the lids, %d faces more' % (s, len(SKIRT) * len(border)))
bm.normal_update(); bm.to_mesh(me); bm.free(); me.update()
keep = me.attributes['keep_normal']
nrm = np.empty(len(me.loops) * 3, np.float32); keep.data.foreach_get('vector', nrm)
nrm = nrm.reshape(-1, 3); nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
me.normals_split_custom_set(nrm.tolist())
me.attributes.remove(me.attributes['keep_normal'])

# check: from all the sides the site's head turns to, what does a ray through the opening meet first behind it?
def soup(ob, mats=None):
    X = ob.matrix_world; co = [X @ v.co for v in ob.data.vertices]
    return co, [tuple(p.vertices) for p in ob.data.polygons if mats is None or p.material_index in mats]
tf = BVHTree.FromPolygons(*soup(face)); te = BVHTree.FromPolygons(*soup(eyes))
for yaw in (-40, -20, 0, 20, 40):
    line = []
    for pitch in (-25, 0, 25):
        n = peep = 0
        d = Vector((math.sin(math.radians(yaw)) * math.cos(math.radians(pitch)), math.cos(math.radians(yaw)) * math.cos(math.radians(pitch)), math.sin(math.radians(pitch))))
        for s, (h, _, _) in swings.items():
            for a in np.linspace(0.02, 0.98, 40):
                for b in np.linspace(-0.45, 0.65, 32):
                    q = h.a + h.axis * (a * h.len) + h.up * b + h.fwd * 0.75
                    o = q - d * 20
                    hf, nf, _, df = tf.ray_cast(o, d); he, _, _, dde = te.ray_cast(o, d)
                    # the opening: the first thing met is the eye, or the inside of the face (its back) or nothing near
                    back = hf is not None and nf.dot(d) > 0
                    if hf is not None and not back and (he is None or df < dde):
                        continue
                    n += 1
                    if he is None or (back and df < dde - 1e-3):
                        peep += 1
        line.append('%d/%d' % (peep, n))
    print('yaw %+d: rays through the openings that miss the eye (pitch -25, 0, 25): %s' % (yaw, '  '.join(line)))

for c, was in muted:
    c.mute = was
if DRY:
    print('dry run: not saved')
elif OUT:
    bpy.ops.wm.save_as_mainfile(filepath=OUT, copy=True); print('saved', OUT)
else:
    bpy.ops.wm.save_mainfile(); print('saved', bpy.data.filepath)
