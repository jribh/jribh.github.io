// Section 2's words as the page has them, drawn onto a canvas: for the scene (sceneText.js) and for the phones' filmed
// one (phone/scene.js). A small SVG renderer that understands what those SVGs use (masks of stroked paths and gradient
// rects, gradient and currentColor fills), and the tagline as plain text.

// A CSS colour as [r, g, b], 0..255, and whether it is a dark one (HSL lightness under a half).
const parser = document.createElement('canvas').getContext('2d');
function rgb(css) {
  parser.fillStyle = '#000';
  parser.fillStyle = css;
  const v = parser.fillStyle;
  return v[0] === '#' ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : v.match(/[\d.]+/g).slice(0, 3).map(Number);
}
const dark = (css) => { const c = rgb(css); return (Math.max(...c) + Math.min(...c)) / 510 < 0.5; };

// Parsed paths, by their d (the outlines never change, only how they're stroked and masked).
const pathCache = new Map();
function pathFor(d) {
  let p = pathCache.get(d);
  if (!p) { p = new Path2D(d); pathCache.set(d, p); }
  return p;
}

function parseDash(value) {
  if (!value || value === 'none') return [];
  return String(value).split(/[\s,]+/).map(parseFloat).filter((n) => Number.isFinite(n) && n >= 0);
}

function gradientFor(ctx, svg, ref, colorFallback, { mask = false } = {}) {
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
    // In a mask, a stop's opacity is its weight; its colour says whether it adds (white) or removes (black).
    grad.addColorStop(off, `rgba(${c.join(',')},${a})`);
  }
  if (mask) grad.__erase = dark(g.querySelector('stop')?.getAttribute('stop-color') || 'white');
  return grad;
}

function drawMask(mctx, svg, mask, reveal = null) {
  for (const n of mask.children) {
    if (reveal === null && n.style && n.style.visibility === 'hidden') continue;
    const tag = n.tagName.toLowerCase();
    if (tag === 'path') {
      const d = n.getAttribute('d');
      if (!d) continue;
      const stroke = n.style.stroke || n.getAttribute('stroke');
      const p = pathFor(d);
      if (stroke && stroke !== 'none') {
        mctx.globalCompositeOperation = 'source-over';
        mctx.strokeStyle = '#fff';
        mctx.lineWidth = parseFloat(n.style.strokeWidth || n.getAttribute('stroke-width') || '1');
        mctx.lineCap = n.getAttribute('stroke-linecap') || 'butt';
        mctx.lineJoin = n.getAttribute('stroke-linejoin') || 'miter';
        const dash = parseDash(n.style.strokeDasharray || n.getAttribute('stroke-dasharray'));
        mctx.setLineDash(dash.length ? dash : []);
        mctx.lineDashOffset = reveal !== null && dash.length ? dash[0] * (1 - reveal) : parseFloat(n.style.strokeDashoffset || n.getAttribute('stroke-dashoffset') || '0') || 0;
        mctx.stroke(p);
        mctx.setLineDash([]);
      }
    } else if (tag === 'rect') {
      const x = parseFloat(n.getAttribute('x')) || 0, y = parseFloat(n.getAttribute('y')) || 0;
      const w = parseFloat(n.getAttribute('width')) || 0, h = parseFloat(n.getAttribute('height')) || 0;
      const fill = n.getAttribute('fill');
      const grad = gradientFor(mctx, svg, fill, 'white', { mask: true });
      if (grad) {
        mctx.globalCompositeOperation = grad.__erase ? 'destination-out' : 'source-over';
        mctx.fillStyle = grad;
      } else {
        const erase = fill && dark(fill);
        mctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
        mctx.fillStyle = '#fff';
      }
      mctx.fillRect(x, y, w, h);
    }
  }
  mctx.globalCompositeOperation = 'source-over';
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

/** Draws an SVG with its masked content onto a canvas of w × h px (color: its currentColor; reveal: how much of its strokes, 0..1, else as they stand). */
export function drawSvg(svg, canvas, scratch, color, reveal = null) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const vb = svg.viewBox.baseVal;
  if (!vb || !vb.width) return;
  const sx = w / vb.width, sy = h / vb.height;
  for (const node of svg.querySelectorAll('[mask]')) {
    const id = /url\(\s*['"]?#([^'")]+)['"]?\s*\)/.exec(node.getAttribute('mask') || '')?.[1];
    const mask = id ? svg.ownerDocument.getElementById(id) : null;
    if (!mask) continue;
    for (const c of scratch) { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }
    const [mc, cc] = scratch;
    const mctx = mc.getContext('2d'), cctx = cc.getContext('2d');
    for (const x of [mctx, cctx]) { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.setTransform(sx, 0, 0, sy, -vb.x * sx, -vb.y * sy); }
    drawMask(mctx, svg, mask, reveal);
    drawFills(cctx, svg, node, color);
    cctx.setTransform(1, 0, 0, 1, 0, 0);
    cctx.globalCompositeOperation = 'destination-in';
    cctx.drawImage(mc, 0, 0);
    cctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(cc, 0, 0);
  }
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
