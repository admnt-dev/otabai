import { TUNING } from '../src/tuning.js';
import * as R from '../src/road.js';
// --- keyboard bot: digital keys only, steers toward a line the way a player taps ---
export const keyBot = (inp, m, aim = 0) => {
  const look = m.s + m.v * 4.2 / TUNING.tipIn, k = R.curvature(look);
  const want = Math.atan(m.v * m.v * k / 9.81 + m.v * (-(m.psi) * 1.5 - (m.d - aim) * 0.5 / Math.max(8, m.v * 0.5)) / 9.81 * 1.0);
  const e = want - (m.lean + m.leanRate * (1.3 / TUNING.tipIn - 0.05));
  if (Math.abs(e) > 0.045 * Math.max(1, m.v / 50)) inp.steer = Math.sign(e);   // a person does not saw full lock at 350
};
