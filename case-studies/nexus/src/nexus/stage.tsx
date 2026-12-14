// The stage (demo.md §2): fill fit, camera zoom, focus on a selector.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import clsx from "clsx";
import { RootCtx, boxIn, type RootInfo } from "./ui/popover";
import { StoreCtx, type NxStore } from "./store";

export type Camera = { x: number; y: number; w: number; h: number } | null;
export type Focus = { selector: string; pad: number; delay: number } | null;

export function Stage(props: {
  width: number;
  store: NxStore;
  live?: boolean;
  hostRed?: boolean;
  focus?: Focus;
  children: ComponentChildren;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState({ w: 0, h: 0 });
  const [camera, setCamera] = useState<Camera>(null);
  const [animate, setAnimate] = useState(false);
  const [info, setInfo] = useState<RootInfo>({ root: null, overlay: null, live: !!props.live });

  useLayoutEffect(() => {
    const el = outer.current!;
    const set = () => { setAnimate(false); setFrame({ w: el.offsetWidth, h: el.offsetHeight }); };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    setInfo({ root: rootRef.current, overlay: overlayRef.current, live: !!props.live });
    return () => ro.disconnect();
  }, []);

  // Focus: after a delay, measure the matching elements, pad them and use them as the camera.
  useEffect(() => {
    if (!props.focus) { setCamera(null); return; }
    const { selector, pad, delay } = props.focus;
    const reduced = document.documentElement.dataset.motion === "reduced";
    let tries = 0;
    let t: ReturnType<typeof setTimeout>;
    const attempt = () => {
      const root = rootRef.current;
      const els = root ? [...root.querySelectorAll<HTMLElement>(selector)] : [];
      if (!els.length || !root) {
        if (++tries < 25) t = setTimeout(attempt, 120);
        return;
      }
      // Measure in design pixels with the camera at rest.
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const e of els) {
        const b = boxIn(e, root);
        x0 = Math.min(x0, b.left); y0 = Math.min(y0, b.top);
        x1 = Math.max(x1, b.left + b.width); y1 = Math.max(y1, b.top + b.height);
      }
      setAnimate(!reduced);
      setCamera({ x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad });
    };
    t = setTimeout(attempt, reduced ? 0 : delay);
    return () => clearTimeout(t);
  }, [props.focus?.selector, props.focus?.pad, props.focus?.delay]);

  const { width } = props;
  const fw = frame.w, fh = frame.h;
  const scale = fw ? fw / width : 1;
  const designH = fw ? Math.round((width * fh) / fw) : Math.round(width * 0.625);
  let tx = 0, ty = 0, k = scale;
  if (camera && fw) {
    const z = Math.max(1, Math.min(width / camera.w, designH / camera.h));
    k = scale * z;
    tx = Math.min(0, Math.max(fw - width * k, fw / 2 - (camera.x + camera.w / 2) * k));
    ty = Math.min(0, Math.max(fh - designH * k, fh / 2 - (camera.y + camera.h / 2) * k));
  }

  return (
    <div ref={outer} class={clsx("nx-stage", animate && "nx-animate")}>
      <div
        ref={rootRef}
        class={clsx("nexus-root", props.hostRed && "nx-host-red")}
        // The portfolio cursor's magnetic hover (a grey box that pulls and grows the control) doesn't suit the
        // prototype, which draws its own hover fills; the growth also made the filter popover's field list scroll sideways.
        data-no-magnetic
        data-live={props.live ? "true" : "false"}
        style={{ width, height: designH, transform: `translate(${tx}px, ${ty}px) scale(${k})`, visibility: fw ? "visible" : "hidden" }}
        {...(props.live ? {} : { inert: true })}
      >
        <StoreCtx.Provider value={props.store}>
          <RootCtx.Provider value={info}>
            {props.children}
            <div ref={overlayRef} data-layer="overlays" class="pointer-events-none absolute inset-0 z-50 *:pointer-events-auto" />
          </RootCtx.Provider>
        </StoreCtx.Provider>
      </div>
    </div>
  );
}

/** Measure without the camera: boxIn already divides by the current scale, and camera moves never change layout. */
export { boxIn };
