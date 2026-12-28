// How section 2's words (EYE CANDY, BEYOND PRETTY) come in, tied to the scroll both ways: a white-hot line runs along
// every letter, from the head outward, swells to the letter's full weight like metal in a mould, and cools to ivory.
// Plain numbers and shader code, no 3D library; the live scene draws it (sceneText.js), and the
// phones' filmed one (phone/scene.js, kit.molten). Tablets show the words whole.
//
// The words themselves are drawn once, whole. The way in is worked out per pixel from a "field" (strokeField): for every point
// the way to the nearest pen line, and when the line gets there. Once in place it is off, and they are drawn as they are.

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ---------------- When ----------------
// By how far section 2 has come up the screen (0: its top at the screen's foot, 1: in place, on from there as it leaves). It goes on
// while the words travel up the screen: done as the section is in place, the letters made themselves far too fast for the user, and
// holding the page still meanwhile was turned down (the scroll must stay continuous). EYE CANDY stands higher and leaves first, so
// it is done sooner. On the cover layout (layout.js) they stand higher still; there it begins while they are behind the
// head, the outer letters forming down either side of it (begun as they cleared the hair, it was too late for the user).
const SPAN = {
  wide: { from: 0.52, eye: 1.02, big: 1.14 },
  cover: { from: 0.42, eye: 1.00, big: 1.10 },
};
const spanFor = (cover) => (cover ? SPAN.cover : SPAN.wide);
/** Where the way in is for a place of the section's (s, as above): s within the span. */
export const moltenPlace = (s, cover) => { const S = spanFor(cover); return Math.min(S.big, Math.max(S.from, s)); };
/** How far a word has come in at such a place, 0..1. */
export const moltenProgress = (key, at, cover) => { const S = spanFor(cover); return clamp01((at - S.from) / ((key === 'eye' ? S.eye : S.big) - S.from)); };
// It trails the scroll a little, so a flick still shows it and it flows on for a moment as the page comes to rest. (1/s)
const FOLLOW = { on: 6, back: 10 };
/** The next frame's place, from this one's towards `to`. */
export function follow(at, to, dt) {
  const next = at + (to - at) * (1 - Math.exp(-Math.min(dt, 0.05) * (to < at ? FOLLOW.back : FOLLOW.on)));
  return Math.abs(to - next) < 5e-4 ? to : next;
}
// All the while the words come very slowly nearer, out from behind the head to both sides, while the camera draws back from it
// a little: that is what gives the two their depth. At one rate, the page's own (no ease, no lag), and as they are laid out where
// the section is in place. ZOOM: how much per screen scrolled (four times this was too much for the user).
const ZOOM = { wide: 0.04, cover: 0.03 };
/** Their size at a place of the section's (s, as above), about the middle of the screen and of BEYOND PRETTY. */
export const wordsZoom = (s, cover) => Math.exp((cover ? ZOOM.cover : ZOOM.wide) * (Math.min(2, Math.max(0, s)) - 1));
// How thick the line starts, as a share of the full weight (a hairline was too thin for the user).
const LINE = 0.26;
// Within that: the line has been everywhere by TRACED; each place then swells and cools by its own age (the shader's AGES).
const TRACED = 0.50;

// ---------------- The pen lines ----------------
// Each letter's middle line, in the units of its drawing (assets/beyond_svg.svg and pretty_svg.svg, the designer's own paths; EYE
// CANDY's outline). Where two meet they share the very point, and open ends stop half a stroke short of the letter's: lines that ran
// past each other, as those drawings' do under their full weight, showed as crosses at the corners.
// [path, letter from the head outward 0..1]; one that starts on another goes after it.
export const PENS = {
  beyond: { w: 631, h: 500, half: 15, lines: [
    ['M548.5 17.174V483.174', 0], ['M548.5 17.174H583.132C600.806 17.174 615.133 31.501 615.132 49.174L615.126 451.174C615.126 468.847 600.799 483.174 583.126 483.174H548.5', 0],
    ['M427 483.174V17.174L499.5 483.174V17.174', 0.2],
    ['M345 17.174H343.868C326.194 17.174 311.867 31.501 311.868 49.174L311.874 451.174C311.874 468.847 326.201 483.174 343.874 483.174H345', 0.4],
    ['M345 17.174H346.132C363.806 17.174 378.133 31.501 378.132 49.174L378.126 451.174C378.126 468.847 363.799 483.174 346.126 483.174H345', 0.4],
    ['M274 17.174L240 146.674V483.174', 0.6],
    ['M240 146.674L204 17.174H129.5V482.674H175', 0.8], ['M129.5 115.174H172', 0.8],
    ['M16 17.8V482.174', 1], ['M16 17.8L51.689 18.022C66.527 18.126 78.5 30.183 78.5 45.021V84.387C78.5 99.229 66.52 111.289 51.678 111.386L16 111.674H57C71.912 111.674 84 123.762 84 138.674V455.174C84 470.086 71.912 482.174 57 482.174H16', 1],
  ] },
  pretty: { w: 554, h: 496, half: 15, lines: [
    ['M15.5 15.356V480', 0], ['M15.5 15.356H52C66.912 15.356 79 27.444 79 42.356V99.356C79 114.267 66.912 126.355 52 126.355H15.5', 0],
    ['M122 15.356V480', 0.2], ['M122 15.356H158.5C173.412 15.356 185.5 27.444 185.5 42.356V82.225C185.5 96.992 173.637 109.019 158.872 109.223L122 109.855H158.5C173.412 109.855 185.5 121.944 185.5 136.855V480', 0.2],
    ['M281 480.856H235V15.356H462L498 144.856', 0.4], ['M235 113.355H278', 0.4],
    ['M334 15.356V480', 0.6], ['M410 15.356V480', 0.8],
    ['M532.4 15.356L498 144.856V480', 1],
  ] },
  // (in the font's units; top: the room above the capitals in its viewBox, sectionTwoWords.js)
  eye: { w: 7568, h: 1820, top: 30, half: 110, lines: [
    ['M6883.3 92L7158.5 955', 0], ['M7417 92L7158.5 955', 0], ['M7158.5 955V1668', 0],
    ['M6007.3 87V1672', 1 / 7], ['M6007.3 87H6226.3C6396.3 87 6489.3 180 6489.3 470V1260C6489.3 1570 6396.3 1672 6226.3 1672H6007.3', 1 / 7],
    ['M4966.2 1668V92L5509.2 1668V92', 2 / 7],
    ['M4250 92L3968 1668', 3 / 7], ['M4250 92L4552 1668', 3 / 7], ['M4026.7 1340H4489', 3 / 7],
    ['M3581.8 590V480C3581.8 200 3491.8 75 3347.8 75C3188.8 75 3097.8 200 3097.8 498V1248C3097.8 1546 3196.8 1688 3342.8 1688C3506.8 1688 3582.8 1560 3582.8 1254V1130', 4 / 7],
    ['M1869.4 92V1668', 5 / 7], ['M1869.4 92H2220', 5 / 7], ['M1869.4 860H2198', 5 / 7], ['M1869.4 1668H2223', 5 / 7],
    ['M926 92L1201.2 955', 6 / 7], ['M1459.7 92L1201.2 955', 6 / 7], ['M1201.2 955V1668', 6 / 7],
    ['M251 92V1668', 1], ['M251 92H602', 1], ['M251 860H580', 1], ['M251 1668H605', 1],
  ] },
};

/** A path (M, L, H, V, C, absolute) as corners: exact where it is straight, so its corners stay corners and it costs little. */
function corners(d) {
  const out = [];
  let x = 0, y = 0;
  for (const [, c, rest] of d.matchAll(/([MLHVC])([^MLHVC]*)/g)) {
    const n = (rest.match(/-?[\d.]+/g) || []).map(Number);
    if (c === 'H') out.push([(x = n[0]), y]);
    else if (c === 'V') out.push([x, (y = n[0])]);
    else if (c === 'C') {
      for (let i = 1; i <= 10; i++) {
        const t = i / 10, u = 1 - t, a = u * u * u, b = 3 * u * u * t, e = 3 * u * t * t, f = t * t * t;
        out.push([a * x + b * n[0] + e * n[2] + f * n[4], a * y + b * n[1] + e * n[3] + f * n[5]]);
      }
      [x, y] = [n[4], n[5]];
    } else out.push([(x = n[0]), (y = n[1])]);
  }
  return out;
}

/**
 * One word's lines, placed on a field: segments [x0, y0, t0, x1, y1, t1], t: when the line is there, 0..1. It is one line that
 * branches: what starts on another line starts as that one comes by; the rest by how far their letter is from the head.
 * at: { x, y, scale }: where the word's own 0, 0 is on the field, and the field's px per unit.
 */
export function penSegments(key, at) {
  const { lines, half, top = 0 } = PENS[key], k = at.scale;
  const placed = lines.map(([d, order]) => {
    const pts = corners(d).map(([x, y]) => ({ x: at.x + x * k, y: at.y + (y + top) * k, t: 0 }));
    let len = 0;
    pts.forEach((p, i) => { if (i) len += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y); p.t = len; });
    return { pts, len, order };
  });
  const longest = Math.max(...placed.map((l) => l.len));
  let end = 0;
  placed.forEach(({ pts, len, order }, i) => {
    let from = order * 0.6 * longest, close = 0.25 * half * k;
    for (const { pts: q } of placed.slice(0, i)) for (let j = 1; j < q.length; j++) {
      const w = toSegment(pts[0].x, pts[0].y, q[j - 1], q[j]);
      if (w.d < close) { close = w.d; from = w.t; }
    }
    for (const p of pts) p.t += from;
    end = Math.max(end, from + len);
  });
  // Where a line ends on one that has been there before, its last bit goes by that one's time: the joint is whole from the first,
  // and the line runs into it (by its own, later time it cut a notch into it).
  const H = half * k;
  for (const { pts } of placed) {
    const z = pts[pts.length - 1], y = pts[pts.length - 2], last = Math.hypot(z.x - y.x, z.y - y.y);
    let there = z.t;
    for (const { pts: q } of placed) if (q !== pts) for (let j = 1; j < q.length; j++) {
      const w = toSegment(z.x, z.y, q[j - 1], q[j]);
      if (w.d < 0.25 * H) there = Math.min(there, w.t);
    }
    if (there < z.t && last > 1.5 * H) {
      const u = 1 - 1.4 * H / last;
      pts.splice(-1, 1, { x: y.x + (z.x - y.x) * u, y: y.y + (z.y - y.y) * u, t: y.t + (z.t - y.t) * u }, { ...z, t: there });
    }
  }
  return { half: H, segments: placed.map(({ pts }) => pts.map((p) => ({ ...p, t: p.t / end }))) };
}
function toSegment(x, y, a, b) {
  const ex = b.x - a.x, ey = b.y - a.y, px = x - a.x, py = y - a.y;
  const u = clamp01((px * ex + py * ey) / (ex * ex + ey * ey || 1e-6)), dx = px - ex * u, dy = py - ey * u;
  return { d: Math.hypot(dx, dy), dx, dy, t: a.t + (b.t - a.t) * u };
}

// Half floats (textures of them can be read in between on every device with WebGL 2).
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function half(v) {
  f32[0] = v;
  const b = u32[0], s = (b >>> 16) & 0x8000, e = ((b >>> 23) & 255) - 112;
  return e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | ((b >>> 13) & 1023);
}

/** How far from a line the field knows of it, in half strokes: the glow ends before. */
export const REACH = 3.1;
/**
 * words: [penSegments()]. A w × h field, RGBA half floats, all lengths in half strokes: the way to the nearest line (x, y), its
 * distance with the joins run together as liquid does, and when the line gets there. Rows from the bottom, as WebGL has them.
 * Worked out a few ms at a time (SLICE), as it is made under the loading screen, whose logo and bar move meanwhile.
 */
const SLICE = 4;
export async function strokeField(w, h, words) {
  let slice = performance.now();
  const breathe = async () => {
    if (performance.now() - slice < SLICE) return;
    await new Promise((r) => setTimeout(r, 0));
    slice = performance.now();
  };
  const n = w * h, FAR = REACH + 0.2;
  const best = new Float32Array(n).fill(FAR), vx = new Float32Array(n).fill(FAR), vy = new Float32Array(n);
  const sum = new Float32Array(n), much = new Float32Array(n), late = new Float32Array(n);
  const early = new Float32Array(n).fill(9), lines = []; // (each line's own part: its distance and its time, in its box)
  for (const { half: H, segments } of words) for (const pts of segments) {
    let X0 = w, X1 = 0, Y0 = h, Y1 = 0;
    const R = REACH * H;
    for (const p of pts) { X0 = Math.min(X0, p.x - R); X1 = Math.max(X1, p.x + R); Y0 = Math.min(Y0, p.y - R); Y1 = Math.max(Y1, p.y + R); }
    X0 = Math.max(0, Math.floor(X0)); X1 = Math.min(w - 1, Math.ceil(X1)); Y0 = Math.max(0, Math.floor(Y0)); Y1 = Math.min(h - 1, Math.ceil(Y1));
    const bw = X1 - X0 + 1, near = new Float32Array(bw * (Y1 - Y0 + 1)).fill(REACH), when = new Float32Array(near.length);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], ex = b.x - a.x, ey = b.y - a.y, ee = ex * ex + ey * ey || 1e-6, dt = b.t - a.t;
      const x0 = Math.max(X0, Math.floor(Math.min(a.x, b.x) - R)), x1 = Math.min(X1, Math.ceil(Math.max(a.x, b.x) + R));
      const y0 = Math.max(Y0, Math.floor(Math.min(a.y, b.y) - R)), y1 = Math.min(Y1, Math.ceil(Math.max(a.y, b.y) + R));
      for (let y = y0; y <= y1; y++) for (let x = x0, j = y * w + x0, o = (y - Y0) * bw + x0 - X0; x <= x1; x++, j++, o++) {
        const px = x + 0.5 - a.x, py = y + 0.5 - a.y;
        let u = (px * ex + py * ey) / ee; u = u < 0 ? 0 : u > 1 ? 1 : u;
        const dx = (px - ex * u) / H, dy = (py - ey * u) / H, d = Math.sqrt(dx * dx + dy * dy);
        if (d < near[o]) { near[o] = d; when[o] = a.t + dt * u; }
        if (d < best[j]) { best[j] = d; vx[j] = dx; vy[j] = dy; }
      }
      await breathe();
    }
    for (let y = Y0, o = 0; y <= Y1; y++) for (let x = X0, j = y * w + X0; x <= X1; x++, j++, o++) if (near[o] < 1.5 && when[o] < early[j]) early[j] = when[o];
    lines.push({ X0, X1, Y0, Y1, near, when });
    await breathe();
  }
  // When: from all the lines near by, the nearest most, and where they meet the earliest, so that the place fills with the first and
  // the other grows out of it. (By the nearest alone the letters were pinched there; the earliest further out too, and one line's
  // glow lit up round its neighbour, which showed as faint outlines between the letters.)
  for (const { X0, X1, Y0, Y1, near, when } of lines) {
    for (let y = Y0, o = 0; y <= Y1; y++) for (let x = X0, j = y * w + X0; x <= X1; x++, j++, o++) {
      const d = near[o];
      if (d >= REACH) continue;
      sum[j] += Math.exp(-d * 3);
      const later = when[o] - early[j], m = Math.exp(-d * (2.1 + 1.6 * d) - (later > 0 ? 16 * later * Math.exp(-0.7 * d * d) : 0));
      much[j] += m; late[j] += m * when[o];
    }
    await breathe();
  }
  const data = new Uint16Array(n * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0, j = y * w, o = (h - 1 - y) * w * 4; x < w; x++, j++, o += 4) {
      data[o] = half(vx[j]); data[o + 1] = half(vy[j]);
      data[o + 2] = half(sum[j] > 0 ? Math.min(best[j], -Math.log(sum[j]) / 3) : FAR);
      data[o + 3] = half(much[j] > 0 ? 0.01 + (TRACED - 0.01) * Math.pow(late[j] / much[j], 0.9) : 9);
    }
    if (y % 32 === 31) await breathe();
  }
  return data;
}

// ---------------- The look ----------------
export const MOLTEN_GLSL = /* glsl */`
  float moltenHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float moltenNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(moltenHash(i), moltenHash(i + vec2(1.0, 0.0)), f.x), mix(moltenHash(i + vec2(0.0, 1.0)), moltenHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // Where there is something to work out: the line has been here (or is just coming), near enough to be lit by it, and it isn't
  // cold yet. Most of the words' picture is one of the others at any moment: nothing, or the finished word.
  bool moltenNone(vec4 F, float p) { return p - F.w < -0.004 || F.z > ${(REACH - 0.4).toFixed(2)}; }
  bool moltenCold(vec4 F, float p) { return p - F.w > 0.48; }
  // F: the field here; p: how far, 0..1; halfPx: half a stroke in css px; dotPx: a pixel of the picture in css px (more: softer edges, where the
  // words blur); at: the place, in half
  // strokes (for the noise); letter: the finished word's coverage; ivory: its colour; pale: 1 where the wall behind is light mode's.
  // Gives the colour and its coverage, the glow's outside the letters too; done: how far it has cooled into the finished word.
  vec4 molten(vec4 F, float p, float halfPx, float dotPx, vec2 at, float time, float letter, vec3 ivory, float pale, out float done) {
    float age = p - F.w;                                                  // AGES
    float swell = smoothstep(0.08, 0.33, age), cool = smoothstep(0.25, 0.48, age);
    float line = length(F.xy);
    // (Halfway between two lines the way to them turns over and passes zero in between: there the distance itself counts.)
    line = line < F.z - 0.13 ? F.z : line;
    float d = mix(line, min(line, F.z), smoothstep(0.0, 0.35, swell));
    float n = moltenNoise(at * vec2(0.31, 0.17) + vec2(0.0, time * 0.35));
    // It wells up unevenly, in beads, and evens out as it fills the letter.
    float w = mix(max(${LINE.toFixed(2)}, 0.7 / halfPx), 2.6, swell * swell) * (1.0 + (n - 0.42) * 1.5 * smoothstep(0.0, 0.18, swell) * (1.0 - smoothstep(0.45, 0.95, swell)));
    float on = smoothstep(-0.004, 0.005, age), aa = 0.6 * dotPx / halfPx;
    float body = letter * on * mix(smoothstep(w + aa, w - aa, d), 1.0, smoothstep(0.86, 1.0, swell));
    // White in the middle, amber where it meets the air; the whole of it goes through amber as it cools.
    float hot = 1.0 - cool;
    float rim = smoothstep(0.30, 1.0, d / max(min(w, 1.0), 1e-3)) * smoothstep(0.05, 0.5, swell);
    float heat = clamp(1.0 - rim * (0.55 + 0.5 * n) - cool * 0.75 + (n - 0.5) * 0.35 * swell, 0.0, 1.0);
    vec3 fire = mix(vec3(1.0, 0.50, 0.08), vec3(1.0, 0.76, 0.32), smoothstep(0.0, 0.45, heat));
    fire = mix(fire, vec3(1.0, 0.98, 0.92), smoothstep(0.4, 0.85, heat));
    // (White-hot can't be seen on a pale wall: there it is iron out of the forge, red to orange.)
    fire = mix(fire, mix(vec3(0.66, 0.08, 0.02), vec3(0.98, 0.40, 0.06), smoothstep(0.1, 0.9, heat)), pale);
    vec3 c = mix(ivory, fire, smoothstep(0.0, 0.85, hot));
    // Its light on the wall, strongest at the running tip.
    float tip = exp(-max(age, 0.0) * 30.0) * on, out1 = max(d - w, 0.0);
    float lit = smoothstep(0.0, 0.05, age) * hot * (0.60 * exp(-out1 * 3.4) + 0.16 * exp(-out1 * 1.1)) * (1.0 - 0.6 * swell) + tip * 1.15 * exp(-line * line * 3.6);
    lit = clamp(lit, 0.0, 1.0) * smoothstep(${(REACH - 0.4).toFixed(2)}, 1.1, F.z);
    vec3 glow = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.90, 0.66), clamp(tip * 1.2 + lit * 0.35, 0.0, 1.0) * (1.0 - pale));
    float g = lit * (1.0 - body), a = body + g;
    done = smoothstep(0.35, 1.0, cool);
    return vec4((c * body + glow * g) / max(a, 1e-4), a);
  }
`;
