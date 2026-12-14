// Hand-drawn SVG charts sized to their box (nexus_ui.md §11).
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import clsx from "clsx";
import { FIELD } from "../data/fields";
import type { Result } from "../data/query";
import type { Widget } from "../data/model";
import { useRoot, boxIn } from "../ui/popover";
import { CANVAS, DASH, fillOf, fmtT, fmtV, GRID, INK, niceTicks, outlined, plotted, textWidth, tickCount, TINT, type Plotted } from "./core";

let hatchSeq = 0;

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const set = () => setSize({ w: el.offsetWidth, h: el.offsetHeight });
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    document.fonts?.ready.then(set);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function Message({ children }: { children: ComponentChildren }) {
  return <div class="flex h-full items-center justify-center px-4 text-center text-[12px] text-nx-fg-3">{children}</div>;
}

export function Chart({ widget, result }: { widget: Widget; result: Result }) {
  if (!widget.rows.length && widget.chart !== "table") return <Message>Add a field to Rows to draw this chart.</Message>;
  if (!widget.values.length) return <Message>Add a value to draw this chart.</Message>;
  if (result.empty) return <Message>No data matches these filters.</Message>;
  const series = plotted(result, widget.chart, widget.split);
  if (widget.chart === "table") return <Table widget={widget} result={result} />;
  return (
    <div class="flex h-full min-h-0 flex-col">
      <div class="relative min-h-0 flex-1">
        {widget.chart === "line" || widget.chart === "area" || widget.chart === "dot" ? (
          <LineChart widget={widget} result={result} series={series} />
        ) : (
          <BarLike widget={widget} result={result} series={series} />
        )}
      </div>
      {series.length > 1 && <Legend series={series} />}
    </div>
  );
}

function Swatch({ p }: { p: Plotted }) {
  const bg = p.style === 0 ? INK : p.style === 1 ? TINT : p.style === 2 ? "repeating-linear-gradient(45deg, #d8132a 0 1.5px, #ece6db 1.5px 4px)" : CANVAS;
  return <span class="inline-block size-3 shrink-0" style={{ background: bg, boxShadow: outlined(p.style) ? "inset 0 0 0 1.5px #d8132a" : undefined }} />;
}

function Legend({ series }: { series: Plotted[] }) {
  return (
    <div class="flex flex-wrap gap-x-6 gap-y-1 px-1 pt-2">
      {series.map((p) => (
        <span key={p.label} class="flex items-center gap-1.5 text-[12px] text-nx-fg">
          <Swatch p={p} />
          {p.label}
        </span>
      ))}
    </div>
  );
}

function Hatch({ id }: { id: string }) {
  return (
    <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="5" height="5" fill={CANVAS} />
      <line x1="0" y1="0" x2="0" y2="5" stroke={INK} stroke-width="1.6" />
    </pattern>
  );
}

/** Rect for one bar: outlined styles inset by .75 with a 1.5 stroke. */
function Bar({ x, y, w, h, p, hatch }: { x: number; y: number; w: number; h: number; p: Plotted; hatch: string }) {
  w = Math.max(w, 0.5);
  h = Math.max(h, 0.5);
  if (!outlined(p.style)) return <rect x={x} y={y} width={w} height={h} fill={INK} />;
  return <rect x={x + 0.75} y={y + 0.75} width={Math.max(w - 1.5, 0.5)} height={Math.max(h - 1.5, 0.5)} fill={fillOf(p.style, hatch)} stroke={INK} stroke-width="1.5" />;
}

function useHover() {
  const { root, live } = useRoot();
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  return { live, hover, setHover, root };
}

function Tooltip({ title, rows, x, y, width }: { title: string; rows: { p: Plotted; v: number | null }[]; x: number; y: number; width: number }) {
  const left = x > width - 180 ? x - 12 - 200 : x + 12;
  return (
    <div class="pointer-events-none absolute z-10 min-w-[120px] max-w-[230px] border-[1.5px] border-nx-ink bg-nx-surface px-2.5 py-2 shadow-nx-pop" style={{ left, top: Math.max(4, y) }}>
      <div class="mb-1 text-[11px] font-semibold">{title}</div>
      {rows.map(({ p, v }) => (
        <div key={p.label} class="flex items-center gap-1.5">
          <span class="inline-block size-2.5 shrink-0" style={{ background: p.style === 0 ? INK : p.style === 1 ? TINT : CANVAS, boxShadow: outlined(p.style) ? "inset 0 0 0 1.5px #d8132a" : undefined }} />
          <span class="text-[12px] font-bold">{fmtV(p, v)}</span>
          <span class="truncate text-[11px]">{p.label}</span>
        </div>
      ))}
    </div>
  );
}

// ---------- Columns / horizontal bars ----------
function BarLike({ widget, result, series }: { widget: Widget; result: Result; series: Plotted[] }) {
  const [ref, { w: W, h: H }] = useSize();
  const hatch = useMemo(() => `nxh${++hatchSeq}`, []);
  const { live, hover, setHover } = useHover();
  const cats = result.categories;
  const n = series.length;
  const columns = FIELD[widget.rows[0]]?.kind === "date" || cats.length <= 6;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const lo = Math.min(0, ...all), hi = Math.max(0, ...all);
  const mean = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0;
  let body: ComponentChildren = null;

  if (W > 0 && H > 0 && columns) {
    const pad = { t: 6, r: 4, b: 26, l: 4 };
    const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
    const ticks = niceTicks(lo, hi, tickCount(H - 40, 52));
    const d0 = ticks[0], d1 = ticks[ticks.length - 1];
    const y = (v: number) => pad.t + ih - ((v - d0) / (d1 - d0 || 1)) * ih;
    const band = iw / Math.max(1, cats.length);
    const bw = Math.max(2, Math.min(30, (band * 0.72 - (n - 1) * 5) / n));
    const group = n * bw + (n - 1) * 5;
    const k = Math.ceil(cats.length / Math.max(1, Math.floor(iw / 44)));
    body = (
      <svg width={W} height={H} class="block overflow-visible">
        <defs><Hatch id={hatch} /></defs>
        {hover && <rect x={pad.l + hover.i * band} y={pad.t} width={band} height={ih} fill="#ead2ca" />}
        {ticks.filter((t) => t !== 0).map((t) => <line key={t} x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={GRID} stroke-width="1" />)}
        {cats.map((c, i) => {
          const x0 = pad.l + i * band + (band - group) / 2;
          return series.map((p, j) => {
            const v = p.values[i];
            if (v === null) return null;
            const top = y(Math.max(0, v)), bot = y(Math.min(0, v));
            return <Bar key={`${i}-${j}`} x={x0 + j * (bw + 5)} y={top} w={bw} h={bot - top} p={p} hatch={hatch} />;
          });
        })}
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke={INK} stroke-width="1.5" />
        {widget.avgLine && (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={y(mean)} y2={y(mean)} stroke={INK} stroke-width="1" stroke-dasharray="4 3" />
            <text x={W - pad.r} y={y(mean) - 4} text-anchor="end" font-size="10.5" font-weight="600" fill={INK}>Avg {fmtV(series[0], mean)}</text>
          </g>
        )}
        {cats.map((c, i) => (i % k === 0 ? <text key={c.key} x={pad.l + i * band + band / 2} y={H - 8} text-anchor="middle" font-size="11.5" fill="#b80f26">{c.label}</text> : null))}
        {live && (
          <rect x={pad.l} y={pad.t} width={iw} height={ih} fill="transparent"
            onPointerMove={(e) => { const r = (e.currentTarget as SVGRectElement).getBoundingClientRect(); const k2 = r.width / iw; const px = (e.clientX - r.left) / k2; setHover({ i: Math.min(cats.length - 1, Math.floor(px / band)), x: px + pad.l, y: (e.clientY - r.top) / k2 }); }}
            onPointerLeave={() => setHover(null)} />
        )}
      </svg>
    );
  } else if (W > 0 && H > 0) {
    const labelW = Math.min(W * 0.36, Math.max(36, ...cats.map((c) => textWidth(c.label, 11.5))) + 14);
    const showVals = n === 1 && cats.length <= 12;
    const valW = showVals ? Math.max(...series[0].values.map((v) => textWidth(fmtV(series[0], v), 11))) + 12 : 14;
    const pad = { t: 4, r: valW, b: 6, l: labelW };
    const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
    const ticks = niceTicks(lo, hi, tickCount(iw, 72));
    const d0 = ticks[0], d1 = ticks[ticks.length - 1];
    const x = (v: number) => pad.l + ((v - d0) / (d1 - d0 || 1)) * iw;
    const band = ih / Math.max(1, cats.length);
    const bw = Math.max(2, Math.min(30, (band * 0.72 - (n - 1) * 5) / n));
    const group = n * bw + (n - 1) * 5;
    const trunc = (s: string) => {
      const max = labelW - 12;
      if (textWidth(s, 11.5) <= max) return s;
      let t = s;
      while (t.length > 1 && textWidth(t + "…", 11.5) > max) t = t.slice(0, -1);
      return t + "…";
    };
    body = (
      <svg width={W} height={H} class="block overflow-visible">
        <defs><Hatch id={hatch} /></defs>
        {ticks.filter((t) => t !== 0).map((t) => <line key={t} y1={pad.t} y2={H - pad.b} x1={x(t)} x2={x(t)} stroke={GRID} stroke-width="1" />)}
        {cats.map((c, i) => {
          const y0 = pad.t + i * band + (band - group) / 2;
          return (
            <g key={c.key}>
              <text x={labelW - 6} y={pad.t + i * band + band / 2 + 4} text-anchor="end" font-size="11.5" fill="#b80f26">{trunc(c.label)}</text>
              {series.map((p, j) => {
                const v = p.values[i];
                if (v === null) return null;
                const l = x(Math.min(0, v)), r = x(Math.max(0, v));
                return (
                  <g key={j}>
                    <Bar x={l} y={y0 + j * (bw + 5)} w={r - l} h={bw} p={p} hatch={hatch} />
                    {showVals && <text x={r + 6} y={y0 + bw / 2 + 4} font-size="11" fill="#b80f26">{fmtV(p, v)}</text>}
                  </g>
                );
              })}
            </g>
          );
        })}
        <line y1={pad.t} y2={H - pad.b} x1={x(0)} x2={x(0)} stroke={INK} stroke-width="1.5" />
        {widget.avgLine && (
          <g>
            <line y1={pad.t} y2={H - pad.b} x1={x(mean)} x2={x(mean)} stroke={INK} stroke-width="1" stroke-dasharray="4 3" />
            <text x={x(mean) + 4} y={pad.t + 10} font-size="10.5" font-weight="600" fill={INK}>Avg {fmtV(series[0], mean)}</text>
          </g>
        )}
      </svg>
    );
  }
  return (
    <div ref={ref} class="absolute inset-0">
      {body}
      {hover && <Tooltip title={cats[hover.i].label} rows={series.map((p) => ({ p, v: p.values[hover.i] }))} x={hover.x} y={hover.y} width={W} />}
    </div>
  );
}

// ---------- Line / area / dots ----------
function LineChart({ widget, result, series }: { widget: Widget; result: Result; series: Plotted[] }) {
  const [ref, { w: W, h: H }] = useSize();
  const hatch = useMemo(() => `nxh${++hatchSeq}`, []);
  const { live, hover, setHover } = useHover();
  const cats = result.categories;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const area = widget.chart === "area";
  const lo0 = area || all.every((v) => v >= 0) ? 0 : Math.min(...all);
  const ticks = niceTicks(lo0, Math.max(...all, lo0), tickCount(H - 40, 48));
  const d0 = ticks[0], d1 = ticks[ticks.length - 1];
  const tickW = Math.max(...ticks.map((t) => textWidth(fmtT(series[0], t), 10.5)));
  const pad = { t: 10, r: 14, b: 26, l: tickW + 10 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const y = (v: number) => pad.t + ih - ((v - d0) / (d1 - d0 || 1)) * ih;
  const xAt = (i: number) => (cats.length === 1 ? pad.l + iw / 2 : pad.l + (i / (cats.length - 1)) * iw);
  const base = d0 <= 0 && d1 >= 0 ? 0 : d0;
  const k = Math.ceil(cats.length / Math.max(1, Math.floor(iw / 56)));
  const mean = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0;

  const segs = (vals: (number | null)[]) => {
    const out: [number, number][][] = [];
    let cur: [number, number][] = [];
    vals.forEach((v, i) => {
      if (v === null) { if (cur.length) out.push(cur); cur = []; } else cur.push([xAt(i), y(v)]);
    });
    if (cur.length) out.push(cur);
    return out;
  };
  const path = (pts: [number, number][]) => pts.map(([px, py], i) => `${i ? "L" : "M"}${px},${py}`).join("");

  return (
    <div ref={ref} class="absolute inset-0">
      {W > 0 && H > 0 && (
        <svg width={W} height={H} class="block overflow-visible">
          <defs><Hatch id={hatch} /></defs>
          {ticks.map((t) => (
            <g key={t}>
              {t !== 0 && <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={GRID} stroke-width="1" />}
              <text x={pad.l - 6} y={y(t) + 3.5} text-anchor="end" font-size="10.5" fill="#b80f26">{fmtT(series[0], t)}</text>
            </g>
          ))}
          <line x1={pad.l} x2={W - pad.r} y1={y(base)} y2={y(base)} stroke={INK} stroke-width="1.5" />
          {series.map((p, j) => (
            <g key={p.label} opacity={area && series.length > 1 ? 0.75 : 1}>
              {area && segs(p.values).map((s, si) => (
                <path key={si} d={`${path(s)}L${s[s.length - 1][0]},${y(base)}L${s[0][0]},${y(base)}Z`} fill={p.style === 0 ? TINT : fillOf(p.style, hatch)} />
              ))}
              {widget.chart !== "dot" && segs(p.values).map((s, si) => (
                <path key={`l${si}`} d={path(s)} fill="none" stroke={INK} stroke-width="2" stroke-dasharray={DASH[p.style] || undefined} stroke-linejoin="round" stroke-linecap="round" />
              ))}
              {widget.chart === "dot" && p.values.map((v, i) => v === null ? null : (
                <circle key={i} cx={xAt(i)} cy={y(v)} r="4.5" fill={fillOf(p.style, hatch)} stroke={INK} stroke-width="1.5" />
              ))}
              {widget.chart !== "dot" && (() => {
                const last = p.values.length - 1;
                const v = p.values[last];
                return v === null || v === undefined ? null : <circle cx={xAt(last)} cy={y(v)} r="4" fill={INK} stroke={CANVAS} stroke-width="2" />;
              })()}
            </g>
          ))}
          {widget.avgLine && (
            <g>
              <line x1={pad.l} x2={W - pad.r} y1={y(mean)} y2={y(mean)} stroke={INK} stroke-width="1" stroke-dasharray="4 3" />
              <text x={W - pad.r} y={y(mean) - 4} text-anchor="end" font-size="10.5" font-weight="600" fill={INK}>Avg {fmtV(series[0], mean)}</text>
            </g>
          )}
          {cats.map((c, i) => (i % k === 0 ? <text key={c.key} x={xAt(i)} y={H - 8} text-anchor="middle" font-size="11" fill="#b80f26">{c.label}</text> : null))}
          {hover && (
            <g>
              <line x1={xAt(hover.i)} x2={xAt(hover.i)} y1={pad.t} y2={pad.t + ih} stroke="#e3878b" stroke-width="1" />
              {series.map((p) => p.values[hover.i] === null ? null : <circle key={p.label} cx={xAt(hover.i)} cy={y(p.values[hover.i]!)} r="4.5" fill={INK} stroke={CANVAS} stroke-width="2" />)}
            </g>
          )}
          {live && (
            <rect x={pad.l} y={pad.t} width={iw} height={ih} fill="transparent"
              onPointerMove={(e) => { const r = (e.currentTarget as SVGRectElement).getBoundingClientRect(); const k2 = r.width / iw; const px = (e.clientX - r.left) / k2; const i = cats.length === 1 ? 0 : Math.round((px / iw) * (cats.length - 1)); setHover({ i, x: px + pad.l, y: (e.clientY - r.top) / k2 }); }}
              onPointerLeave={() => setHover(null)} />
          )}
        </svg>
      )}
      {hover && <Tooltip title={cats[hover.i].label} rows={series.map((p) => ({ p, v: p.values[hover.i] }))} x={hover.x} y={hover.y} width={W} />}
    </div>
  );
}

// ---------- Table ----------
function Table({ widget, result }: { widget: Widget; result: Result }) {
  const dims = [...widget.rows];
  return (
    <div class="nx-scroll h-full overflow-auto text-[13px]">
      <table class="w-full">
        <thead class="sticky top-0 bg-nx-surface">
          <tr class="h-8 text-[12px] font-bold" style={{ boxShadow: "inset 0 -1.5px 0 #d8132a" }}>
            {dims.map((d) => <th key={d} class="px-2 text-left font-bold">{FIELD[d].name}</th>)}
            {result.series.map((s) => <th key={s.key} class="px-2 text-right font-bold">{s.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {result.categories.map((c, i) => (
            <tr key={c.key} class="h-8 border-b border-nx-grid transition-colors hover:bg-nx-surface-2">
              {c.parts.map((p, j) => <td key={j} class="max-w-[160px] truncate px-2">{p}</td>)}
              {result.series.map((s) => <td key={s.key} class="nx-num px-2 text-right">{fmtV({ unit: s.unit, agg: s.value.agg } as Plotted, s.values[i])}</td>)}
            </tr>
          ))}
        </tbody>
        {widget.totalRow && (
          <tfoot class="sticky bottom-0 bg-nx-surface font-bold">
            <tr class="h-8" style={{ boxShadow: "inset 0 1.5px 0 #d8132a" }}>
              {dims.map((d, j) => <td key={d} class="px-2">{j === 0 ? "Total" : ""}</td>)}
              {result.series.map((s, j) => <td key={s.key} class="nx-num px-2 text-right">{fmtV({ unit: s.unit, agg: s.value.agg } as Plotted, result.total[j])}</td>)}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export { boxIn, clsx };
