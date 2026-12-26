import { AfterPivot, Hero, Intro, Problem, WordsPivot } from "./blocks/Opening";
import { AfterDock, AfterStrip, Approach, Archetypes, DockPivot, Hypotheses, ResearchStrip, Role } from "./blocks/Research";
import { Scene } from "./blocks/Scene";
import { Future, Handover, Impact, Learnings, Testing } from "./blocks/Closing";

export const CHAPTERS: [string, string][] = [
  ["s01", "01 · Problem"],
  ["s02", "02 · Approach"],
  ["s03", "03 · My role"],
  ["s04", "04 · Research"],
  ["s05", "05 · Research"],
  ["s06", "06 · Research"],
  ["s07", "07 · Design"],
  ["s08", "08 · Design"],
  ["s09", "09 · Design"],
  ["s10", "10 · Design"],
  ["s11", "11 · Design"],
  ["s12", "12 · Design"],
  ["s13", "13 · Design"],
  ["s14", "14 · Testing"],
  ["s15", "15 · Handover"],
  ["s16", "16 · Impact"],
  ["s17", "17 · Future scope"],
  ["s18", "18 · Learnings"],
];

function Frame() {
  return (
    <>
      <div class="frame-line frame-line--l" aria-hidden="true" />
      <div class="frame-label" aria-hidden="true">Nexus · Case study</div>
      <div class="frame-line frame-line--r" aria-hidden="true">
        <div class="frame-progress" />
      </div>
      <nav class="rail" aria-label="Chapters">
        {CHAPTERS.map(([sec, label], i) => (
          <button key={sec} type="button" data-rail={sec} class={i === 0 ? "is-active" : undefined} aria-label={label}>
            <span class="halo" />
            <span class="dot" />
            <span class="tip">{label}</span>
          </button>
        ))}
      </nav>
      {/* Portfolio addition: the only element not in the reference article. */}
      {/* (_top, as on "Next project": in the home page's frame, a tap that comes before index.html's script leaves the frame, rather
          than opening the home page inside it.) */}
      <a class="back-link on-red" href="../#project=nexus" target="_top" data-back>
        <span class="back-link__arrow" aria-hidden="true">←</span>All projects
      </a>
    </>
  );
}

export function Article() {
  return (
    <div class="page">
      <Frame />
      <Hero />
      <main>
        <Intro />
        <Problem />
        <WordsPivot />
        <AfterPivot />
        <Approach />
        <Role />
        <Archetypes />
        <Hypotheses />
        <ResearchStrip />
        <AfterStrip />
        <DockPivot />
        <AfterDock />
        <Scene />
        <Testing />
        <Handover />
        <Impact />
        <Future />
        <Learnings />
      </main>
    </div>
  );
}
