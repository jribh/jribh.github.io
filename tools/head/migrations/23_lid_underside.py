"""Dark mode: the upper lids' undersides in shadow (2026-12-14). Run once; edits the texture masters in place.

    blender -b blender_head/head_v2.blend --python tools/head/migrations/23_lid_underside.py

The upper lid's thickness, the band of faces between the eye opening's rim and the lid's front, faces down and
forward. The scene doesn't shadow it (the lid over the glowing eye, the brow over the lid), so the red key lights
from below lit it as a bright red-orange band along the top of each eye, and more of it as the lid comes down (a
squint, a blink). A real lid's edge is dark there.

Painted, as the mouth's cavity was: dark mode's shadow mask (textures/dark/Face_ShadowMask.png, which darkens the
face, takes away its metal and dulls it, main.js) rises to MASK over the band, and the face's colour
(textures/dark/Face.png) darkens by ALBEDO, so the reflections fade with it at the mask's lower resolution. The band
is found from the rig: the faces on the upper rim and the lid's thickness row (the vertices fully on the upper lid's
bones above the rim), and the row above. Its darkness goes by height above the rim, full up to FADE[0] and none past
FADE[1]: a strip along the rim with an even top edge. (Interpolating a value from the vertices followed the triangles: the
closed lid showed a toothed edge.) The light theme's bake keeps its own shadows there.
"""
import bpy, bmesh, sys, os, math
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
arg = lambda k, d: float(argv[argv.index(k) + 1]) if k in argv else d
MASK = arg('--mask', 0.85)
ALBEDO = arg('--albedo', 0.55)
ROW_HEIGHT = 0.25  # the thickness row lies within this height (world units) above the rim; the plate above it
# Height above the rim: full darkness up to FADE[0], none past FADE[1]: a strip of even height inside the lid's
# thickness band, whose top edge (the thickness row, 0.06-0.19 above the rim) zigzags. The closed lid turns the band
# to face the camera, and darkness reaching that edge (0.12-0.2, 0.16-0.3 were tried) outlined it as dark teeth.
FADE = (arg('--fade0', 0.05), arg('--fade1', 0.11))

ROOT = os.path.dirname(bpy.data.filepath)
DARK = os.path.join(ROOT, 'textures', 'dark')

arm = bpy.data.objects['Face Armature']
face = bpy.data.objects['Face']
me = face.data
M = face.matrix_world
gname = {g.index: g.name for g in face.vertex_groups}
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
pos = lambda i: M @ bm.verts[i].co


def openings():
    seen, out = set(), []
    for e in bm.edges:
        if not e.is_boundary or e in seen:
            continue
        comp, stack = [], [e]; seen.add(e)
        while stack:
            x = stack.pop(); comp.append(x)
            for v in x.verts:
                for e2 in v.link_edges:
                    if e2.is_boundary and e2 not in seen:
                        seen.add(e2); stack.append(e2)
        vs = {v.index for x in comp for v in x.verts}
        c = np.mean([tuple(pos(i)) for i in vs], 0)
        if 19.0 < c[2] < 20.5 and c[1] < -8.5 and 10 <= len(vs) <= 30:
            out.append(vs)
    assert len(out) == 2, 'expected two eye openings, found %d' % len(out)
    return out


band_faces = {}  # face -> its eye's upper rim (x, z arrays)
for rim in openings():
    pts = {i: pos(i) for i in rim}
    s = 'L' if np.mean([p.x for p in pts.values()]) > 0 else 'R'
    inner = min(pts.values(), key=lambda p: abs(p.x)); outer = max(pts.values(), key=lambda p: abs(p.x))

    def above(p):
        t = (p.x - inner.x) / (outer.x - inner.x)
        return p.z - (inner.z + t * (outer.z - inner.z))

    upper = sorted([p for p in pts.values() if above(p) > 1e-4] + [inner, outer], key=lambda p: p.x)
    ux = np.array([p.x for p in upper]); uz = np.array([p.z for p in upper])
    rim_up = {i for i, p in pts.items() if above(p) > -1e-4}
    ups = ('lidUpIn.' + s, 'lidUpOut.' + s)
    row = set()
    for i in {v.index for r in rim_up for f in bm.verts[r].link_faces for v in f.verts} - rim_up:
        w = sum(g.weight for g in me.vertices[i].groups if gname[g.group] in ups)
        p = pos(i)
        if w > 0.99 and p.z - float(np.interp(p.x, ux, uz)) < ROW_HEIGHT and above(p) > 0:
            row.add(i)
    # The faces on the band and the row of faces above it (where it fades out), above the corners' line.
    for i in rim_up | row:
        for f in bm.verts[i].link_faces:
            if above(M @ f.calc_center_median()) > 0:
                band_faces[f.index] = (ux, uz)
    print('%s: %d rim and %d thickness-row vertices, %d faces' % (s, len(rim_up), len(row), len(band_faces)))

# Rasterise the band's value over its faces' UVs.
uv = bm.loops.layers.uv.active


def raster(size):
    out = np.zeros((size, size), np.float32)
    for fi, (ux, uz) in band_faces.items():
        f = bm.faces[fi]
        loops = list(f.loops)
        for k in range(1, len(loops) - 1):
            tri = (loops[0], loops[k], loops[k + 1])
            P = np.array([[l[uv].uv.x * size, l[uv].uv.y * size] for l in tri])
            W = np.array([tuple(pos(l.vert.index)) for l in tri])
            x0, y0 = np.floor(P.min(0)).astype(int); x1, y1 = np.ceil(P.max(0)).astype(int)
            xs, ys = np.meshgrid(np.arange(max(x0, 0), min(x1 + 1, size)) + 0.5, np.arange(max(y0, 0), min(y1 + 1, size)) + 0.5)
            a, b, c = P
            den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(den) < 1e-12:
                continue
            l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
            l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
            l3 = 1 - l1 - l2
            inside = (l1 >= -1e-6) & (l2 >= -1e-6) & (l3 >= -1e-6)
            px_ = l1 * W[0, 0] + l2 * W[1, 0] + l3 * W[2, 0]
            pz_ = l1 * W[0, 2] + l2 * W[1, 2] + l3 * W[2, 2]
            hgt = pz_ - np.interp(px_, ux, uz)
            v = np.clip((FADE[1] - hgt) / (FADE[1] - FADE[0]), 0, 1)
            v = v * v * (3 - 2 * v)
            yi = ys[inside].astype(int); xi = xs[inside].astype(int)
            out[yi, xi] = np.maximum(out[yi, xi], v[inside])
    return out


def edit(path, fn):
    img = bpy.data.images.load(path, check_existing=False)
    try:
        w, h = img.size
        px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h, w, 4)
        a = raster(w)
        fn(px, a)
        img.pixels.foreach_set(px.ravel()); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
        print('%s: %d texels, mean %.2f' % (os.path.relpath(path, ROOT), int((a > 0.01).sum()), float(a[a > 0.01].mean())))
    finally:
        bpy.data.images.remove(img)


def darken(px, a):
    px[..., :3] *= (1 - ALBEDO * a)[..., None]


def mask(px, a):
    px[..., :3] = np.maximum(px[..., :3], (MASK * a)[..., None])


edit(os.path.join(DARK, 'Face.png'), darken)
edit(os.path.join(DARK, 'Face_ShadowMask.png'), mask)
bm.free()
