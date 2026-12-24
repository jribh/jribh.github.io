// Where section 2's sun and Contact's light are on screen, and the red room itself, as shader text without the 3D library:
// for the scene (iridescence.js, which explains them and has the uniforms) and the phones' filmed one (phone/scene.js).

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
  // The sun at frag (gl_FragCoord's px): 1 inside its disc. lag: 0 for the room and what stands in it, which it cuts with
  // a hard edge; for the head, how far behind that edge its light arrives (screen heights; none on the way out,
  // uIridZone.w), in a soft front. edge: the light round the edge: on the room a corona just outside the disc, on the
  // head the sun behind it, on its edges, until the head's own light comes.
  float iridZoneAt(vec2 frag, float lag, out vec3 edge) {
    vec2 s = frag / max(uIridRes, vec2(1.0));
    vec2 p = vec2((s.x - 0.5) * uIridRes.x / max(uIridRes.y, 1.0), s.y) - uIridZone.xy;
    float d = length(p) - uIridZone.z; // from the disc's edge (screen heights): under 0 inside it
    if (lag <= 0.0) {
      float px = 1.2 / max(uIridRes.y, 1.0);
      edge = step(0.0, d) * smoothstep(0.0, 0.10, uIridZone.z) * (0.34 * exp(-d / 0.022) + 0.30 * exp(-d / 0.13)) * vec3(1.0, 0.20, 0.07);
      return 1.0 - smoothstep(-px, px, d);
    }
    float w = 1.0 - smoothstep(-0.09, 0.09, d + lag * uIridZone.w);
    edge = (1.0 - w) * (1.0 - smoothstep(-0.10, 0.12, d)) * vec3(1.0, 0.24, 0.08);
    return w;
  }
  // How far the look has the picture there, given the sun's share z of it: with what the switch asks for (which spreads
  // from the bottom centre) and Contact's other mode.
  float iridCoverOf(vec2 frag, float lag, float z, inout vec3 edge) {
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
      w = mix(w0, w, t);
    }
    if (uDawn.w > 0.5) { float d = 1.0 - dawnAt(frag, lag); w *= d; edge *= d; }
    return w;
  }
  float iridCover(vec2 frag, float lag, out vec3 edge) {
    edge = vec3(0.0);
    if (uIridOn > 1.5) return 1.0;
    if (uIridOn < 0.5) return 0.0;
    return iridCoverOf(frag, lag, iridZoneAt(frag, lag, edge), edge);
  }
`;

/** A reed's own shading on the red, s -1..1 across it (added to 1): the room's, and the glass's in front of it. */
export const REED_RELIEF_GLSL = /* glsl */`
  float reedRelief(float s) {
    float g = (s + 0.55) / 0.22;
    return 0.022 * (exp(-g * g) - 0.6 * smoothstep(0.35, 1.0, abs(s)));
  }
`;

/**
 * The room, at p (screen heights, x from the middle, y from the bottom): inside the sun. One vermilion, a little hotter
 * behind the head and deeper toward the corners. Drawn in the background's own shader, no pass of its own. The site's
 * reeds are barely there on it: the glass's while its pass runs (it bends the sun's edge), and once the sun is everywhere,
 * with nothing left to bend, the pass rests and the room draws the same ones itself (uIridReed).
 */
export const IRID_ROOM_GLSL = /* glsl */`
  ${REED_RELIEF_GLSL}
  uniform float uIridReed;
  vec3 iridRoom(vec2 p, vec3 edge) {
    // (Written for what the picture's grade makes of it: it turns red a little to orange, and takes some light.)
    vec3 c = mix(vec3(1.180, 0.175, 0.125), vec3(0.930, 0.045, 0.075), smoothstep(0.10, 1.15, length((p - vec2(0.0, 0.58)) * vec2(0.85, 1.0))));
    if (uIridReed <= 0.0) return c;
    float out2 = abs(p.x) * uIridRes.y / max(uIridRes.x, 1.0); // clear down the middle, as the glass is
    return c * (1.0 + smoothstep(0.05, 0.22, out2) * reedRelief(fract(p.x / uIridReed) * 2.0 - 1.0));
  }
`;
