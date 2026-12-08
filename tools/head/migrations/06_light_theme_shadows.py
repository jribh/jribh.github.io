"""head_v2.blend: the light theme, round 2 (2026-12-08). Run once; edits the file in place.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/06_light_theme_shadows.py

- Shadows and occlusion back, everywhere: 03 had turned off the hair's shadows on itself and parts' shadows on
  each other, which removed the black where strands are buried in each other but also every contact shadow, so
  the hair glowed where it lies against the head. The bake now handles burial itself (tools/head/themes.py:
  several Wind frames, weighted by what the camera can see), so the theme keeps real shadows.
- The eyes' cups get a material of their own ("Theme Light · Eye outer", matte like the face): with the eyes' white
  glow on them, their edges showed as white slivers at the eyes' outer corners.
"""
import bpy

coll = bpy.data.collections['Theme Light']
coll['bake_shadows_between_parts'] = True
coll['bake_frames'] = 8
coll['bake_view_spread'] = 50.0
hair = bpy.data.materials['Theme Light · Hair']
if 'bake_self_shadow' in hair:
    del hair['bake_self_shadow']

face = bpy.data.materials['Theme Light · Face']
m = bpy.data.materials.get('Theme Light · Eye outer') or face.copy()
m.name = 'Theme Light · Eye outer'
m.use_fake_user = True
bpy.ops.wm.save_mainfile()
print('light theme: shadows back, eye cups their own material; saved', bpy.data.filepath)
