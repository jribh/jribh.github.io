"""head_v2.blend: weights after the bevel (2026-12-08). Run once; edits the file in place.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/05_clean_weights.py

04's bevel interpolated vertex weights onto the chamfers' new vertices, and a few came out a hair below zero
(-1e-4 at worst), which the glTF exporter reports as an invalid mesh. Negative weights go to zero and every
vertex's bone weights are normalized again (at most 4, as before).
"""
import bpy

for name in ('Face', 'Hair'):
    ob = bpy.data.objects[name]
    arm = next(m.object for m in ob.modifiers if m.type == 'ARMATURE' and m.object)
    bones = {b.name for b in arm.data.bones}
    names = {g.index: g.name for g in ob.vertex_groups}
    fixed = 0
    for v in ob.data.vertices:
        ws = [(g.group, g.weight) for g in v.groups if names[g.group] in bones]
        if not any(w < 0 for _, w in ws):
            continue
        fixed += 1
        pos = [(gi, w) for gi, w in ws if w > 0]
        for gi, w in ws:
            if w <= 0:
                ob.vertex_groups[gi].remove([v.index])
        pos.sort(key=lambda x: -x[1])
        keep = pos[:4]; s = sum(w for _, w in keep) or 1
        for gi, _ in pos[4:]:
            ob.vertex_groups[gi].remove([v.index])
        for gi, w in keep:
            ob.vertex_groups[gi].add([v.index], w / s, 'REPLACE')
    print('%s: %d vertices had negative weights; cleaned' % (name, fixed))
bpy.ops.wm.save_mainfile()
print('saved', bpy.data.filepath)
