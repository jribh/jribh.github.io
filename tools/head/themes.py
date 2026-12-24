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
- Softer than physics, where the site needs it (each a property of the theme's collection; off by default). Each
  takes some or all of an "open" bake: the same light with nothing shadowing anything (for the face, without the
  sweater either).
  - bake_shadow_strength (1): how much of the shadow and occlusion stays; 0.8 lightens every shadow by a fifth.
  - bake_eye_clear (0): a radius round each eye. Within it the face takes the open bake, fading out from half the
    radius: the eyes glow, so the lids and sockets around them shouldn't sit in shadow.
  - bake_collar_clear (False): the neck where the collar hides it at rest takes the open bake (sweater out of the
    way). The head looks up on the site and shows it; baked in place it was black.
  - bake_sliver_texels (0): faces narrower than this many texels of the texture the site ships (strips where two
    parts meet at a crease: the brow plates' sides, steps along a strand) get too few texels to bake cleanly and
    showed as dashed dark lines. Their texels are filled from the faces around them instead.
- Opt-outs, if a theme wants them: the collection's bake_shadows_between_parts = False stops parts shadowing each
  other; a theme material's bake_self_shadow = False stops its part shadowing itself.
- The mouth's cavity (headlib.MOUTH_PATCH): enclosed behind the lips, it bakes near black, which shows as a hole
  when the lips part on a pale head. After the bake it is painted the collection's bake_mouth_colour, a shade
  darker than the theme's deepest shadows (lighter toward the corners). `mouth` repaints it without a rebake.
- The skin under the brow plates: overhung, it bakes near black, and a frown slides the plates off some of it. Faces
  there that no view of the resting head meets are painted from the ones around them. `covered` does it without a
  rebake, in the dark theme's painted texture too.
Eyes and Sweater_Black also give the site plain colours (the export reads them from the theme's materials).

Rounded edges on the face, in the lighting (`bevel`; not applied at present): Face_material's bevel_radius (0.12 by
default). Light themes get a Bevel node on their face material's normal, so their bake carries it; dark mode gets it
baked into a normal map (blender_head/textures/dark/Face_Normal.png), which ships in the GLB as the face's normal
map. It was shipped on 2026-12-09 and taken out the same day (`unbevel`, migrations/14): at the concave creases the
bent normals baked as dark outlines, worst in light mode, and the rounding was uneven from edge to edge.

Dark mode's shadow mask (blender_head/textures/dark/Face_ShadowMask.png, which darkens and dulls the face where
the live lights would otherwise shine into places they can't reach) is the hand-made design (kept as
Face_ShadowMask_legacy.png), rebuilt so it has no hard edges: carried onto the face's vertices, made symmetric,
smoothed over the surface and baked back. (A mask baked purely from occlusion was tried: the design isn't
occlusion, and it lost the temples and the crease accents.)

    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- bake light [--samples 192] [--plain] [--out DIR]
    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- mouth light [#rrggbb]   (sets it, saves)
    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- covered light|dark
    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- mask
    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- bevel | unbevel   (saves the file)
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


def erode(m, r):
    for _ in range(r):
        p = np.pad(m, 1, constant_values=False)
        m = p[1:-1, 1:-1] & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return m


def dilate(m, r):
    for _ in range(r):
        p = np.pad(m, 1, constant_values=False)
        m = p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    return m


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


def bake_corners(ob, values, size):
    """Bake per-corner RGB values (an array of len(loops) x 3) onto ob's UVs, unlit and uninterpolated across
    faces: returns (RGB, coverage)."""
    me = ob.data
    attr = me.color_attributes.new('bake values', 'FLOAT_COLOR', 'CORNER')
    rgba = np.ones((len(me.loops), 4), np.float32); rgba[:, :3] = values
    attr.data.foreach_set('color', rgba.ravel())
    mat = bpy.data.materials.new('values bake'); mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    ca = nt.nodes.new('ShaderNodeAttribute'); ca.attribute_name = 'bake values'
    em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(ca.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs[0], out.inputs[0])
    saved = [(sl.link, sl.material) for sl in ob.material_slots]
    for sl in ob.material_slots:
        sl.link = 'OBJECT'; sl.material = mat
    samples = bpy.context.scene.cycles.samples
    bpy.context.scene.cycles.samples = 1
    try:
        return bake_pass(ob, 'EMIT', size)
    finally:
        bpy.context.scene.cycles.samples = samples
        for sl, (l, m) in zip(ob.material_slots, saved):
            sl.material = None; sl.link = l; sl.material = m
        bpy.data.materials.remove(mat)
        me.color_attributes.remove(me.color_attributes['bake values'])


def clearing(ob, coll):
    """Per corner of ob, at the current pose: (open, sliver). open, 0..1: how much of the open bake the surface
    takes (round the eyes, under the collar); sliver: 1 on faces too narrow to bake (see the top)."""
    import bmesh, math
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    me = ob.data
    n = len(me.loops)
    corner_vert = np.empty(n, np.int64); me.loops.foreach_get('vertex_index', corner_vert)
    open_v = np.zeros(len(me.vertices))
    dg = bpy.context.evaluated_depsgraph_get()

    def posed(o):
        ev = o.evaluated_get(dg); m = ev.to_mesh()
        co = [o.matrix_world @ v.co for v in m.vertices]; polys = [list(p.vertices) for p in m.polygons]
        ev.to_mesh_clear()
        return co, polys

    co, _ = posed(ob)
    radius = float(coll.get('bake_eye_clear', 0.0))
    if ob.name == 'Face' and radius > 0 and 'Eyes' in bpy.data.objects:
        eyes, _ = posed(bpy.data.objects['Eyes'])
        mid = sum((c.x for c in eyes), 0.0) / len(eyes)  # the eyes sit either side of the face's middle
        for side in (True, False):
            pts = [c for c in eyes if (c.x > mid) == side]
            centre = sum(pts, Vector()) / len(pts)
            d = np.array([(c - centre).length for c in co])
            open_v = np.maximum(open_v, 1 - smoothstep(0.5 * radius, radius, d))
    if ob.name == 'Face' and coll.get('bake_collar_clear', False):
        # Hidden behind the collar: every view from the front (the head's look-around) meets the sweater first.
        names = [o for o in ('Face', 'Hair', 'Eyes', 'Sweater', 'Sweater_Black') if o in bpy.data.objects]
        V, P, owner = [], [], []
        for o in names:
            c, ps = posed(bpy.data.objects[o])
            off = len(V); V += c; P += [[off + i for i in p] for p in ps]; owner += [o] * len(ps)
        tree = BVHTree.FromPolygons(V, P)
        dirs = []
        for yaw in (-30, 0, 30):
            for pitch in (-15, 0, 15):
                y, p = math.radians(yaw), math.radians(pitch)
                dirs.append(Vector((math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p))))
        hidden = np.zeros(len(co))
        for i, c in enumerate(co):
            hits = [tree.ray_cast(c + d * 0.01, d) for d in dirs]
            if all(h[0] is not None and owner[h[2]].startswith('Sweater') for h in hits):
                hidden[i] = 1
        # Softened over the surface, so the change from shadowed to open has no edge.
        bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
        nbrs = [[e.other_vert(v).index for e in v.link_edges] for v in bm.verts]
        bm.free()
        for _ in range(3):
            hidden = np.array([(hidden[i] + hidden[nb].sum()) / (1 + len(nb)) if nb else hidden[i] for i, nb in enumerate(nbrs)])
        open_v = np.maximum(open_v, np.clip(hidden * 1.5, 0, 1))
    out = np.zeros((n, 3), np.float32)
    out[:, 0] = open_v[corner_vert]
    texels = float(coll.get('bake_sliver_texels', 0.0))
    if texels > 0:
        size = headlib.SITE_SIZE.get(ob.name, BAKE_SIZE[ob.name])
        uv = np.empty(n * 2, np.float32); me.uv_layers['UVMap'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2) * size
        for p in me.polygons:
            ls = list(p.loop_indices); u = uv[ls]
            area = 0.5 * abs(np.dot(u[:, 0], np.roll(u[:, 1], -1)) - np.dot(u[:, 1], np.roll(u[:, 0], -1)))
            longest = np.linalg.norm(u - np.roll(u, -1, 0), axis=1).max()
            if 2 * area / max(longest, 1e-9) < texels:  # the face's width across its longest side
                out[ls, 1] = 1
    return out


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
    strength = float(coll.get('bake_shadow_strength', 1.0))
    soften = strength < 1 or coll.get('bake_eye_clear', 0) or coll.get('bake_collar_clear', False) or coll.get('bake_sliver_texels', 0)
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
        # The open bake: the same light with nothing shadowing anything (the face without the sweater too). What the
        # camera never sees takes it (not plain): if the wind uncovers it, it shows lit like the surfaces around
        # it, not black. And it softens the shadows where the theme asks (see the top).
        if not plain or soften:
            sc.frame_set(frames[0])
            sc.cycles.samples = samples
            for o in meshes:
                o.visible_shadow = False
            for obj in targets:
                ob = bpy.data.objects[obj]
                aside = [o for o in meshes if obj == 'Face' and o.name.startswith('Sweater') and not o.hide_render]
                for o in aside:
                    o.hide_render = True
                try:
                    acc[obj]['open'], _ = bake_pass(ob, 'COMBINED', BAKE_SIZE[obj])
                finally:
                    for o in aside:
                        o.hide_render = False
                if soften and obj in ('Face', 'Hair'):
                    acc[obj]['clear'], _ = bake_corners(ob, clearing(ob, coll), BAKE_SIZE[obj])
            print('open bake done', flush=True)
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
        known = a['cov']
        if soften:
            col = a['open'] + strength * (col - a['open'])
            if 'clear' in a:
                m = a['clear'][..., :1]
                col = col * (1 - m) + a['open'] * m
                # Slivers: filled from the faces around them. Only where they are thin in the texture too: a fan of
                # thin faces (round the nostrils) together covers a solid patch, which keeps its own bake.
                thin = a['clear'][..., 1] > 0.5
                r = int(np.ceil(float(coll.get('bake_sliver_texels', 0)) * BAKE_SIZE[obj] / headlib.SITE_SIZE.get(obj, BAKE_SIZE[obj]) / 2))
                known = known & ~(thin & ~dilate(erode(thin, r), r))
        col, edge = headlib.grow(col, known, 2)  # each island's own colour carried past its edge
        col = headlib.fill_unknown(col, edge)  # the gutters between islands (and the slivers)
        path = os.path.join(out_dir, obj + '.png')
        save_png(col, a['cov'] | (edge & ~known), path)
        if obj == 'Face':
            paint_mouth(name, path)
            paint_covered(name, path)
        if obj == 'Sweater':
            paint_chamfer(name, path)
        unseen = a['cov'] & (a['w'] < 0.1)
        print('baked %s %s%s: %d frames, %d samples (%s); %.1f%% of its texels never seen (unshadowed light) -> %s' % (
            name, obj, ' (plain)' if plain else '', len(frames), samples, s.gpu or 'CPU',
            0.0 if plain else 100 * unseen.sum() / max(1, a['cov'].sum()), path))


def paint_mouth(name, path=None, colour=None):
    """The mouth's cavity (headlib.MOUTH_PATCH) in a theme's face texture. Enclosed, it bakes near black, a hole in a
    pale head: it takes the theme collection's bake_mouth_colour instead (set it with colour, which saves the file)."""
    coll = theme_collection(name)
    if colour:
        coll['bake_mouth_colour'] = colour
        bpy.ops.wm.save_mainfile()
    colour = coll.get('bake_mouth_colour')
    if not colour:
        print('theme %s has no bake_mouth_colour: its mouth is left as baked' % name)
        return
    path = path or os.path.join(os.path.dirname(bpy.data.filepath), 'textures', name, 'Face.png')
    n = headlib.paint_mouth(path, colour)
    print('mouth %s: %d texels in %s -> %s' % (name, n, colour, path))


def paint_chamfer(name, path=None):
    """The chamfer round the collar's lip (migrations/29) in a theme's sweater texture. It bakes in nearly the wall's own
    shade, so the lip looked soft: it goes a little toward CHAMFER, by the theme collection's bake_chamfer_light, half as
    far at the front. Painted over the bake, so run it once per bake."""
    CHAMFER, FRONT = (1.0, 0.886, 0.831), 3.5  # its colour as shown; x from the middle where it is whole
    share = float(theme_collection(name).get('bake_chamfer_light', 0))
    if not share:
        return
    path = path or os.path.join(os.path.dirname(bpy.data.filepath), 'textures', name, 'Sweater.png')
    me = bpy.data.objects['Sweater'].data; layer = me.uv_layers['UVMap'].data
    faces = [p for p in me.polygons if 0.45 < p.normal.z < 0.8 and p.area < 0.2 and len(p.vertices) == 4 and
             min(me.vertices[i].co.z for i in p.vertices) > 8.2]
    img = bpy.data.images.load(path, check_existing=False)
    try:
        img.colorspace_settings.name = 'sRGB'
        w, h = img.size; px = headlib.pixels(img).copy(); much = np.zeros((h, w), np.float32)
        s, t = np.meshgrid(np.linspace(0, 1, 60), np.linspace(0, 1, 60))
        for p in faces:
            a, b, c, d = (np.array(layer[i].uv) for i in p.loop_indices)
            q = (a * (1 - s[..., None]) + b * s[..., None]) * (1 - t[..., None]) + (d * (1 - s[..., None]) + c * s[..., None]) * t[..., None]
            side = min(abs(p.center.x + 0.48) / FRONT, 1.0)
            much[(q[..., 1] * h).astype(int), (q[..., 0] * w).astype(int)] = share * (0.5 + 0.5 * side * side * (3 - 2 * side))
        px[..., :3] += (np.array(CHAMFER) - px[..., :3]) * much[..., None]
        img.pixels.foreach_set(px.astype(np.float32).ravel()); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
        print('chamfer %s: %d faces, %d texels -> %s' % (name, len(faces), (much > 0).sum(), path))
    finally:
        bpy.data.images.remove(img)


def paint_covered(name, path=None):
    """The skin under the brow plates' edges, in a theme's face texture (see the top): painted from what is around it."""
    import math
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    ob = bpy.data.objects['Face']; me = ob.data; me.calc_loop_triangles()
    co = [ob.matrix_world @ v.co for v in me.vertices]; tris = [tuple(t.vertices) for t in me.loop_triangles]
    tree = BVHTree.FromPolygons(co, tris)
    views = [Vector((math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p)))
             for y in map(math.radians, (-25, -12, 0, 12, 25)) for p in map(math.radians, (-12, 0, 12))]
    spots = ((.34, .33, .33), (.8, .1, .1), (.1, .8, .1), (.1, .1, .8), (.45, .45, .1), (.1, .45, .45), (.45, .1, .45))
    layer = me.uv_layers['UVMap'].data
    seen, covered = [], []
    for t, vs in zip(me.loop_triangles, tris):
        a, b, c = (co[v] for v in vs); m = (a + b + c) / 3
        uv = [layer[l].uv for l in t.loops]
        if not (abs(m.x + 0.476) < 4.5 and 21.2 < m.z < 23.9 and max(a.y, b.y, c.y) < -8.3):
            seen.append(uv); continue
        n = (b - a).cross(c - a).normalized()
        met = any(d.dot(n) > 0.02 and tree.ray_cast(p + d * 0.004, d)[0] is None
                  for p in (a * s[0] + b * s[1] + c * s[2] for s in spots) for d in views)
        (seen if met else covered).append(uv)
    path = path or os.path.join(os.path.dirname(bpy.data.filepath), 'textures', name, 'Face.png')
    img = bpy.data.images.load(path, check_existing=False)
    try:
        w, h = img.size
        px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)

        def fill(uvs, reach):
            out = np.zeros((h, w), bool)
            for uv in uvs:
                p = np.array([(q.x * w - 0.5, q.y * h - 0.5) for q in uv])
                lo = np.maximum(np.floor(p.min(0) - 1).astype(int), 0); hi = np.ceil(p.max(0) + 2).astype(int)
                x, y = np.meshgrid(np.arange(lo[0], min(hi[0], w)), np.arange(lo[1], min(hi[1], h)))
                turn = np.cross(p[1] - p[0], p[2] - p[0]); ok = np.ones(x.shape, bool)
                if abs(turn) < 1e-9: continue
                for k in range(3):
                    e = p[(k + 1) % 3] - p[k]
                    ok &= (e[0] * (y - p[k][1]) - e[1] * (x - p[k][0])) * np.sign(turn) >= -reach * np.linalg.norm(e)
                out[lo[1]:lo[1] + x.shape[0], lo[0]:lo[0] + x.shape[1]] |= ok
            return out
        hide = fill(covered, 1.0) & ~fill(seen, 0.0)
        known = (px[..., 3] > 0.5) & ~hide
        before = px[hide][:, :3].mean()
        col, edge = headlib.grow(px[..., :3], known, 2)
        px[hide, :3] = np.clip(headlib.fill_unknown(col, edge)[hide], 0, 1)
        img.pixels.foreach_set(px.ravel()); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
        print('covered %s: %d faces, %d texels, %.2f -> %.2f -> %s' % (name, len(covered), hide.sum(), before, px[hide][:, :3].mean(), path))
    finally:
        bpy.data.images.remove(img)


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


BEVEL_NODE = 'Site bevel'


def bevel_node(nt, radius, samples=16):
    """The Bevel node feeding a material's Principled BSDF normal (made on first use)."""
    n = nt.nodes.get(BEVEL_NODE)
    if n is None:
        n = nt.nodes.new('ShaderNodeBevel'); n.name = n.label = BEVEL_NODE
    n.inputs['Radius'].default_value = radius
    n.samples = samples
    return n


def bake_bevel():
    """The face's rounded edges (see the top). Light themes: a Bevel node on their face material's normal, so the
    bake carries it. Dark mode: the same rounding baked into a tangent-space normal map (Face_Normal.png), which the
    face material reads through a Normal Map node, and the site as the face's normalMap."""
    face = bpy.data.objects['Face']
    mat = bpy.data.materials['Face_material']
    r = float(mat.get('bevel_radius', 0.12))
    sc = bpy.context.scene
    # Bake: a diffuse surface whose normal is the Bevel node's.
    tmp = bpy.data.materials.new('bevel bake'); tmp.use_nodes = True
    nt = tmp.node_tree; nt.nodes.clear()
    bv = bevel_node(nt, r, 32)
    df = nt.nodes.new('ShaderNodeBsdfDiffuse'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(bv.outputs['Normal'], df.inputs['Normal']); nt.links.new(df.outputs[0], out.inputs[0])
    saved = [(sl.link, sl.material) for sl in face.material_slots]
    for sl in face.material_slots:
        sl.link = 'OBJECT'; sl.material = tmp
    keep_space = sc.render.bake.normal_space
    sc.render.bake.normal_space = 'TANGENT'
    s = Settings(64)
    try:
        col, cov = bake_pass(face, 'NORMAL', BAKE_SIZE['Face'])
    finally:
        s.restore()
        sc.render.bake.normal_space = keep_space
        for sl, (l, m) in zip(face.material_slots, saved):
            sl.material = None; sl.link = l; sl.material = m
        bpy.data.materials.remove(tmp)
    root = os.path.dirname(bpy.data.filepath)
    path = os.path.join(root, 'textures', 'dark', 'Face_Normal.png')
    save_png(col, cov, path, linear=False)
    # Dark: the map through a Normal Map node.
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED' and n.outputs[0].is_linked)
    tex = nt.nodes.get('Face_Normal') or nt.nodes.new('ShaderNodeTexImage')
    tex.name = tex.label = 'Face_Normal'
    img = bpy.data.images.get('Face_Normal') or bpy.data.images.load(path, check_existing=False)
    img.name = 'Face_Normal'; img.filepath = bpy.path.relpath(path); img.colorspace_settings.name = 'Non-Color'; img.reload()
    tex.image = img
    nm = nt.nodes.get('Face normal map') or nt.nodes.new('ShaderNodeNormalMap')
    nm.name = nm.label = 'Face normal map'; nm.space = 'TANGENT'; nm.uv_map = 'UVMap'
    nt.links.new(tex.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    # Light themes: the Bevel node itself.
    for name in theme_names():
        m = bpy.data.materials.get('Theme %s · Face' % title(name))
        if m is None:
            continue
        b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        m.node_tree.links.new(bevel_node(m.node_tree, r).outputs['Normal'], b.inputs['Normal'])
    flat = np.abs(col[cov] - np.array([0.5, 0.5, 1.0])).max(-1) < 0.02
    print('face bevel (radius %g): %.1f%% of the face rounded -> %s' % (r, 100 * (1 - flat.mean()), path))


def remove_bevel():
    """Undoes bake_bevel: the Bevel nodes, the face's normal map (its nodes, image and file) and bevel_radius."""
    mat = bpy.data.materials['Face_material']
    for name in ('Face_Normal', 'Face normal map'):
        n = mat.node_tree.nodes.get(name)
        if n is not None:
            mat.node_tree.nodes.remove(n)
    img = bpy.data.images.get('Face_Normal')
    if img is not None:
        bpy.data.images.remove(img)
    if 'bevel_radius' in mat:
        del mat['bevel_radius']
    for m in bpy.data.materials:
        n = m.node_tree.nodes.get(BEVEL_NODE) if m.use_nodes and m.node_tree else None
        if n is not None:
            m.node_tree.nodes.remove(n)
    path = os.path.join(os.path.dirname(bpy.data.filepath), 'textures', 'dark', 'Face_Normal.png')
    if os.path.exists(path):
        os.remove(path)
    print('face bevel removed')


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
    elif cmd == 'mouth':
        paint_mouth(args[1].lower(), colour=args[2] if len(args) > 2 and args[2].startswith('#') else None)
    elif cmd == 'covered':
        paint_covered(args[1].lower())
    elif cmd == 'mask':
        rebuild_mask()
    elif cmd == 'bevel':
        bake_bevel()
        bpy.ops.wm.save_mainfile()
    elif cmd == 'unbevel':
        remove_bevel()
        bpy.ops.wm.save_mainfile()
    else:
        raise SystemExit('commands: show NAME, bake NAME, mouth NAME [#rrggbb], covered NAME, mask, bevel, unbevel')
