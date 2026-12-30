// What a fork adds on top of the untouched physics: keep the rider on the right road, and make the island's nose solid.
import { TUNING as T } from './tuning.js';
import * as R from './road.js';

/** Run after every sim.step. prev: the state before the step, or null. */
export function settle(sim, prev = null) {
  const gap = R.follow(sim, prev);
  if (gap === null || gap > 0.56 || sim.crashed) return;
  // Straight into the end of the island. The same limit as any barrier, but head-on all of the speed counts.
  const side = R.ride.now.e.side ? -1 : 1; sim.hitSide = side;
  if (sim.v > T.barrierCrash) sim.crash('barrier');
  else { sim.v *= 0.2; sim.d -= side * (0.6 - gap); sim.emit('graze', { side, into: sim.v, v: sim.v }); }
}
