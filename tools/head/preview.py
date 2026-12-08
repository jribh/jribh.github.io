"""Render the head's expression poses (the Expr_* actions) close up, lit by the scene's own lights.
Never saves the .blend.

    blender -b blender_head/head_v2.blend --python tools/head/preview.py -- OUT_DIR [Expr_Smile ...] [--samples N] [--size PX]

Writes OUT_DIR/<pose>_<view>.png for the rest pose ("Rest") and each expression at full strength.
"""
import bpy, sys, os, math
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0])
opts = argv[1:]
samples = int(opts[opts.index('--samples') + 1]) if '--samples' in opts else 32
size = int(opts[opts.index('--size') + 1]) if '--size' in opts else 640
names = [a for a in opts if a.startswith('Expr_')] or sorted(a.name for a in bpy.data.actions if a.name.startswith('Expr_'))
os.makedirs(OUT, exist_ok=True)

sc = bpy.context.scene
try:
    sc.render.image_settings.media_type = 'IMAGE'
except Exception:
    pass
sc.render.image_settings.file_format = 'PNG'
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = samples
sc.cycles.use_denoising = True
sc.render.resolution_x = sc.render.resolution_y = size
sc.render.resolution_percentage = 100

arm = bpy.data.objects['Face Armature']
ad = arm.animation_data or arm.animation_data_create()
for t in ad.nla_tracks:
    t.mute = True

# Frame the face: centre between chin and brows, a little below the eyes.
center = Vector((-0.45, 0.0, 17.2))


def cam(name, yaw, scale):
    cd = bpy.data.cameras.new(name)
    cd.type = 'ORTHO'; cd.ortho_scale = scale; cd.clip_end = 1000
    c = bpy.data.objects.new(name, cd)
    sc.collection.objects.link(c)
    th = math.radians(yaw)
    d = Vector((-math.sin(th), math.cos(th), 0))
    c.location = center - d * 200
    c.rotation_euler = (math.radians(90), 0, th)
    return c


views = {'front': cam('pv_front', 0, 13.5), 'q34': cam('pv_q34', -32, 13.5)}


def reset_pose():
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)


def shoot(tag):
    for k, c in views.items():
        sc.camera = c
        sc.render.filepath = os.path.join(OUT, '%s_%s.png' % (tag, k))
        bpy.ops.render.render(write_still=True)
        print('wrote', sc.render.filepath)


ad.action = None
reset_pose()
sc.frame_set(1)
shoot('Rest')
for n in names:
    act = bpy.data.actions[n]
    ad.action = None
    reset_pose()  # an action leaves the bones it doesn't key where they were
    ad.action = act
    sc.frame_set(int(act.frame_range[1]))
    shoot(n)
ad.action = None
