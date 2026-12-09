"""head_v2.blend: a blink whose lids close (2026-12-09). Run once; edits the file in place (or writes --out).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/17_lid_blink.py [-- --out copy.blend]

The old blink squashed the glowing eye to a slit and moved the lid bones (lid.T/B.*) a few hundredths: the rim
carries them at under half weight, so the lids hardly moved and the eye read as a lit line between open lids.

Now the upper lid hinges like a real one, on an axis through the eye's two corners (the canthi), so it swings
round the eyeball rather than sliding down through the iris, which stands a little proud of the rim:
- New bones (children of Chin, their heads on that axis): lidUpIn and lidUpOut for the upper lid, lidLo for the
  lower, each .L and .R.
- The upper lid's rim and its thickness go fully on the upper lid's bones, and the weight fades over the plate
  above, which stretches over the eye as a closed lid does; the lower lid likewise on lidLo. Weights follow
  height off the rim, not rings (smooth at the corners, where the rings bunch up), and fade out past the corners.
  Along the lid the upper weight passes from lidUpIn to lidUpOut, so the swing can differ along it.
- Toward the outer corner the upper lid's moving band thins (OUT_TAPER, OUT_ZERO), so its end folds into the
  corner rather than swinging a square block out past it.
- The lower lid's move fades over LO_TAPER of the lid's length from each corner: the corner vertices sit on the
  hinge, and moved forward they made spikes at the corners.
- Expr_Blink swings each part of the upper lid as far as it needs to bring its edge OVERLAP below the lower lid's
  (measured per vertex here, fitted with a line along the lid), plus UP_MARGIN; lidLo rises LO_DEG and comes
  forward LO_FWD, so its edge stands just in front of the upper lid's: the closed eye shows a seam between the
  two lids (not one fused surface) and stays shut from a little below (the intro holds the head tipped up).
  Rotations about the bones' heads, so the site's partial blink (a slerp) follows the same arc. The eyes no longer
  squash (blink.L/R stay, unused).
"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[argv.index('--out') + 1]) if '--out' in argv else None
arg = lambda k, d: float(argv[argv.index(k) + 1]) if k in argv else d

UP_MARGIN = arg('--margin', 0.0)  # degrees past the swing that just meets the lower lid
OVERLAP = arg('--overlap', 0.02)  # how far below the lower lid's edge (world z) the upper lid's edge reaches
LO_DEG = arg('--lo', 10.0)        # the lower lid's rise
LO_FWD = arg('--fwd', 0.24)       # and its move forward, world units, to meet the upper lid's edge
LO_TAPER = arg('--lotaper', 0.25)  # share of the lid's length from each corner over which the lower lid's move fades
# Weights by height off the rim (world units): full up to *_FULL, none past *_ZERO. The upper lid's thickness is
# about 0.17 tall, its plate above reaches about 0.31, the brow 0.38.
UP_FULL, UP_ZERO = 0.19, 0.42
LO_FULL, LO_ZERO = 0.04, 0.30
CORNER_FADE = 0.35  # world units past each corner over which the weights fade out
OUT_TAPER = arg('--outtaper', 0.45)  # share of the lid's length from the outer corner over which its moving depth tapers
OUT_ZERO = arg('--outzero', 0.2)  # at the outer corner, the upper lid's weights reach nothing this far off the rim
# (The same taper at the inner corner notched the lid's inner end.)
MAX_INFLUENCES = 4
REST_FRAME, POSE_FRAME = 1, 11

arm = bpy.data.objects['Face Armature']
face = bpy.data.objects['Face']
Mw = arm.matrix_world.copy()
Mw_inv = Mw.inverted()
M = face.matrix_world
deform = {b.name for b in arm.data.bones if b.use_deform}


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- the eye openings, their rings and hinges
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
        vs = {v.index for x in comp for v in x.verts}
        c = np.mean([tuple(M @ bm.verts[i].co) for i in vs], 0)
        if 19.0 < c[2] < 20.5 and c[1] < -8.5 and 10 <= len(vs) <= 30:
            out.append(vs)
    assert len(out) == 2, 'expected two eye openings, found %d' % len(out)
    return out


def rings(bm, rim, n):
    """rim, then each ring of vertices around it (sharing a face with the previous ring)."""
    out = [set(rim)]; done = set(rim)
    for _ in range(n):
        nxt = set()
        for i in out[-1]:
            for f in bm.verts[i].link_faces:
                for v in f.verts:
                    if v.index not in done:
                        nxt.add(v.index)
        done |= nxt; out.append(nxt)
    return out


class Hinge:
    """An eye's hinge: the line through its corners. A point's place round it: along (t, from the inner corner),
    radius, and angle (0 straight forward, + up)."""
    def __init__(self, inner, outer):
        self.a, self.len = inner, (outer - inner).length
        self.axis = (outer - inner).normalized()
        fwd = Vector((0, -1, 0))
        self.fwd = (fwd - self.axis * fwd.dot(self.axis)).normalized()
        self.up = self.axis.cross(self.fwd)
        if self.up.z < 0:
            self.up = -self.up

    def polar(self, p):
        t = (p - self.a).dot(self.axis)
        r = p - (self.a + self.axis * t)
        return t, r.length, math.degrees(math.atan2(r.dot(self.up), r.dot(self.fwd)))

    def place(self, t, r, ang):
        ang = math.radians(ang)
        return self.a + self.axis * t + r * (math.cos(ang) * self.fwd + math.sin(ang) * self.up)

    def rotation(self, deg):
        """Turning by deg about the hinge, + up."""
        sense = 1.0
        probe = self.place(self.len / 2, 1.0, 0.0)  # straight in front: turning up raises it
        if (Matrix.Rotation(0.1, 4, self.axis) @ (probe - self.a)).z < 0:
            sense = -1.0
        R = Matrix.Rotation(math.radians(deg) * sense, 4, self.axis)
        return Matrix.Translation(self.a) @ R @ Matrix.Translation(-self.a)


bm = bmesh.new(); bm.from_mesh(face.data); bm.verts.ensure_lookup_table()
eyes = []
for rim in openings(bm):
    pts = [M @ bm.verts[i].co for i in rim]
    side = 'L' if np.mean([p.x for p in pts]) > 0 else 'R'
    inner = min(pts, key=lambda p: abs(p.x)).copy(); outer = max(pts, key=lambda p: abs(p.x)).copy()
    eyes.append(dict(side=side, rim=rim, rings=rings(bm, rim, 3), hinge=Hinge(inner, outer)))
bm.free()
pos = lambda i: M @ face.data.vertices[i].co


# ---------------------------------------------------------------- bones
bpy.context.view_layer.objects.active = arm
for o in bpy.context.view_layer.objects:
    o.select_set(o == arm)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
up_arm = (Mw_inv.to_3x3() @ Vector((0, 0, 1))).normalized()
NAMES = ('lidUpIn.', 'lidUpOut.', 'lidLo.')
for eye in eyes:
    h = eye['hinge']
    for name in NAMES:
        head = h.a + h.axis * (h.len * {'lidUpIn.': 0.0, 'lidUpOut.': 1.0, 'lidLo.': 0.5}[name])
        bone = eb.get(name + eye['side']) or eb.new(name + eye['side'])
        bone.head = Mw_inv @ head
        bone.tail = Mw_inv @ (head + Vector((0, -0.6, 0)))
        bone.align_roll(up_arm)
        bone.parent = eb['Chin']; bone.use_connect = False; bone.use_deform = True
bpy.ops.object.mode_set(mode='OBJECT')
coll = arm.data.collections.get('Expressions') or arm.data.collections.new('Expressions')
for eye in eyes:
    for name in NAMES:
        coll.assign(arm.data.bones[name + eye['side']])
deform |= {n + e['side'] for e in eyes for n in NAMES}


# ---------------------------------------------------------------- weights
def rim_line(eye, upper):
    """The rim's upper (or lower) edge as z over x, through both corners."""
    h = eye['hinge']
    pts = [pos(i) for i in eye['rim'] if (h.polar(pos(i))[2] > 0) == upper] + [h.a, h.a + h.axis * h.len]
    pts.sort(key=lambda p: p.x)
    return np.array([p.x for p in pts]), np.array([p.z for p in pts])


targets = {}  # vertex -> {bone: weight}
for eye in eyes:
    s, h = eye['side'], eye['hinge']
    up_x, up_z = rim_line(eye, True)
    lo_x, lo_z = rim_line(eye, False)
    for i in set().union(*eye['rings']):
        p = pos(i)
        t, _, ang = h.polar(p)
        past = max(-t, t - h.len)
        if ang > 0:
            hgt = p.z - float(np.interp(p.x, up_x, up_z))
            # Towards the outer corner less of the lid's depth swings with its edge, so the closed lid's outer end
            # folds into the corner instead of ending square.
            k = smooth((1 - t / h.len) / OUT_TAPER) if OUT_TAPER > 0 else 1.0
            full, zero = UP_FULL * k, OUT_ZERO + (UP_ZERO - OUT_ZERO) * k
            w = 1.0 - smooth((hgt - full) / (zero - full))
        else:
            hgt = float(np.interp(p.x, lo_x, lo_z)) - p.z
            w = 1.0 - smooth((hgt - LO_FULL) / (LO_ZERO - LO_FULL))
        w *= 1.0 - smooth(past / CORNER_FADE)
        if ang <= 0:
            # The lower lid's rise and move fade out towards the corners, which stay put (the corners lie on the
            # hinge, so the upper lid's turn leaves them be, but the lower lid's move would not).
            tn = t / h.len
            w *= smooth(tn / LO_TAPER) * smooth((1 - tn) / LO_TAPER)
        if w <= 0.005:
            continue
        if ang > 0:
            f = min(max(t / h.len, 0.0), 1.0)
            targets[i] = {'lidUpIn.' + s: w * (1 - f), 'lidUpOut.' + s: w * f}
        else:
            targets[i] = {'lidLo.' + s: w}

groups = {g.name: g for g in face.vertex_groups}
for name in {b for t in targets.values() for b in t}:
    if name not in groups:
        groups[name] = face.vertex_groups.new(name=name)
gname = {g.index: g.name for g in face.vertex_groups}
for i, lid in targets.items():
    v = face.data.vertices[i]
    cur = {gname[g.group]: g.weight for g in v.groups if gname[g.group] in deform and g.weight > 0}
    total = sum(cur.values()) or 1.0
    wl = sum(lid.values())
    rest = sorted(((k, x / total * (1.0 - wl)) for k, x in cur.items() if k not in lid), key=lambda kv: -kv[1])
    items = [kv for kv in lid.items() if kv[1] > 0.002] + rest
    items = items[:MAX_INFLUENCES]
    sw = sum(x for _, x in items)
    keep = {k: x / sw for k, x in items}
    for k in cur:
        if k not in keep:
            groups[k].remove([i])
    for k, x in keep.items():
        groups[k].add([i], x, 'REPLACE')
print('lid weights on %d vertices' % len(targets))


# ---------------------------------------------------------------- how far each part of the upper lid swings
def lower_after(eye, i):
    """A lower-lid rim vertex where the blink leaves it (its weight on lidLo, the rest still)."""
    p = pos(i)
    w = targets.get(i, {}).get('lidLo.' + eye['side'], 0.0)
    q = (Matrix.Translation(Vector((0, -LO_FWD, 0))) @ eye['hinge'].rotation(LO_DEG)) @ p
    return p.lerp(q, w)


for eye in eyes:
    h = eye['hinge']
    upper = [pos(i) for i in eye['rim'] if h.polar(pos(i))[2] > 0.5]
    lower = sorted((lower_after(eye, i) for i in eye['rim'] if h.polar(pos(i))[2] < -0.5), key=lambda q: h.polar(q)[0])
    lt = np.array([h.polar(q)[0] for q in lower]); lz = np.array([q.z for q in lower]); ly = np.array([q.y for q in lower])
    ts, need, gaps = [], [], []
    for p in upper:
        t, r, ang = h.polar(p)
        zl = float(np.interp(t, lt, lz)) - OVERLAP
        d = next(d for d in np.arange(0, 120, 0.25) if h.place(t, r, ang - d).z <= zl)
        ts.append(t / h.len); need.append(d)
        gaps.append(float(np.interp(t, lt, ly)) - h.place(t, r, ang - d).y)
    k, c = np.polyfit(ts, need, 1)  # swing along the lid, inner (t 0) to outer (t 1)
    c += max(n - (k * t + c) for t, n in zip(ts, need))  # never short of what a part needs
    eye['swing'] = (c + UP_MARGIN, k + c + UP_MARGIN)
    print('%s: upper lid swings %.1f deg (inner) to %.1f (outer); needs %s; depth to the lower lid %s' % (
        eye['side'], eye['swing'][0], eye['swing'][1], ' '.join('%.0f' % n for n in need), ' '.join('%.2f' % g for g in gaps)))


# ---------------------------------------------------------------- the blink
def reset_pose():
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def set_world(pb, A):
    """Pose a bone by a world-space transform A (rotation about its head, and any move)."""
    pb.matrix = (Mw_inv @ A @ Mw) @ pb.bone.matrix_local
    pb.scale = (1, 1, 1)
    return pb


def pose_blink():
    out = []
    for eye in eyes:
        h, s = eye['hinge'], eye['side']
        out.append(set_world(arm.pose.bones['lidUpIn.' + s], h.rotation(-eye['swing'][0])))
        out.append(set_world(arm.pose.bones['lidUpOut.' + s], h.rotation(-eye['swing'][1])))
        out.append(set_world(arm.pose.bones['lidLo.' + s], Matrix.Translation(Vector((0, -LO_FWD, 0))) @ h.rotation(LO_DEG)))
    return out


muted = [(c, c.mute) for pb in arm.pose.bones for c in pb.constraints]
for c, _ in muted:
    c.mute = True
ad = arm.animation_data or arm.animation_data_create()
name = 'Expr_Blink'
old = bpy.data.actions.get(name)
if old:
    bpy.data.actions.remove(old)
act = bpy.data.actions.new(name); act.use_fake_user = True
ad.action = act
reset_pose()
keyed = pose_blink()
reset_pose()
for pb in keyed:
    for path in ('location', 'rotation_quaternion'):
        pb.keyframe_insert(path, frame=REST_FRAME, group=pb.name)
pose_blink()
bpy.context.view_layer.update()
for pb in keyed:
    for path in ('location', 'rotation_quaternion'):
        pb.keyframe_insert(path, frame=POSE_FRAME, group=pb.name)
ad.action = None
reset_pose()
track = ad.nla_tracks.get(name) or ad.nla_tracks.new()
track.name = name
for st in list(track.strips):
    track.strips.remove(st)
track.strips.new(name, REST_FRAME, act)
track.mute = True
for c, m in muted:
    c.mute = m
print('Expr_Blink: upper lid +%.0f deg margin; lower lid up %.0f deg, forward %.2f' % (UP_MARGIN, LO_DEG, LO_FWD))

if OUT:
    bpy.ops.wm.save_as_mainfile(filepath=OUT, copy=True)
else:
    bpy.ops.wm.save_mainfile()
print('saved', OUT or bpy.data.filepath)
