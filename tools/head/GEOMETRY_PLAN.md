# Head geometry rework: handoff

State as of 2026-12-08. For a new chat picking this up with Jribh. Read `CLAUDE.md` (3D scene, `tools/head/`) first.

## Goal

Clean the head's geometry in Blender so light mode bakes with believable shadows and the textures stay clean. We work directly in the Blender file, together.

## The file

`blender_head/head_v2.blend` (Blender 5.1), full path `C:\Users\pc\Desktop\jribh.github.io\blender_head\head_v2.blend`.

- It is tracked in git, so a bad edit can be undone with `git checkout -- blender_head/head_v2.blend`.
- **Never save over `blender_head/head.blend`** (the old 3.6 original).
- **Close it in Blender before a script that saves it runs** (and reopen after). Otherwise the next save from the open window overwrites the script's changes.
- Preview a theme inside Blender: Text Editor, text "Theme switch", set its `THEME` line, Alt+P. Switch back to `dark` before saving.
- Texture masters are in `blender_head/textures/dark/` and `blender_head/textures/light/`.

## Where things stand

- Commit `745a1ec` reverts the scripted bevels. It is pushed and live on jribh.com. Pushing `main` deploys; push only when Jribh says so.
- `index.htm` and `src/styles.css` have Jribh's own uncommitted edits. Leave them out of commits.
- **Steps 2 and 3 are done (2026-12-08), on branch `head-hidden-faces`:** `migrations/07_remove_hidden_faces.py`. Jribh chose to delete what can never be seen rather than move strands (which would have changed the silhouette). The script:
  - **Hair:** deletes 4,137 of 17,032 faces. A face goes only if it is buried inside another strand or the head at all 24 Wind frames, with the brows at rest and raised, and no ray from any direction reaches it. That last check matters: the face has small openings in the brow where the hair behind showed through. It also removes the stray triangle.
  - **Face:** deletes 1,078 faces buried in hair (scalp, temples, ears). It welds the centre seam, which was never joined; the halves sat 0.002 apart. It makes the 24 three-face edges manifold (7 covered slivers deleted, the rest detached in place). It cuts the 20 n-gons into the export's own triangles.
  - **Unchanged:** UVs, textures, light bake and shadow mask (`head:build` rewrote only `head_packed.glb`).
  - **Results:** GLB 965.7 → 876.2 KB. Skinned vertices: Face 10,928 → 9,682, Hair 26,545 → 21,535.
  - **Renders:** Workbench renders at 4 Wind frames × 2 brow poses × 7 views match the original except 1–3 px edge ties at the mouth corners. Workbench's own stencil shadows and cavity do react to the hidden faces; the site doesn't use them.
- Hair faces keep a `strand` face attribute (not exported), so `audit.py` counts whole strands.
- **Step 4 (2026-12-08), on the same branch:** light rebaked plain (`migrations/08`, `bake_visibility = False`, 384 samples).
  - **Better:** the hair undersides above the forehead no longer glow, contact shadows show where strands meet, and the warm fallback streaks are gone. The theme is 645.9 → 464.6 KB.
  - **Worse:** a thin dark, dashed outline round the brow plates (it was gold before), and a dark notch on one strand tip at the top left.
  - Jribh kept it and asked for fixes (2026-12-09), below.
- **2026-12-09, same branch:**
  - `migrations/09`: 8 hair faces lay back to back on the real surface, facing into the strand. One is the stray black triangle at the top left of the hair (at a step where two pieces of a strand meet). They z-fought and lit or baked black. Deleted.
  - `migrations/10` and `themes.py`: the light bake keeps 80% of its shadows, takes none round the eyes (they glow) or on the neck the collar hides at rest (black when the head looked up), and fills faces under 1.5 shipped texels (brow-plate sides, strand steps) from their neighbours. Fans of thin faces (nostril rims) keep their bake. Theme 464.6 → 380.1 KB.
  - Still there: a thin contact line where one strand's edge lies on another (the model's shape, lighter now), and the step's small end face at the triangle's place (light grey, no longer black).
  - Site fix, not geometry: light mode's floor plane was drawn into the depth pass, which cut the glass and the scene's type off over the bottom third of the screen.
- **2026-12-09, later, same branch:**
  - `migrations/11`: the stray triangle's real cause was a duplicate triangle lying on the strand, facing the same way, with UVs of its own (two such pairs; deleted, the step beside it welded shut). Crease lines along the strands that ran smooth for an edge or two were joined up (edges continuing a crease, bending 20 degrees or more: 579).
  - `migrations/12`: hair UVs cut at the creases and straightened, U along each strand; face islands turned so U runs up the face. Own packer (outline skyline). Hair texel density on the visible front 107% of before; hair vertices +4.1%. Dark masters and the shadow mask moved onto the new UVs.
  - `migrations/13`: face bevel in the lighting (radius 0.12): light theme Bevel node, dark mode normal map.
  - Site: brushed-metal streaks on face and hair (desktop only), face normal map (desktop only).
  - Still there: a faint dashed outline on the brow plates in light mode.
- **2026-12-09, after Jribh's review:**
  - `migrations/14`: the bands beside the mouth had crease lines of a few long straight edges with 20-40 degree kinks. Their lines are subdivided as curves (four-point scheme, corners over 60 degrees kept): 37 points a side. The face bevel is taken out (`themes.py unbevel`): it baked dark outlines along the concave creases, worst in light mode. Shadow mask rebuilt, light rebaked (384 samples).
  - `brush.py`: the brushed metal ran one way across the whole face, over its creases. The face now has brush UVs (TEXCOORD_1) per surface between creases: strips along their length (harmonic between their long sides), the eye bands round, small long facets along their axis, broad surfaces upright. Made at every export; gltfpack `-kv` keeps them.
  - Site: streaks at one density in model units on face and hair (40 rows a unit, about one rendered pixel each on a desktop), high-passed so they stay fine lines, and stronger (colour 1.2, roughness 0.6).
- **2026-12-09, Jribh's second review:**
  - Brushed metal read too dark and patchy, some face strips' streaks flowed rather than running straight, it looked painted on, and on the big hair strands the streaks twisted out of the edges. Now: face strips run parallel to their main edge (signed distance from a smoothed copy of it); the hair has brush UVs too, each strip harmonic between its two sides; the streak texture carries its slope, which bends the normal (a bump 0.01 units deep) so the lights pick the streaks out; colour 0.3, roughness 0.25, no drift along the streaks.
  - `migrations/15`: the throat notch under the chin read as wavy seams (its walls' outlines wobbled, the keyhole had a step at its waist, the walls carried short stepped folds). Its outlines are faired (corners over 45 degrees kept), its walls and floor relaxed, and the U below the jaw relaxed along its normals (folds over 10 degrees 22 -> 12); the authored corner normals turn with the surface. Moves at most 0.11 units. Shadow mask rebuilt, light rebaked (384 samples).
- **2026-12-09, Jribh's third review:**
  - The face's streaks still waved on some muscles (the nose's bridge, the muscles beside the mouth, the cheekbones). The cause was the layout, not the geometry: a distance computed at each vertex, which the GPU interpolates straight across each triangle, so on the large thin triangles the streaks zigzagged. Face strips are now polynomials of the position (degree 1, straight, unless the edge bends more than 12 degrees on average; then 2 or 3, with bends penalized), fitted by least squares to their main edge's direction (or to the harmonic field between both sides, for the C-shaped muscles round the mouth), their spacing evened by a monotone map. Strips that run upright (the bridge) take the upright layout, so the bridge's streaks run on into the nose's tip; the upright layout's angle no longer wraps round at the back of the head. No vertex moved.
  - Brushed metal on the sweater was tried (level streaks from its height, coarser and subtle) and left out: matte and near-black under the bottom blur, it showed no streaks, and a sheen to catch them only showed the sweater's facets.
- **2026-12-09, Jribh's fourth review:**
  - The fitted streaks were straight but not parallel to every surface: on the C-shaped muscle beside the lips they fanned apart towards the top, on the cheekbone's lower muscle they bent upwards towards the bottom, and on the bands under the eyes they turned across the edge near the outer corner. Face strips now follow their flow (`flow_field` in `brush.py`): the direction of their two long sides, blended across the strip (as revised in the fifth review, below); U and V are the per-vertex values whose gradients, triangle by triangle, best match it (a streak off the flow costs 20 times uneven spacing). A strip still takes the upright layout if both its sides are straight (within 12 degrees, leaving out 1.5 widths at each end) and its main edge runs upright, so the nose's bridge and sides stay continuous; the curved muscle beside the lips used to pass for upright and no longer does. No vertex moved.
  - Strength: the face's streaks 20% subtler and the hair's 20% bolder (`BRUSH` in `main.js` scales the depth, colour and roughness per material).
- **2026-12-09, Jribh's fifth review:**
  - The C-shaped muscle beside the mouth: the cheek's band and the upper lip's side were one smooth surface wrapping round the top of the fold, so the band's streaks turned down at the top instead of running on to the nose. `migrations/16` marks the edge from the fold's tip to the nose's wing sharp (it already folded 16 degrees, the most there), one each side, and splits its corner normals; no vertex moved. Shadow mask rebuilt, light rebaked (384 samples).
  - The flow is now a harmonic field of the sides' directions (each side smoothed over half a strip width), with the caps round the ends left free: the caps' own direction had turned the streaks across the strip at its ends (the cheekbone's lower facet turned up at its point). A strip with corners may run another way: of every pair of runs of its border between corners (together 1.5 times the rest), the pair whose flow bends least is kept, so a wedge runs from its point and fans out.
  - The lower lip's facets, too broad to be strips and gently curved, took the upright layout: streaks across their length. A small facet lying sideways (long axis under 60 degrees from level) may now bulge up to 0.25 of its size and still run along its axis.

## The problem

The hair passes through itself and into the head. Hidden surfaces cannot be lit correctly by a bake. The first attempt baked them black (dark specks when the wind moved the hair). The current bake gives anything the camera never sees an unshadowed light, which is why some hair undersides above the forehead glow in light mode.

Texture islands are already few and are not the problem: face 14, hair 33 (one per strand), sweater 3.

## Audit

```
blender -b blender_head/head_v2.blend --python tools/head/audit.py -- --frames 8
```

(`blender` is `C:/Program Files/Blender Foundation/Blender 5.1/blender.exe`.)

| Measure | Before 07 | After 07 |
| --- | --- | --- |
| Hair strand pairs that intersect (of 32 strands) | 143 | 123 |
| Hair area on faces that cross another strand | 41.5% | 31.5% |
| Hair faces cutting into the head | 1,718 | 643 |
| Face: edges shared by 3+ faces | 24 | 0 |
| Face: faces with 5+ sides (two have 20) | 20 | 0 |
| Face: long thin faces | 42 | 72 (the n-gons' triangles; the export made them anyway) |
| Face: loose parts | 2 (the second is the backing quad behind the eyes, kept on purpose) | 14 (scalp scraps under the hair) |

The hair numbers barely change across the Wind animation (141 to 142 pairs, 42 to 43% of area), so the intersections are built into the model. Fixing the modelled shape fixes them in motion too, but check with `--frames` after.

## Plan

### 1. Marker layer (Claude)
Add a colour attribute to Hair that paints every face crossing another strand or the head, so the clashes are visible in Solid view (colour: Attribute). Remove it before export. Extend `audit.py` rather than writing a one-off.

### 2. Hair (done by script: buried faces deleted, see above)
- Separate strands that run through each other.
- Lift strands off the face and scalp where it can be seen. Roots may stay buried: their open ends are meant to be hidden, so the target is not zero.
- Close open strand ends only where one can be seen.
- Keep the 33 strands and their silhouette from the front.

Things to protect while editing:
- **Move vertices, avoid changing topology.** Moving keeps UVs, painted textures and skin weights. Adding or removing geometry needs new UVs, a texture transfer (`headlib.py`, as in `migrations/02_clean_meshes_uvs.py`) and fresh weights.
- **Custom normals** come from the old file. They survive small moves but not topology changes (see `migrations/02`).
- **Hair is skinned to the Wind bones.** A strand moved far from its bone chain will swing differently.

### 3. Face (done, see above)
Fix the defects in the audit table by script. Show before and after renders, and save only once Jribh approves. Keep brow weights and the `Expr_*` poses working (`tools/head/preview.py` renders them).

### 4. Rebake and ship (Claude)
1. If topology changed: re-unwrap with the same island layout and transfer the dark textures.
2. `themes.py -- mask` (the dark shadow mask depends on the face's vertices).
3. `themes.py -- bake light --samples 384` (about 10 minutes).
4. `npm run head:build`, then `npm run build`.
5. Screenshot dark and light at 1440x900 and 390x844 and compare with the version before. CLAUDE.md has the headless settings.
6. Jribh checks motion on a real device.

**Simplifying the bake is a test, not a given.** The aim is to drop the camera-visibility weighting and unshadowed fallback in `themes.py` and bake plain shadows. Try it once the geometry is clean. Some surfaces will still be hidden at rest and uncovered by the wind (strand sides, roots), so the fallback may still be needed in a smaller form.

### 5. Bevels (later, optional)
Only as a Bevel modifier Jribh tunes by eye in Blender, seen and approved before it ships. `export.py` would have to apply it; check UVs, normals, weights and vertex count.

The failed attempt: a scripted one-segment bevel on about 9,000 crease edges. Dark mode looked mottled, and many hair bevel strips had no UV area, which showed as gold lines in light mode.

## Limits

- **Performance first:** no added runtime cost. `check.mjs` fails a mesh whose vertices grow more than 5% or triangles more than 60% over the model it replaces.
- Head GLB hard cap 2,000,000 bytes (now 1,116,148). Light theme cap 700 KB (now 414 KB).
- Keep the names the site needs (CLAUDE.md). Expression clips must not animate `Neck`, `Chin` or `Head`.
- Jribh's rule: if a fix is not straightforward, revert it rather than iterate.

## To decide

1. Bevels: the face's was taken out (dark outlines at the concave creases); none on the hair. An iridescent theme (parked by Jribh).
