"""head_v2.blend: the light theme bakes plain shadows (2026-12-08). Run once; edits the file in place.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/08_light_theme_plain_bake.py

With the faces that could never be seen removed (07), the camera-visibility weighting and the unshadowed fallback
(themes.py, 06) did more harm than good: warm streaks where strands meet and glowing undersides above the forehead.
The light theme now averages the Wind frames' full bakes (themes.py: bake_visibility = False).
"""
import bpy

bpy.data.collections['Theme Light']['bake_visibility'] = False
bpy.ops.wm.save_mainfile()
print('light theme: plain bake; saved', bpy.data.filepath)
