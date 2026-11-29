import type { CSSProperties } from "preact";

type Props = { "data-rv": string; "data-sda"?: string; style: CSSProperties };

/**
 * One scroll-driven animation (animations.md §1): `<name> 1ms linear both` on a timeline with a range.
 * Several can be combined by passing arrays (same order for every array).
 */
export function sda(name: string | string[], range: string | string[], timeline: string | string[] = "view()"): Props {
  const names = ([] as string[]).concat(name);
  const ranges = ([] as string[]).concat(range);
  const lines = ([] as string[]).concat(timeline);
  return {
    "data-rv": "",
    "data-sda": "",
    style: {
      animation: names.map((n) => `${n} 1ms linear both`).join(","),
      animationTimeline: names.map((_, i) => lines[i] ?? lines[0]).join(","),
      animationRange: ranges.join(","),
    } as CSSProperties,
  };
}

/** The standard ranges used across the page. */
export const R = {
  rv: "entry 5% cover 28%",
  spin: "entry 0% cover 22%",
  strike: "entry 0% cover 26%",
  liney: "entry 0% cover 34%",
};

/** `ln` for title line i: cover (s + 3i)% → (s + 18 + 3i)%. */
export const lnRange = (i: number, start = 0) => `cover ${start + 3 * i}% cover ${start + 18 + 3 * i}%`;

/** A load-time animation (hero only). */
export function onLoad(animation: string): Props {
  return { "data-rv": "", style: { animation } };
}

/** Merge extra style into an animation props object. */
export function withStyle(p: Props, style: CSSProperties): Props {
  return { ...p, style: { ...style, ...p.style } };
}
