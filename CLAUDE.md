# CLAUDE.md

Portfolio site (jribh.com): a Parcel-built home page with a Three.js head, GSAP scroll animation and project pages, plus the Nexus case study, a separate Vite + Preact app.

## Publishing

**Every push to `main` deploys the live site** (`.github/workflows/pages.yml`: Node 22, `npm run build`, publishes `dist/`). Work on a branch unless asked to push to `main`.

## Commands

```bash
npm ci && npm ci --prefix case-studies/nexus   # fresh clone: both are needed
npm start        # builds Nexus once, then Parcel dev server
npm run start:fast   # Parcel only, reuses the last Nexus build
npm run build    # production build of both into dist/
npm run head:build   # rebuilds src/assets/head_packed.glb from blender_head/head_v2.blend (needs Blender 5.1; see below)
```

In `case-studies/nexus/`:

```bash
npm run dev          # Vite dev server for the article alone
npm test             # vitest (data and query logic)
npm run typecheck
npm run test:e2e     # Playwright; needs a root `npm run build` first
npm run test:portfolio   # card and navigation check on the built site; add -- --mobile for phones
npm run card-image   # regenerates src/assets/nexus-card-demo.jpg from the built demo
```

Playwright needs its browser once: `npx playwright install chromium`.

`npm start` does not rebuild Nexus on change. After editing the article, rebuild it with `npm --prefix case-studies/nexus run build`.

## Layout

| Path | What it is |
| --- | --- |
| `index.htm` | Home page; loads the `src/*.js` modules |
| `project-details-*.htm` | One page per project (Parcel outputs `.html`) |
| `src/main.js` | Three.js scene, lighting, postprocessing, startup sequence |
| `src/smoothScroll.js` | Custom smooth scroll and the ScrollTrigger proxy |
| `src/scrollFeel.js` | The shared wheel glide: home page damping, project overlay, project pages, Nexus |
| `src/sceneText.js` | Section 2's words drawn over the 3D scene after the glass, set among the hair by the scene's depth (some strands in front, some behind; copied from the page's animated SVGs). Side by side only: at ≤768px the page's own SVGs show, stacked |
| `src/craftLines.js` | "What I craft" (section 4): its words as a wall of huge tilted lines of type behind the head, some filled and some outlined, alternate rows sliding opposite ways with the scroll. Rows are white, coral (outlined) or violet; it shows where the section's violet wash is (rising from the bottom as the section arrives, leaving before contact's copy settles). The page's own lines stay for screen readers (and show without WebGL) |
| `src/craftGlyphs.js` | Anton's outlines for the wall (three.js typeface format, A–Z, `-`, `+`), made from the TTF with opentype.js; `craftLines.js` draws them into a signed-distance atlas at start-up |
| `src/loadProgress.js` | The loading screen's bar under the logo: real progress (the model's bytes, the HDRI, the files, ready), paced (a small step at once, an accelerating curve, a creep so it never stalls, a sprint into the end) and kept behind the logo's drawing (`logoProgress()` in `logoTestAnim.js`), so both finish together. Filled by CSS transitions so it moves while the main thread is busy. The scene opens once it's full. The logo draws once |
| `src/sceneTheme.js` | Light mode's temporary switch (top right, after the intro): its progress per frame (the room leads, the head follows) and the html classes `theme-light` and `theme-anim`. `main.js` applies it (`applySceneTheme`) |
| `src/screenEdges.js` | Touch devices: the scene carried on under Safari's status bar and bottom toolbar. iOS 26 clips fixed elements (the canvas) to the area its bars leave clear, so two strips in the page (absolute, moved with the scroll) show the canvas's top and bottom rows, copied after each frame and stretched down the strip, with their own copy of the scrim and Work's veil. The body's background takes the bottom row's colour, for beyond the end of the page. `window.__screenEdges.insets(59, 99)` clips the scene as the bars would, to check them in phone emulation |
| `src/eyeLasers.js` | Click-and-drag eye lasers on screens 1–2 (desktop) |
| `src/headExpressions.js` | The head's raised brows (both or one) and blinks: the model's `Expr_*` clips read as poses (last key minus first) and added to the face bones' rest pose at any strength. A hello after the intro (brows, then a blink), then blinks and an idle look every 7–14 s. Reduced motion keeps only blinks. `window.__headExpr` plays them by hand (`play('browsUp', { hold: 99 })`, `auto(false)`) |
| `tools/head/` | The head's pipeline. `head_v2.blend` is the source (with its texture masters in `blender_head/textures/<theme>/`). `export.py` (Blender → glTF; masters → WebP at site size, gutters filled; the shadow mask; each baked theme), `build.mjs` (export, gltfpack `-cc -kn -kv`, check, install), `check.mjs` (names the site needs, size budget, vertex and triangle growth, comparison with the model it replaces), `themes.py` (show or bake a theme; rebuild dark mode's shadow mask; the face bevel, not applied at present), `brush.py` (the face's and hair's brush UVs, made at every export), `headlib.py` (shared mesh, UV and texture tools), `preview.py` (renders the expression poses). `migrations/` records the one-off steps that made `head_v2.blend` from `head.blend` (rig, cleanup, new UVs, light theme); they are history, not to be rerun |
| `src/projects.js` | Project list: order, links, transition colours |
| `src/projectRouter.js`, `src/pageTransition.js` | Projects open in an overlay over the home page, with a blinds transition |
| `src/sideRail.js`, `src/homeRail.js` | Side strips |
| `src/styles.css`, `src/cursor.css` | Styles; design tokens are in `:root` |
| `case-studies/nexus/` | Nexus article, built to `dist/nexus/` and prerendered |

## 3D scene (`src/main.js`)

- Orthographic camera. `updateOrthoFrustum()` handles aspect ratio and device type. `scene.position.x` is 0.35 to centre the off-centre model.
- The model is `src/assets/head_packed.glb` (Meshopt compressed). The code looks up the bones `Chin`, `Neck`, `Head`, `Left_shoulder`, `Right_shoulder`, the `Wind` animation clip and the `sweater_black` nodes by name, so keep those names when re-exporting.
- The model is built by `npm run head:build` from `blender_head/head_v2.blend` (in git, with its texture masters in `blender_head/textures/`). Its meshes are cleaned and unwrapped (face 14 islands, sweater 3; the hair cut at its creases into about 550 straight strips, so a crease never crosses a texel row diagonally). The hair's U runs along each strand (`migrations/12`); brushed metal follows a second UV layer (below). The hair packs with a packer of our own (Blender's left two thirds of the texture empty), hidden hair at 0.4 of the density. The dark textures are the painted ones moved onto those UVs (`migrations/02`, `12`), shipped as WebP inside the GLB; dark mode's shadow mask is the hand-made design rebuilt without hard edges (`themes.py mask`). Edit the masters (or the .blend) and rebuild; never edit the shipped files. Expression poses are the Face Armature's `Expr_*` actions (one muted NLA track each; frame 1 rest, last frame the full pose): edit them in Blender and rebuild. Expression clips must not animate `Neck`, `Chin` or `Head` (the check refuses them). The bones `blink.L/R` (the eyes; scaled flat to blink) exist only for expressions. Brow and forehead weights fade out above the eye openings, so the lids stay still.
- Brushed metal is drawn live (desktop only): a 256² streak texture made in code (`brushTexture()` in `main.js`; R the streaks' level, G their slope), scaling the metal's colour and roughness and bending its normal (a bump `BRUSH_DEPTH` deep, so the scene's lights pick out the streaks), at one density in model units on the face and hair, subtler on the face (`BRUSH` per material, scaling depth, colour and roughness; `BRUSH*`; not the sweater: matte near-black under the bottom blur, it showed no streaks, and a sheen only showed its facets). The streaks follow the brush UVs: `TEXCOORD_1` (`uv2` in three), 64 model units across 0–1 (`tools/head/brush.py` `UNITS`, `main.js` `BRUSH_UV_UNITS`). UVs are set at the vertices and run straight across each triangle, so a layout must be smooth at the triangles' scale or its streaks zigzag (a distance computed per vertex did). On the face each surface between creases is laid out on its own: strips along their flow, their two long sides' direction blended across them as a harmonic field (caps left free; a wedge runs from its point), solved per vertex so each triangle's gradient matches it (`flow_field`: curved muscles streak along their curve), straight upright strips with the upright layout so their streaks run on across creases (the nose), the chin band round, small long facets along their axis, the rest upright. A surface that wraps round a fold can't streak straight: split it with a crease (as `migrations/16` did beside the mouth). On the hair each strip of a strand runs along the strand, between its two sides. export.py makes them at every build, and gltfpack keeps them only with `-kv`; it quantizes them with each mesh's texture transform, which the shader applies (`map.matrix`). Rounded edges (a baked Bevel node, `themes.py bevel`) were tried and taken out (`migrations/14`): they baked dark outlines along the concave creases.
- Postprocessing order matters: render, bloom and colour grading, blur pyramid (blurred copies of the picture, for the frost and the bottom blur), bottom blur, fluted glass, section 2's text (`sceneText.js`), section 4's wall of type (`craftLines.js`), eye lasers, grain. The bottom blur comes before the glass, so the reeds stay crisp over it, and grain stays on top. Custom effects are in `src/effects/OverlayEffects.js`.
- Touch devices have no head follow, only breathing. `startupActive`, `allowHeadLook` and `allowBreathing` gate behaviour until the intro finishes.
- Resolution and effect quality adapt to frame rate. Check performance changes against this rather than assuming a fixed quality.
- Section 4's wall (`craftLines.js`) is a pass after the glass, as section 2's text is: one draw call of instanced letter quads from a signed-distance atlas, placed in the vertex shader (rows wrap with `mod()`), hidden by the head and hair through the scene's depth. There the background takes a dusky violet wash (`uWash2*` in the gradient shader), the glass fades out (`_reedEffect.blendMode.opacity`), and the room cools: the red key lights turn halfway to violet and the head's materials drain some of their warm tones (`headLook.uCool`, `updateWashLighting`). The glass stands behind the face from the end of Work on (all layouts).
- Light mode (`sceneTheme.js`, temporary): the head becomes its light theme, authored and baked in Blender (`tools/head/themes.py`: the `Theme Light` collection, world and materials in `head_v2.blend`; `npm run head:build` writes `src/assets/head-themes/`, loaded on first use). The bake keeps real shadows and occlusion, averaged over 8 frames of the hair's Wind (plain: `bake_visibility = False` on the theme). This works because `migrations/07` removed the faces buried in other strands or the head, which used to bake black, and `migrations/09` the inward-facing copies of the hair's surface (the stray black triangle). The theme's collection also softens the bake (`migrations/10`): shadows at 80%, none round the glowing eyes or on the neck the collar hides at rest (it shows when the head looks up), and faces too thin for their texels (brow-plate sides, steps along strands) filled from their neighbours, as they baked as dashed dark lines. The older camera-weighted bake with an unshadowed fallback is still in `themes.py`. The eyes' cups take the theme's bake; the glow takes its eye colour. On the way the lit head blends to the bake (`headLook.uTheme` in `patchHeadMaterial`); once there, the head draws with unlit materials of the bake (`headThemeMeshes`), cheaper than the lit ones. Eye and collar colours come from the theme's Blender materials. The room is still themed in code: the background turns ivory (`uLight*`), the grade steps aside, the scene's type turns to ink, the glass shading and grain ease off, and the nav and strips turn dark except over Work's veil (`html.scene-veiled`). Page copy is not themed yet.
- The glass and the scene's type read a depth pass of the whole scene (`animate._depthRT`, drawn with a depth material that ignores each mesh's own `depthWrite`). A plane of colour added to the scene must be hidden during that pass, as light mode's floor (`_lightFog`) is, or everything after the glass stops at its edge.
- On touch devices nothing fixed reaches under Safari's bars on iOS 26: only the page does. A fixed layer that changes the scene's look along the top or bottom edge (like `#dark-overlay` or the veil) needs its match on the strips in `screenEdges.js`. Keep full-width fixed elements with a background colour off the top edge: Safari paints the status bar in that colour.
- Console helpers: `window.__perfDebug` (`status`, `forceBucket()`, `forceTier()`), `window.reededParams`, `window.updateReeded()`.
- Code that runs every frame reads section positions from a cache (`pageLayout()` in `main.js`, `navbarLayout()` in `index.js`), refreshed every 500 ms or on resize, and writes inline styles only when they change. Reading `offsetTop` after other scripts' style writes forces a layout in the middle of the frame.
- Card and Big Cats images are high-quality JPEGs (PNG decoding stalled the scroll as cards arrived). Keep new photo-like assets as JPEG, sized for their largest display.
- Adaptive resolution never resizes mid-scroll: a change waits until the scroll has been still for 500 ms, and nothing is measured while Work's veil is over the scene.
- Work section: cards are compositor layers only while their reveal is part-way (`workCardsAnimation.js`), the corner shades are their own layers, and the side rail's progress bar is its own layer. Without these the browser re-rasterised cards every scroll frame. Avoid animating `clip-path`, SVG attributes or box geometry on large areas per frame.
- Headless checks: SwiftShader frames take ~0.7 s at full resolution, and GSAP's lag smoothing then stretches the intro to minutes, so `startupActive` stays true and the scene never pauses under the veil. Call `window.__perfDebug.forceBucket(9)` after load and wait for `window.__startupDone` before measuring anything.

## Style

- Use the tokens in `:root` for colours, type and spacing.
- Class names follow `block__element--modifier`.
- JavaScript uses ES modules. Add `window.*` globals only where modules really need to share state.

## Things that break easily

**Home page**
- Desktop and touch scroll differently. Desktop moves `#content` with a transform; touch devices use native scroll. Don't assume `window.scrollY` is right on desktop.
- Script order in `index.htm` matters: `smoothScroll.js` first, `main.js` after the feature modules.
- Opening a project must keep the home page's scroll position, 3D scene and music state.
- Don't scroll during the intro: it cancels the head's zoom-out and upsets later scroll animations.
- `.htmlnanorc` disables SVG minification on purpose. With it on, elements after an inline SVG were dropped from the build.
- `three` (0.130.0) and `postprocessing` (6.29.3) are pinned. Don't upgrade them as a side effect.
- Adding or reordering a project means updating both `index.htm` and `src/projects.js`.
- The contact form sends real email through EmailJS (`src/contactForm.js`). Don't submit it while testing.

**Nexus**
- The article imports the portfolio's `src/cursor.js`, so cursor changes affect both.
- Opened from the home page, the article runs in a frame and talks to it with `postMessage` (`src/portfolio.ts`). It must also work when opened directly.
- Link to the frame as `nexus/index.html` (`NEXUS_ENTRY`), not `nexus/`: Parcel's dev server answers folder URLs with the home page.
- The article and the demos' Tailwind build share one stylesheet. Don't give article elements class names that are Tailwind utilities (`.ring`, `.container`).
- The article is prerendered, so rendering must work without `window` or `document`.
- Comments cite handoff specs (`layout.md`, `structure.md`, `animations.md`, `demo.md`) that are not in this repo. Ask before changing a spec'd value.
- In the strips, big numbers drift and card content slides in. The research chain's connector line must stay unbroken, and a number must never drift over its card's line.

## Checking your work

- After changes, run `npm run build`. For Nexus changes also run `npm test`, `npm run typecheck` and `npm run test:e2e`.
- The home page has no automated tests beyond `test:portfolio`.
- Check both desktop and phone widths (about 1440x900 and 390x844). Headless browsers render the WebGL scene at a few fps, so say when motion has not been checked on a real device.
