// Rides both sides of every fork at speed and checks nothing jolts. Run: npm test
import { Sim, DT, emptyInput } from '../src/sim.js';
import { TUNING, applyTuning, DEFAULTS } from '../src/tuning.js';
import * as R from '../src/road.js';
import { settle } from '../src/junction.js';
import { keyBot } from './bot.mjs';

const FORKS = R.EDGES.filter((e) => e.fork); let fails = 0; const ok = (n, c, i = '') => { if (!c) fails++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}  ${i}`); };
const world = (m) => { const p = R.pose(m.s, {}); return [p.x + Math.cos(p.h) * m.d, p.y, p.z + Math.sin(p.h) * m.d, p.h + m.psi]; };
const start = (from, id, s, kmh, d = 0) => { R.begin(id, from); const m = new Sim(); m.reset(kmh); m.s = R.ride.now.S0 + s; m.d = d; R.follow(m); return m; };
applyTuning(DEFAULTS);

// how well one step's movement matches speed x time, and how much the heading turns in one step
const watch = (m, inp, was, w) => {
  const a = world(m), psi = m.psi; Object.assign(was, { s: m.s, d: m.d, psi: m.psi }); m.step(inp); const omega = m.omega; settle(m, was); const b = world(m);
  const step = Math.hypot(b[0] - a[0], b[2] - a[2]), graze = m.events.some((e) => e.type === 'graze' || e.type === 'crash'); m.events.length = 0;
  if (graze) w.graze++; else { w.step = Math.max(w.step, Math.abs(step - m.v * DT)); w.up = Math.max(w.up, Math.abs(b[1] - a[1]) - m.v * DT * 0.05); w.turn = Math.max(w.turn, Math.abs(b[3] - a[3] - omega * DT)); }
};
for (const e of FORKS) for (const [i, name] of ['left', 'right'].entries()) for (const kmh of [120, 300]) {
  const from = R.EDGES.find((x) => x.next.includes(e)).id, m = start(from, e.id, e.len - 700, kmh), was = {}, w = { step: 0, up: 0, turn: 0, graze: 0 }, dest = e.next[i].id, aim = i ? 1.9 : -1.9;
  let hops = 0, n = R.ride.now;
  for (let t = 0; t < 60 && !m.crashed && !(R.ride.now.e.id === dest && m.s - R.ride.now.S0 > 900); t += DT) { const inp = emptyInput(); keyBot(inp, m, m.s > n.S0 + e.len - 500 && m.s < n.S0 + e.len + 420 ? aim : 0); inp.throttle = m.kmh < kmh ? 0.6 : 0; m.wobble = 0; watch(m, inp, was, w); }
  ok(`${e.id} ${name} at ${kmh}: lands on ${dest}`, R.ride.now.e.id === dest && !m.crashed && !w.graze && w.step < 0.004 && w.up < 0.002 && w.turn < 1e-3, `now ${R.ride.now.e.id}, step error ${(w.step * 1000).toFixed(2)} mm, turn error ${w.turn.toExponential(1)}, grazes ${w.graze}, crash ${m.crashed}`);
}
// weaving back and forth over the line between the two roads changes nothing you can feel
for (const e of FORKS) { const m = start(R.EDGES.find((x) => x.next.includes(e)).id, e.id, e.len - 5, 250, 0), was = {}, w = { step: 0, up: 0, turn: 0, graze: 0 }; let hops = 0, now = R.ride.now; for (let t = 0; m.s < now.S0 + 190 || t < 0.5; t += DT) { const inp = emptyInput(), want = Math.sin(t * 5) > 0 ? 0.03 : -0.03; const r = R.ride.now; watch(m, inp, was, w); const p = R.pose(m.s, {}); m.psi += (want - (m.psi + p.h - 0)) * 0; m.psi = Math.sin(t * 6) * 0.04; if (R.ride.now !== r) hops++; if (t > 4) break; now = R.ride.now; if (m.s - R.ride.now.S0 > 190 && m.s - R.ride.now.S0 < 300) break; }
  ok(`${e.id}: weaving over the split`, hops > 0 && w.step < 0.004, `${hops} changes of road, step error ${(w.step * 1000).toFixed(2)} mm`); }
// the pose either side of every hand-over
{ let worst = 0; for (const e of FORKS) for (const f of R.EDGES.filter((x) => x.next.includes(e))) { R.begin(e.id, f.id); for (const [a, b] of [[R.ride.back, R.ride.now], [R.ride.now, R.ride.next[0]], [R.ride.now, R.ride.next[1]]]) { const p = R.placed(a, a.e.len, {}), q = R.placed(b, 0, {}); worst = Math.max(worst, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z), Math.abs(p.h - q.h), Math.abs(p.g - q.g)); } } ok('every road starts exactly where the last one ends', worst < 1e-9, worst.toExponential(1)); }
// both halves of the fork zone lie on the same ground
{ let worst = 0; R.begin('shibuya', 'kasumigaseki'); const [l, r] = R.ride.next; for (let s = 0; s <= R.NOSE; s += 1) { const x = R.split(l.e, s), p = R.placed(l, s, {}), q = R.placed(r, s, {}); worst = Math.max(worst, Math.hypot(p.x + Math.cos(p.h) * x - q.x + Math.cos(q.h) * x, p.z + Math.sin(p.h) * x - q.z + Math.sin(q.h) * x, p.y - q.y)); } ok('the halves of a fork meet', worst < 0.001, `${(worst * 1000).toFixed(3)} mm`); }
// the nose, dead centre and just past it; then R
{
  const hit = (d, kmh) => { const m = start('shinjuku', 'bayshore', R.NOSE - 60, kmh, -R.split(R.edge('bayshore'), R.NOSE) + d), was = {}, w = { step: 0, up: 0, turn: 0, graze: 0 }; for (let t = 0; t < 1.5 && !m.crashed; t += DT) { if (m.s - R.ride.now.S0 < R.NOSE) { m.psi = -R.pose(m.s, {}).h + R.ride.now.h; m.d = (R.ride.now.e.side ? -1 : 1) * (R.split(R.ride.now.e, m.s - R.ride.now.S0) - d); } watch(m, emptyInput(), was, w); } return m; };
  const m = hit(0.1, 200); ok('riding into the nose is a barrier crash', m.crashed === 'barrier', `${m.crashed} on ${R.ride.now.e.id}`);
  const road = R.ride.now.e.id; m.reset(); R.follow(m); const b = R.barriersOn(R.ride.now.e, m.s - R.ride.now.S0); ok('R: same road, middle of a lane', R.ride.now.e.id === road && m.d === 0 && b[0] < -1.5 && b[1] > 1.5, `${road}, barriers ${b.map((x) => x.toFixed(1))}`);
  const slow = hit(0.1, 6); ok('rolling into the nose does not', !slow.crashed);
}
// hands off from the middle never ends in the island
for (const e of FORKS) for (const d of [-1.5, -0.4, 0, 0.4, 1.5]) { const m = start(R.EDGES.find((x) => x.next.includes(e)).id, e.id, e.len - 60, 200, d), was = {}; for (let t = 0; t < 7 && !m.crashed; t += DT) { Object.assign(was, { s: m.s, d: m.d, psi: m.psi }); const i = emptyInput(); i.throttle = 0.3; m.step(i); settle(m, was); } if (m.crashed && m.s - R.ride.now.S0 < 330) ok(`hands off at d ${d}, ${e.id}`, false, `${m.crashed} at ${(m.s - R.ride.now.S0).toFixed(0)}`); }
// ten minutes of random choices
{
  R.begin('shibuya', 'kasumigaseki'); const m = new Sim(); m.s = 700; R.follow(m); let seed = 7, seen = {}, crashes = 0, last = null, aim = 0, bad = 0; const was = {};
  for (let t = 0; t < 900; t += DT) {
    if (R.ride.now !== last) { last = R.ride.now; seen[last.e.id] = (seen[last.e.id] || 0) + 1; } const ls = m.s - last.S0; if (ls > 800 && last.done !== last.S0) { last.done = last.S0; seed = (seed * 16807) % 2147483647; aim = seed % 2 ? 1.9 : -1.9; }
    const inp = emptyInput(); keyBot(inp, m, ls > last.e.len - 450 || ls < 420 ? aim : 0); let lim = 999; for (let x = 0; x < m.v * m.v / 14 + 40; x += 10) { const k = Math.abs(R.curvature(m.s + x)); if (k > 1e-5) lim = Math.min(lim, Math.sqrt(9.81 * 0.72 / k + 14 * x)); } inp.throttle = m.v < lim ? 1 : 0; inp.brake = m.v > lim + 3 ? 1 : 0;
    Object.assign(was, { s: m.s, d: m.d, psi: m.psi }); m.step(inp); settle(m, was); if (![m.s, m.d, m.psi].every(Number.isFinite)) bad++; if (m.crashed) { crashes++; console.log('     crash', m.crashed, last.e.id, (m.s - last.S0).toFixed(0), m.d.toFixed(1), m.kmh.toFixed(0)); m.reset(); R.follow(m); } m.events.length = 0;
  }
  ok('15 minutes of random turns', Object.keys(seen).length === 4 && !bad && crashes === 0, `${(m.s / 1000).toFixed(1)} km, ${JSON.stringify(seen)}, crashes ${crashes}`);
}
console.log(fails ? `\n${fails} FAILED` : '\nforks: all passed'); process.exit(fails ? 1 : 0);
