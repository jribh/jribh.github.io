/**
 * Script effects (animations.md §5): one rAF scroll loop that reads scrollY once, re-measures only on layout
 * changes, then writes. Each effect runs only within a screen of its block (IntersectionObserver, 100% margin),
 * plus one settling frame after it leaves.
 */
import { STEP_LAYERS } from "./steps";

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, p: number) => {
  const t = clamp01((p - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const reduced = () => document.documentElement.dataset.motion === "reduced";
const docTop = (el: Element) => el.getBoundingClientRect().top + window.scrollY;

type Effect = {
  el: Element;
  /** Layout reads (and layout-affecting writes such as strip heights). Runs on start and on resize. */
  measure(): void;
  /** Per-frame: compute from scrollY using measured values, then write. */
  frame(y: number): void;
  active: boolean;
  settle: boolean;
};

const effects: Effect[] = [];
let vw = window.innerWidth;
let vh = window.innerHeight;
// What of the screen Safari's bars cover on an iPhone, in the home page's frame (index.html): elsewhere nothing.
let edgeTop = 0;
let seen = vh;

function add(e: Omit<Effect, "active" | "settle">) {
  effects.push({ ...e, active: false, settle: false });
}

// ---------- Words pivot (01) ----------
function wordsPivot(root: HTMLElement) {
  const words = [...root.querySelectorAll<HTMLElement>("[data-word]")];
  const labels = [...root.querySelectorAll<HTMLElement>("[data-label]")];
  const stage = root.querySelector<HTMLElement>(".pivot-stage")!;
  let top = 0, h = 0;
  add({
    el: root,
    measure() { top = docTop(root); h = root.offsetHeight; },
    frame(y) {
      const p = reduced() ? 1 : clamp01((y - top) / (h - vh));
      stage.style.setProperty("--p", String(p));
      const cur = Math.min(3, Math.floor((p + 0.04) / 0.25));
      words.forEach((w, i) => {
        const a = i * 0.25;
        const tin = i === 0 ? 1 : clamp01((p - (a - 0.04)) / 0.04);
        const k = i === 3 ? 0 : clamp01((p - (a + 0.08)) / 0.08);
        const tout = i === 3 ? 0 : clamp01((p - (a + 0.21)) / 0.04);
        w.style.setProperty("--go", String(tin * (1 - tout)));
        w.style.setProperty("--gy", `${105 * (1 - tin) - 105 * tout}%`);
        w.style.setProperty("--gk", String(k));
        w.style.setProperty("--gd", String(1 - 0.62 * k));
        const lab = labels[i];
        lab.classList.toggle("is-current", i === cur);
        lab.classList.toggle("is-struck", i < 3 && p >= a + 0.16);
      });
    },
  });
}

// ---------- Dock pivot (06) ----------
// Geometry in % of the drawing box, read off the reference photos (IMG_6159 before, IMG_6160 after).
type Box = { x: number; y: number; w: number; h: number };
const DOCK: Record<string, { from: Box; to: Box; q: string }> = {
  data: { from: { x: 0, y: 0, w: 14.5, h: 100 }, to: { x: 86.2, y: 9, w: 12.6, h: 81 }, q: "qd" },
  configure: { from: { x: 15.8, y: 0, w: 14.2, h: 100 }, to: { x: 72.2, y: 9, w: 12.6, h: 81 }, q: "qc" },
  filters: { from: { x: 31.4, y: 0, w: 14.2, h: 100 }, to: { x: 2, y: 8, w: 30, h: 15 }, q: "qf" },
  widget: { from: { x: 46.9, y: 0, w: 53.1, h: 100 }, to: { x: 0, y: 0, w: 100, h: 100 }, q: "qw" },
};
function dockPivot(root: HTMLElement) {
  const boxes = Object.fromEntries([...root.querySelectorAll<HTMLElement>("[data-box]")].map((b) => [b.dataset.box!, b]));
  const bars = root.querySelector<HTMLElement>(".dock-bars")!;
  const capB = root.querySelector<HTMLElement>('[data-cap="before"]')!;
  const capA = root.querySelector<HTMLElement>('[data-cap="after"]')!;
  let top = 0, h = 0;
  add({
    el: root,
    measure() { top = docTop(root); h = root.offsetHeight; },
    frame(y) {
      const p = reduced() ? 1 : clamp01((y - top) / (h - vh));
      const q: Record<string, number> = {
        qd: smooth(0.06, 0.42, p),
        qc: smooth(0.16, 0.52, p),
        qf: smooth(0.3, 0.66, p),
        qw: smooth(0.06, 0.66, p),
      };
      for (const [name, g] of Object.entries(DOCK)) {
        const t = q[g.q];
        const b = boxes[name];
        b.style.left = `${lerp(g.from.x, g.to.x, t)}%`;
        b.style.top = `${lerp(g.from.y, g.to.y, t)}%`;
        b.style.width = `${lerp(g.from.w, g.to.w, t)}%`;
        b.style.height = `${lerp(g.from.h, g.to.h, t)}%`;
        if (name !== "widget") {
          b.style.backgroundColor = `color-mix(in srgb, #ECE6DB ${Math.round(t * 100)}%, transparent)`;
          b.style.color = `color-mix(in srgb, #D8132A ${Math.round(t * 100)}%, #ECE6DB)`;
          // Phones set the label upright in tall boxes and flat in wide ones (article.css).
          b.toggleAttribute("data-wide", b.offsetWidth > b.offsetHeight);
        }
      }
      bars.style.right = `${lerp(4, 30, q.qc)}%`;
      bars.style.top = `${lerp(30, 46, q.qf)}%`;
      const c = smooth(0.45, 0.6, p);
      capB.style.opacity = String(1 - c);
      capA.style.opacity = String(c);
    },
  });
}

// ---------- Horizontal strips (06: hold .04; 18: hold .06) ----------
// The owner chose structure.md's fixed heights (300vh / 500vh) over animations.md's `100vh + travel·k/(1-hold)`.
// So d = height − vh, and the track still finishes its travel `hold` before the end.
// Card children fade and slide in, in turn (--ap-i), and the big numbers drift (--ax), as animations.md §5 says.
// In 06's chain only each step's label and text slide; the rings and the connector line stay put, so the line
// is never split up (see `.step` in article.css).
function strip(root: HTMLElement, hold: number, offsets: number[], ax: number) {
  const track = root.querySelector<HTMLElement>(".strip-track")!;
  const cards = [...root.querySelectorAll<HTMLElement>("[data-ap]")];
  let top = 0, travel = 0, d = 0;
  let cardGeo: { left: number; width: number; kids: { el: HTMLElement; left: number }[]; axEl: HTMLElement | null; minAx: number }[] = [];
  add({
    el: root,
    measure() {
      track.style.transform = "none";
      travel = Math.max(0, track.scrollWidth - vw);
      d = root.offsetHeight - vh;
      top = docTop(root);
      const trackLeft = track.getBoundingClientRect().left;
      cardGeo = cards.map((c) => {
        const r = c.getBoundingClientRect();
        const axEl = c.querySelector<HTMLElement>("[data-ax]");
        // The card's vertical line must stay visible left of the number at all times (owner's note), so the
        // leftward drift stops 16px short of it. Measured at rest: no drift, no slide-in.
        let minAx = -110;
        if (axEl) {
          axEl.style.setProperty("--ax", "0px");
          axEl.style.setProperty("--ap-i", "1");
          minAx = Math.min(0, -(axEl.getBoundingClientRect().left - r.left - 16));
          axEl.style.removeProperty("--ap-i");
        }
        // Each item's own resting left edge (slide-in off), so its fade starts from 0 when it reaches the screen.
        const kids = [...c.querySelectorAll<HTMLElement>(".ap")].map((el) => {
          el.style.setProperty("--ap-i", "1");
          const left = el.getBoundingClientRect().left - trackLeft;
          el.style.removeProperty("--ap-i");
          return { el, left };
        });
        return { left: r.left - trackLeft, width: r.width, kids, axEl, minAx: Math.max(-110, minAx) };
      });
    },
    frame(y) {
      const p = clamp01((y - top) / (d * (1 - hold) || 1));
      const shift = p * travel;
      track.style.transform = `translate3d(${-shift}px,0,0)`;
      const span = 1 - offsets[offsets.length - 1];
      for (const g of cardGeo) {
        const left = g.left - shift;
        // animations.md's --ap, measured from each item's own left edge rather than the card's (owner's note:
        // items fade in from 0), then staggered by `offsets`.
        g.kids.forEach((kid, j) => {
          const off = offsets[Math.min(j, offsets.length - 1)];
          // A 40%-of-screen window (not 62%): measured per item, the last card's steps must still finish on screen.
          const ap = reduced() ? 1 : clamp01((vw - (kid.left - shift)) / (0.4 * vw));
          kid.el.style.setProperty("--ap-i", String(clamp01((ap - off) / span)));
        });
        if (g.axEl) {
          const v = Math.max(g.minAx, Math.min(110, (left + g.width / 2 - vw / 2) * ax));
          g.axEl.style.setProperty("--ax", `${reduced() ? 0 : v}px`);
        }
      }
    },
  });
}

// ---------- Before/after sliders ----------
function slider(root: HTMLElement) {
  const handle = root.querySelector<HTMLElement>(".slider-handle")!;
  const knob = root.querySelector<HTMLElement>(".slider-knob")!;
  let top = 0, h = 0, w = 0, touched = false, x = 50;
  const set = (v: number) => {
    x = Math.max(0, Math.min(100, v));
    root.style.setProperty("--x", `${x}%`);
    handle.style.transform = `translateX(${(x / 100) * w}px)`;
    knob.setAttribute("aria-valuenow", String(Math.round(x)));
  };
  const fromPointer = (e: PointerEvent) => {
    const r = root.getBoundingClientRect();
    set(((e.clientX - r.left) / r.width) * 100);
  };
  // A mouse takes hold as it presses. A finger may only be on its way down the page: it takes hold once it moves sideways, or taps;
  // moving up or down the browser scrolls, and takes the touch back (pointercancel; touch-action in article.css).
  root.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) return;
    let held = false;
    const hold = (ev: PointerEvent) => {
      held = touched = true;
      root.setPointerCapture(ev.pointerId);
    };
    const move = (ev: PointerEvent) => {
      const dx = Math.abs(ev.clientX - e.clientX);
      if (!held && dx > 5 && dx > Math.abs(ev.clientY - e.clientY)) hold(ev);
      if (held) fromPointer(ev);
    };
    const end = (ev: PointerEvent) => {
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerup", end);
      root.removeEventListener("pointercancel", end);
      if (ev.type === "pointerup" && !held) { touched = true; fromPointer(ev); }
    };
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerup", end);
    root.addEventListener("pointercancel", end);
    if (e.pointerType === "mouse") { hold(e); fromPointer(e); }
  });
  knob.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    touched = true;
    set(x + (e.key === "ArrowRight" ? 4 : -4));
  });
  add({
    el: root,
    measure() { top = docTop(root); h = root.offsetHeight; w = root.offsetWidth; set(x); },
    frame(y) {
      if (touched) return;
      if (reduced()) return set(50);
      const t = clamp01(((vh - (top - y)) / (vh + h) - 0.22) / 0.46);
      set(90 - 78 * t);
    },
  });
}

// ---------- Pinned scene (07-13) ----------
function scene(root: HTMLElement) {
  const steps = [...root.querySelectorAll<HTMLElement>("[data-step]")];
  const layers = [...root.querySelectorAll<HTMLElement>("[data-layer]")];
  const dots = [...root.querySelectorAll<HTMLElement>(".step-dots span")];
  let step = 0, screen = 0;
  const apply = () => {
    const idx = STEP_LAYERS[step][Math.min(screen, STEP_LAYERS[step].length - 1)];
    layers.forEach((l, i) => {
      const on = i === idx;
      const was = l.classList.contains("is-on");
      l.classList.toggle("is-on", on);
      const sameStep = STEP_LAYERS[step].includes(i);
      l.classList.toggle("is-left", !on && sameStep && i < idx);
      l.classList.toggle("is-right", !on && sameStep && i > idx);
      l.classList.toggle("is-above", !on && !sameStep && i < idx);
      if (on !== was) l.dispatchEvent(new CustomEvent("layer", { detail: { on } }));
    });
    dots.forEach((d, i) => d.classList.toggle("is-active", i === step));
    steps.forEach((s, i) => {
      s.querySelectorAll<HTMLElement>("[data-screen]").forEach((p) => {
        p.classList.toggle("is-dim", i === step && Number(p.dataset.screen) !== screen);
      });
    });
  };
  // The current step (and screen, in 2-screen steps) is the last one whose top has passed a reading line.
  // Desktop: the middle of the screen, and a step's 2nd screen starts halfway down its 200vh.
  // Small screens: the text flows freely under the pinned picture (44vh), so the line sits in the middle of
  // the text area and a 2nd screen starts at its first paragraph.
  const small = matchMedia("(max-width: 900px)");
  let tops: number[] = [];
  let subTops: (number | null)[] = [];
  const line = () => (small.matches ? edgeTop + seen * 0.72 : vh * 0.5);
  add({
    el: root,
    measure() {
      tops = steps.map(docTop);
      subTops = steps.map((s) => {
        const t = small.matches ? s.querySelector('[data-screen="1"]') : s.querySelector('[data-sub="1"]');
        return t ? docTop(t) : null;
      });
    },
    frame(y) {
      const at = y + line();
      let st = 0;
      for (let i = 0; i < tops.length; i++) if (tops[i] <= at) st = i;
      const sub = subTops[st];
      const sc = sub != null && sub <= at ? 1 : 0;
      if (st !== step || sc !== screen) {
        step = st;
        screen = sc;
        apply();
      }
    },
  });

  // 08 changes phase per quarter of its scroll (empty, hover, 2nd widget, 2nd page).
  const growing = steps[1];
  const growLayer = layers[1];
  let top = 0, h = 0, phase = -1;
  add({
    el: growing,
    measure() { top = docTop(growing); h = growing.offsetHeight; },
    frame(y) {
      // Desktop: quarters of the pinned 200vh. Small screens: quarters of the text, as it passes the reading line.
      const p = small.matches ? clamp01((y + line() - top) / h) : clamp01((y - top) / (h - vh));
      const ph = Math.min(3, Math.floor(p * 4));
      if (ph !== phase) {
        phase = ph;
        growLayer.dataset.phase = String(ph);
        growLayer.dispatchEvent(new CustomEvent("phase", { detail: { phase: ph } }));
      }
    },
  });
}

// ---------- Chapter rail ----------
function rail() {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-rail]")];
  const setActive = (sec: string) => {
    const target = sec === "s00" ? "s01" : sec;
    buttons.forEach((b) => b.classList.toggle("is-active", b.dataset.rail === target));
  };
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) setActive((e.target as HTMLElement).dataset.sec!);
    },
    { rootMargin: "-38% 0px -56% 0px" },
  );
  document.querySelectorAll("[data-sec]").forEach((s) => io.observe(s));
  buttons.forEach((b) =>
    b.addEventListener("click", () => {
      const el = document.querySelector(`[data-sec="${b.dataset.rail}"]`);
      if (el) window.scrollTo({ top: docTop(el), behavior: "smooth" });
    }),
  );
}

// ---------- Progress bar fallback ----------
function progressFallback() {
  if (CSS.supports("animation-timeline: scroll()")) return;
  const fill = document.querySelector<HTMLElement>(".frame-progress")!;
  let max = 1;
  add({
    el: document.body,
    measure() { max = Math.max(1, document.documentElement.scrollHeight - vh); },
    frame(y) { fill.style.setProperty("--progress", String(clamp01(y / max))); },
  });
}

// ---------- Colours over red bands ----------
// The back link, the side label and each chapter dot switch colour while a red band is behind them.
function overRed() {
  const red = [".hero-band", ".dock", ".panel.end"].map((s) => document.querySelector<HTMLElement>(s)!).filter(Boolean);
  const items = [...document.querySelectorAll<HTMLElement>("[data-back], .frame-label, [data-rail]")];
  const label = document.querySelector<HTMLElement>(".frame-label");
  const dots = document.querySelector<HTMLElement>(".rail");
  const sizes = () => {
    const root = document.documentElement.style;
    if (label) root.setProperty("--label-h", `${label.offsetHeight}px`);
    if (dots) root.setProperty("--dots-h", `${dots.offsetHeight}px`);
  };
  sizes();
  document.fonts.ready.then(sizes);
  window.addEventListener("resize", sizes, { passive: true });
  const loop = () => {
    const bands = red.map((el) => el.getBoundingClientRect());
    const boxes = items.map((el) => el.getBoundingClientRect());
    items.forEach((el, i) => {
      const b = boxes[i];
      const x = b.left + Math.min(10, b.width / 2), y = b.top + b.height / 2;
      el.classList.toggle("on-red", bands.some((r) => r.top <= y && r.bottom >= y && r.left <= x && r.right >= x));
    });
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// ---------- Count-up ----------
function countUps() {
  const els = [...document.querySelectorAll<HTMLElement>("[data-count]")];
  if (reduced()) return;
  // (Not those the reader has reached before the scripts did: they would jump back to 0.)
  const ahead = els.filter((el) => el.getBoundingClientRect().top > innerHeight);
  ahead.forEach((el) => (el.textContent = "0"));
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        const el = e.target as HTMLElement;
        const n = Number(el.dataset.count);
        const t0 = performance.now();
        const tick = (t: number) => {
          const k = clamp01((t - t0) / 1200);
          el.textContent = String(Math.round(n * (1 - (1 - k) ** 3)));
          if (k < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
    },
    { rootMargin: "0px 0px -16% 0px" },
  );
  ahead.forEach((el) => io.observe(el));
}

// ---------- Tabs ----------
function tabs() {
  document.querySelectorAll<HTMLElement>("[data-tabs]").forEach((root) => {
    const btns = [...root.querySelectorAll<HTMLButtonElement>("[data-tab]")];
    const panes = [...root.querySelectorAll<HTMLElement>("[data-pane]")];
    btns.forEach((b, i) =>
      b.addEventListener("click", () => {
        btns.forEach((x, j) => x.setAttribute("aria-selected", String(i === j)));
        panes.forEach((p, j) => {
          const on = i === j;
          if (p.classList.contains("is-on") !== on) p.dispatchEvent(new CustomEvent("layer", { detail: { on } }));
          p.classList.toggle("is-on", on);
        });
      }),
    );
  });
}

// ---------- Idle far-away scroll animations ----------
// The page has ~440 scroll-driven CSS animations (sda), and with `fill: both` every one stays in effect, and
// keeps its own compositing layer, wherever the reader is: ~300 layers on a phone. On iOS that runs Safari
// out of memory on a fast scroll and it reloads the page ("A problem repeatedly occurred").
// Their state is a pure function of the scroll position, so switching them off more than a screen away
// (data-sda-idle, article.css) and back on as they approach changes nothing on screen.
function idleFarAnimations() {
  const units = new Set<HTMLElement>();
  document.querySelectorAll<HTMLElement>("[data-sda]").forEach((el) => {
    units.add(el.closest<HTMLElement>("[data-sec]") ?? el.parentElement ?? el);
  });
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) (e.target as HTMLElement).toggleAttribute("data-sda-idle", !e.isIntersecting);
    },
    { rootMargin: "100% 0px" },
  );
  units.forEach((u) => io.observe(u));
}

// ---------- Loop ----------
function measureAll() {
  vw = document.documentElement.clientWidth;
  vh = window.innerHeight;
  const own = document.documentElement.style;
  edgeTop = parseFloat(own.getPropertyValue("--edge-top")) || 0;
  seen = vh - edgeTop - (parseFloat(own.getPropertyValue("--edge-bottom")) || 0);
  document.documentElement.style.setProperty("--vw", `${vw}px`);
  // Strips first: they set their own heights, which moves everything after them.
  for (const e of effects) if (e.el.matches("[data-strip]")) e.measure();
  for (const e of effects) if (!e.el.matches("[data-strip]")) e.measure();
}

let scheduled = false;
function tick() {
  scheduled = false;
  const y = window.scrollY;
  for (const e of effects) {
    if (e.active || e.settle) {
      e.frame(y);
      e.settle = false;
    }
  }
}
const request = () => {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(tick);
  }
};

export function startEffects() {
  document.querySelectorAll<HTMLElement>('[data-pivot="words"]').forEach(wordsPivot);
  document.querySelectorAll<HTMLElement>('[data-pivot="dock"]').forEach(dockPivot);
  document.querySelectorAll<HTMLElement>('[data-strip="research"]').forEach((s) => strip(s, 0.04, [0, 0.1, 0, 0.17, 0.34, 0.51], -0.1));
  document.querySelectorAll<HTMLElement>('[data-strip="learnings"]').forEach((s) => strip(s, 0.06, [0, 0.2], -0.12));
  document.querySelectorAll<HTMLElement>("[data-slider]").forEach(slider);
  document.querySelectorAll<HTMLElement>("[data-scene]").forEach(scene);
  progressFallback();
  rail();
  countUps();
  tabs();
  overRed();
  idleFarAnimations();

  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        const e = effects.find((x) => x.el === en.target);
        if (!e) continue;
        if (!en.isIntersecting && e.active) e.settle = true;
        e.active = en.isIntersecting;
      }
      request();
    },
    { rootMargin: "100% 0px" },
  );
  effects.forEach((e) => io.observe(e.el));

  measureAll();
  for (const e of effects) e.settle = true;
  request();
  window.addEventListener("scroll", request, { passive: true });
  let resizeT = 0;
  const remeasure = () => {
    cancelAnimationFrame(resizeT);
    resizeT = requestAnimationFrame(() => {
      measureAll();
      for (const e of effects) e.settle = true;
      request();
    });
  };
  window.addEventListener("resize", remeasure);
  new ResizeObserver(remeasure).observe(document.querySelector(".page")!);
  document.fonts?.ready.then(remeasure);
}
