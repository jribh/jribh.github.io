"""Poses the head's face from src/faceRig.json, exactly as the site does (src/faceRig.js), and checks it.

    blender -b blender_head/head_v2.blend --python tools/head/facepose.py -- OUT_DIR [--only "Big grin,Angry"] [--controls] [--strength 1] [--view front|q34|side]

Without --controls: the presets. With it: every control at both ends of each axis, at its limit. Writes contact sheets
(OUT_DIR/<name>_<view>.png; plain grey, the shape alone) and prints, for each pose, what may be a glitch: faces turned
over, edges stretched or squashed. Never saves the .blend.

    blender -b blender_head/head_v2.blend --python tools/head/facepose.py -- library [--out copy.blend]

Writes the presets into the .blend as a pose library ("Pose <name>" actions, marked as assets, for the Asset Browser or
the Action Editor), so the face can be posed there too, and saves it. The export leaves them out.
"""
import bpy, sys, os, json, math
import numpy as np
from mathutils import Vector, Matrix, Quaternion

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
RIG = json.load(open(os.path.join(ROOT, 'src', 'faceRig.json'), encoding='utf-8'))
C, LIM, FX, LINKS = RIG['controls'], RIG['limits'], RIG['effects'], RIG['links']
MID = RIG['middle']
IDS = [i for n, c in C.items() for i in ([n + '.L', n + '.R'] if c.get('pair') else [n])]
AX = {'up': (1, 1), 'down': (1, -1), 'out': (0, 1), 'right': (0, 1), 'in': (0, -1), 'left': (0, -1)}
OVER = 0.3
name_of = lambda i: i.split('.')[0]
world = lambda v: Vector((v[0], -v[2], v[1]))  # the face's frame (x, y up, z out) to Blender's


def _links():
    for l in LINKS:
        (fn, fa), (tn, ta) = l['from'].split('.'), l['to'].split('.')
        base = (int(fa == 'y'), int(ta == 'y'), l.get('when'))
        fp, tp = C[fn].get('pair'), C[tn].get('pair')
        if fp and tp: yield from ((fn + s, tn + s, l['by'], *base) for s in ('.L', '.R'))
        elif tp: yield from ((fn, tn + s, -l['by'] if l.get('sided') and s == '.R' else l['by'], *base) for s in ('.L', '.R'))
        elif fp: yield from ((fn + s, tn, l['by'] / 2, *base) for s in ('.L', '.R'))
        else: yield (fn, tn, l['by'], *base)
ID_LINKS = list(_links())


def limit(i, v):
    l = LIM[name_of(i)]
    span = lambda x, p, n: (l.get(p[0], l.get(p[1], 0)) if x > 0 else l.get(n[0], l.get(n[1], 0)))
    sx, sy = span(v[0], ('out', 'right'), ('in', 'left')), span(v[1], ('up', 'up'), ('down', 'down'))
    c = lambda x: min(max(x, -1.5), 1.5)
    x, y = c(v[0] / sx) if sx else 0.0, c(v[1] / sy) if sy else 0.0
    r = (abs(x) ** 3 + abs(y) ** 3) ** (1 / 3)
    if r > 1: x /= r; y /= r
    return [x * sx, y * sy]


def settle(pose):
    p = {i: list(pose.get(i, (0, 0))) for i in IDS}; out = {}
    for i in IDS:
        add = [0.0, 0.0]
        for f, t, by, fa, ta, when in ID_LINKS:
            if t == i:
                v = p[f][fa]
                if (when == '+' and v <= 0) or (when == '-' and v >= 0): continue
                add[ta] += v * by
        out[i] = limit(i, [p[i][0] + add[0], p[i][1] + add[1]])
    return out


def clip_pose(name):
    """{bone: (location, rotation)} of an Expr_ clip's last key, in the bones' own frames."""
    act = bpy.data.actions[name]; end = act.frame_range[1]; got = {}
    for layer in act.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves: got.setdefault(fc.data_path, {})[fc.array_index] = fc.evaluate(end)
    out = {}
    for path, v in got.items():
        b = path.split('"')[1]; loc, rot = out.setdefault(b, [Vector(), Quaternion()])
        if path.endswith('location'): out[b][0] = Vector([v[i] for i in range(3)])
        elif path.endswith('rotation_quaternion'): out[b][1] = Quaternion([v[i] for i in range(4)])
    return out


def bone_moves(at):
    """What each bone does for settled values: {bone: (move, turn)}, in the face's frame."""
    move, turn, most = {}, {}, {}
    for i in IDS:
        n = name_of(i); s = i[-1] if '.' in i else None
        for d, fx in FX.get(n, {}).items():
            ax, sg = AX[d]; far = LIM[n][d]
            for key, e in fx.items():
                sides = [s] if s else (['L', 'R'] if key + '.L' in ARM.data.bones else [None])
                for sd in sides:
                    b = key + ('.' + sd if sd and key + '.L' in ARM.data.bones else ''); m = -1 if sd == 'R' and b != key else 1
                    mv = Vector((e[0] * m, e[1], e[2])); tr = Vector(e[3:] or (0, 0, 0)); tr = Vector((tr.x, tr.y * m, tr.z * m))
                    most[b] = max(most.get(b, 0), mv.length * far)
                    k = at[i][ax] * sg
                    if k <= 0: continue
                    move[b] = move.get(b, Vector()) + mv * k; turn[b] = turn.get(b, Vector()) + tr * k
    for b, v in move.items():
        o = v.length / most[b] - 1 if most[b] else 0
        if o > 0: move[b] = v * ((1 + OVER * math.tanh(o / OVER)) / (1 + o))
    # The lips stay shut until something really parts them: the lower lip takes up a small opening.
    jm, jt = move.get('jaw', Vector()), math.radians(turn.get('jaw', Vector()).x); S = RIG['seal']
    drop = jm.y - S['lever'][0] * math.sin(jt) + S['lever'][1] * (1 - math.cos(jt))
    for u, l in (('lipUp', 'lipLow'), ('lipUpSide.L', 'lipLowSide.L'), ('lipUpSide.R', 'lipLowSide.R')):
        gap = move.get(u, Vector()).y - move.get(l, Vector()).y - drop
        if 0 < gap < S['open']:
            t = min(max((gap - S['shut']) / (S['open'] - S['shut']), 0), 1)
            move[l] = move.get(l, Vector()) + Vector((0, S['press'] * gap * (1 - t * t * (3 - 2 * t)), 0)); turn.setdefault(l, Vector())
    return {b: (move[b], turn.get(b, Vector())) for b in move}


def rest():
    for pb in ARM.pose.bones: pb.matrix_basis = Matrix()


def turned(v):
    a = v.length
    return Matrix.Rotation(math.radians(a), 4, world(v / a)) if a > 1e-6 else Matrix()


def apply(at):
    rest()
    W = ARM.matrix_world; moves = bone_moves(at); D = {}
    hd = lambda b: W @ ARM.data.bones[b].head_local
    def delta(b):  # a world transform, from the bone's rest
        if b in D: return D[b]
        mv, tr = moves.get(b, (Vector(), Vector())); h = hd(b)
        own = Matrix.Translation(h + world(mv)) @ turned(tr) @ Matrix.Translation(-h)
        par = ARM.data.bones[b].parent
        f = RIG['follow'].get(b.split('.')[0])
        if par and par.name == 'jaw': own = delta('jaw') @ own
        elif f:
            jm, jt = moves.get('jaw', (Vector(), Vector())); j = hd('jaw')
            own = Matrix.Translation(j + world(jm) * f) @ turned(jt * f) @ Matrix.Translation(-j) @ own
        D[b] = own
        return own
    names = {b for b in moves} | {'jaw', 'lipLow', 'chin'} | {n + s for n in ('lipLowSide', 'mouthCorner', 'cheekLow') for s in ('.L', '.R')}
    for b in names:
        pb = ARM.pose.bones[b]; R = pb.bone.matrix_local
        par = pb.bone.parent.name
        local = (delta('jaw').inverted() if par == 'jaw' else Matrix()) @ delta(b)
        pb.matrix_basis = R.inverted() @ (W.inverted() @ local @ W) @ R
    for s in 'LR':
        u, l = at['lidUp.' + s][1], at['lidLow.' + s][1]; K = RIG['lids']
        shut = -u if u < 0 else -u * K['wider']; c = min(max(shut, 0), 1)
        low = c + (l * K['rise'] * (1 - c) if l > 0 else l * K['droop'])
        for b, (loc, rot) in BLINK.items():
            if not b.endswith(s): continue
            k = low if b.startswith('lidLo') else shut; pb = ARM.pose.bones[b]
            pb.location = loc * k
            pb.rotation_quaternion = (Quaternion() .slerp(rot, k) if k >= 0 else Quaternion().slerp(rot, -k).inverted())
    g = at['gaze']; G = RIG['gaze']
    for s in 'LR':
        pb = ARM.pose.bones['eyeAim.' + s]; R = pb.bone.matrix_local.to_3x3()
        r = Matrix.Rotation(math.radians(g[0] * G['x']), 3, 'Z') @ Matrix.Rotation(math.radians(-g[1] * (G['up'] if g[1] > 0 else G['down'])), 3, 'X')
        pb.rotation_quaternion = (R.inverted() @ r @ R).to_quaternion()
    bpy.context.view_layer.update()


def setup():
    global ARM, FACE, BLINK
    ARM, FACE = bpy.data.objects['Face Armature'], bpy.data.objects['Face']
    ad = ARM.animation_data; ad.action = None
    for t in ad.nla_tracks: t.mute = True
    for pb in ARM.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        for c in pb.constraints: c.mute = True
    bpy.context.scene.frame_set(1)
    BLINK = clip_pose('Expr_Blink'); rest(); bpy.context.view_layer.update()


def skin():
    ob = FACE.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = ob.to_mesh()
    co = np.empty(len(m.vertices) * 3); m.vertices.foreach_get('co', co); ob.to_mesh_clear()
    M = np.array(FACE.matrix_world); return co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]


class Check:
    def __init__(self):
        me = FACE.data; me.calc_loop_triangles()
        self.r = skin(); self.t = np.array([t.vertices for t in me.loop_triangles])
        uv = me.uv_layers['UVMap'].data; from headlib import MOUTH_PATCH as P
        hid = np.array([all(P[0] < uv[l].uv.x < P[0] + P[2] and P[1] < uv[l].uv.y < P[1] + P[2] for l in t.loops) for t in me.loop_triangles])
        e = lambda t: {tuple(sorted((a, b))) for tr in t for a, b in ((tr[0], tr[1]), (tr[1], tr[2]), (tr[2], tr[0]))}
        self.edge = set(map(int, {i for t in self.t[hid] for i in t})) & set(map(int, {i for t in self.t[~hid] for i in t}))
        self.t = self.t[~hid]; self.t = self.t[self.r[self.t][:, :, 1].mean(1) < -5]
        self.n = self.normals(self.r); self.e = np.array(sorted(e(self.t)))
        self.el = np.linalg.norm(self.r[self.e[:, 0]] - self.r[self.e[:, 1]], axis=1)
    def normals(self, c):
        a = np.cross(c[self.t[:, 1]] - c[self.t[:, 0]], c[self.t[:, 2]] - c[self.t[:, 0]]); self.area = np.linalg.norm(a, axis=1) / 2
        return a / np.maximum(self.area * 2, 1e-9)[:, None]
    def __call__(self, tag):
        c = skin(); n = self.normals(c); dot = (n * self.n).sum(1); mid = c[self.t].mean(1)
        big = self.area > 0.004; bad = np.flatnonzero((dot < 0.3) & big)
        l = np.linalg.norm(c[self.e[:, 0]] - c[self.e[:, 1]], axis=1); long = self.el > 0.12
        ratio = np.where(long, l / np.maximum(self.el, 1e-6), 1); d = np.linalg.norm(c - self.r, axis=1).max()
        where = ' '.join('(%.1f,%.1f)' % (mid[i][0] - MID, mid[i][2]) for i in bad[:6])
        lo, hi = ratio.argmin(), ratio.argmax(); w = lambda k: '(%.1f,%.1f)' % (c[self.e[k, 0], 0] - MID, c[self.e[k, 0], 2])
        print('CHECK %-22s moves %.2f | turned over %3d %s | edges %.2f %s .. %.2f %s' % (tag, d, len(bad), where, ratio[lo], w(lo), ratio[hi], w(hi)))


VIEWS = {'front': (0, (-0.48, 0, 17.4), 13.2), 'q34': (-38, (-0.48, -4, 17.4), 13.2), 'side': (-80, (-0.48, -6, 17.4), 13.2), 'mouth': (0, (-0.48, 0, 13.4), 6.6), 'eyes': (0, (-0.48, 0, 21.0), 9.6), 'temple': (20, (3.6, -7, 19.6), 5.5), 'under': (-25, (-0.48, -6, 12.0), 9.0)}


def studio(size):
    sc = bpy.data.scenes.new('facepose'); bpy.context.window.scene = sc
    for o in (FACE, bpy.data.objects['Eyes'], ARM): sc.collection.objects.link(o)
    sc.render.engine = 'BLENDER_WORKBENCH'; sc.view_settings.view_transform = 'Standard'
    s = sc.display.shading; s.light = 'STUDIO'; s.color_type = 'MATERIAL'; s.show_cavity = False
    for ob in (FACE, bpy.data.objects['Eyes']):
        for m in ob.data.materials: m.diffuse_color = (0.62, 0.62, 0.66, 1) if ob is FACE else (0.95, 0.95, 0.8, 1)
    sc.render.resolution_x = sc.render.resolution_y = size; sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    return sc


def shoot(sc, view, tmp):
    yaw, c, sz = VIEWS[view]; cd = bpy.data.cameras.get(view) or bpy.data.cameras.new(view)
    cd.type = 'ORTHO'; cd.ortho_scale = sz; cd.clip_start = 0.1; cd.clip_end = 1000
    o = bpy.data.objects.get('cam ' + view)
    if not o:
        o = bpy.data.objects.new('cam ' + view, cd); sc.collection.objects.link(o); t = math.radians(yaw)
        o.location = Vector(c) - Vector((-math.sin(t), math.cos(t), 0)) * 100; o.rotation_euler = (math.radians(90), 0, t)
    sc.camera = o; sc.render.filepath = tmp; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(tmp); a = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a)
    a = a.reshape(im.size[1], im.size[0], 4); bpy.data.images.remove(im); return a


def sheet(pics, path, cols):
    h, w = pics[0].shape[:2]; rows = -(-len(pics) // cols); out = np.ones((rows * h, cols * w, 4), np.float32)
    for k, p in enumerate(pics): r, c = divmod(k, cols); y = (rows - 1 - r) * h; out[y + 2:y + h - 2, c * w + 2:(c + 1) * w - 2] = p[2:-2, 2:-2]
    im = bpy.data.images.new('sheet', cols * w, rows * h); im.pixels.foreach_set(out.ravel()); im.filepath_raw = path; im.file_format = 'PNG'; im.save()


def library():
    setup(); ad = ARM.animation_data
    for act in [a for a in bpy.data.actions if a.name.startswith('Pose ')]: bpy.data.actions.remove(act)
    for name, p in RIG['presets'].items():
        act = bpy.data.actions.new('Pose ' + name); act.use_fake_user = True; ad.action = act
        apply(settle(p))
        for pb in ARM.pose.bones:
            if pb.bone.name in ('Neck', 'Chin', 'Head', 'Head target'): continue
            for path in ('location', 'rotation_quaternion'): pb.keyframe_insert(path, frame=1, group=pb.name)
        ad.action = None; act.asset_mark()
    rest(); print('library: %d poses' % len(RIG['presets']))


if __name__ == '__main__' and '--' in sys.argv and sys.argv[sys.argv.index('--') + 1] == 'library':
    a = sys.argv[sys.argv.index('--') + 1:]
    ARM = bpy.data.objects['Face Armature']; muted = [(c, c.mute) for pb in ARM.pose.bones for c in pb.constraints]
    library()
    for c, was in muted: c.mute = was
    if '--out' in a: bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a[a.index('--out') + 1]), copy=True)
    else: bpy.ops.wm.save_mainfile()
elif __name__ == '__main__' and '--' in sys.argv:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    a = sys.argv[sys.argv.index('--') + 1:]; opt = lambda k, d: a[a.index(k) + 1] if k in a else d
    out = os.path.abspath(a[0]); os.makedirs(out, exist_ok=True); k = float(opt('--strength', 1)); view = opt('--view', 'front')
    size, cols = int(opt('--size', 380)), int(opt('--cols', 5))
    setup(); chk = Check(); sc = studio(size)
    if '--controls' in a:
        jobs = []
        for n, c in C.items():
            if n in ('head', 'tilt', 'gaze'): continue
            for d in LIM[n]:
                ax, sg = AX[d]
                if c['axes'] == 'y' and ax == 0: continue
                v = [0, 0]; v[ax] = sg * LIM[n][d] * k; jobs.append((n + ' ' + d, {n + s: v for s in (('.L', '.R') if c.get('pair') else ('',))}))
        tag = 'controls'
    else:
        jobs = [(n, {i: [x * k for x in v] for i, v in p.items()}) for n, p in RIG['presets'].items()]; tag = 'presets'
    if '--only' in a: want = opt('--only', '').replace('_', ' ').split(','); jobs = [j for j in jobs if j[0] in want]
    pics = []
    for n, p in [('Rest', {})] + jobs:
        apply(settle(p)); chk(n); pics.append(shoot(sc, view, os.path.join(out, '_t_%s_%s.png' % (tag, view))))
    sheet(pics, os.path.join(out, '%s_%s.png' % (opt('--name', tag), view)), cols)
    print('SHEET', ', '.join(['Rest'] + [j[0] for j in jobs]))
