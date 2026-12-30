// ---------------------------------------------------------------------------
// OTABAI v3.3. Boot straight onto the bike.
//
// Loop: read input > run 0..n fixed 1/120 s sim steps > interpolate between the
// last two states > place world around the bike > world pass and bike pass (both
// off-screen, HDR, MSAA) > bloom > one action-camera shader puts them together.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { TUNING as T, MAPS, daylit, applyTuning, speedSense, smearGate, felt } from './tuning.js';
import { Sim, DT } from './sim.js';
import * as R from './road.js';
import { World } from './world.js';
import { Cockpit } from './cockpit.js';
import { RiderCam, RIGS } from './camera.js';
import { Crash, Sparks } from './crash.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Hud, Drawer } from './ui.js';
import { Post } from './post.js';
import { Live } from './screens.js';
import { loadBike } from './bike-model.js';
import { loadArms } from './arms.js';
import { loadPhone } from './phone.js';
import { readSurface } from './surface-files.js';
import { setAnisotropy, loadPhotos } from './textures.js';
import { MAT, sharpen } from './materials.js';
import asphaltMap from './pbr/asphalt-map.jpg'; import asphaltNormal from './pbr/asphalt-normal.jpg'; import concreteMap from './pbr/concrete-map.jpg'; import concreteNormal from './pbr/concrete-normal.jpg';
import { LampRig } from './materials.js';
import * as P from './scenery.js';
import { settle } from './junction.js';
import { Reverse, CALM } from './reverse.js';
import { Traffic } from './traffic.js';
import { TrafficView } from './traffic-view.js';
import { NOW } from './day.js';
import { readCars, readPines, readGround } from './packs.js';
import { CloseCalls } from './closecalls.js';
import { Police, flashAt } from './police.js';

const canvas = document.querySelector('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.autoClear = false; Live.renderer = renderer;
setAnisotropy(renderer.capabilities.getMaxAnisotropy());
sharpen(renderer, ...Object.values(MAT));                          // drawn before the card was known
await new Promise((r) => setTimeout(r, 40));                      // lets 'loading' be painted before the shaders compile
await loadPhotos({ asphalt: { map: asphaltMap, normal: asphaltNormal }, concrete: { map: concreteMap, normal: concreteNormal } });
const START = 520, HOME = { shuto: ['shibuya', 'kasumigaseki'], open: ['open'], bahn: ['bahn'] }, traffic = new Traffic(), police = new Police(traffic), calls = new CloseCalls(), sim = new Sim(), reverse = new Reverse(); sim.s = START;
const world = new World(renderer), cockpit = new Cockpit(renderer), audio = new Audio(), hud = new Hud();
const sparks = new Sparks(world.scene), crash = new Crash(world.scene, sparks), cars = new TrafficView(world, world.day); world.cars = cars; crash.traffic = traffic;
cockpit.rigs.push(new LampRig(world.scene));                       // the wreck is lit by the same lamps
let ready = false;
const rider = new RiderCam();

// --- the camera: two HDR targets and one final shader --------------------------
const post = new Post(renderer);
let quality = 1, W = 0, Hh = 0;
function resize() {
  W = innerWidth; Hh = innerHeight; if (!W || !Hh) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * quality); renderer.setSize(W, Hh, false);
  const b = renderer.getDrawingBufferSize(new THREE.Vector2()); post.setSize(b.x, b.y);
}
addEventListener('resize', resize); resize();

/** The look: sky colours follow the preset. */
function look3() { const s = T.visualPreset === 'Tokyo Dusk' ? 'dusk' : 'night'; if (s !== world.skyName) { world.setSky(s); cockpit.environments(s); } if (!!T.afterRain !== world.shared.uRain.value > 0.5) world.setRain(T.afterRain); }
/** A .glb from the drawer, or null for the built-in bike. */
async function setBike(bytes) {
  if (!bytes) { cockpit.setModel(null); crash.setModel(null); return null; }
  const m = await loadBike(bytes); try { cockpit.setModel(m); sharpen(renderer, cockpit.fit); crash.setModel(m, cockpit.wreckKit(m)); cockpit.casts(); if (ready) warm(); } catch (e) { cockpit.setModel(null); crash.setModel(null); e.dropped = true; throw e; }
  return m;
}

/** A rigged .glb of arms from the drawer, or null for the built-in ones. */
async function setArms(bytes) { if (!bytes) { cockpit.setArms(null); return null; } const a = await loadArms(bytes); cockpit.setArms(a.rig); sharpen(renderer, cockpit.rider.group); return { ...a.info, tris: a.rig.tris, bones: a.rig.bones }; }
/** A phone from the drawer, or null for the plain slab. */
async function setPhone(bytes) { const m = bytes ? await loadPhone(bytes) : null; cockpit.phone.set(m); if (m) sharpen(renderer, m.group); crash.setPhone(cockpit.phone.twin()); return m; }
/** Photographed surfaces from files the rider has: 'asphalt' or 'concrete', or null files to go back to the built-in one. */
/** Cars, pines or the interstate's surfaces, from a pack or (null) drawn. */
async function setPack(kind, bytes) {
  if (kind === 'cars') { const p = bytes ? await readCars(bytes) : null; cars.setPack(p); traffic.reset(traffic.rs ?? sim.s, 60); return p?.info; }
  if (kind === 'pines') { const p = bytes ? await readPines(bytes, { ...world.day, uTimeV: world.shared.uTime }, renderer) : null; world.pack('setPines', p?.pines || null); return p?.info; }
  const g = bytes ? await readGround(bytes, Math.min(16, renderer.capabilities.getMaxAnisotropy())) : null; world.pack('setSurfaces', g?.set || null); return g?.info;
}
async function setSurface(kind, files) { const n = await readSurface(kind, files); world.resurface(); return n; }

cockpit.armsDue = true;      // no built-in arms for the half second it takes to find the real ones
const drawer = new Drawer({ note: (t) => hud.note(t), setBike, setArms, setPhone, setPack, armsSettled: () => { cockpit.armsDue = false; }, setSurface, setClips: (set, bufs) => audio.setClips(set, bufs), clearClips: () => audio.clearClips(), onChange: (k) => { if (k === 'defaultRig' || !k) rider.rig = T.defaultRig; look3(); if (ready) travel(); cockpit.applyFit(); crash.applyFit(); if (!k || k.startsWith('phone')) { cockpit.phone.place(); crash.setPhone(cockpit.phone.twin()); } } });
rider.rig = T.defaultRig;
look3();

/** Close the books on a run: what it scored, against the best on this map. Kept for next time. */
let told = false, runs = {}; try { runs = JSON.parse(localStorage.getItem('otabai.runs') || '{}') || {}; } catch { /* no storage here */ }
const mark = () => { const b = runs[MAPS[T.map].runs || T.map] ||= {}; calls.best = +b.score || 0; return b; };
function finish() { const b = mark(), r = calls.end(); b.score = r.best; b.top = Math.max(+b.top || 0, r.top); b.combo = Math.max(+b.combo || 0, r.longest); try { localStorage.setItem('otabai.runs', JSON.stringify(runs)); } catch { /* fine */ } r.topEver = b.top; hud.run(r); return r; }
/** Move to the map named in the settings, at a standstill's notice. */
let map = null;
function travel() { if (T.map === map) return; const first = map === null; if (!first && !told) finish(); map = T.map; mark(); R.begin(...HOME[map]); world.setMap(map); cockpit.setMap(map, world.day); sim.s = START; told = true; if (!first) { respawn(); hud.note(MAPS[map].name); } }

// --- actions -------------------------------------------------------------------
function respawn() {
  crash.stop(); audio.recover(); post.final.u.trauma.value = post.final.u.red.value = 0; dashT = 1; reverse.reset(); if (calls.top > 1 && !told) finish(); told = false; cockpit.settle(); cockpit.phone.smash(false); sim.reset(); R.follow(sim); traffic.reset(sim.s); hud.combo(calls); snap(prev); snap(cur); rider.reset(); sparks.p.length = 0; stop = 0; white = 0; acc = 0; sim.events.length = 0;
}
const input = new Input({
  any: () => audio.unlock(),
  cam: () => { rider.cycle(); hud.note(RIGS[rider.rig].name + ' cam'); },
  mode: () => { T.autoShift = !T.autoShift; drawer.sync(); drawer.save(); hud.note(T.autoShift ? 'auto' : 'manual'); },
  reset: respawn, legend: () => hud.legend(),
  phone: () => { if (!T.phone) return hud.note('phone is off, see visuals'); if (rider.rig > 1) return hud.note('phone: visor or chest cam'); input.freeArrows(); hud.note(cockpit.phone.toggle() ? 'phone: arrows, enter, esc' : 'phone off'); },
  beam: () => { if (crash.active || beam < 0.42) return; beam = 0; about.S = sim.s; about.d = sim.d; about.v = sim.v; const r = reverse.v > 0 ? null : traffic.flash(about); if (r === 'yes') audio.event({ type: 'eye', side: MAPS[map].slowSide }, st); },
  take: (c, again) => { const s = cockpit.phone.screen; if (!s.focus || !T.phone || crash.active || rider.rig > 1 || !/^(Arrow(Up|Down|Left|Right)|Enter|NumpadEnter|Escape|Backspace)$/.test(c)) return false; if (!again || c.startsWith('Arrow')) s.press(c === 'NumpadEnter' ? 'Enter' : c); return true; }, drawer: () => drawer.toggle(),
});
document.querySelector('#grip').onclick = (e) => { e.currentTarget.blur(); drawer.toggle(); };

// --- state interpolation ---------------------------------------------------------
const LERP = ['s', 'd', 'psi', 'v', 'lean', 'pitch', 'bar', 'osc', 'rpm', 'throttle', 'clutch', 'tuck', 'aLong', 'wobble', 'slip', 'fork', 'strain', 'shiver', 'draft'];
const prev = {}, cur = {}, st = {};
const snap = (o) => { for (const k of LERP) o[k] = sim[k]; };
snap(prev); snap(cur);
let beam = 9, acc = 0, last = 0, stop = 0, white = 0, slide = 0, frames = 0, slow = 0, dashT = 0;
/** Everyone else, one physics step on, and what the bike did among them. */
const flash = { r: 0, b: 0 }, wail = [{ g: 0, x: 0, v: 0 }, { g: 0, x: 0, v: 0 }]; 
const air = {}, about = { S: 0, d: 0, v: 0, gone: false };
function drive() {
  about.S = sim.s; about.d = sim.d; about.v = reverse.v > 0 ? 0 : sim.v; about.gone = false; traffic.step(DT, about); if (!sim.crashed) police.step(DT, about); calls.worth = police.worth; if (sim.crashed || !traffic.v.length) { sim.draft = 0; calls.step(DT, sim, traffic); return; }
  traffic.wake(about, air); sim.draft += (Math.min(1, air.pull * T.slipstream * (0.4 + 0.6 * sim.tuck)) - sim.draft) * (1 - Math.exp(-(air.pull > sim.draft ? 2.2 : 4) * DT));
  const hit = traffic.touch(sim); calls.step(DT, sim, traffic); if (!hit) return; const x = Math.abs(hit.rel);
  if (x < 3.5 && (hit.rear || sim.v < 5)) { sim.v = Math.max(0, Math.min(sim.v, hit.c.v - 1)); if (!hit.rear) sim.d -= hit.side * 0.02; return; }       // a nudge at parking speed is only a nudge
  // along the side at a shallow angle is a scrape: off its door, a little slower, combo gone
  if (!hit.rear && hit.into < T.sideCrash && hit.deep < 0.5) { sim.d -= hit.side * (hit.deep + 0.02); sim.scrape(hit.side, hit.into, 'car'); traffic.brush(hit); return; }
  sim.hitSide = hit.side; crash.into = { ...hit, H: hit.c.kind.H, L: hit.c.kind.L, v: hit.c.v }; sim.crash('traffic'); traffic.knock(hit);
}
const nothing = new THREE.Scene(), joints = [0, 0], tmpM = new THREE.Matrix4(); let level = 0.6;
const origin = { x: 0, y: 0, z: 0 }, pose = {}, look = {}, aim = { x: 0.5, y: 0.5, road: 0, k: 1 }, focus = new THREE.Vector3(), normal = new THREE.Vector3();
const perf = { ms: 16.7, cpu: 0 };

function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.max(0, (now - last) / 1000); last = now;
  const dt = Math.min(raw, 0.1), t0 = performance.now();          // clamp: a stall costs time, never a spiral
  if (!raw || !W) return;

  // --- simulate
  const inp = input.read();
  if (stop > 0) stop -= dt;                                          // hit-stop: the world holds its breath
  else if (crash.active) { const h = crash.advance(dt); for (let t = dt * crash.scale; t > 1e-5; t -= DT) { about.S = crash.s; about.d = crash.head.d; about.v = Math.max(0, crash.head.vs); traffic.step(Math.min(DT, t), about); } slide = h.slide; if (h.hit > 1.5) audio.event({ type: 'bounce', hit: h.hit }, st); }
  else {
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      Object.assign(prev, cur); input.shifts(inp); if (input.bot) input.bot(inp, sim);
      const key = inp.brake; reverse.take(inp); sim.step(inp); settle(sim, prev); reverse.run(sim, inp, prev, DT); drive(); inp.brake = key; snap(cur);
      if (sim.crashed) { Object.assign(prev, cur); break; }
    }
  }
  const a = sim.crashed ? 1 : acc / DT;
  for (const k of LERP) st[k] = prev[k] + (cur[k] - prev[k]) * a;
  st.osc += st.shiver; st.bar += st.shiver * 0.06;
  R.pose(st.s, pose); st.h = pose.h; st.g = pose.g;
  st.gear = reverse.on || reverse.v > 0 ? 'R' : sim.gear; st.back = reverse.v * CALM; st.walk = reverse.amount; st.step = reverse.step; if (reverse.v > 0) { st.v = reverse.v; st.bar += reverse.bar * 0.7; } st.steer = inp.steer; st.onRumble = sim.onRumble; st.fuelCut = sim.fuelCut; st.wobbling = sim.wobbling; st.crashed = sim.crashed;

  // --- events
  for (const e of police.events) { const ph = cockpit.phone.screen, p = T.phone; audio.chirp(e.type); if (e.type === 'spotted') { if (p) ph.notify('Cops on you', e.why === 'speed' ? `Speeding, ${e.kmh} km/h` : 'Reckless riding', true); } else if (e.type === 'again') { if (p) ph.notify('Spotted again', 'Break the line of sight', true); } else if (e.type === 'escaped') { calls.add(e.bonus); if (p) ph.notify('You lost them', `+${e.bonus.toLocaleString('en-US')} points`); } else if (e.type === 'boxed' && !sim.crashed) { sim.hitSide = 1; sim.crash('boxed'); Object.assign(prev, cur); st.crashed = sim.crashed; } } police.events.length = 0; hud.police(police);
  let crashed = null;
  for (const e of sim.events) {
    audio.event(e, st);
    if (e.type === 'shift') cockpit.dab();
    if (e.type === 'shift' && e.dir > 0) { rider.kick(0.9 * e.load); rider.shift(0.35 + 0.65 * e.load); }
    else if (e.type === 'limit') { rider.nod.v -= 7 * T.limiterBounce; rider.bump.v -= 0.35 * T.limiterBounce; }
    else if (e.type === 'pop') rider.kick(e.kick);
    else if (e.type === 'land') rider.bump.v -= (0.5 * e.hit + 2 * e.hit * e.hit) * T.landingShake;
    else if (e.type === 'eye') rider.bump.v -= 0.7;
    else if (e.type === 'graze') { for (const [n, h] of [[34, 0.62], [22, 0.95], [14, 0.3]]) sparks.burst(n, st.s + 0.4, st.d + e.side * 0.42, h, st.v * 0.94, -e.side * (1.5 + 0.2 * e.into), 4); rider.bump.v -= 3.2; calls.drop(); }
    else if (e.type === 'crash') crashed = e;
  }
  sim.events.length = 0;

  for (const e of calls.events) { if (e.type === 'whoosh') { audio.event(e, st); cockpit.gust = Math.max(cockpit.gust || 0, Math.min(1.4, (e.big ? 1.3 : 0.8) * (1.6 - e.gap * 0.35))); } else if (e.type === 'close') { police.saw(e); audio.event(e, st); hud.close(e); rider.bump.v -= 0.35; } } calls.events.length = 0; hud.combo(calls);

  // --- place everything around the bike (origin = bike on the ground)
  const aspect = W / Hh, cam = rider.cam;
  if (!crash.active) {
    origin.x = pose.x + Math.cos(pose.h) * st.d; origin.y = pose.y; origin.z = pose.z + Math.sin(pose.h) * st.d;
    if (!cockpit.model) cockpit.body.visible = rider.rig !== 2;            // the low cam sits where the built-in fairing sweeps
    // Steel joints: front wheel, then rear. Seen, not felt by the physics.
    const kind = R.where(st.s), slabs = kind.e.type === 'open', gap = slabs ? kind.e.site.JOINT : P.JOINT, beat = (o) => Math.floor((slabs ? st.s - kind.S0 + o : st.s + o - P.JOINT_AT) / gap); for (const [i, o] of [[0, 0.75], [1, -0.7]]) { const b = gap ? beat(o) : 0; if (gap && b === joints[i] + 1 && T.expansionThump && (slabs || kind.e.type === 'main') && st.v > 4 && !(i === 0 && st.pitch > 0.05)) { const k = Math.min(1, 0.45 + st.v / 130) * (slabs ? 0.55 : 1); rider.bump.v -= (i ? 0.34 : 0.5) * k; if (!i) cockpit.bump(0.42 * k); } joints[i] = b; }
    st.brake = sim.brake; cockpit.low = rider.rig === 2; cockpit.exposure = post.exposure; cockpit.update(st, dt);
    rider.update(st, cockpit.bike.matrixWorld, dt, input.lookBack, aspect, origin);
    cockpit.poseArms(st, rider.v3, rider.rig === 1);
    if (crashed) { if (police.hunting) police.over = true; finish(); told = true; crash.start(crashed.kind, st, cam, sim.hitSide || 1); stop = T.hitStop / 1000; white = 0.16; slide = 0; dashT = 1; if (crash.force > 0.5) cockpit.phone.smash(true); if (crash.cell) crash.cell.visible = T.phone; }
  }
  if (crash.active) {
    R.pose(crash.s, pose); origin.x = pose.x; origin.y = pose.y; origin.z = pose.z;
    st.v = crash.place(cam, origin, stop > 0 ? 0 : dt, aspect, rider) * crash.scale;      // what the eye sees go by, slowed with everything else
  }
  if (!crash.active) { sparks.vs = st.v; sparks.vd = 0; }
  sparks.update(stop > 0 ? 0 : dt * crash.scale, origin);
  const S = crash.active ? crash.s : st.s; cockpit.phone.screen.traffic = traffic; cockpit.phone.screen.police = police; cockpit.phone.update(st, S, dt, post.exposure);
  cam.updateMatrixWorld();
  cam.getWorldDirection(world.look); world.update(S, origin, cam.position, st.v, dt); cars.update(traffic, origin, crash.active || stop > 0 ? 0 : DT - acc, daylit(map), T.afterRain, NOW.lamp, S);
  const L0 = P.lightLevel(S + 6); level += (P.lightLevel(S + Math.min(60, 8 + st.v * 0.4)) - level) * (1 - Math.exp(-2.6 * dt));
  cockpit.light(S, st.d, origin, L0, dt); cockpit.wash(traffic, S, crash.active ? 0 : st.d, origin, crash.active || stop > 0 ? 0 : DT - acc, flashAt(world.shared.uTime.value, flash)); beam += dt; world.flash = beam < 0.14 || (beam > 0.21 && beam < 0.36) ? 1 : world.flash * Math.exp(-dt * 22); world.setHead(crash.active ? crash.lamp(tmpM) : cockpit.head.matrixWorld);

  // --- draw
  const fov = cam.fov, wide = (f) => 2 * Math.atan(Math.tan(f * Math.PI / 360) * post.stretch) * 180 / Math.PI;
  cam.near = 0.12; cam.far = 3500; cam.fov = wide(fov); cam.updateProjectionMatrix();
  R.pose(S + (input.lookBack ? -90 : 90), look);
  focus.set(look.x - origin.x, look.y - origin.y + 1, look.z - origin.z).project(cam);
  const u = post.final.u, sp = speedSense(st.v * 3.6), riding = !crash.active, visorCam = riding && rider.rig === 0;
  if (focus.z < 1) {
    // Where the road leads can change in one frame at a fork. The centre of the blur then glides over instead of jumping.
    const x = Math.min(1.1, Math.max(-0.1, focus.x * 0.5 + 0.5)), y = Math.min(1.1, Math.max(-0.1, focus.y * 0.5 + 0.5)); if (aim.road !== R.ride.version) { aim.road = R.ride.version; aim.k = 0; } aim.k = Math.min(1, aim.k + dt * 1.4);
    aim.x += (x - aim.x) * (aim.k < 1 ? 1 - Math.exp(-(4 + 40 * aim.k * aim.k) * dt) : 1); aim.y += (y - aim.y) * (aim.k < 1 ? 1 - Math.exp(-(4 + 40 * aim.k * aim.k) * dt) : 1); u.c.value.set(aim.x, aim.y);
  }
  white *= Math.exp(-(stop > 0 ? 4 : 16) * dt);
  const fk = felt(st.v * 3.6), ss = (a, b) => { const x = Math.min(1, Math.max(0, (fk - a) / (b - a))); return x * x * (3 - 2 * x); }; u.lane.value = riding && daylit(map) ? T.centreSharp * ss(30, 90) : 0; u.edge.value = riding ? T.edgeBlur * (ss(50, 110) + 0.35 * ss(226, 470)) : 0;      // past the anchor the middle clears a little while the edges go on tearing
  u.blur.value = T.speedBlur * sp * smearGate(st.v * 3.6); if (crash.active) {
    // colour drains in the first half second; the red edge beats with the heart, then fades to a trace
    const g = T.crashGrade * (0.55 + 0.45 * Math.min(1, crash.force)), x = crash.rt; u.trauma.value = g * 0.76 * Math.min(1, x / 0.45); u.red.value = g * (0.10 + 0.9 * Math.exp(-x * 0.55) * (0.62 + 0.38 * Math.sin(x * 5.6)) * Math.min(1, x / 0.12 + 0.4)); u.c.value.set(0.5, 0.5); u.blur.value = 0.5 * T.speedBlur * Math.exp(-x * 1.4) + 0.12 * Math.min(1, st.v / 40);
  }
  u.vig.value = Math.min(0.84, T.vignette * sp * (0.75 + 0.35 * st.tuck)); u.asp.value = aspect; u.white.value = white < 0.01 ? 0 : white;
  if (daylit(map)) post.exposure = NOW.expo * (T.afterRain ? 1.35 : 1); else post.exposure = (world.skyName === 'dusk' ? 2.3 : 4.1) * Math.pow(0.62 / level, 0.95 * T.autoExposure);
  const raw3 = T.visualPreset === 'Raw Clean'; u.dist.value = T.goproDistortion * 0.2; const wetGlass = T.afterRain && T.rainDrops; u.drops.value = wetGlass && visorCam ? 1 : 0; cockpit.glass.userData.u.uDrops.value = wetGlass ? 1 : 0; u.ca.value = T.chromaticAberration * (daylit(map) ? 0.4 : 1) * (riding ? 0.35 + 0.65 * sp : 1) + (crash.active ? T.crashGrade * (0.5 + 3.2 * Math.exp(-crash.rt * 1.3)) : 0); u.bloom.value = T.bloomStrength; u.punch.value = T.colorPunch; u.grain.value = (raw3 ? 0 : 0.028) + (crash.active ? 0.035 * T.crashGrade : 0); u.seed.value = (now * 0.06) % 97;
  u.lens.value = T.lensDirt ? 1 : 0; u.visor.value = T.visorRim && visorCam ? 0.55 + 0.45 * st.tuck : 0; u.warm.value = T.visorRim && riding && rider.rig < 2 ? st.tuck * 0.7 : 0;
  cockpit.dash.mat.color.setScalar(1.75 / post.exposure); if (cockpit.dash.bar) cockpit.dash.bar.uniforms.gain.value = 2.6 / post.exposure; if (!riding) MAT.red.emissiveIntensity = 0.9 / post.exposure;

  normal.set(-Math.sin(pose.h) * pose.g, 1, Math.cos(pose.h) * pose.g).normalize(); if (daylit(map)) world.open.shadow(cockpit.bike.matrixWorld, normal, cockpit.root.position, riding && !T.afterRain && NOW.col[0] > 1, S, st.d, pose.h); world.mirror(cam, normal);
  renderer.setRenderTarget(post.world); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(world.scene, cam);
  renderer.setRenderTarget(post.bike); renderer.setClearColor(0x000000, 0); renderer.clear();
  if (riding) {
    if ((dashT += dt) > 0.033) { cockpit.dash.draw(st, now / 1000, dashT); dashT = 0; }
    // The bike keeps a steadier lens than the road, so the dash stays readable while the world stretches with speed.
    const calm = rider.rig < 2 ? 0.7 : 0, rest = rider.restFov; cam.near = 0.02; cam.far = 20; cam.fov = wide(fov + (Math.min(fov, rest) - fov) * calm); cam.updateProjectionMatrix(); renderer.render(cockpit.scene, cam);
  } else { if (stop <= 0 && (dashT += dt) > 0.033) { cockpit.dash.broken(st, crash.rt, crash.dashFor); dashT = 0; } renderer.render(nothing, cam); }                              // a multisampled target only shows its clear once something is drawn to it
  post.render(); cam.fov = fov;
  st.told = crash.told; st.hitAt = crash.speed;
  hud.update(st, st.rpm > T.redline * 0.945 && now % 130 < 75, rider.rig < 2);
  audio.update(st, dt, crash.active ? slide : 0, crash.active && stop <= 0 ? crash.scale : 1);

  let near = 0; if (police.hunting || police.over) for (const c of traffic.cops) if (!c.off && c.cop.on) { const g = c.S - S, i = near < 2 ? near++ : Math.abs(g) < Math.abs(wail[0].g) ? 0 : 1, w = wail[i]; w.g = g; w.x = c.X - (crash.active ? 0 : st.d); w.v = (g > 0 ? 1 : -1) * ((crash.active ? 0 : st.v) - c.v) * Math.abs(g) / Math.hypot(g, w.x, 2); } audio.siren(wail, near, dt, map, crash.active && stop <= 0 ? crash.scale : 1);

  // --- keep 60: if this machine can't, trade pixels, not frames
  perf.ms += (raw * 1000 - perf.ms) * 0.05; perf.cpu += (performance.now() - t0 - perf.cpu) * 0.05;
  if (++frames > 120 && document.hasFocus()) { slow = perf.ms > 19.5 ? slow + 1 : 0; if (slow > 90 && quality > 0.55) { quality -= 0.15; slow = 0; resize(); } }
}

// Embedded in another page (such as Claude), keys only arrive once this frame has focus. Say so, only then.
if (window.self !== window.top) {
  const wake = document.querySelector('#wake'), show = () => wake.classList.toggle('on', !document.hasFocus());
  addEventListener('focus', () => { show(); hud.legend(true); hud.legendTimer = setTimeout(() => hud.legend(false), 5000); });
  addEventListener('blur', show); addEventListener('pointerdown', () => { window.focus(); show(); }); show();
}
document.addEventListener('visibilitychange', () => audio.suspend(document.hidden));
// Compile every shader and upload every chunk up front, so the first lap has no hitches.
function warm() {
  const hid = []; const all = (s) => s.traverse((o) => { if (!o.visible) { hid.push(o); o.visible = true; } if (o.isMesh) { o.userData.fc = o.frustumCulled; o.frustumCulled = false; } });
  cockpit.light(sim.s, 0, origin, 0.6); all(world.scene); all(cockpit.scene); for (const r of cockpit.rigs) r.sun.visible = daylit(map);
  renderer.setRenderTarget(post.world); renderer.render(world.scene, rider.cam); renderer.setRenderTarget(post.bike); renderer.render(cockpit.scene, rider.cam); renderer.setRenderTarget(null);
  for (const s of [world.scene, cockpit.scene]) s.traverse((o) => { if (o.isMesh) o.frustumCulled = o.userData.fc; }); for (const o of hid) o.visible = false;
}
travel(); traffic.reset(sim.s); world.update(sim.s, origin, rider.cam.position, 0, 0); cars.update(traffic, origin, 0, daylit(map)); warm(); ready = true; cockpit.setModel(null); document.querySelector('#load').classList.add('off');
last = performance.now();
requestAnimationFrame(frame);

// Console handle for poking at things while tuning.
window.OTABAI = { sim, world, cockpit, post, setBike, T, input, rider, crash, audio, drawer, traffic, police, calls, cars, runs, travel, renderer, perf, applyTuning, respawn, road: R, get quality() { return quality; } };
