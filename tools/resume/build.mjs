// Prints tools/resume/resume.html to the PDF behind "Get my resume": node tools/resume/build.mjs [page.html] [out.pdf]
// Stops if the text runs off its page or out of its column. Needs Playwright's Chromium (see CLAUDE.md).
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(path.join(root, 'case-studies/nexus/package.json'))('playwright');
const page$ = path.resolve(process.argv[2] || path.join(root, 'tools/resume/resume.html'));
const out = path.resolve(process.argv[3] || path.join(root, 'Jribh-Shandilya-Resume.pdf'));

const browser = await chromium.launch();
try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(page$).href);
    await page.evaluate(() => document.fonts.ready);
    const { foot, wide } = await page.evaluate(() => {
        const columns = [...document.querySelectorAll('.work, .side')];
        const px = 96 / 72;
        return {
            foot: Math.max(...columns.map((c) => c.getBoundingClientRect().bottom)) / px,
            wide: columns.some((c) => c.scrollWidth > c.clientWidth + 1),
        };
    });
    if (foot > 810 || wide) throw new Error(`The text doesn't fit: its foot is at ${foot.toFixed(1)}pt of 842 (810 at most)${wide ? ', and a line is too wide' : ''}.`);
    // Chromium sets each line on a whole pixel, 0.75pt apart: laid out four times larger and printed at a quarter, the leading stays even.
    await page.evaluate(() => { document.documentElement.style.zoom = 4; });
    await page.pdf({ path: out, width: `${595 / 72}in`, height: `${842 / 72}in`, scale: 0.25, printBackground: true, tagged: true });
    console.log(`${path.relative(root, out)}: the text ends at ${foot.toFixed(1)}pt of 842`);
} finally {
    await browser.close();
}
