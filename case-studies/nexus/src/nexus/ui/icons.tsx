// Icons drawn for the demo, verbatim from nexus_ui.md §10. Everything else is Lucide.
import type { ChartType } from "../data/model";

type P = { size?: number; class?: string; style?: any };
const box = (size: number | undefined, d: number) => ({ width: size ?? d, height: size ?? d });

export const FilterLines = ({ size = 18, class: c }: P) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" {...box(size, 18)} class={c}><path d="M3 6h18M6.5 12h11M10 18h4" /></svg>
);
export const Grip = ({ class: c, w = 10, h = 14 }: P & { w?: number; h?: number }) => (
  <svg viewBox="0 0 10 14" fill="currentColor" width={w} height={h} class={c}>
    <circle cx="2.5" cy="2" r="1.2" /><circle cx="7.5" cy="2" r="1.2" /><circle cx="2.5" cy="7" r="1.2" />
    <circle cx="7.5" cy="7" r="1.2" /><circle cx="2.5" cy="12" r="1.2" /><circle cx="7.5" cy="12" r="1.2" />
  </svg>
);
export const Sparkle = ({ size = 20, class: c, style }: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...box(size, 20)} class={c} style={style}>
    <path d="M12 1.5c.6 5.4 2.4 8.4 10.5 10.5-8.1 2.1-9.9 5.1-10.5 10.5C11.4 17.1 9.6 14.1 1.5 12 9.6 9.9 11.4 6.9 12 1.5z" />
  </svg>
);
export const DataIcon = ({ size = 24, class: c }: P) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" {...box(size, 24)} class={c}>
    <ellipse cx="12" cy="5.5" rx="7.5" ry="2.6" /><ellipse cx="12" cy="12" rx="7.5" ry="2.6" /><ellipse cx="12" cy="18.5" rx="7.5" ry="2.6" />
  </svg>
);
export const Diamond = ({ size = 26, class: c }: P) => (
  <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="3" {...box(size, 26)} class={c}><path d="M14 3.5 24.5 14 14 24.5 3.5 14z" /></svg>
);
export const OldLogo = () => (
  <svg width="20" height="20" viewBox="0 0 20 20">
    <rect x="0.5" y="0.5" width="19" height="19" fill="#d8132a" />
    <path d="M6 13.5 10 6.5l4 7" fill="none" stroke="#ece6db" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
    <circle cx="6" cy="13.5" r="1.9" fill="#ece6db" /><circle cx="10" cy="6.5" r="1.9" fill="#ece6db" /><circle cx="14" cy="13.5" r="1.9" fill="#ece6db" />
  </svg>
);
export const Calendar = ({ size = 14, class: c }: P) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" {...box(size, 14)} class={c}>
    <rect x="1.75" y="2.75" width="12.5" height="11" stroke-width="1.5" /><path d="M1.75 4.5h12.5" stroke-width="3" />
  </svg>
);
export const Folder = ({ class: c }: P) => (
  <svg viewBox="0 0 18 14" fill="none" stroke="currentColor" stroke-width="1.5" width={16} height={14} class={c}><rect x="1" y="2" width="16" height="10" /></svg>
);
export const Caret = ({ open, class: c }: P & { open?: boolean }) => (
  <svg viewBox="0 0 8 8" fill="currentColor" width={8} height={8} class={c} style={{ transform: open ? undefined : "rotate(-90deg)" }}><path d="M1 2.5h6L4 6.5z" /></svg>
);
export const DownTri = ({ class: c }: P) => (
  <svg viewBox="0 0 8 8" fill="currentColor" width={6} height={6} class={c}><path d="M0 2h8L4 7z" /></svg>
);
export const SearchCircle = ({ class: c }: P) => (
  <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" width={12} height={12} class={c}><circle cx="6" cy="6" r="4.5" /></svg>
);
export const EmptyPictogram = () => (
  <svg width="76" height="54" viewBox="0 0 76 54">
    <rect x="1" y="1" width="74" height="52" fill="#ead2ca" stroke="#d8132a" stroke-width="1.5" />
    <path d="M1 14h74M26 14v39M51 14v39M1 27h74M1 40h74" stroke="#d8132a" stroke-width="1.5" />
    <rect x="6" y="5" width="18" height="5" fill="#d8132a" />
  </svg>
);

/** Chart-type icons, strip order: table, bar, line, dot, area, donut. */
export const CHART_ORDER: ChartType[] = ["table", "bar", "line", "dot", "area", "donut"];
export const CHART_LABEL: Record<ChartType, string> = { table: "Table", bar: "Bar chart", line: "Line chart", dot: "Dot chart", area: "Area chart", donut: "Donut chart" };
export function ChartIcon({ type, size = 20 }: { type: ChartType; size?: number }) {
  const s = { width: size, height: size };
  switch (type) {
    case "table": return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" {...s}><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
    case "bar": return <svg viewBox="0 0 24 24" fill="currentColor" {...s}><rect x="5" y="10" width="3.2" height="9" /><rect x="10.4" y="5" width="3.2" height="14" /><rect x="15.8" y="8" width="3.2" height="11" /></svg>;
    case "line": return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" {...s}><path d="M4 17 20 8" /></svg>;
    case "dot": return <svg viewBox="0 0 24 24" fill="currentColor" {...s}><circle cx="6" cy="15" r="1.9" /><circle cx="11" cy="9" r="1.9" /><circle cx="15.5" cy="13.5" r="1.9" /><circle cx="19" cy="8" r="1.9" /></svg>;
    case "area": return <svg viewBox="0 0 24 24" fill="currentColor" {...s}><path d="M3 19 8.5 11l4 4 4.5-7 4 4v7z" /></svg>;
    case "donut": return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" {...s}><circle cx="12" cy="12" r="6.5" /></svg>;
  }
}
