# DESIGN.md

Planning notes for jribh.com, written with the `/awwwards` skill. The aim is a site that holds
up in front of an Awwwards jury: Design 40%, Usability 30%, Creativity 20%, Content 10%, plus the
developer review (Semantics/SEO, Animations, Accessibility, Web performance, Responsive,
Markup/Meta-data).

## Brief

- **Subject:** Jribh Shandilya, senior interaction designer at D. E. Shaw. Data-dense enterprise
  tools, trading tools, design systems, expressive web work. Also draws big cats.
- **Audience:** design leads and recruiters at product companies and studios; award juries.
- **Job:** get hired or commissioned for high-craft product and interaction work.
- **Assets:** the head (modelled by Jribh in Fusion 360 and Blender), the logo, case studies
  (Nexus, Axis, Data-dense enterprise), exploratory work, big-cat drawings.
- **Constraints:** keep the Parcel and Three.js stack (`three` and `postprocessing` pinned).
  Camera stays near-frontal, because the head doesn't hold up from the sides, top or back. The
  look stays machine-like rather than organic. Every change must be visible, and nothing may be
  overdone.

## Concept

Three directions were weighed:

| | Idea | Anchor | Signature | O / F / Fe / P |
|---|---|---|---|---|
| A. Identity | **The synthetic eye.** A machine that looks: the head's lit eyes are the light source of the site, and what it looks at is what you see | Jribh built the head himself, and the site's own words are EYE CANDY, BEYOND PRETTY | the eyes light up as the intro boots, then the head watches the pointer and turns towards what each section is about | 4 / 5 / 5 / 2 |
| B. Material | The trading terminal: every section is a pane with live readouts | the data-dense tools Jribh designs | numbers ticking into place | 3 / 4 / 3 / 3 |
| C. Formal | One sentence across the site, a line per section | the bio's voice ("a pessimist, an optimist") | words lift out of the sentence | 3 / 3 / 4 / 3 |

**Pick A.** It is already the site's strongest idea and fits the person best. The work is to make it
carry from the first frame to the footer and the 404, not to swap it for something new. B gives
one detail: the corner meta labels read like instrument readouts (real facts, small caps).

```
Idea:        A machine with lit eyes shows you the work of the designer who built it.
Metaphor:    a synthetic eye: lens, glass, light, focus
Signature:   the head boots (logo, eyes on, zoom out), then watches the pointer through fluted glass
Emotion:     the first three seconds feel like something has noticed you
Motion verb: focus: things resolve from blur and glass into sharpness
Screenshot:  the faceted violet head, eyes lit, hair in the wind, behind BEYOND PRETTY
```

## System

- **Palette:** ground `#060607` (`--bg-canvas`), ink `#FFFFFF` (`--text-primary`), muted
  `rgb(255 255 255 / .6)` (`--white-60`), line `rgb(255 255 255 / .2)` (`--white-20`), accent
  `#FA5242` (`--primary-main`), eye `#9997FE` (`--secondary-main`).
- **Type:** Anton for caps display (tight, negative tracking at large sizes), Fraunces italic for
  the voice lines ("And then some."), Outfit for body and labels. Labels are 12 to 14 px, bold,
  tracked 0.15em, and carry real information.
- **Focus:** keyboard focus shows a 2 px accent outline with a 3 px offset everywhere, so it
  reads as the same lens on every element.
- **Shape:** square corners on display and cards, pill only for the bottom bar.
- **Motion:** GSAP on one ticker; power3/expo out; big things slower. Under reduced motion all
  text is visible and nothing scrubs.

## Sections

```
1 Hero      [name/role h1 top-left]          [section rail right]
            .............. head ..............
            [music]      HOME ABOUT [logo] WORK CONTACT      [in][ig]

2 Eye candy EYE CANDY / BEYOND  head  PRETTY / tagline (type set among the hair)

3 About     ENTERPRISE / And then some.  |  bio column

5 Work      CASE STUDIES (full-bleed cards) / EXPLORATORY (2-up grid) / BIG CATS (4-up grid)

4 Craft     five caps lines either side of the head, gradient letters

6 Contact   LET'S TALK + form | colophon grid | CURTAINS DOWN + logo
```

## Work list from the baseline jury pass

The baseline (`shoot.mjs` + `audit.mjs` on the production build, before any change) found:

- no `<h1>`, no `<main>`, no skip link: a visitor and a crawler can't tell whose site it is from
  the first frame
- the project cards take keyboard focus with no visible style
- 24 text blocks stay hidden under reduced motion
- a "60 fps | Ultra" debug readout in the top-left corner of every frame
- the closing copy is five plain paragraphs, and a phone shows a tall empty band above it
- no designed 404, no robots.txt or sitemap, no structured data, an OG image below 1200x630
- `emailjs is not defined` thrown when the EmailJS script is blocked

Decisions taken:

1. **Hero orientation.** The name and role are the page's `<h1>`, set small in the top-left
   corner as an instrument label, and fade out as the hero leaves. The debug readout only shows
   with `?debug` in the URL.
2. **Focus as a lens.** One focus style for every interactive element; a skip link first.
3. **Colophon.** The closing copy becomes a composed colophon: labelled rows for how the site
   was made, where to reach Jribh, and the year.
4. **404.** The head looks for the page and finds nothing; one link home.
5. **Kept still on purpose:** nothing new moves at rest. The head's breathing, wind and eye
   glow already carry the idle state.

Not changed, for the owner to decide: the custom cursor hides the native one (the rubric marks
this down under Usability).

## QA log

**Pass 1** (blind critic, from screenshots and the audit only): **6.7** overall.
Design 7, Usability 6, Creativity 7, Content 7; Semantics/SEO 8, Animations 6,
Accessibility 4, Web performance 3, Responsive 6, Markup 8. The critic's one-line reading of the
idea ("a glowing-eyed 3D self-portrait as the stage, with the section words set around it")
matches the concept card.

Fixed for pass 2:

- the ~400 px black gap before the Big Cats heading (it revealed at mid-screen)
- the music wave and social icons sitting bare on the project cards (now pills, as the nav is)
- project pages' section headings: condensed caps, left-aligned, numbered, like the rest of the site
- skip links on the project pages and the 404; the cursor's magnetic pull had moved the skip link
- 18.4 MB of project images down to 1.9 MB (JPEG banners, WebP screenshots)
- Spacetime heading order and description; 404 hover and tap targets; 24 px rail targets
- reduced motion: the hair and breathing hold still

Left for the owner, with reasons:

- **Intro on every arrival.** Returning to the home page from a 404 or a link replays the intro.
  Shortening it for repeat visits in a session would lift Usability, but the intro is the
  signature; worth deciding on purpose.
- **Nexus contrast** (#ece6db on #d8132a, 4.17:1) and Nexus tap targets: Nexus follows its
  handoff specs, so its colours are not changed without asking.
- **Home page weight.** The scene waits for the model (2.1 MB) and about 315 KB of gzipped
  JavaScript. The loader now names the site from the first paint (name and role, where the
  hero's h1 then appears), so the largest paint is that text at under a second in local
  headless runs.
- **Native cursor hidden** by the custom cursor.
- **Content:** Guardian has 16 words of text; Nexus impact has no number; Axis ends on a
  next step rather than an outcome.

**Pass 2** (a new blind critic): **6.7** overall. Design 7, Usability 6, Creativity 7, Content 7;
Semantics/SEO 7, Animations 6, Accessibility 5, Web performance 4, Responsive 6, Markup 7.
Audit: no failing checks (5 at baseline).

Fixed after pass 2: a visible keyboard focus frame on the work cards (the outline had been under
the card art), and the loader's name and role at first paint.
