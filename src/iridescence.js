// The red room: what section 2 turns the scene into (sceneTheme.js says where and how much; main.js applies it). The
// code calls it iridescent, after the look it replaced.
//
// Three colours and one prism. The home screen's red light leaks from behind the head; scrolling shows what it comes from:
// a hard-edged sun rises behind the shoulders, frames the head as in an eclipse, and grows until the whole room is one
// vermilion. The head is black lacquer in it. It mirrors what a studio would hold (iridStudio): the dark where the camera
// stands, so what faces us is black; the red room on every plane that turns away; and cool white lamps, a softbox over the
// brow and a tall strip at each side, the only cold light but for the eyes. The softbox lights both halves of the
// brow, brighter on the left: one dark half was turned down. The nose is kept out of the lamps a little, and a soft light
// low in front reaches the lips and the chin. White carries the shape: hot and crisp on whatever turns away from us (the sides
// of the face, the sweater's rim), so the outline stands white against the red wall. Red fills in beside it: two strong red
// lamps at the sides (iridSides), as dark mode's red key lights, on the broad planes between the white and the black. Where
// both strike, white wins; added up they made a milky pink. The spectrum is in one place only: the hair turns to clear glass toward the
// strands' ends (aTip), and the words, which stand behind it, show through, bent and parted into colours.
// (The look before this, a rainbow on the hair, the face, the letters and the sweater alike in a deep blue room, was as dark
// and as blue as the home screen: it read as a change of tint, and nothing in it led.)
//
// It is cheaper to draw than dark mode: no scene lights, one painted texture (and the face's shadow mask), a few dozen
// operations.
//
// The sun is a disc (uIridZone, iridZoneAt; main.js SUN moves it with the scroll). The room is cut by its edge, with a
// corona outside it; the head's light follows behind the edge, so for a while the head stands dark-lit against the disc
// with the sun on its edges. The lit head works the look out itself where that has reached (main.js patchHeadMaterial);
// once it has covered everything, the head draws with the materials made here (createIridMaterial), which do only this.
import { filletOf, filletGLSL, FILLET_VERTEX_PARS, FILLET_VERTEX_MAIN } from './edgeFillet.js';
import { BRUSH_VERTEX_PARS, BRUSH_VERTEX_MAIN, brushGLSL, brushUniforms } from './brushedMetal.js';
import * as THREE from 'three';
import { IRID_COVER_GLSL, REED_RELIEF_GLSL, IRID_ROOM_GLSL } from './iridGLSL.js';
export { IRID_COVER_GLSL, REED_RELIEF_GLSL, IRID_ROOM_GLSL };

// Shared by everything that draws the look (main.js sets them each frame).
export const iridUniforms = {
  uIridOn: { value: 0 },      // how much of the picture it has: 0 none, 1 part (an edge is on screen), 2 all
  uIridZone: { value: new THREE.Vector4(0, 0, 0, 1) }, // the sun: its middle (x from the screen's middle, y from the bottom), its radius (screen heights), how far the head's light lags its edge (0..1)
  uIridPick: { value: new THREE.Vector4(0, 1, 0, 1) },     // what the switch says: before (xy) and after (zw) the change under way
  uIridTurn: { value: 1 },    // that change's progress, 0..1
  uIridShift: { value: 0 },   // how far the scroll has carried the studio's lights up (screens)
  uIridReed: { value: 0.02 }, // a reed's width, in screen heights, while the room draws the reeds itself; 0 while the glass does (main.js)
  uIridTime: { value: 0 },    // s: the lights' drift
  uEyeSun: { value: -1 },     // the eyes' share of the sun's light: 0..1 as a whole (a short fade: main.js, updateEyeSwap), -1 by its edge
  uIridRes: { value: new THREE.Vector2(1, 1) },        // the drawing buffer, px (gl_FragCoord's space)
  uIridHead: { value: new THREE.Vector3(0, 17, 11) },  // the head's middle (world x, y) and half its height
  uIridLight: { value: new THREE.Vector2(-0.4, 0.8) }, // the moving light's place on screen, -1..1
  uDawn: { value: new THREE.Vector4(-10, 0.3, 1, 0) }, // Contact's other mode coming up (dawn.js): its edge, its softness, what it brings (1 light, 0 dark), and as uIridOn
  uTextLayer: { value: null },                         // section 2's words, as the glass hair sees them (sceneText.js)
  uTextOn: { value: 0 },                               // 1 when the layer holds them this frame
  uTextUnit: { value: new THREE.Vector3(0.01, 0.01, 8) }, // the layer: how much of it one world unit covers (across, up), and its height as a power of two (main.js)
};

const f = (x) => Number(x).toFixed(4);

/** Where the lamps are: the scroll's part and the cursor's. */
export const IRID_LIGHT_GLSL = /* glsl */`
  uniform float uIridShift;
  uniform vec2 uIridLight;
`;

// The red lamps at the sides, low by the jaw: they rake over the cheeks, the neck and the strands (the sweater has a light of its own, above) as dark mode's
// red key lights do, and leave what faces us black. The wall behind is red too, so they part from it by value: hotter than
// the wall where they strike full on, crimson and then black as they run out, and the white along the outline stands between
// them and the wall. As one flat red they melted into it; alone, without the white, they made the head darker than before.
//   at      where the right one stands (half head heights from the head's middle: x right, y up, z to the camera)
//   left    the left one: how much higher it stands, how strong it is (the right one is 1)
//   carry   how far the scroll carries them up with the other lamps, how far the cursor's height moves them
//   glare   how much brighter they are where the lacquer mirrors them
//   deep, hot  their colour: where they just reach, and what a full strike adds (the grade turns it a little to orange: more
//           green than this and it is amber)
export const IRID_SIDES = { at: [1.55, -0.70, 0.20], left: [0.15, 0.8], carry: [0.6, 0.12], glare: 1.0, deep: [1.10, 0.020, 0.040], hot: [0.12, 0.35, 0.18] };
const v3 = (a) => `vec3(${a.map(f).join(', ')})`;

/** The studio. Needs IRID_COVER_GLSL and IRID_LIGHT_GLSL before it. */
export const IRID_STUDIO_GLSL = /* glsl */`
  // How soft the lamps look in this pixel (across the reflection): where the surface turns fast (the rounded edges, a strand
  // seen side on), one pixel mirrors a wide part of the studio, and a sharp lamp came and went between two of them as a row
  // of dots. n: the normal before the brushed grooves. Call it outside any branch.
  float iridSoft = 0.0;
  float iridSoftness(vec3 n) { return min(1.4 * length(fwidth(n.xy)), 0.6); }
  // A softbox: a rectangle of light, c its middle and h its half size across the reflection, e how soft its edge is.
  float iridBox(vec2 q, vec2 c, vec2 h, float e) {
    e += iridSoft; // (and as much light in all, narrower than that or not)
    vec2 a = (1.0 - smoothstep(h - e, h + e, abs(q - c))) * min(h / (0.5 * e), 1.0);
    return a.x * a.y;
  }
  // What the lacquer mirrors, r the reflected view (the camera looks down -z). In front of it, where the camera stands, the
  // studio is dark; the red room is behind and all round, so whatever turns away from the camera takes its colour, and what
  // faces down takes it from the floor. Two lamps, both a cool white, the only cold light in the picture: a large softbox
  // high on the left and a tall, narrow one on the right. The scroll carries them up over the head and the cursor leans them.
  vec3 iridRed(vec3 r) {
    float side = 1.0 - smoothstep(-0.80, 0.25, r.z), floorLight = 1.0 - smoothstep(-1.0, -0.25, r.y);
    return vec3(1.00, 0.085, 0.055) * (0.80 * side + 0.17 * floorLight * (1.0 - side));
  }
  vec2 iridAim(vec3 r) { return vec2(r.x - 0.22 * uIridLight.x, r.y - 0.65 * uIridShift - 0.10 * (uIridLight.y - 0.8)); }
  // wall: how much of the red room it mirrors, of 1 (little on the face: as flat patches of the wall's own red it cut holes in
  // the head, and the red lamps model it instead). strips: how bright the two tall lamps are here, 0..1.
  vec3 iridStudio(vec3 r, float wall, out float strips) {
    vec2 q = iridAim(r);
    vec3 c = vec3(0.012, 0.010, 0.014) + wall * iridRed(r);
    // the softbox is brightest at its upper left and falls off across itself, as a real one does, so no plane is flat
    float lamp = iridBox(q, vec2(0.0, 0.74), vec2(0.90, 0.42), 0.18) * (0.66 - 0.34 * q.x + 0.12 * q.y);
    c = mix(c, vec3(0.80, 0.88, 1.0), clamp(1.18 * lamp, 0.0, 1.0));
    strips = 0.80 * iridBox(q, vec2(0.70, 0.02), vec2(0.13, 0.62), 0.09) + 0.55 * iridBox(q, vec2(-0.76, -0.12), vec2(0.10, 0.50), 0.08);
    return mix(c, vec3(0.90, 0.93, 1.0), min(strips, 1.0));
  }
  // The same lamps seen through a prism, for the hair: white in the middle, with a hot, narrow core, the spectrum along their
  // edges. lamps: how bright they are here.
  vec3 iridPrism(vec3 r, float core, out float lamps) {
    vec2 q = iridAim(r);
    vec2 w = vec2(0.13, 0.09), wide = sqrt(w * w + iridSoft * iridSoft); // (the same light, spread)
    vec2 v = vec2(0.05, 0.04), thin = max(v, vec2(iridSoft)), at = vec2(q.y - 0.52 + 0.10 * r.x, q.x - 0.60), h = at / thin;
    float tall = smoothstep(-0.8, -0.4, q.y) * (1.0 - smoothstep(0.6, 0.9, q.y));
    vec3 c = 1.15 * w.x / wide.x * iridStrip(at.x, wide.x, 0.035).bgr + 0.9 * w.y / wide.y * tall * iridStrip(at.y, wide.y, 0.03);
    c += core * dot(v / thin * exp(-h * h), vec2(1.0, tall)) * vec3(0.90, 0.95, 1.0);
    lamps = max(c.r, max(c.g, c.b));
    return c + vec3(0.012, 0.010, 0.014) + iridRed(r);
  }
  // The red lamps (IRID_SIDES): how strongly they strike a surface n at P (half head heights from the head's middle), and the
  // colour that makes. glare: how much of the lamp itself it mirrors, 0..1. A surface is lit by the one it turns to, and the
  // two run into each other where it turns to neither, so it is the work of one lamp.
  float iridSides(vec3 n, vec3 P, float glare) {
    float s = clamp(3.0 * n.x, -1.0, 1.0), left = 0.5 - 0.5 * s;
    vec3 L = ${v3(IRID_SIDES.at)} * vec3(s, 1.0, 1.0) - P;
    L.y += ${f(IRID_SIDES.left[0])} * left + ${f(IRID_SIDES.carry[0])} * uIridShift + ${f(IRID_SIDES.carry[1])} * (uIridLight.y - 0.8);
    float d2 = dot(L, L);
    L *= inversesqrt(d2);
    float d = dot(n, L), h = max(d + n.z, 0.0);
    h = h * h / max(2.0 + 2.0 * L.z, 1e-3); // (the half vector's cosine, squared: we look along z)
    d = max(d, 0.0);
    float h4 = h * h * h * h;
    return (1.0 - ${f(1 - IRID_SIDES.left[1])} * left) * d * d * (1.0 + ${f(IRID_SIDES.glare)} * glare * h4 * h) / (0.45 + d2);
  }
  vec3 iridHot(float e) {
    float x = 1.0 - exp(-1.6 * e), x2 = x * x;
    return ${v3(IRID_SIDES.deep)} * x + ${v3(IRID_SIDES.hot)} * x2 * x2;
  }
`;

// Per material:
//   near     how much a flat facet's reflection changes across it (a near room rather than one at infinity)
//   lift     how much of the reflection the painted metal's darkest parts keep (its lightest keep all of it)
//   body     the painted metal itself, in a cool grey: what is left to see where nothing is mirrored
//   nose     (face)  how far the nose is kept out of the lamps: it stands nearest, and lit it led the whole picture
//   mouth    (face)  a soft light low in front, for the lips and the chin, whose paint is dark and faces away from the lamps:
//            where it stands (in half head heights from the head's middle: x right, y up, z to the camera), how strong
//   cavity   (face)  paint this dark on something that faces up is a hollow (the nostrils): it mirrors nothing
//   rim      the red room along the edges, where the surface turns away
//   wall     (face)  how much of the red room it mirrors, of 1
//   side     (face, hair)  how strong the red lamps at the sides are on it (IRID_SIDES)
//   outline  how much of them is left on what turns away from us, along the outline: that is the white's
//   white    (face)  the white light on what turns away from us. turn: from how far (the normal's z: whole .. gone; so a flat
//            plane is white all over and a round one runs out into the red), reach: how far up and down it goes from the
//            cheekbones (half head heights), left: the left side's share of the right's, gain: how bright, words: how much
//            brighter where section 2's words stand behind it
//   core     (hair)  the white core of the lamps in the strands
//   root, glass (hair)  how solid it is by the scalp and at the strands' ends: 1 lacquer, 0 clear
//   refract  (hair)  how far a strand bends what is behind it, as a share of the screen's height at its edges
//   satin    (sweater)  its own quiet light: on the body, along the shoulders
//   room     (sweater)  the red room's light on the cloth, more the further it turns from us: its volume
//   above    (sweater)  a dim red light from above on the shoulders: on the front by how far it looks up, on the front's sides
//            by the bend, which look up less, and on the trim, which has most of its light from the room
//   sheen    (sweater)  the white line along its rim, unbroken, with or without words
//   fade     (sweater)  where that line is gone and where it is whole, down the shoulders (head heights: 0 is about the
//            screen's foot on a desktop, 0.12 the shoulders' bend, 0.35 the collar's top)
//   letters  (sweater)  the light of section 2's words, which stand behind it: what turns away from us toward them mirrors them,
//            so it comes as they are written, slides along the edges with the scroll and the head, and goes with them.
//            reach: how far behind the surface they seem to stand (world units; the head is about 22 tall), blur: how soft
//            their reflection is (a share of the screen's height), gain: how bright
export const IRID = {
  Face: { near: 0.42, lift: 0.34, body: 0.17, rim: 0.10, wall: 0.12, side: 4.5, outline: 0.30, white: { turn: [0.16, 0.46], reach: [0.80, 0.44], left: 0.85, gain: 0.85, words: 0.20 }, nose: 0.60, mouth: { at: [-0.55, -0.9, 1.7], from: 0.45, gain: 0.42 }, cavity: [0.24, 0.38] },
  Hair: { near: 0.30, lift: 0.50, body: 0.06, rim: 0.60, side: 4.0, core: 0.45, root: 0.985, glass: 0.12, refract: 0.045 },
  Sweater: { satin: [0.030, 0.085], room: 1.10, above: [0.35, 0.28, 0.12], sheen: 0.85, fade: [0.05, 0.25], letters: { reach: 9, blur: 0.090, gain: 0.16 } },
};

/** The surface (per material key). Needs IRID_COVER_GLSL, IRID_LIGHT_GLSL and IRID_STUDIO_GLSL before it. */
export function iridSurfaceGLSL(key) {
  const p = IRID[key] || IRID.Face;
  const glass = p.glass !== undefined;
  return /* glsl */`
  ${glass ? `#define IRID_GLASS ${f(p.glass)}\n  #define IRID_ROOT ${f(p.root)}\n  #define IRID_REFRACT ${f(p.refract)}` : ''}
  uniform sampler2D uTextLayer;
  uniform float uTextOn;
  uniform vec3 uTextUnit;
  #if __VERSION__ >= 300
    #define IRID_TEXT_LOD(p, l) textureLod(uTextLayer, p, l)
  #else
    #define IRID_TEXT_LOD(p, l) texture2D(uTextLayer, p)
  #endif
  float iridIn = 9.0;    // (sweater, desktop) how far this is from the trim's line (model units): edgeFillet.js's data
  float iridLine = 0.0; // (sweater, desktop) its rim, 0..1, before the edge's rounding: filletRim() (edgeFillet.js)
  vec3 iridPlain; // the normal before the brushed grooves tilt it: they broke the words' reflection into specks
  // Section 2's words, off world units away on the screen, blurred (blur: a share of the screen's height): premultiplied.
  vec4 iridLetters(vec2 off, float blur) {
    return IRID_TEXT_LOD(gl_FragCoord.xy / max(uIridRes, vec2(1.0)) + off * uTextUnit.xy, max(uTextUnit.z + log2(blur), 0.0));
  }
  uniform vec3 uIridHead;
  varying vec3 vIridRest; // the surface's place on the head at rest (head heights): it stays on the surface
  varying vec3 vIridW;    // world
  varying float vTip;     // hair: 0 by the scalp .. 1 at the strands' ends
  float iridStreak = 0.0; // the brushed streaks' level here, -0.5..0.5 (desktop)
  // paint: dark mode's texel (as shown, 0..1); shadow: its hand-made shadow, 0..1; n: the view-space normal, toward the
  // camera. Returns premultiplied colour and coverage.
  ${p.satin ? `vec4 iridSurface(vec3 paint, float shadow, vec3 n, float tip) {
    // black satin. The red room behind and all round lights it by how far it turns from us, which draws its volume: a trace
    // of it on the chest, deep red over the shoulders and round the collar. It comes from behind, so it fades as the cloth
    // comes forward (flat, the shoulders' front looked like piping); less toward the floor too, and by the neck, where the
    // head and the hair stand in its way
    float open = mix(1.0, 0.42, smoothstep(1.0, 7.5, vIridW.z)) * mix(0.40, 1.0, smoothstep(-3.0, 6.0, vIridW.y))
      * mix(0.55, 1.0, smoothstep(3.0, 9.0, abs(vIridW.x - uIridHead.x)));
    float y = 2.0 * n.z * n.y + 1.6 * (vIridW.y - 6.0) / uIridHead.z + 0.5 * iridStreak;
    vec3 c = vec3(0.72, 0.70, 0.78) * (${f(p.satin[0])} * smoothstep(-1.2, 0.4, y) + ${f(p.satin[1])} * smoothstep(0.35, 1.3, y)) * (1.0 + 0.8 * iridStreak);
    c += ${f(p.room)} * pow(1.0 - min(abs(n.z), 1.0), 1.25) * (0.70 + 0.30 * n.y) * open * (1.0 + 0.5 * iridStreak) * vec3(1.0, 0.060, 0.075);
    // One dark garment: light falls on it from the top edge down, the front no brighter than the trim above it, the chest and
    // the collar black. It goes by how far the cloth looks up, so nothing gathers anywhere. (The red lamps, which stand by the
    // shoulders, made a hot plate of the front's corners, with a hard step to the trim.)
    float px = abs(vIridW.x - uIridHead.x) / uIridHead.z, front = smoothstep(1.0, 5.0, iridIn), up = smoothstep(0.30, 0.72, iridPlain.y);
    float aside = smoothstep(0.06, 0.24, 1.0 - iridPlain.z) * smoothstep(0.08, 0.32, iridPlain.y);
    c += (${f(p.above[0])} * up * mix(${f(p.above[2])}, up, front) + ${f(p.above[1])} * aside * front) * open * smoothstep(0.28, 0.72, px)
      * (1.0 + 0.6 * iridStreak) * vec3(1.0, 0.060, 0.070);
    float away = 1.0 - smoothstep(0.17, 0.37, abs(iridPlain.z)); // the rim alone: over the shoulders and round the collar the cloth faces us by 0.19 at most, the trim's front by 0.39 or more
    // the rim's own light: one unbroken line from the collar over the shoulders, as dark mode's red one is, since it
    // asks only how far the cloth turns from us; the words brighten it where they stand behind it
    // (iridLine carries it on where the turned cloth is thinner than a pixel, and lets it fade softly into the front)
    // It dies away down the shoulders, as dark mode's does: whole by the collar, gone just past their bend
    away = max(away, iridLine) * smoothstep(${f(p.fade[0])}, ${f(p.fade[1])}, vIridRest.y);
    away *= smoothstep(0.09, 0.19, abs(vIridRest.x + 0.015)); // (and round the collar, before its front)
    float line = ${f(p.sheen)} * away * (0.60 + 0.45 * smoothstep(0.3, 1.0, away)); // (a hot core, so it is crisp)
    if (uTextOn > 0.5 && away > 0.0) line += ${f(p.letters.gain)} * away * iridLetters(iridPlain.xy * ${f(p.letters.reach)}, ${f(p.letters.blur)}).a;
    c = c * (1.0 - 0.85 * away) + line * (1.0 + 0.25 * iridStreak) * vec3(1.0, 0.93, 0.90); // (the words' warm white; most of the room's red gives way under it, or it was pink)
    return vec4(c, 1.0);
  }` : p.nose ? `vec4 iridSurface(vec3 paint, float shadow, vec3 n, float tip) {
    float lum = dot(paint, vec3(0.25, 0.55, 0.20));
    vec3 P = vec3(vIridW.xy - uIridHead.xy, vIridW.z) / uIridHead.z;
    vec3 q = vIridRest; // the nose, on the head itself, so its shade turns with it
    float flag = 1.0 - ${f(p.nose)} * (1.0 - smoothstep(0.045, 0.095, abs(q.x + 0.015))) * smoothstep(0.63, 0.655, q.y) * (1.0 - smoothstep(0.80, 0.86, q.y));
    vec3 r = vec3(2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0);
    r.xy += ${f(p.near)} * P.xy;
    float k = ${f(p.lift)} + ${f(1 - p.lift)} * lum;
    float strips;
    vec3 c = iridStudio(r, ${f(p.wall)}, strips) * k * flag * (1.0 + 0.5 * iridStreak);
    c += ${f(p.body)} * pow(lum, 1.4) * flag * (1.0 + 0.8 * iridStreak) * vec3(0.80, 0.84, 1.0);
    vec3 A = ${v3(p.mouth.at)} - P;
    c += ${f(p.mouth.gain)} * smoothstep(${f(p.mouth.from)}, 1.0, dot(n, normalize(A))) / (1.0 + 0.8 * dot(A, A)) * k * flag * (1.0 + 0.8 * iridStreak) * vec3(0.86, 0.90, 1.0);
    float F = pow(1.0 - clamp(abs(n.z), 0.0, 1.0), 3.0);
    c += ${f(p.rim)} * F * vec3(1.0, 0.20, 0.08);
    // The red lamps at the sides, in dark mode's own painted shadows, and over them the white: the strips, and the light on
    // whatever turns away from us. White takes red's place rather than adding to it, and quickly: a broad mix of the two is
    // a milky pink.
    float facing = iridPlain.z; // before the grooves tilt it
    vec3 hot = iridHot(${f(p.side)} * iridSides(n, P, 1.0) * (0.10 + 0.90 * smoothstep(0.0, 0.5, lum)) * mix(1.0, flag, 0.7)
      * mix(${f(p.outline)}, 1.0, smoothstep(0.14, 0.52, facing)) * (1.0 + 0.9 * iridStreak));
    c = c * (1.0 - 0.9 * min(1.3 * hot.r, 1.0)) + hot;
    float turn = 1.0 - smoothstep(${f(p.white.turn[0])}, ${f(p.white.turn[1])}, facing), up = P.y - 0.65 * uIridShift;
    if (turn > 0.0) {
      up /= up > 0.0 ? ${f(p.white.reach[0])} : ${f(p.white.reach[1])};
      float words = uTextOn > 0.5 ? iridLetters(iridPlain.xy * 12.0, 0.05).a : 0.0;
      turn *= exp(-up * up) * (n.x > 0.0 ? 1.0 : ${f(p.white.left)}) * (${f(p.white.gain)} + ${f(p.white.words)} * words);
    }
    strips *= 1.0 - smoothstep(0.50, 0.70, facing); // (toward us they stay as soft as they are: made hot, they broke into glints)
    float white = max(0.95 * strips, turn) * mix(k, 1.0, 0.45) * mix(1.0, flag, 0.8) * (1.0 + clamp(iridStreak, -0.4, 0.4) * smoothstep(0.20, 0.40, facing)); // (seen edge on, the grooves were rows of dots in it)
    float w = smoothstep(0.24, 0.56, white);
    c = mix(c, mix(vec3(1.0, 0.34, 0.22), vec3(0.93, 0.96, 1.0), w * w) * (0.45 + 0.75 * white), w); // (through a hot red, not pink: as the head turns, a whole cheek is half way)
    c *= 1.0 - 0.80 * shadow;
    c *= 1.0 - (1.0 - smoothstep(${f(p.cavity[0])}, ${f(p.cavity[1])}, lum)) * smoothstep(0.05, 0.40, n.y);
    return vec4(c, 1.0);
  }` : `vec4 iridSurface(vec3 paint, float shadow, vec3 n, float tip) {
    float lum = dot(paint, vec3(0.25, 0.55, 0.20));
    vec3 r = vec3(2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0);
    vec3 P = vec3(vIridW.xy - uIridHead.xy, vIridW.z) / uIridHead.z;
    r.xy += ${f(p.near)} * P.xy;
    float lamps;
    vec3 c = iridPrism(r, ${f(p.core)}, lamps) * (${f(p.lift)} + ${f(1 - p.lift)} * pow(lum, 0.6)) + ${f(p.body)} * lum * vec3(0.80, 0.84, 1.0);
    float F = pow(1.0 - clamp(abs(n.z), 0.0, 1.0), 3.0);
    c += ${f(p.rim)} * F * mix(vec3(1.0, 0.20, 0.08), vec3(1.0, 0.92, 0.88), tip); // red by the scalp, a white edge on the glass
    // the red lamps: little on the glass, which has its prism, and nothing on the white and violet lights (it dulled them)
    c = max(c, iridHot(${f(p.side)} * iridSides(n, P, 0.8) * (0.35 + 0.65 * lum) * (1.0 + 0.7 * iridStreak) * (1.0 - smoothstep(0.02, 0.30, lamps))) * (1.0 - 0.75 * tip));
    c *= 1.0 - 0.85 * shadow;
    float a = 1.0;
    #ifdef IRID_GLASS
    a = mix(IRID_ROOT, IRID_GLASS, smoothstep(0.0, 0.85, tip));
    a = mix(a, 1.0, 0.5 * F);
    c *= mix(a, 1.0, 0.6); // glass is mostly its reflection: the lacquer's body thins with it, its lights don't
    #endif
    return vec4(c, a);
  }`}
  // The passing light's edge on the metal (edge: its spectrum there): most where the surface turns away.
  vec3 iridEdgeLight(vec3 n, vec3 edge) { return edge * (0.05 + 1.1 * pow(1.0 - clamp(abs(n.z), 0.0, 1.0), 2.0)); }
  #ifdef IRID_GLASS
  // What a clear strand shows of what is behind it (c: the strand, premultiplied), bent by its normal, more at its
  // edges and where it is clearer, red, green and blue a little apart: section 2's words run into the spectrum along
  // it.
  vec4 iridThroughGlass(vec4 c, vec3 n, float tip) {
    if (c.a > 0.985) return c;
    vec2 res = max(uIridRes, vec2(1.0)), s = gl_FragCoord.xy / res;
    float asp = res.x / res.y;
    vec2 off = n.xy * IRID_REFRACT * (0.45 + 0.55 * tip); // (screen heights)
    vec4 t = vec4(0.0);
    if (uTextOn > 0.5) {
      vec2 o = off * vec2(1.0 / asp, 1.0);
      vec4 tr = IRID_TEXT_LOD(s - o * 1.11, 0.0), tg = IRID_TEXT_LOD(s - o, 0.0), tb = IRID_TEXT_LOD(s - o * 0.89, 0.0);
      t = vec4(tr.r * tr.a, tg.g * tg.a, tb.b * tb.a, (tr.a + tg.a + tb.a) / 3.0);
    }
    float k = 1.0 - c.a;
    c.rgb += k * t.rgb;
    c.a += k * t.a;
    return c;
  }
  #endif
  `;
}

/**
 * The eyes in this light: the whole eye alight, white where it looks and coloured toward the corners. It is worked out for
 * each pixel on a ball that fills the socket (main.js, placeEyes), whatever surface of the eye the pixel is on, so the
 * white narrows as the eye turns from the camera and slides round the ball with the gaze.
 * Lengths are in the model's units (head_v2.blend: an eye's opening is 2.1 by 0.9): the ball's radius, the iris's (what the
 * white is measured in) and how far that stands off the ball.
 */
export const IRID_EYE = { ball: 1.04, iris: 0.36, lift: 0.03 };
/** The bloom round them (only the eyes bloom): less than dark mode's. */
export const IRID_BLOOM = 1.7;
export const IRID_EYE_VERTEX_PARS = /* glsl */`
  uniform vec4 uEyeBall[2]; // each eye's ball: its middle (view space), its radius
  uniform vec4 uEyeIris[2]; // its iris: its middle (view space), its radius
  uniform vec3 uEyeDir[2];  // where it looks
  uniform float uEyeMid;    // between the two eyes, in the mesh's own x
  varying vec4 vEyeAt;      // this point from the ball's middle (its radii) and from the iris's (its radii)
  varying vec3 vEyeDir;
`;
export const IRID_EYE_VERTEX_MAIN = /* glsl */`
  {
    vec4 eb = position.x < uEyeMid ? uEyeBall[0] : uEyeBall[1], er = position.x < uEyeMid ? uEyeIris[0] : uEyeIris[1];
    vEyeAt = vec4((mvPosition.xy - eb.xy) / eb.w, (mvPosition.xy - er.xy) / er.w);
    vEyeDir = position.x < uEyeMid ? uEyeDir[0] : uEyeDir[1];
  }
`;
export const IRID_EYE_GLSL = /* glsl */`
  uniform float uEyeGlow; // the breath, and the lasers
  uniform float uEyeSun;
  varying vec4 vEyeAt;
  varying vec3 vEyeDir;
  // How far this light has the eye. On the way into section 2 and back the eye changes as a whole.
  float iridEyeCover(vec2 frag) {
    vec3 edge = vec3(0.0);
    if (uEyeSun < 0.0) return iridCover(frag, 0.07, edge);
    return uIridOn < 0.5 ? 0.0 : iridCoverOf(frag, 0.07, uEyeSun, edge);
  }
  vec3 iridEye() {
    // from where it looks: a circle seen at an angle, so a place on screen is drawn out along the way it leans
    vec2 e = vEyeAt.zw;
    float nz = max(vEyeDir.z, 0.25), l = length(vEyeDir.xy);
    vec2 lean = l > 1e-4 ? vEyeDir.xy / l : vec2(1.0, 0.0);
    float r = length(vec2(dot(e, lean) / nz, dot(e, vec2(-lean.y, lean.x))));
    vec3 tint = mix(vec3(0.22, 0.50, 1.0), vec3(0.30, 0.86, 1.0), smoothstep(-0.9, 0.9, dot(e, vec2(0.75, 0.15) + 0.55 * uIridLight)));
    // white there, taking on colour toward the corners, the upper lid's shade on it
    return uEyeGlow * mix(tint * 1.1, vec3(1.0), 0.12 + 0.88 * exp(-r * r / 1.9)) * (1.15 - 0.40 * smoothstep(0.8, 3.0, r))
      * (1.0 - 0.30 * smoothstep(0.26, 0.46, vEyeAt.y));
  }
`;

/** How far behind the sun's edge a point of the head turns (screen heights): what faces down turns first. */
export const IRID_LAG = '(0.24 + 0.08 * iN.y)';

// The vertex side, for the lit materials' patch and the iridescent materials alike (after project_vertex).
export const IRID_VERTEX_PARS = /* glsl */`
  uniform vec3 uRestScale;
  uniform vec3 uRestFrom;
  varying vec3 vIridRest;
  varying vec3 vIridW;
  varying float vTip;
  #ifdef IRID_TIP
  attribute float aTip;
  #endif
`;
export const IRID_VERTEX_MAIN = /* glsl */`
  vIridRest = position * uRestScale + uRestFrom;
  vIridW = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #ifdef IRID_TIP
  vTip = aTip;
  #else
  vTip = 0.0;
  #endif
`;

/** The uniforms that place a surface on the head at rest: its positions are quantized, undone by its node's transform. */
export function restUniforms(mesh) {
  return {
    uRestScale: { value: mesh.scale.clone().divideScalar(24) }, // the head is about 24 units tall
    uRestFrom: { value: mesh.position.clone().divideScalar(24) },
  };
}

/**
 * The material a part of the head draws with once the light has covered everything.
 * @param {object} o
 * @param {THREE.Mesh} o.mesh        its mesh (skinned)
 * @param {string} o.key             Face, Hair or Sweater
 * @param {THREE.Material} o.lit     its own material: its painted map (with its transform) and its side
 * @param {THREE.Texture} [o.shadow] the face's shadow mask
 * @param {object} [o.brush]         its brushed metal's settings (brushedMetal.js BRUSH)
 * @param {object} [o.extra]         more uniforms
 */
export function createIridMaterial({ mesh, key, lit, shadow = null, brush = null, body = null }) {
  const glass = IRID[key] && IRID[key].glass !== undefined;
  const map = lit.map;
  map.updateMatrix();
  const uniforms = {
    ...iridUniforms, ...restUniforms(mesh),
    map: { value: map },
    uvTransform: { value: map.matrix.clone() },
  };
  const defines = { USE_UV: '' };
  if (glass) defines.IRID_TIP = '';
  if (shadow) { defines.IRID_SHADOW = ''; uniforms.shadowMask = { value: shadow }; }
  if (body) uniforms.uBody = body;
  const fillet = filletOf(mesh, key); // its edges rounded (edgeFillet.js)
  if (brush) {
    defines.IRID_BRUSH = '';
    Object.assign(uniforms, brushUniforms(map));
  }
  const vertexShader = /* glsl */`
    #include <common>
    #include <uv_pars_vertex>
    #include <skinning_pars_vertex>
    ${IRID_VERTEX_PARS}
    ${fillet ? FILLET_VERTEX_PARS : ''}
    varying vec3 vIridN;
    #ifdef IRID_BRUSH
    ${BRUSH_VERTEX_PARS}
    varying vec3 vIridView;
    #endif
    void main() {
      #include <uv_vertex>
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <defaultnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      #include <project_vertex>
      vIridN = normalize(transformedNormal);
      ${fillet ? FILLET_VERTEX_MAIN : ''}
      ${IRID_VERTEX_MAIN}
      #ifdef IRID_BRUSH
      ${BRUSH_VERTEX_MAIN}
      vIridView = -mvPosition.xyz;
      #endif
    }`;
  const fragmentShader = /* glsl */`
    #include <common>
    #include <uv_pars_fragment>
    uniform sampler2D map;
    varying vec3 vIridN;
    ${IRID_COVER_GLSL}
    ${IRID_LIGHT_GLSL}
    ${IRID_STUDIO_GLSL}
    ${iridSurfaceGLSL(key)}
    ${fillet ? filletGLSL(fillet) : ''}
    #ifdef IRID_SHADOW
    uniform sampler2D shadowMask;
    #endif
    #ifdef IRID_BRUSH
    varying vec3 vIridView;
    ${brush ? brushGLSL(brush) : ''}
    #endif
    void main() {
      vec3 n = normalize(vIridN) * (gl_FrontFacing ? 1.0 : -1.0);
      ${fillet ? 'n = filletRound(n, gl_FrontFacing ? 1.0 : -1.0);' : ''}
      vec3 paint = texture2D(map, vUv).rgb;
      iridPlain = n;
      iridSoft = iridSoftness(n);
      ${fillet && fillet.sheen ? 'iridLine = filletRim(vIridN); iridIn = vFillet.w;' : ''}
      #ifdef IRID_BRUSH
      {
        vec2 bt = brushReadLacquer();
        iridSoft += brushUnseen();
        n = brushTiltLacquer(n, bt, -vIridView);
        iridStreak = bt.x;
        paint *= 1.0 + ${(brush ? brush.colour : 0).toFixed(3)} * bt.x;
      }
      #endif
      float shadow = 0.0;
      #ifdef IRID_SHADOW
      shadow = texture2D(shadowMask, vUv).r;
      #endif
      vec4 c = iridSurface(paint, shadow, n, vTip);
      ${fillet ? `c.rgb *= 1.0 + filletGlint(${fillet.lacquer.toFixed(3)}, iridStreak);` : ''}
      #ifdef IRID_GLASS
      c = iridThroughGlass(c, n, vTip);
      #endif
      gl_FragColor = c;
    }`;
  const mat = new THREE.ShaderMaterial({
    uniforms, defines, vertexShader, fragmentShader,
    side: lit.side,
    transparent: glass,
    // premultiplied: the glass adds its reflection and lets through (1 - coverage) of what is behind
    blending: glass ? THREE.CustomBlending : THREE.NormalBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    toneMapped: false,
    fog: false,
  });
  mat.extensions = { derivatives: !!(brush || fillet) };
  mat.name = 'Iridescent ' + key;
  return mat;
}

// ---------------------------------------------------------------- the hair's glass: where it is clear, and its order

/** World positions of a skinned mesh's vertices at its current pose (as the GPU skins them). */
function skinnedWorldPositions(mesh) {
  mesh.updateMatrixWorld(true);
  const sk = mesh.skeleton;
  sk.update();
  const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const bm = sk.boneMatrices, B = mesh.bindMatrix.elements;
  const P = new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse).elements;
  const out = new Float32Array(pos.count * 3);
  const w = [0, 0, 0, 0], j = [0, 0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const bx = B[0] * x + B[4] * y + B[8] * z + B[12];
    const by = B[1] * x + B[5] * y + B[9] * z + B[13];
    const bz = B[2] * x + B[6] * y + B[10] * z + B[14];
    w[0] = sw.getX(i); w[1] = sw.getY(i); w[2] = sw.getZ(i); w[3] = sw.getW(i);
    j[0] = si.getX(i); j[1] = si.getY(i); j[2] = si.getZ(i); j[3] = si.getW(i);
    let ax = 0, ay = 0, az = 0, ws = 0;
    for (let k = 0; k < 4; k++) {
      const wk = w[k];
      if (!wk) continue;
      const o = j[k] * 16;
      ax += wk * (bm[o] * bx + bm[o + 4] * by + bm[o + 8] * bz + bm[o + 12]);
      ay += wk * (bm[o + 1] * bx + bm[o + 5] * by + bm[o + 9] * bz + bm[o + 13]);
      az += wk * (bm[o + 2] * bx + bm[o + 6] * by + bm[o + 10] * bz + bm[o + 14]);
      ws += wk;
    }
    if (ws > 0) { ax /= ws; ay /= ws; az /= ws; } // the weights may be quantized (0..255)
    out[i * 3] = P[0] * ax + P[4] * ay + P[8] * az + P[12];
    out[i * 3 + 1] = P[1] * ax + P[5] * ay + P[9] * az + P[13];
    out[i * 3 + 2] = P[2] * ax + P[6] * ay + P[10] * az + P[14];
  }
  return out;
}

// How far from the scalp the hair turns clear: in the head's own units (its face is 24.2 tall in head_v2.blend;
// the hair lies from 0 to 12.5 off it, half of it within 2.3).
const TIP_FROM = 1.0, TIP_TO = 6.0, FACE_HEIGHT = 24.2;
// A strand's end that lies against the face and is clear all the same (its place at rest, world units, and its reach):
// the one that pokes out past the right jaw, a dark thorn as metal.
const CLEAR_END = { x: 5.3, y: 13.5, z: 0.7, r: 1.5 };

/**
 * Gives the hair what its glass needs, once (sceneTheme.js's prepare, as the pointer comes over the switch):
 * aTip, 0 by the scalp .. 1 at the strands' ends (by each vertex's distance from the face's surface, which runs
 * over the scalp under the hair), and sortedIndex, its triangles in the order to blend them in, one draw for all (the
 * head turns a little either way of this; the order holds well enough). Worked through in slices of a few ms, so the page never
 * stalls for it (a long task, on a phone, would show as a hitch in the scroll).
 */
export async function prepareHairGlass(hair, face) {
  const g = hair.geometry;
  if (g.userData.sortedIndex) return;
  const t0 = performance.now();
  let work = 0, slice = performance.now();
  const breathe = async () => {
    if (performance.now() - slice < 6) return;
    work += performance.now() - slice;
    await new Promise((r) => setTimeout(r, 0));
    slice = performance.now();
  };
  const hp = skinnedWorldPositions(hair);
  const fp = skinnedWorldPositions(face);
  const nf = fp.length / 3, n = hp.length / 3;
  // The face's height in the world, for the units above.
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < nf; i++) {
    const x = fp[i * 3], y = fp[i * 3 + 1], z = fp[i * 3 + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const unit = (y1 - y0) / FACE_HEIGHT || 1;
  // Nearest face vertex to each hair vertex: the face's vertices in a grid of cells (bucketed by a counting
  // sort), searched in growing shells round each hair vertex, out to TIP_TO (beyond it the glass is clear anyway).
  const cell = 1.5 * unit, inv = 1 / cell;
  const nx = Math.max(1, Math.ceil((x1 - x0) * inv) + 1), ny = Math.max(1, Math.ceil((y1 - y0) * inv) + 1), nz = Math.max(1, Math.ceil((z1 - z0) * inv) + 1);
  const start = new Uint32Array(nx * ny * nz + 1);
  const cellOf = new Uint32Array(nf);
  for (let i = 0; i < nf; i++) {
    const c = (Math.floor((fp[i * 3] - x0) * inv) * ny + Math.floor((fp[i * 3 + 1] - y0) * inv)) * nz + Math.floor((fp[i * 3 + 2] - z0) * inv);
    cellOf[i] = c;
    start[c + 1]++;
  }
  for (let c = 0; c < nx * ny * nz; c++) start[c + 1] += start[c];
  const fill = start.slice(0, -1), items = new Uint32Array(nf);
  for (let i = 0; i < nf; i++) items[fill[cellOf[i]]++] = i;
  const reach = TIP_TO * unit, maxR = Math.ceil(reach * inv) + 1;
  const tip = new Float32Array(n), P = g.attributes.position;
  for (let i = 0; i < n; i++) {
    if ((i & 1023) === 0) await breathe();
    const x = hp[i * 3], y = hp[i * 3 + 1], z = hp[i * 3 + 2];
    const cx = Math.floor((x - x0) * inv), cy = Math.floor((y - y0) * inv), cz = Math.floor((z - z0) * inv);
    let best = reach * reach;
    for (let r = 0; r <= maxR; r++) {
      // How near the nearest cell of this shell can be: once that is past the best found, stop.
      const near = Math.max(0, r - 1) * cell;
      if (near * near >= best) break;
      // The shell's cells only: its four sides in full, the top and bottom of the rest.
      for (let dx = -r; dx <= r; dx++) {
        const gx = cx + dx;
        if (gx < 0 || gx >= nx) continue;
        for (let dy = -r; dy <= r; dy++) {
          const gy = cy + dy;
          if (gy < 0 || gy >= ny) continue;
          const side = dx === -r || dx === r || dy === -r || dy === r;
          for (let dz = -r; dz <= r; dz += side ? 1 : 2 * r || 1) {
            const gz = cz + dz;
            if (gz < 0 || gz >= nz) continue;
            const c = (gx * ny + gy) * nz + gz;
            for (let k = start[c], e = start[c + 1]; k < e; k++) {
              const fi = items[k] * 3;
              const ex = fp[fi] - x, ey = fp[fi + 1] - y, ez = fp[fi + 2] - z;
              const d2 = ex * ex + ey * ey + ez * ez;
              if (d2 < best) best = d2;
            }
          }
        }
      }
    }
    const d = Math.sqrt(best) / unit;
    const s = Math.min(1, Math.max(0, (d - TIP_FROM) / (TIP_TO - TIP_FROM)));
    tip[i] = s * s * (3 - 2 * s);
    const e = Math.hypot(P.getX(i) * hair.scale.x + hair.position.x - CLEAR_END.x, P.getY(i) * hair.scale.y + hair.position.y - CLEAR_END.y,
      P.getZ(i) * hair.scale.z + hair.position.z - CLEAR_END.z) / CLEAR_END.r;
    if (e < 1) tip[i] = Math.max(tip[i], Math.min(1, 1.6 * (1 - e)));
  }
  await breathe();
  g.setAttribute('aTip', new THREE.BufferAttribute(tip, 1));
  // The far sides of the strands first, then their near sides, each back to front: by each triangle's middle, farthest
  // from the camera (lowest z) first.
  const idx = g.index, src = idx.array;
  const tris = idx.count / 3;
  const depth = new Float32Array(tris);
  const order = new Uint32Array(tris);
  for (let t = 0; t < tris; t++) {
    const a = src[t * 3] * 3, b = src[t * 3 + 1] * 3, c = src[t * 3 + 2] * 3;
    const near = (hp[b] - hp[a]) * (hp[c + 1] - hp[a + 1]) > (hp[b + 1] - hp[a + 1]) * (hp[c] - hp[a]);
    depth[t] = hp[a + 2] + hp[b + 2] + hp[c + 2] + (near ? 1e4 : 0);
    order[t] = t;
  }
  order.sort((p, q) => depth[p] - depth[q]);
  const sorted = new src.constructor(idx.count);
  for (let t = 0; t < tris; t++) {
    const s3 = order[t] * 3;
    sorted[t * 3] = src[s3]; sorted[t * 3 + 1] = src[s3 + 1]; sorted[t * 3 + 2] = src[s3 + 2];
  }
  g.userData.ownIndex = idx;
  g.userData.sortedIndex = new THREE.BufferAttribute(sorted, 1);
  work += performance.now() - slice;
  console.info(`Iridescent mode: the hair's glass prepared in ${work.toFixed(0)} ms of work (${(performance.now() - t0).toFixed(0)} ms in all)`);
}

/** Draws the hair back to front (its glass) or in its own order (opaque: the GPU skips what is hidden sooner). */
export function setHairSorted(hair, on) {
  const g = hair && hair.geometry;
  if (!g || !g.userData.sortedIndex) return;
  const want = on ? g.userData.sortedIndex : g.userData.ownIndex;
  if (g.index !== want) g.setIndex(want);
}
