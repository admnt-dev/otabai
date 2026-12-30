// ---------------------------------------------------------------------------
// Sample-based engine. A set of loops is pitched to the live rpm and blended with
// equal power, plus one off-throttle one-shot. Knows nothing about the UI.
//
//   loops > equal-power crossfade by rpm > load low-pass > shift cut > presence > out
// ---------------------------------------------------------------------------
import { TUNING as T } from './tuning.js';

// rpm: where the loop sits at playback speed 1. level: how its own pitch drift is ironed out on load.
// rate and joins read TUNING live. joins[i] is the rpm band over which loop i hands over to loop i + 1.
const band = (centre, width) => [centre - width / 2, centre + width / 2];
export const SETS = {
  s1k: {
    slots: { idle: { rpm: 1320, loop: true }, low: { rpm: 2100, loop: true }, high: { rpm: 8800, loop: true, level: 'short' }, decel: { rpm: 8900, rate: () => [8900, 0.7, 1.5] } },
    rate: () => [T.clipRateMin, T.clipRateMax],
    joins: () => [[T.idleBlendRpm * 0.78, T.idleBlendRpm * 1.22], band(T.highBlendRpm, T.highBlendWidth)],
  },
  h2r: {
    slots: { idle: { rpm: 1400, loop: true }, low: { rpm: 3400, loop: true, level: 'track' }, mid: { rpm: 6800, loop: true, level: 'track' }, high: { rpm: 11500, loop: true, level: 'track' }, decel: { rpm: 11500, rate: () => [T.decelRefRpm, T.decelRateMin, T.decelRateMax] } },
    rate: () => [T.h2rRateMin, T.h2rRateMax],
    joins: () => [band(T.h2rLowRpm, T.h2rLowWidth), band(T.h2rMidRpm, T.h2rMidWidth), band(T.h2rHighRpm, T.h2rHighWidth)],
  },
};
/** Which set and slot a file belongs to. The key may sit anywhere in the name, so prefixes are fine. */
export const slotFor = (name) => { const m = /(s1k|h2r)[ _-]?(idle|low|mid|high|decel)/i.exec(name); if (!m) return null; const set = m[1].toLowerCase(), slot = m[2].toLowerCase(); return SETS[set].slots[slot] ? { set, slot } : null; };

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const LEVEL = 0.2;                                          // every clip is matched to this rms

export async function decodeClip(bytes, set, slot) {
  const def = SETS[set].slots[slot];
  // An offline context decodes before the page has had its first click. slice(): decoding empties the buffer.
  const buf = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes.slice(0));
  let ch = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i).slice());
  if (def.loop) {
    // A short loop repeats its own pitch drift several times a second, which reads as a yelp. Iron it flat first.
    if (def.level === 'track' || (def.level && buf.duration < 1.5)) ch = levelPitch(ch, buf.sampleRate, def.rpm, def.level === 'track' ? trackLong : trackShort);
    ch = seamless(ch, buf.sampleRate);
  }
  let sum = 0; for (const d of ch) for (const x of d) sum += x * x;
  const g = LEVEL / Math.max(1e-4, Math.sqrt(sum / (ch.length * ch[0].length)));
  const out = new AudioBuffer({ numberOfChannels: ch.length, length: ch[0].length, sampleRate: buf.sampleRate });
  ch.forEach((d, i) => { for (let j = 0; j < d.length; j++) d[j] *= g; out.copyToChannel(d, i); });
  return out;
}

/** Track the firing frequency near the clip's stated rpm, then resample so it sits exactly there throughout. */
export function levelPitch(ch, sr, rpm, tracker = trackShort) {
  const x = ch[0], base = rpm / 30, { track, W, HOP } = tracker(x, sr, base);
  if (track.length < 3) return ch;
  const med = track.map((_, i) => { const s = track.slice(Math.max(0, i - 1), i + 2).sort((a, b) => a - b); return s[s.length >> 1]; });
  const at = (p) => { const f = clamp((p - W / 2) / HOP, 0, med.length - 1), i = Math.min(med.length - 2, Math.floor(f)); return med[i] + (med[i + 1] - med[i]) * (f - i); };
  const pos = []; for (let p = 1; p < x.length - 3; p += base / at(p)) pos.push(p);
  return ch.map((d) => Float32Array.from(pos, (p) => {
    const i = Math.floor(p), t = p - i, a = d[i - 1], b = d[i], c = d[i + 1], e = d[i + 2];
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - e + t * (3 * (b - c) + e - a)));
  }));
}

/** Strength of one frequency in a Hann-windowed slice (Goertzel). */
function tone(x, a, W, w) {
  const c = 2 * Math.cos(w); let s1 = 0, s2 = 0;
  for (let i = 0; i < W; i++) { const s = x[a + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / W)) + c * s1 - s2; s2 = s1; s1 = s; }
  return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2));
}

/** Longer, noisier clips: score every pitch in every window, then take the smoothest strong path through them. */
function trackLong(x0, sr0, base) {
  const D = 8, sr = sr0 / D, x = new Float32Array(Math.floor(x0.length / D));                 // everything tracked is under 1.8 kHz
  for (let i = 0; i < x.length; i++) { let s = 0; for (let j = 0; j < D; j++) s += x0[i * D + j]; x[i] = s / D; }
  const W = Math.round(0.24 * sr), HOP = Math.round(0.06 * sr), cand = []; for (let r = 0.86; r <= 1.2; r *= 1.004) cand.push(r);
  const back = []; let cost = null;
  for (let a = 0; a + W <= x.length; a += HOP) {
    const s = cand.map((r) => { let v = 0; for (const h of [1, 2, 3, 4]) v += tone(x, a, W, 2 * Math.PI * base * r * h / sr); return v; });
    const top = Math.max(...s), from = [];
    cost = s.map((v, i) => {
      let best = Infinity, bj = i;
      if (cost) for (let j = 0; j < cand.length; j++) { const c = cost[j] + Math.min(0.9, 0.05 * Math.abs(i - j)); if (c < best) { best = c; bj = j; } } else best = 0;
      from.push(bj); return best + 1 - v / top;
    });
    back.push(from);
  }
  if (!cost) return { track: [], W, HOP };
  const track = []; let i = cost.indexOf(Math.min(...cost));
  for (let k = back.length - 1; k >= 0; k--) { track.unshift(base * cand[i]); i = back[k][i]; }
  return { track, W: W * D, HOP: HOP * D };
}

function trackShort(x, sr, base) {
  const W = 4800, HOP = 1200, track = [];
  for (let a = 0; a + W <= x.length; a += HOP) {
    let best = 0, bf = base;
    for (let r = 0.88; r <= 1.12; r += 0.004) {
      let score = 0;
      for (const h of [1, 2]) score += tone(x, a, W, 2 * Math.PI * base * r * h / sr);
      if (score > best) { best = score; bf = base * r; }
    }
    track.push(bf);
  }
  return { track, W, HOP };
}

/** Overlap the tail onto the head where the two line up best, so the loop point has no click and no level dip. */
export function seamless(ch, sr) {
  const x = ch[0], n = x.length, X = Math.floor(Math.min(0.2 * sr, n * 0.2)), search = Math.floor(Math.min(0.05 * sr, n * 0.1));
  let end = n - X, rho = -2;
  for (let e = n - X; e > n - X - search; e--) {
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < X; i += 4) { const a = x[i], b = x[e + i]; ab += a * b; aa += a * a; bb += b * b; }
    const c = ab / Math.sqrt(aa * bb + 1e-12); if (c > rho) { rho = c; end = e; }
  }
  const r = clamp(rho, 0, 1);
  return ch.map((d) => {
    const o = d.slice(0, end);
    for (let i = 0; i < X; i++) { const t = i / X, a = Math.sin(t * Math.PI / 2), b = Math.cos(t * Math.PI / 2); o[i] = (d[i] * a + d[end + i] * b) / Math.sqrt(1 + 2 * a * b * r); }
    return o;
  });
}

/** Equal-power weights for the loops that are present: the squares always add up to 1. */
export function blend(rpm, has, set = 's1k') {
  const { slots, joins } = SETS[set], all = Object.keys(slots).filter((k) => slots[k].loop), J = joins(), w = {};
  for (const k of all) w[k] = 0;
  const on = all.filter((k) => has[k]); if (on.length) w[on[0]] = 1;
  for (let n = 1; n < on.length; n++) {
    const [from, to] = J[all.indexOf(on[n]) - 1], t = clamp((rpm - from) / Math.max(1, to - from), 0, 1);
    for (let i = 0; i < n; i++) w[on[i]] *= Math.cos(t * Math.PI / 2);
    w[on[n]] = Math.sin(t * Math.PI / 2);
  }
  return w;
}

/** Stop a gain where it is right now, so whatever is planned next starts from there and never jumps. */
export const holdAt = (p, t) => { const v = p.value; p.cancelScheduledValues(t); p.setValueAtTime(v, t); };

export class ClipEngine {
  constructor(ctx, out) {
    this.ctx = ctx; this.dest = out; this.set = 's1k'; this.loops = {}; this.buf = {};
    this.presence = ctx.createGain(); this.presence.gain.value = 0; this.presence.connect(out);
    this.cut = ctx.createGain(); this.cut.connect(this.presence);
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.5; this.lp.frequency.value = 5000; this.lp.connect(this.cut);
    this.hot = -9; this.off = true; this.lastDecel = -9; this.load = 0;
  }
  /** True once at least one loop can carry the engine. */
  get active() { return Object.keys(this.loops).length > 0; }

  /** Change to another set of clips. Whatever was playing fades out quickly, so the swap does not click. */
  use(set) { if (set === this.set) return; for (const k in this.buf) this.setClip(k, null); this.set = set; }

  setClip(slot, buffer) {
    const old = this.loops[slot], at = this.ctx.currentTime;
    if (old) { old.g.gain.cancelScheduledValues(at); old.g.gain.setTargetAtTime(0, at, 0.012); old.src.stop(at + 0.08); old.src.onended = () => old.g.disconnect(); delete this.loops[slot]; }
    if (!buffer) { delete this.buf[slot]; return; }
    this.buf[slot] = buffer;
    if (!SETS[this.set].slots[slot].loop) return;
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain(); g.gain.value = 0;
    src.buffer = buffer; src.loop = true; src.connect(g); g.connect(this.lp); src.start();
    this.loops[slot] = { src, g };
  }

  upshift() {
    const t = this.ctx.currentTime, g = this.cut.gain, d = T.shiftDip / 1000; if (d <= 0) return;
    holdAt(g, t); g.linearRampToValueAtTime(0.12, t + 0.005);
    g.setValueAtTime(0.12, t + Math.max(0.005, d - 0.006)); g.linearRampToValueAtTime(1, t + Math.max(0.006, d));
  }

  /** rpm, throttle 0..1, limiter = fuel cut, dead = crashed */
  update({ rpm, throttle, limiter = false, dead = false, dt }) {
    const now = this.ctx.currentTime, set = (p, v, tc) => p.setTargetAtTime(v, now, tc);
    const r = rpm * T.enginePitch, { slots, rate } = SETS[this.set], [lo, hi] = rate(), w = blend(r, this.buf, this.set);
    for (const k in this.loops) {
      const l = this.loops[k];
      set(l.src.playbackRate, clamp(r / slots[k].rpm, lo, hi), 0.012);
      set(l.g.gain, w[k], 0.012);
    }
    this.load += ((dead || limiter ? 0 : throttle) - this.load) * (1 - Math.exp(-16 * dt));
    set(this.lp.frequency, T.clipCoastHz * Math.pow(T.clipOpenHz / T.clipCoastHz, this.load), 0.02);
    const level = dead && rpm < 500 ? 0 : T.engineVolume * (0.62 + 0.38 * this.load) * (limiter ? 1 - 0.7 * T.limiterBounce : 1) * (0.8 + 0.2 * clamp(rpm / 9000, 0, 1));
    set(this.presence.gain, this.active ? level * 1.35 : 0, limiter ? 0.006 : 0.025);

    // Throttle chopped from high rpm: one quiet overrun, faded out again if the throttle comes back.
    if (throttle > 0.6) this.hot = now;
    const closed = throttle < 0.15;
    if (closed && !this.off && !dead && rpm > T.decelFromRpm && now - this.hot < 0.3 && now - this.lastDecel > 0.7) this.overrun(rpm);
    if ((throttle > 0.3 || dead) && this.shot) { this.shot.gain.cancelScheduledValues(now); this.shot.gain.setTargetAtTime(0, now, 0.03); this.shot = null; }
    this.off = closed;
  }
  overrun(rpm) {
    if (!this.buf.decel) return;
    const now = this.ctx.currentTime, s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = this.buf.decel; const [ref, lo, hi] = SETS[this.set].slots.decel.rate();
    // Pitch and loudness both follow the rpm at the moment of the chop: low ones are deeper and barely there.
    s.playbackRate.value = this.lastRate = clamp(rpm / ref, lo, hi); this.lastLevel = clamp((rpm - T.decelFromRpm) / T.decelFadeRpm, 0, 1);
    g.gain.value = 0; g.gain.setTargetAtTime(T.decelVolume * this.lastLevel * T.engineVolume, now, 0.015); s.connect(g); g.connect(this.dest); s.start();
    s.onended = () => g.disconnect(); this.shot = g; this.lastDecel = now; this.fired = (this.fired || 0) + 1;
  }
}

// --- clips stay on this computer between visits, in the browser's own storage ---
const db = () => new Promise((ok, no) => { const r = indexedDB.open('otabai', 1); r.onupgradeneeded = () => r.result.createObjectStore('clips'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('clips', mode), r = fn(t.objectStore('clips')); t.oncomplete = () => { d.close(); ok(r?.result); }; t.onerror = t.onabort = () => no(t.error); }); };
export const store = {
  /** clips: [{ slot, name, bytes }]. fresh: forget the previous set first, in the same step. */
  put: (clips, fresh) => tx('readwrite', (s) => { if (fresh) s.clear(); let r; for (const c of clips) r = s.put({ name: c.name, bytes: c.bytes }, c.slot); return r; }),
  all: () => tx('readonly', (s) => s.getAll()),
  clear: () => tx('readwrite', (s) => s.clear()),
};
