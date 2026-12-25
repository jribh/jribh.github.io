// The site's music: the play and pause button at the bottom left, the player behind it and the button's three strands.
// Computers and tablets have it. The computer's scene also lights and nods to it: it reads music.playing, .analyser and .data
// (main.js). Volume follows the scroll (quieter while reading); it pauses while a project is open or the tab is hidden, and goes
// on afterwards if it was playing.
import trackUrl from './assets/bg_audio.mp3';

const AUDIO_FADE_MS = 1200; // Smooth fade duration for play/pause
const VOLUME_SMOOTH_TC = AUDIO_FADE_MS / 1000 / 3; // ~3 time constants ~= fade duration
const FFT_SIZE = 256;

export const music = {
  playing: false,
  /** @type {AudioContext|null} */ context: null,
  /** @type {AnalyserNode|null} */ analyser: null,
  /** @type {GainNode|null} */ gain: null,
  /** @type {Uint8Array|null} the analyser's levels, as last read */ data: null,
  /** Which section the page is in (0 the first screen .. 5 Contact): full volume on the first two and the last, low behind copy. */
  section(i) {
    const open = i <= 1 || i === 5;
    volume = open ? 0.45 : 0.4 * 0.3;
    rangeTo = open ? 1 : 0.6;
  },
  /** Each frame: the volume and how much the strands move ease toward where the page has them. */
  step() {
    range += (rangeTo - range) * 0.08;
    if (!music.context || !music.gain) return;
    try { music.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, held ?? volume)), music.context.currentTime, VOLUME_SMOOTH_TC); } catch {}
  },
};

let track = null, button = null, strands = [];
let volume = 0.25, held = null; // (held: overrides the scroll's volume during a fade)
let range = 1, rangeTo = 1;
let loaded = false, pauseTimer = 0, pausedForProject = false, pausedForHidden = false;

function show(state) {
  if (!button) return;
  button.dataset.state = state;
  const on = state === 'playing', says = on ? 'Pause music' : 'Play music';
  button.setAttribute('aria-pressed', String(on));
  button.setAttribute('aria-label', says);
  button.title = says;
}

function init() {
  button = document.getElementById('music-toggle');
  if (!button) return;
  strands = ['a', 'b', 'c'].map((k) => button.querySelector(`.music-wave__${k}`));
  requestAnimationFrame(drawMusicWave);

  track = new Audio(trackUrl);
  track.loop = true;
  track.preload = 'metadata'; // the full file loads on first play
  track.crossOrigin = 'anonymous';
  track.addEventListener('canplay', () => { loaded = true; }, { once: true });

  button.addEventListener('click', () => {
    if (music.playing) { pausedForProject = false; pausedForHidden = false; pause(); }
    else start();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && music.playing) { pausedForHidden = true; pause(); }
    else if (!document.hidden && pausedForHidden && !window.__projectOverlayOpen) { pausedForHidden = false; start(); }
  });

  // The router pauses the music while a project is open and resumes it on the way back.
  window.__music = {
    pauseForProject() { if (music.playing) { pausedForProject = true; pause(); } },
    resumeAfterProject() { if (pausedForProject) { pausedForProject = false; start(); } },
  };
  show('idle');
}

function setUpContext() {
  if (music.context) return;
  try {
    const context = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = context.createAnalyser(), gain = context.createGain();
    analyser.fftSize = FFT_SIZE;
    gain.gain.value = 0; // start muted; fade in on play
    // source -> gain -> analyser -> destination
    context.createMediaElementSource(track).connect(gain);
    gain.connect(analyser);
    analyser.connect(context.destination);
    Object.assign(music, { context, analyser, gain, data: new Uint8Array(analyser.frequencyBinCount) });
  } catch (e) {
    console.warn('Web Audio API not supported:', e);
  }
}

function start() {
  if (!track) return;
  clearTimeout(pauseTimer);
  setUpContext();
  if (!loaded) show('loading');
  // play() first, inside the click, so mobile browsers allow it; it buffers and starts when it can.
  const playing = track.play();
  try { music.context && music.context.resume(); } catch {}
  Promise.resolve(playing)
    .then(() => {
      loaded = true;
      music.playing = true;
      held = null;
      if (music.gain) try { music.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), music.context.currentTime, VOLUME_SMOOTH_TC); } catch {}
      show('playing');
    })
    .catch((e) => {
      console.warn('Background audio failed to play:', e);
      show('paused');
    });
}

function pause() {
  music.playing = false;
  show('paused');
  if (!music.context || !music.gain) { try { track.pause(); } catch {} return; }
  try {
    held = 0;
    music.gain.gain.setTargetAtTime(0, music.context.currentTime, VOLUME_SMOOTH_TC);
  } catch {}
  clearTimeout(pauseTimer);
  pauseTimer = setTimeout(() => {
    if (music.playing) return;
    try {
      track.pause();
      music.gain.gain.setValueAtTime(0, music.context.currentTime);
    } catch {}
  }, AUDIO_FADE_MS + 30);
}

// The button's waveform: three soft sine strands in a 56×28 box, tapering to the ends.
// Not playing: low and slowly drifting, so it reads as sound waiting to be switched on.
// Playing: each strand's height follows a band of the music (bass, mids, highs) and it flows faster.
const WAVE_W = 56, WAVE_H = 28, WAVE_POINTS = 29;
const WAVE_STRANDS = [
  { band: [1, 5], k: 0.30, speed: 2.4, gain: 11, rest: 1.8 },   // white, bass
  { band: [5, 16], k: 0.44, speed: 3.4, gain: 8, rest: 1.2 },   // red, mids
  { band: [16, 48], k: 0.22, speed: 1.6, gain: 6, rest: 2.4 },  // faint, highs
];
const waveAmp = WAVE_STRANDS.map((w) => w.rest);
const wavePhase = [0, 1.7, 3.3];
let waveLastT = 0;
// How often the strands are drawn (ms): at most 60 times a second with music, and 20 at rest, where they drift about a
// pixel a second. Each drawing has the browser lay out, paint and upload the button again, so at every frame of a fast
// screen it was work without end, scrolling or not.
const WAVE_EVERY = { playing: 14, rest: 45 };

function waveLevel(band) {
  const { playing, data } = music;
  if (!playing || !data) return 0;
  let sum = 0;
  for (let k = band[0]; k < band[1] && k < data.length; k++) sum += data[k];
  return sum / ((band[1] - band[0]) * 255);
}

function drawMusicWave(t) {
  requestAnimationFrame(drawMusicWave);
  if (document.hidden || window.__projectOverlayOpen || !strands.length) { waveLastT = t; return; }
  if (waveLastT && t - waveLastT < (music.playing ? WAVE_EVERY.playing : WAVE_EVERY.rest)) return;
  const dt = Math.min(0.05, (t - (waveLastT || t)) / 1000);
  waveLastT = t;
  if (music.playing && music.data) music.analyser.getByteFrequencyData(music.data);
  const loading = button && button.dataset.state === 'loading';
  WAVE_STRANDS.forEach((w, i) => {
    const playing = music.playing;
    // Quieter sections move the strands less, as the volume drops.
    const target = playing
      ? w.rest + Math.min(1, waveLevel(w.band) * 1.3) * w.gain * (0.55 + 0.45 * range)
      : (loading ? w.rest * 1.6 : w.rest) * (1 + 0.25 * Math.sin(t / 900 + i));
    waveAmp[i] += (target - waveAmp[i]) * Math.min(1, dt * (playing ? 14 : 4));
    wavePhase[i] += dt * (playing ? w.speed : w.speed * 0.18);
    let d = '';
    for (let n = 0; n < WAVE_POINTS; n++) {
      const u = n / (WAVE_POINTS - 1);
      const x = u * WAVE_W;
      const env = Math.pow(Math.sin(Math.PI * u), 1.4);
      const y = WAVE_H / 2 + waveAmp[i] * env * Math.sin(x * w.k + wavePhase[i]);
      d += (n ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(2);
    }
    if (strands[i]) strands[i].setAttribute('d', d);
  });
}

setTimeout(init, 100);

// Console: how the track stands.
window.__audioDebug = {
  get state() { return { loaded, playing: music.playing, ready: track ? track.readyState >= 3 : false }; },
  get duration() { return track ? track.duration : 'N/A'; },
  get currentTime() { return track ? track.currentTime : 'N/A'; },
};
