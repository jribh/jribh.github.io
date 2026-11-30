import type { ComponentChildren } from "preact";
import { lnRange, R, sda, withStyle } from "../anim";
import { Chapter, DemoSlot, Drawing, Lines, P, TimelineDrawing } from "../parts";
import type { DrawingId } from "../../drawings/drawings.generated";

/** Before/after slider (layout.md §6, animations.md §5). The script drives --x. */
export function Slider(props: { before: string; after: string; aria: string; tagBefore: string; tagAfter: string; demoLabel: [string, string] }) {
  return (
    <div class="slider-wrap" {...sda("rv", R.rv)}>
      <div class="slider" data-slider aria-label={props.aria} role="group" style={{ "--x": "50%" }}>
        <div class="slider-pane slider-pane--before">
          <div class="demo"><DemoSlot name={props.before} label={props.demoLabel[0]} /></div>
        </div>
        <div class="slider-pane slider-pane--after">
          <div class="demo"><DemoSlot name={props.after} label={props.demoLabel[1]} /></div>
        </div>
        <span class="slider-tag slider-tag--before">{props.tagBefore}</span>
        <span class="slider-tag slider-tag--after">{props.tagAfter}</span>
        <div class="slider-handle" data-no-magnetic>
          <button class="slider-knob" type="button" aria-label={props.aria} role="slider" aria-valuemin={0} aria-valuemax={100} aria-valuenow={50}>
            ‹ ›
          </button>
        </div>
      </div>
      <div class="note">Drag to compare</div>
    </div>
  );
}

/** Principle / future card with a left rule (02, 17). Title lines start 4% later per column. */
export function PrincipleCard({ icon, title, body, col }: { icon: DrawingId; title: [string, string]; body: string; col: number }) {
  return (
    <div class="card-left" {...withStyle(sda("liney", R.liney), {})}>
      <div class="principle-icon"><Drawing id={icon} /></div>
      <h3 class="card-title">
        <Lines lines={title} start={col * 4} />
      </h3>
      <P cls="card-body">{body}</P>
    </div>
  );
}

export function Approach() {
  return (
    <Chapter
      sec="s02"
      label="02 Approach"
      kicker="02 · Approach"
      title={["How do you simplify", "a tool without losing", "its power?"]}
      intro={<P cls="lead">I led a complete redesign of Nexus to make it simple to start with, keep everything experienced users relied on, and make AI a natural way to work with data.</P>}
    >
      <Slider
        before="LayoutCompareBefore"
        after="LayoutCompareAfter"
        aria="Before and after"
        tagBefore="Before"
        tagAfter="After"
        demoLabel={["The old Nexus layout", "The redesigned Nexus layout"]}
      />
      <div class="cards">
        <PrincipleCard col={0} icon="A1" title={["Controls sit", "where they act."]} body="A filter's position, not its label, sets what it acts on." />
        <PrincipleCard col={1} icon="A2" title={["Controls appear", "when they're needed."]} body="Filters and chart settings show up only when a user needs them." />
        <PrincipleCard
          col={2}
          icon="A3"
          title={["AI is the", "first way in."]}
          body="Users type a request and get the dashboard they need. Or they ask ChatHub, the firm's AI chatbot, and get a live Nexus widget in the reply."
        />
      </div>
    </Chapter>
  );
}

const roles = [
  ["01", "Research", "Planned and led the user research, building on past feedback"],
  ["02", "Design", "Iterated on the design and wrote the requirements with the PM"],
  ["03", "Testing", "Tested the prototypes with app teams"],
  ["04", "Delivery", "Specified the details developers needed and worked with them through the build"],
];

export function Role() {
  return (
    <Chapter
      sec="s03"
      label="03 My role"
      kicker="03 · My role"
      title={["From research", "to delivery"]}
      intro={<P cls="lead">I led the project end to end, with the product manager, the Nexus development team and app teams across the firm.</P>}
    >
      <div class="roles">
        {roles.map(([n, t, d], i) => (
          <div class="role" key={n} {...sda("rv", `entry ${6 * i}% cover ${26 + 4 * i}%`)}>
            <span class="role-bar" {...sda("strike", `cover ${12 + 8 * i}% cover ${20 + 8 * i}%`, "--role")} />
            <span class="role-dot" {...sda("pop", `cover ${10 + 8 * i}% cover ${14 + 8 * i}%`, "--role")} />
            <div class="role-num">{n}</div>
            <h3 class="role-title">{t}</h3>
            <p class="card-body">{d}</p>
          </div>
        ))}
      </div>
    </Chapter>
  );
}

const archetypes: { icon: DrawingId; name: string; num: string; share: number; desc: string; stat: ComponentChildren }[] = [
  { icon: "R1", name: "The Reader", num: "~760", share: 76, desc: "Reads dashboards others built", stat: <><b>~79%</b> readers never touch a filter</> },
  { icon: "R2", name: "The Quick analyst", num: "~200", share: 20, desc: "Checks something fast in one widget", stat: <><b>70-80%</b> of work happens in a single widget</> },
  // The photo shows the whole Builder stat in bold red (the copy deck doesn't mark it).
  { icon: "R3", name: "The Builder", num: "~80", share: 8, desc: "Builds complex multi-page dashboards", stat: <b>Juggles filters across widgets, pages and dashboards</b> },
];

export function Archetypes() {
  return (
    <Chapter
      sec="s04"
      label="04 Research"
      kicker="04 · Research"
      title={["Who opens Nexus,", "and what for?"]}
      intro={
        <>
          {/* structure.md says red; the photo shows ink. Following the photo. */}
          <h3 class="jobs-h3" {...sda("ln", lnRange(0))}>3 different jobs.</h3>
          <P cls="lead">I defined 3 archetypes by what users come to do, not as user groups: the Reader of one dashboard is often the Builder of another.</P>
        </>
      }
    >
      <div>
        <div class="archetypes">
          {archetypes.map((a, i) => (
            <div class="arch card-left" key={a.name} {...sda(["rv", "liney"], [`entry ${8 * i}% cover ${26 + 6 * i}%`, "entry 0% cover 40%"])}>
              <Drawing id={a.icon} />
              <div class="arch-name">{a.name}</div>
              <div class="arch-num">
                <span class="anton">{a.num}</span>
                <span class="people">people</span>
              </div>
              <div class="share">
                <div {...withStyle(sda("strike", "entry 10% cover 35%"), { width: `${a.share}%` })} />
              </div>
              <p class="card-body">{a.desc}</p>
              <p class="card-body arch-stat">{a.stat}</p>
            </div>
          ))}
        </div>
        <p class="note center" style={{ marginTop: "28px" }}>[ Approx. numbers from usage logs. ]</p>
      </div>
      <div {...withStyle(sda("rv", R.rv), { width: "100%" })}>
        <TimelineDrawing id="R4" timeline="--dg2" class="dg2-wrap" />
      </div>
      <h3 class="same-screen">
        <Lines lines={["Yet all 3 opened Nexus", "to the same screen."]} />
      </h3>
    </Chapter>
  );
}

const funnel = [
  ["problem statements", 25],
  ["hypotheses", 16],
  ["interviews", 10],
  ["insights", 45],
  ["how-might-we statements", 19],
] as const;

export function Hypotheses() {
  return (
    <Chapter
      sec="s05"
      label="05 Research"
      kicker="05 · Research"
      title={["Hypotheses", "that could be", "proven wrong"]}
      intro={
        <P>
          I wrote problem statements for each archetype, backed by past feedback or usage data. My first hypotheses described solutions, which no interview could disprove, so I rewrote them as claims about users:
        </P>
      }
    >
      <div class="two hyp">
        <div class="hyp-col" {...sda("rv", "entry 0% cover 28%")}>
          <span class="hyp-tag" style={{ color: "var(--muted)" }}>Before</span>
          <p class="hyp-old">
            AI should preview its changes.
            <span class="strike-bar" {...sda("strike", "entry 40% cover 60%")} />
          </p>
        </div>
        <div class="hyp-col">
          <span class="hyp-tag" {...withStyle(sda("rv", "entry 20% cover 45%"), { color: "#B80F26" })}>After</span>
          <p class="hyp-new">
            <Lines lines={["Users trust AI less", "when it changes things", "they didn't ask for."]} start={10} />
          </p>
        </div>
      </div>
      <P center>
        I chose interviewees from the usage logs, across all 3 archetypes and 8 teams, and tailored each interview to how they used Nexus. Since anyone can be a Reader, I also asked everyone about the dashboards they read.
      </P>
      <div class="funnel" {...withStyle(sda("rv", "entry 5% cover 30%"), {})}>
        {funnel.map(([label, n], i) => (
          <div class="funnel-stage" key={label} {...sda("mvl", `cover ${10 + 5 * i}% cover ${20 + 5 * i}%`, "--fun")}>
            <div class="funnel-label">{label}</div>
            <div class="funnel-num">
              <span class="anton" data-count={n}>{n}</span>
              {i < 4 && <span class="funnel-arrow" {...sda("mvl", `cover ${16 + 5 * i}% cover ${24 + 5 * i}%`, "--fun")}>→</span>}
            </div>
          </div>
        ))}
      </div>
    </Chapter>
  );
}

const rcards = [
  {
    n: "01",
    title: "Filters",
    steps: [
      <>Consumers can't understand the <b>current state</b> (filters, sorting) so they misinterpret the view</>,
      <>Filters, including inherited ones, should be <b>anchored to the widget</b> they affect, not kept in a separate panel</>,
      <>Users couldn't see which filters a widget was using at a glance</>,
      <>How might we bring filters closer to the widget and show what's applied upfront?</>,
    ],
  },
  {
    n: "02",
    title: "Field values",
    steps: [
      <>Users struggle to <b>pick the field</b> that holds the value they want</>,
      <>Users think in <b>intents and expected values</b>, not chart types or technical field names</>,
      <>Users couldn't see the values inside a field without looking up its written description</>,
      <>How might we preview a field's values without making users plot them first?</>,
    ],
  },
  {
    n: "03",
    title: "Widget options",
    steps: [
      <>Analysis and formatting options are <b>hard to discover</b></>,
      <>These options should be <b>reachable from the widget</b>, where the need arises</>,
      <>Users expected to set up a widget right next to it, not in a separate panel</>,
      <>How might we bring configuration closer to the widget?</>,
    ],
  },
];
const stepLabels = ["Problem", "Hypothesis", "Interview insight", "Opportunity"];

export function ResearchStrip() {
  return (
    <section class="strip" data-screen-label="06 Research" data-sec="s06" data-strip="research" style={{ height: "300vh" }}>
      <div class="strip-stage">
        <div class="strip-track research-track">
          <div class="strip-intro">
            <div class="kicker">06 · Research</div>
            <h2 class="strip-title">
              <span>How did a</span>
              <span>problem</span>
              <span>become a</span>
              <span>design?</span>
            </h2>
            <p class="body">Of the 25 problem statements, these 3 shaped the redesign most.</p>
            <p class="note">[ Condensed from the research plan and interview notes. ]</p>
            <div class="keep">Keep scrolling →</div>
          </div>
          {rcards.map((c) => (
            <article class="rcard" key={c.n} data-ap>
              <div class="rcard-left">
                <div class="rcard-num ap" data-ax>{c.n}</div>
                <h3 class="rcard-title ap">{c.title}</h3>
              </div>
              <div class="chain">
                {c.steps.map((s, i) => (
                  <div class="step ap" key={i}>
                    <span class="node" />
                    <div class="step-label">{stepLabels[i]}</div>
                    <span />
                    <p class={i === 3 ? "step-opp" : "step-text"}>{s}</p>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function AfterStrip() {
  return (
    <section class="after-strip" data-sec="s06">
      <div class="ch-wrap">
        <P center>Filters and widget options both pointed to the same fix, so it became my first priority:</P>
      </div>
    </section>
  );
}

/** 06 Pivot. Box geometry is driven by --qd/--qc/--qf/--qw (see effects/dock.ts). */
export function DockPivot() {
  return (
    <section class="dock" data-screen-label="06 Pivot" data-sec="s06" data-pivot="dock">
      <div class="dock-stage">
        <h3 class="dock-title">
          <span>Bring configuration</span>
          <span>and filters closer</span>
          <span>to the widget.</span>
        </h3>
        <div class="dock-draw" aria-hidden="true">
          <div class="dock-box" data-box="widget">
            <em>Widget</em>
            <div class="dock-bars">
              {[0.32, 0.58, 0.42, 0.74, 0.5, 0.86, 0.64, 0.8].map((h, i) => (
                <span key={i} style={{ height: `${h * 100}%` }} />
              ))}
            </div>
          </div>
          <div class="dock-box" data-box="data"><em>Data</em></div>
          <div class="dock-box" data-box="configure"><em><span class="dock-long">Configure</span><span class="dock-short">Config</span></em></div>
          <div class="dock-box" data-box="filters"><em>Filters</em></div>
        </div>
        <div class="dock-caption">
          <span data-cap="before">Before · 3 panels, then the chart</span>
          <span data-cap="after" style={{ opacity: 0 }}>After · Data, settings and filters on the widget</span>
        </div>
      </div>
    </section>
  );
}

export function AfterDock() {
  return (
    <section class="after-dock" data-sec="s06">
      <div class="ch-wrap">
        <P center>They were 2 of the 3 panels everyone saw first, so the rest of the redesign would sit inside the structure they set.</P>
        <P cls="lead" center>
          So what does a dashboard look like when every control sits next to what it changes? I iterated on and prototyped the main flows. The redesign came down to 6 moves:
        </P>
      </div>
    </section>
  );
}
