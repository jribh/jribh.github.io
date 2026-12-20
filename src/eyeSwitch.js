// A temporary switch at the top left, for choosing the eyes of section 2's iridescent light: off, the two rings; on, the
// whole eye alight (uEyeFull in iridescence.js, IRID_EYE_GLSL). It changes nothing in the other lights. The choice is kept
// for this tab, so a reload shows it again. main.js loads it (EYE_SWITCH); once one is chosen, this file, eyeSwitch.css,
// EYE_SWITCH and the look not chosen can go.
import { iridUniforms } from './iridescence.js';
import './eyeSwitch.css';

const STORE = 'eye-switch:full';
const FADE = 450; // ms, from one look to the other

export function createEyeSwitch() {
  let full = false, raf = 0;
  try { full = sessionStorage.getItem(STORE) === '1'; } catch (e) { /* no storage: the rings */ }
  iridUniforms.uEyeFull.value = full ? 1 : 0;

  const toggle = Object.assign(document.createElement('button'), { type: 'button', className: 'eye-switch' });
  toggle.setAttribute('role', 'switch');
  toggle.innerHTML = '<span class="eye-switch__label">Full eyes</span><span class="eye-switch__track"><span class="eye-switch__knob"></span></span>';
  toggle.setAttribute('aria-checked', String(full));
  toggle.addEventListener('click', () => {
    full = !full;
    toggle.setAttribute('aria-checked', String(full));
    try { sessionStorage.setItem(STORE, full ? '1' : '0'); } catch (e) { /* not kept */ }
    const from = iridUniforms.uEyeFull.value, to = full ? 1 : 0, start = performance.now();
    cancelAnimationFrame(raf);
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / FADE));
      iridUniforms.uEyeFull.value = from + (to - from) * t * t * (3 - 2 * t);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  });
  document.body.appendChild(toggle);

  // Beside what is already there: the face rig's switch, else the fps readout, else (phones) the corner itself.
  const place = () => {
    for (const q of ['.face-rig-switch', '.performance-hud__content']) {
      const r = document.querySelector(q)?.getBoundingClientRect();
      if (!r?.width) continue;
      toggle.style.left = Math.round(r.right + 12) + 'px';
      toggle.style.top = r.top + r.height / 2 + 'px';
      return;
    }
    toggle.style.left = toggle.style.top = '';
  };
  place();
  window.addEventListener('resize', place, { passive: true });
  new MutationObserver(place).observe(document.body, { childList: true }); // (the face rig's switch comes when it has loaded)
  requestAnimationFrame(() => toggle.classList.add('is-shown'));
}
