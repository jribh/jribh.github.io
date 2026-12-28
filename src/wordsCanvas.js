// Section 2's words as the page has them, drawn onto a canvas: for the scene (sceneText.js) and for the phones' filmed
// one (phone/scene.js). A small SVG renderer that understands what those SVGs use (paths with gradient and currentColor
// fills), and the tagline as plain text.

// A CSS colour as [r, g, b], 0..255.
const parser = document.createElement('canvas').getContext('2d');
function rgb(css) {
  parser.fillStyle = '#000';
  parser.fillStyle = css;
  const v = parser.fillStyle;
  return v[0] === '#' ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : v.match(/[\d.]+/g).slice(0, 3).map(Number);
}

// Parsed paths, by their d.
const pathCache = new Map();
function pathFor(d) {
  let p = pathCache.get(d);
  if (!p) { p = new Path2D(d); pathCache.set(d, p); }
  return p;
}

function gradientFor(ctx, svg, ref, colorFallback) {
  const id = /url\(\s*['"]?#([^'")]+)['"]?\s*\)/.exec(ref || '')?.[1];
  const g = id ? svg.ownerDocument.getElementById(id) : null;
  if (!g || g.tagName.toLowerCase() !== 'lineargradient') return null;
  const num = (k, d) => { const v = g.getAttribute(k); return v == null ? d : parseFloat(v); };
  const grad = ctx.createLinearGradient(num('x1', 0), num('y1', 0), num('x2', 1), num('y2', 0));
  for (const stop of g.querySelectorAll('stop')) {
    const off = Math.max(0, Math.min(1, parseFloat(stop.getAttribute('offset')) || 0));
    let color = stop.getAttribute('stop-color') || colorFallback || 'black';
    const op = stop.getAttribute('stop-opacity');
    const c = rgb(color);
    const a = op == null ? 1 : Math.max(0, Math.min(1, parseFloat(op)));
    grad.addColorStop(off, `rgba(${c.join(',')},${a})`);
  }
  return grad;
}

function drawFills(ctx, svg, node, color) {
  const paths = node.tagName.toLowerCase() === 'path' ? [node] : node.querySelectorAll('path');
  for (const p of paths) {
    const d = p.getAttribute('d');
    if (!d) continue;
    const fill = p.getAttribute('fill') || 'black';
    ctx.fillStyle = fill === 'currentColor' ? color : (gradientFor(ctx, svg, fill, color) || fill);
    ctx.fill(pathFor(d), p.getAttribute('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero');
  }
}

/** Draws an SVG of filled paths onto a canvas, to its size (color: its currentColor). */
export function drawSvg(svg, canvas, color) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const vb = svg.viewBox.baseVal;
  if (!vb || !vb.width) return;
  ctx.setTransform(w / vb.width, 0, 0, h / vb.height, -vb.x * w / vb.width, -vb.y * h / vb.height);
  drawFills(ctx, svg, svg, color);
}

/** Draws a block of plain text (the tagline) as the page lays it out (color: instead of its own). */
export function drawText(el, canvas, scale, color = null) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const cs = getComputedStyle(el);
  // Lines as the markup breaks them (innerText can be empty while the reveal keeps it visibility: hidden).
  const lines = [''];
  for (const n of el.childNodes) {
    if (n.nodeName === 'BR') lines.push('');
    else lines[lines.length - 1] += n.textContent;
  }
  for (let i = 0; i < lines.length; i++) lines[i] = lines[i].replace(/\s+/g, ' ').trim();
  const size = parseFloat(cs.fontSize) || 14;
  const lh = cs.lineHeight === 'normal' ? size * 1.2 : parseFloat(cs.lineHeight);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
  ctx.fillStyle = color || cs.color;
  ctx.textBaseline = 'alphabetic';
  const blur = /blur\(([\d.]+)px\)/.exec(cs.filter || '')?.[1];
  if (blur && 'filter' in ctx) ctx.filter = `blur(${blur}px)`;
  const m = ctx.measureText('Hg');
  const asc = m.fontBoundingBoxAscent ?? size * 0.8, desc = m.fontBoundingBoxDescent ?? size * 0.2;
  const padTop = parseFloat(cs.paddingTop) || 0, padLeft = parseFloat(cs.paddingLeft) || 0;
  lines.forEach((line, i) => {
    const text = cs.textTransform === 'uppercase' ? line.toUpperCase() : line;
    ctx.fillText(text, padLeft, padTop + i * lh + (lh - asc - desc) / 2 + asc);
  });
  ctx.filter = 'none';
}
