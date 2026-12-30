// Rides every ramp down to the street and back up, slow and fast, and backs over every join. Run: npm test
import { Sim, DT, emptyInput } from '../src/sim.js';
import { applyTuning, DEFAULTS } from '../src/tuning.js';
import * as R from '../src/road.js';
import { settle } from '../src/junction.js';
import { Reverse, LIMIT } from '../src/reverse.js';
import { keyBot } from './bot.mjs';

let fails = 0; const ok = (n, c, i = '') => { if (!c) fails++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}  ${i}`); };
const world = (m) => { const p = R.pose(m.s, {}); return [p.x + Math.cos(p.h) * m.d, p.y, p.z + Math.sin(p.h) * m.d, p.h + m.psi]; };
const start = (id, s, kmh, d = 0) => { R.begin(id); const m = new Sim(); m.reset(kmh); m.s = R.ride.now.S0 + s; m.d = d; R.follow(m); return m; };
const local = (m) => m.s - R.ride.now.S0, on = () => R.ride.now.e.id;
applyTuning(DEFAULTS);
const was = {}, step = (m, inp, w) => {
  const a = world(m), v0 = m.v; Object.assign(was, { s: m.s, d: m.d, psi: m.psi }); m.step(inp); const omega = m.omega; settle(m, was); const b = world(m), hit = m.events.some((e) => e.type === 'graze' || e.type === 'crash'); m.events.length = 0;
  if (hit) w.graze++; else { w.step = Math.max(w.step, Math.abs(Math.hypot(b[0] - a[0], b[2] - a[2]) - m.v * DT)); w.up = Math.max(w.up, Math.abs(b[1] - a[1]) - m.v * DT * 0.06); w.turn = Math.max(w.turn, Math.abs(b[3] - a[3] - omega * DT)); w.load = Math.min(w.load, m.load); w.lean = Math.max(w.lean, Math.abs(m.lean) * 57.3); }
}, fresh = () => ({ step: 0, up: 0, turn: 0, graze: 0, load: 9, lean: 0 });
/** Where to aim: the middle of the exit lane when leaving, of the ramp's lane after it joins, else the middle. */
const aimAt = (m, leave) => { const l = R.laneOn(R.ride.now.e, local(m)); if (!l || (l.side < 0 && !leave)) return 0; const c = l.side * (l.in + l.out) / 2; return l.side > 0 && l.t > 230 ? 3 : l.side < 0 && l.t > 330 ? -3 : c; };
for (const [n, home] of [['shibuya', 'shibuya'], ['shinjuku', 'shinjuku'], ['ginza', 'kasumigaseki']]) for (const kmh of [60, 250]) {
  const m = start(home, 2300, kmh), w = fresh(), seen = [on()]; let laps = 0, t = 0;
  for (; t < 900 && !m.crashed; t += DT) {
    const now = on(); if (now !== seen[seen.length - 1]) seen.push(now); const inp = emptyInput(), leave = R.ride.now.e.type === 'main' ? !seen.includes(`${n}-up`) : laps > 0; if (now === home && seen.length > 3 && local(m) > 3700) break;
    const s0 = R.ride.now.S0; keyBot(inp, m, aimAt(m, leave)); inp.throttle = m.kmh < kmh ? 0.6 : 0; inp.brake = m.kmh > kmh + 12 ? 0.3 : 0; m.wobble = 0; step(m, inp, w); if (R.ride.now.e.type === 'street' && R.ride.now.S0 !== s0 && on() === now) laps++;
  }
  ok(`${n} at ${kmh}: down, once round, and back up`, !m.crashed && !w.graze && laps === 1 && seen.join() === `${home},${n}-down,${n}-street,${n}-up,${home}` && w.step < 0.004 && w.up < 0.002 && w.turn < 1e-3, `${t.toFixed(0)} s, step error ${(w.step * 1000).toFixed(2)} mm, turn error ${w.turn.toExponential(1)}, grazes ${w.graze}, crash ${m.crashed} on ${on()} at ${local(m).toFixed(0)}, least load ${w.load.toFixed(2)}, most lean ${w.lean.toFixed(0)}`);
}
// hands off in any of the three lanes never takes the exit
for (const id of ['shibuya', 'shinjuku', 'kasumigaseki']) for (const d of [-3.75, 0, 3.75]) { const m = start(id, 2650, 200, d), w = fresh(); for (let t = 0; t < 14 && !m.crashed; t += DT) { const i = emptyInput(); i.throttle = m.kmh < 200 ? 0.5 : 0; step(m, i, w); } ok(`${id}: straight on from lane ${d}`, on() === id && !m.crashed && !w.graze, `at ${local(m).toFixed(0)}, d ${m.d.toFixed(1)}`); }
// every join meets exactly
{ let worst = 0; for (const e of R.EDGES) for (const l of e.outs) { const p = { e, S0: 0, x: 3, y: 1, z: -7, h: 0.4 }, q = R.onto(p, l), a = R.placed(p, l.s, {}), b = R.placed(q, l.at, {}), back = R.before(q, l), c = R.placed(back, l.s, {}); worst = Math.max(worst, Math.abs(a.x + Math.cos(a.h) * l.da - b.x - Math.cos(b.h) * l.db), Math.abs(a.z + Math.sin(a.h) * l.da - b.z - Math.sin(b.h) * l.db), Math.abs(a.y - b.y), Math.abs(a.h - b.h), Math.abs(a.g - b.g), Math.abs(a.x - c.x), Math.abs(a.z - c.z), Math.abs(R.above(e, l.s) - R.above(l.b, l.at))); } ok('roads meet at every join, same height, same slope', worst < 1e-6, worst.toExponential(1)); }
// the nose of an exit is solid, at speed
for (const [id, s] of [['shibuya', 3000], ['ginza-street', 2000]]) { const e = R.edge(id), m = start(id, s - 60, 150, R.noseAt(e.exit) + 0.1), w = fresh(); for (let t = 0; t < 3 && !m.crashed; t += DT) { if (local(m) < s) { m.psi = 0; m.lean = 0; } step(m, emptyInput(), w); } ok(`${id}: riding into the nose of the exit is a crash`, m.crashed === 'barrier', `${m.crashed} on ${on()}`); }
// R brings the rider back on the same road
for (const e of R.EDGES.filter((x) => x.type !== 'main')) { const m = start(e.id, e.len * 0.55, 90); m.crash('barrier'); m.reset(); R.follow(m); const b = R.barriersOn(R.ride.now.e, local(m)); if (on() !== e.id || m.d !== 0 || b[0] > -2 || b[1] < 2) ok(`R on ${e.id}`, false); } ok('R: back on the same ramp or street', true);
// --- reverse ---
const back = (m, rv, inp, w) => { const a = world(m); Object.assign(was, { s: m.s, d: m.d, psi: m.psi }); const i = { ...inp }; rv.take(i); m.step(i); settle(m, was); rv.run(m, i, was, DT); const b = world(m); m.events.length = 0; if (w) w.step = Math.max(w.step, Math.abs(Math.hypot(b[0] - a[0], b[2] - a[2]) - Math.max(rv.v, m.v) * DT)); };
{ const m = start('shibuya', 1000, 200), rv = new Reverse(), inp = emptyInput(); inp.brake = 1; let early = false, stop = 0, engaged = 0, top = 0, t = 0; for (; t < 20; t += DT) { back(m, rv, inp); if (rv.on && m.v > 3 / 3.6) early = true; if (!stop && m.v < 3 / 3.6) stop = t; if (!engaged && rv.on) engaged = t; top = Math.max(top, rv.v * 3.6); } ok('braking from 200: a pause first, then reverse, capped at 20', !early && engaged - stop > 0.35 && top <= 20.001 && top > 19.9, `stopped at ${stop.toFixed(2)} s, reverse at ${engaged.toFixed(2)} s, top ${top.toFixed(2)} km/h`);
  inp.brake = 0; let halt = 0; for (; halt < 3 && rv.v > 0; halt += DT) back(m, rv, inp); inp.throttle = 1; for (let i = 0; i < 240; i++) back(m, rv, inp); ok('let go and it stops, throttle rides off forward', halt < 1 && m.kmh > 25 && rv.v === 0, `${halt.toFixed(2)} s, ${m.kmh.toFixed(0)} km/h`); }
{ const m = start('shibuya', 1000, 60), rv = new Reverse(), inp = emptyInput(); inp.brake = 1; for (let t = 0; t < 1.2; t += DT) { back(m, rv, inp); if (m.v < 3 / 3.6) break; } inp.brake = 0; for (let i = 0; i < 60; i++) back(m, rv, inp); ok('a normal stop never touches reverse', rv.v === 0 && !rv.on); }
for (const e of R.EDGES) for (const l of e.outs) { R.begin(l.b.id, e.id); const m = new Sim(); m.reset(0); if (R.ride.back.e !== e) continue; m.s = R.ride.now.S0 + l.at + 8; m.d = l.at ? l.db : l.exit ? 0 : 0.5; R.follow(m); const rv = new Reverse(), inp = emptyInput(), w = fresh(); inp.brake = 1; for (let t = 0; t < 9; t += DT) back(m, rv, inp, w); const good = on() === e.id && local(m) < l.s && w.step < 1e-3 && Number.isFinite(m.s); for (let q = 0; q < 1; q++) { inp.brake = 0; inp.throttle = 0.5; for (let t = 0; t < 6; t += DT) back(m, rv, inp, w); } if (!good || m.crashed || w.step > 0.002) ok(`backing from ${l.b.id} onto ${e.id}`, false, `on ${on()} at ${local(m).toFixed(1)} of ${l.s}, step ${w.step.toExponential(1)}, ${m.crashed}`); } ok('backing over every join and forward again', !fails);
for (const [id, at] of [['ginza-street', 200], ['shinjuku', 3200]]) { R.begin(id, id === 'shinjuku' ? 'shinjuku-up' : 'ginza-down'); const m = new Sim(); m.reset(0); m.s = R.ride.now.S0 + at + 5; m.d = -2; R.follow(m); const rv = new Reverse(), inp = emptyInput(), w = fresh(); inp.brake = 1; for (let t = 0; t < 6; t += DT) back(m, rv, inp, w); ok(`${id}: backing past the ramp that joins stays on the road`, on() === id && local(m) < at && w.step < 1e-3, `at ${local(m).toFixed(0)}, step ${w.step.toExponential(1)}`); }
console.log(fails ? `\n${fails} FAILED` : '\nstreets: all passed'); process.exit(fails ? 1 : 0);
