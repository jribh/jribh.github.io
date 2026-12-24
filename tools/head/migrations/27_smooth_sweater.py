"""The sweater as smooth cloth (2026-12-24). It was still the first model's cage of 300 points: its outline ran in straight
pieces, the shoulders' tips were two hard corners, and the strip behind the trim stopped short at a face's edge.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/27_smooth_sweater.py -- [--out X.blend] [--keep 0.3]

- The cage is tidied first: two hidden faces across the inside of the collar go, the lip's eight fine rows become three, and
  the skirt inside the collar, which nothing can see, goes.
- It is subdivided twice (Catmull-Clark). Two lines on each side stay crisp, the trim's: down the collar, along the shoulder
  and down the arm. Everything else is cloth, with a soft fold where the collar meets the shoulders.
- Subdividing draws a shape in. The cage is pushed out first (keep: how much of the way back to the points as they were), so
  the shoulders stay as broad; the rest of the way is what rounds the corners.
- The collar's black lining is the sweater's own inner wall now, from the lip's crown down, so the two meet exactly and nothing is drawn twice.
UVs stay on the cage's (the painted trim ends on its two lines), bone weights are carried over by the subdivision.
Then bake the light theme's sweater again (themes.py bake light) and npm run head:build.
"""
import bpy, bmesh, sys, os
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda k, d: args[args.index(k) + 1] if k in args else d
KEEP = float(opt('--keep', 0.3))
LEVELS = 2
MIRROR_X = -0.48
THROAT = 0.30  # how far the collar's front comes forward (units)
FOLD = 0.42  # how tight the fold round the collar's foot is (an edge's crease, 0..1)
# On the right side (x > MIRROR_X); the left is their mirror image. Points of the cage as migration 26 left it.
TRIM = ([143, 68, 69, 43, 38, 36, 34, 35, 103], [119, 66, 67, 29, 26, 25, 21, 32, 104])
FOOT = [7, 65, 66, 68, 70]
SEAM = FOOT + [72, 74, 16]
CENTRE = [[163, 165, 166, 164, 159, 161, 162, 160], [123, 125, 126, 124, 167, 169, 170, 168]]
WEBS = ({18, 7, *CENTRE[0]}, {16, 17, *CENTRE[1]})

ob = bpy.data.objects['Sweater']; lining = bpy.data.objects['Sweater_Black']
me = ob.data
if len(me.vertices) != 306:
    raise SystemExit('not the cage this was written for (%d vertices)' % len(me.vertices))
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
P = np.array([v.co for v in bm.verts])
Q = P.copy(); Q[:, 0] = 2 * MIRROR_X - Q[:, 0]
twin = np.linalg.norm(P[:, None] - Q[None], axis=2).argmin(0)  # each point's mirror image
name = bm.verts.layers.int.new('cage')
for v in bm.verts:
    v[name] = v.index
both = lambda line: (line, [int(twin[i]) for i in line])

webs = [f for f in bm.faces if {v.index for v in f.verts} in WEBS]
assert len(webs) == 2
bmesh.ops.delete(bm, geom=webs, context='FACES_ONLY')
bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context='EDGES')

# The lip, column by column, from its outer edge over the top to its inner one; the wall inside runs down to WALL's foot.
LIP = CENTRE + [side for col in ([116, 118, 117, 115, 127, 129, 130, 128], [119, 121, 122, 120, 132, 134, 133, 131],
       [143, 145, 146, 144, 135, 137, 138, 136], [148, 150, 149, 147, 140, 142, 141, 139],
       [151, 153, 154, 152, 112, 114, 113, 111], [156, 158, 157, 155, 107, 109, 110, 108]) for side in both(col)]
LIP[1] = [168, 170, 169, 167, 124, 126, 125, 123]
at = {v[name]: v for v in bm.verts}
for c in LIP:  # its top in the middle, a little up: subdivided, the lip is a round hem
    top = (at[c[3]].co + at[c[4]].co) / 2
    at[c[3]].co = top + Vector((0, 0, 0.05))
for row in (1, 2, 4, 5, 6):
    ring = {c[row] for c in LIP}
    es = [e for e in bm.edges if e.verts[0][name] in ring and e.verts[1][name] in ring]
    assert len(es) == len(LIP)
    bmesh.ops.dissolve_edges(bm, edges=es, use_verts=True)
skirt = {j for i in (13, 14, 15, 19, 82, 84, 86, 88, 90, 92, 93, 94, 95, 96, 97, 98) for j in (i, int(twin[i]))}
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v[name] in skirt], context='VERTS')
wall = {c[k] for c in LIP for k in (3, 7)} | {j for i in (17, 18, 81, 83, 85, 87, 89, 91) for j in (i, int(twin[i]))}
for f in bm.faces:
    f.material_index = int(all(v[name] in wall for v in f.verts))
    f.smooth = True

crease = bm.edges.layers.float.get('crease_edge') or bm.edges.layers.float.new('crease_edge')
between = {frozenset((v[name] for v in e.verts)): e for e in bm.edges}
pairs = lambda line: [frozenset(p) for p in zip(line, line[1:])]
for line in TRIM:
    for side in both(line):
        for p in pairs(side):
            between[p][crease] = 1.0
            between[p].smooth = False
for side in both(FOOT):
    for p in pairs(side):
        between[p][crease] = max(between[p][crease], FOLD)
for side in both(SEAM):  # where the collar is sewn on, all the way round: a seam for brush.py, which brushes the two apart
    for p in pairs(side):
        between[p].seam = True

cage = bpy.data.meshes.new('Sweater cage'); bm.to_mesh(cage); bm.free()
for m in me.materials:
    cage.materials.append(m)
cage.materials.append(lining.data.materials[0])
work = bpy.data.objects.new('Sweater work', cage)
bpy.context.scene.collection.objects.link(work)
for g in ob.vertex_groups:
    work.vertex_groups.new(name=g.name)
sub = work.modifiers.new('Subdivision', 'SUBSURF')
sub.subdivision_type = 'CATMULL_CLARK'; sub.levels = sub.render_levels = LEVELS
sub.uv_smooth = 'NONE'; sub.boundary_smooth = 'PRESERVE_CORNERS'; sub.use_limit_surface = True; sub.use_creases = True


def subdivided():
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    return bpy.data.meshes.new_from_object(work.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)


def points(m):
    a = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', a); return a.reshape(-1, 3).astype(float)


# Push the cage out until its points' places on the finished surface are KEEP of the way back to where they were.
n = len(cage.vertices); rest = points(cage)
first = subdivided(); drawn_in = points(first)[:n]; bpy.data.meshes.remove(first)
want = drawn_in + KEEP * (rest - drawn_in); now = rest.copy()
# The old collar came to a point in front, just clear of the throat's; rounded, it cut into it. It comes forward there.
turn = np.degrees(np.arctan2(want[:, 0] - MIRROR_X, -0.4 - want[:, 1])); up = np.clip((want[:, 2] - 6.2) / 1.8, 0, 1)
want[:, 1] -= THROAT * np.exp(-(turn / 24) ** 2) * up * up * (3 - 2 * up)
for _ in range(8):
    m = subdivided(); got = points(m)[:n]; bpy.data.meshes.remove(m)
    now += 0.8 * (want - got)
    cage.vertices.foreach_set('co', now.astype(np.float32).ravel()); cage.update()
fine = subdivided(); got = points(fine)[:n]
print('drawn in by %.2f at most; now %.2f (mean %.3f) from the cage, %.3f from what was asked' % (
    np.linalg.norm(drawn_in - rest, axis=1).max(), np.linalg.norm(got - rest, axis=1).max(), np.linalg.norm(got - rest, axis=1).mean(), np.linalg.norm(got - want, axis=1).max()))

GROUPS = [g.name for g in ob.vertex_groups]


# The outside stays the sweater; the wall inside becomes the lining.
def part(which, target, mats):
    bm = bmesh.new(); bm.from_mesh(fine)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != which], context='FACES')
    for f in bm.faces:
        f.material_index = 0
    for layers, key in ((bm.verts.layers.int, 'cage'), (bm.edges.layers.float, 'crease_edge')):
        if key in layers:
            layers.remove(layers[key])
    new = bpy.data.meshes.new(target.name); bm.to_mesh(new); bm.free()
    for m in mats:
        new.materials.append(m)
    old = target.data; label = old.name
    target.data = new
    bpy.data.meshes.remove(old); new.name = label
    # The bones' names belong to the mesh: a new one has the weights but none of them, and exported without a skin.
    assert not len(target.vertex_groups)
    for g in GROUPS:
        target.vertex_groups.new(name=g)
    assert not new.validate()
    loose = sum(not v.groups for v in new.vertices)
    print('%s: %d points, %d faces, %d crisp edges; %d points without a bone' % (
        target.name, len(new.vertices), len(new.polygons), sum(e.use_edge_sharp for e in new.edges), loose))
    assert not loose
    if target is ob:
        assert sum(e.use_seam for e in new.edges) == 14 * 2 ** LEVELS


part(1, lining, list(lining.data.materials))
part(0, ob, list(me.materials))
bpy.data.objects.remove(work); bpy.data.meshes.remove(cage); bpy.data.meshes.remove(fine)
if __name__ == '__main__':
    out = opt('--out', None)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(out)) if out else bpy.ops.wm.save_mainfile()
    print('saved', bpy.data.filepath)
