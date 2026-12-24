"""Dark mode: shadow under the jaw and down the neck (2026-12-24). Run once; edits textures/dark/Face.png in place.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/28_under_the_jaw.py -- [--out copy.png]

The scene's two red lights stand inside the neck and cast no shadow, so they shone through the throat onto the jaw's
underside: a bright orange strip, brighter than the face above it, with the neck fully lit right up to it.

Painted into the face's colour, which scales everything the metal reflects, so it costs nothing on the site and the
brushed grooves stay. (Dark mode's shadow mask can't do it: in between its ends it makes the metal pale and dull, and the
neck went chalky. Shadows from the lights would cost a pass each.) Three shadows, worked out from the model:

- the underside: nearly black where it meets the neck, letting a thin ember of the red light through at the jaw's edge;
- the neck: the shadow the jaw casts on it in soft light from above, and a closer one just below where they meet;
- the neck's foot, dark where it goes into the collar.
Section 2's red room draws with the same colour, so it has them too. The light theme's bake has its own.
"""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import headlib, themes

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda k, d: args[args.index(k) + 1] if k in args else d
SIZE = 1024
MIDDLE = -0.48          # the model's middle, x
ROOT, EDGE, FALL = 0.975, 0.80, 0.35   # darkness of the underside: at the neck, at the jaw's edge, and how fast it deepens (units)
CAST, CLOSE, REACH = 0.75, 0.85, 1.7   # the neck: the cast shadow, the close one and how far down it reaches (units)
COLLAR = 0.9

HERE = os.path.dirname(bpy.data.filepath)
MASTER = os.path.join(HERE, 'textures', 'dark', 'Face.png')
OUT = opt('--out', MASTER)
face = bpy.data.objects['Face']
sc = bpy.context.scene
smooth = lambda a, b, x: themes.smoothstep(a, b, x)


def with_material(build, bake):
    """Bake with a plain material on the face, its own put back afterwards."""
    m = bpy.data.materials.new('probe'); m.use_nodes = True; build(m.node_tree)
    old = [(s.link, s.material) for s in face.material_slots]
    for s in face.material_slots:
        s.link = 'OBJECT'; s.material = m
    try:
        return bake()
    finally:
        for s, (link, mat) in zip(face.material_slots, old):
            s.material = None; s.link = link; s.material = mat


def bake(kind, samples):
    s = themes.Settings(samples)
    try:
        return themes.bake_pass(face, kind, SIZE)
    finally:
        s.restore()


def geometry(output, scale, offset):
    def build(nt):
        nt.nodes.clear()
        g = nt.nodes.new('ShaderNodeNewGeometry'); a = nt.nodes.new('ShaderNodeVectorMath'); a.operation = 'MULTIPLY_ADD'
        a.inputs[1].default_value = (scale,) * 3; a.inputs[2].default_value = (offset,) * 3
        e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(g.outputs[output], a.inputs[0]); nt.links.new(a.outputs[0], e.inputs['Color']); nt.links.new(e.outputs[0], o.inputs[0])
    return build


def white(nt):
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (1, 1, 1, 1); b.inputs['Roughness'].default_value = 1; b.inputs['Metallic'].default_value = 0


# --- what the model has to say, texel by texel (rows from the bottom up, as Blender keeps them) ---
P, cov = with_material(geometry('Position', 1 / 80, 0.5), lambda: bake('EMIT', 1)); P = (P - 0.5) * 80
N, _ = with_material(geometry('True Normal', 0.5, 0.5), lambda: bake('EMIT', 1)); N = N * 2 - 1
for o in bpy.data.objects:  # the hair moves and the lights are ours: neither takes part
    if o.type == 'LIGHT' or o.name in ('Hair', 'Eyes'):
        o.hide_render = True
sc.world.light_settings.distance = 5
ao = bake('AO', 256)[0][..., 0]
world = bpy.data.worlds.new('black'); world.use_nodes = True
world.node_tree.nodes['Background'].inputs[1].default_value = 0; sc.world = world
sky = bpy.data.lights.new('sky', 'SUN'); sky.energy = 3; sky.angle = math.radians(110)
lamp = bpy.data.objects.new('sky', sky); sc.collection.objects.link(lamp)
lamp.rotation_mode = 'QUATERNION'; lamp.rotation_quaternion = Vector((0, -0.5, 0.87)).to_track_quat('Z', 'Y')
b = sc.render.bake; b.use_pass_direct = True; b.use_pass_indirect = False; b.use_pass_color = False
lit = []
for shadows in (True, False):
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.visible_shadow = shadows
    lit.append(with_material(white, lambda: bake('DIFFUSE', 256))[0][..., 0])

ok = cov & (np.abs(np.linalg.norm(N, axis=2) - 1) < 0.1)
x, y, z, nz = P[..., 0] - MIDDLE, P[..., 1], P[..., 2], N[..., 2]


def around(m):
    """Texels next to one of m."""
    out = np.zeros_like(m)
    out[1:] |= m[:-1]; out[:-1] |= m[1:]; out[:, 1:] |= m[:, :-1]; out[:, :-1] |= m[:, 1:]
    return out


def joined(m, x0, y0, z0):
    """The part of m joined, texel to texel, to its nearest one to a point."""
    s = np.zeros_like(m)
    s[np.unravel_index(np.argmin(np.where(m, (x - x0) ** 2 + (y - y0) ** 2 + (z - z0) ** 2, 1e9)), m.shape)] = True
    while True:
        g = (s | around(s)) & m
        if g.sum() == s.sum():
            return s
        s = g


def blur(a, m, r):
    """A blur within m."""
    k = np.exp(-0.5 * (np.arange(-int(3 * r), int(3 * r) + 1) / r) ** 2); k /= k.sum()
    line = lambda c: np.convolve(c, k, 'same')
    f = lambda q: np.apply_along_axis(line, 1, np.apply_along_axis(line, 0, q))
    return np.where(m, f(np.where(m, a, 0)) / np.maximum(f(m * 1.0), 1e-3), 0)


def distance(m, to):
    """How far each texel of m is from the nearest of to, in the model's units."""
    a, c = P[m], P[to]
    out = np.zeros(m.shape)
    out[m] = np.concatenate([np.sqrt(((q[:, None] - c[None]) ** 2).sum(2).min(1)) for q in np.array_split(a, max(1, len(a) // 1500))])
    return out


# The chin's plates look down a little too (about -0.3): they are the face's front, and stay as painted.
under = joined(ok & (nz < -0.55) & (z > 9.4) & (z < 13.4), 0, -7, 10.3)
neck = joined(ok & ~under & (z > 6) & (((z < 13.4) & (y > -5.6) & (y < 4)) | ((z < 10.8) & (y > -7) & (y <= -5.6))), 0, -5.9, 8.8)
assert 15000 < under.sum() < 40000 and 80000 < neck.sum() < 130000, (under.sum(), neck.sum())

rim = under & around(~under) & (ao > 0.72)  # the underside's outer edge: its inner one, at the neck, is in shadow
dark = np.where(under, ROOT + (EDGE - ROOT) * np.exp(-distance(under, rim) / FALL), 0)

seen = blur(np.clip(np.where(lit[1] > 0.02, lit[0] / np.maximum(lit[1], 0.02), 0), 0, 1), neck, 2)
cast = CAST * (1 - seen) ** 1.3
foot = COLLAR * smooth(0.55, 0.05, blur(ao, neck, 2))
close = CLOSE * np.exp(-(distance(neck, under & around(neck)) / REACH) ** 1.3) * smooth(13.2, 11.9, z)  # gone by the jaw's corner
dark = np.where(neck, 1 - (1 - np.maximum(cast, foot)) * (1 - close), dark)
print('underside %d texels, neck %d, rim %d; darkness %.2f / %.2f' % (under.sum(), neck.sum(), rim.sum(), dark[under].mean(), dark[neck].mean()))

# --- onto the master: its light (not its sRGB numbers) times what is left ---
keep, known = headlib.grow((1 - dark)[..., None].astype(np.float32), cov, 6)
keep = np.where(known, keep[..., 0], 1)
img = bpy.data.images.load(MASTER, check_existing=False); img.colorspace_settings.name = 'sRGB'
w, h = img.size; px = headlib.pixels(img).copy()
t = lambda n: np.clip((np.arange(n) + 0.5) * SIZE / n - 0.5, 0, SIZE - 1)
v, u = t(h), t(w); v0, u0 = v.astype(int), u.astype(int); v1, u1 = np.minimum(v0 + 1, SIZE - 1), np.minimum(u0 + 1, SIZE - 1)
fv, fu = (v - v0)[:, None], (u - u0)[None]
big = (keep[v0][:, u0] * (1 - fu) + keep[v0][:, u1] * fu) * (1 - fv) + (keep[v1][:, u0] * (1 - fu) + keep[v1][:, u1] * fu) * fv
c = px[..., :3]
lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4) * big[..., None]
new = headlib.srgb_encode(lin.astype(np.float32))
px[..., :3] = np.where(big[..., None] < 0.9995, new, c)  # everything else stays exactly as painted
out = bpy.data.images.new('Face dark', w, h, alpha=True); out.pixels.foreach_set(px.astype(np.float32).ravel())
out.filepath_raw = OUT; out.file_format = 'PNG'; out.save()
print('wrote', OUT)
