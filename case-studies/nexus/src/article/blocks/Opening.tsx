import { onLoad, R, sda, withStyle } from "../anim";
import { Corners, DemoSlot, Drawing, Flash, HeaderRow, Lines, P, TimelineDrawing } from "../parts";

export function Hero() {
  return (
    <header class="hero" data-screen-label="00 Hero" data-sec="s00">
      <div class="hero-band" aria-hidden="true" />
      <div class="hero-inner">
        <div {...onLoad("fadein .9s ease both")}>
          <Drawing id="L1" />
        </div>
        <div class="kicker" {...onLoad("fadein .9s ease both")}>Case study · Nexus</div>
        <h1 class="hero-title">
          <span>Complete revamp of</span>
          <span>an enterprise data</span>
          <span>visualization tool</span>
          <span>for a Hedge Fund</span>
        </h1>
        <div class="divider" aria-hidden="true" {...onLoad("fadein 1s ease .6s both")}>
          <span class="plus">+</span>
          <span class="rule" />
          <span class="plus">+</span>
        </div>
        <div class="hero-frame">
          <div class="framed framed--1610" {...withStyle(sda("rise", "entry 0% cover 45%"), { transformOrigin: "top center", background: "#ECE6DB" })}>
            <Corners paperTop />
            <DemoSlot name="HeroDemo" role="region" label="A working demo of the redesigned Nexus, with made-up data" />
          </div>
        </div>
      </div>
    </header>
  );
}

const IC = "--ic";
const tileRanges = ["cover 6% cover 14%", "cover 11% cover 19%", "cover 16% cover 24%", "cover 21% cover 29%", "cover 26% cover 34%"];
const tiles = [
  ["I1", "Positions"],
  ["I2", "Exposures"],
  ["I3", "P&L"],
  ["I4", "Loans"],
  ["I5", "Fund metrics"],
] as const;

export function Intro() {
  return (
    <section class="intro" data-screen-label="00 Intro" data-sec="s00">
      <div class="intro-group intro-group--data">
        <h2 class="statement">
          <Lines
            lines={[
              "Every decision in a Hedge Fund",
              <>
                is made with <span class="red">data</span>: <Flash timeline={IC} range="cover 8% cover 22%">positions</Flash>,
              </>,
              <>
                <Flash timeline={IC} range="cover 13% cover 27%">exposures</Flash>, <Flash timeline={IC} range="cover 18% cover 32%">P&amp;L</Flash>,{" "}
                <Flash timeline={IC} range="cover 23% cover 37%">loans</Flash>, <Flash timeline={IC} range="cover 28% cover 42%">fund metrics</Flash>.
              </>,
            ]}
          />
        </h2>
        <div class="icon-tiles">
          {tiles.map(([id, label], i) => (
            <div class="icon-tile" key={id} {...sda("fadein", tileRanges[i], IC)}>
              <Drawing id={id} />
              <span class="tile-label">{label}</span>
            </div>
          ))}
        </div>
        <P cls="intro-lead">
          Most of it changes daily, and has to be sliced and visualized fast, whether by an analyst checking one number or a quant preparing a dashboard for the risk committee.
        </P>
      </div>

      <div class="intro-group intro-group--does">
        <h2 class="statement">
          <Lines lines={[<><span class="red">Nexus</span>, an internal tool,</>, "helps with this."]} />
        </h2>
        <P cls="intro-lead">
          People <Flash timeline="--bfs" range="cover 8% cover 22%">build</Flash> dashboards from a dataset,{" "}
          <Flash timeline="--bfs" range="cover 22% cover 36%">filter</Flash> them and <Flash timeline="--bfs" range="cover 35% cover 49%">share</Flash> them.
        </P>
        <TimelineDrawing id="I6" timeline="--bfs" class="bfs-wrap" />
      </div>

      <div class="why">
        <h3 class="statement center">
          <Lines lines={[<>Why can't an <span class="red">off-the-shelf tool</span></>, "do this?"]} />
        </h3>
        <div class="two why-row">
          <TimelineDrawing id="I7" timeline="--emb" class="emb-wrap" />
          <div class="why-text">
            <h4 class="why-statement">
              <Lines lines={[<>Nexus lives <em>inside</em></>, "the firm's applications."]} />
            </h4>
            <P>Teams embed it in their own tools and connect it to sensitive internal data.</P>
          </div>
        </div>
        <div class="two why-row">
          <div class="why-text">
            <h4 class="why-statement">
              <Lines lines={[<>Nexus is built <em>for</em></>, "this firm's work."]} />
            </h4>
            <P>It keeps niche features like custom hierarchies and rolling date lookbacks, and leaves out much of what market tools offer.</P>
          </div>
          <TimelineDrawing id="I8" timeline="--hier" class="hier-wrap" />
        </div>
      </div>
    </section>
  );
}

const questions = ["Which panel do I start in?", "Which field holds the value I want?", "Which filters apply to this chart?"];

export function Problem() {
  return (
    <section class="chapter" data-screen-label="01 Problem" data-sec="s01">
      <div class="container problem-container">
        <HeaderRow />
        <div class="title-group">
          <div class="kicker" {...sda("rv", R.rv)}>01 · Problem</div>
          <h2 class="h2 h2--xl">
            <span>Complexity.</span>
            <span>Bloat.</span>
            <span>Feature creep.</span>
          </h2>
          <P cls="lead">Nexus had a problem. Every dashboard opened with 3 panels on the left, before a single chart.</P>
        </div>

        <div class="framed framed--169 old-frame" {...sda("rv", R.rv)}>
          <Corners />
          <DemoSlot name="OldLayoutDemo" label="The old Nexus layout: three panels on the left, then the chart" />
        </div>

        <div class="ask-list">
          <p class="body ask-intro" {...sda("rv", R.rv)}>Users had to ask:</p>
          {questions.map((q, i) => (
            <div key={q} class={i === 2 ? "ask-row ask-row--last" : "ask-row"} {...sda(i === 2 ? "linex2" : "linex", "entry 30% cover 24%")}>
              <span class="ask-num" {...sda("fadein", "cover 8% cover 20%", `--q${i + 1}`)}>0{i + 1}</span>
              <span class="ask-q" {...sda("mvl", "cover 10% cover 26%", `--q${i + 1}`)}>{q}</span>
              <span />
            </div>
          ))}
        </div>

        <blockquote class="pullquote">
          <p>
            <span>“Our users find Nexus a bit non-intuitive to use</span>
            <span>and usually need some training from us</span>
            <span>for getting onboarded in it.”</span>
          </p>
          <cite class="kicker">Application team, 2023</cite>
        </blockquote>

        <P center>
          While we fixed issues one at a time (<Flash timeline="--cmp" range="cover 14% cover 27%">wider dropdowns</Flash>, an{" "}
          <Flash timeline="--cmp" range="cover 24% cover 37%">"Only" shortcut</Flash> to pick 1 value,{" "}
          <Flash timeline="--cmp" range="cover 34% cover 47%">dashboard filters</Flash>), the complaints stayed the same for 3 years.
        </P>

        <TimelineDrawing id="P1" timeline="--cmp" class="cmp-wrap" />
      </div>
    </section>
  );
}

const words = ["dropdowns.", "picker.", "filters.", "layout."];
const fixes = [
  ["Fix 01", "Wider dropdowns"],
  ["Fix 02", "“Only” shortcut"],
  ["Fix 03", "Dashboard filters"],
  ["Root cause", "Layout"],
];

export function WordsPivot() {
  const minor = Array.from({ length: 24 }, (_, k) => k).filter((k) => k % 6 !== 0);
  return (
    <section class="pivot" data-screen-label="01 Pivot" data-sec="s01" data-pivot="words">
      <div class="pivot-stage">
        <h3 class="pivot-title">
          <span>The problem</span>
          <span>was the</span>
          <span class="pivot-words">
            {words.map((w, i) => (
              <span key={w} class={i === 3 ? "pivot-word pivot-word--last" : "pivot-word"} data-word={i} style={i === 0 ? { "--go": 1, "--gy": "0%" } : undefined}>
                <i>{w}</i>
                {i < 3 && <span class="strike" aria-hidden="true" />}
              </span>
            ))}
          </span>
        </h3>
        <div class="pivot-track" aria-hidden="true">
          <span class="base" />
          {[0, 6, 12, 18].map((k) => (
            <span key={k} class="tick tick--major" style={{ left: `${(k / 24) * 100}%` }} />
          ))}
          {minor.map((k) => (
            <span key={k} class="tick tick--minor" style={{ left: `${(k / 24) * 100}%` }} />
          ))}
          <span class="fill" />
          <span class="knob" />
        </div>
        <div class="pivot-labels">
          {fixes.map(([a, b], i) => (
            <div key={a} class={i === 0 ? "pivot-label is-current" : "pivot-label"} data-label={i}>
              <b>{a}</b>
              <span>{b}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function AfterPivot() {
  return (
    <section class="after-pivot" data-sec="s01">
      <div class="container">
        <P center>
          A dashboard holds pages of widgets. Filters for all 3 levels sat stacked in 1 panel, under labels users had to learn, far from the charts they changed.
        </P>
        <div {...withStyle(sda("rv", R.rv), { width: "100%" })}>
          <TimelineDrawing id="P2" timeline="--dg1" class="dg1-wrap" />
        </div>
      </div>
    </section>
  );
}
