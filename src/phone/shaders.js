// The phones' scene's three passes, as shader text (scene.js explains them).
import { MOLTEN_GLSL } from '../moltenWords.js';
import { reededFrag, PYR_GLSL, DITHER_GLSL, GRAIN_GLSL, BOTTOM_BLUR, CALM } from '../effects/glassGLSL.js';
import { IRID_COVER_GLSL } from '../iridGLSL.js';

export const IVORY = [238, 231, 222];            // the light room, where the page goes on below the head
export const HEAD_LAG = 0.24, DAWN_LAG = 0.26;   // how far the head's light follows the room's (screen heights)
export const NEAR = [150, 240];                  // the depths the footage's depth picture spans, white to black (head.json)

const HEAD = /* glsl */`#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
`;

// The footage's frame holds the head in each light, its depth (white near, black none) and, half size, how much of the words
// behind the glass ends of its hair shows through. Tiles: dark | red over light | depth over clear.
const TILES = /* glsl */`
uniform sampler2D uFilm;
uniform vec4 uView;   // the canvas's uv to the head's frame (both y up): x scale, x offset, y scale, y offset
uniform vec2 uTexel;  // half a texel of a tile, as a share of it
const float ROW = 0.4;
// The finer films (scene.js, sharp) hold one light, over depth | clear, half size each.
uniform float uSolo;
const float SOLO = 2.0 / 3.0;
// (Below the frame the sweater runs on, and at its sides whatever leaves it there.)
vec2 placeAt(vec2 uv) { vec2 h = uv * uView.xz + uView.yw; return vec2(h.x, 1.0 - h.y); }
#ifdef LOOKS
// The head looks a few degrees aside (tilt.js): the picture moves along its relief (RELIEF), as a turn would move it, the shoulders staying
// where they are. Looked up backwards: the place that comes to lie here.
uniform sampler2D uRelief;
uniform vec2 uLook;    // to the right, up (radians)
uniform vec4 uNeck;    // what it turns about (a share of the frame), the frame's size (units)
vec2 look_, from_, plain;
// The real head in the film's place (liveHead.js): how much of it, and his depth; in its alpha, how much of what is behind him shows through.
uniform float uLive;
uniform sampler2D uLiveDepth;
vec2 movedTo(float z) { return uNeck.xy + vec2(1.0, -1.0) * (from_ - z * sin(look_)) / cos(look_) / uNeck.zw; }
float reliefAt(vec2 t) { vec2 r = textureLod(uRelief, clamp(t, 0.0, 1.0), 0.0).rg; return (r.r + 0.011) / (r.g + 0.02) * 40.0 - 20.0; }
vec2 tileAt(vec2 uv) {
  vec2 t = placeAt(uv);
  plain = clamp(t, uTexel, 1.0 - uTexel); // (where the real head has it: it turns by itself)
  if (uLook != vec2(0.0)) {
    look_ = uLook * (1.0 - smoothstep(0.64, 0.82, t.y));
    from_ = vec2(1.0, -1.0) * (t - uNeck.xy) * uNeck.zw;
    // (The nearest first: the jaw passes in front of the neck. Simply stepping toward it left its edge ragged.)
    float z = 17.0, off = reliefAt(movedTo(z)) - z;
    for (int i = 0; i < 6; i++) {
      float next = z - 5.0, more = reliefAt(movedTo(next)) - next;
      if (more >= 0.0) {
        for (int k = 0; k < 3; k++) { // (closer in between the two)
          float here = mix(z, next, clamp(off / (off - more), 0.1, 0.9)), h = reliefAt(movedTo(here)) - here;
          if (h < 0.0) { z = here; off = h; } else { next = here; more = h; }
        }
        z = mix(z, next, clamp(off / (off - more), 0.0, 1.0));
        break;
      }
      z = next; off = more;
    }
    t = movedTo(z);
  }
  return clamp(t, uTexel, 1.0 - uTexel);
}
#else
vec2 tileAt(vec2 uv) { return clamp(placeAt(uv), uTexel, 1.0 - uTexel); }
#endif
vec3 tile(vec2 t, float col, float row) { return texture(uFilm, vec2((col + t.x) * 0.5, (row + t.y) * ROW)).rgb; }
vec3 headIn(vec2 t, float light) {
  if (uSolo > 0.5) return texture(uFilm, vec2(t.x, t.y * SOLO)).rgb;
  return light < 0.5 ? tile(t, 0.0, 0.0) : light < 1.5 ? tile(t, 1.0, 0.0) : tile(t, 0.0, 1.0);
}
float depthIn(vec2 t) {
  if (uSolo > 0.5) return texture(uFilm, clamp(t, 1.5 * uTexel, 1.0 - 1.5 * uTexel) * vec2(0.5, 1.0 - SOLO) + vec2(0.0, SOLO)).r;
  return tile(t, 1.0, 1.0).r;
}
float matte(float depth) { return smoothstep(0.06, 0.26, depth); }
`;

// iPads' film for Contact on their side (scene.js, TURN; TURNS is defined for them alone), where the head turns as it makes room for the form: dark facing | light facing over
// light half turned | light turned, and below, half size, the light ones' depths and two maps. A map is the head's relief halfway between
// two of them (0..1: 40 units, the axis it turns on at 12), coarse and run on past its outline: it says how far each place moves aside, so
// any turn between is the two on either side of it, each moved the rest of the way, and one faded into the other.
const TURNING = /* glsl */`
uniform float uTurn;  // how far it has turned (degrees); -1: the usual film
const float EACH = 9.0, AXIS = 0.5208, WIDE = 36.0; // (degrees from one to the next; the frame's units)
vec2 at, tA, tB, t0;  // this place; where to look in the two, and in the one that faces
float wB, first, zAt; // how much of the second; which the first is; the relief here
vec2 moved(vec2 t, float z, float by) { float f = radians(by); return vec2(clamp(AXIS + (t.x - AXIS) * cos(f) + z / WIDE * sin(f), uTexel.x, 1.0 - uTexel.x), t.y); }
float relief(vec2 t) { return textureLod(uFilm, vec2(0.75 + 0.25 * clamp(t.x, 0.004, 0.996), 2.0 * ROW + 0.1 * (first + clamp(t.y, 0.006, 0.994))), 0.0).r * 40.0 - 12.0; }
// The map stands halfway: which point of it is seen here, the nearest first (from behind, the hair beside the cheek tore into it).
float reliefFrom(vec2 t, float by) {
  float z = 22.0, off = relief(moved(t, z, by)) - z;
  for (int i = 0; i < 4; i++) {
    float next = z - 8.5, more = relief(moved(t, next, by)) - next;
    if (more >= 0.0) return relief(moved(t, mix(z, next, clamp(off / (off - more), 0.0, 1.0)), by));
    z = next; off = more;
  }
  return relief(moved(t, z, by));
}
void turnTo(vec2 t) {
  at = t;
  first = uTurn < EACH ? 0.0 : 1.0;
  float a = EACH * first, z = reliefFrom(t, uTurn - a - 0.5 * EACH);
  zAt = z;
  tA = moved(t, z, uTurn - a); tB = moved(t, z, uTurn - a - EACH); t0 = moved(t, z, uTurn);
  wB = smoothstep(0.08, 0.92, (uTurn - a) / EACH);
}
// The depth picture's value for this place, turned back by so much.
float heldAt(float by) { float f = radians(by); return (40.0 + zAt * cos(f) - (at.x - AXIS) * WIDE * sin(f)) / 90.0; }
float turnedDepth() {
  vec2 e = 3.0 * uTexel, k = vec2(0.25, 0.2);
  float a = texture(uFilm, (vec2(first, 4.0) + clamp(tA, e, 1.0 - e)) * k).r, b = texture(uFilm, (vec2(first + 1.0, 4.0) + clamp(tB, e, 1.0 - e)) * k).r;
  // Where one of them has something else in front of this place (or it is out of sight there), the other counts.
  float now = uTurn - EACH * first;
  vec2 sees = vec2(1.0) - smoothstep(vec2(0.025), vec2(0.07), abs(vec2(a, b) - vec2(heldAt(now), heldAt(now - EACH))));
  sees = (sees + 0.02) * vec2(1.0 - wB, wB);
  wB = sees.y / (sees.x + sees.y);
  return mix(a, b, wB);
}
vec3 turnedDay() {
  vec3 a = first < 0.5 ? tile(tA, 1.0, 0.0) : tile(tA, 0.0, 1.0), b = first < 0.5 ? tile(tB, 0.0, 1.0) : tile(tB, 1.0, 1.0);
  return mix(a, b, wB);
}
`;

export const COMPOSE = HEAD + IRID_COVER_GLSL + DITHER_GLSL + TILES + /* glsl */`
uniform sampler2D uRooms, uLidsMap;
uniform vec2 uRoomAt;         // the canvas's height to the room's picture's, which its ends run on from: scale, offset
uniform sampler2D uUnlit;     // the head in the intro's dark, twice as bright
uniform float uLit;           // the lights: 0 off (the intro), 1 on
uniform vec4 uLids;           // the box the lids' pictures cover: left, top, right, bottom (y down)
uniform float uLid, uLidRows, uLidCols; // which of them (-1: none), how many; one for each light, or the light one's alone (the turned head's)
vec3 toOklab(vec3 c) {
  c = pow(max(c, 0.0), vec3(2.2));
  vec3 l = pow(vec3(dot(c, vec3(0.4122214708, 0.5363325363, 0.0514459929)), dot(c, vec3(0.2119034982, 0.6806995451, 0.1073969566)), dot(c, vec3(0.0883024619, 0.2817188376, 0.6299787005))), vec3(1.0 / 3.0));
  return vec3(dot(l, vec3(0.2104542553, 0.7936177850, -0.0040720468)), dot(l, vec3(1.9779984951, -2.4285922050, 0.4505937099)), dot(l, vec3(0.0259040371, 0.7827717662, -0.8086757660)));
}
vec3 fromOklab(vec3 c) {
  vec3 l = vec3(c.x + 0.3963377774 * c.y + 0.2158037573 * c.z, c.x - 0.1055613458 * c.y - 0.0638541728 * c.z, c.x - 0.0894841775 * c.y - 1.2914855480 * c.z);
  l = l * l * l;
  return pow(max(vec3(dot(l, vec3(4.0767416621, -3.3077115913, 0.2309699292)), dot(l, vec3(-1.2684380046, 2.6097574011, -0.3413193965)), dot(l, vec3(-0.0041960863, -0.7034186147, 1.7076147010))), 0.0), vec3(1.0 / 2.2));
}
vec3 room(vec2 uv, float i) { return texture(uRooms, vec2((i + clamp(uv.x, 0.011, 0.989)) / 3.0, 1.0 - clamp(uv.y * uRoomAt.x + uRoomAt.y, 0.0, 1.0))).rgb; }
// The lids over a picture of the head in a light (0 dark, 1 red, 2 light), while it blinks.
vec3 lidded(vec3 c, vec2 t, float light) {
  if (uLid < -0.5 || light < 2.0 - uLidCols * 0.99) return c;
  vec2 q = (t - uLids.xy) / (uLids.zw - uLids.xy);
  vec2 e = smoothstep(vec2(0.0), vec2(0.08), q) * (1.0 - smoothstep(vec2(0.92), vec2(1.0), q));
  float a = e.x * e.y;
  if (a <= 0.0) return c;
  vec2 m = 0.5 * vec2(uLidCols, uLidRows) / vec2(textureSize(uLidsMap, 0));
  q = clamp(q, m, 1.0 - m);
  return mix(c, texture(uLidsMap, vec2((min(light, uLidCols - 1.0) + q.x) / uLidCols, (uLid + q.y) / uLidRows)).rgb, a);
}
#ifdef LOOKS
uniform sampler2D uLiveDark, uLiveRed, uLiveDay; // (his picture in each light)
vec3 look(vec2 t, float light) {
  vec3 film = uLive < 0.999 ? lidded(headIn(t, light), t, light) : vec3(0.0);
  if (uLive < 0.001) return film;
  vec2 p = vec2(plain.x, 1.0 - plain.y);
  return mix(film, light < 0.5 ? texture(uLiveDark, p).rgb : light < 1.5 ? texture(uLiveRed, p).rgb : texture(uLiveDay, p).rgb, uLive);
}
#else
vec3 look(vec2 t, float light) { return lidded(headIn(t, light), t, light); }
#endif
#ifdef TURNS
${TURNING}vec3 darkHead(vec2 t) { return uTurn < 0.0 ? look(t, 0.0) : lidded(tile(t0, 0.0, 0.0), t0, 0.0); }
vec3 dayHead(vec2 t) { return uTurn < 0.0 ? look(t, 2.0) : lidded(turnedDay(), first < 0.5 ? t0 : tB, 2.0); }
#else
vec3 darkHead(vec2 t) { return look(t, 0.0); }
vec3 dayHead(vec2 t) { return look(t, 2.0); }
#endif
void main() {
  vec2 t = tileAt(vUv);
  float depth;
#ifdef TURNS
  if (uTurn >= 0.0) { turnTo(t); depth = turnedDepth(); } else
#endif
  depth = depthIn(t);
#ifdef LOOKS
  if (uLive > 0.001) depth = mix(depth, texture(uLiveDepth, vec2(plain.x, 1.0 - plain.y)).r, uLive);
#endif
  // Where the screen shows more than the frame's width (short phones), the hair that leaves the frame thins out at its
  // sides rather than run on; the shoulders do run on.
  float side = (vUv.x * uView.x + uView.y - 0.5) * 2.0;
  depth *= 1.0 - smoothstep(0.86, 1.0, abs(side)) * (1.0 - smoothstep(0.74, 0.82, t.y));
  float m = matte(depth);
  vec3 col = vec3(0.0);
  if (m < 0.999) {
    vec3 edge;
    float iw = iridCover(gl_FragCoord.xy, 0.0, edge), dd = dawnAt(gl_FragCoord.xy, 0.0);
    if (iw < 0.999) {
      col = room(vUv, 0.0) / 3.0 * mix(0.1, 1.0, uLit);
      if (dd > 0.999) col = room(vUv, 2.0);
      else if (dd > 0.001) {
        // A sunrise between the two: ember low in it, peach toward the light.
        vec3 lab = mix(toOklab(col), toOklab(room(vUv, 2.0)), dd);
        lab += 4.0 * dd * (1.0 - dd) * vec3(0.015, 0.115 - 0.085 * dd, 0.060 + 0.010 * dd);
        col = fromOklab(lab);
      }
    }
    if (iw > 0.001) col = iw > 0.999 ? room(vUv, 1.0) : mix(col, room(vUv, 1.0), iw);
    col += edge * (1.0 - iw); // the sun's corona
  }
  if (m > 0.001) {
    vec3 edge;
    float w = iridCover(gl_FragCoord.xy, ${HEAD_LAG.toFixed(2)}, edge), dd = dawnAt(gl_FragCoord.xy, ${DAWN_LAG.toFixed(2)});
    vec3 head = vec3(0.0);
    if (w < 0.999 && dd < 0.999) {
      head = darkHead(t);
      if (uLit < 0.999) head = mix(texture(uUnlit, t).rgb * 0.5, head, uLit);
    }
    if (dd > 0.001) {
      vec3 day = dayHead(t);
      head = dd > 0.999 ? day : mix(head, day, dd) + 4.0 * dd * (1.0 - dd) * vec3(0.10, 0.015, -0.03);
    }
    if (w > 0.001) head = mix(head, look(t, 1.0), w);
    col = mix(col, head, m);
  }
  fragColor = vec4(col + ditherNoise(gl_FragCoord.xy), depth);
}`;

// The head's relief, for its look aside: how far in front of its axis each place is (-20..20 units), times how much there is, and that;
// small, soft and run on past the outline, so nothing tears. First from the film's depth, then blurred along each axis.
export const RELIEF = HEAD + /* glsl */`
uniform sampler2D uSource;
uniform vec2 uStep;    // blurring: a texel along one axis; zero: from the film
uniform vec2 uCell;    // a texel
void main() {
  vec2 at = vec2(vUv.x, vUv.y), sum = vec2(0.0);
  if (uStep == vec2(0.0)) {
    for (int i = 0; i < 16; i++) {
      vec2 t = clamp(at + (vec2(i & 3, i >> 2) - 1.5) * 0.25 * uCell, 0.002, 0.998);
      float d = texture(uSource, vec2(0.5 + 0.5 * t.x, 0.4 + 0.4 * t.y)).r, m = smoothstep(0.2, 0.3, d);
      sum += vec2(clamp((d * 90.0 - 20.0) / 40.0, 0.0, 1.0), 1.0) * m / 16.0;
    }
  } else {
    float all = 0.0;
    for (int i = -7; i <= 7; i++) { float w = exp(-float(i * i) / 9.0); sum += w * texture(uSource, at + float(i) * uStep).rg; all += w; }
    sum /= all;
  }
  fragColor = vec4(sum, 0.0, 1.0);
}`;

// The blur's steps. First a quarter of the picture's size, evenly averaged; then each step blurs along one axis, a bell curve
// of 13 texels in 7 looks, halving the size as it goes. What stands in front of the glass counts for next to nothing (its
// weight, in the alpha), so the frost beside the head holds what is behind it alone: with the head's own colours in it, it
// stopped a reed short of its outline in a row of pale teeth.
export const DOWN = HEAD + /* glsl */`
uniform sampler2D uSource;
uniform vec2 uStep;
uniform vec3 uPane;   // the glass's depths, and how much it leaves out what is in front of it (0: it covers all, behind copy)
uniform float uFootTo; // up to there the picture's foot is blurred, head and all
vec4 seen(vec2 p) {
  vec4 c = texture(uSource, p);
  float far = c.a < 0.03 ? 280.0 : ${NEAR[1].toFixed(1)} - ${(NEAR[1] - NEAR[0]).toFixed(1)} * c.a;
  float w = mix(1.0, max(smoothstep(uPane.x, uPane.y, far), 0.04), uPane.z * smoothstep(0.3 * uFootTo, 0.6 * uFootTo + 0.001, p.y));
  return vec4(c.rgb * w, w);
}
void main() {
  vec4 c = seen(vUv + uStep) + seen(vUv - uStep) + seen(vUv + vec2(uStep.x, -uStep.y)) + seen(vUv + vec2(-uStep.x, uStep.y));
  fragColor = vec4(c.rgb / c.a, 0.25 * c.a);
}`;
export const BLUR = HEAD + DITHER_GLSL + /* glsl */`
uniform sampler2D uSource;
uniform vec2 uStep;
vec4 seen(vec2 p) { vec4 c = texture(uSource, p); return vec4(c.rgb * c.a, c.a); }
void main() {
  vec4 c = seen(vUv) * 0.15165;
  c += (seen(vUv + uStep * 1.4475) + seen(vUv - uStep * 1.4475)) * 0.25584;
  c += (seen(vUv + uStep * 3.379) + seen(vUv - uStep * 3.379)) * 0.12997;
  c += (seen(vUv + uStep * 5.316) + seen(vUv - uStep * 5.316)) * 0.03837;
  fragColor = vec4(c.rgb / max(c.a, 1e-3) + ditherNoise(gl_FragCoord.xy), c.a);
}`;

// The glass is desktop's, text and all; only where it reads the picture and its depth from differs.
const swap = (text, from, to) => { if (!from.test(text)) throw new Error('the glass has changed: ' + from); return text.replace(from, () => to); };
const GLASS = swap(swap(swap(swap(swap(reededFrag,
  /float depthAt\(vec2 p\) \{[\s\S]*?\n\}/, `float depthAt(vec2 p) { float d = GLASS_TEX(inputBuffer, clamp(p, vec2(0.0), vec2(1.0))).a; return d < 0.03 ? 280.0 : ${NEAR[1].toFixed(1)} - ${(NEAR[1] - NEAR[0]).toFixed(1)} * d; }`),
/vec3 tap\(vec2 p\) \{[^\n]*\}/, 'vec3 tap(vec2 p) { return picture(p); }'),
// (Frosted, the glass runs right up to the head: its blur has nothing of the head in it, see DOWN. Where it is clear, a view
// that meets the head is still left out.)
/vec3 reedView\(/, 'float clearOf(float a) { return 1.0 - smoothstep(0.2, 0.32, a); }\nvec3 reedView('),
/pane\) \* frontAmt;/, 'pane) * frontAmt * clearOf(a);'),
// (Its edge along the head is as soft as the picture's own: the mean of four looks half a step apart.)
/float depthMask = mix\(smoothstep\(pane\.x, pane\.y, depthMeters\), 1\.0, uCalm\);/, `vec2 beside = 0.9 * texelSize;
  float depthMask = uAll > 0.5 ? 1.0 : 1.0 - 0.25 * (frontAt(uv + beside, pane) + frontAt(uv - beside, pane) + frontAt(uv + vec2(beside.x, -beside.y), pane) + frontAt(uv + vec2(-beside.x, beside.y), pane));
  depthMask = mix(depthMask, 1.0, uCalm);`);
if (!GLASS.includes(PYR_GLSL) || !GLASS.includes('frontAt(seen, pane) * frontAmt)')) throw new Error('the glass has changed: its blur');
const GLASS_HERE = GLASS.replace('frontAt(seen, pane) * frontAmt)', 'frontAt(seen, pane) * frontAmt * clearOf(a))');

export const FINISH = HEAD + GRAIN_GLSL + /* glsl */`
uniform sampler2D inputBuffer;
uniform vec2 texelSize;
uniform float uAll;       // the glass is in front of everything, all over: nothing is seen past it
vec3 picture(vec2 p);
const float THRU = 0.56; // (the real head's clearness, in the film's measure)
` + GLASS_HERE + TILES + /* glsl */`
uniform vec4 uFoot;       // the bottom blur's height and strength; the ivory at the picture's foot (Contact): from there down, how much
uniform float uIvoryBy;   // ... and by where it is all ivory
uniform float uFlat;      // the glass has nothing to bend (the red room fills the screen)
uniform float uTone;      // the picture's tones settle behind copy
uniform sampler2D uWords;
uniform vec4 uWordsAt;    // the words: their top and height on the canvas (shares of it, y down), texture px per css px, how much
uniform vec2 uWordsZoom;  // their size, turned over, and the height it is about (as above)
uniform vec3 uWordsBlur;  // they blur toward the top of the screen: from, to (as above), css px at most
uniform vec2 uWordsSeen;  // the hair's glass ends show them where the sun has reached the head: how much, its lag (IRID_COVER_GLSL)
uniform sampler2D uField;  // the words' way in (moltenWords.js): their pen lines,
uniform vec4 uMolten;      // how far all of it, where the big words begin, the time, a pixel in css px,
uniform vec4 uPens;        // half a stroke of the small line's and of the big words' (css px), how far each has come,
uniform vec4 uTagline;     // the tagline's box: it only fades in
uniform vec4 uVeil;       // Work's veil: its top and bottom edge, a fifth of the screen (as above), whether it is there
uniform vec2 uVeilIn;     // the page's area on the canvas: above and below it, behind Safari's bars, the veil is as dark as at its edge
uniform vec3 uScrim;      // the light shade behind copy: how much, the middle's height, the screen's (as above)
uniform vec2 uGrain;    // on black, in the midtones (grainStrength)
uniform vec4 uEdge;       // tablets: the colour of Safari's bar, which the picture runs into at its top, how much,
uniform float uEdgeHigh;  // over so much of it

vec3 picture(vec2 p) {
  p = clamp(p, vec2(0.0), vec2(1.0));
  vec3 c = textureLod(inputBuffer, p, 0.0).rgb;
  float level = pow(1.0 - smoothstep(0.0, uFoot.x, p.y), 1.35) * uFoot.y;
  level = max(level, uCalm * ${CALM.levels.toFixed(2)} + 0.5 * level * uCalm);
  return level < 0.002 ? c : pyramid(c, p, level);
}

${MOLTEN_GLSL}
float wordsBlur(float yTop) { return uWordsBlur.z * pow(1.0 - smoothstep(uWordsBlur.y, uWordsBlur.x, yTop), 1.6); } // (css px)
// The words as they are so far (w: whole, multiplied by its alpha).
vec4 soFar(vec4 w, vec2 at, float yTop) {
  vec2 q = vec2(at.x, (at.y - uWordsAt.x) / uWordsAt.y);
  if (all(greaterThan(q, uTagline.xy)) && all(lessThan(q, uTagline.zw))) return w * smoothstep(0.5, 0.8, uPens.z);
  bool small = q.y < uMolten.y;
  float px = small ? uPens.x : uPens.y, p = small ? uPens.z : uPens.w, done;
  if (p >= 1.0) return w;
  vec4 F = textureLod(uField, vec2(q.x, 1.0 - q.y), 0.0);
  if (moltenNone(F, p)) return vec4(0.0);
  if (moltenCold(F, p)) return w;
  float soft = 1.6 * wordsBlur(yTop); // (where they blur away at the top, what is still hot softens with them)
  vec3 ivory = w.a > 0.01 ? w.rgb / w.a : vec3(1.0, 0.92, 0.85);
  vec4 hot = molten(F, p, px, uMolten.w + soft, q * vec2(resolution.x, uWordsAt.y * resolution.y) / px, uMolten.z, w.a, ivory, 0.0, done);
  return vec4(mix(hot.rgb, ivory, done) * hot.a, hot.a);
}

// at: the place on them, as laid out (x, and y down the canvas); yTop: on the screen.
vec4 wordsAt(vec2 at, float yTop) {
  vec2 q = vec2(at.x, (at.y - uWordsAt.x) / uWordsAt.y);
  if (q.y < 0.0 || q.y > 1.0 || q.x < 0.0 || q.x > 1.0) return vec4(0.0);
  float px = wordsBlur(yTop);
  if (px < 0.4) return textureLod(uWords, q, 0.0);
  vec2 r = px * uWordsAt.z / vec2(textureSize(uWords, 0));
  float lod = log2(max(px * uWordsAt.z * 0.75, 1.0)), a = ditherNoise(gl_FragCoord.xy) * 400.0;
  vec2 d = vec2(cos(a), sin(a));
  vec4 c = textureLod(uWords, q + d * r, lod) + textureLod(uWords, q - d * r, lod);
  d = vec2(-d.y, d.x) * 0.6;
  return (c + textureLod(uWords, q + d * r, lod) + textureLod(uWords, q - d * r, lod)) * 0.25;
}

float ramp(float x) { // the veil's black, every 20% of the screen in from its edge (backgroundVeil.js, RAMP)
  return x <= 0.0 ? 0.0 : x < 1.0 ? 0.08 * x : x < 2.0 ? mix(0.08, 0.24, x - 1.0) : x < 3.0 ? mix(0.24, 0.55, x - 2.0) : min(mix(0.55, 1.0, x - 3.0), 1.0);
}

void main() {
  float yTop = 1.0 - vUv.y;
  float yVeil = clamp(yTop, uVeilIn.x, uVeilIn.y), veil = uVeil.w > 0.5 ? ramp(min(yVeil - uVeil.x, uVeil.y - yVeil) / uVeil.z) : 0.0;
  if (veil > 0.996) { fragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

  float depth = texture(inputBuffer, vUv).a;
  vec4 c = vec4(uAll > 0.5 ? vec3(0.0) : picture(vUv), 1.0);
  if (uFlat < 0.5) mainImage(vec4(c.rgb, 1.0), vUv, c);
  vec3 col = c.rgb;

  // The words: behind the head, and seen through the glass ends of its hair, a little bent there.
  float yWords = uWordsZoom.y + (yTop - uWordsZoom.y) * uWordsZoom.x;
  if (uWordsAt.w > 0.001 && yWords > uWordsAt.x && yWords < uWordsAt.x + uWordsAt.y) {
    float m = matte(depth), clear = 0.0;
    vec2 off = vec2(0.0);
    float seen = uWordsSeen.x > 0.01 && m > 0.02 ? uWordsSeen.x * (1.0 - smoothstep(-0.09, 0.09, distance(vec2((vUv.x - 0.5) * resolution.x / resolution.y, vUv.y), uSun.xy) - uSun.z + uWordsSeen.y)) : 0.0;
    if (seen > 0.01) {
      vec2 tile = tileAt(vUv) * vec2(0.25, 0.5 * ROW) + vec2(0.0, 2.0 * ROW), e = vec2(0.0016, 0.0);
      if (uSolo > 0.5) { tile = tileAt(vUv) * vec2(0.5, 1.0 - SOLO) + vec2(0.5, SOLO); e *= 2.0; }
      vec2 thru = vec2(texture(uFilm, tile).r, texture(uFilm, tile + e).r - texture(uFilm, tile - e).r);
#ifdef LOOKS
      if (uLive > 0.001) {
        vec2 p = vec2(plain.x, 1.0 - plain.y), d = vec2(0.0032, 0.0);
        thru = mix(thru, THRU * vec2(texture(uLiveDepth, p).a, texture(uLiveDepth, p + d).a - texture(uLiveDepth, p - d).a), uLive);
      }
#endif
      clear = min(1.0, 1.25 * thru.x) * seen;
      off = vec2(1.0, 0.5) * thru.y * 14.0 * m / resolution;
    }
    vec2 at = vec2(0.5 + (vUv.x - 0.5) * uWordsZoom.x, yWords) + off;
    vec4 w = wordsAt(at, yTop + off.y);
    if (uMolten.x < 1.0) w = soFar(w, at, yTop + off.y);
    w *= uWordsAt.w * (1.0 - m + m * clear);
    col = col * (1.0 - w.a) + w.rgb;
  }

  if (uTone > 0.001) {
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float settled = lum * mix(1.0, ${CALM.gain.toFixed(2)}, uTone) / (1.0 + lum * uTone * ${CALM.knee.toFixed(2)});
    col = mix(col * settled / max(lum, 1e-4), vec3(settled), ${CALM.desat.toFixed(2)} * uTone);
  }
  float foot = uFoot.w > 0.001 ? uFoot.w * smoothstep(uFoot.z, uIvoryBy, yTop) : 0.0;
  if (foot > 0.0) col = mix(col, vec3(${IVORY.map((v) => (v / 255).toFixed(4)).join(', ')}), foot);
  if (uScrim.x > 0.001) {
    float d = length(vec2(vUv.x - 0.5, (yTop - uScrim.y) / uScrim.z) / vec2(1.2, 0.75));
    col *= 1.0 - uScrim.x * mix(mix(1.0, 0.82, min(d / 0.45, 1.0)), 0.45, clamp((d - 0.45) / 0.55, 0.0, 1.0));
  }
  col *= 1.0 - veil;
  col = grain(col, gl_FragCoord.xy, uGrain * (1.0 - foot)); // (none by the foot, where the page goes on without)
  if (yTop < uEdgeHigh) col = mix(col, uEdge.rgb, uEdge.a * pow(1.0 - yTop / uEdgeHigh, 1.35));
  fragColor = vec4(col, 1.0);
}`;

export const FOOT = BOTTOM_BLUR;
