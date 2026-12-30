// ---------------------------------------------------------------------------
// Traffic. Pure and deterministic: no DOM, no Three.js, so tests can run it.
//
// Every vehicle lives in road coordinates: a road, metres along it, metres
// across. Speeds come from the intelligent driver model (each one eases off for
// whoever is ahead in its lane, the rider included), lanes from a small state
// machine: blinker first, then a look, then the move. There is a fixed pool; a
// vehicle that drops out of reach is put back far ahead or far behind.
// ---------------------------------------------------------------------------
import { TUNING as T, MAPS } from './tuning.js';
import * as R from './road.js';

const LANE = R.LANE, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (t) => t * t * t * (t * (6 * t - 15) + 10);
/** Vehicles in the pool. */
export const POOL = [0, 20, 52, 104];
export const COPS = 4, MAX = 104 + COPS, AHEAD = 1350, BEHIND = 260;
// km/h by lane, slow to fast, and what lorries keep to
const PACE = { main: [84, 104, 128], open: [88, 100, 118, 138], bahn: [90, 122, 152, 186], street: [44, 52, 60], down: [58, 58, 58], up: [62, 62, 62] }, HEAVY = { main: 88, open: 92, bahn: 86, street: 46, down: 52, up: 52 }, HEAVY_SHARE = { three: [0.46, 0.13, 0.02], four: [0.44, 0.27, 0.05, 0.0] };
/** How far the outer lane lies from the middle of the road, in lanes: three lanes are -1 0 1, four are -1.5 -0.5 0.5 1.5. */
export const outer = (e) => e.type === 'open' ? 1.5 : 1;
/** [length, width, height] of each kind, and how often it turns up. Filled in from the shapes, so what you see is what you hit. */
let cars = [], lorries = [], cruisers = []; export const setKinds = (k) => { cars = k.filter((q) => !q.heavy && !q.cop); lorries = k.filter((q) => q.heavy); cruisers = k.filter((q) => q.cop); };

/** Lanes a car may use at metre s, left to right. */
export function lanesOn(e, s) { if (e.type === 'down' || e.type === 'up') return [0]; if (e.type === 'open') return [-1.5, -0.5, 0.5, 1.5]; if (e.fork && s < 470) return e.side ? [0, 1] : [-1, 0]; return [-1, 0, 1]; }
/** Middle of a lane. 2 and -2 are the extra lane before an exit or after a ramp. */
export function laneAt(e, s, k) { if (k === 2 || k === -2) { const w = R.laneOn(e, s); return w ? w.side * (w.in + w.out) / 2 : Math.sign(k) * LANE; } return k * LANE; }

export class Traffic {
  constructor() { this.v = []; this.cops = []; this.police = null; this.seed = 7; this.tick = 0; this.count = 0; this.events = []; }
  rand() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  get slowSide() { return MAPS[T.map]?.slowSide ?? 1; }

  /** Everyone starts over around ride distance S, with open road for the first `clear` metres. */
  reset(S, clear = 300) { this.events.length = 0; this.rs = S; this.v = []; this.cops = []; this.fill(S, 0, clear); this.police?.reset(); }
  fill(S, speed, clear) {
    const n = this.civil(), cops = this.units(); this.v = this.v.filter((c) => !c.cop); if (this.v.length > n) this.v.length = n;
    while (this.v.length < n) { const c = { id: this.v.length }; this.v.push(c); c.off = true; let tries = 12; while (tries-- && !this.put(c, S, S + clear + this.rand() * (AHEAD - clear))); }
    if (this.cops.length !== cops) this.cops = Array.from({ length: cops }, (_, i) => ({ id: 200 + i, off: true, cop: { i, on: false, sees: false, eye: 0, role: 0 } })); this.v.push(...this.cops);
  }
  civil() { return POOL[Math.round(clamp(T.trafficDensity, 0, 3))]; }
  /** Cruisers there could be. They only come with a rider who has police (tests of plain traffic have none). */
  units() { return this.police && T.cops && this.civil() && cruisers.length ? COPS : 0; }
  /** Where the roads in use lie right now. */
  roads() { const r = R.ride, l = this.list ||= []; l.length = 0; l.push(r.now); if (r.other) l.push(r.other); if (r.next[0]) l.push(r.next[0]); if (r.next[1] && r.next[1] !== r.next[0]) l.push(r.next[1]); if (r.exit) l.push(r.exit); if (r.back) l.push(r.back); return l; }
  /** The placed road a vehicle is on: of all the places it could stand, the one nearest the rider. */
  on(c) { let b = null, d = 1e9; for (const p of this.list) if (p.e === c.e) { const x = Math.abs(p.S0 + c.s - this.rs); if (x < d) { d = x; b = p; } } return b; }

  /** Put vehicle c on the road at ride distance S1, or say there is no room. */
  put(c, S, S1) {
    const r = R.ride, n = r.now; this.roads(); let p = n;
    if (S1 - n.S0 >= n.e.len) p = r.next[this.rand() < 0.5 ? 0 : 1]; else if (S1 < n.S0 + n.in) p = r.back; if (r.out && r.exit && S1 > r.exit.S0 + 5) p = r.exit;
    if (!p) return false; const e = p.e, s = S1 - p.S0; if (s < 0 || s >= e.len) return false;
    const L = lanesOn(e, s), k = L[Math.floor(this.rand() * L.length)], rank = L.length < 3 && e.type !== 'main' ? 1 : outer(e) - k * this.slowSide;      // 0 is the slowest lane
    const heavy = this.rand() < HEAVY_SHARE[e.type === 'open' ? 'four' : 'three'][rank] * (e.type === 'street' ? 0.5 : e.type === 'main' || e.type === 'open' ? 1 : 0.6), list = heavy ? lorries : cars; let q = this.rand() * (heavy ? list.length : 1), kind = list[list.length - 1]; if (c.cop) kind = cruisers.find((o) => o.cop === T.map) || cruisers[0]; else if (heavy) kind = list[Math.floor(q)]; else for (const o of list) if ((q -= o.share) < 0) { kind = o; break; }
    const X = this.shift(p, s) + k * LANE, v0 = this.pace({ e, to: k, mood: 1, kind }); for (const o of this.v) if (o !== c && !o.off && o.e === e && o.k === k && Math.abs(o.s - s) < (o.kind.L + kind.L) / 2 + 12) return false; else if (o !== c && !o.off && Math.abs(o.S - S1) < (o.kind.L + kind.L) / 2 + 9 + this.rand() * 16 + Math.max(0, S1 < o.S ? v0 - o.v : o.v - v0) * 3 && Math.min(Math.abs(o.X - X), Math.abs(o.X1 - X)) < 2.6) return false;
    Object.assign(c, { off: false, e, s, S: S1, p, k, d: k * LANE, to: k, from: 0, move: 0, state: 'keep', blink: 0, wait: 0, hold: 0, a: 0, brake: 0, yaw: 0, spin: 0, hurt: 0, kind, rnd: this.rand(), mood: 0.93 + this.rand() * 0.14, leave: this.rand() < 0.12, X, X1: X, passed: null, near: 9, whoosh: false, look: this.rand() * 0.5, made: this.tick });
    c.want = this.pace(c); c.v = c.want * (0.94 + 0.06 * this.rand()); return true;
  }
  pace(c) { const t = c.e.type, o = outer(c.e), k = clamp(c.to, -o, o), rank = o - k * this.slowSide; let v = (PACE[c.e.id] || PACE[t] || PACE.main)[rank] * c.mood; if (c.kind.heavy) v = Math.min(v, (HEAVY[c.e.id] || HEAVY[t]) * c.mood); return v * T.trafficSpeed / 3.6; }
  /** How far the middle of placed road p lies right of the middle of the road being ridden, near a fork or an exit. */
  shift(p, s) { const n = R.ride.now; if (p === n) return 0; if (p === R.ride.other) return s < R.NOSE + 60 ? (n.e.side ? -2 : 2) * R.split(p.e, Math.max(0, s)) : 1000; if (p === R.ride.back) return -p.off * (p.off ? 1 : 0); if (p.l && p === R.ride.next[0] !== (p === R.ride.next[1])) return s < R.NOSE + 60 ? (p.e.side ? 1 : -1) * R.split(p.e, Math.max(0, s)) : (p.e.side ? 400 : -400); return -(p.off || 0); }

  /** One physics step. rider: { S, d, v, solid } in the frame of the road being ridden. */
  step(dt, rider) {
    this.rs = rider.S; this.tick++; const n = this.civil(); if (n + this.units() !== this.v.length) this.fill(rider.S, rider.v, 420); if (!n) return; this.roads();
    const plan = this.tick % 4 === 0;
    for (const c of this.v) {
      if (c.off) { if (plan && !c.cop) this.recycle(c, rider); continue; }
      c.v = Math.max(0, c.v + c.a * dt); c.s += c.v * dt; c.brake += ((c.a < -0.9 || c.v < 0.5 ? 1 : 0) - c.brake) * Math.min(1, dt * 14);
      if (c.hurt) { c.hurt += dt; c.yaw += c.spin * dt; c.spin += (-c.yaw * 34 - c.spin * 4.2) * dt; }
      this.hop(c);
      if (c.state === 'move') { c.move = Math.min(1, c.move + dt / c.takes); const to = laneAt(c.e, c.s, c.to); c.d = c.from + (to - c.from) * ease(c.move); if (c.move >= 1) { c.state = 'keep'; c.k = c.to; c.blink = 0; c.wait = 2.5 + this.rand() * 5; } else if (c.move > 0.82) c.blink = 0; } else c.d = laneAt(c.e, c.s, c.k);
      const p = c.p = this.on(c); if (!p) { c.off = true; continue; }
      c.S = p.S0 + c.s; c.X = this.shift(p, c.s) + c.d; c.X1 = c.state === 'move' ? this.shift(p, c.s) + laneAt(c.e, c.s, c.to) : c.X; const rel = c.S - rider.S;
      if (rel > AHEAD + 420 || rel < -BEHIND - (c.cop?.on ? 260 : 60) || (p === R.ride.back && p.l.exit && c.s > p.l.s + 420) || (p === R.ride.other && c.s > 1150)) c.off = true;
    }
    if (plan) this.think(dt * 4, rider);
  }
  /** Over the end of a road, or down an exit it was heading for. */
  hop(c) {
    const e = c.e, x = e.exit; if (x && c.k === -2 && c.s >= x.s && c.s < x.s + 40) { c.s += x.at - x.s; c.e = x.b; c.k = c.to = 0; c.state = 'keep'; c.blink = 0; c.want = this.pace(c); return; }
    if (c.s < e.len) return; const two = e.next.length > 1, l = two ? e.outs.find((o) => o.b === e.next[c.cop?.on && c.k === 0 && e.next.includes(R.ride.now.e) ? e.next.indexOf(R.ride.now.e) : c.d < -0.4 ? 0 : c.d > 0.4 ? 1 : c.rnd < 0.5 ? 0 : 1]) : e.outs.find((o) => !o.exit); c.s += l.at - l.s; c.e = l.b;
    if (l.off) { c.k = c.to = Math.sign(l.off) * 2; c.state = 'keep'; c.wait = 1; } c.want = this.pace(c); c.leave = this.rand() < 0.12;
  }
  /** Back into play, out of sight: ahead when the rider is the faster one, else coming up from behind. */
  recycle(c, rider) {
    const slow = rider.v < 26, back = slow && this.rand() < (rider.v < 8 ? 0.6 : 0.4); let n = 3;
    while (n--) if (this.put(c, rider.S, back ? rider.S - 170 - this.rand() * 80 : rider.S + AHEAD - 380 + this.rand() * 560)) { if (!back && this.tick - (this.first || 0) < 2) c.made = 0; return; }
  }

  think(dt, rider) {
    const L = this.order ||= []; L.length = 0; for (const c of this.v) if (!c.off) L.push(c); L.sort((a, b) => a.S - b.S);
    const me = this.me ||= { kind: { L: 2.1, W: 0.9 }, me: true }; me.S = rider.S; me.X = me.X1 = rider.d; me.v = rider.v;
    for (let i = 0; i < L.length; i++) {
      const c = L[i]; let lead = null, gap = 1e9;
      const see = (o) => { const g = o.S - c.S - (o.kind.L + c.kind.L) / 2; if (g < -2 || g > gap) return; const w = (o.kind.W + c.kind.W) / 2 + 0.25; if (Math.min(Math.abs(o.X - c.X), Math.abs(o.X1 - c.X), Math.abs(o.X - c.X1), Math.abs(o.X1 - c.X1)) < w) { lead = o; gap = g; } };
      for (let j = i + 1; j < L.length && L[j].S - c.S < 170; j++) { see(L[j]); if (lead) break; } if (!rider.gone && rider.S > c.S && rider.S - c.S < 170) see(me);
      const hunt = c.cop?.on && !c.hurt, want = c.hurt ? (c.hurt < 0.6 ? c.v : 6) : hunt ? this.police.want(c, rider) : c.want, A = hunt ? 6.5 * (1 - 0.72 * Math.min(1, c.v / (T.copTop / 3.6))) : c.kind.heavy ? 0.9 : 1.7, B = hunt ? 5 : 2.6;
      let a = A * (1 - (c.v / Math.max(2, want)) ** 4); if (lead) { const dv = c.v - lead.v, star = 3.2 + Math.max(0, c.v * (hunt ? 0.32 : 1.15) + c.v * dv / (2 * Math.sqrt(A * B))); a -= A * (star / Math.max(0.6, gap)) ** 2; }
      if (hunt && want < 1) a = Math.min(a, -4);
      c.a = clamp(a, hunt && c.S > rider.S && !lead ? -5 : -T.trafficBrake, A); c.gap = gap; c.stuck = lead && !lead.me && gap < 45 && lead.v < c.want - 1.5;
      if (hunt) this.police.lanes(c, dt, L, i, rider); else if (!c.hurt) this.lanes(c, dt, L, i, rider); else c.blink = 2;
    }
  }
  /** Is there room beside c in lane k? */
  room(c, k, L, i, rider, moving, m = 1) {
    const X = c.X + laneAt(c.e, c.s, k) - c.d, w = (o) => (o.kind.W + c.kind.W) / 2 + 0.3;
    for (const dir of [1, -1]) for (let j = i + dir; L[j] && Math.abs(L[j].S - c.S) < 90; j += dir) { const o = L[j]; if (Math.min(Math.abs(o.X - X), Math.abs(o.X1 - X)) > w(o)) continue; const g = Math.abs(o.S - c.S) - (o.kind.L + c.kind.L) / 2, close = dir > 0 ? c.v - o.v : o.v - c.v; if (g < (6 + Math.max(0, close) * 2.6 + c.v * 0.12) * m) return false; }
    // the driver looks in the mirror: not into someone who is there, or will be in the next second
    const rel = c.S - rider.S, lo = Math.min(c.X, X) - 1.5, hi = Math.max(c.X, X) + 1.5; if (c.asked && Math.abs(rider.d - X) > 1.7 && rel > c.kind.L / 2 + 3) return true;      // asked to move over by whoever is behind: only the lane it goes to counts
     if (!rider.gone && rider.d > lo && rider.d < hi && (Math.abs(rel) < c.kind.L / 2 + 3 || (rel > 0 && moving && rel - c.kind.L / 2 < (rider.v - c.v) * 1.0))) return false;
    return true;
  }
  lanes(c, dt, L, i, rider) {
    const e = c.e; c.wait -= dt;
    if (c.state === 'blink') { c.hold += dt; if (c.hold < T.blinkTime) return; if (this.room(c, c.to, L, i, rider, true)) { c.state = 'move'; c.gave = c.asked; c.asked = 0; c.move = 0; c.from = c.d; c.X1 = c.X + laneAt(e, c.s, c.to) - c.d; c.takes = (c.kind.heavy ? 3.6 : 2.5) * (0.9 + 0.3 * c.rnd); c.want = this.pace(c); } else if (c.hold > T.blinkTime + (c.asked ? 1.5 : 4) && Math.abs(c.k) < 2) { c.state = 'keep'; c.to = c.k; c.blink = 0; c.wait = 3; c.asked = 0; } return; }
    if (c.state === 'move') return;
    const go = (k) => { c.to = k; c.state = 'blink'; c.hold = 0; c.blink = laneAt(e, c.s, k) > c.d ? 1 : -1; };
    const w = R.laneOn(e, c.s);
    if (Math.abs(c.k) === 2) { if (c.k > 0 && w && w.t > 25) go(1); return; }                              // off the ramp and into the traffic
    if (w && w.side < 0 && c.k === -1 && c.leave && w.t < 330 && w.t > 150) return go(-2);
    if (e.type === 'down' || e.type === 'up' || c.wait > 0 || (e.fork && c.s < 560) || c.s > e.len - 160) return;
    const rate = 0.03 * T.laneChanges * (c.stuck ? 7 : 1) * (c.kind.heavy ? 0.25 : 1); if (this.rand() > rate * dt) return;
    const L1 = lanesOn(e, c.s), pick = [c.k - 1, c.k + 1].filter((k) => L1.includes(k)); if (c.stuck && pick.length > 1) pick.sort((a, b) => (b - a) * -this.slowSide * -1); const k = c.stuck ? pick[pick.length - 1] : pick[Math.floor(this.rand() * pick.length)];
    if (k === undefined || (c.kind.heavy && k === -outer(e) * this.slowSide)) return; if (this.room(c, k, L, i, rider, false)) go(k);
  }

  /**
   * The rider flashed the headlight. Whoever is ahead in the rider's lane may indicate and move over: to the slow side if there is room,
   * else to the other. Returns 'yes', 'no' (saw it, stays) or null (nobody there).
   */
  flash(rider) {
    let c = null, g = 170; for (const o of this.v) { if (o.off || o.hurt) continue; const x = o.S - rider.S - o.kind.L / 2; if (x > 4 && x < g && Math.abs(o.X - rider.d) < 1.7) { c = o; g = x; } }
    return c ? this.ask(c, rider) : null;
  }
  /** Asks one driver to move over, by headlight or by siren. */
  ask(c, rider, L = this.v.filter((o) => !o.off).sort((a, b) => a.S - b.S)) {
    if (c.asked || c.state !== 'keep' || this.tick < (c.deaf || 0)) return 'no'; c.deaf = this.tick + 480; if (this.rand() > T.yieldChance) return 'no';
    const lanes = lanesOn(c.e, c.s), i = L.indexOf(c), top = -outer(c.e) * this.slowSide; c.asked = 1;
    for (const k of [c.k + this.slowSide, c.k - this.slowSide]) if (lanes.includes(k) && !(c.kind.heavy && k === top) && this.room(c, k, L, i, rider, false)) { c.to = k; c.state = 'blink'; c.hold = 0; c.blink = laneAt(c.e, c.s, k) > c.d ? 1 : -1; return 'yes'; }
    c.asked = 0; return 'no';
  }
  /** The hole in the air behind whoever is ahead: { pull 0..1, dx metres to its middle }. Taller and wider holes are deeper. */
  wake(rider, out) {
    out.pull = 0; out.dx = 0; if (rider.v < 25) return out;
    for (const c of this.v) { if (c.off) continue; const g = c.S - rider.S - c.kind.L / 2 - 1; if (g < 0.3 || g > 60) continue; const dx = c.X - rider.d, size = clamp(c.kind.W * c.kind.H / 5.2, 0.35, 1.25), w = c.kind.W * 0.5 + 0.25 + g * 0.012, p = size * Math.exp(-g / (13 + 9 * size)) * clamp(1.5 - Math.abs(dx) / w, 0, 1); if (p > out.pull) { out.pull = Math.min(1, p); out.dx = dx; } }
    return out;
  }

  /** The vehicle's middle in the world, and which way it points. */
  pose(c, out, back = 0) { const s = c.s - c.v * back; R.placed(c.p, s, out); const co = Math.cos(out.h), si = Math.sin(out.h); out.x += co * c.d; out.z += si * c.d; out.h += c.yaw + (c.state === 'move' ? Math.atan(this.across(c) / Math.max(4, c.v)) : 0); return out; }
  across(c) { const t = c.move; return (laneAt(c.e, c.s, c.to) - c.from) * 30 * t * t * (t - 1) * (t - 1) / c.takes; }

  /** How fast it is moving sideways, m/s to the right. */
  lateral(c) { return c.state === 'move' ? this.across(c) : 0; }
  /** Brushed along the side: a twitch away and a dab of brakes, then on it goes. */
  brush(hit) { const c = hit.c; if (c.kind.heavy || c.hurt) return; c.v *= 0.985; c.brake = 1; c.wait = Math.max(c.wait, 3); }
  /**
   * Does the bike touch anyone? m: { s, d, psi, lean, v }. Returns { c, side, rear, rel, d } or null. Also fills c.gx, c.gz: metres
   * between the bike's side and the vehicle's, and from middle to middle along the road, for the close calls.
   */
  touch(m, all = false) {
    const p = this.pa ||= {}, q = this.pb ||= {}, half = T.hitWidth / 2, len = 0.98; let hit = null; R.pose(m.s, p); const co = Math.cos(p.h), si = Math.sin(p.h), dd = m.d + Math.sin(m.lean) * 0.42, x = p.x + co * dd, z = p.z + si * dd, y = p.y, h = p.h + m.psi;
    for (const c of this.v) {
      if (c.off || Math.abs(c.S - m.s) > 30) { c.gz = undefined; continue; } this.pose(c, q); if (Math.abs(q.y - y) > 3.5) { c.gz = undefined; continue; }
      const dx = x - q.x, dz = z - q.z, cc = Math.cos(q.h), ss = Math.sin(q.h), lx = dx * cc + dz * ss, lz = dx * ss - dz * cc, a = Math.abs(h - q.h), ex = half * Math.cos(a) + len * Math.sin(a), ez = len * Math.cos(a) + half * Math.sin(a), px = c.kind.W / 2 + ex - Math.abs(lx), pz = c.kind.L / 2 + ez - Math.abs(lz);
      c.gx = -px; c.gz = lz; c.side = lx > 0 ? -1 : 1;                                                    // which side of the rider the vehicle is on
      if (px > 0 && pz > 0 && !hit) { const rel = m.v * Math.cos(m.psi) - c.v; hit = { c, side: c.side, deep: px, into: Math.max(0, c.side * (m.v * Math.sin(m.psi) - this.lateral(c))), rear: px > 0.22 + Math.abs(m.v * Math.sin(m.psi)) * 0.02 && pz < 0.6 + Math.abs(rel) / 60, rel, lx }; if (!all) return hit; }
    }
    return hit;
  }
  /** It has been hit: pushed on, knocked off line, hazards on, coming to a stop. */
  knock(hit) { const c = hit.c, m = c.kind.heavy ? 0.03 : 0.14; c.v = Math.max(0, c.v + hit.rel * m); c.spin = -hit.side * clamp(Math.abs(hit.rel) / 40, 0.2, 1) * (c.kind.heavy ? 0.12 : 0.9) * (hit.rear ? -Math.sign(hit.lx || 1) * 0.6 : 1); c.hurt = 0.01; c.state = 'keep'; c.blink = 2; }
  /** Push a loose thing (s, d, h, r) out of whatever it is inside. Returns { ns, nd, nh, deep, v } or null. */
  solid(s, d, h, r) {
    for (const c of this.v) { if (c.off || Math.abs(c.S - s) > c.kind.L / 2 + r) continue; const K = c.kind, x = d - c.X, z = s - c.S, px = K.W / 2 + r - Math.abs(x), pz = K.L / 2 + r - Math.abs(z), py = K.H + r - h; if (px <= 0 || pz <= 0 || py <= 0) continue; if (py < px && py < pz) return { c, ns: 0, nd: 0, nh: 1, deep: py, v: c.v }; if (px < pz) return { c, ns: 0, nd: Math.sign(x) || 1, nh: 0, deep: px, v: c.v }; return { c, ns: Math.sign(z) || -1, nd: 0, nh: 0, deep: pz, v: c.v }; } return null;
  }
}
