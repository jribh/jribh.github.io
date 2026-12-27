// A film played without a <video>: its file is read here and its pictures decoded one by one (WebCodecs). For the times the
// browser won't let a video start by itself: Safari refuses even a silent one in Low Power Mode, and with it went the head's
// coming up, its breath, the wind and the turn at Contact. A decoder has no such rule.
//
// It stands in for the video element in scene.js, so it has as much of one as that uses (play, pause, currentTime,
// requestVideoFrameCallback, ...). Its picture is `shot` (gl.js upload). It reads our own films only: one track, its index (moov) first.
const AHEAD = 0.13;     // s of pictures kept ready (4 to 8 of them, each up to 9 MB)
const IN_WORK = 8;      // samples given to the decoder at most: it needs some ahead of the one it shows
const GAP = 0.25;       // s: after a longer hold-up it goes on by this much, not by all that was missed

export const canDecode = () => typeof VideoDecoder === 'function' && typeof EncodedVideoChunk === 'function';

/** The film in an MP4: how its decoder is set up, and its samples in the order they are decoded (at, size: bytes; t: s; key). */
export function readFilm(bytes) {
  const d = new DataView(bytes), name = (at) => String.fromCharCode(d.getUint8(at), d.getUint8(at + 1), d.getUint8(at + 2), d.getUint8(at + 3));
  const boxes = {};
  (function walk(from, to) {
    for (let at = from; at + 8 <= to;) {
      const size = d.getUint32(at), type = name(at + 4);
      if (size < 8) return;
      if (['moov', 'trak', 'edts', 'mdia', 'minf', 'stbl'].includes(type)) walk(at + 8, at + size);
      else boxes[type] ??= at + 8;
      at += size;
    }
  })(0, bytes.byteLength);
  const u = (box, i) => d.getUint32(boxes[box] + 4 * i); // (a box's i-th number; the first is its version and flags)

  const entry = boxes.stsd + 8, kind = name(entry + 4), codedWidth = d.getUint16(entry + 32), codedHeight = d.getUint16(entry + 34);
  let description = null;
  for (let at = entry + 86, end = entry + d.getUint32(entry); at < end; at += d.getUint32(at)) if (/^(avcC|hvcC)$/.test(name(at + 4))) description = new Uint8Array(bytes, at + 8, d.getUint32(at) - 8);
  const hex = (v) => v.toString(16).padStart(2, '0');
  const codec = kind === 'avc1' ? `avc1.${[1, 2, 3].map((i) => hex(description[i])).join('')}` : `hvc1.1.6.L${description[12]}.B0`;

  const scale = u('mdhd', 3), count = u('stsz', 2), skipped = boxes.elst ? u('elst', 3) : 0;
  const keys = new Set(Array.from({ length: u('stss', 1) }, (_, i) => u('stss', 2 + i) - 1));
  // (Runs of samples alike: how long each takes, how far after its decoding it shows.)
  const runs = (box) => { const out = []; for (let r = 0; r < u(box, 1); r++) for (let n = u(box, 2 + 2 * r); n > 0; n--) out.push(d.getInt32(boxes[box] + 4 * (3 + 2 * r))); return out; };
  const lasts = runs('stts'), later = boxes.ctts ? runs('ctts') : [];
  const samples = [];
  let time = 0;
  for (let chunk = 0, run = 0; chunk < u('stco', 1); chunk++) {
    if (run + 1 < u('stsc', 1) && u('stsc', 2 + 3 * (run + 1)) === chunk + 1) run++;
    let at = u('stco', 2 + chunk);
    for (let n = u('stsc', 3 + 3 * run); n > 0; n--) {
      const i = samples.length, size = u('stsz', 1) || u('stsz', 3 + i);
      samples.push({ at, size, t: (time + (later[i] || 0) - skipped) / scale, key: keys.has(i) });
      at += size; time += lasts[i];
    }
  }
  if (samples.length !== count) throw new Error('film not understood');
  return { config: { codec, codedWidth, codedHeight, description }, samples, each: lasts[0] / scale, seconds: time / scale };
}

/** Whether the first `have` bytes hold the whole of its index. */
function indexIn(bytes, have) {
  const d = new DataView(bytes);
  for (let at = 0; at + 8 <= have; at += Math.max(8, d.getUint32(at))) if (d.getUint32(at + 4) === 0x6d6f6f76) return at + d.getUint32(at) <= have;
  return false;
}

/** urls: the film, in the order to try. */
export class DecodedFilm extends EventTarget {
  loop = false; paused = true; ended = false; seeking = false; shot = null; currentSrc = '';
  #urls; #film = null; #bytes = null; #loading = null; #line = new AbortController(); #gone = false;
  #decoder = null; #next = 0; #pass = 0; #given = 0; #from = 0; #flushed = false; #failedAt = -1e9;
  #ready = []; #calls = []; #at = 0; #was = 0; #raf = 0; #shown = 0; #have = 0;

  constructor(urls) { super(); this.#urls = urls; }

  get isConnected() { return !this.#gone; }
  get readyState() { return this.shot ? 4 : this.#film ? 1 : 0; }
  get videoWidth() { return this.#film?.config.codedWidth || 0; }
  get videoHeight() { return this.#film?.config.codedHeight || 0; }
  get buffered() { const f = this.#film; return { length: f ? 1 : 0, end: () => f.seconds }; }
  get currentTime() { return this.#film && this.loop ? this.#at % this.#film.seconds : this.#at; }
  set currentTime(t) { this.#at = t; this.ended = false; if (this.#film) this.#restart(); }

  /** Fetches it, until it can be played on without a stop: the rest comes as it plays. */
  load() { this.#loading ??= this.#load(); this.#loading.catch(() => {}); return this.#loading; }
  async #load() {
    let why;
    for (const url of this.#urls) {
      try {
        const r = await fetch(url, { signal: this.#line.signal });
        if (!r.ok) throw new Error(`${r.status}`);
        await this.#take(r, url);
        return;
      } catch (e) { why = e; if (this.#gone) break; }
    }
    throw new DOMException(String(why?.message || why), 'NotSupportedError');
  }

  /** Takes its bytes in as they come. Done once enough of it is here. */
  async #take(r, url) {
    const all = !r.headers.get('content-encoding') && +r.headers.get('content-length') || 0;
    if (!all || !r.body) { const bytes = await r.arrayBuffer(); this.#have = bytes.byteLength; await this.#open(bytes, url); this.dispatchEvent(new Event('canplaythrough')); return; }
    const bytes = new ArrayBuffer(all), into = new Uint8Array(bytes), reader = r.body.getReader(), from = performance.now();
    this.#have = 0;
    await new Promise((enough, fail) => {
      const more = async () => {
        for (;;) {
          const { done, value } = await reader.read();
          if (value) { into.set(value, this.#have); this.#have += value.length; }
          if (this.#gone) throw new Error('gone');
          if (done && this.#have < all) throw new Error('cut short');
          if (!this.#film && indexIn(bytes, this.#have)) await this.#open(bytes, url);
          if (done) { if (!this.#film) throw new Error('film not understood'); if (this.#decoder) this.#feed(); enough(); this.dispatchEvent(new Event('canplaythrough')); return; }
          if (!this.#film) continue;
          if (this.#decoder) this.#feed();
          const { seconds } = this.#film, share = this.#have / all, at = this.currentTime;
          if (share > at / seconds && (performance.now() - from) / 1000 * (1 - share) / share < 0.7 * (seconds - at)) enough();
        }
      };
      more().catch((e) => { fail(e); if (this.#film && !this.#gone) { this.pause(); this.dispatchEvent(Object.assign(new Event('error'), { why: e })); } });
    });
  }
  async #open(bytes, url) {
    const film = readFilm(bytes);
    if (!(await VideoDecoder.isConfigSupported(film.config)).supported) throw new Error(`no ${film.config.codec}`);
    if (this.#gone) throw new Error('gone');
    this.#bytes = bytes; this.#film = film; this.currentSrc = url;
    this.dispatchEvent(new Event('loadedmetadata'));
  }

  async play() {
    this.paused = false;
    await this.load();
    if (this.paused || this.#gone) throw new DOMException('paused', 'AbortError');
    if (this.ended) { this.#at = 0; this.ended = false; this.#restart(); } else if (!this.#decoder) this.#restart();
    this.#was = performance.now();
    this.#raf ||= requestAnimationFrame(this.#tick);
  }
  pause() { this.paused = true; cancelAnimationFrame(this.#raf); this.#raf = 0; }
  requestVideoFrameCallback(call) { this.#calls.push(call); }
  remove() {
    if (this.#gone) return;
    this.#gone = true;
    this.pause();
    this.#line.abort();
    this.#drop();
    this.shot?.close();
    this.shot = this.#bytes = null; this.#calls = [];
  }

  #drop() {
    if (this.#decoder && this.#decoder.state !== 'closed') this.#decoder.close();
    this.#decoder = null;
    for (const f of this.#ready) f.close();
    this.#ready = [];
  }
  /** A new decoder, from the last whole picture before the time it is at. */
  #restart() {
    this.#drop();
    const { samples, seconds, config, each } = this.#film, t = this.currentTime;
    this.#pass = this.loop ? Math.floor(this.#at / seconds) : 0;
    this.#next = samples.reduce((best, s, i) => (s.key && s.t <= t + each / 2 ? i : best), 0);
    this.#from = this.#at - each / 2;
    this.#given = 0; this.#flushed = false;
    const decoder = this.#decoder = new VideoDecoder({
      output: (f) => {
        if (decoder !== this.#decoder) { f.close(); return; }
        this.#given--;
        if (f.timestamp / 1e6 < this.#from) f.close();
        else { this.#ready.push(f); this.#ready.sort((a, b) => a.timestamp - b.timestamp); }
        this.#feed();
      },
      error: (e) => { if (decoder === this.#decoder) this.#failed(e); },
    });
    decoder.configure(config);
    // (Pictures shown before that whole one but stored after it lean on ones before it, which this decoder never saw.)
    this.#feed(samples[this.#next].t);
  }
  /** Once, a new one (the system takes a decoder back from a page left in the background); again soon after, it can't be. */
  #failed(e) {
    const now = performance.now(), again = now - this.#failedAt < 5000;
    this.#failedAt = now;
    this.#drop();
    if (!again) { try { this.#restart(); return; } catch (x) { e = x; this.#drop(); } }
    this.pause();
    this.dispatchEvent(Object.assign(new Event('error'), { why: e }));
  }
  #wholeAt = -1;
  #feed(whole) {
    const { samples, seconds, each } = this.#film, d = this.#decoder;
    if (whole !== undefined) this.#wholeAt = this.#pass * seconds + whole;
    while (d.state === 'configured' && this.#ready.length < AHEAD / each && this.#given < IN_WORK) {
      if (this.#next === samples.length) {
        if (!this.loop) { if (!this.#flushed) { this.#flushed = true; d.flush().catch(() => {}); } return; }
        this.#next = 0; this.#pass++;
      }
      if (samples[this.#next].at + samples[this.#next].size > this.#have) return; // (not here yet: #take goes on)
      const s = samples[this.#next++], t = this.#pass * seconds + s.t;
      if (t < this.#wholeAt - each / 2) continue;
      this.#given++;
      d.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: Math.round(t * 1e6), data: new Uint8Array(this.#bytes, s.at, s.size) }));
    }
  }
  #tick = (now) => {
    this.#raf = 0;
    if (this.paused || this.#gone) return;
    const { each, seconds, samples } = this.#film, gap = Math.min(GAP, Math.max(0, now - this.#was) / 1000);
    this.#was = now;
    let to = this.#at + gap, next = null;
    while (this.#ready.length && this.#ready[0].timestamp / 1e6 <= to + 1e-4) { next?.close(); next = this.#ready.shift(); }
    // (The time waits for a picture that is late.)
    if (!this.#ready.length && !this.#flushed) to = Math.min(to, next ? next.timestamp / 1e6 + each : this.shot ? Math.max(this.#at, this.#shown + each) : this.#at);
    this.#at = to;
    if (next) {
      this.shot?.close();
      this.shot = next;
      this.#shown = next.timestamp / 1e6;
      const calls = this.#calls, mediaTime = this.loop ? this.#shown % seconds : this.#shown;
      this.#calls = [];
      this.#feed();
      if (!this.loop && this.#shown >= samples.length * each - 1.5 * each) this.ended = true;
      for (const call of calls) call(now, { mediaTime });
    }
    if (this.ended) this.pause(); else if (!this.paused) this.#raf ||= requestAnimationFrame(this.#tick);
  };
}
