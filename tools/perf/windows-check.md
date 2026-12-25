# To do on the Windows PC (RX 9070 XT), before `performance` is merged

Written on 2026-12-26 by the session on the Mac, for the one on the PC. Delete this file once the branch is merged.

## Where things stand

The branch makes the home page open sooner and scroll without freezes on a first visit. It was measured on an M4 MacBook, an iPad
Pro M1 and an iPhone 15 Pro. Nobody has tried it on Windows yet, and one part of it may do worse there than the live site.

Chrome builds a GPU shader for each new kind of paint the first time the page needs it, and holds the picture still meanwhile. The
branch keeps the page to few kinds, and paints one small sample of each behind the loading screen (`src/warmPaint.js`). Which sample
brings up which shader was found by trial **in Chrome on a Mac** (Skia Graphite over Metal). Chrome on Windows draws by another route
(Direct3D), with shaders of its own, so some may be missing there. The warm-up before it was made for a fast Windows PC: it moved the
whole page past under the loading screen.

So the question is: **does the first scroll freeze on Windows, and does the page open at least as fast as the live one?** The graphics
card is far quicker than an M1; the scene's own cost isn't in doubt.

## Set up

Needs Node 22 and Chrome. Two builds, each in a folder of its own:

```
git fetch && git checkout performance && git pull
npm ci && npm ci --prefix case-studies/nexus && npm run build
git worktree add ../portfolio-live main
cd ../portfolio-live && npm ci && npm ci --prefix case-studies/nexus && npm run build
```

`tools/perf/visit.mjs` opens a real Chrome window with an empty profile, waits for the page and scrolls it from top to bottom. Leave the
mouse and keyboard alone while it runs, and run one at a time. Its options are at its top.

## Measure

1. **First visits, new against live**, three of each, in turn:
   `node tools/perf/visit.mjs --dist dist --runs 3 --again` and the same with `--dist ../portfolio-live/dist`.
   `--again` adds a second visit with the same profile (what a returning visitor has).
2. The same with `--mbit 10`, one run of each, for the opening at a medium connection.
3. If the first scroll loses more than about 5% of its frames, or has a freeze over 100 ms:
   `--trace` says what held the graphics process, and `--trace --no-warm` lists all the page would build without the warm-up.
4. `--edge`, one run. Firefox by hand: the page opens, scrolls smoothly, looks right (the warm-up is for Chromium only).

Note the monitor's refresh rate (the script prints it). At 144 Hz a frame has 7 ms, so look at the second visits' losses too: there it is
the processor's share that counts, not the card's.

The graphics driver keeps built shaders outside Chrome's profile (probably `%LOCALAPPDATA%\AMD\DxCache` and `%LOCALAPPDATA%\D3DSCache`), so
the very first run is the truest. Ask the user before emptying those folders: other programs use them.

On the Mac (60 Hz, 1710x930, browser never used before):

| | live | `performance` |
| --- | --- | --- |
| Opens, 10 Mbit/s | 8.4 to 10.1 s | 5.3 s |
| First scroll, frames lost | 30 to 34% | under 1% |
| First scroll, held in all | 3.4 s | 0.05 to 0.08 s |
| Second visit's scroll | | none lost |

What was left there: 50 to 70 ms as the scroll begins (at 50 to 150 px), where the scene uses a WebGL program for the first time. If that is
longer on Windows, warm that up too (`prewarmLooks()` and its neighbours, `tryStartStartupSequence()` in `src/main.js`).

## If it freezes

Find the kind of paint by the place on the page and the trace, and add a sample of it to `src/warmPaint.js` (or make the page do without
that kind, see "Kinds of paint" in CLAUDE.md). Raise the number in `SEEN_KEY` when the samples change. The Mac's samples have to stay. Then
measure again. The looks must not change: anything that would is the user's to decide.

Decided by the user already, not to be reopened: text reveals without a blur, the Axis and Enterprise cards as pictures, the intro's dark
moment at a quarter of a second, 1.25x on MacBooks, tablets with footage of the head.

After any change: `npm run build`, `node tools/quality-test.mjs`, and in `case-studies/nexus` `npm run test:portfolio` (also with
`-- --mobile`; Playwright's browser once: `npx playwright install chromium`). Don't send the contact form: it sends real email.

**Don't merge into `main` or push to it: that publishes the site.**

## Results

(To be filled in on the PC: the numbers for new and live, what was changed, what is left, and whether it is fit to merge.)
