// Builds the site's head from Blender: exports blender_head/head_v2.blend (tools/head/export.py), packs it with
// gltfpack as the site has always shipped it (meshopt, quantized, named nodes kept), checks it
// (tools/head/check.mjs) against the model it replaces, and only then installs it: src/assets/head_packed.glb,
// src/assets/Head_Shadowmask.png and src/assets/head-themes/ (each baked theme, and index.js listing them).
// The head is built twice, side by side: with smooth, rounded edges (tools/head/curves.py, fillet.py), and without for
// touch devices, which draw the edges as they are: src/assets/head_packed_touch.glb, lighter to load and to draw.
//
//   npm run head:build                      # head_v2.blend -> src/assets/head_packed.glb
//   npm run head:build -- --dry-run         # build and check, but leave src/assets alone
//   npm run head:build -- --blend X --out Y
//   npm run head:build -- --grown Sweater,Hair   # these meshes may have more vertices and triangles than the installed ones, this once
//
// Blender 5.1 is found at its default Windows location, or set BLENDER to its executable.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
const blend = path.resolve(root, opt('--blend', 'blender_head/head_v2.blend'));
const out = path.resolve(root, opt('--out', 'src/assets/head_packed.glb'));
const outTouch = out.replace(/\.glb$/, '_touch.glb');
const work = path.resolve(root, 'blender_head/build');
const workTouch = path.join(work, 'touch');
const dryRun = args.includes('--dry-run');
const blender = process.env.BLENDER
  || (process.platform === 'win32' ? 'C:/Program Files/Blender Foundation/Blender 5.1/blender.exe' : 'blender');

function run(cmd, argv, label) {
  console.log(`\n== ${label}`);
  const r = spawnSync(cmd, argv, { stdio: 'inherit', cwd: root });
  if (r.error) throw r.error;
  if (r.status !== 0) {
    console.error(`${label} failed (exit ${r.status})`);
    process.exit(r.status || 1);
  }
}

if (!fs.existsSync(blend)) {
  console.error(`${blend} not found (make it once with tools/head/migrations/00_from_head_blend.py)`);
  process.exit(1);
}
fs.mkdirSync(workTouch, { recursive: true });

/** One Blender export; its output is printed once it is done, so that two at a time don't mix. */
const exportHead = (label, ...argv) => new Promise((done, failed) => {
  const p = spawn(blender, ['-b', '--factory-startup', blend, '--python-exit-code', '1',
    '--python', path.join(root, 'tools/head/export.py'), '--', ...argv], { cwd: root });
  let text = '';
  p.stdout.on('data', (d) => { text += d; });
  p.stderr.on('data', (d) => { text += d; });
  p.on('error', failed);
  p.on('close', (code) => {
    console.log(`\n== ${label}\n${text}`);
    if (code !== 0) { console.error(`${label} failed (exit ${code})`); process.exit(code || 1); }
    done();
  });
});
await Promise.all([
  exportHead('Blender export', work),
  exportHead('Blender export, touch devices', workTouch, '--sharp'),
]);

const packed = path.join(work, 'head_packed.glb');
const packedTouch = path.join(workTouch, 'head_packed.glb');
const gltfpack = createRequire(import.meta.url).resolve('gltfpack/cli.js');
// -vt 15: texture coordinates to 15 bits. At the usual 12 the brushed metal's grooves were off by half a pixel: wavy.
// -kv keeps the brush UVs (TEXCOORD_1 of the face and hair), which no texture uses. They share the material's
// quantization (its KHR_texture_transform) with TEXCOORD_0, which main.js applies to them.
// So does the rounded edges' data (COLOR_0).
// The touch model goes without the brush UVs: brushed metal is drawn on desktops only.
const touchGltf = path.join(workTouch, 'head.gltf');
const touchHead = JSON.parse(fs.readFileSync(touchGltf, 'utf8'));
for (const mesh of touchHead.meshes) for (const part of mesh.primitives) delete part.attributes.TEXCOORD_1;
fs.writeFileSync(touchGltf, JSON.stringify(touchHead));
for (const [from, to] of [[work, packed], [workTouch, packedTouch]]) {
  run(process.execPath, [gltfpack, '-i', path.join(from, 'head.gltf'), '-o', to, '-cc', '-kn', '-kv', '-vt', '15'], 'gltfpack');
}

// The theme files beside the GLB (export.py writes them to blender_head/build/site/).
const site = path.join(work, 'site');
const themes = JSON.parse(fs.readFileSync(path.join(site, 'themes.json'), 'utf8'));
const THEME_BUDGET = 700_000; // each theme loads on first use; it must stay small for slow connections
let themeFail = false;
for (const [name, t] of Object.entries(themes)) {
  const bytes = Object.values(t.maps).reduce((n, rel) => n + fs.statSync(path.join(site, rel)).size, 0);
  console.log(`theme ${name}: ${Object.keys(t.maps).join(', ')}, ${(bytes / 1000).toFixed(1)} KB; eyes ${t.eye}, collar ${t.black}`);
  if (bytes > THEME_BUDGET) { console.log(`FAIL theme ${name} is over ${THEME_BUDGET / 1000} KB`); themeFail = true; }
}
const maskBytes = fs.statSync(path.join(site, 'Head_Shadowmask.png')).size;
console.log(`shadow mask ${(maskBytes / 1000).toFixed(1)} KB`);

for (const [glb, old, label] of [[packed, out, 'check'], [packedTouch, outTouch, 'check, touch devices']]) {
  run(process.execPath, [path.join(root, 'tools/head/check.mjs'), glb, ...(fs.existsSync(old) ? [old, '--grown', opt('--grown', '')] : [])], label);
}
if (themeFail) process.exit(1);

if (dryRun) {
  console.log(`\ndry run: ${path.relative(root, work)} built and checked; src/assets unchanged`);
  process.exit(0);
}
for (const [from, to] of [[packed, out], [packedTouch, outTouch]]) {
  fs.copyFileSync(from, to);
  console.log(`\nwrote ${path.relative(root, to)} (${fs.statSync(to).size} bytes)`);
}
const assets = path.dirname(out);
fs.copyFileSync(path.join(site, 'Head_Shadowmask.png'), path.join(assets, 'Head_Shadowmask.png'));
console.log(`wrote ${path.relative(root, path.join(assets, 'Head_Shadowmask.png'))}`);

// Themes: their textures, and a module that imports them (so the bundler ships them) with their colours.
const themeDir = path.join(assets, 'head-themes');
fs.rmSync(themeDir, { recursive: true, force: true });
const imports = [];
const entries = [];
for (const [name, t] of Object.entries(themes)) {
  fs.mkdirSync(path.join(themeDir, name), { recursive: true });
  const maps = [];
  for (const [obj, rel] of Object.entries(t.maps)) {
    fs.copyFileSync(path.join(site, rel), path.join(themeDir, rel));
    const id = `${name}${obj}`;
    imports.push(`import ${id} from './${rel}';`);
    maps.push(`${obj}: ${id}`);
  }
  entries.push(`  ${name}: { maps: { ${maps.join(', ')} }, eye: ${JSON.stringify(t.eye)}, black: ${JSON.stringify(t.black)} },`);
}
fs.writeFileSync(path.join(themeDir, 'index.js'),
  `// Made by npm run head:build from blender_head/head_v2.blend (tools/head/themes.py): don't edit by hand.\n` +
  `// Each baked theme: its textures (shown unlit, as baked) and the colours of its eyes and collar.\n` +
  `${imports.join('\n')}\n\nexport default {\n${entries.join('\n')}\n};\n`);
console.log(`wrote ${path.relative(root, themeDir)} (${Object.keys(themes).join(', ') || 'no themes'})`);
