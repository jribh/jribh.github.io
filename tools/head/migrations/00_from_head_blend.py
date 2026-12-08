"""History (2026-12-08): made blender_head/head_v2.blend, now the head's source, from head.blend. Not to be
rerun: later steps (01, 02, 03) changed head_v2.blend by hand-checked scripts, and --force would discard them.
Kept as the record of what was done (the smile it added was removed again in 01).

    blender -b blender_head/head.blend --python tools/head/migrations/00_from_head_blend.py -- blender_head/head_v2.blend [--force]

What it changes, and why:
- Hair: applies the "Auto Smooth" modifier (Blender 4.1+ turned the old auto smooth into a modifier
  that the glTF exporter would otherwise skip), so the exported normals match the shipped model.
- Face and Eyes: at most 4 bone weights per vertex, normalized, as glTF and three.js use them, so
  what Blender shows is what the site shows.
- Four new bones, children of Chin:
  smile.L / smile.R at the mouth corners. Their weights are a smooth falloff around each corner,
  taken from the Chin bone family (which moves rigidly with the head), so moving them lifts the
  corners and the cheek around them. Nothing else changes until they move.
  blink.L / blink.R at the eyes, holding each eye's three parts (the site makes all of them glow);
  scaling them flat closes the eye to a lit slit.
- Three expression poses as actions on the Face Armature, each on its own (muted) NLA track:
  Expr_Smile, Expr_BrowsUp, Expr_Blink. Frame 1 is the rest pose, frame 11 the full expression.
  The site plays them additively at any strength, so author each at its full intended size.
"""
import bpy, sys, os
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if not argv:
    raise SystemExit('usage: blender -b head.blend --python 00_from_head_blend.py -- out.blend [--force]')
OUT = os.path.abspath(argv[0])
if os.path.abspath(bpy.data.filepath) == OUT:
    raise SystemExit('refusing to overwrite the source file')
if os.path.exists(OUT) and '--force' not in argv:
    raise SystemExit('%s exists; pass --force to rebuild it (this discards edits made in it)' % OUT)

arm = bpy.data.objects['Face Armature']
face = bpy.data.objects['Face']
eyes = bpy.data.objects['Eyes']
hair = bpy.data.objects['Hair']
Mw = arm.matrix_world.copy()
Mw_inv = Mw.inverted()

MAX_INFLUENCES = 4
REST_FRAME, POSE_FRAME = 1, 11

# Mouth corners and eye-glow centres, world space (measured from the rest mesh).
MOUTH_CORNER = {'L': Vector((1.58, -9.61, 13.70)), 'R': Vector((-2.54, -9.61, 13.70))}
EYE_PIVOT = {'L': Vector((1.97, -9.47, 19.72)), 'R': Vector((-2.91, -9.47, 19.72))}
SIDE_SIGN = {'L': 1.0, 'R': -1.0}


# ---------------------------------------------------------------- hair normals
def apply_auto_smooth(ob):
    mods = [m for m in ob.modifiers if m.type == 'NODES' and 'smooth' in m.name.lower()]
    for m in mods:
        with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
            bpy.ops.object.modifier_apply(modifier=m.name)
        print('applied', m.name, 'on', ob.name)


# ---------------------------------------------------------------- weights
def bone_names(armature):
    return {b.name for b in armature.data.bones}


def read_weights(ob, bones):
    """Per vertex: {group name: weight} for groups that are bones of the armature."""
    names = {g.index: g.name for g in ob.vertex_groups}
    out = []
    for v in ob.data.vertices:
        out.append({names[g.group]: g.weight for g in v.groups if names[g.group] in bones and g.weight > 0.0})
    return out


def write_weights(ob, weights, bones):
    """Replace the bone-group weights of every vertex; other groups are left alone."""
    groups = {g.name: g for g in ob.vertex_groups}
    for name in bones:
        if name not in groups and any(name in w for w in weights):
            groups[name] = ob.vertex_groups.new(name=name)
    gidx = {g.index: g.name for g in ob.vertex_groups}
    for vi, v in enumerate(ob.data.vertices):
        old = [gidx[g.group] for g in v.groups if gidx[g.group] in bones]
        for name in old:
            groups[name].remove([vi])
        for name, w in weights[vi].items():
            if w > 0.0:
                groups[name].add([vi], w, 'REPLACE')


def limit_normalize(w, keep=None):
    """Keep the MAX_INFLUENCES largest weights (always keeping `keep`), normalized to sum 1."""
    items = sorted(w.items(), key=lambda kv: -kv[1])
    if keep and keep in w:
        items = [(keep, w[keep])] + [kv for kv in items if kv[0] != keep]
    items = items[:MAX_INFLUENCES]
    s = sum(x for _, x in items)
    return {k: x / s for k, x in items} if s > 0 else {}


def chin_family(armature):
    """Chin and the bones under it, except the Head branch: they all move rigidly with the head."""
    chin = armature.data.bones['Chin']
    head = armature.data.bones['Head']
    fam = {'Chin'}
    for b in chin.children_recursive:
        if b == head or head in b.parent_recursive:
            continue
        fam.add(b.name)
    return fam


# ---------------------------------------------------------------- bones
def add_bones():
    bpy.context.view_layer.objects.active = arm
    for o in bpy.context.view_layer.objects:
        o.select_set(o == arm)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.data.edit_bones
    chin = eb['Chin']
    up_arm = (Mw_inv.to_3x3() @ Vector((0, 0, 1))).normalized()
    fwd = Vector((0, -0.6, 0))  # bones point out of the face, 0.6 world units long

    def new_bone(name, head_world):
        b = eb.get(name) or eb.new(name)
        b.head = Mw_inv @ head_world
        b.tail = Mw_inv @ (head_world + fwd)
        b.align_roll(up_arm)  # local Z = world up, so a Z scale is a vertical squash
        b.parent = chin
        b.use_connect = False
        b.use_deform = True
        return b

    for s in ('L', 'R'):
        new_bone('smile.' + s, MOUTH_CORNER[s])
        new_bone('blink.' + s, EYE_PIVOT[s])
    bpy.ops.object.mode_set(mode='OBJECT')
    coll = arm.data.collections.get('Expressions') or arm.data.collections.new('Expressions')
    for s in ('L', 'R'):
        for n in ('smile.', 'blink.'):
            coll.assign(arm.data.bones[n + s])


def smile_falloff(p, s):
    """1 at the mouth corner, easing to 0: wider towards the cheek and upwards, short towards the
    middle of the mouth (which stays put) and the chin, and only near the face's surface."""
    c = MOUTH_CORNER[s]
    dx = (p.x - c.x) * SIDE_SIGN[s]  # + outwards
    dz = p.z - c.z                   # + up
    dy = p.y - c.y                   # + into the head
    ax = 2.5 if dx > 0 else 1.95
    az = 2.6 if dz > 0 else 1.7
    ay = 2.2 if dy > 0 else 1.5
    r2 = (dx / ax) ** 2 + (dz / az) ** 2 + (dy / ay) ** 2
    return (1.0 - r2) ** 2 if r2 < 1.0 else 0.0


def rig_face_weights():
    bones = bone_names(arm)
    fam = chin_family(arm)
    W = read_weights(face, bones)
    M = face.matrix_world
    moved = {'L': 0, 'R': 0}
    for vi, v in enumerate(face.data.vertices):
        w = limit_normalize(W[vi])
        p = M @ v.co
        for s in ('L', 'R'):
            target = smile_falloff(p, s)
            if target < 0.01:
                continue
            fam_sum = sum(x for k, x in w.items() if k in fam)
            take = min(target, fam_sum)
            if take <= 0:
                continue
            scale = (fam_sum - take) / fam_sum
            w = {k: (x * scale if k in fam else x) for k, x in w.items()}
            w['smile.' + s] = take
            # Over the limit: drop the smallest Chin-family weight and give it to Chin, which moves
            # identically, so only the expressions see the difference.
            while len(w) > MAX_INFLUENCES:
                cand = [k for k in w if k in fam and k != 'Chin' and not k.startswith('smile.')]
                if not cand:
                    break
                k = min(cand, key=lambda n: w[n])
                w['Chin'] = w.get('Chin', 0.0) + w.pop(k)
            moved[s] += 1
        W[vi] = limit_normalize(w)
    write_weights(face, W, bones)
    print('face: weights limited to %d; smile bones weight %d / %d vertices' % (MAX_INFLUENCES, moved['L'], moved['R']))


def rig_eye_weights():
    bones = bone_names(arm)
    W = read_weights(eyes, bones)
    me = eyes.data
    glow = ('Eye outer', 'Eyeball_ring', 'Eyeball_inner')  # main.js makes every part of the eyes glow
    glow_idx = {i for i, s in enumerate(eyes.material_slots) if s.material and s.material.name in glow}
    glow_verts = set()
    for p in me.polygons:
        if p.material_index in glow_idx:
            glow_verts.update(p.vertices)
    M = eyes.matrix_world
    mid_x = (EYE_PIVOT['L'].x + EYE_PIVOT['R'].x) / 2
    for vi, v in enumerate(me.vertices):
        if vi in glow_verts:
            s = 'L' if (M @ v.co).x > mid_x else 'R'
            W[vi] = {'blink.' + s: 1.0}
        else:
            W[vi] = limit_normalize(W[vi])
    write_weights(eyes, W, bones)
    print('eyes: %d glow vertices on the blink bones' % len(glow_verts))


# ---------------------------------------------------------------- poses
def reset_pose():
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def _set_world(pb, A_world):
    pb.matrix = (Mw_inv @ A_world @ Mw) @ pb.bone.matrix_local


def move(name, d_world):
    """Translate a bone by d_world (world units). Keys: location."""
    pb = arm.pose.bones[name]
    _set_world(pb, Matrix.Translation(Vector(d_world)))
    loc = pb.location.copy()
    pb.rotation_quaternion = (1, 0, 0, 0); pb.scale = (1, 1, 1); pb.location = loc
    return pb, ('location',)


def rot_tail(name, d_world):
    """Rotate a bone about its head so its tail moves by d_world. Keys: rotation."""
    pb = arm.pose.bones[name]
    b = pb.bone
    H = Mw @ b.head_local
    T = Mw @ b.tail_local
    q = (T - H).rotation_difference(T + Vector(d_world) - H)
    _set_world(pb, Matrix.Translation(H) @ q.to_matrix().to_4x4() @ Matrix.Translation(-H))
    rot = pb.rotation_quaternion.copy()
    pb.location = (0, 0, 0); pb.scale = (1, 1, 1); pb.rotation_quaternion = rot
    return pb, ('rotation_quaternion',)


def squash(name, z_scale):
    """Scale a bone vertically about its head (its local Z is world up). Keys: scale."""
    pb = arm.pose.bones[name]
    pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0)
    pb.scale = (1, 1, z_scale)
    return pb, ('scale',)


def pose_smile():
    out = []
    for s in ('L', 'R'):
        sx = SIDE_SIGN[s]
        out.append(move('smile.' + s, (0.20 * sx, 0.14, 0.58)))  # out, back, up
        for i in ('', '.001', '.002', '.003'):
            out.append(move('lid.B.%s%s' % (s, i), (0, 0, 0.07)))  # the cheeks push the lower lids up
    return out


def pose_brows_up():
    out = []
    for s in ('L', 'R'):
        for i, up in (('', 0.42), ('.001', 0.59), ('.002', 0.67), ('.003', 0.56)):
            out.append(move('brow.B.%s%s' % (s, i), (0, 0, up)))
            out.append(move('brow.T.%s%s' % (s, i), (0, 0, up * 0.85)))
        for f in ('', '.001', '.002'):
            out.append(rot_tail('forehead.%s%s' % (s, f), (0, 0, 0.42)))
    return out


def pose_blink():
    out = []
    for s in ('L', 'R'):
        out.append(squash('blink.' + s, 0.06))
        for i in ('', '.001', '.002', '.003'):
            out.append(move('lid.T.%s%s' % (s, i), (0, 0, -0.30)))
            out.append(move('lid.B.%s%s' % (s, i), (0, 0, 0.08)))
    return out


def author(name, pose_fn):
    ad = arm.animation_data or arm.animation_data_create()
    old = bpy.data.actions.get(name)
    if old:
        bpy.data.actions.remove(old)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    ad.action = act
    reset_pose()
    keyed = pose_fn()  # to learn which bones and channels the pose uses
    reset_pose()
    for pb, paths in keyed:
        for path in paths:
            pb.keyframe_insert(path, frame=REST_FRAME, group=pb.name)
    reset_pose()
    pose_fn()
    bpy.context.view_layer.update()
    for pb, paths in keyed:
        for path in paths:
            pb.keyframe_insert(path, frame=POSE_FRAME, group=pb.name)
    ad.action = None
    reset_pose()
    track = ad.nla_tracks.get(name) or ad.nla_tracks.new()
    track.name = name
    for st in list(track.strips):
        track.strips.remove(st)
    track.strips.new(name, REST_FRAME, act)
    track.mute = True  # authored poses, not played in the file; the exporter still writes them
    print('action %s: %d bones' % (name, len({pb.name for pb, _ in keyed})))


# ---------------------------------------------------------------- run
apply_auto_smooth(hair)
add_bones()
rig_face_weights()
rig_eye_weights()
# Poses are measured from the rest pose: Chin's look-at constraint would otherwise tilt them.
muted = [(c, c.mute) for pb in arm.pose.bones for c in pb.constraints]
for c, _ in muted:
    c.mute = True
for nm, fn in (('Expr_Smile', pose_smile), ('Expr_BrowsUp', pose_brows_up), ('Expr_Blink', pose_blink)):
    author(nm, fn)
for c, m in muted:
    c.mute = m
reset_pose()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved', OUT)
