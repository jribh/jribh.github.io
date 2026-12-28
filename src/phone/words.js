// The words the scene stands in front of, each set drawn once onto a canvas for scene.js: section 2's (EYE CANDY, BEYOND
// PRETTY) in their warm white with a fine lit edge, as sceneText.js has them in the 3D scene, and LET'S TALK. The page's own
// copies keep their places and stay for screen readers; they aren't shown.
import { drawSvg, drawText } from '../wordsCanvas.js';
import { PENS, penSegments, strokeField } from '../moltenWords.js';

const surface = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h)); return c; };
const pageTop = (el) => el.getBoundingClientRect().top + window.scrollY;

/** Lays a colour over what is drawn on a canvas. */
function tint(c, fill) {
  const x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = fill;
  x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'source-over';
  return c;
}
/** What of a drawing's edge faces (dx, dy), in a colour. */
function edge(c, dx, dy, fill) {
  const e = surface(c.width, c.height), x = e.getContext('2d');
  x.drawImage(c, 0, 0);
  x.globalCompositeOperation = 'destination-out';
  x.drawImage(c, dx, dy);
  return tint(e, fill);
}

/**
 * Section 2's words: { canvas, top (on the page), height, scale (canvas px per css px), rest (where they rest in the section) }.
 * molten: how they come in (moltenWords.js): their pen lines { data, w, h }, half a stroke of EYE CANDY's and of the big words' (css px),
 * where the big ones begin and the tagline's box (shares of the canvas, y down). Null until the page has drawn them.
 */
export function sectionWords(dpr) {
  const section = document.querySelector('.content-section[data-section="2"]');
  const found = [['.eyecandy-svg'], ['.bp-layer--sharp .beyond-svg', true], ['.bp-layer--sharp .pretty-svg', true], ['.section-tagline']]
    .map(([sel, lit], i) => ({ el: section.querySelector(sel), lit, key: ['eye', 'beyond', 'pretty'][i] }))
    .filter(({ el }) => el && el.getBoundingClientRect().width > 0);
  if (found.filter(({ el }) => el.tagName !== 'P').length < 3) return null;
  const boxes = found.map(({ el }) => el.getBoundingClientRect());
  const pad = 14, y0 = Math.min(...boxes.map((b) => b.top)) - pad, y1 = Math.max(...boxes.map((b) => b.bottom)) + pad;
  const W = document.documentElement.clientWidth;
  const canvas = surface(W * dpr, (y1 - y0) * dpr), x = canvas.getContext('2d');
  found.forEach(({ el, lit }, i) => {
    const b = boxes[i], c = surface(b.width * dpr, b.height * dpr);
    if (el.tagName === 'P') drawText(el, c, dpr, '#fff'); else drawSvg(el, c, '#fff');
    const g = c.getContext('2d').createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(0, '#FFF2E6'); g.addColorStop(1, '#F5D6C2');
    const flat = surface(c.width, c.height);
    flat.getContext('2d').drawImage(c, 0, 0);
    const at = [b.left * dpr, (b.top - y0) * dpr];
    x.drawImage(tint(c, g), ...at);
    if (lit) { // the lamp stands above the top left: it catches the edges that turn that way
      const d = Math.max(1, 0.0055 * flat.height);
      x.globalAlpha = 0.7; x.drawImage(edge(flat, d, d, '#fff'), ...at);
      x.globalAlpha = 0.28; x.drawImage(edge(flat, -d, -d, '#7a3a24'), ...at);
      x.globalAlpha = 1;
    }
  });
  const fine = Math.max(1, Math.min(2, 900 / W)), pens = {}; // (the field's px per css px)
  const lines = found.flatMap(({ key }, i) => {
    if (!key) return [];
    const scale = boxes[i].width / PENS[key].w;
    pens[key] = { half: PENS[key].half * scale, top: (boxes[i].top - y0) / (y1 - y0), foot: (boxes[i].bottom - y0) / (y1 - y0) };
    return [penSegments(key, { x: boxes[i].left * fine, y: (boxes[i].top - y0) * fine, scale: scale * fine })];
  });
  const fw = Math.round(W * fine), fh = Math.round((y1 - y0) * fine), t = found.findIndex(({ key }) => !key), box = t >= 0 && boxes[t];
  const molten = {
    field: () => strokeField(fw, fh, lines, { up: false }), w: fw, h: fh, // (worked out a few ms at a time)
    halves: [pens.eye.half, pens.beyond.half], split: (pens.eye.foot + pens.beyond.top) / 2,
    tagline: box ? [(box.left - 4) / W, (box.top - 4 - y0) / (y1 - y0), (box.right + 4) / W, (box.bottom + 4 - y0) / (y1 - y0)] : [2, 2, 2, 2],
  };
  const top = y0 + window.scrollY, middle = (pens.beyond.top + pens.beyond.foot) / 2 * (y1 - y0); // (BEYOND PRETTY's: they zoom about it)
  return { molten, middle, canvas, top, height: y1 - y0, scale: dpr, rest: top + pad - pageTop(section) };
}

/** LET'S TALK, set as the page has the heading (phone.css): margin to margin, or its two words either side of the head. */
export function talkWords(dpr) {
  const el = document.querySelector('#contact .heading-h2--primary');
  if (!el) return null;
  const b = el.getBoundingClientRect(), cs = getComputedStyle(el), size = parseFloat(cs.fontSize), pad = Math.round(size * 0.12);
  const W = document.documentElement.clientWidth, h = b.height + 2 * pad;
  const canvas = surface(W * dpr, h * dpr), x = canvas.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
  if ('letterSpacing' in x) x.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
  x.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--light-accent').trim() || '#8D3A32';
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  const text = (el.originalText || el.textContent).trim().toUpperCase(), m = x.measureText(text);
  // (On the middle of its line by its capitals, as the page sets it.)
  const line = pad + b.height / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, apart = (parseFloat(cs.wordSpacing) || 0) / 2;
  if (apart > 0) text.split(/\s+/).forEach((word, i) => { x.textAlign = i ? 'left' : 'right'; x.fillText(word, W / 2 + (i ? apart : -apart), line); });
  else x.fillText(text, W / 2, line);
  const top = pageTop(el) - pad;
  return { canvas, top, height: h, scale: dpr, rest: 1e6, inset: b.top + b.height * 0.1 - el.closest('.contact-heading-wrapper').getBoundingClientRect().top };
}
