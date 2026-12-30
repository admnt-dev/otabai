// ---------------------------------------------------------------------------
// The police. Pure and deterministic, like the traffic it drives in.
//
// A cruiser is an ordinary vehicle of the pool until it sees something: it then
// lights up, drives harder and changes lanes faster than anyone else, but it is
// still a car. It cannot outrun the bike, so help comes from ahead, far enough
// away to be seen first.
//
//   idle > pursuit > escaping > escaped (bonus) > idle
//
// It has to see you: near enough, no lorry in between, not round a walled bend.
// ---------------------------------------------------------------------------
import { TUNING as T } from './tuning.js';
import * as R from './road.js';
import { lanesOn, laneAt, outer, COPS } from './traffic.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** Red and blue, 0..1, at a moment: two quick pulses each, in turn. The shaders do the same sum. */
export const flashAt = (time, out) => { const p = (time * 1.6) % 1, f = (x) => { const y = (x % 1) * 4; return x >= 0 && x < 0.5 && y % 1 < 0.6 ? 1 : 0; }; out.r = f(p); out.b = f(p - 0.5); return out; };

export class Police {
  constructor(traffic) { this.t = traffic; traffic.police = this; this.events = []; this.pa = {}; this.pb = {}; this.pc = {}; this.reset(); }
  reset() { this.state = 'idle'; this.events.length = 0; this.heat = 0; this.unseen = 0; this.seen = false; this.left = 0; this.time = 0; this.met = 0; this.calm = 0; this.box = 0; this.over = false; this.next = 6 + 10 * this.t.rand(); this.help = 0; this.tick = 0; this.bonus = 0; this.shown = 0; for (const c of this.t.cops) c.cop.on = false; }
  get hunting() { return this.state === 'pursuit' || this.state === 'escaping'; }
  /** What close calls are worth right now. */
  get worth() { return this.hunting ? T.copBonus : 1; }
  /** A close call. Splitting two cars, or shaving one, is reckless. */
  saw(e) { this.heat = Math.min(2.5, this.heat + (e.split ? 0.8 : 0.35) + (e.gap < 0.35 ? 0.3 : 0)); }

  /** Can this one see the rider? */
  sight(c, rider) {
    const g = c.S - rider.S, far = Math.abs(g); if (c.off || c.hurt || far > (g > 0 ? 0.65 : 1) * T.copSight || Math.abs(c.X - rider.d) > 30) return false;
    for (const o of this.t.v) { if (o.off || !o.kind.heavy) continue; const k = (o.S - rider.S) / g; if (k > 0.05 && k < 0.95 && Math.abs(o.X - (rider.d + (c.X - rider.d) * k)) < o.kind.W / 2) return false; }
    if (far < 60) return true; const a = R.pose(c.S, this.pa), b = R.pose(rider.S, this.pb), m = R.pose((c.S + rider.S) / 2, this.pc); return Math.hypot((a.x + b.x) / 2 - m.x, (a.z + b.z) / 2 - m.z) < (T.map === 'shuto' ? 8 : 26);
  }
  /** After traffic.step(). rider as there. */
  step(dt, rider) {
    this.heat = Math.max(0, this.heat - dt * 0.3); if (this.shown > 0) this.shown -= dt; if (!this.t.cops.length) { if (this.state !== 'idle') this.reset(); return; } if (this.over) return;
    if (this.hunting) this.time += dt; if (++this.tick % 4) return; const h = dt * 4, S = rider.S; let seen = false, on = 0, close = false;
    for (const c of this.t.cops) { const q = c.cop; q.sees = !c.off && this.sight(c, rider); if (c.off || c.hurt) { q.on = false; continue; } if (!q.on) continue; on++; if (q.sees) seen = true; if (q.sees && c.v < 9 && Math.abs(c.S - S) < 34) close = true; }
    this.seen = seen;
    if (this.state === 'idle' || this.state === 'escaped') {
      if (this.state === 'escaped' && this.shown <= 0) this.state = 'idle'; if ((this.calm -= h) > 0) return;
      let about = 0; for (const c of this.t.cops) { if (c.off) continue; about++; const q = c.cop, fast = rider.v * 3.6 > T.copLimit, wild = this.heat > 1 && rider.v > 19; q.eye = clamp(q.eye + (q.sees && (fast || wild) ? h / 0.7 : -h), 0, 1); if (q.eye >= 1) return this.pursue(c, fast ? 'speed' : 'reckless', rider); }
      if (!about && (this.next -= h) <= 0) { this.next = 1; if (this.send(rider, 620 + 420 * this.t.rand())) this.next = T.copEvery * (0.6 + 0.8 * this.t.rand()); }
      return;
    }
    if (this.state === 'pursuit') {
      this.unseen = seen ? 0 : this.unseen + h; if (this.unseen > 2.2) { this.state = 'escaping'; this.left = 1; this.events.push({ type: 'escaping' }); return; }
      if ((this.help -= h) <= 0) { this.help = 1.5; if (on < T.copUnits && this.met < 7 && this.send(rider, rider.v < 26 ? -190 : clamp(380 + rider.v * 4, 560, 900), true)) { this.help = 13; this.met++; } }
      this.box = rider.v < 3.2 && close ? this.box + h : Math.max(0, this.box - h * 2); if (this.box > T.boxTime) { this.over = true; this.events.push({ type: 'boxed' }); }
      return;
    }
    if (seen) { this.unseen -= h; if (this.unseen < 1.9) { this.state = 'pursuit'; this.unseen = 0; this.events.push({ type: 'again' }); } return; }
    this.unseen = 2.2; this.left -= h / T.escapeTime; if (this.left > 0) return;
    this.state = 'escaped'; this.shown = 4; this.calm = 18; this.bonus = Math.round((4000 + 120 * Math.min(180, this.time) + 2500 * this.met) / 100) * 100; for (const c of this.t.cops) c.cop.on = false; this.next = T.copEvery * 0.6; this.events.push({ type: 'escaped', bonus: this.bonus, secs: this.time, units: this.met });
  }
  pursue(c, why, rider) { this.state = 'pursuit'; this.time = 0; this.met = 1; this.unseen = 0; this.box = 0; this.help = 1.5; c.cop.on = true; c.cop.eye = 0; c.wait = 0.4; this.events.push({ type: 'spotted', why, kmh: Math.round(rider.v * 3.6) }); }
  /** A unit onto the road, `gap` metres ahead of the rider. on: already looking for them. */
  send(rider, gap, on = false) { const c = this.t.cops.find((q) => q.off); if (!c) return false; let n = 6; while (n--) if (this.t.put(c, rider.S, rider.S + gap + n * 14)) { c.cop.on = on; c.cop.eye = 0; c.cop.sees = false; return true; } return false; }

  /** How fast a cruiser that is after someone wants to go, m/s. */
  want(c, rider) {
    const g = rider.S - c.S, top = T.copTop / 3.6; if (this.over) return g > 13 ? clamp((g - 13) * 0.35, 0, 24) : 0; if (Math.abs(c.X - rider.d) > 30) return Math.min(top, 45);
    if (g > 0) return Math.min(top, c.cop.role && g < 50 ? rider.v + 8 : Math.max(rider.v, 14) + clamp((g - 11) * 0.25, -6, 24));
    return rider.v < 9 ? 0 : -g > 45 ? clamp(rider.v * 0.5, 16, 42) : rider.v > 25 ? Math.min(top, rider.v * 0.84) : Math.max(0, rider.v - 2.5);      // ahead: waits, then closes the door slowly enough to be steered round
  }
  /** Which lane: the one with room to run while catching up, the rider's own once near, the one beside it for whoever means to box them in. */
  lanes(c, dt, L, i, rider) {
    const e = c.e, t = this.t; c.wait -= dt; if (c.state === 'blink') { c.state = 'keep'; c.to = c.k; c.blink = 0; } if (c.state === 'move' || c.wait > 0 || c.v < 3) return; if (Math.abs(c.k) === 2 || e.type === 'down' || e.type === 'up' || (e.fork && c.s < 520) || c.s > e.len - 60) { t.lanes(c, dt, L, i, rider); return; }
    c.wait = 0.25; const g = rider.S - c.S, o = outer(e), near = Math.abs(g) < 110 && Math.abs(c.X - rider.d) < 30, mine = clamp(Math.round((rider.d - (c.X - c.d)) / R.LANE + o), 0, 2 * o) - o; let tails = 0; for (const q of t.cops) if (q !== c && !q.off && q.cop.on && rider.S - q.S > 0 && rider.S - q.S < g) tails++;
    c.cop.role = g > 0 ? (tails > 0 && rider.v < 62 ? 1 : 0) : 1; const goal = c.cop.role && g > -7 ? (mine - t.slowSide >= -o && mine - t.slowSide <= o ? mine - t.slowSide : mine + t.slowSide) : mine, lanes = lanesOn(e, c.s);
    let best = c.k, most = -9; for (const k of lanes) { if (Math.abs(k - c.k) > 1) continue; const X = c.X + laneAt(e, c.s, k) - c.d; let free = 130; for (let j = i + 1; j < L.length && L[j].S - c.S < 130; j++) { const q = L[j]; if (Math.min(Math.abs(q.X - X), Math.abs(q.X1 - X)) < (q.kind.W + c.kind.W) / 2 + 0.2) { free = Math.min(free, q.S - c.S - Math.max(0, c.v - q.v) * 0.8); break; } } const v = clamp(free, 0, 130) / 130 * (near ? 0.8 : 1.5) + (near ? 0.8 * (1 - Math.abs(k - goal) / (2 * o)) : 0) + (k === c.k ? 0.10 : 0); if (v > most) { most = v; best = k; } }
    const lead = L[i + 1]; if (lead && !lead.cop && lead.S - c.S < 60 && Math.abs(lead.X - c.X) < 1.5 && t.rand() < 0.25) t.ask(lead, rider, L);      // blue lights behind: people move over
    if (best === c.k || !t.room(c, best, L, i, rider, true, 0.42)) return; c.to = best; c.state = 'move'; c.move = 0; c.from = c.d; c.X1 = c.X + laneAt(e, c.s, best) - c.d; c.takes = 1.35; c.blink = laneAt(e, c.s, best) > c.d ? 1 : -1; c.want = t.pace(c);
  }
}
export { COPS };
