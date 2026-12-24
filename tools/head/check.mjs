// Checks a packed head model against the site's needs, its size budget and, optionally, a baseline
// (the model it replaces). Exits 1 on any failure.
//
//   node tools/head/check.mjs NEW.glb [BASELINE.glb [--grown Sweater,Hair]]
//
// Budget (bytes): the whole file must stay under 2.0 MB so the site still loads on slow connections,
// textures under 1.2 MB with no side over 2048 px, and no mesh may gain more than 5% vertices (what the GPU
// skins each frame) or 60% triangles over the baseline. (The desktop model grew once, on request, for smooth, rounded
// edges: curves.py and fillet.py, face and hair by about a quarter. The model for touch devices has none of that. The
// sweater grew in both when it became smooth, migrations/27: 5,100 triangles from 600. A change like that is let through
// once, by name: --grown.) Targets (warnings for now): 1.5 MB in all, and geometry, rig and animation under
// 0.5 MB, which needs the planned mesh cleanup (the shipped meshes alone are about 0.6 MB).
// The Wind clip must loop: start at 0 s and end where it starts (tools/head/export.py, close_loop).
import fs from 'node:fs';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const BUDGET = { total: 2_000_000, totalTarget: 1_500_000, images: 1_200_000, imageSide: 2048, nonImage: 500_000 };
// Names main.js looks up (three.js turns spaces into underscores).
const REQUIRED_NODES = ['Chin', 'Neck', 'Head', 'Left shoulder', 'Right shoulder', 'Face', 'Hair', 'Sweater', 'Sweater_Black', 'Eyes', 'eyeAim.L', 'eyeAim.R'];
// ... and the bones the face rig moves (src/faceRig.json; .L and .R where the model has them so).
const FACE_RIG = JSON.parse(fs.readFileSync(new URL('../../src/faceRig.json', import.meta.url), 'utf8'));
const RIG_BONES = [...new Set(Object.values(FACE_RIG.effects).flatMap((dirs) => Object.values(dirs)).flatMap((bones) => Object.keys(bones)))];
// The face's bones before it was rigged afresh (migrations/26), which nothing on the site used but the expressions:
// gone on purpose.
const RETIRED = /^(nose|brow\.|lip\.|lid\.|forehead\.|temple\.|jaw\.|chin\.|cheek\.|blink\.|browLift\.|jawOpen$)/;
const REQUIRED_CLIPS = ['Wind'];
const FORBIDDEN_EXPR_TARGETS = ['Chin', 'Neck', 'Head']; // main.js drives these every frame
const LIMITS = { verts: 1.05, tris: 1.6 }; // per mesh, against the baseline
const SLACK = { verts: 160, tris: 160 };   // ... or this many more, whichever is greater (half a percent of the whole head)
const LOOP_SEAM = 0.004; // the most a looping clip's last key may differ from its first (0.004 of a quaternion is half a degree)
const EXPORTER_NODES = ['neutral_bone']; // the glTF exporter's stand-in joint for unweighted vertices

function readGlb(path) {
  const buf = fs.readFileSync(path);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path}: not a GLB`);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  return { size: buf.length, json, bin: buf.subarray(binStart) };
}

/** A clip's largest difference between the first and last keys of any channel, and when its first key is. */
function loopSeam(path, clipName) {
  const { json: g, bin } = readGlb(path);
  const clip = (g.animations || []).find((a) => a.name === clipName);
  if (!clip) return null;
  const views = {};
  const view = (i) => {
    if (views[i]) return views[i];
    const v = g.bufferViews[i], c = v.extensions?.EXT_meshopt_compression;
    if (!c) return (views[i] = bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength));
    const out = new Uint8Array(c.count * c.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, c.count, c.byteStride, bin.subarray(c.byteOffset || 0, (c.byteOffset || 0) + c.byteLength), c.mode, c.filter);
    return (views[i] = Buffer.from(out.buffer));
  };
  const key = (a, k) => {
    const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    const [size, read, unit] = { 5126: [4, 'readFloatLE', 1], 5122: [2, 'readInt16LE', 32767] }[a.componentType];
    const stride = g.bufferViews[a.bufferView].byteStride || size * n;
    return Array.from({ length: n }, (_, c) => view(a.bufferView)[read]((a.byteOffset || 0) + k * stride + c * size) / (a.normalized ? unit : 1));
  };
  let seam = 0, start = Infinity;
  for (const s of clip.samplers) {
    const out = g.accessors[s.output];
    const a = key(out, 0), b = key(out, out.count - 1);
    const apart = (sign) => Math.hypot(...a.map((x, i) => x - sign * b[i]));
    seam = Math.max(seam, a.length === 4 ? Math.min(apart(1), apart(-1)) : apart(1)); // (q and -q are one rotation)
    start = Math.min(start, g.accessors[s.input].min[0]);
  }
  return { seam, start };
}

function imageSize(bytes, mime) {
  if (mime === 'image/png') return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  if (mime === 'image/webp') {
    const kind = bytes.toString('ascii', 12, 16);
    if (kind === 'VP8L') {
      const b = bytes.readUInt32LE(21);
      return [(b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1];
    }
    if (kind === 'VP8 ') return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
    if (kind === 'VP8X') return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  }
  if (mime === 'image/jpeg') {
    let i = 2;
    while (i < bytes.length) {
      const marker = bytes.readUInt16BE(i);
      const len = bytes.readUInt16BE(i + 2);
      if (marker >= 0xffc0 && marker <= 0xffc3) return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)];
      i += 2 + len;
    }
  }
  return [0, 0];
}

function summarize(path) {
  const { size, json: g, bin } = readGlb(path);
  const nodes = g.nodes || [];
  const parent = {};
  nodes.forEach((n, i) => (n.children || []).forEach((c) => (parent[c] = i)));
  const namedAncestor = (i) => {
    for (let k = i; k !== undefined; k = parent[k]) if (nodes[k].name) return nodes[k].name;
    return '?';
  };
  const meshes = {};
  nodes.forEach((n, i) => {
    if (n.mesh === undefined) return;
    g.meshes[n.mesh].primitives.forEach((p, pi) => {
      const mat = p.material !== undefined ? g.materials[p.material].name : '-';
      const key = `${namedAncestor(i)} / ${mat}`;
      meshes[key] = {
        verts: g.accessors[p.attributes.POSITION].count,
        tris: p.indices !== undefined ? g.accessors[p.indices].count / 3 : 0,
        attrs: Object.keys(p.attributes).sort().join(','),
      };
    });
  });
  let imageBytes = 0;
  const images = (g.images || []).map((im) => {
    const bv = g.bufferViews[im.bufferView];
    const bytes = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    imageBytes += bv.byteLength;
    const [w, h] = imageSize(bytes, im.mimeType);
    return { name: im.name, mime: im.mimeType, bytes: bv.byteLength, w, h };
  });
  const clips = {};
  for (const a of g.animations || []) {
    clips[a.name] = {
      channels: a.channels.map((c) => {
        const keys = g.accessors[a.samplers[c.sampler].input].count;
        return { node: nodes[c.target.node].name, path: c.target.path, keys };
      }),
      duration: Math.max(...a.samplers.map((s) => g.accessors[s.input].max[0])),
    };
  }
  const materials = Object.fromEntries((g.materials || []).map((m) => [m.name, m]));
  const names = new Set(nodes.map((n) => n.name).filter(Boolean));
  const skins = (g.skins || []).map((s) => ({ name: s.name, joints: s.joints.length }));
  return { path, size, imageBytes, images, meshes, clips, materials, names, skins, ext: g.extensionsUsed || [] };
}

const fails = [];
const warns = [];
const fail = (m) => fails.push(m);
const warn = (m) => warns.push(m);
const kb = (n) => `${(n / 1000).toFixed(1)} KB`;

const [newPath, basePath, , grown = ''] = process.argv.slice(2);
const GROWN = grown.split(',').filter(Boolean); // meshes that may grow, this once
if (!newPath) {
  console.error('usage: node tools/head/check.mjs NEW.glb [BASELINE.glb [--grown Mesh,Mesh]]');
  process.exit(2);
}
const cur = summarize(newPath);
const base = basePath ? summarize(basePath) : null;

// ---- size budget
const nonImage = cur.size - cur.imageBytes;
console.log(`size ${kb(cur.size)} (images ${kb(cur.imageBytes)}, everything else ${kb(nonImage)})${base ? `; baseline ${kb(base.size)}` : ''}`);
if (cur.size > BUDGET.total) fail(`file is ${kb(cur.size)}, over the ${kb(BUDGET.total)} cap`);
else if (cur.size > BUDGET.totalTarget) warn(`file is ${kb(cur.size)}, over the ${kb(BUDGET.totalTarget)} target`);
if (cur.imageBytes > BUDGET.images) fail(`textures are ${kb(cur.imageBytes)}, over ${kb(BUDGET.images)}`);
if (nonImage > BUDGET.nonImage) warn(`geometry, rig and animation are ${kb(nonImage)}, over the ${kb(BUDGET.nonImage)} target`);
for (const im of cur.images) {
  console.log(`  image ${im.name.padEnd(16)} ${im.mime.padEnd(10)} ${String(im.w).padStart(4)}x${String(im.h).padEnd(4)} ${kb(im.bytes)}`);
  if (Math.max(im.w, im.h) > BUDGET.imageSide) fail(`${im.name} is ${im.w}x${im.h}, over ${BUDGET.imageSide}px`);
}

// ---- names and clips the site needs
for (const n of REQUIRED_NODES) if (!cur.names.has(n)) fail(`missing node "${n}"`);
for (const b of RIG_BONES) if (!cur.names.has(b) && !(cur.names.has(b + '.L') && cur.names.has(b + '.R'))) fail(`missing face rig bone "${b}"`);
for (const c of REQUIRED_CLIPS) if (!cur.clips[c]) fail(`missing clip "${c}"`);
await MeshoptDecoder.ready;
const wind = loopSeam(newPath, 'Wind');
if (wind) {
  console.log(`  clip Wind loops every ${cur.clips.Wind.duration.toFixed(2)} s; its ends differ by ${wind.seam.toFixed(4)}`);
  if (wind.seam > LOOP_SEAM) fail(`clip "Wind" does not loop: its last key is ${wind.seam.toFixed(4)} from its first (at most ${LOOP_SEAM})`);
  if (wind.start > 0.001) fail(`clip "Wind" starts at ${wind.start.toFixed(3)} s, not 0: the hair would stop for that long at each repeat`);
}
for (const [name, clip] of Object.entries(cur.clips)) {
  if (!name.startsWith('Expr_')) continue;
  const bad = clip.channels.filter((c) => FORBIDDEN_EXPR_TARGETS.includes(c.node));
  if (bad.length) fail(`${name} animates ${bad.map((c) => `${c.node}.${c.path}`).join(', ')}, which the site drives itself`);
  console.log(`  clip ${name.padEnd(14)} ${clip.channels.length} channels on ${new Set(clip.channels.map((c) => c.node)).size} bones, ${clip.duration.toFixed(2)} s`);
}

// ---- against the baseline
if (base) {
  for (const [key, m] of Object.entries(cur.meshes)) {
    const b = base.meshes[key];
    if (!b) { fail(`mesh "${key}" is not in the baseline`); continue; }
    // Vertices are what the GPU skins every frame: they may not grow (5% slack for the exporter's splits).
    // Triangles cost little more: a growth cap keeps them in check.
    const d = `verts ${b.verts} -> ${m.verts}, tris ${b.tris} -> ${m.tris}`;
    const over = m.verts > Math.max(b.verts * LIMITS.verts, b.verts + SLACK.verts) || m.tris > Math.max(b.tris * LIMITS.tris, b.tris + SLACK.tris);
    if (over && GROWN.includes(key.split(' / ')[0])) warn(`mesh "${key}" grew, as allowed (--grown): ${d}`);
    else if (over) fail(`mesh "${key}" grew too much: ${d}`);
    else if (m.verts !== b.verts || m.tris !== b.tris) console.log(`  mesh ${key}: ${d}`);
    if (m.attrs !== b.attrs) console.log(`  mesh ${key}: attributes ${b.attrs} -> ${m.attrs}`);
  }
  for (const key of Object.keys(base.meshes)) if (!cur.meshes[key]) fail(`mesh "${key}" is missing`);
  const added = [...cur.names].filter((n) => !base.names.has(n));
  const removed = [...base.names].filter((n) => !cur.names.has(n));
  if (added.length) console.log(`  nodes added: ${added.join(', ')}`);
  // Bones only expressions used may go with their expression (a warning); anything else the site or another
  // clip relies on may not.
  const usedOutsideExpr = new Set(Object.entries(base.clips).filter(([n]) => !n.startsWith('Expr_')).flatMap(([, c]) => c.channels.map((x) => x.node)));
  const exprOnly = new Set(Object.entries(base.clips).filter(([n]) => n.startsWith('Expr_')).flatMap(([, c]) => c.channels.map((x) => x.node)));
  const okGone = removed.filter((n) => EXPORTER_NODES.includes(n) || RETIRED.test(n) || (exprOnly.has(n) && !usedOutsideExpr.has(n) && !REQUIRED_NODES.includes(n)));
  const badGone = removed.filter((n) => !okGone.includes(n));
  if (okGone.length) warn(`removed (expression bones or the exporter's stand-in): ${okGone.join(', ')}`);
  if (badGone.length) fail(`nodes removed: ${badGone.join(', ')}`);
  for (const [name, clip] of Object.entries(base.clips)) {
    const c = cur.clips[name];
    if (!c && name.startsWith('Expr_')) { warn(`expression "${name}" removed`); continue; }
    if (!c) { fail(`clip "${name}" is missing`); continue; }
    const moving = (cl) => new Set(cl.channels.filter((x) => x.keys > 1).map((x) => `${x.node}.${x.path}`));
    const bm = moving(clip), cm = moving(c);
    const lost = [...bm].filter((x) => !cm.has(x));
    const gained = [...cm].filter((x) => !bm.has(x));
    console.log(`  clip ${name}: ${c.channels.length} channels (${cm.size} moving); baseline ${clip.channels.length} (${bm.size} moving)`);
    if (lost.length) warn(`clip ${name} no longer moves ${lost.slice(0, 8).join(', ')}${lost.length > 8 ? ` and ${lost.length - 8} more` : ''}`);
    if (gained.length) warn(`clip ${name} now moves ${gained.slice(0, 8).join(', ')}${gained.length > 8 ? ` and ${gained.length - 8} more` : ''}`);
    if (Math.abs(c.duration - clip.duration) > 0.05) warn(`clip ${name} lasts ${c.duration.toFixed(2)} s, baseline ${clip.duration.toFixed(2)} s`);
  }
  for (const [name, m] of Object.entries(base.materials)) {
    const c = cur.materials[name];
    if (!c) { fail(`material "${name}" is missing`); continue; }
    // Key order doesn't matter; texture indices move with packing.
    const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object'
      ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, canon(v[k])])) : v);
    const strip = (x) => JSON.stringify(canon({ ...x, pbrMetallicRoughness: { ...x.pbrMetallicRoughness, baseColorTexture: undefined }, emissiveTexture: undefined }));
    if (strip(c) !== strip(m)) warn(`material "${name}" differs:\n      was ${strip(m)}\n      now ${strip(c)}`);
  }
  const skinKey = (s) => s.map((x) => `${x.name}:${x.joints}`).join(' ');
  if (skinKey(cur.skins) !== skinKey(base.skins)) console.log(`  skins ${skinKey(base.skins)} -> ${skinKey(cur.skins)}`);
}

for (const w of warns) console.log(`WARN ${w}`);
for (const f of fails) console.log(`FAIL ${f}`);
console.log(fails.length ? `${fails.length} failure(s)` : 'ok');
process.exitCode = fails.length ? 1 : 0; // (process.exit() cut the decoder off in its own shutdown: Node aborted)
