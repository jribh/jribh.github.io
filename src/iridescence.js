// Iridescent light: what section 2 turns the scene into (sceneTheme.js says where and how much; main.js applies it).
//
// The same head under another light: black chrome. Its metal is dark mode's own (the same painted texture, shadow design
// and brushed grooves), but here it mirrors a dark studio with a few narrow lights in it, each seen as through a prism:
// white where it is strong, parting into the spectrum at its edges (iridStrip, iridStudio). So the colour is only ever
// in the highlights, and everything else stays black. The lights slide over the metal as the head turns, as the page
// scrolls and after the cursor. The face is the darkest of it and the most contrasted, lit as dark mode lights it: the
// brow brightest, the nose in shade, and its edges drawn by a ring of coloured lights round the head (IRID.Face.ring):
// cyan-blue and rose low at the sides, mint and gold high behind, violet from below. A large soft light opens up the right
// side (window), and two small ones low in front reach the lips and the chin, which face away from all the others (mouth). (Red on one
// side and a faint blue on the other was tried: one side went dark, the other all red. So was lighting one half only, and
// a deep blue fill from the front: flat.) The hair is the same metal by the scalp and turns to
// clear glass toward the strands' ends (aTip): the words, which stand behind it, show through, bent by each strand and
// parted into the spectrum. The sweater is black satin and the room a deep blue wall, its reeded glass only just there.
//
// It is cheaper to draw than dark mode: no scene lights, one painted texture (and the face's shadow mask), a few dozen
// operations.
//
// The change is a light that climbs the screen with the scroll (iridCover): its edge is a band of spectrum, soft, a
// little uneven, and crosses the room first, then the metal, the parts that face down before those that face up. The
// lit head works the look out itself where the light has reached (main.js patchHeadMaterial); once it has covered
// everything, the head draws with the materials made here (createIridMaterial), which do only this.
import * as THREE from 'three';

// Shared by everything that draws the look (main.js sets them each frame).
export const iridUniforms = {
  uIridOn: { value: 0 },      // how much of the picture it has: 0 none, 1 part (an edge is on screen), 2 all
  uIridZone: { value: new THREE.Vector4(-1, -1, 0.2, 0) }, // the light's leading edge and trailing edge (0 bottom .. 1 top), their softness
  uIridPick: { value: new THREE.Vector4(0, 1, 0, 1) },     // what the switch says: before (xy) and after (zw) the change under way
  uIridTurn: { value: 1 },    // that change's progress, 0..1
  uIridShift: { value: 0 },   // how far the scroll has carried the studio's lights up (screens)
  uIridReed: { value: 0.02 }, // a reed's width, in screen heights (the site's own glass: main.js)
  uIridTime: { value: 0 },    // s: the lights' drift
  uEyeFull: { value: 0 },     // the eyes: 0 the two rings, 1 the whole eye alight (eyeSwitch.js, temporary)
  uIridRes: { value: new THREE.Vector2(1, 1) },        // the drawing buffer, px (gl_FragCoord's space)
  uIridHead: { value: new THREE.Vector3(0, 17, 11) },  // the head's middle (world x, y) and half its height
  uIridLight: { value: new THREE.Vector2(-0.4, 0.8) }, // the moving light's place on screen, -1..1
  uDawn: { value: new THREE.Vector4(-10, 0.3, 1, 0) }, // Contact's other mode coming up (dawn.js): its edge, its softness, what it brings (1 light, 0 dark), and as uIridOn
  uTextLayer: { value: null },                         // section 2's words, as the glass hair sees them (sceneText.js)
  uTextOn: { value: 0 },                               // 1 when the layer holds them this frame
};

const f = (x) => Number(x).toFixed(4);

/** Where the light is (shared by the room, the head, the glass and the embers). */
export const IRID_COVER_GLSL = /* glsl */`
  uniform float uIridOn;
  uniform vec4 uIridZone;
  uniform vec4 uIridPick;
  uniform float uIridTurn;
  uniform float uIridTime;
  uniform vec2 uIridRes;
  uniform vec4 uDawn;
  // How far Contact's other mode has come over the picture at frag (gl_FragCoord's px), 0..1: it rises from below
  // (dawn.js). lag: how far behind the room a surface turns (screen heights).
  float dawnAt(vec2 frag, float lag) {
    if (uDawn.w < 0.5) return 0.0;
    if (uDawn.w > 1.5) return 1.0;
    vec2 s = frag / max(uIridRes, vec2(1.0));
    float x = (s.x - 0.5) * uIridRes.x / max(uIridRes.y, 1.0);
    float h = s.y + lag + 0.12 * min(x * x, 0.8) + 0.018 * sin(x * 4.3 + uIridTime * 0.4);
    return 1.0 - smoothstep(-1.0, 1.0, (h - uDawn.x) / uDawn.y);
  }
  // A narrow light through a prism: x across it (red to the left of 0, violet to the right), w its half width, d how far
  // its colours part: 0 white; under w, white with coloured edges; from w on, the whole spectrum. Its green is held
  // back (it turned muddy on black metal).
  vec3 iridStrip(float x, float w, float d) {
    vec3 q = (x + d * vec3(1.0, 0.0, -1.0)) / (w * vec3(1.0, 0.82, 1.05));
    vec3 c = exp(-q * q);
    float v = (x - 1.9 * d) / w; // violet: red again, past the blue
    c.r += 0.60 * exp(-v * v) * smoothstep(0.0, 0.08, d);
    return c * vec3(1.05, 0.88, 1.10);
  }
  // The scroll's light at frag (gl_FragCoord's px): 1 between its two edges. lag: how far behind the room it turns
  // (screen heights). edge: the band of spectrum along an edge, black away from them.
  float iridZoneAt(vec2 frag, float lag, out vec3 edge) {
    vec2 s = frag / max(uIridRes, vec2(1.0));
    float x = (s.x - 0.5) * uIridRes.x / max(uIridRes.y, 1.0);
    // a low dome, a little uneven, its unevenness drifting
    float h = s.y + lag + 0.12 * min(x * x, 0.8) + 0.022 * sin(x * 4.3 + uIridTime * 0.5) + 0.014 * sin(x * 9.1 - uIridTime * 0.7);
    float a = (h - uIridZone.x) / uIridZone.z, b = (h - uIridZone.y) / uIridZone.z;
    edge = iridStrip(-a, 0.22, 0.24) + iridStrip(b, 0.22, 0.24);
    return (1.0 - smoothstep(-1.0, 1.0, a)) * smoothstep(-1.0, 1.0, b);
  }
  // How iridescent the picture is there: the scroll's light, and what the switch asks for (which spreads from the
  // bottom centre).
  float iridCover(vec2 frag, float lag, out vec3 edge) {
    edge = vec3(0.0);
    if (uIridOn > 1.5) return 1.0;
    if (uIridOn < 0.5) return 0.0;
    float z = iridZoneAt(frag, lag, edge);
    float w = uIridPick.z + uIridPick.w * z;
    edge *= uIridPick.w;
    if (uIridTurn < 0.9995) {
      vec2 s = frag / max(uIridRes, vec2(1.0));
      float aspect = uIridRes.x / max(uIridRes.y, 1.0);
      float dn = length(vec2((s.x - 0.5) * aspect, s.y + 0.5 * lag)) / length(vec2(0.5 * aspect, 1.0));
      const float fw = 0.2;
      float fp = uIridTurn * (1.0 + 2.0 * fw) - fw;
      float t = 1.0 - smoothstep(fp - fw, fp + fw, dn);
      float w0 = uIridPick.x + uIridPick.y * z;
      edge = mix(edge, iridStrip((fp - dn) / fw, 0.22, 0.24), abs(w - w0));
      w = mix(w0, w, t);
    }
    if (uDawn.w > 0.5) { float d = 1.0 - dawnAt(frag, lag); w *= d; edge *= d; }
    return w;
  }
`;

/** The moving light, and the arc its colours come from. */
export const IRID_LIGHT_GLSL = /* glsl */`
  uniform float uIridShift;
  uniform vec2 uIridLight;
  // The holographic arc: cyan, blue, violet, magenta, pink and back, smoothly, as s goes round once.
  vec3 iridArc(float s) {
    float h = 0.5 - 0.47 * (0.5 - 0.5 * cos(6.2831853 * s));
    vec3 c = 0.5 + 0.5 * cos(6.2831853 * (h + vec3(0.0, 0.33, 0.67)));
    float ex = max(0.0, c.g - max(c.r, c.b)); // its greens turned to aqua
    c.g -= 0.75 * ex; c.b += 0.55 * ex;
    return c;
  }
`;
/** The studio. Needs IRID_COVER_GLSL and IRID_LIGHT_GLSL before it. */
export const IRID_STUDIO_GLSL = /* glsl */`
  // What the metal mirrors, r the reflected view (the camera looks down -z): a dim steel-blue studio with a few narrow lights. A
  // tall one, left of the middle, parted into the whole spectrum, which leans and goes after the moving light; a long
  // white one overhead, only its edges coloured; and a soft one at each side, of two colours: blue below and mint above on
  // the left, violet below and gold above on the right. The scroll carries them up over the metal.
  vec3 iridStudio(vec3 r) {
    float y = r.y - 1.1 * uIridShift, x = r.x - 0.35 * uIridLight.x;
    vec3 c = 1.2 * mix(vec3(0.06, 0.066, 0.10), vec3(0.17, 0.19, 0.27), smoothstep(-0.8, 1.0, y));
    c += 1.7 * iridStrip(x + 0.30 + 0.10 * y, 0.12, 0.13) * smoothstep(-0.75, -0.35, y) * (1.0 - smoothstep(0.9, 1.3, y));
    c += 1.5 * iridStrip(y - 0.66 + 0.12 * r.x + 0.04 * sin(0.31 * uIridTime), 0.11, 0.025).bgr;
    float h = smoothstep(0.45, 1.0, r.y);
    c += mix(vec3(0.08, 0.19, 0.48), vec3(0.06, 0.42, 0.32), h) * iridStrip(r.x + 0.82, 0.15, 0.07)
      + mix(vec3(0.30, 0.11, 0.46), vec3(0.53, 0.29, 0.10), h) * iridStrip(r.x - 0.76, 0.16, 0.09);
    return c;
  }
`;

/**
 * The room, at p (screen heights, x from the middle, y from the bottom): a wall of one deep blue, darker at the floor,
 * with the site's reeds barely there, and nothing else in it: the head and the words are the picture. edge: the
 * passing light's spectrum. Drawn in the background's own shader, no pass of its own.
 */
export const IRID_ROOM_GLSL = /* glsl */`
  uniform float uIridReed;
  vec3 iridRoom(vec2 p, vec3 edge) {
    // the wall: one blue, deep at the floor
    vec3 c = mix(mix(vec3(0.050, 0.065, 0.170), vec3(0.045, 0.125, 0.400), smoothstep(0.0, 0.55, p.y)), vec3(0.060, 0.235, 0.660), smoothstep(0.4, 1.05, p.y));
    float s = fract(p.x / uIridReed) * 2.0 - 1.0, g = (s + 0.55) / 0.22; // where across its reed, -1..1
    c *= 1.0 + 0.045 * (exp(-g * g) - 0.6 * smoothstep(0.35, 1.0, abs(s)));
    return c + edge * 0.14;
  }
`;

// Per material:
//   near     how much a flat facet's reflection changes across it (a near room rather than one at infinity)
//   lift     how much of the reflection the painted metal's darkest parts keep (its lightest keep all of it)
//   body     the painted metal itself, in a cool grey: what is left to see where nothing is mirrored
//   key      (face)  two near lights, high to the left and the right, so every plane steps from light to dark as it turns:
//            where the right one stands (in half head heights from the head's middle: x right, y up, z to the camera),
//            how squarely the metal faces it from dark to fully lit, and how much of what it mirrors is left at the chin
//            (the brow has all of it)
//   nose     (face)  how far the nose is kept out of all of them: it stands nearest, and lit it led the whole picture
//   film     (face)  how far the lit metal's silver turns to the spectrum's arc with its angle
//   studio   (face)  how much it mirrors in the dark, and more where it is lit
//   gain     (face)  all of it, a little dimmer than the hair
//   ring     (face)  the coloured lights round the head, which do most of the work: none stands in front, each takes only the
//            planes turned its way. Low at each side and near (at), cyan-blue and rose, for the cheeks' feet, the jaw and the
//            neck, as on the sweater's edges; high behind, mint on the left and gold on the right (high), for the temples, the
//            brow plates and the cheekbones; and violet from under the chin (under). How strong each is, from how far a
//            plane must turn to take the far ones, how fast the near ones fall off
//   window   (face)  a large soft light at the right, mirrored by every plane turned that way: where it begins and is full
//            across the reflection, how strong, how much of it the darkest paint keeps
//   mouth    (face)  two small ones low and close in front, blue from the left and violet from the right, for the lips, the
//            chin and what is round them: their paint is dark and they face forward and down, away from all the others.
//            Where the right one stands, from how squarely a plane must face it, how strong
//   cavity   (face)  paint this dark on something that faces up is a hollow (the nostrils): it mirrors nothing
//   rim      cyan light to the left and rose to the right, where the surface turns away (face: how much of each)
//   root, glass (hair)  how solid it is by the scalp and at the strands' ends: 1 metal, 0 clear
//   refract  (hair)  how far a strand bends what is behind it, as a share of the screen's height at its edges
//   glint    (hair)  how brightly the reeds' glints show in it
//   edge     how strongly the passing light's edge shows on it
//   satin    (sweater)  its own quiet light instead: on the body, along the shoulders
export const IRID = {
  Face: {
    near: 0.50, lift: 0.25, body: [0.08, 0.85], rim: [2.8, 0.9], cavity: [0.24, 0.38], gain: 0.90,
    key: { at: [1.2, 1.0, 2.0], from: 0.66, to: 0.98, low: 0.75 }, nose: 0.75, film: 0.45, studio: [0.25, 0.55],
    ring: { at: [1.25, -0.75, 0.35], fall: 1.6, high: [0.747, 0.618, 0.249], under: [0.0, -0.894, 0.447], from: 0.66, blue: 4.6, rose: 2.3, mint: 2.1, gold: 2.5, violet: 1.1 },
    window: { from: 0.15, to: 1.25, gain: 1.0, dark: 0.35 }, mouth: { at: [0.75, -1.35, 1.7], from: 0.55, gain: 3.0 },
  },
  Hair: { near: 0.30, lift: 0.50, body: 0.10, rim: 0.45, root: 0.97, glass: 0.10, refract: 0.045, glint: 0.15 },
  Sweater: { satin: [0.08, 0.20], rim: 1.15, edge: 0.35 },
};

/** The surface (per material key). Needs IRID_COVER_GLSL, IRID_LIGHT_GLSL and IRID_STUDIO_GLSL before it. */
export function iridSurfaceGLSL(key) {
  const p = IRID[key] || IRID.Face;
  const glass = p.glass !== undefined;
  const v3 = (a) => `vec3(${a.map(f).join(', ')})`;
  return /* glsl */`
  ${glass ? `#define IRID_GLASS ${f(p.glass)}\n  #define IRID_ROOT ${f(p.root)}\n  #define IRID_REFRACT ${f(p.refract)}\n  #define IRID_GLINT ${f(p.glint)}
  uniform float uIridReed;
  uniform sampler2D uTextLayer;
  uniform float uTextOn;` : ''}
  uniform vec3 uIridHead;
  varying vec3 vIridRest; // the surface's place on the head at rest (head heights): it stays on the surface
  varying vec3 vIridW;    // world
  varying float vTip;     // hair: 0 by the scalp .. 1 at the strands' ends
  float iridStreak = 0.0; // the brushed streaks' level here, -0.5..0.5 (desktop)
  // paint: dark mode's texel (as shown, 0..1); shadow: its hand-made shadow, 0..1; n: the view-space normal, toward the
  // camera. Returns premultiplied colour and coverage.
  ${p.satin ? `vec4 iridSurface(vec3 paint, float shadow, vec3 n, float tip) {
    // black satin: a light from above that fades down the chest, and the streaks in it
    float F = pow(1.0 - clamp(abs(n.z), 0.0, 1.0), 2.4);
    float y = 2.0 * n.z * n.y + 1.6 * (vIridW.y - 6.0) / uIridHead.z + 0.5 * iridStreak;
    vec3 c = vec3(0.62, 0.66, 0.80) * (${f(p.satin[0])} * smoothstep(-1.2, 0.4, y) + ${f(p.satin[1])} * smoothstep(0.35, 1.3, y)) * (1.0 + 0.8 * iridStreak);
    // its edges lit, where dark mode's have their red: blue to the left, through violet, to rose on the right
    c += ${f(p.rim)} * F * mix(mix(vec3(0.16, 0.50, 1.0), vec3(0.52, 0.28, 1.0), smoothstep(-0.8, 0.0, n.x)), vec3(1.0, 0.26, 0.56), smoothstep(0.0, 0.8, n.x));
    return vec4(c, 1.0);
  }` : p.key ? `vec4 iridSurface(vec3 paint, float shadow, vec3 n, float tip) {
    float lum = dot(paint, vec3(0.25, 0.55, 0.20));
    vec3 P = vec3(vIridW.xy - uIridHead.xy, vIridW.z) / uIridHead.z;
    vec3 K = ${v3(p.key.at)};
    float kr = smoothstep(${f(p.key.from)}, ${f(p.key.to)}, dot(n, normalize(K - P)));
    float kl = smoothstep(${f(p.key.from)}, ${f(p.key.to)}, dot(n, normalize(vec3(-K.x, K.yz) - P)));
    vec3 q = vIridRest; // the nose, on the head itself, so its shade turns with it
    float flag = 1.0 - ${f(p.nose)} * (1.0 - smoothstep(0.045, 0.095, abs(q.x + 0.015))) * smoothstep(0.63, 0.655, q.y) * (1.0 - smoothstep(0.80, 0.86, q.y));
    float key = max(kr, kl) * flag;
    // the metal: dark, its paint's steps hardened
    float m = pow(lum, 1.5) * (1.0 + 0.5 * iridStreak);
    vec3 c = mix(vec3(0.62, 0.65, 0.82), iridArc(0.04 * kr - 0.20 * kl + 0.35 * n.y + 0.08 * n.x + 0.15 * uIridShift), ${f(p.film)})
      * m * flag * (${f(p.body[0])} + ${f(p.body[1])} * (kr * vec3(0.88, 0.86, 1.0) + kl * vec3(0.80, 0.94, 1.0)));
    // what it mirrors: all of it on the brow, less down the face, but for what is overhead (the lips' edges, the chin's)
    vec3 r = vec3(2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0);
    r.xy += ${f(p.near)} * P.xy;
    float up = flag * mix(${f(p.key.low)}, 1.0, max(smoothstep(-0.40, 0.25, P.y), smoothstep(0.25, 0.60, r.y) * (1.0 - smoothstep(-0.25, 0.0, P.y))));
    c += iridStudio(r) * up * (${f(p.lift)} + ${f(1 - p.lift)} * lum) * (${f(p.studio[0])} + ${f(p.studio[1])} * key);
    // the ring of coloured lights: the two near ones fall off across each plane and run brightest along its edge
    vec3 A = ${v3(p.ring.at)} - P, B = ${v3([-p.ring.at[0], p.ring.at[1], p.ring.at[2]])} - P;
    float a = smoothstep(0.40, 1.0, dot(n, normalize(A))) / (1.0 + ${f(p.ring.fall)} * dot(A, A));
    float b = smoothstep(0.40, 1.0, dot(n, normalize(B))) / (1.0 + ${f(p.ring.fall)} * dot(B, B));
    vec3 w = smoothstep(vec3(${f(p.ring.from)}), vec3(1.0), vec3(
      dot(n, ${v3([-p.ring.high[0], p.ring.high[1], p.ring.high[2]])}), dot(n, ${v3(p.ring.high)}), dot(n, ${v3(p.ring.under)})));
    w *= w;
    float off = 1.0 - ${f(0.92 / p.nose)} * (1.0 - flag); // the nose again
    float F = pow(1.0 - clamp(abs(n.z), 0.0, 1.0), 3.0) * off;
    c += (0.25 + 0.75 * lum) * (1.0 + 0.6 * iridStreak) * (
      ${f(p.ring.blue)} * b * mix(vec3(0.05, 0.12, 0.80), vec3(0.22, 0.72, 1.20), smoothstep(0.0, 0.9, b))
      + ${f(p.ring.rose)} * a * mix(vec3(0.26, 0.07, 0.56), vec3(1.00, 0.22, 0.46), smoothstep(0.05, 0.8, a))
      + off * (${f(p.ring.mint)} * w.x * vec3(0.10, 0.95, 0.72) + ${f(p.ring.gold)} * w.y * vec3(1.10, 0.55, 0.20)) + ${f(p.ring.violet)} * w.z * vec3(0.34, 0.16, 1.05)
      + F * (${f(p.rim[0])} * (1.0 - smoothstep(-0.6, 0.1, n.x)) * mix(vec3(0.20, 0.62, 1.15), vec3(0.15, 1.00, 0.80), smoothstep(-0.1, 0.4, P.y))
        + ${f(p.rim[1])} * smoothstep(-0.1, 0.6, n.x) * mix(vec3(1.00, 0.35, 0.75), vec3(1.15, 0.66, 0.22), smoothstep(-0.3, 0.2, P.y))));
    // the large light at the right, less where there is light already
    c += (1.0 - 0.65 * min(max(c.r, max(c.g, c.b)), 1.0)) * ${f(p.window.gain)} * flag * smoothstep(${f(p.window.from)}, ${f(p.window.to)}, r.x) * smoothstep(-1.0, -0.1, r.y) * (1.0 - smoothstep(0.75, 1.2, r.y))
      * (${f(p.window.dark)} + ${f(1 - p.window.dark)} * lum) * (1.0 + 0.6 * iridStreak) * mix(vec3(0.88, 0.58, 1.0), vec3(1.0, 0.90, 0.92), smoothstep(-0.5, 0.7, r.y));
    // the two low ones, for the mouth and the chin
    A = ${v3(p.mouth.at)} - P; B = ${v3([-p.mouth.at[0], p.mouth.at[1], p.mouth.at[2]])} - P;
    a = smoothstep(${f(p.mouth.from)}, 1.0, dot(n, normalize(A))) / (1.0 + 0.8 * dot(A, A));
    b = smoothstep(${f(p.mouth.from)}, 1.0, dot(n, normalize(B))) / (1.0 + 0.8 * dot(B, B));
    c += ${f(p.mouth.gain)} * flag * (0.4 + 0.6 * lum) * (1.0 + 0.8 * iridStreak) * (b * vec3(0.10, 0.30, 1.0) + a * vec3(0.62, 0.22, 0.95));
    c *= 1.0 - 0.85 * shadow;
    // the moving light
    float g = pow(max(dot(normalize(r), normalize(vec3(uIridLight, 0.75))), 0.0), 40.0);
    c += g * 0.4 * up * (0.25 + 0.75 * lum) * (1.0 - 0.8 * shadow);
    c *= 1.0 - (1.0 - smoothstep(${f(p.cavity[0])}, ${f(p.cavity[1])}, lum)) * smoothstep(0.05, 0.40, n.y);
    return vec4(${f(p.gain)} * c, 1.0);
  }` : `vec4 iridSurface(vec3 paint, float shadow, vec3 n, float tip) {
    float lum = dot(paint, vec3(0.25, 0.55, 0.20));
    vec3 r = vec3(2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0);
    r.xy += ${f(p.near)} * (vIridW.xy - uIridHead.xy) / uIridHead.z;
    vec3 c = iridStudio(r) * (${f(p.lift)} + ${f(1 - p.lift)} * pow(lum, 0.6)) + ${f(p.body)} * lum * vec3(0.80, 0.84, 1.0);
    float F = pow(1.0 - clamp(abs(n.z), 0.0, 1.0), 3.0);
    // its edges take the ring's colours: blue and mint on the left, violet and gold on the right
    float h = smoothstep(-0.2, 0.5, n.y);
    c += ${f(p.rim)} * F * mix(mix(vec3(0.15, 0.45, 1.0), vec3(0.10, 0.95, 0.75), h), mix(vec3(0.75, 0.22, 1.0), vec3(1.0, 0.55, 0.22), h), smoothstep(-0.6, 0.6, n.x));
    c *= 1.0 - 0.85 * shadow;
    // the moving light
    float g = pow(max(dot(normalize(r), normalize(vec3(uIridLight, 0.75))), 0.0), 40.0);
    c += g * 0.5 * (0.35 + 0.65 * lum) * (1.0 - 0.8 * shadow);
    float a = 1.0;
    #ifdef IRID_GLASS
    a = mix(IRID_ROOT, IRID_GLASS, smoothstep(0.0, 0.85, tip));
    a = mix(a, 1.0, 0.5 * F);
    c *= mix(a, 1.0, 0.6); // glass is mostly its reflection: the metal's body thins with it, its lights don't
    #endif
    return vec4(c, a);
  }`}
  // The passing light's edge on the metal (edge: its spectrum there): most where the surface turns away.
  vec3 iridEdgeLight(vec3 n, vec3 edge) { return ${f(p.edge || 1)} * edge * (0.20 + 0.75 * (1.0 - clamp(abs(n.z), 0.0, 1.0))); }
  #ifdef IRID_GLASS
  // What a clear strand shows of what is behind it (c: the strand, premultiplied), bent by its normal, more at its
  // edges and where it is clearer, red, green and blue a little apart: section 2's words run into the spectrum along
  // it, and where there is no letter, the glints of the reeds do (as if only every third or so were bright: from all
  // of them the strands looked scaled).
  vec4 iridThroughGlass(vec4 c, vec3 n, float tip) {
    if (c.a > 0.985) return c;
    vec2 res = max(uIridRes, vec2(1.0)), s = gl_FragCoord.xy / res;
    float asp = res.x / res.y;
    vec2 off = n.xy * IRID_REFRACT * (0.45 + 0.55 * tip); // (screen heights)
    vec4 t = vec4(0.0);
    if (uTextOn > 0.5) {
      vec2 o = off * vec2(1.0 / asp, 1.0);
      vec4 tr = texture2D(uTextLayer, s - o * 1.3), tg = texture2D(uTextLayer, s - o), tb = texture2D(uTextLayer, s - o * 0.7);
      t = vec4(tr.r * tr.a, tg.g * tg.a, tb.b * tb.a, (tr.a + tg.a + tb.a) / 3.0);
    }
    vec3 g = (fract(((s.x - 0.5) * asp - off.x * vec3(1.5, 1.0, 0.5)) / (2.6 * uIridReed)) - 0.5) / 0.20;
    float k = 1.0 - c.a;
    c.rgb += k * (t.rgb + exp(-g * g) * IRID_GLINT * (1.0 - t.a));
    c.a += k * t.a;
    return c;
  }
  #endif
  `;
}

/**
 * The eyes in this light: a ball of black glass that fills the socket, and on it a ring of light, a neon tube in three
 * dimensions. Both are worked out for each pixel from where the ball and the ring are (main.js, placeEyes), whatever
 * surface of the eye the pixel is on (the dome, the dark looks' glowing discs in front of it): so the ring narrows as the
 * eye turns from the camera and slides round the ball with the gaze. Just outside it is a second ring (outer, line its
 * half width), a thin, fainter line lying lower on the ball, so the two part a little as the eye turns. It is taller than
 * the eye's opening: both lids lie over it, as over a real iris. The main ring
 * glows, on the glass and by the bloom over the lids; the second hardly does, and the glow is kept out of the pupil, so
 * the two rings can still be told apart. (A catchlight on the glass was tried: at this size it looked like a scratch.)
 * Lengths are in the model's units (head_v2.blend: an eye's opening is 2.1 by 0.9). Needs the studio before it.
 */
export const IRID_EYE = { ball: 1.04, ring: 0.36, tube: 0.048, lift: 0.03, outer: 0.52, line: 0.018 };
/** The bloom round them (only the eyes bloom): less than dark mode's, which filled the ring in; whole eyes need less again. */
const IRID_BLOOM = { rings: 1.6, full: 1.7 };
export const iridBloom = () => IRID_BLOOM.rings + (IRID_BLOOM.full - IRID_BLOOM.rings) * iridUniforms.uEyeFull.value;
export const IRID_EYE_VERTEX_PARS = /* glsl */`
  uniform vec4 uEyeBall[2]; // each eye's ball: its middle (view space), its radius
  uniform vec4 uEyeRing[2]; // its ring: its middle (view space), its radius
  uniform vec3 uEyeDir[2];  // where it looks
  uniform float uEyeMid;    // between the two eyes, in the mesh's own x
  varying vec4 vEyeAt;      // this point from the ball's middle (its radii) and from the ring's (its radii)
  varying vec3 vEyeDir;
`;
export const IRID_EYE_VERTEX_MAIN = /* glsl */`
  {
    vec4 eb = position.x < uEyeMid ? uEyeBall[0] : uEyeBall[1], er = position.x < uEyeMid ? uEyeRing[0] : uEyeRing[1];
    vEyeAt = vec4((mvPosition.xy - eb.xy) / eb.w, (mvPosition.xy - er.xy) / er.w);
    vEyeDir = position.x < uEyeMid ? uEyeDir[0] : uEyeDir[1];
  }
`;
export const IRID_EYE_GLSL = /* glsl */`
  uniform float uEyeGlow; // the breath, and the lasers
  uniform float uEyeFull;
  varying vec4 vEyeAt;
  varying vec3 vEyeDir;
  vec3 iridEye() {
    // the ball: black glass, the studio faint in it and stronger toward its edge
    vec2 b = vEyeAt.xy;
    vec3 n = vec3(b, sqrt(max(1.0 - dot(b, b), 0.03)));
    vec3 c = vec3(0.034, 0.036, 0.060) * (1.0 - 0.6 * smoothstep(0.0, 0.45, b.y)) * (1.0 - 0.8 * smoothstep(0.25, 0.95, abs(b.x)))
      + (0.05 + 0.5 * pow(1.0 - n.z, 2.5)) * iridStudio(vec3(2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0));
    // the ring: a circle seen at an angle, so a place on screen is drawn out along the way it leans
    vec2 e = vEyeAt.zw;
    float nz = max(vEyeDir.z, 0.25), l = length(vEyeDir.xy);
    vec2 lean = l > 1e-4 ? vEyeDir.xy / l : vec2(1.0, 0.0);
    float a = dot(e, lean), o = dot(e, vec2(-lean.y, lean.x));
    float r = length(vec2(a / nz, o)), g = length(vec2(a / (nz * nz), o)) / max(r, 1e-3); // (how fast r grows on screen)
    vec3 tint = mix(vec3(1.0, 0.24, 0.66), vec3(0.16, 0.82, 1.0), smoothstep(-0.9, 0.9, dot(e, vec2(0.75, 0.15) + 0.55 * uIridLight)));
    const float T = ${f(IRID_EYE.tube / IRID_EYE.ring)};
    float d = (r - 1.0) / max(g, 1e-3) / T; // from the tube's middle, in its radii
    vec3 k = (d + vec3(0.18, 0.0, -0.18)) / 1.05;
    // the second ring: a hair's breadth of light just outside it, lower on the ball, so the two slide apart as the eye turns
    vec2 e2 = e + ${f((Math.sqrt(IRID_EYE.ball ** 2 - IRID_EYE.ring ** 2) - Math.sqrt(IRID_EYE.ball ** 2 - IRID_EYE.outer ** 2)) / IRID_EYE.ring)} * vEyeDir.xy;
    float a2 = dot(e2, lean), o2 = dot(e2, vec2(-lean.y, lean.x));
    float r2 = length(vec2(a2 / nz, o2)), g2 = length(vec2(a2 / (nz * nz), o2)) / max(r2, 1e-3);
    float j = (r2 - ${f(IRID_EYE.outer / IRID_EYE.ring)}) / max(g2, 1e-3) / ${f(IRID_EYE.line / IRID_EYE.ring)};
    // the glow on the glass round the main ring, a close one and a wide one (the bloom carries it on over the lids), and the
    // second ring's own line, with hardly any
    c += uEyeGlow * (2.4 * exp(-k * k * k * k) * mix(vec3(1.0), tint, 0.30) + tint * (0.45 * exp(-abs(d) / (d < 0.0 ? 0.6 : 1.3)) + 0.16 * exp(-max(d, -3.0 * d) / 4.5))
      + 0.85 * (exp(-j * j) + 0.12 * exp(-abs(j) / 2.5)) * mix(vec3(1.0), tint, 0.55));
    // or the whole eye alight: white where it looks, taking on colour toward the corners, the upper lid's shade on it
    if (uEyeFull > 0.0) {
      vec3 full = mix(tint * 1.1, vec3(1.0), 0.12 + 0.88 * exp(-r * r / 1.9)) * (1.15 - 0.40 * smoothstep(0.8, 3.0, r)) * (1.0 - 0.30 * smoothstep(0.26, 0.46, b.y));
      c = mix(c, uEyeGlow * full, uEyeFull);
    }
    return c;
  }
`;

/** How far behind the room a point of the head turns (screen heights): what faces down, toward the light, turns first. */
export const IRID_LAG = '(0.07 + 0.10 * iN.y)';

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

/** The brushed grooves' tilt of the normal (n, toward the camera; bt: the streak texture less a half; view: -view position). Needs vBrush. */
export const iridBrushGLSL = (depth) => /* glsl */`
  vec3 iridBrush(vec3 n, vec2 bt, vec3 view) {
    vec2 dHdxy = ${(depth * 512).toFixed(5)} * bt.y * vec2(dFdx(vBrush.y), dFdy(vBrush.y));
    vec3 bsx = dFdx(-view), bsy = dFdy(-view);
    vec3 br1 = cross(bsy, n), br2 = cross(n, bsx);
    float bdet = dot(bsx, br1);
    return normalize(abs(bdet) * n - sign(bdet) * (dHdxy.x * br1 + dHdxy.y * br2));
  }
`;

/**
 * The material a part of the head draws with once the light has covered everything.
 * @param {object} o
 * @param {THREE.Mesh} o.mesh        its mesh (skinned)
 * @param {string} o.key             Face, Hair or Sweater
 * @param {THREE.Material} o.lit     its own material: its painted map (with its transform) and its side
 * @param {THREE.Texture} [o.shadow] the face's shadow mask
 * @param {object} [o.brush]         the brushed grooves (main.js BRUSH): texture, scale, depth, colour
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
  if (brush) {
    defines.IRID_BRUSH = '';
    uniforms.brushMap = { value: brush.texture };
    uniforms.uBrushScale = { value: brush.scale.clone() };
    uniforms.uBrushUvTransform = { value: uniforms.uvTransform.value.clone() };
  }
  const vertexShader = /* glsl */`
    #include <common>
    #include <uv_pars_vertex>
    #include <skinning_pars_vertex>
    ${IRID_VERTEX_PARS}
    varying vec3 vIridN;
    #ifdef IRID_BRUSH
    uniform vec2 uBrushScale;
    uniform mat3 uBrushUvTransform;
    attribute vec2 uv2;
    varying vec2 vBrush;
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
      ${IRID_VERTEX_MAIN}
      #ifdef IRID_BRUSH
      vBrush = (uBrushUvTransform * vec3(uv2, 1.0)).xy * uBrushScale;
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
    #ifdef IRID_SHADOW
    uniform sampler2D shadowMask;
    #endif
    #ifdef IRID_BRUSH
    uniform sampler2D brushMap;
    varying vec2 vBrush;
    varying vec3 vIridView;
    ${brush ? iridBrushGLSL(brush.depth) : ''}
    #endif
    void main() {
      vec3 n = normalize(vIridN) * (gl_FrontFacing ? 1.0 : -1.0);
      vec3 paint = texture2D(map, vUv).rgb;
      #ifdef IRID_BRUSH
      {
        vec2 bt = texture2D(brushMap, vBrush).rg - 0.5;
        n = iridBrush(n, bt, vIridView);
        iridStreak = bt.x;
        paint *= 1.0 + ${(brush ? brush.colour : 0).toFixed(3)} * bt.x;
      }
      #endif
      float shadow = 0.0;
      #ifdef IRID_SHADOW
      shadow = texture2D(shadowMask, vUv).r;
      #endif
      vec4 c = iridSurface(paint, shadow, n, vTip);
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
  mat.extensions = { derivatives: !!brush };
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
