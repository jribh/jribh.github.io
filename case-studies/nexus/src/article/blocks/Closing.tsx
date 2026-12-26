import { R, sda } from "../anim";
import { Chapter, Corners, DemoSlot, Drawing, Lines, P } from "../parts";
import { PrincipleCard, Slider } from "./Research";

const quotes: { lines: string[]; team: string }[] = [
  { lines: ["Config and filters were", "“too far away from", "each other.”"], team: "Credit" },
  { lines: ["Need “a single place to", "configure everything", "for the chart”"], team: "Commodities" },
  {
    lines: ["“Maybe the config panel", "could act as ‘chart", "control panel’ where we", "could repeat the filters", "for the chart.”"],
    team: "Bonds",
  },
];

export const PRESENT_TABS = [
  ["readonly", "Read-only", "Presenting with filters shown read-only"],
  ["hidden", "Hidden", "Presenting with filters hidden"],
  ["editable", "Editable", "Presenting with filters still editable"],
] as const;

export function Testing() {
  return (
    <Chapter
      sec="s14"
      label="14 Testing"
      kicker="14 · Testing"
      title={["Feedback that", "changed the design"]}
      intro={
        <>
          <P>I tested clickable prototypes with teams like Credit, Bonds, Equities and Commodities. In groups of 3-5, participants drove them after a short presentation.</P>
          <P>The Equities team "liked the new filter paradigm." But 3 teams pointed at the same gap:</P>
        </>
      }
    >
      <div class="quotes">
        {quotes.map((q, col) => (
          <blockquote class="qcard" key={q.team} {...sda("liney", R.liney)}>
            <p>
              <Lines lines={q.lines} start={col * 4} />
            </p>
            <cite class="note" style={{ fontStyle: "normal" }}>{q.team}</cite>
          </blockquote>
        ))}
      </div>
      <P cls="lead" center>So filters joined the configuration panel, now called Chart settings.</P>
      <Slider
        before="SettingsCompareBefore"
        after="SettingsCompareAfter"
        aria="Before and after testing"
        tagBefore="Before testing"
        tagAfter="After testing"
        demoLabel={["The Configure panel before testing, without filters", "Chart settings after testing, with the chart's filters"]}
      />
      <P center>
        Builders use presentation mode to show a dashboard to others. I suggested replacing it with views shared as read-only or editable, but the Commodities team said presenting "helps quickly remove the panels out of the way." So the mode stayed, with 3 ways to show filters:
      </P>
      <div class="tabs" data-tabs {...sda("rv", R.rv)}>
        <div class="tab-row" role="tablist">
          {PRESENT_TABS.map(([id, label], i) => (
            <button key={id} type="button" role="tab" aria-selected={i === 0 ? "true" : "false"} data-tab={i}>
              {label}
            </button>
          ))}
        </div>
        <div class="tab-frame">
          <Corners />
          {PRESENT_TABS.map(([id, , aria], i) => (
            <div key={id} class={i === 0 ? "tab-pane is-on" : "tab-pane"} role="tabpanel" data-pane={i}>
              <div class="demo-frame-inset" />
              <DemoSlot name={`Present-${id}`} label={aria} />
            </div>
          ))}
        </div>
      </div>
      <P center>After the revisions, the team that first flagged the problem wrote back:</P>
      <blockquote class="closing">
        <p>
          <span>“The new layout looks much cleaner</span>
          <span>and more polished.”</span>
        </p>
        <cite class="kicker" style={{ fontStyle: "normal", color: "var(--muted)" }}>Credit's app team, 2026</cite>
      </blockquote>
    </Chapter>
  );
}

export function Handover() {
  return (
    <Chapter
      sec="s15"
      label="15 Handover"
      kicker="15 · Handover"
      title={["Every detail,", "specified"]}
      intro={
        <P>
          I rebuilt every mock on the firm's new design system and specified how each feature behaves, down to filter chips and keyboard shortcuts. Developers got prototypes for the main flows and specs for the rest.
        </P>
      }
    >
      <div class="two handover">
        <figure {...sda("rv", "entry 0% cover 28%")}>
          <div class="framed framed--43">
            <Corners />
            <DemoSlot name="ChipSpecView" label="Filter chip spec: how chips fold as space runs out" />
          </div>
          <figcaption>Filter chips</figcaption>
        </figure>
        <figure {...sda("rv", "entry 10% cover 36%")}>
          <div class="framed framed--43">
            <Corners />
            <DemoSlot name="ShortcutsView" label="The keyboard shortcuts dialog" />
          </div>
          <figcaption>Keyboard shortcuts</figcaption>
        </figure>
      </div>
    </Chapter>
  );
}

const IMP = "--imp";

export function Impact() {
  return (
    <Chapter
      sec="s16"
      label="16 Impact"
      kicker="16 · Impact"
      title={["What changed", "after release"]}
      intro={<P>In the first 3 months after release, more app teams brought Nexus into their tools, and their users filtered and asked AI more often.</P>}
    >
      <div class="impact" {...sda("rv", "entry 5% cover 30%")}>
        <div class="impact-col">
          <div class="impact-num">
            +<span data-count="6">6</span>
          </div>
          <div class="impact-label">app teams adopted Nexus</div>
          <div class="picto" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <span key={i} class="pbox pbox--top" {...sda("pop", `cover ${16 + 2.5 * i}% cover ${21 + 2.5 * i}%`, IMP)} />
            ))}
          </div>
        </div>
        <div class="impact-col">
          <div class="impact-num">
            <span data-count="3">3</span>×
          </div>
          <div class="impact-label">as many users filtering</div>
          <div class="picto picto--mid" aria-hidden="true">
            <span class="pbox pbox--small" />
            <span class="parrow">→</span>
            <span class="pbar" {...sda("growy", "cover 18% cover 36%", IMP)} />
          </div>
        </div>
        <div class="impact-col">
          <div class="impact-num">1 in 3</div>
          <div class="impact-label">new charts start from a typed request</div>
          <div class="picto" aria-hidden="true">
            <span class="pbox pbox--solid" {...sda("pop", "cover 18% cover 23%", IMP)} />
            <span class="pbox" {...sda("pop", "cover 21% cover 26%", IMP)} />
            <span class="pbox" {...sda("pop", "cover 24% cover 29%", IMP)} />
          </div>
        </div>
      </div>
      <P center>
        6 more app teams now embed Nexus in their own tools. Filtering tripled once filters moved next to the charts, and a third of new charts start from a request typed in Nexus or in ChatHub.
      </P>
    </Chapter>
  );
}

export function Future() {
  return (
    <Chapter
      sec="s17"
      label="17 Future scope"
      kicker="17 · Future scope"
      title={["What comes next"]}
      intro={<P>This phase rebuilt Nexus's structure. The next one builds on it:</P>}
    >
      <div class="cards">
        <PrincipleCard col={0} icon="F1" title={["Templates and", "reusable charts"]} body="Start from a proven pattern, reuse charts across pages and keep standard filter sets." />
        <PrincipleCard col={1} icon="F2" title={["Expression", "manager"]} body="Write, preview and organize expressions in one place, and see what each one depends on." />
        <PrincipleCard col={2} icon="F3" title={["Deeper AI", "integration"]} body="Bring more of Nexus's features into the chart inside an AI reply, so users rarely need to open Nexus itself." />
      </div>
    </Chapter>
  );
}

const learnings = [
  ["01", "Don't be afraid to step back and restructure.", "We patched complaints one by one for over a year before stepping back to rethink the whole layout. I'd take that step sooner."],
  ["02", "Archetypes, not user groups.", "The same person reads one dashboard and builds another, so I designed for what users come to do, not for teams."],
  ["03", "Organize around how users think, not how the system is built.", "Nexus grouped controls by type, but users wanted everything about one chart, filters included, in one place."],
  ["04", "The people who use a feature know what it's for.", "One sentence from a team that relies on presentation mode changed my proposal."],
];

export function Learnings() {
  return (
    <section class="strip" data-screen-label="18 Learnings" data-sec="s18" data-strip="learnings" style={{ height: "500vh" }}>
      <div class="strip-stage learn-stage">
        <div class="strip-track">
          <div class="panel learn-intro">
            <div class="kicker">18 · Learnings</div>
            <h2 class="learn-title">
              <span>Looking</span>
              <span>back</span>
            </h2>
            <div class="learn-row">
              <p class="lead">A few lessons I'm taking forward:</p>
              <div class="keep">Keep scrolling →</div>
            </div>
          </div>
          {learnings.map(([n, h, p]) => (
            <div class="panel" key={n}>
              <article class="learning" data-ap>
                <div class="learn-num ap" data-ax>{n}</div>
                <div class="learn-text ap">
                  <h3 class="learn-h3">{h}</h3>
                  <p class="body">{p}</p>
                </div>
              </article>
            </div>
          ))}
          <div class="panel end" data-screen-label="19 End">
            <Drawing id="L2" />
            <h2 class="end-title">
              <span>Thanks for</span>
              <span>reading.</span>
            </h2>
            <div class="end-foot">
              <div class="divider" aria-hidden="true">
                <span class="plus">+</span>
                <span class="rule" />
                <span class="plus">+</span>
              </div>
              <p class="note">[ Product and team names are proprietary and have been changed or redacted. ]</p>
              {/* Portfolio addition: the way on to the next project, as on every project page. */}
              <a class="pj-next" href="../project-details-axis.html" target="_top" data-next="axis">
                Next project <span aria-hidden="true">→</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
