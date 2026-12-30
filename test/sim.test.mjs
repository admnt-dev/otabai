// Headless checks of the physics. Run: npm test
import { Sim, DT, emptyInput, torqueCurve, overall } from '../src/sim.js';
import { TUNING, applyTuning, DEFAULTS, PRESETS, V12_BIKE } from '../src/tuning.js';
import * as R from '../src/road.js';
import { settle } from '../src/junction.js';
import { keyBot } from './bot.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}  ${info}`); };
const run = (sim, secs, fn) => { for (let i = 0; i < Math.round(secs / DT) && !sim.crashed; i++) { const inp = emptyInput(); fn?.(inp, sim, i * DT); if (sim.flat && sim.s > STRAIGHT + 250) sim.s -= 250; sim.step(inp); settle(sim); } return sim; };
const fresh = (s, kmh) => { if (s === 40) R.begin('shibuya', 'kasumigaseki'); else R.begin('bayshore', 'shinjuku'); const m = new Sim(); m.s = s; R.follow(m); m.flat = s === STRAIGHT; m.reset(kmh); return m; };
const deg = (r) => r * 180 / Math.PI;
const STRAIGHT = 2150;   // flat part of the Bayshore straight; tests treadmill on it so geometry does not interfere

const cornerSpeed = (s, v, maxDeg) => { let lim = 999; for (let x = 0; x < v * v / 14 + 40; x += 10) { const k = Math.abs(R.curvature(s + x)); if (k > 1e-5) { const vc = Math.sqrt(9.81 * Math.tan(maxDeg * Math.PI / 180) / k); lim = Math.min(lim, Math.sqrt(vc * vc + 2 * 7 * x)); } } return lim; };

// road
{
  let worst = 0; const a = {}, b = {};
  for (const e of R.EDGES) for (let s = 0.5; s < e.len - 1; s += 7.3) { R.poseOn(e, s, a); R.poseOn(e, s + 1, b); worst = Math.max(worst, Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - 1)); }
  ok('every road is continuous', worst < 0.001, `worst step error ${worst.toExponential(1)} m`);
}
// speed
{
  const t = {}; const m = fresh(STRAIGHT, 0); let time = 0;
  const flat = (tuck) => { const m = fresh(STRAIGHT, 0); const t = {}; let top = 0; for (let i = 0; i < 90 / DT; i++) { m.s = STRAIGHT + (m.s - STRAIGHT) % 250; const inp = emptyInput(); inp.throttle = 1; inp.tuck = tuck; m.wobble = 0; m.step(inp); for (const k of [100, 200, 300, 350, 375]) if (m.kmh > k && !t[k]) t[k] = (i * DT).toFixed(1); top = Math.max(top, m.kmh); } return { t, top, crashed: m.crashed }; };
  const up = flat(false), tk = flat(true);
  ok('tucked: 0-100 in 2.6-3.0 s, past 400 in 6th', tk.t[100] >= 2.6 && tk.t[100] <= 3 && tk.top > 400 && tk.top < 414, `${tk.top.toFixed(0)} km/h, 0-100/200/300/350/375 ${JSON.stringify(tk.t)}`);
  ok('upright slower to 350 and never quite as fast', up.top > 365 && up.top < tk.top - 4 && +up.t[350] > +tk.t[350] + 3, `${up.top.toFixed(0)} km/h ${JSON.stringify(up.t)}`);
  ok('full throttle launch never loops', !up.crashed);
  const hp = (r) => TUNING.peakTorque * torqueCurve(r) * r / 9.5493 / 745.7;
  ok('stage 2 engine: 190 nm at 12,500 and 355-376 hp at 14,000', Math.abs(TUNING.peakTorque * torqueCurve(12500) - 190) < 0.5 && hp(14000) > 355 && hp(14000) < 376 && hp(14600) < 376, `${hp(14000).toFixed(0)} hp at 14,000, ${hp(14600).toFixed(0)} at 14,600`);
  ok('h2r gearing', Math.abs(overall(1) - 11.536) < 0.01 && Math.abs(overall(6) - 4.878 * 1.25 / 1.348) < 0.01, [1, 2, 3, 4, 5, 6].map((g) => (TUNING.redline / 9.5493 / overall(g) * TUNING.tyreDiameter / 2 * 3.6).toFixed(0)).join(' / ') + ' km/h at the limiter');
  const lock = fresh(STRAIGHT, 250); run(lock, 1, (i) => { i.throttle = 1; }); ok('needle agrees with road speed', Math.abs(lock.rpm - lock.wheelRpm()) < 150, `${(lock.rpm - lock.wheelRpm()).toFixed(0)} rpm apart`);
}
// lean
{
  for (const kmh of [60, 120, 200, 300]) {
    const m = fresh(STRAIGHT, kmh); let t90 = 0, minPsi = 0;
    for (let i = 0; i < 2 / DT; i++) { m.d = 0; m.psi = 0; m.v = kmh / 3.6; const inp = emptyInput(); inp.steer = 1; m.step(inp); minPsi = Math.min(minPsi, m.bar); if (!t90 && m.lean > 0.8 * m.maxLean()) t90 = i * DT; }
    const held = m.lean; let up = 0;
    for (let i = 0; i < 2 / DT; i++) { m.d = 0; m.psi = 0; m.v = kmh / 3.6; m.step(emptyInput()); if (!up && m.lean < 0.1 * held) up = i * DT; }
    ok(`lean at ${kmh}`, !m.crashed && t90 > 0, `max ${deg(held).toFixed(0)}° in ${t90.toFixed(2)}s, stands up in ${up.toFixed(2)}s, counter-kick ${deg(minPsi).toFixed(1)}°`);
  }
}
// brakes
{
  const m = fresh(STRAIGHT, 200); let low = 0; const s = m.s; let t = 0; m.flat = false;
  while (m.v > 0.5 && t < 20) { const i = emptyInput(); i.brake = 1; m.step(i); low = Math.min(low, m.pitch); t += DT; }
  ok('200-0 braking', !m.crashed && t < 7, `${t.toFixed(1)}s ${(m.s - s).toFixed(0)}m, stoppie ${deg(low).toFixed(0)}°`);
}
// wheelies
const pin = (m) => { m.d = 0; m.psi = 0; };
{
  // Power: full throttle, no clutch, held in one gear by manual mode.
  TUNING.autoShift = false; const pk = [];
  for (const g of [1, 2, 3, 4, 5]) { const m = fresh(STRAIGHT, 40); m.gear = g; m.v = m.v = 5500 / 9.5493 * TUNING.tyreDiameter / 2 / overall(g); let p = 0; run(m, 7, (i, m) => { pin(m); i.throttle = 1; p = Math.max(p, m.pitch); }); pk.push(deg(p).toFixed(1)); if (m.crashed) pk.push(m.crashed); }
  TUNING.autoShift = true;
  ok('power wheelie: gears 1-3 lift, less each gear, 4 a little, 5 stays down', pk.length === 5 && pk[0] > 10 && +pk[1] > 4 && +pk[2] > 0.8 && +pk[0] > +pk[1] && +pk[1] > +pk[2] && pk[3] < 7 && pk[4] < 2, `peaks ${pk.join('° ')}°`);
  const lean = fresh(STRAIGHT, 110); let lp = 0; run(lean, 4, (i, m) => { pin(m); i.steer = 0.9; i.throttle = 1; if (m.time > 1.2) lp = Math.max(lp, m.pitch); }); ok('leaned over, power keeps the front down', deg(lp) < 4 && !lean.crashed, `${deg(lp).toFixed(1)}° ${lean.crashed}`);
  const rows = [];
  for (const kmh of [50, 90, 130, 170, 260]) { const r = []; for (const hold of [0.05, 0.3]) { const m = fresh(STRAIGHT, kmh); let p = 0; run(m, 2.5, (i, m, t) => { pin(m); i.throttle = t < 0.25 + hold ? 1 : 0; i.wheelie = t > 0.2 && t < 0.2 + hold; p = Math.max(p, m.pitch); }); r.push(deg(p).toFixed(0) + (m.crashed ? m.crashed : '')); } rows.push(`${kmh}: ${r.join('/')}°`); }
  console.log('     space tap/hold then off the gas:', rows.join('  '));
  const human = (kmh, secs, react) => { const m = fresh(STRAIGHT, kmh), h = []; let up = 0, near = 0; run(m, secs, (i, m, t) => { pin(m); i.throttle = 1; i.wheelie = t > 0.1 && t < 0.4; h.push([m.pitch, m.pitchRate]); const [p, r] = h[Math.max(0, h.length - react * 120 | 0)]; if (t > 0.5) { const e = p + r * 0.3 - TUNING.wheelieBalanceAngle / 57.3; i.throttle = e < 0 ? 1 : 0; i.rear = e > 0.12 ? 1 : 0; } if (m.pitch > 0.35) up += DT; if (Math.abs(deg(m.pitch) - TUNING.wheelieBalanceAngle) < 8) near += DT; }); return { up, near, m }; };
  for (const kmh of [60, 110, 150]) { const { up, near, m } = human(kmh, 10, 0.22); ok(`space wheelie from ${kmh} holds on on/off throttle`, !m.crashed && up > 6, `${up.toFixed(1)}s of 10 above 20°, ${near.toFixed(1)}s in the sweet spot, ends ${m.kmh.toFixed(0)} km/h, crash=${m.crashed}`); }
  const loop = fresh(STRAIGHT, 80); run(loop, 6, (i, m, t) => { pin(m); i.throttle = 1; i.wheelie = t < 0.3; }); ok('pinned throttle after a clutch-up loops out', loop.crashed === 'loopout', `after ${loop.time.toFixed(1)}s`);
  const drop = (from, act) => { const m = fresh(STRAIGHT, 100); let t0 = 0, hit = 0; run(m, 8, (i, m, t) => { pin(m); i.throttle = 1; i.wheelie = t < 0.3; if (deg(m.pitch) > from && !t0) t0 = t; if (t0) { i.throttle = 0; act(i, t - t0); } for (const e of m.events) if (e.type === 'land' && t0) { hit = e.hit; m.land ??= t - t0; } m.events.length = 0; }); return `${m.crashed ?? 'down in ' + m.land?.toFixed(2) + 's'} hit ${hit.toFixed(2)}`; };
  const a = drop(50, (i) => { i.rear = 1; }), b = drop(32, (i, t) => { i.rear = t < 0.25 ? 1 : 0; }), c = drop(32, () => {});
  console.log('     rear held from 50°:', a, '| rear tap from 32°:', b, '| just lift from 32°:', c); ok('rear brake drops the nose', a.startsWith('down') && b.startsWith('down') && c.startsWith('down'));
  const st = fresh(STRAIGHT, 150); let dip = 0, w = 0; run(st, 4, (i, m, t) => { pin(m); i.throttle = t < 0.5 ? 1 : 0; i.wheelie = t < 0.3; i.rear = t > 0.5 ? 1 : 0; dip = Math.max(dip, m.fork); w = Math.max(w, m.strain, m.wobble); }); ok('straight landing: fork dips, no wobble', dip > 0.01 && dip < 0.08 && w === 0, `dip ${(dip * 100).toFixed(1)} cm`);
}
// the sweet spot: someone reacting 0.2 s late on plain on/off keys can sit in it; let go of it and it still bites
{
  const surf = (kmh, aim) => { const m = fresh(STRAIGHT, kmh), h = []; let zone = 0; run(m, 12, (i, m, t) => { pin(m); i.wheelie = t > 0.1 && t < 0.4; h.push([deg(m.pitch), deg(m.pitchRate)]); const [p, r] = h[Math.max(0, h.length - 24)]; i.throttle = t < 0.5 || p + r * 0.3 < aim ? 1 : 0; const a = deg(m.pitch); if (a > 38 && a < 48) zone += DT; }); return [zone, m.crashed]; };
  for (const kmh of [60, 110, 150]) { const [z, c] = surf(kmh, 43); ok(`wheelie from ${kmh} can be surfed between 38 and 48°`, !c && z > 8, `${z.toFixed(1)}s of 12`); }
  const save = (a0) => { const m = fresh(STRAIGHT, 110); m.committed = true; m.pitch = a0 / 57.3; m.pitchRate = 0.5; let top = 0; run(m, 4, (i, m) => { pin(m); i.rear = 1; top = Math.max(top, deg(m.pitch)); }); return !m.crashed && m.pitch === 0 && top < a0 + 5; }; ok('rear brake saves it from 62°', save(62));
}
// limiter and landings
{
  TUNING.autoShift = false; const m = fresh(STRAIGHT, 60); m.gear = 1; const hits = []; let lo = 1e9, top = 0;
  run(m, 8, (i, m, t) => { pin(m); i.throttle = 1; for (const e of m.events) if (e.type === 'limit') hits.push(t); m.events.length = 0; if (t > 6) { lo = Math.min(lo, m.rpm); top = Math.max(top, m.wheelRpm()); } });
  const gaps = hits.slice(1).map((t, i) => t - hits[i]).slice(-20), mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  ok('limiter bounces to a steady beat and holds the speed', gaps.length === 20 && Math.max(...gaps) < mean * 1.35 && top < TUNING.redline + 120 && lo > TUNING.redline - 700, `${(1 / mean).toFixed(1)}/s, gaps ${(Math.min(...gaps) * 1000).toFixed(0)}-${(Math.max(...gaps) * 1000).toFixed(0)} ms, needle ${lo.toFixed(0)}+, wheel ${top.toFixed(0)} rpm`);
  TUNING.autoShift = true;
  const land = (rate, lean = 0) => { const m = fresh(STRAIGHT, 200); m.peak = 0.6; m.lean = lean; m.touchdown(rate); const w = m.strain; let d = 0; for (let i = 0; i < 60; i++) { m.lean = 0; m.step(emptyInput()); d = Math.max(d, m.fork); } return [d * 100, w]; };
  TUNING.wobbleSpeedMin = 130; const s = land(0.4), h = land(1.5), H = land(2.2), sl = land(0.5, 0.3), hl = land(1.5, 0.3);
  ok('landing dip follows how hard it drops', s[0] < 1 && h[0] > s[0] * 5 && H[0] > h[0] && H[0] < 14 && s[1] === 0 && H[1] === 0, `soft ${s[0].toFixed(1)} cm, slammed ${h[0].toFixed(1)}, dropped ${H[0].toFixed(1)}`);
  ok('leaned: only a slam feeds the wobble hard', hl[1] > sl[1] * 4, `strain soft ${sl[1].toFixed(2)}, slammed ${hl[1].toFixed(2)}`);
}
// wobble (the base only allows it above 300 km/h, so these use the balanced feel)
applyTuning(DEFAULTS); { const m = fresh(STRAIGHT, 280); m.unsettle(3); ok('base: no wobble below 300 km/h', m.strain === 0); }
{ let st = 0; for (const kmh of [250, 298]) for (const per of [0.25, 0.45, 0.8]) { const m = fresh(STRAIGHT, kmh); run(m, 20, (i, m, t) => { pin(m); m.v = kmh / 3.6; i.throttle = 1; i.tuck = true; i.steer = t % (2 * per) < per ? 1 : -1; st = Math.max(st, m.strain, m.wobble); }); } ok('base: nonstop full-key weaving held under 300 km/h never wobbles', st === 0); }
applyTuning({ ...DEFAULTS, ...PRESETS['balanced autobahn'] });
const calmRide = (name, kmh, secs, fn, s = STRAIGHT) => { const m = fresh(s, kmh); let pk = 0; run(m, secs, (i, m, t) => { fn(i, m, t); pk = Math.max(pk, m.strain, m.wobble); }); return [name, pk, m.crashed]; };
const crookedLanding = (i, m, t) => { if (t < 1) pin(m); i.throttle = t < 0.9 ? 1 : 0; i.wheelie = t > 0.1 && t < 0.4; i.rear = t > 0.9 && !m.down ? 1 : 0; if (t > 0.85 && !m.down) i.steer = 1; if (t > 0.9 && m.pitch === 0) m.down = true; };
const snaps = (n) => (i, m, t) => { pin(m); i.throttle = 1; if (t < n * 0.55) i.steer = Math.floor(t / 0.55) % 2 ? -1 : 1; };
{
  const quiet = [
    calmRide('flat out 10 s', 300, 10, (i, m) => { pin(m); i.throttle = 1; i.tuck = true; }),
    calmRide('crest flat out', 300, 5, (i, m) => { i.throttle = 1; }, 1200),
    calmRide('lane changes at 290', 290, 9, (i, m, t) => { i.throttle = 1; const p = t % 3; i.steer = p < 0.35 ? 1 : p < 0.7 ? -1 : 0; if (m.d > 3) m.d = 0; }),
    calmRide('full lean left, then right, at 250', 250, 5, (i, m, t) => { pin(m); m.v = 69; i.throttle = 0.5; i.steer = t < 1.5 ? 1 : t < 3 ? -1 : 0; }),
    calmRide('hard flick there and back', 270, 3, (i, m, t) => { pin(m); i.steer = t < 0.45 ? 1 : t < 0.9 ? -1 : 0; i.throttle = 1; }),
    calmRide('weaving up through the gears', 40, 9, (i, m, t) => { i.throttle = 1; m.psi *= 0.98; if (Math.abs(m.d) > 4) m.d = 0; const p = t % 2; i.steer = p < 0.4 ? 1 : p < 0.8 ? -1 : 0; }),
    calmRide('riding the rumble strip', 280, 4, (i, m) => { m.d = 6.1; m.psi = 0; i.throttle = 1; }),
    calmRide('chopping the throttle', 300, 4, (i, m, t) => { pin(m); i.throttle = t % 1 < 0.5 ? 1 : 0; }),
    calmRide('braking hard', 300, 3, (i, m) => { pin(m); i.brake = 1; }),
    calmRide('drifting over the edge line', 250, 2, (i, m) => { if (!m.set) { m.d = 5; m.psi = 0.02; m.set = 1; } i.throttle = 1; }),
  ];
  for (const [n, pk, c] of quiet) ok(`no wobble: ${n}`, pk < 0.5 && c !== 'highside', `strain ${pk.toFixed(2)} crash=${c}`);
}
const causes = { 'crooked landing at 170': [170, crookedLanding], 'repeated full-lock snaps': [250, (i, m, t) => { snaps(6)(i, m, t); }], 'slam onto the shoulder': [260, (i, m) => { if (!m.set) { m.d = 5.7; m.psi = 0.1; m.set = 1; } if (m.d > 6.3) { m.psi = 0; m.d = 7.5; } i.throttle = 1; }], 'bump plus throttle chop': [280, (i, m, t) => { if (!m.set) { m.d = 5.7; m.psi = 0.04; m.set = 1; } if (m.d > 6.3) { m.psi = 0; m.d = 7.5; } i.throttle = t < 0.1 ? 1 : t < 0.5 ? 0 : 1; }, 1] };
{
  for (const [n, [kmh, fn, live]] of Object.entries(causes)) { const m = fresh(STRAIGHT, kmh); if (live) m.throttle = 1; let st = 0; run(m, 4, (i, m, t) => { fn(i, m, t); st = Math.max(st, m.strain); if (m.wobbling) m.hit = 1; }); ok(`wobble from: ${n}`, m.hit, `strain ${st.toFixed(2)}`); }
  const go = (after, kmh = 260, wait = 0.8) => { const m = fresh(STRAIGHT, kmh); m.unsettle(1.6); const log = []; let t0 = null, pk = 0, end = null, vis = null; run(m, 9, (i, m, t) => { pin(m); if (m.wobbling && t0 === null) t0 = t; i.throttle = 1; if (t0 !== null && t - t0 > wait) after(i, m, t); if (m.wobble > 0.15 && vis === null) vis = t; if (m.wobble > pk) pk = m.wobble; if (t0 !== null && !m.wobbling && end === null) end = t; }); return { vis, pk, end, crash: m.crashed, at: m.time, cd: m.cooldown }; };
  const f = (r) => `starts to show at ${r.vis?.toFixed(2)}s, peak ${r.pk.toFixed(2)}, ${r.crash ? r.crash + ' at ' + r.at.toFixed(1) + 's' : 'over at ' + r.end?.toFixed(1) + 's'}`;
  const gas = go(() => {}), lift = go((i) => { i.throttle = 0; }), late = go((i) => { i.throttle = 0; }, 260, 1.3), half = go((i) => { i.throttle = 0.4; }), rear = go((i) => { i.throttle = 0; i.rear = 1; }), saw = go((i, m) => { i.steer = Math.sin(m.time * 8) > 0 ? 1 : -1; });
  ok('wobble ramps in, not instant', gas.vis > 0.25, f(gas)); ok('ignoring it on the gas throws you', gas.crash === 'highside'); ok('sawing at the bars throws you', saw.crash === 'highside', f(saw));
  ok('lift + centre recovers', !lift.crash && lift.end < 3, f(lift)); ok('late lift recovers', !late.crash, f(late)); ok('easing to 40% recovers', !half.crash && half.end, f(half)); ok('rear brake is quicker', !rear.crash && rear.end <= lift.end, f(rear));
  const cd = fresh(STRAIGHT, 260); cd.unsettle(1.6); let re = 0; run(cd, 6, (i, m) => { pin(m); if (m.cooldown > 0) { m.unsettle(3); if (m.wobbling) re++; m.saw = 1; } }); ok('cooldown blocks a re-trigger', cd.saw && !re);
}
// barriers and lowside
applyTuning(DEFAULTS);
{
  const hard = fresh(STRAIGHT, 200); hard.psi = 0.15; run(hard, 3); ok('steep hit crashes', hard.crashed === 'barrier');
  { let w = 0, sh = 0, g = 0, crash = 0, late = 0, at = 0; TUNING.wobbleSpeedMin = 130; for (const kmh of [120, 200, 300, 380]) for (const deg of [1, 2.5, 4]) { const soft = fresh(STRAIGHT, kmh); soft.d = 7; soft.psi = deg / 57.3; run(soft, 3, (i, m, t) => { w = Math.max(w, m.wobble); sh = Math.max(sh, Math.abs(m.shiver)); const n = m.events.filter((e) => e.type === 'graze').length; if (n || t < 0.01) at = t; if (t - at > 1.5 && g) late = Math.max(late, Math.abs(m.shiver)); g += n; m.events.length = 0; }); if (soft.crashed) crash++; } applyTuning(DEFAULTS); ok('a shallow scrape shoves back, shakes the bars, never crashes', !crash && g >= 8 && sh > 0.3 && w < 0.3 && late < 0.02, `${g} scrapes, ${crash} crashes, shake ${sh.toFixed(2)}, wobble ${w.toFixed(2)}, 1.5 s later ${late.toFixed(3)}`); }
  for (const [kmh, deg] of [[120, 14], [250, 8], [350, 6]]) { const h = fresh(STRAIGHT, kmh); h.d = 7; h.psi = deg / 57.3; run(h, 3); ok(`${deg} degrees into the wall at ${kmh} is a crash`, h.crashed === 'barrier'); }
  { // the lever: most of the force at once, the same at the end, and no endo from a grab
    const grab = (old) => { if (old) { TUNING.brakeRamp = 5; TUNING.brakeBite = 0; TUNING.brakeDive = 0; } const m = fresh(STRAIGHT, 200); const out = []; let low = 0, fork = 0; for (let i = 0; i < 3 / DT; i++) { const n = emptyInput(); n.brake = 1; m.d = 0; m.psi = 0; m.step(n); out.push(m.decelG); low = Math.min(low, m.pitch); fork = Math.max(fork, m.fork); } applyTuning(DEFAULTS); return { at: (t) => out[Math.round(t / DT)], low, fork, crashed: m.crashed, peak: Math.max(...out) }; }; const a = grab(false), b = grab(true);
    ok('brakes bite sooner', a.at(0.05) > 1.8 * b.at(0.05) && a.at(0.1) > 1.45 * b.at(0.1) && a.peak < b.peak * 1.04 && !a.crashed, `g after 0.05 / 0.1 / 0.2 s: ${[0.05, 0.1, 0.2].map((t) => a.at(t).toFixed(2)).join(' ')}, before ${[0.05, 0.1, 0.2].map((t) => b.at(t).toFixed(2)).join(' ')}, peak ${a.peak.toFixed(2)} / ${b.peak.toFixed(2)}, fork ${(a.fork * 100).toFixed(1)} cm, nose ${(a.low * 57.3).toFixed(0)} / ${(b.low * 57.3).toFixed(0)}°`);
    const lean = (deg) => { const m = fresh(STRAIGHT, 140); for (let i = 0; i < 2.5 / DT; i++) { const n = emptyInput(); n.steer = m.lean < deg / 57.3 ? 1 : 0; if (i > 1.5 / DT) n.brake = 1; m.d = 0; m.psi = 0; m.step(n); } return m.crashed; }; ok('a hard grab at 20 degrees of lean keeps the front', !lean(20), `${lean(20)}`); }
  applyTuning({ maxLean: 62 }); const low = fresh(STRAIGHT, 120); run(low, 5, (i, m) => { i.steer = 1; m.d = 0; m.psi = 0; }); ok('over-lean lowsides', low.crashed === 'lowside'); applyTuning(DEFAULTS);
  const tb = fresh(STRAIGHT, 150); run(tb, 4, (i, m, t) => { i.steer = 1; m.d = 0; m.psi = 0; if (t > 1.5) i.brake = 1; }); ok('full brake at full lean lowsides', tb.crashed === 'lowside', `${tb.crashed}`);
}
// a digital-keys rider can lap it, on every preset
for (const [name, p] of Object.entries(PRESETS)) {
  applyTuning({ ...DEFAULTS, ...p });
  const m = fresh(40, 0); let maxV = 0, maxW = 0, maxD = 0, grazes = 0;
  run(m, 480, (i, m) => {
    const ls = m.s - R.ride.now.S0, e = R.ride.now.e, go = ls < 420 ? (e.side ? 1.9 : -1.9) : ls > e.len - 400 ? (['shinjuku', 'kasumigaseki'].includes({ shibuya: 'shinjuku', shinjuku: 'bayshore', bayshore: 'kasumigaseki', kasumigaseki: 'shibuya' }[e.id]) ? -1.9 : 1.9) : 0;
    keyBot(i, m, go);
    const lim = cornerSpeed(m.s, m.v, TUNING.maxLean > 50 ? 36 : 23); i.throttle = m.v < lim && m.wobble < 0.35 ? 1 : 0; i.brake = m.v > lim + 3 ? 1 : 0; i.tuck = Math.abs(R.curvature(m.s)) < 2e-4;
    if (m.wobble > 0.5) i.rear = 1;
    maxV = Math.max(maxV, m.kmh); maxW = Math.max(maxW, m.wobbling ? 9 : m.strain); maxD = Math.max(maxD, Math.abs(m.d)); for (const e of m.events) if (e.type === 'graze') grazes++; m.events.length = 0;
    if (m.s > 13240 && !m.lap) m.lap = m.time;
  });
  ok(`keyboard bot laps: ${name}`, !m.crashed && m.lap && (maxW < 9 || grazes > 0), `lap ${m.lap?.toFixed(0)}s, max ${maxV.toFixed(0)} km/h, peak strain ${maxW.toFixed(2)}, widest ${maxD.toFixed(1)}m, grazes ${grazes}, crash=${m.crashed} on ${R.ride.now.e.id} at ${(m.s - R.ride.now.S0).toFixed(0)}`);
}
applyTuning(DEFAULTS);
// determinism
{
  const go = () => { const m = fresh(40, 0); run(m, 60, (i, m, t) => { i.throttle = 1; keyBot(i, m); }); return JSON.stringify([m.s, m.d, m.lean, m.wobble, m.rpm]); };
  ok('same inputs, same ride, bit for bit', go() === go());
}
// every number stays finite for silly slider values
{
  let bad = 0; const { SCHEMA } = await import('../src/tuning.js');
  for (const s of SCHEMA) for (const v of [s[4], s[5]]) { applyTuning(DEFAULTS); applyTuning({ [s[0]]: v }); const m = fresh(40, 100); run(m, 12, (i, m, t) => { i.throttle = t % 3 < 2 ? 1 : 0; i.brake = t % 3 > 2.5 ? 1 : 0; keyBot(i, m); }); if (![m.s, m.d, m.v, m.lean, m.pitch, m.wobble, m.rpm].every(Number.isFinite)) { bad++; console.log('     NaN at', s[0], v); } }
  applyTuning(DEFAULTS); ok('no NaN at any slider extreme', bad === 0);
}
// the bike itself is locked: v2.6 only changed what it feels like. These are v2.5's own numbers.
{
  const go = (tuck) => { const m = fresh(STRAIGHT, 0), t = {}; let top = 0; for (let i = 0; i < 90 / DT; i++) { m.s = STRAIGHT + (m.s - STRAIGHT) % 250; m.d = m.psi = 0; const n = emptyInput(); n.throttle = 1; n.tuck = tuck; m.step(n); for (const k of [100, 300]) if (!t[k] && m.kmh >= k) t[k] = +(i * DT).toFixed(4); top = Math.max(top, m.kmh); } return [t[100], t[300], +top.toFixed(3)].join(); };
  Object.assign(TUNING, { peakTorque: 165, drag: 0.262, tuckDrag: 0.68, gear6: 1.348, tuckTipInMult: 1, tuckSteerMult: 1, tuckGripMult: 1 }); ok('with v2.6 torque, drag, 6th gear and tuck the bike is v2.6 to the last digit', go(false) === '2.7667,12.8167,322.653' && go(true) === '2.7417,10.6333,379.881', go(true)); applyTuning(DEFAULTS);
}
{
  applyTuning(DEFAULTS); const old = { ...DEFAULTS, hitStop: 52, debrisCount: 9, gShift: 1, maxLean: 50 }; delete old.slowMo; applyTuning(old); ok('v2.5 settings follow the new defaults, edits kept', TUNING.hitStop === 80 && TUNING.gShift === 1.7 && TUNING.maxLean === 50); applyTuning(DEFAULTS);
}
{
  const old = { ...DEFAULTS, peakTorque: 165, drag: 0.262, tuckDrag: 0.68, tipIn: 8.4, helmetHz: 2700, engineDuck: 0.38, windVolume: 0.6, maxLean: 50, wobbleDamping: 0.7, mass: 280 }; for (const k of ['scWhine', 'phone', 'phoneOffsetX', 'brakeBite']) delete old[k];
  applyTuning(old); ok('v2.6 settings: the listed values are the new ones, everything else is kept', TUNING.peakTorque === 190 && TUNING.drag === 0.215 && TUNING.tuckDrag === 0.64 && TUNING.tipIn === 11.2 && TUNING.helmetHz === 14500 && TUNING.engineDuck === 0.04 && TUNING.windVolume === 0.38 && TUNING.maxLean === 50 && TUNING.wobbleDamping === 0.7 && TUNING.mass === 280);
  applyTuning({ ...TUNING, tipIn: 9 }); ok('v2.7 settings load as they are', TUNING.tipIn === 9); applyTuning(DEFAULTS);
}
{
  const old = { ...DEFAULTS, gear6: 1.348, gear5: 1.5, maxLean: 50 }; for (const k of ['tuckTipInMult', 'tuckSteerMult', 'tuckGripMult', 'trafficDensity', 'map', 'brakeBite']) delete old[k];
  applyTuning(old); ok('v2.7 settings: only 6th gear changes', TUNING.gear6 === 1.25 && TUNING.gear5 === 1.5 && TUNING.maxLean === 50 && TUNING.tuckGripMult === 1.25); applyTuning({ ...TUNING, gear6: 1.3 }); ok('v3.0 settings load as they are', TUNING.gear6 === 1.3); applyTuning(DEFAULTS);
}
{ // tucked turns quicker, and letting go of tuck in the middle of a lean throws nobody
  const lean = (tuck) => { const m = fresh(STRAIGHT, 200); let t = 0; for (let i = 0; i < 2 / DT; i++) { const n = emptyInput(); n.throttle = 0.5; n.tuck = tuck; if (i > 60) n.steer = 1; m.d = 0; m.step(n); if (!t && m.lean > 0.35) t = (i - 60) * DT; } return t; }; const a = lean(true), b = lean(false); ok('tucked it falls into a lean sooner', a > 0 && a < b * 0.85, `20 degrees in ${a.toFixed(2)} s against ${b.toFixed(2)} s`);
  let bad = 0, jump = 0; for (const kmh of [120, 200, 280, 340]) { const m = fresh(STRAIGHT, kmh); let was = 0; for (let i = 0; i < 4 / DT; i++) { const n = emptyInput(); n.throttle = 0.6; n.steer = i < 2.6 / DT ? 1 : 0; n.tuck = i < 1.5 / DT; m.d = 0; m.psi = 0; m.step(n); if (i > 1.45 / DT && i < 1.8 / DT) jump = Math.max(jump, Math.abs(m.lean - was)); was = m.lean; } if (m.crashed) bad++; } ok('letting go of tuck mid-lean is smooth', !bad && jump < 0.02, `${bad} crashes, biggest step ${(jump * 57.3).toFixed(2)} degrees`);
}
{
  const old = { ...DEFAULTS, brakeRamp: 5, defaultRig: 3, maxLean: 50, chaseLag: 1 }; delete old.brakeBite; applyTuning(old); ok('v3.0 settings: new brakes, a parked chase camera wakes up at the visor', TUNING.brakeRamp === 13 && TUNING.defaultRig === 0 && TUNING.maxLean === 50 && !('chaseLag' in TUNING)); applyTuning({ ...TUNING, brakeRamp: 6, defaultRig: 2 }); ok('v3.1 settings load as they are', TUNING.brakeRamp === 6 && TUNING.defaultRig === 2); applyTuning(DEFAULTS);
}
// v1 settings still load
{
  const { migrateV1 } = await import('../src/tuning.js');
  applyTuning(DEFAULTS); applyTuning({ wheelieBalance: 48, wheelieCrash: 80, wobbleBuild: 1.4, tipIn: 7 });
  ok('v1 json loads: edits kept, untouched values follow new defaults', TUNING.wheelieBalanceAngle === DEFAULTS.wheelieBalanceAngle && TUNING.wheelieLoopAngle === 80 && TUNING.tipIn === 7);
  applyTuning(DEFAULTS); applyTuning(JSON.parse(JSON.stringify({ ...TUNING, wobbleDamping: 0.9, wheelieBrakeDrop: 2 }))); ok('new keys round-trip through json', TUNING.wobbleDamping === 0.9 && TUNING.wheelieBrakeDrop === 2); applyTuning(DEFAULTS);
}
{
  applyTuning({ ...DEFAULTS, ...V12_BIKE }); applyTuning({ peakTorque: 134, mass: 280, drag: 0.262, tuckDrag: 0.72 });
  ok('older settings bring the older bike back', Math.abs(overall(1) / (TUNING.tyreDiameter / 2) - 10.82 / 0.32) < 0.05 && Math.abs(overall(6) / (TUNING.tyreDiameter / 2) - 5.15 / 0.32) < 0.05); applyTuning(DEFAULTS);
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
