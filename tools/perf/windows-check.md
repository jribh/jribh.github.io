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

Measured on 2026-12-26: Windows 11, RX 9070 XT, 5120x1440 at 240 Hz (window 5120x1351, 100% scaling), Chrome 159, scene at Ultra.
"Live" is `origin/main` at b05702b. The driver's shader folders were not emptied. It hardly matters: the freezes were Chrome's own
compiler (FXC), which ran again with every new profile, on both builds.

**Fit to merge as far as Windows goes.** As it came, the branch already beat the live site, but it still had one freeze over 100 ms.
That is fixed: the first scroll now holds nothing, the same as a second visit. Firefox is still to be tried (not installed on this PC).

| | live | `performance` as it came | `performance` now |
| --- | --- | --- | --- |
| Visits measured, first / second | 3 / 2 | 1 / 1 | 3 / 3 |
| Opens, first visit | 5.8 to 7.4 s | 3.6 s | 3.6 to 3.7 s |
| First scroll, frames lost | 4.5 to 5.8% | 3.4% | 1.7 to 1.8% |
| First scroll, held in all | 395 to 566 ms | 229 ms | 0 |
| First scroll, worst frame | 92 to 158 ms | 121 ms | 17 to 21 ms |
| Opens, second visit | 3.1 s | 3.2 s | 3.2 s |
| Second scroll, frames lost | 1.6% | 1.9% | 1.7% |
| Second scroll, worst frame | 17 to 37 ms | 17 ms | 13 to 17 ms |
| Opens, 10 Mbit/s (one visit) | 8.5 s | | 4.4 s |

The 1.7% left are single frames of 4 ms, the same on a second visit and on the live site: the processor's share at 240 Hz.

One first visit each of the final build elsewhere:

- Edge 159: opens after 4.0 s, 1.8% lost, nothing held.
- This PC's integrated graphics (`--force_low_power_gpu`, window 1440x900): opens after 4.2 s (live 6.0 s), worst frame 25 ms (live
  137 ms). It can't draw the scene at 240 Hz, so 37% of those frames are lost (live 45%).
- 150% scaling, window 1920x1080: nothing held, worst frame 13 ms. 125%, 1536x864: 46 ms held in all, worst 29 ms. (With light
  tracing on.)

### What was changed

- `src/warmPaint.js`: samples for the kinds Chrome on Windows still built during the scroll. At 100%: Work's veil (a gradient of
  `color-mix` colours, 121 ms at 2600 px), and a faint layer in a rounded clip and a faint tilted one (71 ms at 4170 px, 25 ms at 4360).
  At 125 and 150%: the smaller blurs the nav's glass passes through as it fades in (54 ms at 500 px), and tilted layers in a rounded
  clip. The Mac's samples are all still there. `SEEN_KEY` is `paint-warmed-3`, so everyone is warmed up once more.
- `src/main.js`: the shader for the glass hair's depth is built with the others and drawn once under the loading screen (it held the
  scroll 29 ms at 130 px; probably the 50 to 70 ms seen there on the Mac, not measured again).
- `tools/perf/visit.mjs`: `--trace` crashed when saving its file at 240 Hz (longer than a string can be); `--no-warm` knows the new key.

`npm run build`, `quality-test.mjs` and `test:portfolio` (desktop and `--mobile`) pass. Pictures of the sun's edge and the red room
look the same as the live site's.

### What is left

- Firefox on Windows by hand: opens, scrolls smoothly, looks right. (Tried on the Mac since, see below.)
- At 125% scaling one shader is still built at about 3950 px (29 ms, a faint tilted layer in a rounded clip): its sample brings it up on
  a bare page, but not on this one.
- `visit.mjs` lost its connection to the browser in several runs here too. Those were run again and are not in the table, but for one live
  second visit, which is why there are two.

### Back on the Mac, the same day

M4 MacBook Air 15", Chrome for Testing 159 with its Metal store emptied before each visit, window 1710x930:

| | before the Windows changes | with them | with the fix below |
| --- | --- | --- | --- |
| Opens | 5.0 s | 5.2 s | 5.2 s |
| Warm-up | 2.2 s | 2.3 s | 2.3 s |
| First scroll, frames lost | 6 of 682 | 4 of 681, twice | 0 of 682, twice |
| First scroll, worst frame | 67 ms | 83 ms | 17 ms |

- The hold as the scroll begins was still there with the hair's depth built ahead: it was the lit hair as it turns to glass, which a Mac
  builds again for being blended. `prewarmGlassHair()` in `src/main.js` draws that frame once under the loading screen, in place of
  the depth alone. Not run on Windows, where it draws the same depth and more.
- Firefox 159: opens, looks right in every section, no errors. First half of the page: 2 to 5% of the frames lost (live: 11%).
- Safari: nothing lost in any section.
