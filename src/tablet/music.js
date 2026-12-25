// The music on tablets: the button at the bottom left, its volume by section (on computers the scene's own loop does this, main.js).
import { music } from '../music.js';
import { pageLayout } from '../scrollScore.js';

export function playMusic() {
  setInterval(() => {
    if (!music.playing || document.hidden) return;
    const L = pageLayout(), y = window.scrollY + window.innerHeight * 0.02;
    let i = 0;
    while (i < L.n - 1 && y >= L.top[i] + L.height[i]) i++;
    music.section(i);
  }, 200);
  (function step() { if (music.playing) music.step(); requestAnimationFrame(step); })();
}
