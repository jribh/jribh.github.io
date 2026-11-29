import type { ComponentChildren } from "preact";
import { sda } from "../anim";
import { Corners, DemoSlot, Lines } from "../parts";

type Step = {
  n: string;
  title: string[];
  subhead?: string;
  tall?: boolean;
  /** Paragraphs per screen; one array for short steps. */
  screens: ComponentChildren[][];
};

const steps: Step[] = [
  {
    n: "07",
    title: ["Content first"],
    screens: [
      [
        "The 3 left panels are gone, and charts take the screen.",
        "Data and AI move to a slim rail on the right.",
        <><b class="k">Why the right?</b> On the left, panels read as navigation rather than settings, and some host apps already use the left for their own navigation.</>,
      ],
    ],
  },
  {
    n: "08",
    title: ["Only what the", "dashboard needs"],
    tall: true,
    screens: [
      [
        `Quick analysts work in a single widget, so that's how a new dashboard starts: 1 empty widget, the Data panel and a clear instruction, "Select fields from the data panel."`,
        "Hover over the widget, and its controls appear.",
      ],
      ["Add a second widget, and page filters and layout tools appear. Add a second page, and dashboard filters appear."],
    ],
  },
  {
    n: "09",
    title: ["Placement", "decides what", "a filter does"],
    tall: true,
    screens: [
      ["Every filter now sits where it acts, so its position shows its level: dashboard filters in the top bar, page filters next to the page title, and widget filters on the widget. Each level shows a count of what's applied."],
      ["Filter the dashboard to Asia, and a widget's Country filter still lists all 9 countries. The 6 outside Asia show zero and sit lighter at the bottom, still selectable."],
    ],
  },
  {
    n: "10",
    title: ["Is it under", "“Issuer” or", "“Company”?"],
    subhead: "Search by what you remember.",
    tall: true,
    screens: [
      [`The field holding "Apple" changes from app to app, so one search now covers fields and values.`],
      ["Type a value, and its field appears. Hover over a field to see its role, a description and sample values."],
    ],
  },
  {
    n: "11",
    title: ["Everything", "about a widget,", "in 1 place"],
    screens: [
      [
        "Widget settings opens from the widget. It holds everything about that widget: its data, formatting, analysis and, since testing, its filters.",
        "Filter chips stay on the widget, and can be hidden when presenting.",
      ],
    ],
  },
  {
    n: "12",
    title: ["What if users", "could just ask?"],
    subhead: "Type a request. Get a dashboard.",
    screens: [["Ask in the rail for a chart, a dashboard or an answer.", "AI also sits on each widget and in the formula editor."]],
  },
  {
    n: "13",
    title: ["Nexus, inside", "ChatHub"],
    screens: [
      [
        "Nexus lives inside ChatHub, the firm's AI chatbot, too, so Readers and Quick analysts can get answers without opening a dashboard.",
        "Ask a question in ChatHub, and a live Nexus widget comes back in the reply. Users can filter it right there in the chat, see how each number was calculated in a view I designed, and open it in full Nexus when they need more.",
        "It works because each widget carries its own filters and settings.",
      ],
    ],
  },
];

/** The 9 stacked layers, in order; step → layer indices. */
export const SCENE_LAYERS = [
  ["SceneContentFirst", "The redesigned dashboard: settings and side panel closed, the chart fills the screen"],
  ["SceneGrowing", "A new dashboard that grows controls as it needs them"],
  ["SceneFilterLevels", "A full dashboard with filters at dashboard, page and widget level"],
  ["SceneCascade", "A widget's Country filter listing all 9 countries, the 6 outside Asia at zero"],
  ["SceneValueSearch", "Dashboard filter search for Mumbai, finding the Location field"],
  ["SceneFieldTip", "The Country field card in the Data panel"],
  ["SceneWidgetSettings", "Widget settings open beside the widget"],
  ["SceneAskAI", "Ask AI answering which group has the highest profits"],
  ["SceneChatHub", "A live Nexus widget inside a ChatHub reply"],
] as const;
export const STEP_LAYERS = [[0], [1], [2, 3], [4, 5], [6], [7], [8]];

export function Scene() {
  return (
    <div class="scene" data-scene>
      <div class="scene-text">
        {steps.map((s, i) => (
          <section
            key={s.n}
            class={s.tall ? "sstep sstep--tall" : "sstep sstep--short"}
            data-screen-label={`${s.n} Design`}
            data-sec={`s${s.n}`}
            data-step={i}
            {...sda("focus", "cover 0% cover 100%")}
          >
            {s.tall && (
              <>
                <span class="sstep-sub sstep-sub--1" data-sub="0" />
                <span class="sstep-sub sstep-sub--2" data-sub="1" />
              </>
            )}
            <div class="sstep-text" data-pin-text={s.tall ? "" : undefined}>
              <div class="kicker">{s.n} · Design</div>
              <h2 class="sstep-title">
                <Lines lines={s.title} />
              </h2>
              {s.subhead && <p class="sstep-subhead">{s.subhead}</p>}
              {s.screens.map((ps, si) =>
                ps.map((p, pi) => (
                  <p class={`body${s.tall && si === 1 ? " is-dim" : ""}`} data-screen={s.tall ? si : undefined} key={`${si}-${pi}`}>
                    {p}
                  </p>
                )),
              )}
            </div>
          </section>
        ))}
      </div>
      <div class="scene-visual">
        <div class="scene-visual-inner">
          <div class="step-dots" aria-hidden="true">
            {steps.map((s, i) => (
              <span key={s.n} class={i === 0 ? "is-active" : undefined} />
            ))}
          </div>
          <div class="scene-frame">
            <Corners />
            <span class="scene-bar" {...sda("strike", "contain 0% contain 100%", "--scene")} />
            {SCENE_LAYERS.map(([name, label], i) => (
              <div key={name} class={i === 0 ? "scene-layer is-on" : "scene-layer"} data-layer={i}>
                <div class="demo-frame-inset" />
                <DemoSlot name={name} label={label} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
