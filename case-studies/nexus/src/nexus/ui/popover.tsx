// Popovers render inside the demo (so they scale with it) and never move the page (demo.md §1, nexus_ui §2).
import type { ComponentChildren, RefObject } from "preact";
import { createContext } from "preact";
import { createPortal } from "preact/compat";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import clsx from "clsx";

export type RootInfo = { root: HTMLElement | null; overlay: HTMLElement | null; live: boolean };
export const RootCtx = createContext<RootInfo>({ root: null, overlay: null, live: false });
export const useRoot = () => useContext(RootCtx);

/** Layout box of `el` relative to the demo root, in design pixels (ignores the stage's scale transform). */
export function boxIn(el: HTMLElement, root: HTMLElement) {
  const r = el.getBoundingClientRect();
  const rr = root.getBoundingClientRect();
  const k = rr.width / root.offsetWidth || 1;
  return { left: (r.left - rr.left) / k, top: (r.top - rr.top) / k, width: r.width / k, height: r.height / k };
}

const FOCUSABLE = 'input, textarea, button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Popover(props: {
  open: boolean;
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  align?: "start" | "center" | "end";
  /** Place beside the anchor instead of below it (field card). */
  side?: "bottom" | "left" | "right";
  gap?: number;
  class?: string;
  z?: number;
  autoFocus?: boolean;
  children: ComponentChildren;
}) {
  const { root, overlay } = useRoot();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const align = props.align ?? "start";
  const side = props.side ?? "bottom";
  const gap = props.gap ?? 6;

  useLayoutEffect(() => {
    if (!props.open || !root || !props.anchor.current || !ref.current) { setPos(null); return; }
    const place = () => {
      if (!props.anchor.current || !ref.current) return;
      const a = boxIn(props.anchor.current, root);
      const pw = ref.current.offsetWidth, ph = ref.current.offsetHeight;
      const W = root.offsetWidth, H = root.offsetHeight;
      let left: number, top: number;
      if (side === "bottom") {
        left = align === "start" ? a.left : align === "center" ? a.left + a.width / 2 - pw / 2 : a.left + a.width - pw;
        top = a.top + a.height + gap;
        if (top + ph > H - 8 && a.top - gap - ph >= 8) top = a.top - gap - ph;
        if (left + pw > W - 8) left = align === "start" ? Math.max(a.left + a.width - pw, W - 8 - pw) : W - 8 - pw;
        if (left < 8) left = 8;
      } else {
        top = a.top + a.height / 2 - ph / 2;
        left = side === "left" ? a.left - gap - pw : a.left + a.width + gap;
        if (left < 8) left = a.left + a.width + gap;
        if (left + pw > W - 8) left = a.left - gap - pw;
        top = Math.max(8, Math.min(top, H - 8 - ph));
      }
      setPos({ left, top });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [props.open, root, align, side]);

  // Focus moves in on open (without scrolling the page) and back to the trigger on close.
  useEffect(() => {
    if (!props.open || props.autoFocus === false) return;
    const el = ref.current?.querySelector<HTMLElement>(FOCUSABLE);
    const prev = document.activeElement as HTMLElement | null;
    if (useRootLive(root)) el?.focus({ preventScroll: true });
    return () => { if (useRootLive(root) && prev && ref.current?.contains(document.activeElement)) props.anchor.current?.focus({ preventScroll: true }); };
  }, [props.open]);

  useEffect(() => {
    if (!props.open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || props.anchor.current?.contains(t)) return;
      props.onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("keydown", key); };
  }, [props.open]);

  if (!props.open || !overlay) return null;
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      class={clsx("absolute border-[1.5px] border-nx-line-strong bg-nx-surface text-nx-fg shadow-nx-pop", props.class)}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, zIndex: props.z ?? 50, visibility: pos ? "visible" : "hidden" }}
      onFocusOut={(e) => {
        const next = (e as FocusEvent).relatedTarget as Node | null;
        if (next && !ref.current?.contains(next) && !props.anchor.current?.contains(next)) props.onClose();
      }}
    >
      {props.children}
    </div>,
    overlay,
  );
}

/** Only the live hero takes focus; pictures never steal it. */
function useRootLive(root: HTMLElement | null) {
  return !!root && root.dataset.live === "true";
}
