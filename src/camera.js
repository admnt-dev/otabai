// ---------------------------------------------------------------------------
// Three first-person mounts, plus the layers that sell the speed: FOV kick,
// g-force head travel, apex look, engine buzz, wind buffet, rumble and wobble.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { TUNING as T, speedSense, felt } from './tuning.js';
import * as R from './road.js';

const DEG = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// peek: leans out past the raised nose in a wheelie.
// pos: bike-space eye point. tuckPos: where it goes when tucked. lock: share of the horizon lock used.
// head: how much of the head-travel springs apply. vib: vibration multiplier. pitchFollow: scales T.wheelieLook, the share of a wheelie the view takes.
export const RIGS = [
  { name: 'visor', pull: 1, pos: [0, 1.37, 0.17], tuckPos: [0, 1.2, -0.13], look: (t, sp) => -T.headPitch + 5 * t - 5 * Math.max(0, 1 - sp * 2.5), lock: 1, head: 1, vib: 1, wind: 1, fov: () => 0, pitchFollow: 1, peek: 1 },
  { name: 'chest', pull: 0.6, pos: [0, 1.16, 0.12], tuckPos: [0, 1.1, -0.04], look: (t) => -5 + 2 * t, lock: 0, head: 0.3, vib: 2.1, wind: 0.5, fov: () => T.fovChest, pitchFollow: 1.6, peek: 1 },
  { name: 'low', pull: 0, pos: [0.35, 0.42, -0.4], tuckPos: [0.35, 0.37, -0.4], look: () => 1, lock: 0.15, head: 0, vib: 1.5, wind: 0.7, fov: () => T.fovLow, pitchFollow: 2 },
];

/** Underdamped spring: overshoots a touch, so the head has mass. */
class Spring {
  constructor(w, z) { this.w = w; this.z = z; this.x = 0; this.v = 0; }
  to(target, dt) { const n = Math.ceil(dt / 0.008); const h = dt / n; for (let i = 0; i < n; i++) { this.v += (this.w * this.w * (target - this.x) - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; } return this.x; }
}

export class RiderCam {
  constructor() {
    this.cam = new THREE.PerspectiveCamera(60, 1, 0.12, 3500);
    this.cam.rotation.order = 'YXZ';
    this.rig = T.defaultRig; this.mix = 1; this.from = null;
    this.surge = new Spring(9, 0.62); this.side = new Spring(8, 0.8); this.dive = new Spring(10, 0.6);
    this.look = new Spring(5, 1); this.back = new Spring(13, 0.95); this.bump = new Spring(26, 0.35);
    this.nod = new Spring(24, 0.42); this.snap = 0; this.walk = new Spring(5.5, 0.85);
    this.pull = new Spring(4.5, 0.85);
    this.rush = new Spring(11, 0.7); this.torque = 0; this.punch = 0; this.fov = T.fovBase; this.restFov = 60; this.t = 0; this.v3 = new THREE.Vector3();
  }
  cycle() { this.rig = (this.rig + 1) % RIGS.length; }
  kick(x) { this.punch = Math.min(1.5, this.punch + x); }
  reset() { for (const k of ['surge', 'side', 'dive', 'look', 'bump', 'nod', 'walk', 'rush', 'back', 'pull']) { this[k].x = 0; this[k].v = 0; } this.punch = 0; this.snap = 0; }
  /** Drive drops out and slams back: the head tips forward, then back, and the view snaps wider for a moment. */
  shift(k) { this.nod.v -= 38 * k; this.snap = k; this.surge.v -= 0.62 * k * T.gSnap * Math.min(1, this.shove || 0); this.rush.v -= 5 * k * T.gSnap; }

  setFov(h, aspect) {
    // The sliders are horizontal degrees on a 16:9 screen; other shapes keep the same vertical view.
    if (h > 132) h = 132 + 18 * (1 - Math.exp(-(h - 132) / 18));                    // eases toward 150, so a hard pull still shows at the very top
    this.cam.fov = 2 * Math.atan(Math.tan(clamp(h, 20, 152) * DEG / 2) / (16 / 9)) / DEG;
    this.cam.aspect = aspect;
  }

  update(st, bikeMatrix, dt, lookBack, aspect, origin) {
    const rig = RIGS[this.rig] || RIGS[0], cam = this.cam;
    this.t += dt; const t = this.t, sp = st.v / 83.3, kmh = st.v * 3.6;

    // --- weight: squat back on the gas, dive on the brakes, slide into the turn
    const gx = clamp(st.aLong / 9.81, -1.4, 1.4) * T.gShift;
    // shove: how hard the engine is shoving right now, 0..1. Biggest in 1st to 4th, fading as the air takes over.
    const shove = this.shove = clamp(st.aLong / 9, 0, 1) * smooth(st.throttle, 0.3, 0.95) * (1 - 0.45 * smooth(kmh, 230, 330)) * (st.back > 0 ? 0 : 1);
    const surge = this.surge.to(gx * 0.055 + (gx < 0 ? gx * 0.05 : 0), dt) * (gx > 0 ? rig.pull : rig.head);
    const dive = this.dive.to(gx, dt) * rig.head;
    const side = this.side.to(Math.sin(st.lean) * 0.15 * T.leanShift, dt) * rig.head;
    const bump = this.bump.to(0, dt), nod = this.nod.to(0, dt);      // nod: about 1 at its deepest
    const deep = smooth(Math.abs(st.lean) / DEG, T.leanTextureFrom, T.leanTextureFrom + 18) * smooth(kmh, 30, 110) * T.leanTexture * (st.pitch > 0.1 ? 0 : 1);

    // --- apex look: aim at where the lane goes about a second from now
    const ahead = clamp(st.v * 1.1, 12, 100), k = R.curvature(st.s + ahead * 0.6);
    const look = this.look.to(clamp(k * ahead * 0.5 - st.psi * 0.4, -0.3, 0.3) * T.apexLook, dt) * (0.35 + 0.65 * rig.head);

    // --- vibration
    const slow = st.back > 0 ? st.back * 3.6 : kmh, S = T.shake * rig.vib, n = (f, p) => Math.sin(t * f * 6.283 + p);
    const buzz = S * (0.25 + 0.75 * st.throttle) * Math.pow(st.rpm / 14000, 1.6);
    const tar = S * (smooth(felt(slow), 30, 300) + 0.45 * smooth(felt(slow), 226, 480));
    const wind = T.shake * T.windShake * rig.wind * speedSense(slow) * (1 - 0.55 * st.tuck) * (1 - 0.4 * (st.draft || 0));
    // Full torque above 10,000: the whole bike shivers. New random values each frame, so it reads as grain, not as a sway.
    this.torque += (T.torqueShake * T.shake * st.throttle * smooth(st.rpm, 9600, 12600) * (st.fuelCut ? 0.35 : 1) * (0.35 + 0.65 * shove) - this.torque) * (1 - Math.exp(-14 * dt));
    const q = this.torque * (rig.pull < 1 ? 1.2 : 1), jit = () => Math.random() + Math.random() - 1;
    const rum = T.shake * T.rumbleShake * st.onRumble * smooth(slow, 15, 120);
    let vx = buzz * 0.0006 * n(41, 0), vy = buzz * 0.0008 * n(47, 1) + tar * 0.0016 * (n(13.3, 2) + 0.7 * n(21.7, 0.5)) + rum * 0.011 * n(27, 0) + bump * 0.1;
    let rx = buzz * 0.0005 * n(43, 2) + tar * 0.0011 * n(17.1, 1) + wind * 0.0032 * (n(3.1, 0) + n(5.3, 2) * 0.7) + rum * 0.0085 * n(23, 1) + bump * 0.05;
    let ry = wind * 0.0028 * (n(2.3, 1) + n(4.7, 0) * 0.7) + rum * 0.005 * n(19, 2);
    let rz = tar * 0.0012 * n(11.9, 0) + wind * 0.0045 * (n(1.9, 2) + 0.6 * n(4.1, 1)) + rum * 0.008 * n(29, 0);
    const grain = T.shake * rig.vib * deep; vy += grain * 0.0011 * (n(31, 0) + 0.8 * n(37.7, 2)); rx += grain * 0.0007 * n(34.3, 1); rz += grain * 0.0009 * n(28.9, 2);
    rx += nod * T.shiftNod * DEG;
    vx += q * 0.0007 * jit(); vy += q * 0.0011 * jit(); rx += q * 0.0011 * jit(); ry += q * 0.0006 * jit(); rz += q * 0.0009 * jit();
    const W = st.osc * T.wobbleShake; ry += W * 0.034; rz -= W * 0.05; vx += W * 0.02;

    // --- walking it backwards: weight goes from foot to foot, the head dips and turns to look over the right shoulder
    const w = this.walk.to(st.walk || 0, dt), go = w * smooth(st.back || 0, 0.1, 2.2), foot = Math.sin((st.step || 0) * Math.PI), push = Math.abs(foot), away = w * (lookBack ? 0 : 1) * (0.35 + 0.65 * rig.head);
    vx += go * 0.024 * foot; vy -= go * 0.016 * push; rz -= go * 0.020 * foot; rx -= go * 0.010 * push; ry -= away * 0.24 + go * 0.010 * foot; rx -= away * 0.085; vx += away * 0.045; vy -= away * 0.018;

    // --- in a slipstream the bike is drawn forward and the buffeting goes quiet
    const pull = this.pull.to(st.draft || 0, dt);

    // --- eye point, carried by the leaning, pitching bike
    const tk = smooth(st.tuck, 0, 1), P = rig.pos, Q = rig.tuckPos;
    const back = this.back.to(lookBack ? 1 : 0, dt);
    const peek = this.peek = rig.peek ? smooth(st.pitch, 0.1, 0.6) : 0;            // stretch up and lean out to see past a wheelie
    this.v3.set(P[0] + (Q[0] - P[0]) * tk + peek * 0.4 + side + vx + back * 0.16, P[1] + (Q[1] - P[1]) * tk - Math.abs(side) * 0.25 + peek * 0.1 + vy - st.fork * 0.6 - Math.max(0, -dive) * 0.03, P[2] + (Q[2] - P[2]) * tk + surge - 0.05 * pull);
    cam.position.copy(this.v3).applyMatrix4(bikeMatrix);
    cam.position.y = Math.max(cam.position.y, 0.25 + (cam.position.x * Math.sin(st.h) - cam.position.z * Math.cos(st.h)) * st.g);   // never dip through the tarmac at full lean

    // --- orientation. The horizon lock keeps the head up while the bike falls away beneath it.
    const lock = T.horizonLock * rig.lock;
    const pitchTake = st.pitch > 0 ? Math.min(1, rig.pitchFollow * T.wheelieLook) : 0.7;
    const down = (rig.look(tk, sp) + dive * (dive < 0 ? 5 : 2.2)) * DEG;
    const flip = Math.cos(back * 2.75);
    cam.rotation.set(Math.atan(st.g) * flip + st.pitch * pitchTake * flip + down * (1 - back * 0.4) + rx - st.fork * 0.22, -(st.h + st.psi + look * (1 - back)) + ry - back * 2.75, -st.lean * (1 - lock) * flip + rz);

    this.lens(shove, tk, kmh, rig, dt, aspect);
  }

  lens(shove, tk, kmh, rig, dt, aspect) {
    // --- FOV
    const kick = speedSense(kmh) * T.fovKick, rush = this.rush.to(shove, dt);
    this.punch *= Math.exp(-4.5 * dt);
    this.restFov = 2 * Math.atan(Math.tan((T.fovBase + rig.fov()) * DEG / 2) / (16 / 9)) / DEG;       // the view with no speed in it
    const want = T.fovBase + kick + rig.fov() + T.fovPunch * (this.punch + 0.8 * tk * smooth(felt(kmh), 80, 240)) + clamp(rush, -0.4, 1.25) * T.accelFov - 5 * this.pull.x;
    this.fov += (want - this.fov) * (1 - Math.exp(-(want > this.fov ? 11 : 7) * dt));
    this.snap *= Math.exp(-13 * dt);
    this.setFov(this.fov + this.snap * T.shiftFov, aspect);
  }
}
