"""head_v2.blend: rounded edges on the face, in the lighting (2026-12-09).

    blender -b blender_head/head_v2.blend --python tools/head/migrations/13_face_bevel.py -- [--radius R]

Sets Face_material's bevel_radius (0.12 by default) and runs themes.py's bevel step: a Bevel node on the light theme's
face material, and dark mode's face normal map baked from the same node (textures/dark/Face_Normal.png), wired into
Face_material so the export ships it. Hair is left as it is for now. Saves in place.
Light mode must be rebaked afterwards (themes.py bake light).
"""
import bpy, sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import themes

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
r = float(argv[argv.index('--radius') + 1]) if '--radius' in argv else 0.12
bpy.data.materials['Face_material']['bevel_radius'] = r
themes.bake_bevel()
bpy.ops.wm.save_mainfile()
print('saved', bpy.data.filepath)
