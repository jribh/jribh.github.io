"""head_v2.blend: the light theme's bake softens its shadows where the site needs it (2026-12-09). Run once;
edits the file in place.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/10_light_theme_softer_shadows.py

After the plain bake (08), Jribh found the shadows a little too dark, the eye sockets shadowed although the eyes
glow, the neck under the collar black when the head looks up, and dashed dark lines round the brow plates and
along some strands. themes.py reads these from the theme's collection (see its docstring).
"""
import bpy

c = bpy.data.collections['Theme Light']
c['bake_shadow_strength'] = 0.8
c['bake_eye_clear'] = 1.6
c['bake_collar_clear'] = True
c['bake_sliver_texels'] = 1.5
bpy.ops.wm.save_mainfile()
print('light theme: softer shadows; saved', bpy.data.filepath)
