"""Export the head to an intermediate glTF for gltfpack (run by tools/head/build.mjs).

    blender -b blender_head/head_v2.blend --python tools/head/export.py -- OUT_DIR [--sharp]

Writes OUT_DIR/head.gltf (+ .bin and .webp files):
- Exporter settings match the model the site shipped with (visible objects, skins, 4 weights per
  vertex, actions as clips).
- The face and hair get a second UV layer first, for the site's brushed metal (tools/head/brush.py).
- Then their creases are bent into smooth curves (tools/head/curves.py) and get the data for their rounded edges, as
  vertex colours (tools/head/fillet.py). --sharp leaves both out, and the files beside the GLB (below) with them: that is
  the model for touch devices, which draw the edges as they are.
- Expr_* clips keep only the channels keyed in Blender. The exporter samples every bone of the
  armature, including Chin as its look-at constraint holds it, which must not reach the site.
- The hair's Wind is made to loop (close_loop): in the .blend it is a baked simulation that starts from still hair
  and ends in mid-gust.
- Textures: each master (blender_head/textures/<theme>/) has the space between its UV islands filled
  from the nearest island, is shrunk to its size on the site, and becomes RGB WebP (EXT_texture_webp;
  the materials are opaque, so alpha is never read and is dropped).
- Beside the GLB, in OUT_DIR/site/: the face's shadow mask and every baked theme (tools/head/themes.py),
  as WebP, with themes.json (their maps, and the colours of their eyes and collar, from their materials).
"""
import bpy, sys, os, json
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0])
SHARP = '--sharp' in argv
os.makedirs(OUT, exist_ok=True)
GLTF = os.path.join(OUT, 'head.gltf')
import shutil
for f in os.listdir(OUT):  # stale outputs would be picked up by the image step
    if f.endswith(('.gltf', '.bin', '.png', '.webp', '.jpg')):
        os.remove(os.path.join(OUT, f))
shutil.rmtree(os.path.join(OUT, 'site'), ignore_errors=True)

PATH_OF = {'location': 'translation', 'rotation_quaternion': 'rotation', 'rotation_euler': 'rotation', 'scale': 'scale'}


def action_fcurves(act):
    try:
        return list(act.fcurves)
    except AttributeError:  # Blender 5: layered actions
        out = []
        for layer in act.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    out += list(bag.fcurves)
        return out


def keyed_channels(act):
    keep = set()
    for fc in action_fcurves(act):
        dp = fc.data_path
        if dp.startswith('pose.bones["'):
            bone = dp.split('"')[1]
            prop = dp.rsplit('.', 1)[1]
            if prop in PATH_OF:
                keep.add((bone, PATH_OF[prop]))
    return keep


LOOP_FADE_S = 0.95  # the shortest fade that keeps every strand no faster than elsewhere in the clip
GLTFPACK_HZ = 30    # gltfpack resamples clips at this rate: a loop of whole steps ends exactly on its last key


def close_loop(act):
    """Make a baked clip run on from its end into its start (in memory only: the .blend keeps the whole bake).
    The clip's first moments are cut off its front and faded in over its end, so it arrives where it begins. As
    baked, the wind jumped back to still hair at each repeat, every ten seconds on the site."""
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    first, last = (int(round(f)) for f in act.frame_range)
    loop = last - first - int(np.ceil(LOOP_FADE_S * fps))
    while loop > 0 and abs(loop / fps * GLTFPACK_HZ - round(loop / fps * GLTFPACK_HZ)) > 1e-6:
        loop -= 1
    fade = last - first - loop
    if loop <= fade:
        raise SystemExit('%s is too short to loop (%d frames)' % (act.name, last - first))
    k = np.arange(loop + 1)
    x = np.clip((k - (loop - fade)) / fade, 0, 1)
    w = (x * x * x * (x * (6 * x - 15) + 10))[:, None]
    groups = {}
    for fc in action_fcurves(act):
        groups.setdefault(fc.data_path, []).append(fc)
    for path, fcs in groups.items():
        v = np.array([[fc.evaluate(f) for fc in fcs] for f in range(first, last + 1)])
        a, b = v[fade + k], v[np.maximum(fade + k - loop, 0)]
        if path.endswith('rotation_quaternion'):  # the short way round, and unit length
            b = np.where((a * b).sum(1, keepdims=True) < 0, -b, b)
        out = a * (1 - w) + b * w
        if path.endswith('rotation_quaternion'):
            out /= np.linalg.norm(out, axis=1, keepdims=True)
        for i, fc in enumerate(fcs):
            fc.keyframe_points.clear()
            fc.keyframe_points.add(loop + 1)
            fc.keyframe_points.foreach_set('co', np.column_stack([first + k, out[:, i]]).ravel())
            for p in fc.keyframe_points:
                p.interpolation = 'LINEAR'
            fc.update()
    print('%s: loops every %.2f s, its end faded into its start over %.2f s' % (act.name, loop / fps, fade / fps))


# ---------------------------------------------------------------- export
close_loop(bpy.data.actions['Wind'])

# The brush UVs of the face and hair (TEXCOORD_1, for the site's brushed metal), made afresh so they match the
# geometry.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import brush
brush.apply()
# Then, for the desktop model, their creases bent into smooth curves and what the site rounds the edges with (vertex
# colours, COLOR_0). After the brush UVs, which follow the creases as they were modelled and bend along with them.
import curves, fillet
if not SHARP:
    curves.apply()
    fillet.apply()

# The pose library (facepose.py library) is for posing in Blender only.
for act in [a for a in bpy.data.actions if a.name.startswith('Pose ')]:
    bpy.data.actions.remove(act)

bpy.ops.export_scene.gltf(
    filepath=GLTF,
    export_format='GLTF_SEPARATE',
    use_visible=True,
    use_selection=False,
    export_image_format='AUTO',
    export_texcoords=True,
    export_normals=True,
    export_tangents=False,
    export_materials='EXPORT',
    export_vertex_color='NONE' if SHARP else 'NAME',
    export_vertex_color_name=fillet.LAYER,
    export_all_vertex_colors=False,
    export_active_vertex_color_when_no_material=False,
    export_cameras=False,
    export_lights=False,
    export_extras=False,
    export_yup=True,
    export_apply=False,
    export_skins=True,
    export_influence_nb=4,
    export_all_influences=False,
    export_def_bones=False,
    export_rest_position_armature=True,
    export_morph=False,
    export_animations=True,
    export_animation_mode='ACTIONS',
    export_nla_strips=True,
    export_anim_single_armature=False,
    export_merge_animation='ACTION',
    export_force_sampling=True,
    export_frame_range=False,
    export_anim_slide_to_zero=True,  # clips start at 0 s, not at frame 1's: three.js held the first key until then
    export_reset_pose_bones=True,
    export_optimize_animation_size=True,
)

with open(GLTF, encoding='utf-8') as f:
    g = json.load(f)
nodes = g['nodes']

# ---------------------------------------------------------------- expression clips
for anim in g.get('animations', []):
    name = anim.get('name', '')
    if not name.startswith('Expr_'):
        continue
    keep = keyed_channels(bpy.data.actions[name])
    chans, samplers, remap = [], [], {}
    for ch in anim['channels']:
        key = (nodes[ch['target']['node']].get('name'), ch['target']['path'])
        if key not in keep:
            continue
        si = ch['sampler']
        if si not in remap:
            remap[si] = len(samplers)
            samplers.append(anim['samplers'][si])
        chans.append({'sampler': remap[si], 'target': ch['target']})
    missing = keep - {(nodes[c['target']['node']].get('name'), c['target']['path']) for c in chans}
    if missing:
        raise SystemExit('%s: keyed channels missing from the export: %s' % (name, sorted(missing)))
    print('%s: %d of %d channels kept' % (name, len(chans), len(anim['channels'])))
    anim['channels'], anim['samplers'] = chans, samplers

# ---------------------------------------------------------------- textures
# Masters (blender_head/textures/<theme>/) are larger than what ships: each is shrunk to its size here.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from headlib import SITE_SIZE as SIZE
QUALITY = 92  # WebP quality: these are smooth gradients, where 92 is indistinguishable from the master
MASTERS = os.path.join(os.path.dirname(bpy.data.filepath), 'textures')


def source_image(name):
    for img in bpy.data.images:
        if os.path.splitext(img.name)[0] == name and img.source == 'FILE':
            return bpy.path.abspath(img.filepath)
    raise SystemExit('no source image for %s' % name)


def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def fill_gutters(rgb, covered):
    """Give every texel outside the UV islands the colour of the island nearest it (pull-push), so that
    shrinking, mipmaps and filtering never pull black into an island's edge (the dark seams the old
    textures had)."""
    levels = []
    c = rgb * covered[..., None]
    w = covered.astype(np.float32)
    while min(c.shape[:2]) > 1:
        levels.append((c, w))
        h, wd = c.shape[0] // 2 * 2, c.shape[1] // 2 * 2
        c = c[:h, :wd].reshape(h // 2, 2, wd // 2, 2, 3).sum((1, 3))
        w = w[:h, :wd].reshape(h // 2, 2, wd // 2, 2).sum((1, 3))
    col = c / np.maximum(w, 1e-8)[..., None]
    for cl, wl in reversed(levels):
        up = np.repeat(np.repeat(col, 2, 0), 2, 1)
        up = np.pad(up, ((0, cl.shape[0] - up.shape[0]), (0, cl.shape[1] - up.shape[1]), (0, 0)), mode='edge')
        a = np.clip(wl, 0, 1)[..., None]
        col = (cl / np.maximum(wl, 1e-8)[..., None]) * a + up * (1 - a)
    return col


def shrink(rgb, size):
    k = rgb.shape[0] // size
    if k <= 1:
        return rgb
    return rgb.reshape(size, k, size, k, rgb.shape[2]).mean((1, 3))


def write(rgb, path, fmt, quality=QUALITY, grey=False):
    h, w = rgb.shape[:2]
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = rgb if rgb.shape[2] == 3 else rgb[..., :1]
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=False)
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = path
    img.file_format = fmt
    if grey:
        sc = bpy.context.scene
        try:
            sc.render.image_settings.media_type = 'IMAGE'
        except Exception:
            pass
        sc.render.image_settings.file_format = fmt
        sc.render.image_settings.color_mode = 'BW'
        sc.render.image_settings.color_depth = '8'
        img.save_render(path, scene=sc)
    else:
        img.save(filepath=path, quality=quality)
    back = bpy.data.images.load(path, check_existing=False)
    err = np.abs(pixels(back)[..., :3] - px[..., :3]).mean() * 255
    bpy.data.images.remove(back)
    bpy.data.images.remove(img)
    return err


def prepare(master_path, size):
    src = bpy.data.images.load(master_path, check_existing=False)
    px = pixels(src)
    bpy.data.images.remove(src)
    rgb = fill_gutters(px[..., :3], px[..., 3] > 0.5)
    return shrink(rgb, size)


report = []
# In the GLB: the dark theme's textures, from the materials' masters.
for im in g.get('images', []):
    name = im['name']
    src_path = source_image(name)
    if name not in SIZE:
        raise SystemExit('no size for texture %s (add it to SIZE)' % name)
    dst = os.path.join(OUT, name + '.webp')
    err = write(prepare(src_path, SIZE[name]), dst, 'WEBP')
    report.append(('glb', name, SIZE[name], os.path.getsize(dst), err))
    old_uri = im.get('uri')
    if old_uri and os.path.exists(os.path.join(OUT, old_uri)) and old_uri != name + '.webp':
        os.remove(os.path.join(OUT, old_uri))
    im['uri'] = name + '.webp'
    im['mimeType'] = 'image/webp'
    for tex in g.get('textures', []):
        if tex.get('source') == g['images'].index(im):
            tex.pop('source')
            tex.setdefault('extensions', {})['EXT_texture_webp'] = {'source': g['images'].index(im)}

for key in ('extensionsUsed', 'extensionsRequired'):
    lst = g.setdefault(key, [])
    if 'EXT_texture_webp' not in lst:
        lst.append('EXT_texture_webp')

with open(GLTF, 'w', encoding='utf-8') as f:
    json.dump(g, f, indent=1)

if SHARP:
    print('done (sharp)')
    sys.exit(0)

# Beside the GLB (build.mjs installs them in src/assets): the face's shadow mask, and every baked theme.
SITE = os.path.join(OUT, 'site')
os.makedirs(SITE, exist_ok=True)
mask = os.path.join(MASTERS, 'dark', 'Face_ShadowMask.png')
dst = os.path.join(SITE, 'Head_Shadowmask.png')
err = write(prepare(mask, 512), dst, 'PNG', grey=True)
report.append(('site', 'Head_Shadowmask', 512, os.path.getsize(dst), err))


def srgb_hex(c):
    def enc(x):
        x = max(0.0, min(1.0, x))
        return 12.92 * x if x <= 0.0031308 else 1.055 * x ** (1 / 2.4) - 0.055
    return '#%02x%02x%02x' % tuple(round(enc(v) * 255) for v in c[:3])


def material_input(mat_name, socket):
    m = bpy.data.materials.get(mat_name)
    if not m or not m.node_tree:
        return None
    for n in m.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            return tuple(n.inputs[socket].default_value)
    return None


themes = {}
for coll in bpy.data.collections:
    if not coll.name.startswith('Theme '):
        continue
    label = coll.name[6:]
    key = label.lower()
    folder = os.path.join(MASTERS, key)
    maps = {}
    for obj in ('Face', 'Hair', 'Sweater', 'Eyes'):
        master = os.path.join(folder, obj + '.png')
        if not os.path.exists(master):
            raise SystemExit('theme %s has no bake for %s: run tools/head/themes.py bake %s' % (key, obj, key))
        os.makedirs(os.path.join(SITE, key), exist_ok=True)
        dst = os.path.join(SITE, key, obj + '.webp')
        err = write(prepare(master, SIZE[obj]), dst, 'WEBP')
        maps[obj] = '%s/%s.webp' % (key, obj)
        report.append((key, obj, SIZE[obj], os.path.getsize(dst), err))
    eye = material_input('Theme %s · Eyes' % label, 'Emission Color')
    black = material_input('Theme %s · Sweater_Black' % label, 'Base Color')
    themes[key] = {'maps': maps, 'eye': srgb_hex(eye) if eye else None, 'black': srgb_hex(black) if black else None}
with open(os.path.join(SITE, 'themes.json'), 'w', encoding='utf-8') as f:
    json.dump(themes, f, indent=1)

for where, name, size, nbytes, err in report:
    print('texture %-6s %-16s %4d  %7d bytes  (mean error %.2f/255)' % (where, name, size, nbytes, err))
print('themes:', ', '.join(themes) or 'none')
print('wrote', GLTF)
