"""The head's themes, as authored in blender_head/head_v2.blend.

The dark theme is the file as it is: its own materials (the painted textures in blender_head/textures/dark/),
its lights and world, lit live on the site. Every other theme is a set of plain Blender data, named by
convention, that the site shows exactly as baked (unlit, so it costs less to draw than the dark one):

    collection  "Theme <Name>"                    its lights (anything in it shows only in that theme)
    world       "Theme <Name>"                    its sky / ambient light
    materials   "Theme <Name> · <slot material>"  for one material slot (e.g. "Theme Light · Eye outer"), else
                "Theme <Name> · <Object>"         for all of an object's slots (Face, Hair, Sweater, Sweater_Black, Eyes)

How a theme bakes (blender_head/textures/<name>/<Object>.png, for Face, Hair, Sweater and Eyes):
- Full light, shadow and occlusion, at several frames of the hair's Wind (the collection's bake_frames, 8 by
  default). The head moves on the site, so a bake of one pose is wrong wherever the pose changes what touches
  what. Each frame also bakes what the site's camera can see (a sun from the camera's direction, as wide as the
  head's look-around: the collection's bake_view_spread, 50 degrees by default, in an otherwise black room), and
  the frames are averaged weighted by that: a surface gets the light it has when it can be seen, shadows and
  occlusion included, not the black it has while buried in the hair or turned into it.
- Texels the camera can't see in any frame (strand sides that face into the hair, where parts run into each other:
  the brow plates into the forehead, strands into strands) take a bake of the same light with nothing shadowing
  anything, blended in by how little the camera sees them: a strand the wind lifts shows lit like its neighbours,
  and the line where two parts meet shows as the geometry's own edge, not a black seam.
- Plain bakes: the collection's bake_visibility = False (or --plain) skips the camera weighting and the unshadowed
  fallback above and simply averages the frames' full bakes. With the buried faces gone (migrations/07) this is what
  the light theme uses: real contact shadows where strands meet, and no warm fallback streaks at the joints.
- Opt-outs, if a theme wants them: the collection's bake_shadows_between_parts = False stops parts shadowing each
  other; a theme material's bake_self_shadow = False stops its part shadowing itself.
Eyes and Sweater_Black also give the site plain colours (the export reads them from the theme's materials).

Dark mode's shadow mask (blender_head/textures/dark/Face_ShadowMask.png, which darkens and dulls the face where
the live lights would otherwise shine into places they can't reach) is the hand-made design (kept as
Face_ShadowMask_legacy.png), rebuilt so it has no hard edges: carried onto the face's vertices, made symmetric,
smoothed over the surface and baked back. (A mask baked purely from occlusion was tried: the design isn't
occlusion, and it lost the temples and the crease accents.)

    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- bake light [--samples 192] [--plain] [--out DIR]
    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- mask
    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- show light   (saves the file so)
    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- show dark

In Blender itself, run the text "Theme switch" (Text Editor, Alt+P) after setting its THEME line.
"""
import bpy, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import headlib

OBJECTS = ('Face', 'Hair', 'Sweater', 'Sweater_Black', 'Eyes')
BAKE_SIZE = {'Face': 2048, 'Hair': 2048, 'Sweater': 1024, 'Eyes': 512}
STATE_KEY = 'head_theme_state'


def title(name):
    return name[:1].upper() + name[1:].lower()


def theme_collection(name):
    return bpy.data.collections.get('Theme ' + title(name))


def theme_material(name, obj, slot_material=None):
    if slot_material:
        m = bpy.data.materials.get('Theme %s · %s' % (title(name), slot_material))
        if m:
            return m
    return bpy.data.materials.get('Theme %s · %s' % (title(name), obj))


def theme_names():
    return sorted(c.name[6:].lower() for c in bpy.data.collections if c.name.startswith('Theme '))


def all_theme_collections():
    return [c for c in bpy.data.collections if c.name.startswith('Theme ')]


def show(name):
    """Make the file look like the theme: its lights, world, materials, and the Standard view with no
    exposure (what a bake records, and so what the site shows). 'dark' restores the file's own."""
    sc = bpy.context.scene
    state = sc.get(STATE_KEY)
    themed = {o for c in all_theme_collections() for o in c.all_objects}
    if state is None:  # first switch away from dark: remember dark
        state = {
            'world': sc.world.name if sc.world else '',
            'view': sc.view_settings.view_transform,
            'look': sc.view_settings.look,
            'exposure': sc.view_settings.exposure,
            'gamma': sc.view_settings.gamma,
            'mats': {o: [s.material.name if s.material else '' for s in bpy.data.objects[o].material_slots] for o in OBJECTS},
            'lights': {o.name: o.hide_render for o in bpy.data.objects if o.type == 'LIGHT' and o not in themed},
        }
    if name == 'dark':
        sc.world = bpy.data.worlds.get(state['world']) or sc.world
        sc.view_settings.view_transform = state['view']
        sc.view_settings.look = state['look']
        sc.view_settings.exposure = state.get('exposure', 0.0)
        sc.view_settings.gamma = state.get('gamma', 1.0)
        for o, mats in state['mats'].items():
            for s, m in zip(bpy.data.objects[o].material_slots, mats):
                s.material = bpy.data.materials.get(m)
        for n, h in state['lights'].items():
            if n in bpy.data.objects:
                bpy.data.objects[n].hide_render = h; bpy.data.objects[n].hide_viewport = h
        for c in all_theme_collections():
            c.hide_render = True; c.hide_viewport = True
        if STATE_KEY in sc:
            del sc[STATE_KEY]
        return
    coll = theme_collection(name)
    if coll is None:
        raise SystemExit('no theme "%s" (themes: %s)' % (name, ', '.join(['dark'] + theme_names())))
    sc[STATE_KEY] = state
    sc.world = bpy.data.worlds.get('Theme ' + title(name)) or sc.world
    # What a bake records: no exposure, no curve, so what Blender shows is what the site will.
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0
    for n in state['lights']:
        if n in bpy.data.objects:
            bpy.data.objects[n].hide_render = True; bpy.data.objects[n].hide_viewport = True
    for c in all_theme_collections():
        on = c == coll
        c.hide_render = not on; c.hide_viewport = not on
    for o in OBJECTS:
        for s, orig in zip(bpy.data.objects[o].material_slots, state['mats'][o]):
            m = theme_material(name, o, orig)
            if m:
                s.material = m


def gpu_if_any():
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
            try:
                prefs.compute_device_type = kind
            except TypeError:
                continue
            prefs.get_devices()
            devs = [d for d in prefs.devices if d.type == kind]
            if devs:
                for d in prefs.devices:
                    d.use = d.type == kind
                return kind
    except Exception:
        pass
    return None


def wind_frames(n):
    arm = bpy.data.objects.get('Hair Armature')
    act = arm.animation_data.action if arm and arm.animation_data else None
    a, b = (act.frame_range if act else (bpy.context.scene.frame_start, bpy.context.scene.frame_end))
    return sorted({int(round(a + (b - a) * i / n)) for i in range(n)})


class Settings:
    """Render and bake settings changed for a bake, put back afterwards."""
    def __init__(self, samples):
        sc = bpy.context.scene
        self.sc = sc
        self.keep = dict(engine=sc.render.engine, samples=sc.cycles.samples, device=sc.cycles.device,
                         margin=sc.render.bake.margin, frame=sc.frame_current)
        sc.render.engine = 'CYCLES'
        self.gpu = gpu_if_any()
        sc.cycles.device = 'GPU' if self.gpu else 'CPU'
        sc.cycles.samples = samples
        sc.render.bake.margin = 0  # coverage must be exact: the rest is filled here

    def restore(self):
        sc, k = self.sc, self.keep
        sc.render.engine = k['engine']; sc.cycles.samples = k['samples']; sc.cycles.device = k['device']
        sc.render.bake.margin = k['margin']
        sc.frame_set(k['frame'])


def bake_pass(ob, kind, size):
    """One bake of ob onto a float image on its 'UVMap'; returns (linear RGB, coverage)."""
    img = bpy.data.images.new('bake %s %s' % (ob.name, kind), size, size, alpha=True, float_buffer=True)
    added = []
    for m in {s.material for s in ob.material_slots if s.material}:
        node = m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = img
        m.node_tree.nodes.active = node
        added.append((m, node))
    ob.data.uv_layers.active = ob.data.uv_layers['UVMap']
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects:
        o.select_set(o == ob)
    bpy.ops.object.bake(type=kind, use_clear=True, target='IMAGE_TEXTURES')
    for m, node in added:
        m.node_tree.nodes.remove(node)
    px = headlib.pixels(img)
    bpy.data.images.remove(img)
    return px[..., :3].copy(), px[..., 3] > 0.5


def save_png(rgb, covered, path, linear=True, grey=False):
    """Save as an 8-bit PNG: linear colour is encoded to sRGB; alpha marks the UV islands."""
    h, w = covered.shape
    out = np.ones((h, w, 4), np.float32)
    out[..., :3] = headlib.srgb_encode(rgb) if linear else np.clip(rgb, 0, 1)
    out[..., 3] = covered
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=True)
    if grey:
        img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(out.ravel())
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class ViewProbe:
    """A sun shining from the site's camera (orthographic, in front: from -Y), its angle the head's look-around, in
    an otherwise black room: what it lights directly is what the camera can see in this frame."""
    def __init__(self, coll, spread_deg):
        import math
        from mathutils import Vector
        sc = bpy.context.scene
        self.sc, self.coll = sc, coll
        self.world = sc.world
        self.black = bpy.data.worlds.new('view probe')
        self.black.use_nodes = True
        bg = next(n for n in self.black.node_tree.nodes if n.type == 'BACKGROUND')
        bg.inputs['Strength'].default_value = 0.0
        ld = bpy.data.lights.new('view probe', 'SUN')
        ld.energy = 1.0; ld.angle = math.radians(spread_deg)
        self.sun = bpy.data.objects.new('view probe', ld)
        self.sun.rotation_euler = Vector((0, -1, 0)).to_track_quat('Z', 'Y').to_euler()
        sc.collection.objects.link(self.sun)
        self.sun.hide_render = True
        b = sc.render.bake
        self.passes = (b.use_pass_direct, b.use_pass_indirect, b.use_pass_color)

    def __enter__(self):
        sc, b = self.sc, self.sc.render.bake
        sc.world = self.black
        self.coll.hide_render = True
        self.sun.hide_render = False
        b.use_pass_direct, b.use_pass_indirect, b.use_pass_color = True, False, False
        return self

    def __exit__(self, *a):
        sc, b = self.sc, self.sc.render.bake
        sc.world = self.world
        self.coll.hide_render = False
        self.sun.hide_render = True
        b.use_pass_direct, b.use_pass_indirect, b.use_pass_color = self.passes

    def remove(self):
        ld = self.sun.data
        bpy.data.objects.remove(self.sun); bpy.data.lights.remove(ld); bpy.data.worlds.remove(self.black)


def bake(name, samples, plain=False, out_dir=None):
    """Bake the theme onto each target's UVs: blender_head/textures/<name>/<Object>.png (see the top).
    plain: just the average of the frames' full bakes, no weighting by what the camera sees and no unshadowed
    fallback (a test: with the buried faces gone, plain shadows may be enough). out_dir: write elsewhere."""
    sc = bpy.context.scene
    out_dir = out_dir or os.path.join(os.path.dirname(bpy.data.filepath), 'textures', name)
    os.makedirs(out_dir, exist_ok=True)
    show(name)
    coll = theme_collection(name)
    between = bool(coll.get('bake_shadows_between_parts', True))
    plain = plain or not coll.get('bake_visibility', True)
    frames = wind_frames(int(coll.get('bake_frames', 8)))
    probe = ViewProbe(coll, float(coll.get('bake_view_spread', 50.0)))
    prefix = 'Theme %s · ' % title(name)
    targets = [o for o in BAKE_SIZE
               if any(sl.material and sl.material.name.startswith(prefix) for sl in bpy.data.objects[o].material_slots)]
    s = Settings(samples)
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    cast = {o.name: o.visible_shadow for o in meshes}
    acc = {}
    try:
        for fi, f in enumerate(frames):
            sc.frame_set(f)
            for obj in targets:
                ob = bpy.data.objects[obj]
                size = BAKE_SIZE[obj]
                for o in meshes:
                    o.visible_shadow = cast[o.name] if (between or o == ob) else False
                if not all((sl.material.get('bake_self_shadow', True) if sl.material else True) for sl in ob.material_slots):
                    ob.visible_shadow = False
                sc.cycles.samples = samples
                col, cov = bake_pass(ob, 'COMBINED', size)
                for o in meshes:  # the camera's view is blocked by everything
                    o.visible_shadow = cast[o.name]
                if plain:
                    w = np.ones(cov.shape, np.float32)
                else:
                    sc.cycles.samples = max(16, samples // 8)
                    with probe:
                        seen, _ = bake_pass(ob, 'DIFFUSE', size)
                    v = seen[..., 0] * cov
                    top = np.percentile(v[cov], 99) if cov.any() else 1.0
                    w = np.clip(v / max(top, 1e-6), 0, 1)
                a = acc.setdefault(obj, dict(wc=np.zeros_like(col), w=np.zeros(cov.shape, np.float32), cov=np.zeros(cov.shape, bool)))
                a['wc'] += col * w[..., None]; a['w'] += w; a['cov'] |= cov
            print('frame %d (%d of %d) baked' % (f, fi + 1, len(frames)), flush=True)
        # What the camera never sees takes the light it would have with nothing shadowing it: if the wind uncovers
        # it, it shows lit like the surfaces around it, not black.
        if not plain:
            sc.frame_set(frames[0])
            sc.cycles.samples = samples
            for o in meshes:
                o.visible_shadow = False
            for obj in targets:
                acc[obj]['open'], _ = bake_pass(bpy.data.objects[obj], 'COMBINED', BAKE_SIZE[obj])
            print('unshadowed fallback baked', flush=True)
    finally:
        for o in meshes:
            o.visible_shadow = cast[o.name]
        s.restore()
        probe.remove()
        show('dark')
    K = 0.1  # how much of the fallback a fully seen texel keeps (a little, so the two never meet at a seam)
    for obj, a in acc.items():
        if plain:
            col = a['wc'] / np.maximum(a['w'], 1e-6)[..., None]
        else:
            col = (a['wc'] + K * a['open']) / (a['w'] + K)[..., None]
        col = headlib.fill_unknown(col, a['cov'])  # the gutters between islands
        path = os.path.join(out_dir, obj + '.png')
        save_png(col, a['cov'], path)
        unseen = a['cov'] & (a['w'] < 0.1)
        print('baked %s %s%s: %d frames, %d samples (%s); %.1f%% of its texels never seen (unshadowed light) -> %s' % (
            name, obj, ' (plain)' if plain else '', len(frames), samples, s.gpu or 'CPU',
            0.0 if plain else 100 * unseen.sum() / max(1, a['cov'].sum()), path))


def rebuild_mask(passes=1, mirror_x=-0.48):
    """Dark mode's face shadow mask, rebuilt from the hand-made design (see the top): carried onto the face's
    vertices (which drops the old texture's island edges), made symmetric (each vertex with its mirror),
    smoothed over the surface, and baked back to the texture."""
    import bmesh
    from mathutils import kdtree
    root = os.path.dirname(bpy.data.filepath)
    path = os.path.join(root, 'textures', 'dark', 'Face_ShadowMask.png')
    legacy = os.path.join(root, 'textures', 'dark', 'Face_ShadowMask_legacy.png')
    if not os.path.exists(legacy):
        os.replace(path, legacy)
    old = headlib.pixels(bpy.data.images.load(legacy, check_existing=False))[..., 0]
    H, W = old.shape
    face = bpy.data.objects['Face']
    me = face.data
    uv = me.uv_layers['UVMap'].data
    # Per vertex: the mask's mean over the vertex's corners.
    val = np.zeros(len(me.vertices)); cnt = np.zeros(len(me.vertices))
    for l in me.loops:
        u = uv[l.index].uv
        val[l.vertex_index] += old[min(H - 1, max(0, int(u.y * H))), min(W - 1, max(0, int(u.x * W)))]
        cnt[l.vertex_index] += 1
    val /= np.maximum(cnt, 1)
    # Symmetric: the mean of each vertex and its mirror across the face's middle (where there is one).
    M = face.matrix_world
    co = [M @ v.co for v in me.vertices]
    kd = kdtree.KDTree(len(co))
    for i, c in enumerate(co):
        kd.insert(c, i)
    kd.balance()
    sym = val.copy()
    for i, c in enumerate(co):
        m = c.copy(); m.x = 2 * mirror_x - c.x
        _, j, d = kd.find(m)
        if d < 0.08:
            sym[i] = (val[i] + val[j]) / 2
    # Smoothed over the surface: each pass averages every vertex with its neighbours.
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    nbrs = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]
    bm.free()
    cur = sym
    for _ in range(passes):
        cur = np.array([(cur[i] + cur[n].sum()) / (1 + len(n)) if n else cur[i] for i, n in enumerate(nbrs)])
    # Back to a texture: the per-vertex values, interpolated across each face, baked onto the face's UVs.
    attr = me.color_attributes.get('shadow_mask') or me.color_attributes.new('shadow_mask', 'FLOAT_COLOR', 'POINT')
    attr.data.foreach_set('color', np.repeat(cur[:, None], 4, 1).astype(np.float32).ravel())
    mat = bpy.data.materials.new('mask bake'); mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    ca = nt.nodes.new('ShaderNodeAttribute'); ca.attribute_name = 'shadow_mask'
    em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(ca.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs[0], out.inputs[0])
    saved = [(sl.link, sl.material) for sl in face.material_slots]
    for sl in face.material_slots:
        sl.link = 'OBJECT'; sl.material = mat
    s = Settings(4)
    try:
        col, cov = bake_pass(face, 'EMIT', 1024)
    finally:
        s.restore()
        for sl, (l, m) in zip(face.material_slots, saved):
            sl.material = None; sl.link = l; sl.material = m
        bpy.data.materials.remove(mat)
        me.color_attributes.remove(me.color_attributes['shadow_mask'])
    mask = headlib.fill_unknown(col[..., :1], cov)[..., 0]
    save_png(np.repeat(mask[..., None], 3, -1), cov, path, linear=False, grey=True)
    print('shadow mask rebuilt: symmetric, %d smoothing passes; mean %.3f (hand-made %.3f) -> %s' % (
        passes, float(mask[cov].mean()), float(old.mean()), path))


if __name__ == '__main__' and '--' in sys.argv:
    args = sys.argv[sys.argv.index('--') + 1:]
    cmd = args[0]
    samples = int(args[args.index('--samples') + 1]) if '--samples' in args else None
    if cmd == 'show':
        show(args[1].lower())
        bpy.ops.wm.save_mainfile()
        print('showing', args[1].lower(), '(saved)')
    elif cmd == 'bake':
        bake(args[1].lower(), samples or 192, plain='--plain' in args,
             out_dir=os.path.abspath(args[args.index('--out') + 1]) if '--out' in args else None)
    elif cmd == 'mask':
        rebuild_mask()
    else:
        raise SystemExit('commands: show NAME, bake NAME, mask')
