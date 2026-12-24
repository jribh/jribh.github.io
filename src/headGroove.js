// The head with the music: while it plays, a small nod on each beat and a slow sway from side to side every two
// beats, plus the beats themselves for the face (main.js hands them to headExpressions.js: blinks on the beat, a
// soft look on a bar's first beat now and then, a lift of the brows as the music comes back after a break).
//
// The beat is found from the analyser the page already reads (main.js, fftSize 256): the rise of its lowest bins
// (the kick and bass, about 0-700 Hz) gathered into 20 ms steps, 8 s of them kept. Every quarter second their
// autocorrelation gives the beat's length (0.44-1 s, nearer 0.6 s preferred, so the half or double of the real
// tempo loses) and a comb over the last few seconds where the beats fall. An oscillator runs at that length and
// is drawn toward that phase gently, its corrections spread over the next few frames, so the motion keeps its own
// even swing between them rather than jumping on each kick. (The site's track is about 85 BPM.)
//
// Everything that moves is a continuous function of the oscillator's phase, scaled by one amount that eases in
// and out (and with the confidence in the beat, the section and the music's loudness against its own recent
// level, so the quiet breaks calm it): the layer is added to the head's bone with the cursor look, the scroll look
// and the idle layer, none of which it changes, so it never jerks against them.
//
// Cost: a few dozen operations a frame, and about 15 000 multiply-adds four times a second, on the CPU, only while
// the music plays or fades. Nothing on the GPU.

const BIN_S = 0.02;            // s per step of the onset envelope
const HIST = 400;              // steps kept: 8 s
const MIN_LAG = 22, MAX_LAG = 50; // beat lengths tried, in steps (0.44-1 s: 60-136 BPM; faster music, half time)
const MIN_FPS = 12;            // below this the beat can't be seen between frames (and the page is struggling): none
const ANALYSE_EVERY = 0.25;    // s
const MIN_HISTORY = 150;       // steps (3 s) before the first estimate
const COMB_BEATS = 6;          // beats back the phase is read over
const LOW_BINS = 4;            // the analyser's lowest bins (fftSize 256: ~0-700 Hz)

// The motion at full amount, in degrees: the nod (down on the beat), the sway (to one side and back, every two
// beats), and the shoulders' dip (in the bone's position units, as main.js's breathing).
const NOD_DEG = 1.2;
const SWAY_DEG = 0.7;
const SHOULDER_DIP = 0.06;
const RISE_TAU = 1.4, FALL_TAU = 0.7;   // s: the amount easing in (as the beat is found) and out

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => a - TAU * Math.round(a / TAU); // -pi..pi

export function createHeadGroove({ reducedMotion = false } = {}) {
  const onset = new Float32Array(HIST); // ring buffer; `at` is the next write
  const scratch = new Float32Array(HIST);
  const ac = new Float32Array(MAX_LAG + 2);
  let at = 0, filled = 0, binT = 0, binAcc = 0, prevLow = -1;
  let period = 0.7, periodTo = 0.7, phase = 0, pending = 0, corrRate = 0, conf = 0, confTo = 0;
  let sinceAnalyse = 0, lastBeat = 0, disagree = 0, candidate = 0;
  let loudSlow = -1, loudFast = 0, loudRef = 0, surgeWait = 0, playT = 0;
  let bigErr = 0, bigCount = 0, lockRun = 0, frameDt = 1 / 60;
  let amount = 0, active = false;

  // This frame's layer (radians, the bone's axes as main.js's look: x down, y and z the turn), and cues.
  const out = { x: 0, y: 0, z: 0, shoulder: 0, amount: 0, beat: false, bar: false, surge: false };

  function push(v) {
    onset[at] = v;
    at = (at + 1) % HIST;
    if (filled < HIST) filled++;
  }

  // The envelope in time order, mean removed, into scratch; returns its length.
  function series() {
    const n = filled;
    let mean = 0;
    for (let i = 0; i < n; i++) { const v = onset[(at - n + i + HIST) % HIST]; scratch[i] = v; mean += v; }
    mean /= n;
    for (let i = 0; i < n; i++) scratch[i] -= mean;
    return n;
  }

  function analyse() {
    const n = series();
    let c0 = 0;
    for (let i = 0; i < n; i++) c0 += scratch[i] * scratch[i];
    if (c0 < 1e-6) { confTo = 0; return; }
    let best = -1, bestScore = -Infinity, bestR = 0;
    for (let lag = MIN_LAG - 1; lag <= MAX_LAG + 1; lag++) {
      let s = 0;
      for (let i = lag; i < n; i++) s += scratch[i] * scratch[i - lag];
      ac[lag] = s / c0;
    }
    for (let lag = MIN_LAG; lag <= MAX_LAG; lag++) {
      const T = lag * BIN_S;
      const prior = Math.exp(-0.5 * Math.pow(Math.log2(T / 0.6), 2)); // tempos near 100 BPM preferred
      const near = Math.abs(T - period) / period < 0.08 ? 1.15 : 1;   // and the one already followed
      const score = ac[lag] * prior * near;
      if (score > bestScore) { bestScore = score; best = lag; bestR = ac[lag]; }
    }
    // Between steps: the peak of a parabola through the best lag and its neighbours.
    const a = ac[best - 1], b = ac[best], c = ac[best + 1];
    const den = a - 2 * b + c;
    const lagF = best + (den < 0 ? clamp(0.5 * (a - c) / den, -0.5, 0.5) : 0);
    const est = lagF * BIN_S;
    confTo = smoothstep(0.08, 0.28, bestR);

    // The length: small changes followed at once (eased per frame). A new tempo only once it has held a second,
    // and only if the one followed no longer fits (its own correlation well under the best): after a break the
    // hi-hats briefly made double time the best, and the nod doubled with it. Nothing changes in a break.
    const inBreak = loudFast - loudRef < -0.06;
    const curLag = clamp(periodTo / BIN_S, MIN_LAG - 1, MAX_LAG + 1), i0 = Math.floor(curLag);
    const acCur = ac[i0] + (ac[Math.min(i0 + 1, MAX_LAG + 1)] - ac[i0]) * (curLag - i0);
    if (inBreak) disagree = 0;
    else if (Math.abs(est - periodTo) / periodTo < 0.1) { periodTo += 0.4 * (est - periodTo); disagree = 0; }
    else if (acCur > 0.6 * bestR && filled >= HIST / 2) disagree = 0;
    else if (Math.abs(est - candidate) / candidate < 0.06 && ++disagree >= 4) { periodTo = est; disagree = 0; }
    else if (Math.abs(est - candidate) / Math.max(candidate, 1e-3) >= 0.06) { candidate = est; disagree = 1; }

    // The phase: which offset back from now, stepping by the beat's length, gathers the most onsets.
    const P = periodTo / BIN_S;
    const steps = Math.floor(P);
    let bestO = 0, bestS = -Infinity, sum = 0, sum2 = 0;
    for (let o = 0; o < steps; o++) {
      let s = 0, w = 1;
      for (let m = 0; m < COMB_BEATS; m++) {
        const k = n - 1 - Math.round(o + m * P);
        if (k < 0) break;
        s += w * (scratch[k] + (k > 0 ? 0.5 * scratch[k - 1] : 0) + (k < n - 1 ? 0.5 * scratch[k + 1] : 0));
        w *= 0.85;
      }
      sum += s; sum2 += s * s;
      if (s > bestS) { bestS = s; bestO = o; }
    }
    // Only a clear peak moves the oscillator: in a break (no kick) the comb finds noise, and following it made
    // the beats uneven. The oscillator then runs on at the tempo it had.
    const mean = sum / steps, sd = Math.sqrt(Math.max(1e-12, sum2 / steps - mean * mean));
    const clear = smoothstep(1.8, 3, (bestS - mean) / sd);
    // The last beat was bestO steps (and half a step, the step's middle) ago, plus what has elapsed in the
    // current step: so the phase now is that time over the beat's length.
    const err = wrap(TAU * ((bestO + 0.5) * BIN_S + binT) / periodTo - phase);
    // A small error is followed at once (half of it, spread over the next frames). Once locked (small errors a
    // second running), a large one only after it has held for a second and a half: the track's breaks put their
    // low notes off the beat, and following those pulled the beats uneven. Nothing is corrected in a break.
    let gainE = 0.5 * clear * smoothstep(-0.1, -0.05, loudFast - loudRef);
    if (Math.abs(err) >= 0.9) {
      if (lockRun >= 4) {
        if (bigCount > 0 && Math.abs(wrap(err - bigErr)) < 0.5) bigCount++;
        else { bigErr = err; bigCount = 1; }
        if (bigCount < 6) gainE = 0; else { bigCount = 0; lockRun = 0; }
      } else if (gainE > 0) lockRun = 0;
    } else {
      bigCount = 0;
      if (gainE > 0.2) lockRun++;
    }
    pending = err * gainE;
  }

  /**
   * Per frame.
   * @param {number} dt seconds
   * @param {Uint8Array|null} data the analyser's byte frequency data this frame, or null when not playing
   * @param {object} o
   * @param {number} o.scale     0..1, how much of the groove this part of the page allows
   * @param {number} [o.latency] s from the analyser to the speakers, less a frame (the beat is shown as heard)
   * @param {number} [o.gain]    the volume before the analyser (main.js's gain node), taken back out of its levels
   */
  function update(dt, data, { scale = 1, latency = 0, gain = 1 } = {}) {
    dt = clamp(dt || 0, 0, 0.1);
    out.beat = out.bar = out.surge = false;
    frameDt += (dt - frameDt) * 0.05;
    const playing = !!data && !reducedMotion && frameDt < 1 / MIN_FPS;

    if (playing) {
      let low = 0;
      for (let i = 0; i < LOW_BINS; i++) low += data[i];
      // The byte data is in decibels (the analyser's -100..-30 dB over 0..255): the page's volume (its fades, and
      // quieter behind copy) is taken back out, so neither reads as the music getting louder.
      const vol = 20 * Math.log10(Math.max(gain, 0.02)) / 70;
      low = low / (LOW_BINS * 255) - vol;
      // The rise since the last frame happened, on average, halfway through it: it goes in that step (at a low
      // frame rate, putting it at the frame's start had the beats shown early, 150 ms at 10 fps).
      const rise = prevLow >= 0 ? Math.max(0, low - prevLow) : 0;
      prevLow = low;
      let mid = binT + dt / 2, placed = false;
      binT += dt;
      while (binT >= BIN_S) {
        if (!placed && mid < BIN_S) { binAcc += rise; placed = true; }
        push(binAcc); binAcc = 0; binT -= BIN_S; mid -= BIN_S;
      }
      if (!placed) binAcc += rise;
      // The bass against its own level: the track's breaks (the kick gone, about 10 dB down in these bins) calm
      // the groove, held against a reference that rises in seconds but falls over half a minute; and the bass
      // coming back, against a slower average, is a surge. Both settle quickly at first (the music's fade in).
      playT += dt;
      if (loudSlow < 0) { loudSlow = loudFast = loudRef = low; surgeWait = 8; }
      const early = playT < 8;
      loudSlow += (low - loudSlow) * (1 - Math.exp(-dt / (early ? 1 : 5)));
      loudFast += (low - loudFast) * (1 - Math.exp(-dt / 0.35));
      loudRef += (loudFast - loudRef) * (1 - Math.exp(-dt / (early ? 1 : loudFast > loudRef ? 3 : 25)));
      surgeWait = Math.max(0, surgeWait - dt);
      if (loudFast - loudSlow > 0.1 && surgeWait === 0 && conf > 0.4) { out.surge = true; surgeWait = 10; }
      sinceAnalyse += dt;
      if (sinceAnalyse >= ANALYSE_EVERY && filled >= MIN_HISTORY) { sinceAnalyse = 0; analyse(); }
      active = true;
    } else {
      prevLow = -1;
      confTo = 0;
    }

    // Ease the confidence and the beat's length; advance the oscillator with a share of the pending correction.
    // The correction's own speed eases in and out too, so the oscillator's speed never steps (a step showed as a
    // small kick in the sway each time the beat was read).
    conf += (confTo - conf) * (1 - Math.exp(-dt / 0.8));
    period += (periodTo - period) * (1 - Math.exp(-dt / 0.5));
    corrRate += (pending / 0.3 - corrRate) * (1 - Math.exp(-dt / 0.12));
    const slice = corrRate * dt;
    pending -= slice;
    phase += TAU * dt / period + slice;
    const beatIndex = Math.floor(phase / TAU);
    if (beatIndex !== lastBeat) {
      lastBeat = beatIndex;
      out.beat = playing && conf > 0.3;
      out.bar = out.beat && ((beatIndex % 4) + 4) % 4 === 0;
    }
    if (phase > 1e6) { phase -= TAU * 4 * 1000; lastBeat = Math.floor(phase / TAU); } // keep it small (bars stay whole)

    const level = playing ? clamp(1.05 + 6 * (loudFast - loudRef), 0.25, 1.1) : 0;
    const target = playing ? conf * clamp(scale, 0, 1) * level : 0;
    amount += (target - amount) * (1 - Math.exp(-dt / (target > amount ? RISE_TAU : FALL_TAU)));
    if (!playing && amount < 1e-4) { amount = 0; if (active) reset(); }
    out.amount = amount;

    if (amount === 0) { out.x = out.y = out.z = out.shoulder = 0; return out; }
    // Shown as heard: the analyser runs ahead of the speakers.
    const p = phase - TAU * clamp(latency, 0, 0.3) / period;
    // The nod: lowest just after the beat, rising between; mostly a dip below where the head rests.
    const c = 0.5 + 0.5 * Math.cos(p - 0.3);
    const nod = c * c - 0.2;
    // The sway: to one side on one beat, the other on the next (its turns fall on the beats, as the nod's lows).
    const sway = Math.cos(p / 2);
    const d2r = Math.PI / 180;
    const right = SWAY_DEG * d2r * sway * amount;
    out.x = NOD_DEG * d2r * nod * amount;           // + is down (main.js: the cursor below the middle lowers the head)
    out.y = -right / 2.5;                            // as main.js's looks: right turns y by -1/2.5 and z by -1
    out.z = -right;
    const s = 0.5 + 0.5 * Math.cos(p - 0.75);        // the shoulders, a moment after the head
    out.shoulder = -SHOULDER_DIP * (s * s - 0.35) * amount;
    return out;
  }

  // Music stopped and the groove faded: forget the tempo, so the next start finds it afresh.
  function reset() {
    active = false;
    onset.fill(0); at = 0; filled = 0; binT = 0; binAcc = 0;
    conf = confTo = 0; pending = 0; corrRate = 0; sinceAnalyse = 0; disagree = 0; loudSlow = -1; surgeWait = 0; playT = 0; bigCount = 0; lockRun = 0;
  }

  // Console: window.__headGroove.status
  window.__headGroove = {
    get status() { return { bpm: +(60 / period).toFixed(1), conf: +conf.toFixed(2), amount: +amount.toFixed(2) }; },
  };

  return { update, out };
}
