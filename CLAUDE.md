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
| `src/sceneText.js` | Section 2's words drawn over the 3D scene after the glass, set among the hair by the scene's depth (some strands in front, some behind; copied from the page's animated SVGs). BEYOND PRETTY's letters get a rounded bevel in the shader, found from the drawn picture (so it follows the build), lit by a point light that eases after the mouse (rests top left). Side by side only: at ≤768px the page's own SVGs show, stacked |
| `src/embers.js` | Sparks rising across the scene, as above a fire, never in front of the face, in the screen's top quarter or its outer fifth each side; each jerks about erratically on its own noise path. A back layer in the scene (under the glass, behind the head) and a few larger, softer ones in a pass after the glass, hidden where the scene's depth has the head. One instanced draw per layer, paths worked out in the vertex shader. They lean with the hair's wind (on curving paths, no back-and-forth sway): the Wind clip's strand tips are measured in the head's frame each frame, and the sparks' clock runs at the wind's speed. `main.js` sets how many show (`EMBERS_BY_SECTION`, the scene's calm, none in light mode, with reduced motion or under Work's veil). Fewer on touch devices and at lower quality tiers |
| `src/loadProgress.js` | The loading screen's bar under the logo: real progress (the model's bytes, the HDRI, the files, ready), paced (a small step at once, an accelerating curve, a creep so it never stalls, a sprint into the end) and kept behind the logo's drawing (`logoProgress()` in `logoTestAnim.js`), so both finish together. Filled by CSS transitions so it moves while the main thread is busy. The scene opens once it's full. The logo draws once |
| `src/sceneTheme.js` | Light mode's temporary switch (an icon button at the top right, after the intro; one progress per frame for the room, the head and the page, so they change together; the head's light textures load as the pointer comes over it; the page also reverses the visitor's mode once Contact's footer is 60% up the screen and back when scrolling up, `watchContactFooter()` in `main.js` → `setFlip`; the room's new colour spreads from the bottom centre, but on the way back up it draws back down there instead, `spread`), and the html classes `theme-light` (the page's copy turns to ink, Work's veil turns pale) and `theme-anim`. `main.js` applies it (`applySceneTheme`) |
| `src/screenEdges.js` | Touch devices: the colours the scene fades into at the screen's top and bottom edges (`.screen-edge`: progressive blur, and `.screen-edge__tint`, a fixed full-width colour faded by a mask). iOS 26 Safari clips the fixed canvas to the area its bars leave clear and paints the status bar and toolbar areas in the background colour of a fixed element at the edge, so the tints carry on under the bars. Each colour is read from the scene's own edge a few times a second, darkened by the scrim and Work's veil over it; the body's background takes the top one |
| `src/eyeLasers.js` | Click-and-drag eye lasers on screens 1–2 (desktop) |
| `src/headExpressions.js` | The head's raised brows (both or one), blinks and a slight parting of the lips (`lipsPart`, an idle look), and the nostrils flaring with each breath (`breathe()`, fed main.js's breathing phase every frame; each breath a little different): the model's `Expr_*` clips read as poses (last key minus first) and added to the face bones' rest pose at any strength. The eyes are held shut through the intro (`closeEyes()`) and open as the lights come on (`openEyes()`, at `eyesOn` in `startStartupSequence`). A hello after the intro (brows, then a blink), then blinks every 4.5–10 s and an idle look every 7–14 s. Reduced motion keeps only blinks. `window.__headExpr` plays them by hand (`play('browsUp', { hold: 99 })`, `auto(false)`) |
| `src/eyeLook.js` | The eyes' gaze: the bones `eyeAim.L/R` (`migrations/21`, pivoting each glowing disc about an eyeball's centre behind it) turn up to 9° sideways and 4.5° up or down: part of the cursor's direction, ahead of the head's remaining turn (`_eyeCue`, written by `moveJoint` in `main.js`), plus fixations (tiny while the cursor moves, wider while it rests or on touch devices). Starts after the intro; reduced motion drops the fixations. `window.__eyeLook` |
| `tools/head/` | The head's pipeline. `head_v2.blend` is the source (with its texture masters in `blender_head/textures/<theme>/`). `export.py` (Blender → glTF; masters → WebP at site size, gutters filled; the shadow mask; each baked theme), `build.mjs` (export, gltfpack `-cc -kn -kv`, check, install), `check.mjs` (names the site needs, size budget, vertex and triangle growth, comparison with the model it replaces), `themes.py` (show or bake a theme; rebuild dark mode's shadow mask; the face bevel, not applied at present), `brush.py` (the face's and hair's brush UVs, made at every export), `headlib.py` (shared mesh, UV and texture tools), `preview.py` (renders the expression poses). `migrations/` records the one-off steps that made `head_v2.blend` from `head.blend` (rig, cleanup, new UVs, light theme); they are history, not to be rerun |
| `src/projects.js` | Project list: order, links, transition colours |
| `src/projectRouter.js`, `src/pageTransition.js` | Projects open in an overlay over the home page, with a blinds transition |
| `src/sideRail.js`, `src/homeRail.js` | Side strips |
| `src/styles.css`, `src/cursor.css` | Styles; design tokens are in `:root` |
| `case-studies/nexus/` | Nexus article, built to `dist/nexus/` and prerendered |

## 3D scene (`src/main.js`)

- Orthographic camera. `updateOrthoFrustum()` handles aspect ratio and device type. `scene.position.x` is 0.35 to centre the off-centre model.
- The model is `src/assets/head_packed.glb` (Meshopt compressed). The code looks up the bones `Chin`, `Neck`, `Head`, `Left_shoulder`, `Right_shoulder`, the `Wind` animation clip and the `sweater_black` nodes by name, so keep those names when re-exporting.
- The model is built by `npm run head:build` from `blender_head/head_v2.blend` (in git, with its texture masters in `blender_head/textures/`). Its meshes are cleaned and unwrapped (face 14 islands, sweater 3; the hair cut at its creases into about 550 straight strips, so a crease never crosses a texel row diagonally). The hair's U runs along each strand (`migrations/12`); brushed metal follows a second UV layer (below). The hair packs with a packer of our own (Blender's left two thirds of the texture empty), hidden hair at 0.4 of the density. The dark textures are the painted ones moved onto those UVs (`migrations/02`, `12`), shipped as WebP inside the GLB; dark mode's shadow mask is the hand-made design rebuilt without hard edges (`themes.py mask`). Edit the masters (or the .blend) and rebuild; never edit the shipped files. Expression poses are the Face Armature's `Expr_*` actions (one muted NLA track each; frame 1 rest, last frame the full pose): edit them in Blender and rebuild. Expression clips must not animate `Neck`, `Chin` or `Head` (the check refuses them). The blink closes the lids (`migrations/17`): the bones `lidUpIn`, `lidUpOut` and `lidLo` (.L/.R) hinge on a line through each eye's corners, so the upper lid swings round the eyeball in front of the iris (about 65° inside to 41° outside, as the opening is taller inside; its moving band thins toward the outer corner, so its end folds into the corner), and the lower lid rises and comes forward until its edge stands just in front of the upper lid's (a visible seam between the lids, shut seen from below); its move fades toward both corners. Their heads sit on the hinge, so a partial blink (a slerp) follows the same arc. `blink.L/R` are left from the old squashed-slit blink and never move; they hold the eyes' socket lining (the glow is on `eyeAim.L/R`, `src/eyeLook.js`). Brow and forehead weights fade out above the eye openings, so the lids stay still. The brow raise also lifts the forehead (`migrations/18`): `browLift.L/R` carry the plates above the brows and the temples up about 60% of the brows' rise, fading out toward the hairline. The mouth is cut between its corners and has a small dark cavity behind it (`migrations/18`; its texels are a patch in the face texture's free top right, at UV 0.77–0.83 × 0.81–0.87, painted dark in both themes' masters and the shadow mask: keep it free and dark). `Expr_LipsPart` turns `jawOpen` (hinged in front of the ears; harmonic weights over the lower face) and lifts `lipUp`. The nostrils (`migrations/20`) are funnels of 40-vertex rings up to a hole inside; their openings are faired round, with no hard edge on the rim (the nose's plate and wing creases stay). `Expr_NostrilFlare` (`migrations/19`) moves `nostril.L/R`, weighted on the nose's wings (not the tip or the columella), out and up; it is never played as a look, only driven by the breath.
- Brushed metal is drawn live (desktop only): a 256² streak texture made in code (`brushTexture()` in `main.js`; R the streaks' level, G their slope), scaling the metal's colour and roughness and bending its normal (a bump `BRUSH_DEPTH` deep, so the scene's lights pick out the streaks), at one density in model units on the face and hair, subtler on the face (`BRUSH` per material, scaling depth, colour and roughness; `BRUSH*`; not the sweater: matte near-black under the bottom blur, it showed no streaks, and a sheen only showed its facets). The streaks follow the brush UVs: `TEXCOORD_1` (`uv2` in three), 64 model units across 0–1 (`tools/head/brush.py` `UNITS`, `main.js` `BRUSH_UV_UNITS`). UVs are set at the vertices and run straight across each triangle, so a layout must be smooth at the triangles' scale or its streaks zigzag (a distance computed per vertex did). On the face each surface between creases is laid out on its own: strips along their flow, their two long sides' direction blended across them as a harmonic field (caps left free; a wedge runs from its point), solved per vertex so each triangle's gradient matches it (`flow_field`: curved muscles streak along their curve), straight upright strips with the upright layout so their streaks run on across creases (the nose), the chin band round, small long facets along their axis, the rest upright. A surface that wraps round a fold can't streak straight: split it with a crease (as `migrations/16` did beside the mouth). On the hair each strip of a strand runs along the strand, between its two sides. export.py makes them at every build, and gltfpack keeps them only with `-kv`; it quantizes them with each mesh's texture transform, which the shader applies (`map.matrix`). Rounded edges (a baked Bevel node, `themes.py bevel`) were tried and taken out (`migrations/14`): they baked dark outlines along the concave creases.
- Postprocessing order matters: render, bloom and colour grading, blur pyramid (blurred copies of the picture, for the frost and the bottom blur), bottom blur, fluted glass, section 2's text (`sceneText.js`), the front embers (`embers.js`; the back ones are in the scene), eye lasers, grain. The bottom blur comes before the glass, so the reeds stay crisp over it, and grain stays on top. Custom effects are in `src/effects/OverlayEffects.js`.
- Touch devices have no head follow, only breathing. `startupActive`, `allowHeadLook` and `allowBreathing` gate behaviour until the intro finishes.
- Resolution and effect quality adapt to frame rate. Check performance changes against this rather than assuming a fixed quality.
- Section 4 is an empty stretch between Work and contact (`.content-section--interlude`; kept as a section so the per-section tables keep six places). `afterWorkTimeline()` in `main.js` times it: the glass keeps covering the face after Work's veil lifts, then goes behind it (`uPaneBehind`) as the reeds widen and the cursor look's restriction lifts (`_faceClear`), then turns into the landing screen's glass. The head turns for contact with the scroll (`updateSection6Effects`), from just before LET'S TALK comes into view, as the glass is still settling, until contact's top reaches the top of the screen. The reeds keep widening, ever more slowly, until just before the page's end (`FLUTE_TAIL`). At contact the embers follow the head to the right (`shiftX`).
- Light mode (`sceneTheme.js`, temporary): the head becomes its light theme, authored and baked in Blender (`tools/head/themes.py`: the `Theme Light` collection, world and materials in `head_v2.blend`; `npm run head:build` writes `src/assets/head-themes/`, loaded on first use). The bake keeps real shadows and occlusion, averaged over 8 frames of the hair's Wind (plain: `bake_visibility = False` on the theme). This works because `migrations/07` removed the faces buried in other strands or the head, which used to bake black, and `migrations/09` the inward-facing copies of the hair's surface (the stray black triangle). The theme's collection also softens the bake (`migrations/10`): shadows at 80%, none round the glowing eyes or on the neck the collar hides at rest (it shows when the head looks up), and faces too thin for their texels (brow-plate sides, steps along strands) filled from their neighbours, as they baked as dashed dark lines. The older camera-weighted bake with an unshadowed fallback is still in `themes.py`. The eyes' cups take the theme's bake; the glow takes its eye colour. On the way the lit head blends to the bake (`headLook.uTheme` in `patchHeadMaterial`); once there, the head draws with unlit materials of the bake (`headThemeMeshes`), cheaper than the lit ones. Eye and collar colours come from the theme's Blender materials. The room is still themed in code: the background turns ivory (`uLight*`), the grade steps aside, the scene's type turns to ink, the glass shading and grain ease off, Work's veil turns the room's ivory, and the nav, strips, Work's headings and the copy of About and Contact turn to ink (the copy by overriding the text tokens, and `color`, on those sections in `styles.css`; the curtains logo through its wrapper `.curtains-logo-ink`, as its reveal animates its own filter). Section 2's words are left alone: `sceneText.js` reads their page colours and inks them in the shader. The head's mouth cavity is a patch in each theme's face texture (`headlib.MOUTH_PATCH`); a bake repaints it with the theme collection's `bake_mouth_colour`.
- The glass and the scene's type read a depth pass of the whole scene (`animate._depthRT`, drawn with a depth material that ignores each mesh's own `depthWrite`). A plane of colour (or a spark) added to the scene must be hidden during that pass, as light mode's floor (`_lightFog`) and the embers are, or everything after the glass stops at its edge.
- On touch devices nothing fixed reaches under Safari's bars on iOS 26; Safari paints those areas in the background colour of a full-width fixed element at the edge (`.screen-edge__tint`, see `screenEdges.js`). Keep other full-width fixed elements with a background colour off the top and bottom edges, or they take over that colour.
- Console helpers: `window.__perfDebug` (`status`, `forceBucket()`, `forceTier()`), `window.reededParams`, `window.updateReeded()`, `window.__embers.status`.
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
