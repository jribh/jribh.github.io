// Every picture and its state (demo.md §8), the loading rules (§3) and the scene scripts.
import type { ComponentChildren } from "preact";
import { render } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { makeStore, type NxStore } from "./store";
import { Stage, type Focus } from "./stage";
import { NexusApp } from "./ui/shell";
import { ChatHub, ChipSpec, Shortcuts } from "./ui/views";

type Ctx = { store: NxStore; setFocus: (f: Focus) => void; after: (ms: number, fn: () => void) => void };
type Slot = {
  width?: number;
  live?: boolean;
  hostRed?: boolean;
  view?: "app" | "chathub" | "shortcuts" | "chipspec";
  setup: (s: NxStore) => void;
  /** Runs each time the picture shows (scene layers, tabs); `after` delays are 0 with ?motion=reduced. */
  script?: (c: Ctx) => void;
  /** 08: phases follow the scroll. */
  phases?: (s: NxStore, phase: number) => void;
};

const preset = (p: "image" | "new" | "full") => (s: NxStore) => s.getState().reset(p);

export const SLOTS: Record<string, Slot> = {
  HeroDemo: { live: true, setup: preset("image") },
  OldLayoutDemo: { setup: (s) => { s.getState().reset("image"); s.getState().setLayout("before"); } },
  LayoutCompareBefore: { setup: (s) => { s.getState().reset("image"); s.getState().setLayout("before"); } },
  LayoutCompareAfter: { setup: (s) => { s.getState().reset("image"); s.getState().closeSettings(); s.getState().closeRail(); } },
  SceneContentFirst: { width: 1024, setup: (s) => { s.getState().reset("image"); s.getState().closeSettings(); s.getState().closeRail(); } },
  SceneGrowing: {
    width: 1024,
    setup: preset("new"),
    phases: (s, phase) => {
      const a = s.getState();
      a.reset("new");
      if (phase >= 1) a.setScene({ hoverWidgetId: "w1" });
      if (phase >= 2) {
        a.setScene({});
        a.toggleField("profits");
        a.toggleField("year");
        a.addWidget();
      }
      if (phase >= 3) {
        a.addPage();
        a.setActivePage("p1");
      }
    },
  },
  SceneFilterLevels: { width: 1024, setup: preset("full") },
  SceneCascade: {
    width: 1024,
    setup: preset("full"),
    script: ({ store, setFocus, after }) => {
      after(250, () => store.getState().setScene({ chipFilterId: "w2f1" }));
      setFocus({ selector: '[data-chip="w2f1"], [data-layer="overlays"] [role="dialog"]', pad: 24, delay: 900 });
    },
  },
  SceneValueSearch: {
    width: 1024,
    setup: preset("full"),
    script: ({ store, setFocus, after }) => {
      const search = (query: string, pickFieldId: string | null = null) => store.getState().setScene({ search: { level: "dashboard", ownerId: "dash", query, pickFieldId } });
      after(200, () => search(""));
      const word = "Mumbai";
      for (let i = 1; i <= word.length; i++) after(810 + (i - 1) * 110, () => search(word.slice(0, i)));
      after(810 + (word.length - 1) * 110 + 500, () => search(word, "location"));
      setFocus({ selector: '[data-level-button="dashboard"], [data-layer="overlays"] [role="dialog"]', pad: 20, delay: 450 });
    },
  },
  SceneFieldTip: {
    width: 1024,
    setup: (s) => { s.getState().reset("full"); s.getState().selectWidget("w1"); s.getState().setRailTab("data"); },
    script: ({ store, setFocus, after }) => {
      after(250, () => store.getState().setScene({ fieldTipId: "country" }));
      setFocus({ selector: '[data-field="country"], [data-layer="overlays"] [role="dialog"]', pad: 48, delay: 900 });
    },
  },
  SceneWidgetSettings: { width: 1024, setup: (s) => { s.getState().reset("image"); s.getState().closeRail(); } },
  SceneAskAI: {
    width: 1024,
    setup: (s) => { s.getState().reset("image"); s.getState().setRailTab("ai"); },
    script: ({ store, after }) => after(500, () => store.getState().askAI("Which group has the highest profits?")),
  },
  SceneChatHub: { width: 1024, view: "chathub", setup: preset("image") },
  SettingsCompareBefore: { hostRed: true, setup: (s) => { s.getState().reset("image"); s.getState().setSettingsVariant("pre-testing"); } },
  SettingsCompareAfter: { setup: preset("image") },
  "Present-readonly": { setup: (s) => { s.getState().reset("full"); s.getState().present("readonly"); } },
  "Present-hidden": { setup: (s) => { s.getState().reset("full"); s.getState().present("hidden"); } },
  "Present-editable": { setup: (s) => { s.getState().reset("full"); s.getState().present("editable"); } },
  ChipSpecView: {
    width: 640,
    view: "chipspec",
    setup: (s) => {
      s.getState().reset("image");
      s.setState((st) => ({
        dash: {
          ...st.dash,
          pages: st.dash.pages.map((p) => ({
            ...p,
            widgets: p.widgets.map((w) => ({
              ...w,
              filters: [
                { id: "c1", fieldId: "location", kind: "values", values: ["Delhi", "Mumbai"] },
                { id: "c2", fieldId: "business_unit", kind: "values", values: ["Credit", "Rates", "Equities", "Commodities", "FX", "Macro"] },
                { id: "c3", fieldId: "fund", kind: "values", values: ["Alpha"] },
              ],
            })),
          })),
        },
      }));
    },
  },
  ShortcutsView: { width: 720, view: "shortcuts", setup: preset("image") },
};

function Picture({ name, host }: { name: string; host: HTMLElement }) {
  const slot = SLOTS[name];
  const store = useMemo(() => { const s = makeStore("image"); slot.setup(s); return s; }, [name]);
  const [focus, setFocus] = useState<Focus>(null);
  const [run, setRun] = useState(0);

  // Scene scripts run while their layer shows and reset 520ms after it hides, so they replay (demo.md §3).
  useEffect(() => {
    if (!slot.script && !slot.phases) return;
    const layer = host.closest<HTMLElement>(".scene-layer, .tab-pane");
    if (!layer) { setRun(1); return; }
    let resetT: ReturnType<typeof setTimeout>;
    const onLayer = (e: Event) => {
      const on = (e as CustomEvent).detail.on;
      clearTimeout(resetT);
      if (on) setRun((r) => r + 1);
      else resetT = setTimeout(() => { slot.setup(store); setFocus(null); setRun(0); }, 520);
    };
    const onPhase = (e: Event) => slot.phases?.(store, (e as CustomEvent).detail.phase);
    layer.addEventListener("layer", onLayer);
    layer.addEventListener("phase", onPhase);
    if (layer.classList.contains("is-on")) setRun(1);
    if (slot.phases && layer.dataset.phase) slot.phases(store, Number(layer.dataset.phase));
    return () => { layer.removeEventListener("layer", onLayer); layer.removeEventListener("phase", onPhase); };
  }, []);

  useEffect(() => {
    if (!run || !slot.script) return;
    const reduced = document.documentElement.dataset.motion === "reduced";
    const timers: ReturnType<typeof setTimeout>[] = [];
    slot.script({
      store,
      setFocus: (f) => setFocus(f && reduced ? { ...f, delay: 0 } : f),
      after: (ms, fn) => timers.push(setTimeout(fn, reduced ? 0 : ms)),
    });
    return () => timers.forEach(clearTimeout);
  }, [run]);

  let body: ComponentChildren;
  if (slot.view === "chathub") body = <ChatHub />;
  else if (slot.view === "shortcuts") body = <Shortcuts />;
  else if (slot.view === "chipspec") body = <ChipSpec />;
  else body = <NexusApp />;
  return (
    <Stage width={slot.width ?? 1280} store={store} live={slot.live} hostRed={slot.hostRed} focus={focus}>
      {body}
    </Stage>
  );
}

// ---------- Loading rules (demo.md §3) ----------
// Pictures build ahead of the scroll, nearest first, in idle time. A picture that reaches the screen before
// its turn builds at once, so nothing (a slider's "after" side included) waits on screen for the queue.
const queue: HTMLElement[] = [];
let building = false;
const idle = (fn: (d?: { timeRemaining(): number }) => void) =>
  "requestIdleCallback" in window ? (window as any).requestIdleCallback(fn, { timeout: 250 }) : setTimeout(fn, 1);

function build(el: HTMLElement) {
  if (el.dataset.built) return;
  el.dataset.built = "1";
  const i = queue.indexOf(el);
  if (i >= 0) queue.splice(i, 1);
  render(<Picture name={el.dataset.demo!} host={el} />, el);
}

/** Distance from the screen, in px (0 when on it). */
function distance(el: HTMLElement) {
  const r = el.parentElement!.getBoundingClientRect();
  return r.bottom < 0 ? -r.bottom : r.top > innerHeight ? r.top - innerHeight : 0;
}

function pump() {
  if (building || !queue.length) return;
  building = true;
  idle((deadline) => {
    // Nearest first; keep building while the idle period lasts (at least one per turn).
    queue.sort((a, b) => distance(a) - distance(b));
    do {
      const el = queue.shift();
      if (el) build(el);
    } while (queue.length && deadline && deadline.timeRemaining() > 12);
    requestAnimationFrame(() => { building = false; pump(); });
  });
}

/** after: when the pictures ahead of the scroll may be built (those on the screen are at once). */
export function mountDemos(after: Promise<void> = Promise.resolve()) {
  const slots = [...document.querySelectorAll<HTMLElement>("[data-demo]")].filter((el) => SLOTS[el.dataset.demo!]);
  const hero = slots.find((el) => el.dataset.demo === "HeroDemo");
  if (hero) build(hero);
  const near = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const el = e.target as HTMLElement;
        if (e.isIntersecting && !el.dataset.built && !queue.includes(el)) queue.push(el);
      }
      pump();
    },
    { rootMargin: "250% 0px" },
  );
  const onScreen = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) build(e.target as HTMLElement);
    },
    { rootMargin: "15% 0px" },
  );
  after.then(() => { for (const el of slots) if (el !== hero) near.observe(el); });
  for (const el of slots) {
    if (el !== hero) onScreen.observe(el);
    // Hide far-away pictures; observe the slot's parent so a hidden slot can come back.
    const watch = el.parentElement!;
    new IntersectionObserver((entries) => entries.forEach((e) => (el.style.display = e.isIntersecting ? "" : "none")), { rootMargin: "300% 0px" }).observe(watch);
  }
}
