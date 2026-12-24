// Rounded edges on the head, the hair and the sweater: light rolls round every outward edge as it would round a fillet,
// and where a reflection is already bright it flares and runs along the edge as a thin line. In dark mode and section 2's
// red room (light mode shows a bake, unlit).
// The model itself keeps its sharp edges. Each vertex knows how far the nearest edge of its own surface is and which way
// that edge faces, halfway between its two sides (made at every head:build: tools/head/fillet.py, shipped as the vertex
// colour); here the normal turns toward that direction as the edge comes near, from both sides.
const REACH = 8; // must match fillet.py's (model units)
// Tune each material on its own line; save and reload, no model rebuild needed. One left out keeps its sharp edges.
//   width    how far from the edge the rounding starts, on each side (model units; the head is about 20 tall). The model
//            is cut finely enough for up to 0.08.
//   round    how it turns: 1 like an arc, higher gentler at first and tighter at the edge itself.
//   polish   the edge's own roughness, times the surface's: lower is a tighter, brighter line.
//   glint    how much a reflection brightens on the edge in dark mode. Bright ones gain most, so the light comes and goes
//            along an edge instead of outlining it.
//   grooves  how many times deeper the brushed grooves are where they run out over the edge, cutting its light up (dark
//            mode; 1: as deep as on the surface around it).
//   lacquer  glint in section 2, on the black lacquer (the sweater has a rim light there instead: sheen in IRID.Sweater).
// The sweater is matte black cloth, with next to nothing for a glint to brighten. Its edges get a sheen of their own:
//   sheen    how much of the scene's light the edge mirrors, of 1 (the cloth: 0.04). Whatever the lights and the room
//            give at each place, so it changes along the edge and as the shoulders move.
//   least    the least its light is wide, on each side (pixels). It doesn't fade where it would be narrower, as the others do.
//   turn     how far the surface has to turn at the edge for all of the light (1 - the cosine of half the angle; the others 0.03).
export const FILLET = {
  Face: { width: 0.0715, round: 1.2, polish: 1.04, glint: 1.09, grooves: 1.4, lacquer: 0.52 },
  Hair: { width: 0.0572, round: 0.48, polish: 1.04, glint: 1.98, grooves: 0.658, lacquer: 0.379 },
  Sweater: { width: 0.2, round: 1.6, polish: 0.4, glint: 0.5, grooves: 1, lacquer: 0, sheen: 0.32, least: 2.5, turn: 0.008 },
};
// In the scene's own pixels: the rounding is drawn at least MIN_PX wide; where a surface is seen so nearly edge-on that it
// would really be narrower than FADE[1] it fades, and under FADE[0] it is gone (it showed as dotted lines on outlines).
const MIN_PX = 1.5, FADE = [0.8, 1.9];
const FACING = 0.12; // the edge's direction never turns further from the viewer than this (0 is square to the view)
const KNEE = 1;     // the reflection that takes half of the glint
const CUT = 2.5;    // how much a groove takes from the glint

/** A mesh fresh from the loader: its vertex colour is the edges' data, not a colour. */
export function takeFillet(mesh) {
  const g = mesh.geometry, data = g.attributes.color;
  if (!data) return;
  g.setAttribute('fillet', data);
  g.deleteAttribute('color');
  mesh.material.vertexColors = false;
}

/** This mesh's settings, or null if its edges stay sharp. */
export const filletOf = (mesh, key) => (mesh.geometry.attributes.fillet && FILLET[key]) || null;

export const FILLET_VERTEX_PARS = /* glsl */`
  attribute vec4 fillet;
  varying vec4 vFillet; // the edge's direction (view space), and how far it is (model units)
`;
/** After the normal and its skinning (skinMatrix). */
export const FILLET_VERTEX_MAIN = /* glsl */`
  {
    vec3 filletDir = fillet.xyz * 2.0 - 1.0;
    #ifdef USE_SKINNING
    filletDir = (skinMatrix * vec4(filletDir, 0.0)).xyz;
    #endif
    vFillet = vec4(normalMatrix * filletDir, fillet.w * fillet.w * ${REACH.toFixed(1)});
  }
`;

/** The fragment side. filletRound(): the normal n (facing the viewer, as side says) rounded; it leaves filletAt, how far
 *  into the rounding this pixel is (0..1), and filletLit, the same less on edges that hardly turn (so a line fades out
 *  where its crease does). */
export const filletGLSL = (f) => /* glsl */`
  varying vec4 vFillet;
  float filletAt = 0.0;
  float filletLit = 0.0;
  vec3 filletRound(vec3 n, float side) {
    float px = fwidth(vFillet.w); // model units to a pixel, across the edge
    float width = max(${f.width.toFixed(4)}, ${(f.least || MIN_PX).toFixed(2)} * px);
    vec3 edge = normalize(vFillet.xyz) * side;
    edge = normalize(vec3(edge.xy, max(edge.z, ${FACING.toFixed(2)})));
    filletAt = pow(clamp(1.0 - vFillet.w / width, 0.0, 1.0), ${f.round.toFixed(3)})${f.least ? '' : `
      * smoothstep(${FADE[0].toFixed(2)}, ${FADE[1].toFixed(2)}, ${f.width.toFixed(4)} / max(px, 1e-6))`};
    filletLit = filletAt * smoothstep(${((f.turn || 0.03) / 15).toFixed(5)}, ${(f.turn || 0.03).toFixed(4)}, 1.0 - dot(n, edge));
    return normalize(mix(n, edge, filletAt));
  }
  // The sweater's rim in section 2 (iridescence.js): 1 on the cloth that turns away from us (flat: the normal before it is
  // rounded) and on the edge, fading into the front over twice the rounding's width, and at least three pixels.
  float filletRim(vec3 flat_) {
    float near = 1.0 - smoothstep(0.0, max(${(2 * f.width).toFixed(4)}, 3.0 * fwidth(vFillet.w)), vFillet.w);
    return max(near, 1.0 - smoothstep(0.17, 0.37, abs(normalize(flat_).z)));
  }
  // How many times deeper the grooves are here (row: which one, a varying quantity across them). Only those that cross the
  // edge: ones running along it are thinner than a pixel there, and showed as a row of dots.
  float filletGrooves(float row) {
    vec2 a = vec2(dFdx(row), dFdy(row)), b = vec2(dFdx(vFillet.w), dFdy(vFillet.w));
    float along = dot(a, b);
    return 1.0 + ${(f.grooves - 1).toFixed(3)} * filletLit * (1.0 - along * along / max(dot(a, a) * dot(b, b), 1e-12));
  }
  // The line of light on the edge: dark in a groove, bright on the ridge beside it (streak: brushRead()'s level).
  float filletGlint(float strength, float streak) { return strength * filletLit * clamp(1.0 + ${CUT.toFixed(2)} * streak, 0.0, 2.0); }
`;
const swap = (frag, from, to) => {
  if (!frag.includes(from)) throw new Error('edgeFillet: not in the shader: ' + from);
  return frag.replace(from, to);
};
const LIGHTS = '#include <lights_physical_fragment>', LIT = '#include <lights_fragment_end>';
/** Puts the rounding into a lit (standard) material's fragment shader; streaks(frag) adds the brushed metal after it, whose
 *  grooves tilt the rounded normal as they tilt the flat one. */
export function filletLighting(f, frag, streaks = null) {
  if (f.sheen) frag = swap(frag, LIGHTS, LIGHTS + `
    material.specularColor = mix(material.specularColor, vec3(${f.sheen.toFixed(3)}), filletLit);`);
  frag = filletGLSL(f) + swap(frag, LIGHTS, `
    normal = filletRound(normal, gl_FrontFacing ? 1.0 : -1.0);
    geometryNormal = normal; // (three widens the highlight by how fast this turns from pixel to pixel: no sparkle)
    roughnessFactor *= mix(1.0, ${f.polish.toFixed(3)}, filletLit);
    ` + LIGHTS);
  if (streaks) frag = streaks(frag);
  return swap(frag, LIT, LIT + `
    {
      vec3 seen = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
      float level = max(seen.r, max(seen.g, seen.b));
      float gain = 1.0 + filletGlint(${f.glint.toFixed(3)}${streaks ? ' * uBrushLevel, brS.x' : ', 0.0'}) * level / (level + ${KNEE.toFixed(3)});
      reflectedLight.directSpecular *= gain;
      reflectedLight.indirectSpecular *= gain;
    }
  `);
}
