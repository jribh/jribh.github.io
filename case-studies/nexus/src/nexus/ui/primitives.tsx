// Primitives (nexus_ui.md §2).
import type { ComponentChildren, JSX } from "preact";
import { forwardRef } from "preact/compat";
import { cva, type VariantProps } from "class-variance-authority";
import clsx from "clsx";
import { Calendar } from "./icons";
import type { Field } from "../data/fields";

export const button = cva(
  "inline-flex items-center justify-center whitespace-nowrap font-semibold select-none transition-colors disabled:opacity-40 disabled:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        ink: "bg-nx-ink text-nx-ink-fg hover:bg-nx-fg active:bg-nx-fg",
        outline: "border-[1.5px] border-nx-line-strong bg-nx-surface text-nx-fg hover:bg-nx-surface-2 active:bg-nx-surface-3",
        ghost: "text-nx-fg hover:bg-nx-surface-2 active:bg-nx-surface-3",
        subtle: "bg-nx-surface-2 text-nx-fg hover:bg-nx-surface-3 active:bg-nx-surface-3",
        link: "text-nx-fg hover:underline underline-offset-2",
      },
      size: {
        xs: "h-6 px-2 gap-1.5 text-[11px]",
        sm: "h-7 px-2.5 gap-1.5 text-[12px]",
        "sm-flush": "h-7 px-0 gap-1.5 text-[12px]",
        "sm-tight": "h-7 px-1.5 gap-0.5 text-[12px]",
        md: "h-8 px-3 gap-1.5 text-[13px]",
        icon: "size-7 gap-1.5",
        "icon-sm": "size-6 gap-1.5",
        "icon-xs": "size-5 gap-1.5",
      },
    },
    defaultVariants: { variant: "ghost", size: "sm" },
  },
);

type BtnProps = Omit<JSX.IntrinsicElements["button"], "size"> & VariantProps<typeof button> & { class?: string };
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant, size, class: c, ...rest }, ref) {
  return <button ref={ref} type="button" class={clsx(button({ variant, size }), c)} {...(rest as any)} />;
});

export function Checkbox({ checked, disabled, onToggle, label }: { checked: boolean; disabled?: boolean; onToggle?: () => void; label?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onToggle?.(); }}
      class={clsx("size-3 shrink-0 border-[1.5px] border-nx-line-strong transition-colors disabled:opacity-40", checked ? "bg-nx-ink" : "bg-transparent enabled:hover:bg-nx-surface-3")}
    />
  );
}

export function Switch({ on, disabled, onToggle, label }: { on: boolean; disabled?: boolean; onToggle?: () => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      class={clsx("relative h-4 w-7 shrink-0 border-[1.5px] border-nx-line-strong transition-colors disabled:opacity-40", on ? "bg-nx-ink" : "bg-transparent enabled:hover:bg-nx-surface-2")}
    >
      {/* Placed by its corner and moved with transform alone: Tailwind's translate utilities would add to it. */}
      <span
        class={clsx("absolute top-[2px] left-[2px] size-[9px] transition-[transform,background-color] duration-150", on ? "bg-nx-ink-fg" : "bg-nx-ink")}
        style={{ transform: `translateX(${on ? 12 : 0}px)` }}
      />
    </button>
  );
}

export const SectionLabel = ({ children, class: c }: { children: ComponentChildren; class?: string }) => (
  <span class={clsx("text-[11px] font-bold uppercase tracking-[0.1em] text-nx-fg", c)}>{children}</span>
);

export const Kbd = ({ children }: { children: ComponentChildren }) => (
  <kbd class="inline-flex h-5 min-w-5 items-center justify-center border-[1.5px] border-nx-line-strong bg-nx-surface px-1.5 font-[inherit] text-[11px] font-semibold">{children}</kbd>
);

/** Field glyph in a 24px box: abc / 123 / calendar / fₓ. */
export function Glyph({ field }: { field: Field }) {
  let g: ComponentChildren;
  if (field.kind === "date") g = <Calendar size={14} />;
  else if (field.kind === "expr") g = <Fx />;
  else g = <span class="text-[10px] font-bold leading-none tracking-[0.02em]">{field.kind === "number" ? "123" : "abc"}</span>;
  return <span class="flex w-6 shrink-0 items-center justify-center text-nx-fg">{g}</span>;
}
export const Fx = () => (
  <span class="font-serif text-[14px] font-semibold italic leading-none">
    f<sub class="align-baseline text-[0.62em]" style={{ verticalAlign: "-0.15em" }}>x</sub>
  </span>
);

/** Plain tabs (nexus_ui §2): only the active tab has content. */
export function Tab({ active, children, stacked, onClick }: { active?: boolean; children: ComponentChildren; stacked?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      class={clsx(
        "-mb-px border-b-[3px] text-nx-fg",
        active ? "border-nx-ink font-semibold" : "border-transparent font-medium hover:border-nx-line",
        stacked ? "flex flex-col items-center gap-0.5 pt-1 pb-1.5 text-[12px]" : "h-9 text-[14px]",
      )}
    >
      {children}
    </button>
  );
}
