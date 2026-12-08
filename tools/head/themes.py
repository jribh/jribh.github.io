"""The head's themes, as authored in blender_head/head_v2.blend.

The dark theme is the file as it is: its own materials (the painted textures in blender_head/textures/dark/),
its lights and world, lit live on the site. Every other theme is a set of plain Blender data, named by
convention, that the site shows exactly as baked (unlit, so it costs less to draw than the dark one):

    collection  "Theme <Name>"              its lights (anything in it shows only in that theme)
    world       "Theme <Name>"              its sky / ambient light
    materials   "Theme <Name> · <Object>"   for Face, Hair, Sweater, Sweater_Black and Eyes

Bake targets are the objects with a theme material and a size: Face, Hair, Sweater (Eyes and Sweater_Black are
plain colours, read from their materials by the export). While one part bakes, the others cast no shadow on it,
unless the theme's collection has the custom property bake_shadows_between_parts = True; and a part whose theme
material has bake_self_shadow = False doesn't shadow itself either (the hair, whose strands cross inside each other).

    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- bake light [--samples 256]
    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- show light   (saves the file so)
    blender -b blender_head/head_v2.blend --python tools/head/themes.py -- show dark

In Blender itself, run the text "Theme switch" (Text Editor, Alt+P) after setting its THEME line.
"""
import bpy, os, sys

OBJECTS = ('Face', 'Hair', 'Sweater', 'Sweater_Black', 'Eyes')
BAKE_SIZE = {'Face': 2048, 'Hair': 2048, 'Sweater': 1024}
STATE_KEY = 'head_theme_state'


def title(name):
    return name[:1].upper() + name[1:].lower()


def theme_collection(name):
    return bpy.data.collections.get('Theme ' + title(name))


def theme_material(name, obj):
    return bpy.data.materials.get('Theme %s · %s' % (title(name), obj))


def theme_names():
    return sorted(c.name[6:].lower() for c in bpy.data.collections if c.name.startswith('Theme '))


def all_theme_collections():
    return [c for c in bpy.data.collections if c.name.startswith('Theme ')]


def lights_in(coll):
    return [o for o in coll.all_objects if o.type == 'LIGHT']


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
        m = theme_material(name, o)
        if m:
            for s in bpy.data.objects[o].material_slots:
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


def bake(name, samples):
    """Bake the theme's full lighting onto each target's UVs: blender_head/textures/<name>/<Object>.png."""
    sc = bpy.context.scene
    out_dir = os.path.join(os.path.dirname(bpy.data.filepath), 'textures', name)
    os.makedirs(out_dir, exist_ok=True)
    keep = dict(engine=sc.render.engine, samples=sc.cycles.samples, device=sc.cycles.device,
                margin=sc.render.bake.margin, margin_type=sc.render.bake.margin_type)
    show(name)
    sc.render.engine = 'CYCLES'
    gpu = gpu_if_any()
    sc.cycles.device = 'GPU' if gpu else 'CPU'
    sc.cycles.samples = samples
    sc.render.bake.margin = 16
    sc.render.bake.margin_type = 'EXTEND'
    # Parts shadowing each other (the hair on the face, the face on the hair's inner sides) leave near-black
    # crevices that read as holes on a pale room: off unless the theme's collection says otherwise.
    coll = theme_collection(name)
    between = bool(coll.get('bake_shadows_between_parts', False))
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    for obj, size in BAKE_SIZE.items():
        ob = bpy.data.objects[obj]
        mat = theme_material(name, obj)
        if mat is None:
            continue
        cast = {o.name: o.visible_shadow for o in meshes}
        if not between:
            for o in meshes:
                if o != ob:
                    o.visible_shadow = False
        # A part that runs through itself (the hair's strands cross inside one another) has surfaces no light can
        # reach, black in a bake and shown when the wind parts the strands: its material can turn self-shadows off.
        if not mat.get('bake_self_shadow', True):
            ob.visible_shadow = False
        img = bpy.data.images.new('Theme %s %s' % (title(name), obj), size, size, alpha=True)
        node = mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = img
        mat.node_tree.nodes.active = node
        ob.data.uv_layers.active = ob.data.uv_layers['UVMap']
        bpy.context.view_layer.objects.active = ob
        for o in bpy.context.view_layer.objects:
            o.select_set(o == ob)
        bpy.ops.object.bake(type='COMBINED', use_clear=True, target='IMAGE_TEXTURES')
        mat.node_tree.nodes.remove(node)
        for o in meshes:
            o.visible_shadow = cast[o.name]
        path = os.path.join(out_dir, obj + '.png')
        img.filepath_raw = path; img.file_format = 'PNG'; img.save()
        bpy.data.images.remove(img)
        print('baked %s %s (%d, %d samples, %s) -> %s' % (name, obj, size, samples, gpu or 'CPU', path))
    show('dark')
    sc.render.engine = keep['engine']; sc.cycles.samples = keep['samples']; sc.cycles.device = keep['device']
    sc.render.bake.margin = keep['margin']; sc.render.bake.margin_type = keep['margin_type']


if __name__ == '__main__' and '--' in sys.argv:
    args = sys.argv[sys.argv.index('--') + 1:]
    cmd, name = args[0], args[1].lower()
    if cmd == 'show':
        show(name)
        bpy.ops.wm.save_mainfile()
        print('showing', name, '(saved)')
    elif cmd == 'bake':
        samples = int(args[args.index('--samples') + 1]) if '--samples' in args else 256
        bake(name, samples)
    else:
        raise SystemExit('commands: show NAME, bake NAME')
