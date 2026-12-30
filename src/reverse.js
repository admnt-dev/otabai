// ---------------------------------------------------------------------------
// Walking the bike backwards. This stands beside the physics, not in it: sim.js
// only knows forward, and stays exactly as it was. While the bike is parked and
// the brake is held, this moves it back along the road by hand, no faster than
// 20 km/h, and hands it back at a standstill.
// ---------------------------------------------------------------------------
import * as R from './road.js';

export const LIMIT = 20 / 3.6, STOPPED = 3 / 3.6, HOLD = 0.4;
/** How fast the walking looks, next to how fast it goes: the feet, sway and shake at 20 km/h are those of a stroll at 8. */
export const CALM = 0.4;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Reverse {
  constructor() { this.reset(); }
  reset() { this.on = false; this.held = 0; this.v = 0; this.bar = 0; this.step = 0; this.amount = 0; this.brake = 0; }
  /** Run before sim.step: once rolling back, the brake key is the 'go' key, so the parked bike must not feel it as a brake. */
  take(inp) { this.brake = inp.brake; if (this.on) inp.brake = 0; }
  /** Run after sim.step and settle. inp: what the rider is asking for. prev: the state before this step. */
  run(sim, inp, prev, dt) {
    const ask = this.brake > 0.3 && inp.throttle < 0.05 && !sim.crashed;
    // It takes a stop first: slower than 3 km/h and held there. Braking down from speed never gets here early.
    this.held = ask && sim.v < STOPPED && sim.pitch <= 0 ? this.held + dt : 0;
    if (!this.on && this.held > HOLD) this.on = true;
    if (this.on && (!ask || sim.v >= STOPPED)) this.on = false;
    // Push off gently, stop quickly. Opening the throttle puts both feet up at once.
    const want = this.on ? LIMIT * clamp(this.brake, 0, 1) : 0, rate = this.on ? 1.1 + 1.6 * (this.v / LIMIT) : inp.throttle > 0.05 ? 30 : 9;
    this.v += clamp(want - this.v, -rate * dt, rate * dt); this.v = clamp(this.v, 0, LIMIT); this.amount += ((this.on ? 1 : 0) - this.amount) * (1 - Math.exp(-(this.on ? 5 : 8) * dt));
    this.bar += ((this.on ? clamp(inp.steer, -1, 1) * 0.42 : 0) - this.bar) * (1 - Math.exp(-7 * dt));
    if (this.v <= 0) return;
    sim.v = 0; const ds = this.v * dt, k = R.curvature(sim.s);
    sim.s -= ds * Math.cos(sim.psi) / Math.max(0.2, 1 - k * sim.d); sim.d -= ds * Math.sin(sim.psi); sim.psi = clamp(sim.psi - ds * Math.tan(this.bar) / 1.45 + k * ds, -1.2, 1.2); sim.lean = 0; sim.leanRate = 0;
    const lo = R.BARRIER_L + 0.42, hi = R.BARRIER_R - 0.42; if (sim.d < lo || sim.d > hi) { sim.d = clamp(sim.d, lo, hi); this.v *= 0.5; }
    this.step += ds * CALM / 0.62;                                      // one push of the feet every 1.5 m
    R.follow(sim, prev);
  }
}
