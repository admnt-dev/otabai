// ---------------------------------------------------------------------------
// Everything you hear, synthesised. No samples, no files.
//
//   engine  your clips when loaded (engine-clips.js). Until then a quiet synth fallback:
//           two banks of harmonics of the 720° cycle (on-load growl, off-load burble)
//           > waveshaper > exhaust/intake resonances > load-following low-pass
//   wind    stereo pink noise, two bands, ~speed², own volume, buffets, ducks under the engine
//   road    tyre hum + sawtooth rumble strip
//   heart   muffled double thump
//   one-shots: shift pop, overrun crackle, overhead whoosh, cat's eye, graze, crash, slide
// ---------------------------------------------------------------------------
import { TUNING as T } from './tuning.js';
import { ClipEngine, SETS, holdAt } from './engine-clips.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Audio {
  constructor() { this.ctx = null; this.clips = {}; this.clipSet = 's1k'; }
  /** Hand over decoded clips, { slot: buffer }. Another set replaces the current one. Works before audio is unlocked. */
  setClips(set, bufs) {
    if (set !== this.clipSet) { this.clipSet = set; this.clips = {}; this.sampler?.use(set); }
    for (const k in bufs) { this.clips[k] = bufs[k]; this.sampler?.setClip(k, bufs[k]); }
  }
  clearClips() { for (const k in this.clips) this.sampler?.setClip(k, null); this.clips = {}; }
  /** Clips carry the engine as soon as one loop is there. */
  get sampled() { return Object.keys(this.clips).some((k) => SETS[this.clipSet].slots[k].loop); }
  /** Loudness of the synth: silent with clips or when muted. */
  get synth() { return this.sampled || !T.engineFallback ? 0 : T.fallbackVolume; }
  get ready() { return !!this.ctx && this.ctx.state === 'running'; }

  /** Call from any user gesture. Safe to call repeatedly. */
  unlock() {
    if (!this.ctx) { try { this.build(); } catch (e) { console.warn('audio unavailable', e); this.unlock = () => {}; return; } }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  suspend(yes) { if (this.ctx) yes ? this.ctx.suspend() : this.ctx.resume(); }

  noise(secs, pink) {
    const c = this.ctx, n = Math.floor(secs * c.sampleRate), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (pink) { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22; } else d[i] = w; }
      const x = Math.min(4000, n >> 2);                               // crossfade the seam so the loop never clicks
      for (let i = 0; i < x; i++) { const t = i / x; d[i] = d[i] * Math.sqrt(t) + d[n - x + i] * Math.sqrt(1 - t); }
    }
    b.loopLen = secs - 4000 / c.sampleRate; return b;
  }
  loop(buf, out, rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = buf.loopLen; s.playbackRate.value = rate; s.connect(out); s.start(); return s; }
  gain(v, out) { const g = this.ctx.createGain(); g.gain.value = v; if (out) g.connect(out); return g; }
  filt(type, f, q, out, g = 0) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; if (out) b.connect(out); return b; }
  pan(p, out) { const n = this.ctx.createStereoPanner(); n.pan.value = p; n.connect(out); return n; }
  set(param, v, tc = 0.03) { param.setTargetAtTime(v, this.ctx.currentTime, tc); }

  build() {
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 8; lim.attack.value = 0.003; lim.release.value = 0.16; lim.knee.value = 8;
    this.master = this.gain(0, lim);
    // The compressor lets the first few milliseconds of a hit through. This rounds them off, and leaves everything under 0.7 exactly as it is.
    const safe = c.createWaveShaper(), sc = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = (i / 2048 - 1) * 4, a = Math.abs(x); sc[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); } safe.curve = sc; safe.oversample = '2x'; this.out = safe; safe.connect(c.destination); lim.connect(this.gain(0.25, safe));
    this.white = this.noise(2.3, false); this.pink = this.noise(5.1, true);

    // Riding, everything passes straight through (dry). After a crash it goes through a low-pass instead, like a head full of cotton (dull).
    this.bus = this.gain(1); this.dry = this.gain(1, this.master); this.dull = this.gain(0, this.master); this.muffle = this.filt('lowpass', 9000, 0.6, this.dull); this.bus.connect(this.dry); this.bus.connect(this.muffle); this.fx = this.gain(1, this.master); this.slow = 1;

    // --- engine
    this.helmet = this.filt('lowpass', 20000, 0.5, this.bus); this.under = this.gain(1, this.helmet);   // the engine through a helmet at speed
    // Pinned at high revs the top of the engine, scream and blower whine, also takes a second way round the helmet. Silent the rest of the time.
    this.raw = this.gain(1, this.under); this.scream = this.gain(0, this.bus); const air = this.filt('highshelf', 6000, 0.7, this.scream, 3), whine = this.filt('peaking', 3600, 0.9, air, 6), sh = this.filt('highpass', 1500, 0.6, whine); this.raw.connect(sh);
    this.sampler = new ClipEngine(c, this.raw); this.sampler.use(this.clipSet); for (const k in this.clips) this.sampler.setClip(k, this.clips[k]);
    this.eng = this.gain(0, this.raw); this.cut = this.gain(1, this.eng);
    this.lp = this.filt('lowpass', 2000, 0.6, this.cut);
    const p3 = this.filt('peaking', 2900, 1.2, this.lp, 4), p2 = this.filt('peaking', 1150, 1.1, p3, 5), p1 = this.filt('peaking', 340, 1, p2, 6);
    const hp = this.filt('highpass', 45, 0.7, p1);
    const wave = (roll, crank, half) => {
      const N = 64, re = new Float32Array(N), im = new Float32Array(N);
      for (let n = 1; n < N; n++) {
        const a = (n % 4 === 0 ? Math.pow(n / 4, -roll) : n % 2 === 0 ? crank * Math.pow(n / 2, -roll * 0.75) : half * Math.pow(n, -roll * 0.6)), ph = n * n * 0.37;
        re[n] = a * Math.cos(ph); im[n] = a * Math.sin(ph);
      }
      return c.createPeriodicWave(re, im);
    };
    const onW = wave(0.62, 0.5, 0.2), offW = wave(1.35, 0.75, 0.42);
    const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; curve[i] = Math.tanh(x * 2.2 + 0.18) - Math.tanh(0.18); }
    this.voices = [-1, 1].map((side) => {
      const p = this.pan(side * 0.32, hp), sh = c.createWaveShaper(); sh.curve = curve; sh.oversample = '2x'; sh.connect(p);
      const drive = this.gain(0.8, sh), on = this.gain(0, drive), off = this.gain(0.3, drive);
      const mk = (w, g) => { const o = c.createOscillator(); o.setPeriodicWave(w); o.detune.value = side * 5; o.connect(g); o.start(); return o; };
      return { drive, on, off, a: mk(onW, on), b: mk(offW, off) };
    });
    this.sub = c.createOscillator(); this.subG = this.gain(0, this.cut); this.sub.connect(this.subG); this.sub.start();
    this.inF = this.filt('bandpass', 900, 1.6, null); this.inG = this.gain(0, this.cut); this.inF.connect(this.inG); this.loop(this.white, this.inF);

    // --- the blower: an impeller geared to turn 9.2 times for every turn of the crank. Two clean tones and a thread of air at the same pitch, straight past the helmet.
    this.sc = this.gain(0, this.bus); this.scTone = this.gain(0.8, this.sc); this.scO = [[1, 0.6, 'sine', 0], [1, 0.16, 'triangle', 7], [2, 0.2, 'sine', 0], [3, 0.05, 'sine', 0]].map(([k, g, type, cents]) => { const o = c.createOscillator(); o.type = type; o.detune.value = cents; o.connect(this.gain(g, this.scTone)); o.start(); return { o, k }; });
    this.scAir = this.gain(0.9, this.sc); this.scF = this.filt('bandpass', 1500, 14, this.scAir); this.loop(this.white, this.scF); this.boost = 0;

    // --- wind: a low body and a hiss, each a touch different per ear
    this.wind = this.gain(0, this.bus); this.windPan = this.pan(0, this.wind);
    this.wLo = this.filt('bandpass', 300, 0.55, this.windPan); this.wHi = this.filt('bandpass', 1800, 0.5, null); this.wHiG = this.gain(0.4, this.windPan); this.wHi.connect(this.wHiG);
    const wHp = this.filt('highpass', 90, 0.5, null); wHp.connect(this.wLo); wHp.connect(this.wHi); this.loop(this.pink, wHp);

    // --- road
    this.road = this.gain(0, this.bus); this.rdF = this.filt('bandpass', 200, 0.9, this.road); this.loop(this.pink, this.rdF, 0.7);
    this.rum = this.gain(0, this.bus); const rl = this.filt('lowpass', 900, 0.8, this.rum), rs = c.createWaveShaper(); rs.curve = curve; rs.connect(rl);
    this.rumO = c.createOscillator(); this.rumO.type = 'sawtooth'; const ro = this.gain(1.4, rs); this.rumO.connect(ro); this.rumO.start(); const rn = this.gain(0.5, rs); this.loop(this.pink, rn);
    // --- tyre slip and crash slide share a grinder
    this.grind = this.gain(0, this.master); this.grF = this.filt('bandpass', 1300, 1.1, this.grind); const gr2 = this.filt('peaking', 3400, 5, this.grF, 14); this.grSrc = this.loop(this.white, gr2, 0.8); const gr3 = this.filt('lowpass', 420, 0.8, this.grind); this.grLow = this.loop(this.white, gr3, 0.5);
    this.sq = this.gain(0, this.master); const sqF = this.filt('bandpass', 1050, 9, this.sq); this.loop(this.white, sqF);

    // --- sirens: two, for the two nearest cruisers
    this.sirens = [0, 1].map((i) => { const pan = this.pan(0, this.bus), out = this.gain(0, pan), lp = this.filt('lowpass', 3000, 0.7, out), horn = this.filt('peaking', 1300, 1.1, lp, 7), hp = this.filt('highpass', 420, 0.7, horn), o = c.createOscillator(), o2 = c.createOscillator(); o.type = 'square'; o2.type = 'sawtooth'; o.connect(this.gain(0.5, hp)); o2.connect(this.gain(0.35, hp)); o2.detune.value = 6; o.start(); o2.start(); return { pan: pan.pan, out: out.gain, lp: lp.frequency, o: o.frequency, o2: o2.frequency, at: i * 1.7, near: 0 }; });
    this.nextBeat = 0; this.nextCrackle = 0; this.buff = 0; this.buffT = 0;
  }

  /**
   * Sirens of the two nearest cruisers after you. l: [{ g: metres ahead, x: metres right, v: closing speed }]. The pitch moves with the closing speed
   * and falls as one goes by. In Tokyo it is the slow rise and fall, on the Autobahn two horn notes in turn, in Dallas a wail that turns to a yelp up close.
   */
  siren(l, n, dt, map, slow) {
    const tokyo = map === 'shuto', two = map === 'bahn';
    if (!this.ready) return; for (let i = 0; i < 2; i++) {
      const s = this.sirens[i], c = i < n ? l[i] : null; if (!c) { this.set(s.out, 0, 0.12); continue; } const far = Math.hypot(c.g, c.x, 3), yelp = !tokyo && far < 45, T1 = two ? 1.5 : tokyo ? 4.6 : yelp ? 0.62 : 3.4; s.at = (s.at + dt * slow / T1) % 1; const up = s.at < 0.42 ? s.at / 0.42 : 1 - (s.at - 0.42) / 0.58, f = (two ? (s.at < 0.5 ? 435 : 580) : tokyo ? 430 + 440 * Math.sin(up * Math.PI / 2) : 620 + 820 * up * up * (3 - 2 * up)) * clamp(343 / (343 - c.v * 1.25), 0.6, 1.7) * (0.6 + 0.4 * slow);
      this.set(s.o, f, 0.02); this.set(s.o2, f, 0.02); this.set(s.lp, 700 + 5200 / (1 + far / 45), 0.06); this.set(s.pan, clamp(c.x / Math.max(6, far) * 1.4, -0.85, 0.85), 0.05); this.set(s.out, T.sirenVolume * 0.48 / (1 + Math.pow(far / 26, 1.25)) * (c.g < 0 ? 0.85 : 1), 0.06);
    }
  }
  /** The phone: spotted (two quick high notes), escaped (a rising three), anything else a tick. */
  chirp(kind) {
    const g = 0.10 * Math.max(0.3, T.sirenVolume); if (kind === 'spotted' || kind === 'again') for (const at of [0, 0.11, ...(kind === 'spotted' ? [0.30, 0.41] : [])]) this.tone({ f: 2093, f2: 2093, g, a: 0.003, d: 0.07, at, type: 'triangle' }); else if (kind === 'escaped') [1047, 1319, 1568].forEach((f, i) => this.tone({ f, f2: f, g, a: 0.004, d: 0.22, at: i * 0.10, type: 'triangle' })); else this.tone({ f: 1397, f2: 1397, g: g * 0.6, a: 0.003, d: 0.08, type: 'triangle' });
  }
  /** Someone goes by. e: side they are on, gap in metres, rel m/s, eta seconds until level with you, big for lorries, from: 1 when they come from ahead. */
  whoosh(e) {
    const k = T.whooshVolume * Math.min(1.35, Math.pow(e.rel / 42, 1.15)) * Math.pow(Math.max(0.05, 1 - e.gap / 3.8), 1.6); if (!this.ready || k < 0.01) return;
    const c = this.ctx, t = c.currentTime, hit = t + e.eta, hold = Math.min(0.26, e.len / e.rel * 0.6), end = hit + 0.38 + hold, m = Math.min(0.42, e.rel / 343 * 1.7), hi = 1 / (1 - m), lo = 1 / (1 + m), drop = 0.028 + hold * 0.35;      // m: how far the pitch falls, a good half more than nature
    const p = this.pan(0, this.fx), out = this.gain(0, p), g = out.gain, side = e.side; p.pan.setValueAtTime(-side * 0.35 * e.from, t); p.pan.linearRampToValueAtTime(side * 0.25, hit - 0.02); p.pan.linearRampToValueAtTime(side * 0.95, hit + 0.05 + hold * 0.5); p.pan.linearRampToValueAtTime(side * 0.7, end);
    g.setValueAtTime(0.0004, t); g.exponentialRampToValueAtTime(Math.max(0.001, 0.22 * k), hit - Math.min(0.05, e.eta * 0.4)); g.exponentialRampToValueAtTime(Math.max(0.002, k), hit + 0.012); g.setTargetAtTime(0, hit + 0.02 + hold * 0.5, 0.075 + hold * 0.25);
    const fall = (q, f) => { q.setValueAtTime(f * hi, t); q.setValueAtTime(f * hi, hit - drop * 0.5); q.exponentialRampToValueAtTime(f * lo, hit + drop); q.exponentialRampToValueAtTime(f * lo * 0.72, end); }, B = e.big ? 0.62 : 1;
    for (const [type, f, q, v] of [['bandpass', 760 * B, 0.75, 1.5], ['bandpass', 2300 * B, 0.9, 0.55], ['lowpass', 210 * B, 0.7, 0.9]]) { const s = c.createBufferSource(), b = this.filt(type, f, q, this.gain(v, out)); s.buffer = this.white; s.connect(b); fall(b.frequency, f); s.start(t, Math.random()); s.stop(end + 0.1); }
    const o = c.createOscillator(); o.type = 'sawtooth'; const b = this.filt('lowpass', 700 * B, 0.8, this.gain(0.10, out)); o.connect(b); fall(o.frequency, e.big ? 74 : 128); o.start(t); o.stop(end + 0.1);      // tyres and engine under the air
  }

  // Short filtered noise hit.
  hit({ type = 'bandpass', f = 1000, f2 = f, q = 1, g = 0.5, a = 0.002, d = 0.1, pan = 0, rate = 1, at = 0 }) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(); s.buffer = this.white; s.playbackRate.value = rate;
    const e = this.gain(0, this.pan(pan, this.fx)), b = this.filt(type, f, q, e);
    b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + a + d);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0004, t + a + d);
    s.connect(b); s.start(t, Math.random() * 1.2); s.stop(t + a + d + 0.05);
  }
  tone({ f = 60, f2 = f, g = 0.5, a = 0.003, d = 0.2, type = 'sine', at = 0, pan = 0 }) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), e = this.gain(0, this.pan(pan, this.fx)); o.type = type;
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + a); e.gain.exponentialRampToValueAtTime(0.0004, t + a + d);
    o.connect(e); o.start(t); o.stop(t + a + d + 0.05);
  }

  event(e, st) {
    if (!this.ready) return;
    const ev = T.engineVolume * this.synth, cr = T.crashVolume;
    switch (e.type) {
      case 'shift':
        if (e.dir > 0) {
          this.sampler.upshift();
          const t = this.ctx.currentTime, g = this.cut.gain; holdAt(g, t); g.linearRampToValueAtTime(0.12, t + 0.005); g.setTargetAtTime(1, t + Math.max(0.006, T.shiftDip / 1000), 0.006);
          if (e.load > 0.4 && ev > 0) { const k = ev * (0.35 + 0.5 * e.rpm / 14000); this.hit({ f: 420, f2: 130, q: 0.8, g: 0.75 * k, d: 0.09, at: 0.022 }); this.hit({ type: 'highpass', f: 1600, g: 0.16 * k, d: 0.05, at: 0.022 }); this.tone({ f: 120, f2: 48, g: 0.45 * k, d: 0.1, at: 0.02 }); }
        } else if (ev > 0) this.hit({ f: 700, f2: 300, q: 1, g: 0.16 * ev, d: 0.05 });
        break;
      case 'limit': {                                                  // fuel comes back with a dull thud and a spit
        const k = T.engineVolume * T.limiterBounce * (this.sampled ? 1 : this.synth); if (k <= 0) break;
        this.hit({ f: 520, f2: 170, q: 0.9, g: 0.22 * k, d: 0.045, at: e.at }); this.tone({ f: 105, f2: 58, g: 0.16 * k, d: 0.05, at: e.at });
        break;
      }
      case 'pop': if (ev > 0) this.tone({ f: 95, f2: 45, g: 0.4 * ev, d: 0.13 }); break;
      case 'pass': {
        const k = T.passVolume * smooth(st.v * 3.6, 60, 300), big = e.kind === 'bridge';
        if (k > 0.01) { this.hit({ f: big ? 260 : 420, f2: big ? 700 : 1300, q: 0.7, g: (big ? 1.1 : 0.65) * k, a: 0.045, d: big ? 0.34 : 0.16 }); this.tone({ f: big ? 58 : 82, f2: 40, g: (big ? 0.55 : 0.28) * k, a: 0.02, d: big ? 0.3 : 0.12 }); }
        break;
      }
      case 'whoosh': this.whoosh(e); break;
      case 'close': {                                                  // two soft partials, a step higher for every link in the chain
        const k = T.chimeVolume * 0.16, n = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24][Math.min(10, e.combo - 1)], f = 659.3 * Math.pow(2, n / 12); if (k <= 0) break;
        for (const [m, at] of e.split ? [[1, 0.02], [1.5, 0.09]] : [[1, 0.02]]) { this.tone({ f: f * m, g: k, a: 0.004, d: 0.42, at, pan: e.side * 0.2 }); this.tone({ f: f * m * 2.756, g: k * 0.22, a: 0.002, d: 0.12, at, pan: e.side * 0.2 }); }
        break;
      }
      case 'eye': this.hit({ f: 190, f2: 90, q: 1.4, g: 0.3 * T.roadVolume, d: 0.05, pan: e.side * 0.25 }); break;
      case 'land': this.tone({ f: 90, f2: 38, g: 0.6 * e.hit * cr, d: 0.16 }); this.hit({ f: 1500, f2: 500, g: 0.3 * e.hit * cr, d: 0.12, q: 2 }); break;
      case 'graze': this.hit({ f: 2600, f2: 900, q: 1.5, g: 0.8 * cr, d: 0.3, pan: e.side * 0.6 }); this.tone({ f: 130, f2: 50, g: 0.6 * cr, d: 0.16, pan: e.side * 0.4 }); this.ring(0.16, e.side * 0.5); if (e.what !== undefined) this.rasp(e.side, Math.min(1, 0.45 + (e.into || 0) / 9), cr, Math.min(1, st.v / 70)); break;
      case 'crash': this.crash(clamp(e.v / 60, 0.35, 1)); break;
      case 'bounce': {                                                 // body and bike meeting the road, deeper and longer while time is slow
        const s = 0.45 + 0.55 * this.slow, k = clamp(e.hit * 0.11, 0, 0.9) * cr; this.tone({ f: 88 * s, f2: 32, g: k, d: 0.18 / s }); this.hit({ f: (900 + Math.random() * 1400) * s, f2: 260, q: 1.2, g: 0.65 * k, d: 0.12 / s, pan: Math.random() - 0.5 });
        if (e.hit > 3) for (const f of [231, 377, 742, 1490]) this.tone({ f: f * s * (0.9 + Math.random() * 0.2), g: 0.12 * k * (400 / f + 0.3), d: 0.25 / s, type: 'triangle', pan: Math.random() - 0.5 }); break;
      }
    }
  }
  /** Metal dragged along metal or concrete: narrow screaming bands that wander and stop, over a rough rattle. */
  rasp(side, k, cr, fast) {
    const n = 2 + Math.round(3 * k); for (const [f, q, g] of [[1650 + 900 * fast, 9, 0.7], [3300 + 1500 * fast, 12, 0.5], [5400 + 1700 * fast, 7, 0.32]]) for (let i = 0; i < n; i++) this.hit({ f: f * (0.92 + Math.random() * 0.2), f2: f * (0.72 + Math.random() * 0.2), q, g: g * k * cr * (1 - i / n * 0.6), d: 0.09 + Math.random() * 0.10, pan: side * 0.6, at: i * 0.055 }); this.hit({ f: 420, f2: 210, q: 1.1, g: 0.7 * k * cr, d: 0.28, pan: side * 0.5 });
  }
  ring(g, pan = 0) { for (const f of [612, 1187, 1933, 2741, 4120]) this.tone({ f: f * (0.94 + Math.random() * 0.12), g: g * T.crashVolume * (600 / f + 0.15), d: 0.35 + Math.random() * 0.6, pan }); }
  crash(k) {
    const v = T.crashVolume * k, c = this.ctx, t = c.currentTime;
    // the world goes dull within a third of a second and only slowly opens again
    for (const [p, x, tc] of [[this.dry.gain, 0, 0.05], [this.dull.gain, 1.25, 0.05]]) { p.cancelScheduledValues(t); p.setTargetAtTime(x, t, tc); }
    const m = this.muffle.frequency; m.cancelScheduledValues(t); m.setValueAtTime(9000, t); m.exponentialRampToValueAtTime(240, t + 0.4); m.setValueAtTime(240, t + 2.4); m.exponentialRampToValueAtTime(1100, t + 7);
    this.nextBeat = t + 0.55; this.beats = 9;
    // crunch: folding metal, low and dry, then glass
    for (const f of [148, 219, 334, 521]) this.tone({ f: f * (0.94 + Math.random() * 0.12), f2: f * 0.7, g: 0.3 * v, d: 0.22 + Math.random() * 0.3, type: 'sawtooth', pan: Math.random() * 0.6 - 0.3 });
    for (let i = 0; i < 5; i++) this.hit({ f: 500 + Math.random() * 900, f2: 180, q: 2.2, g: 1.1 * v * (1 - i / 7), a: 0.001, d: 0.09, at: i * 0.028 + Math.random() * 0.012, pan: Math.random() * 0.8 - 0.4 });
    for (let i = 0; i < 16; i++) this.hit({ type: 'bandpass', f: 4800 + Math.random() * 5200, q: 14, g: 0.5 * v * (1 - i / 20), d: 0.04 + Math.random() * 0.09, at: 0.06 + i * 0.05 * Math.random() * 2, pan: Math.random() * 1.6 - 0.8 });
    if (T.earRing > 0) { this.tone({ f: 6120, f2: 6040, g: 0.045 * T.earRing * k, a: 0.35, d: 5.5, at: 0.1 }); this.tone({ f: 4370, f2: 4350, g: 0.012 * T.earRing * k, a: 0.5, d: 4, at: 0.1, pan: -0.3 }); }
    this.tone({ f: 110, f2: 26, g: 1.5 * v, d: 0.5 }); this.tone({ f: 55, f2: 24, g: 1.1 * v, d: 0.8 });
    this.hit({ type: 'lowpass', f: 5200, f2: 240, g: 1.4 * v, d: 0.42 }); this.hit({ f: 2300, f2: 1100, q: 2.5, g: 1 * v, d: 0.3, at: 0.05 });
    this.ring(0.3 * k);
    for (let i = 0; i < 9; i++) this.hit({ f: 900 + Math.random() * 3600, q: 5, g: 0.6 * v * (1 - i / 12), d: 0.05 + Math.random() * 0.12, pan: Math.random() * 1.4 - 0.7, at: 0.08 + i * 0.09 * Math.random() * 1.6 });
  }

  /** Back on the bike: cut whatever the crash still had to say and open the ears again. */
  recover() {
    if (!this.ctx) return; const t = this.ctx.currentTime, old = this.fx; old.gain.setTargetAtTime(0, t, 0.012); setTimeout(() => old.disconnect(), 200); this.fx = this.gain(1, this.master);
    for (const [p, x] of [[this.dry.gain, 1], [this.dull.gain, 0]]) { p.cancelScheduledValues(t); p.setTargetAtTime(x, t, 0.015); } this.muffle.frequency.cancelScheduledValues(t);
    this.grind.gain.cancelScheduledValues(t); this.grind.gain.setTargetAtTime(0, t, 0.01); this.slow = 1; this.beats = 0; this.nextBeat = 0; this.lastRpm = 0;
  }

  /** Called every frame with the interpolated state. slide = crash slide speed, m/s. slow = how fast time runs. */
  update(st, dt, slide = 0, slow = 1) {
    this.slow = slow; if (!this.ready) return;
    const now = this.ctx.currentTime, dead = !!st.crashed, kmh = st.v * 3.6;
    this.set(this.master.gain, T.masterVolume, 0.05);

    // engine
    this.lastRpm = dead ? (this.lastRpm || 0) * Math.exp(-(0.7 + 2.8 * slow) * dt) : st.rpm; const rpm = dead ? this.lastRpm * (0.55 + 0.45 * slow) : st.rpm;      // the engine drops in pitch with time itself
    const f0 = Math.max(6, rpm / 120 * T.enginePitch), r = clamp(rpm / 14600, 0, 1.1), load = dead ? 0 : st.fuelCut ? 0.05 : st.throttle * (1 - 0.35 * st.clutch);
    this.load = (this.load ?? 0) + (load - (this.load ?? 0)) * (1 - Math.exp(-22 * dt)); const L = this.load;
    for (const v of this.voices) {
      this.set(v.a.frequency, f0, 0.012); this.set(v.b.frequency, f0, 0.012);
      this.set(v.on.gain, 0.1 + L * 0.95, 0.02); this.set(v.off.gain, 0.55 * (1 - L * 0.75), 0.03);
      this.set(v.drive.gain, (0.55 + 0.75 * L + 0.35 * r) * T.engineGrit, 0.03);
    }
    this.set(this.lp.frequency, 420 + 2600 * r + L * (1500 + 5200 * r), 0.03);
    this.set(this.sub.frequency, f0 * 2, 0.012); this.set(this.subG.gain, (0.4 - 0.22 * r) * (0.4 + 0.6 * L), 0.04);
    this.set(this.inF.frequency, clamp(f0 * 8, 200, 5000), 0.03); this.set(this.inG.gain, L * r * r * 0.32, 0.03);
    this.set(this.eng.gain, dead && rpm < 500 ? 0 : T.engineVolume * this.synth * (0.12 + 0.12 * r + 0.06 * L) * (st.fuelCut ? 1 - 0.7 * T.limiterBounce : 1), st.fuelCut ? 0.006 : 0.025);

    this.sampler.update({ rpm, throttle: dead ? 0 : st.throttle * (1 - 0.35 * st.clutch), limiter: !dead && st.fuelCut, dead, dt });

    // overrun crackle (synth only)
    if (this.synth > 0 && !dead && st.throttle < 0.12 && rpm > 5200 && now > this.nextCrackle) {
      this.nextCrackle = now + 0.03 + Math.random() * 0.22;
      const k = T.engineVolume * this.synth * (0.12 + 0.3 * Math.random()) * smooth(rpm, 5200, 10500);
      this.hit({ f: 300 + Math.random() * 500, f2: 120, q: 0.9, g: k, d: 0.03 + Math.random() * 0.045, pan: Math.random() * 0.3 - 0.15 });
    }

    // Speed puts the exhaust under the helmet: duller and a little further away while the wind comes up.
    const over = dead ? 0 : smooth(kmh, T.windTakeFrom, T.windTakeFull);
    this.set(this.helmet.frequency, 20000 * Math.pow(T.helmetHz / 20000, over), 0.08); this.set(this.under.gain, 1 - T.engineDuck * over, 0.08);
    const pinned = dead || st.fuelCut || st.back > 0 ? 0 : smooth(st.throttle, 0.9, 1) * smooth(rpm, 8200, 12800) ;
    this.set(this.scream.gain, (0.5 + 0.45 * smooth(kmh, 110, 220)) * T.screamBoost * pinned, pinned > 0 ? 0.06 : 0.02);
    // supercharger: boost follows revs and throttle, up in a tenth of a second and gone a little quicker
    const blow = dead || st.back > 0 ? 0 : (0.06 + 0.94 * load) * (0.10 * smooth(rpm, 3000, 8000) + 0.90 * smooth(rpm, 7000, 13600)) * (0.62 + 0.38 * smooth(kmh, 180, 300)); this.boost += (blow - this.boost) * (1 - Math.exp(-(blow > this.boost ? 11 : 17) * dt));
    const spin = clamp(rpm / 60 * 9.2 * T.enginePitch, 60, 4200); for (const { o, k } of this.scO) this.set(o.frequency, spin * k, 0.015); this.set(this.scF.frequency, spin, 0.015);
    this.set(this.sc.gain, T.scWhine * T.engineVolume * 1.1 * this.boost * (this.sampled || this.synth > 0 ? 1 : 0), 0.03);
    const deep = this.deep = dead || st.pitch > 0.1 ? 0 : smooth(Math.abs(st.lean) * 57.3, T.leanTextureFrom, T.leanTextureFrom + 18) * smooth(kmh, 30, 110) * T.leanTexture;

    // wind ~ v^2, calmer and duller behind the screen
    const w = Math.pow(clamp(st.v / 83.3, 0, 1.15), 2), tk = st.tuck, hush = dead ? 0 : st.draft || 0;      // hush: the hole in the air behind a lorry
    this.buffT -= dt; if (this.buffT < 0) { this.buffT = 0.05 + Math.random() * 0.16; this.buff = (Math.random() * 2 - 1) * smooth(kmh, 170, 300) * (1 - tk * 0.5); }
    this.set(this.wind.gain, dead ? w * 0.25 * T.windVolume : T.windVolume * w * 2.2 * (1 + T.windTake * over) * (1 - T.tuckWind * tk) * (1 + 0.12 * deep) * (1 + this.buff * (0.38 + 0.5 * hush)) * (1 - 0.32 * hush), 0.05);
    this.set(this.wLo.frequency, (170 + 420 * w - 110 * tk) * (1 - 0.30 * hush), 0.1); this.set(this.wHi.frequency, 900 + 2600 * w * (1 - 0.45 * tk) * (1 - 0.42 * hush), 0.1); this.set(this.wHiG.gain, 0.2 + 0.75 * w * (1 - 0.6 * tk), 0.1);
    this.set(this.windPan.pan, clamp(-st.lean * 0.4 + this.buff * 0.22, -0.7, 0.7), 0.08);


    // tyres
    const roll = dead ? 0 : smooth(st.v, 1, 70) * (st.pitch > 0.06 ? 0.7 : 1);
    this.set(this.road.gain, T.roadVolume * roll * 1.7 * (1 + 0.7 * deep), 0.05); this.set(this.rdF.frequency, (90 + st.v * 5.2) * (1 - 0.18 * Math.min(1.5, deep)), 0.05);
    this.set(this.rum.gain, dead ? 0 : T.roadVolume * st.onRumble * (0.35 + 0.5 * smooth(st.v, 5, 60)), 0.008); this.set(this.rumO.frequency, clamp(st.v, 4, 95) * 1.0, 0.01);
    this.set(this.sq.gain, dead ? 0 : T.roadVolume * clamp(st.slip * 1.6, 0, 1) * 0.9, 0.03);
    // a tumbling wreck only touches now and then: let each scrape ring on a little
    slide = this.scrape = dead ? Math.max(slide, (this.scrape || 0) * Math.exp(-dt / 0.3)) : slide;
    const lazy = 0.4 + 0.6 * slow; this.set(this.grind.gain, T.crashVolume * Math.sqrt(clamp(slide / 45, 0, 1)) * 1.1, 0.04); this.set(this.grF.frequency, (500 + slide * 26) * lazy, 0.05); this.set(this.grSrc.playbackRate, 0.8 * lazy, 0.05); this.set(this.grLow.playbackRate, 0.5 * lazy, 0.05);

    if (dead && this.beats > 0 && T.heartbeat > 0 && now > this.nextBeat) {      // slow and deep, and slower each time
      const g = T.heartbeat * 1.5 * Math.min(1, this.beats / 5); this.nextBeat = now + 1.02 + (9 - this.beats) * 0.05; this.beats--;
      this.tone({ f: 54, f2: 27, g, a: 0.014, d: 0.24 }); this.tone({ f: 46, f2: 25, g: g * 0.7, a: 0.014, d: 0.26, at: 0.24 });
    }
    // adrenaline
    const fear = Math.max(smooth(kmh, T.heartbeatFrom, T.heartbeatFrom + 90) * 0.75, smooth(st.wobble, 0.2, 0.8)) * (dead ? 0 : 1);
    if (T.heartbeat > 0 && fear > 0.03 && now > this.nextBeat) {
      this.nextBeat = now + 60 / (88 + 72 * fear); const g = T.heartbeat * fear * 1.5;
      this.tone({ f: 62, f2: 38, g, a: 0.012, d: 0.13 }); this.tone({ f: 54, f2: 34, g: g * 0.7, a: 0.012, d: 0.15, at: 0.15 });
    }
  }
}
