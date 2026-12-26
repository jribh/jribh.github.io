import type { ComponentChildren, CSSProperties } from "preact";
import { DRAWINGS, type DrawingId } from "../drawings/drawings.generated";
import { lnRange, R, sda } from "./anim";

/** Title lines: each line its own block span, `ln` staggered 3% (animations.md §4). */
export function Lines({ lines, start = 0 }: { lines: ComponentChildren[]; start?: number }) {
  return (
    <>
      {lines.map((l, i) => (
        <span key={i} class="line" {...sda("ln", lnRange(i, start))}>
          {l}
        </span>
      ))}
    </>
  );
}

/** `+ — +` chapter header row. */
export function HeaderRow() {
  return (
    <div class="header-row" aria-hidden="true">
      <span class="plus" {...sda("spin", R.spin)}>+</span>
      <span class="rule" {...sda("strike", R.strike)} />
      <span class="plus" {...sda("spin", R.spin)}>+</span>
    </div>
  );
}

/** Kicker + h2 + lead, the centred title group of the chapter template. */
export function TitleGroup(props: {
  kicker: string;
  title: ComponentChildren[];
  xl?: boolean;
  children?: ComponentChildren;
}) {
  return (
    <div class="title-group">
      <div class="kicker" {...sda("rv", R.rv)}>{props.kicker}</div>
      <h2 class={props.xl ? "h2 h2--xl" : "h2"}>
        <Lines lines={props.title} />
      </h2>
      {props.children}
    </div>
  );
}

/** Chapter template (01-05, 14-17). */
export function Chapter(props: {
  sec: string;
  label?: string;
  kicker: string;
  title: ComponentChildren[];
  xl?: boolean;
  intro?: ComponentChildren;
  containerClass?: string;
  children?: ComponentChildren;
}) {
  return (
    <section class="chapter" data-sec={props.sec} data-screen-label={props.label}>
      <div class={`ch-wrap ${props.containerClass ?? ""}`}>
        <HeaderRow />
        <TitleGroup kicker={props.kicker} title={props.title} xl={props.xl}>
          {props.intro}
        </TitleGroup>
        {props.children}
      </div>
    </section>
  );
}

export function P({ children, cls = "body", center }: { children: ComponentChildren; cls?: string; center?: boolean }) {
  const a = sda("rv", R.rv);
  return (
    <p class={`${cls}${center ? " center" : ""}`} {...a} style={{ ...a.style, ...(center ? { marginInline: "auto" } : {}) }}>
      {children}
    </p>
  );
}

/** The outline each picture has until it is built (styles/skeletons); the others have the wide chart's. */
const SKELETONS: Record<string, string> = {
  HeroDemo: "app",
  SettingsCompareBefore: "app",
  SettingsCompareAfter: "app",
  OldLayoutDemo: "before",
  LayoutCompareBefore: "before",
  SceneChatHub: "chat",
  ChipSpecView: "sheet",
  ShortcutsView: "sheet",
};

/** Placeholder host for a Nexus picture; the stage mounts into it on the client (demo.md §3). */
export function DemoSlot({ name, label, role = "img" }: { name: string; label: string; role?: string }) {
  return <div class="demo-slot" data-demo={name} data-skeleton={SKELETONS[name] ?? "wide"} role={role as "img"} aria-label={label} />;
}

/** Four `+` corner marks on a framed visual (layout.md §6). */
export function Corners({ paperTop }: { paperTop?: boolean }) {
  const top = paperTop ? "corner corner--paper" : "corner";
  return (
    <>
      <span class={`${top} corner--tl`} aria-hidden="true">+</span>
      <span class={`${top} corner--tr`} aria-hidden="true">+</span>
      <span class="corner corner--bl" aria-hidden="true">+</span>
      <span class="corner corner--br" aria-hidden="true">+</span>
    </>
  );
}

/** A drawing from part 6, inserted verbatim. */
export function Drawing({ id, class: cls, style }: { id: DrawingId; class?: string; style?: CSSProperties }) {
  return <div class={cls} style={{ display: "contents", ...style }} dangerouslySetInnerHTML={{ __html: DRAWINGS[id] }} />;
}

/** Wrapper that declares a named view timeline for a drawing. */
export function TimelineDrawing({ id, timeline, class: cls, extra }: { id: DrawingId; timeline: string; class?: string; extra?: object }) {
  return (
    <div class={cls} style={{ viewTimeline: timeline } as CSSProperties} {...extra} dangerouslySetInnerHTML={{ __html: DRAWINGS[id] }} />
  );
}

/** A word that flashes red on a shared timeline. */
export function Flash({ children, timeline, range }: { children: ComponentChildren; timeline: string; range: string }) {
  return <span {...sda("flash", range, timeline)}>{children}</span>;
}
