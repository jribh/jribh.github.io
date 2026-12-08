"""head_v2.blend: the light theme (2026-12-08). Run once; edits the file in place. After this, the theme is
ordinary Blender data to edit by hand (see tools/head/themes.py for the conventions).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/03_light_theme.py

A pale, high-key room after the reference the user gave: a soft key from the upper left (warm white),
a cool sky that turns the shadows blue-grey, warm orange rims from behind on both sides (the hair's and
cheeks' edges), peach from low behind on the strands' undersides, a faint warm bounce from below. Matte pale clay for the face and hair, a muted mauve for the
sweater, and eyes that glow white (and light their sockets a little in the bake).
Also adds the text "Theme switch" for flipping themes inside Blender.
"""
import bpy, math
from mathutils import Vector

NAME = 'Light'
coll = bpy.data.collections.get('Theme ' + NAME) or bpy.data.collections.new('Theme ' + NAME)
if coll.name not in bpy.context.scene.collection.children:
    bpy.context.scene.collection.children.link(coll)
for o in list(coll.objects):
    bpy.data.objects.remove(o)

TARGET = Vector((-0.45, -4.0, 17.0))  # the face, roughly


def sun(name, toward_light, colour, strength, angle_deg):
    ld = bpy.data.lights.new(name, 'SUN')
    ld.color = colour; ld.energy = strength; ld.angle = math.radians(angle_deg)
    ob = bpy.data.objects.new(name, ld)
    d = Vector(toward_light).normalized()
    ob.location = TARGET + d * 60
    ob.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()  # a sun shines along its -Z
    coll.objects.link(ob)
    return ob


sun('Light Key', (-1.0, -0.75, 0.95), (1.0, 0.965, 0.92), 2.3, 24)
sun('Light Rim L', (-1.0, 0.45, 0.12), (1.0, 0.48, 0.22), 4.2, 8)
sun('Light Rim R', (1.0, 0.40, 0.05), (1.0, 0.52, 0.26), 3.6, 8)
sun('Light Bounce', (0.1, -1.0, -0.7), (1.0, 0.86, 0.76), 0.35, 40)
sun('Light Under', (0.2, 0.5, -0.85), (1.0, 0.55, 0.30), 1.8, 20)  # peach on the strands' undersides

world = bpy.data.worlds.get('Theme ' + NAME) or bpy.data.worlds.new('Theme ' + NAME)
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.52, 0.62, 0.92, 1)
bg.inputs['Strength'].default_value = 0.5
world.use_fake_user = True


def principled(name, colour, rough, spec=0.25, emission=None, strength=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    p = nt.nodes.new('ShaderNodeBsdfPrincipled')
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(p.outputs[0], out.inputs[0])
    p.inputs['Base Color'].default_value = (*colour, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Specular IOR Level'].default_value = spec
    if emission:
        p.inputs['Emission Color'].default_value = (*emission, 1)
        p.inputs['Emission Strength'].default_value = strength
    m.use_fake_user = True
    return m


principled('Theme Light · Face', (0.66, 0.64, 0.64), 0.6, 0.3)
principled('Theme Light · Hair', (0.62, 0.58, 0.53), 0.55, 0.3)['bake_self_shadow'] = False  # strands cross inside each other
principled('Theme Light · Sweater', (0.26, 0.20, 0.23), 0.85, 0.15)
principled('Theme Light · Sweater_Black', (0.10, 0.10, 0.13), 0.9, 0.1)
principled('Theme Light · Eyes', (1.0, 1.0, 1.0), 0.5, 0.0, emission=(1.0, 0.97, 0.92), strength=4.0)

coll['bake_shadows_between_parts'] = False  # no near-black crevices between hair and head
coll.hide_render = True
coll.hide_viewport = True

text = bpy.data.texts.get('Theme switch') or bpy.data.texts.new('Theme switch')
text.from_string('''# Flip the head between its themes: set THEME, then Text > Run Script (Alt+P).
# "dark" is the file's own look; other themes are the "Theme <Name>" collection, world and materials.
# Rebuild the site's model and textures after edits: npm run head:build (bakes need tools/head/themes.py bake).
THEME = "light"

import bpy, os, sys, importlib.util
path = os.path.join(os.path.dirname(bpy.data.filepath), "..", "tools", "head", "themes.py")
spec = importlib.util.spec_from_file_location("head_themes", path)
themes = importlib.util.module_from_spec(spec); spec.loader.exec_module(themes)
themes.show(THEME)
''')
bpy.ops.wm.save_mainfile()
print('light theme added; saved', bpy.data.filepath)
