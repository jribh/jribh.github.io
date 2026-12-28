// A paragraph in lines, so they can come in one just behind the other (projectMotion.js). The paragraph itself isn't touched: its own text keeps
// lying there, only without a colour, and its lines are drawn over it (.pd-lines), as pictures of text and not as text. So nothing about its layout
// can change, and selecting, copying, searching, translating and reading aloud all work on the real one. Once the lines have come, they go.
const SPACE = /[ \n\r\t\f]+/g;
const SLICE = 4; // ms: how long the lines are looked up for at a time

/** Where the lines of an element's text lie and what is in them; null if there is more in it than text, or only one line. Only reads. */
function rowsOf(e) {
  const nodes = [...e.childNodes].filter((n) => n.nodeType !== 8);
  if (nodes.some((n) => n.nodeType !== 3 && n.nodeName !== 'BR')) return null;
  const range = document.createRange(), rows = [], side = e.getBoundingClientRect().left + e.clientLeft;
  let first = null;
  for (const n of nodes) {
    if (n.nodeType !== 3 || !n.data.trim()) continue;
    const { data } = n, size = data.length;
    // (A blank has no place of its own: the next letter's.)
    const at = (i) => { while (i < size - 1 && /\s/.test(data[i])) i++; range.setStart(n, i); range.setEnd(n, i + 1); return range.getBoundingClientRect(); };
    range.selectNodeContents(n);
    const tops = [];
    for (const r of range.getClientRects()) if (r.width && !(r.top - tops.at(-1) < 3)) tops.push(r.top);
    let from = 0;
    tops.forEach((top, i) => {
      let to = size;
      if (i + 1 < tops.length) for (let low = from + 1, high = size; low < high;) { const mid = (low + high) >> 1; if (at(mid).top > tops[i + 1] - 3) to = high = mid; else to = low = mid + 1; }
      first ??= top;
      rows.push({ text: data.slice(from, to).replace(SPACE, ' ').trim(), x: at(from).left - side, y: top - first });
      from = to;
    });
  }
  return rows.length > 1 ? rows : null;
}

/** root: the page. Looks up where the lines of its texts lie, ahead of time and a few at a time, and again after a change of width or a late font.
 *  found(e): they are known now. Told again if they had to be dropped before any of them came: the page's fonts are often in a moment later. */
export function lineKeeper(root, texts, found) {
  const known = new Map(), open = new Map(), told = new WeakSet(); // an element -> its lines; -> how many of them are still to come
  let timer = 0, width = 0;
  const look = (todo) => {
    const until = performance.now() + SLICE;
    while (todo.length && performance.now() < until) {
      const e = todo.shift();
      known.set(e, { rows: rowsOf(e), text: e.textContent });
      if (!told.has(e)) { told.add(e); found(e); }
    }
    if (todo.length) timer = setTimeout(look, 16, todo);
  };
  const close = (e) => { e.classList.remove('pd-split'); e.querySelector(':scope > .pd-lines')?.remove(); open.delete(e); };
  const again = (wait) => {
    for (const e of [...open.keys()]) { if (!e.querySelector('.pd-lines > :not(.pd-waits)')) told.delete(e); close(e); }
    known.clear();
    clearTimeout(timer);
    timer = setTimeout(() => root.isConnected && look([...texts]), wait);
  };
  // (Told of before that frame is painted, so lines that no longer fit are never seen.)
  new ResizeObserver(([{ contentRect: { width: now } }]) => { if (now !== width) { again(width ? 250 : 0); width = now; } }).observe(root);
  const late = () => (root.isConnected ? again(50) : document.fonts.removeEventListener('loadingdone', late));
  document.fonts?.addEventListener('loadingdone', late);
  return {
    /** The element's lines, to come in each by itself; none if it has only one, or they aren't known (just now, or because it has been translated). */
    split(e) {
      const { rows, text } = known.get(e) || {};
      if (!rows || text !== e.textContent) return [];
      const box = document.createElement('span');
      box.className = 'pd-lines';
      box.setAttribute('aria-hidden', 'true');
      for (const { text: line, x, y } of rows) { const s = document.createElement('span'); s.dataset.line = line; s.style.left = `${x}px`; s.style.top = `${y}px`; box.append(s); }
      e.append(box);
      e.classList.add('pd-split');
      open.set(e, rows.length);
      return [...box.children];
    },
    /** One of them has come. */
    there(line) { const e = line.parentNode?.parentNode, left = open.get(e) - 1; if (left) open.set(e, left); else if (left === 0) close(e); },
  };
}
