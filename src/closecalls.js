// ---------------------------------------------------------------------------
// Close calls. Passing someone within an arm's length scores, and each one within
// a few seconds of the last is worth one step more. Pure, like the ride itself.
// A vehicle counts once: it has to be left 60 m behind you before, or be a new
// one, so sitting next to a lorry earns nothing.
// ---------------------------------------------------------------------------
import { TUNING as T } from './tuning.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class CloseCalls {
  constructor() { this.best = 0; this.worth = 1; this.start(); }
  start() { this.combo = 0; this.left = 0; this.score = 0; this.count = 0; this.top = 0; this.longest = 0; this.t = 0; this.prox = this.fast = this.total = 1; this.last = { '-1': -9, 1: -9 }; this.events = []; }
  /** After traffic.touch(), which measured the gaps. m: the ride. */
  step(dt, m, traffic) {
    this.t += dt; const kmh = m.v * 3.6; this.top = Math.max(this.top, kmh);
    if (this.combo) { this.left -= dt / T.comboTime * (m.throttle < 0.1 || kmh < T.closeSpeed * 0.75 ? T.comboCoast : 1); if (this.left <= 0) { this.combo = 0; this.left = 0; this.events.push({ type: 'over' }); } }
    for (const c of traffic.v) {
      if (c.off) continue; if (c.S - m.s > 60) { c.armed = true; c.near = 9; c.whoosh = false; continue; } if (c.S - m.s < -60) { c.armed = false; c.near = 9; c.whoosh = false; continue; } if (c.gz === undefined) continue;
      const rel = m.v - c.v, x = Math.abs(rel); if (!c.whoosh && x > 6 && c.gz * rel < 0 && c.gx < 3.4) { const eta = -c.gz / rel; if (eta < 0.2) { c.whoosh = true; this.events.push({ type: 'whoosh', side: c.side, gap: Math.max(0, c.gx), rel: x, eta, big: !!c.kind.heavy, len: c.kind.L, from: rel > 0 ? 1 : -1 }); } }
      if (Math.abs(c.gz) < c.kind.L / 2 + 1) c.near = Math.min(c.near, c.gx);
      if (!c.armed || c.gz < 0) continue; c.armed = false;
      if (c.near > T.closeGap || !(rel * 3.6 > T.closeRel || kmh > T.closeSpeed) || rel <= 0) continue;
      const split = this.t - this.last[-c.side] < 0.45, tuck = m.tuck > 0.6, wheelie = m.pitch > 0.12; this.last[c.side] = this.t; if (split) this.last[-c.side] = -9;
      this.combo++; this.count++; this.left = 1; this.longest = Math.max(this.longest, this.combo);
      // three factors make the total: how near, how fast (with splits, wheelies and tucks on top), and the combo
      const prox = this.prox = 1 + clamp(1 - c.near / T.closeGap, 0, 1), fast = this.fast = clamp(rel / 28, 0.5, 2.5) * (split ? 2 : 1) * (wheelie ? 1.5 : 1) * (tuck ? 1.25 : 1); this.total = prox * fast * this.combo;
      const points = Math.round(Math.round(10 * prox * fast) * this.combo * this.worth) * 10; this.score += points;
      this.events.push({ type: 'close', side: c.side, gap: c.near, rel, points, combo: this.combo, split, tuck, wheelie });
    }
  }
  /** Points from elsewhere, such as losing the police. */
  add(n) { this.score += n; }
  /** Touched something: the points stay, the combo is gone. */
  drop() { if (!this.combo) return; this.combo = 0; this.left = 0; this.events.push({ type: 'over', dropped: true }); }
  /** The run is over. Says how it went, and starts the count again. */
  end() { const r = { score: this.score, top: Math.round(this.top), count: this.count, longest: this.longest, record: this.score > this.best && this.score > 0 }; this.best = r.best = Math.max(this.best, this.score); const e = this.events; this.start(); this.events = e; return r; }
}
