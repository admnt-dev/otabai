// ---------------------------------------------------------------------------
// The bike as seen from the saddle. Either the built-in cockpit, or a loaded
// .glb fitted by bike-model.js. Dash, screen, gloves and lights are the same.
// Bike space: origin on the ground under the rider, -z forward, +x right, metres.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { TUNING as T, speedSense, daylit } from './tuning.js';
import * as R from './road.js';
import * as P from './scenery.js';
import { SKIES } from './world.js';
import { MAT as M, glassMaterial, boxUV, LampRig, dress, WIND } from './materials.js';
import { Dash } from './dash.js';
import { makeGlove, gloveGeometries, gripFrame, WRIST } from './gloves.js';
/** How far each lever swings when pulled, clutch then brake (rad). */
const PULL = [0.2, -0.16];
/** How far the wrist and the rubber turn at full throttle (rad): 46 degrees, both the same, so the palm never slides. */
const TWIST = 0.803;
import { Arms } from './arms.js';
import { Mirrors } from './mirrors.js';
import { LeafShade, SUN, SUN_DIR, NOW } from './day.js';
import { MAST, EDGE, FAR } from './interstate.js';
import { SUN_FAR } from './materials.js';
import { Phone } from './phone.js';
import { STEM, RAKE } from './bike-model.js';

const box = (g, w, h, l, x, y, z, m, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
/** Round bar between two points. */
const tube = (g, a, b, r, m, r2 = r, seg = 20) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, d.length(), seg), m);
  o.position.copy(A).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); g.add(o); return o;
};
/** Flat panel from a list of points, extruded a little. */
const panel = (g, pts, m, thick = 0.012) => {
  const Q0 = pts.map((p) => new THREE.Vector3(...p)), n = new THREE.Vector3().crossVectors(Q0[1].clone().sub(Q0[0]), Q0[2].clone().sub(Q0[0])).normalize().multiplyScalar(thick), v = [], push = (...q) => q.forEach((p) => v.push(p.x, p.y, p.z)), Q = Q0.map((p) => p.clone().sub(n));
  for (let i = 1; i < Q0.length - 1; i++) { push(Q0[0], Q0[i], Q0[i + 1]); push(Q[0], Q[i + 1], Q[i]); }
  for (let i = 0; i < Q0.length; i++) { const j = (i + 1) % Q0.length; push(Q0[i], Q[i], Q[j]); push(Q0[i], Q[j], Q0[j]); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.computeVertexNormals(); boxUV(geo); const o = new THREE.Mesh(geo, m); g.add(o); return o;
};
const ease = (k, dt) => 1 - Math.exp(-k * dt);
export const fitBike = (g, on, dy = 0) => { g.position.set(on ? T.modelOffsetX : 0, (on ? T.modelOffsetY : 0) + dy, on ? T.modelOffsetZ : 0); g.rotation.y = on ? T.modelYaw * Math.PI / 180 : 0; g.scale.setScalar(on ? T.modelScale : 1); };
const DASH_N = new THREE.Vector3(0, 0.509, 0.861);         // the way the instruments face

export class Cockpit {
  constructor(renderer) {
    this.scene = new THREE.Scene(); this.renderer = renderer; this.rigs = [new LampRig(this.scene)];
    this.dashLight = new THREE.PointLight(0x9fc4ff, 0.012, 0.6, 2); this.t = 0; this.model = null; this.m3 = new THREE.Matrix3(); this.thump = { x: 0, v: 0 };
    // root (yaw + grade) > lean (roll about the contact patch) > pitch (about the rear contact) > bike
    this.root = new THREE.Group(); this.lean = new THREE.Group(); this.pitch = new THREE.Group(); this.bike = new THREE.Group(); this.root.rotation.order = 'YXZ';
    this.scene.add(this.root); this.root.add(this.lean); this.lean.add(this.pitch); this.pitch.add(this.bike); this.pitch.position.z = 0.7; this.bike.position.z = -0.7;
    // everything solid hangs off the chassis, which moves a touch against the rider: see sway()
    this.chassis = new THREE.Group(); this.bike.add(this.chassis); this.sw = { roll: [0, 0], nose: [0, 0], heave: [0, 0], lean: 0, bar: 0, pitch: 0 };
    this.head = new THREE.Object3D(); this.head.position.set(0, 0.8, -0.93); this.head.rotation.order = 'YXZ'; this.bike.add(this.head);
    this.dash = new Dash(); this.glass = glassMaterial(); this.gloveGeo = gloveGeometries(); this.arms = []; this.tmp = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
    dress(renderer); this.build(); this.rider = new Arms(this.bike); this.mirrors = new Mirrors(renderer, this.scene); this.environments();
    this.phone = new Phone(this.bars, new THREE.Matrix4().compose(STEM, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), RAKE), new THREE.Vector3(1, 1, 1)).invert());
  }

  /** A pair of gloves on two grips. Returns the group so it can be switched off. */
  hands(parent, grips, list) {
    const g = new THREE.Group(); parent.add(g);
    for (const { s, c, v } of grips) { const hand = new THREE.Group(), glove = makeGlove(), rest = gripFrame(c, v); hand.matrixAutoUpdate = false; hand.matrix.copy(rest); hand.add(glove); g.add(hand); list.push({ s, hand, glove, rest }); }
    return g;
  }

  build() {
    const b = this.chassis, body = this.body = new THREE.Group(); b.add(body); this.own = [body];
    // Tank and seat
    const tank = new THREE.SphereGeometry(1, 40, 24), tp = tank.attributes.position; for (let i = 0; i < tp.count; i++) { const x = tp.getX(i), y = tp.getY(i), z = tp.getZ(i), k = 1 - 0.45 * Math.max(0, z); tp.setXYZ(i, Math.sign(x) * Math.abs(x) ** 0.8 * 0.16 * k, y * 0.175 + 0.8, z * 0.36 - 0.03); }
    tank.computeVertexNormals(); const tg = boxUV(tank.toNonIndexed()); body.add(new THREE.Mesh(tg, M.carbon)); tube(body, [0, 0.955, -0.03], [0, 0.975, -0.034], 0.062, M.steel, 0.058, 36); tube(body, [0, 0.972, -0.034], [0, 0.978, -0.035], 0.04, M.black, 0.038, 24);
    box(body, 0.26, 0.06, 0.4, 0, 0.8, 0.45, M.matte); box(body, 0.2, 0.1, 0.42, 0, 0.88, 0.82, M.carbon, 0.22);
    // Nose, wings and side fairings
    box(body, 0.42, 0.3, 0.36, 0, 0.7, -0.5, M.matte); box(body, 0.34, 0.05, 0.22, 0, 0.895, -0.66, M.matte, 0.35); for (const s of [-1, 1]) panel(body, [[s * 0.1, 0.96, -0.68], [s * 0.225, 0.935, -0.55], [s * 0.27, 0.82, -0.42], [s * 0.12, 0.84, -0.5]], M.matte, 0.006);
    box(body, 0.3, 0.05, 0.3, 0, 0.87, -0.74, M.matte, 0.12);
    for (const s of [-1, 1]) {
      panel(body, [[s * 0.1, 0.96, -0.82], [s * 0.2, 0.965, -0.66], [s * 0.25, 0.92, -0.5], [s * 0.29, 0.82, -0.5], [s * 0.18, 0.86, -0.88]], M.carbon); panel(body, [[s * 0.18, 0.86, -0.88], [s * 0.29, 0.82, -0.5], [s * 0.27, 0.45, -0.35], [s * 0.2, 0.42, -0.62]], M.carbon);
      panel(body, [[s * 0.29, 0.82, -0.5], [s * 0.25, 0.74, -0.08], [s * 0.23, 0.4, -0.05], [s * 0.27, 0.45, -0.35]], M.carbon); box(body, 0.1, 0.018, 0.12, s * 0.31, 0.62, -0.54, M.black, 0.1, 0, s * -0.12);
    }
    // Windscreen: a bubble, coordinates across and up it for the scratches and the shift glow
    const cols = 28, rows = 10, v = [], ix = [], pane = [];
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const t = r / rows, a = (c / cols - 0.5) * 2, w = 0.2 - 0.075 * t * t; v.push(a * w * 1.02, 0.97 + 0.2 * t * (1 - 0.52 * a * a * t) - 0.05 * a * a * (1 - t), -0.82 + 0.27 * t + 0.2 * a * a); pane.push(c / cols, t); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = r * (cols + 1) + c; ix.push(i, i + 1, i + cols + 2, i, i + cols + 2, i + cols + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('aPane', new THREE.Float32BufferAttribute(pane, 2)); g.setIndex(ix); g.computeVertexNormals(); const screen = new THREE.Mesh(g, this.glass); screen.renderOrder = 5; body.add(screen);
    // Dash pod
    const pod = this.pod = new THREE.Group(); pod.position.set(0, 0.972, -0.6); pod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), DASH_N); body.add(pod);
    tube(pod, [-0.045, 0, -0.03], [-0.045, 0, -0.001], 0.052, M.matte, 0.05, 40); box(pod, 0.092, 0.066, 0.02, 0.034, 0, -0.008, M.matte); box(pod, 0.27, 0.1, 0.015, 0, -0.012, -0.034, M.matte); this.mountDash(pod, [-0.045, 0, 0.001], 0.092, [0.034, 0, 0.004], 0.081); this.dashLight.position.set(0, 0.03, 0.08); pod.add(this.dashLight);

    // Everything that turns with the bars, about the raked steering axis
    this.steerAxis = new THREE.Group(); this.steerAxis.position.copy(STEM); this.steerAxis.rotation.x = RAKE; this.fit = new THREE.Group(); b.add(this.fit); this.fit.add(this.steerAxis); this.bars = new THREE.Group(); this.steerAxis.add(this.bars);
    const f = this.ownBars = new THREE.Group(); this.bars.add(f); this.own.push(f); const grips = [];
    const plate = new THREE.Shape(); plate.moveTo(-0.155, -0.02); plate.quadraticCurveTo(-0.15, -0.075, -0.1, -0.072); plate.lineTo(-0.04, -0.05); plate.lineTo(0.04, -0.05); plate.lineTo(0.1, -0.072); plate.quadraticCurveTo(0.15, -0.075, 0.155, -0.02); plate.quadraticCurveTo(0.15, 0.03, 0.11, 0.03); plate.lineTo(0.05, 0.006); plate.lineTo(0.026, 0.04); plate.lineTo(-0.026, 0.04); plate.lineTo(-0.05, 0.006); plate.lineTo(-0.11, 0.03); plate.quadraticCurveTo(-0.15, 0.03, -0.155, -0.02);
    const pg = new THREE.ExtrudeGeometry(plate, { depth: 0.018, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 16 }); pg.rotateX(Math.PI / 2); f.add(new THREE.Mesh(pg, M.clamp)); tube(f, [0, 0, 0.018], [0, 0.012, 0.018], 0.017, M.alloy, 0.016, 6);
    for (const s of [-1, 1]) {
      tube(f, [s * 0.108, -0.55, -0.026], [s * 0.108, 0.004, -0.026], 0.027, M.black); tube(f, [s * 0.108, 0, -0.026], [s * 0.108, 0.013, -0.026], 0.0245, M.green, 0.0235, 32); tube(f, [s * 0.108, 0.013, -0.026], [s * 0.108, 0.021, -0.026], 0.0165, M.green, 0.0165, 6); tube(f, [s * 0.108 - 0.008, 0.02, -0.032], [s * 0.108 - 0.008, 0.03, -0.032], 0.0055, M.gold, 0.005, 6);
      const A = [s * 0.13, -0.05, -0.02], B = [s * 0.36, -0.115, 0.085], mix = (t) => A.map((a, i) => a + (B[i] - a) * t); tube(f, A, B, 0.011, M.satin); tube(f, mix(0.5), mix(1.02), 0.0168, M.grip); tube(f, mix(1.02), mix(1.1), 0.0185, M.alloy); box(f, 0.05, 0.04, 0.046, ...mix(0.36), M.black, 0.2, s * -0.4);
      const lv = new THREE.Group(), L0 = mix(0.3); lv.position.set(L0[0], L0[1] + 0.006, L0[2] - 0.045); f.add(lv); const L1 = mix(1.05); tube(lv, [0, 0, 0], [L1[0] - L0[0], L1[1] - L0[1], L1[2] - L0[2] - 0.022], 0.0052, M.satin); this[s < 0 ? 'ownClutch' : 'ownBrake'] = lv;
      tube(f, [s * 0.135, 0.0, -0.1], [s * 0.135, 0.036, -0.105], 0.021, M.fluid); tube(f, [s * 0.135, 0.036, -0.105], [s * 0.135, 0.05, -0.107], 0.0225, M.black);
      grips.push({ s, c: new THREE.Vector3(...mix(0.76)), v: new THREE.Vector3(...B).sub(new THREE.Vector3(...A)).normalize() });
    }
    // Steering damper across the clamp: the body stays with the frame, the rod slides
    const dm = this.ownDamper = new THREE.Group(); f.add(dm); tube(dm, [-0.095, 0.03, 0.03], [0.055, 0.03, 0.03], 0.0125, M.damper); tube(dm, [-0.075, 0.03, 0.055], [0.055, 0.03, 0.055], 0.0115, M.damper); tube(f, [-0.125, 0.03, 0.055], [0.1, 0.03, 0.055], 0.0045, M.chrome); tube(f, [0.1, 0.022, 0.055], [0.1, 0.038, 0.055], 0.011, M.gold); tube(dm, [-0.05, 0.03, 0.03], [-0.036, 0.03, 0.03], 0.0155, M.satin);
    this.label(dm, 0.01, 0.0605);
    // Front wheel, on the same axis
    const fork = this.ownFork = new THREE.Group(); f.add(fork); const c = Math.cos(RAKE), n = Math.sin(RAKE), dy = 0.32 - STEM.y, dz = -0.755 - STEM.z; this.ownFw = this.wheel(fork, 0, dy * c + dz * n, -dy * n + dz * c);
    box(fork, 0.13, 0.015, 0.3, 0, dy * c + dz * n + 0.34, -dy * n + dz * c + 0.02, M.carbon, 0.1); for (const s of [-1, 1]) tube(fork, [s * 0.108, -0.6, -0.03], [s * 0.108, -0.3, -0.026], 0.021, M.chrome);
    const back = new THREE.Group(); b.add(back); this.own.push(back); this.ownRw = this.wheel(back, 0, 0.32, 0.7); for (const s of [-1, 1]) box(back, 0.05, 0.07, 0.6, s * 0.11, 0.36, 0.42, M.satin); box(back, 0.3, 0.36, 0.5, 0, 0.5, 0, M.satin);
    this.ownHands = this.hands(f, grips, this.ownArms = []); this.arms = this.ownArms;
  }
  wheel(parent, x, y, z) {
    const w = new THREE.Group(); w.position.set(x, y, z); parent.add(w); const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.06, 14, 48), M.rubber); tyre.rotation.y = Math.PI / 2; w.add(tyre); const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.012, 8, 40), M.satin); rim.rotation.y = Math.PI / 2; w.add(rim);
    for (let i = 0; i < 5; i++) { const sp = box(w, 0.03, 0.19, 0.03, 0, 0, 0, M.satin); sp.rotation.x = i * Math.PI * 2 / 5; sp.translateY(0.1); } const disc = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.014, 4, 40), M.steel); disc.rotation.y = Math.PI / 2; disc.position.x = 0.07; w.add(disc); return w;
  }
  mountDash(parent, a, da, b, wb) { const t = this.dash.plane('tach', da, da), s = this.dash.plane('tft', wb, wb / 1.5); t.position.set(...a); s.position.set(...b); t.renderOrder = 1; s.renderOrder = 2; const r = this.dash.strip(0.150); r.position.set(-0.004, 0.042, b[2] + 0.004); parent.add(t, s, r); }
  /** The maker's name on the damper body, plain white capitals in a thin box. */
  label(parent, x, z, y = 0.0385, rx = -0.8) {
    if (!this.labelMat) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const k = c.getContext('2d'); k.strokeStyle = k.fillStyle = '#fff'; k.lineWidth = 5; k.strokeRect(4, 6, 248, 52); k.font = '800 43px "Arial Black", Arial, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('ÖHLINS', 128, 35, 230); const t = new THREE.CanvasTexture(c); t.anisotropy = 8; this.labelMat = new THREE.MeshStandardMaterial({ color: '#c9cdd0', alphaMap: t, transparent: true, roughness: 0.5, side: THREE.DoubleSide }); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.042, 0.0105), this.labelMat); m.position.set(x, y, z); m.rotation.x = rx; parent.add(m); return m;
  }

  /** Swap the built-in cockpit for a loaded bike, or back again with null. */
  setModel(m) {
    if (this.model) { this.fit.remove(this.model.root); this.bars.remove(this.model.turn); this.model.root.traverse((o) => o.geometry?.dispose()); this.model.turn.traverse((o) => o.geometry && !this.gloveGeo.has(o.geometry) && o.geometry.dispose()); }
    this.model = null; const on = !m; for (const g of this.own) g.visible = on; this.arms = this.ownArms; this.applyFit(!on); if (!m) { this.pod.add(this.dashLight); return; }
    const root = new THREE.Group(), turn = new THREE.Group(), G = m.groups, k = this.model = { root, turn, m, arms: [] }; this.fit.add(root); this.bars.add(turn);
    if (!m.known) { root.add(G.body); this.body.visible = false; this.dashLight.removeFromParent(); const pod = new THREE.Group(); pod.position.copy(this.pod.position); pod.quaternion.copy(this.pod.quaternion); this.mountDash(pod, [-0.045, 0, 0.012], 0.092, [0.034, 0, 0.015], 0.081); root.add(pod); pod.add(this.dashLight); return; }
    for (const g of ['body', 'rear']) if (G[g]) root.add(G[g]); G.rear?.position.copy(m.rear); const fork = k.fork = new THREE.Group(); turn.add(G.steer, G.damper, fork); fork.add(G.fork, G.front); G.front.position.copy(m.front);
    for (const s of ['leverL', 'leverR']) { G[s].position.copy(m.info[s]); turn.add(G[s]); } for (const s of ['gripL', 'gripR']) { G[s].position.copy(m.info[s].c); turn.add(G[s]); }
    const pod = this.dials(m); this.dashLight.position.set(0, 1.03, -0.5); pod.add(this.dashLight); root.add(pod);
    if (m.pane) { const s = new THREE.Mesh(m.pane, this.glass); s.renderOrder = 5; root.add(s); }
    for (const s of [-1, 1]) this.wing(root, s);
    const inv = new THREE.Matrix4().compose(STEM, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), RAKE), new THREE.Vector3(1, 1, 1)).invert(), at = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(inv); const l = this.label(G.damper, 0, 0); l.position.copy(at(-0.062, 0.9805, -0.4035)); l.rotation.x = -0.62 - RAKE;
    k.hands = this.hands(turn, [-1, 1].map((s) => { const { mid, v } = m.info[s < 0 ? 'gripL' : 'gripR']; return { s, c: mid, v }; }), k.arms); this.arms = k.arms; for (const [i, g] of ['gripL', 'gripR'].entries()) {
      const o = this.rider.side[i], n = i ? 'leverR' : 'leverL', to = k.arms[i].rest.clone().invert(), p = new THREE.Vector3(); o.grip = m.info[g].r; o.half = m.info[g].half;
      o.lever = [0, PULL[i]].map((a) => { const out = [], turn = new THREE.Matrix4().makeRotationY(a).setPosition(m.info[n]).premultiply(to); G[n].traverse((h) => { if (h.isMesh) { const at = h.geometry.attributes.position; for (let j = 0; j < at.count; j += 2) { p.fromBufferAttribute(at, j).applyMatrix4(turn); if (p.z < -0.02) out.push(p.clone()); } } }); return out; });
    }
  }

  dials(m) {
    // live dials on the model's own instrument housings, a hair proud of them
    const pod = new THREE.Group(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), DASH_N), put = (b, w, lift, which) => { const o = this.dash.plane(which, w, which === 'tft' ? w / 1.5 : w); o.quaternion.copy(q); o.position.set(...b.c).addScaledVector(DASH_N, lift); o.renderOrder = which === 'tft' ? 2 : 1; pod.add(o); };
    const d = m.dash, tc = { c: [(d.tach.lo[0] + d.tach.hi[0]) / 2, d.tach.c[1], d.tach.c[2]] }; tc.c[0] = -0.0505; tc.c[1] = 0.9724; put(tc, 0.089, 0.0035, 'tach'); put(d.tft, 0.0815, 0.0075, 'tft'); const bar = this.dash.strip(0.150); bar.quaternion.copy(q); bar.position.set(-0.004, d.tft.c[1], d.tft.c[2]).addScaledVector(DASH_N, 0.009).addScaledVector(new THREE.Vector3(0, 0.861, -0.509), 0.0385); pod.add(bar); return pod;
  }
  /** H2R wings, where the road mirrors were. */
  wing(root, s) {
      const w = (x, y, z) => [s * x, y, z]; panel(root, [w(0.17, 0.925, -0.80), w(0.40, 0.955, -0.735), w(0.405, 0.955, -0.60), w(0.20, 0.935, -0.615)], M.carbon, 0.007); panel(root, [w(0.17, 0.925, -0.80), w(0.20, 0.935, -0.615), w(0.17, 0.89, -0.62), w(0.15, 0.88, -0.79)], M.carbon, 0.007);
      panel(root, [w(0.398, 0.957, -0.745), w(0.404, 0.957, -0.59), w(0.418, 0.905, -0.585), w(0.412, 0.885, -0.70)], M.carbon, 0.006); for (const z of [-0.75, -0.66]) tube(root, w(0.215, 0.936, z), w(0.215, 0.943, z), 0.006, M.alloy, 0.005, 8);
  }
  /** What a crash can break off or black out: both wings, the screen and the dials, once more for the wreck. */
  wreckKit(m) {
    if (!m.known) return null; const L = new THREE.Group(), R = new THREE.Group(); this.wing(L, -1); this.wing(R, 1); let pane = null; if (m.pane) { pane = new THREE.Mesh(m.pane, this.glass); pane.renderOrder = 5; }
    return { L, R, pane, dials: this.dials(m) };
  }

  /** The fit sliders move the loaded bike around the rider: about the point on the ground below them, eyes and headlight stay put. */
  applyFit(on = !!this.model) { fitBike(this.fit, on); }

  /** Shoulders from the camera, wrists from the gloves. eye: in bike space. Run after the camera has moved. */
  poseArms(st, eye, chest) {
    const on = this.arms.length > 0 && T.riderHands && !this.low && !this.armsDue, rig = this.rider.rig; this.rider.group.visible = on; for (const a of this.arms) a.glove.visible = !rig; if (!on) return;
    const inv = (this.invB ||= new THREE.Matrix4()).copy(this.bike.matrixWorld).invert(), F = this.frames ||= [new THREE.Matrix4(), new THREE.Matrix4()]; this.arms.forEach((a, i) => F[i].multiplyMatrices(inv, a.hand.matrixWorld));
    this.rider.pose(eye, chest, this.how, F, WRIST, this.pull, this.cover); this.rider.group.updateMatrixWorld(true);
  }
  /** A rigged pair of arms instead of the built-in sleeves and gloves, or null. */
  setArms(rig) { this.rider.setRig(rig); }

  /** day: what the open highway's shaders know about the sun. */
  setMap(map, day) { this.map = map; if (!daylit(map)) { for (const r of this.rigs) r.sun.visible = false; return; } this.day = day; this.mirrors.day = day; this.leaf ||= new LeafShade(this.renderer, day); this.casts(); }
  /** Which parts throw a shadow on the others in the sun. */
  casts() { this.scene.traverse((o) => { if (!o.isMesh) return; const m = Array.isArray(o.material) ? o.material[0] : o.material; o.castShadow = !!m && !m.transparent && !m.isShaderMaterial; o.receiveShadow = true; }); }
  /** Reflections for every kind of place on the map. */
  environments(sky = 'night') { this.sky = SKIES[sky]; this.mirrors.build(this.sky); }
  /** Copy the lamps around road position (s, d) into every light rig. origin: what the renderer calls zero. */
  light(s, d, origin, level, dt = 1) {
    const c = this.tmpC ||= new THREE.Color(), p = {}, roof = P.roofAt(s), tun = roof > 0, step = roof === 2 ? 20 : tun ? 10 : P.CELL, off = step / 2, k0 = Math.floor((s - off) / step), here = R.pose(s, {});
    if (daylit(this.map)) {
      const env = this.mirrors.at(s, dt), wet = this.day.uRain.value, o = this.sunAt ||= new THREE.Vector3(); o.set(here.x + Math.cos(here.h) * d - origin.x, here.y + 0.75 - origin.y, here.z + Math.sin(here.h) * d - origin.z); this.leaf.draw(s, d, here.h);
      for (const rig of this.rigs) {
        rig.scene.environment = env; rig.scene.environmentRotation.y = 0; rig.scene.environmentIntensity = 0.95; rig.hemi.color.setRGB(NOW.fillB[0] * 1.2 + 0.02, NOW.fillB[1] * 1.2 + 0.02, NOW.fillB[2] * 1.1 + 0.02); rig.hemi.intensity = this.map === 'bahn' ? 1.9 : 0.55; const on = this.map === 'open' ? NOW.lamp : 0; rig.l.forEach((l, i) => { if (on < 0.05) { l.intensity = 0; return; } const at = (Math.floor(s / MAST.step * 2) - 1 + i) * MAST.step / 2, x = Math.round(at / MAST.step * 2) & 1 ? EDGE + MAST.out : FAR - MAST.out; R.pose(at, p); l.position.set(p.x + Math.cos(p.h) * x - origin.x, p.y + MAST.h - origin.y, p.z + Math.sin(p.h) * x - origin.z); l.color.setRGB(1, 0.80, 0.56); l.distance = 260; l.decay = 1.7; l.intensity = 170 * on; });
        rig.sun.visible = NOW.col[0] > 0.02; rig.sun.map = this.leaf.rt.texture; rig.sun.color.setRGB(...SUN.col); rig.sun.intensity = Math.PI * (1 - 0.0 * wet); rig.sun.target.position.copy(o); rig.sun.position.copy(o).addScaledVector(SUN_DIR, SUN_FAR); rig.sun.target.updateMatrixWorld(); rig.sun.updateMatrixWorld();
      }
      return;
    }
    const env = this.mirrors.at(s, dt); for (const rig of this.rigs) {
      rig.scene.environment = env; rig.scene.environmentRotation.y = -here.h; rig.scene.environmentIntensity = 0.85 + 0.45 * level; rig.hemi.color.setRGB(this.sky.mid[0] * 3 + 0.02, this.sky.mid[1] * 3 + 0.02, this.sky.mid[2] * 3 + 0.03); rig.hemi.intensity = tun ? 0.5 : 0.9;
      rig.l.forEach((l, i) => { const at = (k0 + (i >> 1)) * step + off, h = tun ? P.TUN_H : P.LAMP_H, place = tun ? P.TUN_D : P.lampPlace(at), x = place[i & 1]; R.pose(at, p); l.position.set(p.x + Math.cos(p.h) * x - origin.x, p.y + h - origin.y, p.z + Math.sin(p.h) * x - origin.z); c.setRGB(...P.lampColor(at)); l.color.copy(c); l.distance = tun ? 16 : 44; l.decay = 1.7; l.intensity = tun ? 4 : P.inTunnel(at) ? 0 : 17; });
    }
  }

  /** Light from the traffic on the bike and the gloves: tail lamps close ahead or alongside, and the bar of the nearest cruiser. flash: { r, b } right now. */
  wash(traffic, S, d, origin, back, flash) {
    let a = null, b = null, ga = 22, gb = 34; for (const c of traffic.v) { if (c.off) continue; const g = c.S - S, x = c.X - d; if (c.cop?.on && !c.hurt) { const r = Math.hypot(g, x); if (r < gb) { gb = r; b = c; } } const t = g - c.kind.L / 2; if (t > -1 && t < ga && Math.abs(x) < 7) { ga = t; a = c; } }
    const q = this.wa ||= {}, k = 1 / Math.max(0.6, this.exposure || 1); for (const rig of this.rigs) {
      const [cop, tail] = rig.near; cop.intensity = tail.intensity = 0;
      if (b) { const n = flash.r + flash.b; traffic.pose(b, q, back); cop.position.set(q.x - origin.x, q.y + b.kind.H + 0.15 - origin.y, q.z - origin.z); cop.color.setRGB(flash.r && this.map !== 'bahn' ? 1 : 0.05, 0.10, flash.b || this.map === 'bahn' ? 1 : 0.05); cop.distance = 38; cop.intensity = n ? 150 * k : 0; }
      if (a) { traffic.pose(a, q, back); const z = -a.kind.L / 2 - 0.2; tail.position.set(q.x + Math.sin(q.h) * z - origin.x, q.y + 0.85 - origin.y, q.z - Math.cos(q.h) * z - origin.z); tail.color.setRGB(1, 0.07, 0.03); tail.intensity = (7 + 34 * a.brake) * k; }
    }
  }

  /** The front end drops a touch as the wheel crosses a joint. Only what you see: the ride is untouched. */
  bump(k) { this.thump.v += k; }

  /**
   * The small movements of bike against rider that make it feel like one heavy piece bolted together: it rolls in ahead of you on a
   * counter-steer, squats and lifts its nose on the gas, dives on the brakes, and rears before the front wheel goes up. A degree or two,
   * on springs, and only what you see: nothing here is read by the ride.
   */
  sway(st, dt) {
    const w = this.sw, r = Math.min(dt, 0.05), rate = (k, v) => { const x = r > 0 ? (v - w[k]) / r : 0; w[k] = v; return Math.abs(x) > 40 ? 0 : x; }, dl = rate('lean', st.lean), db = rate('bar', st.bar), dp = rate('pitch', st.pitch), g = Math.max(-1.5, Math.min(1.5, st.aLong / 9.81)), lim = (x, m) => m * Math.tanh(x / m);
    const buzz = T.torqueShake * T.shake * st.throttle * Math.min(1, Math.max(0, (st.rpm - 9600) / 3000)) * (Math.random() - 0.5); const go = (st.walk || 0) * Math.min(1, (st.back || 0) / 1.5), step = Math.sin((st.step || 0) * Math.PI + 0.7), up = Math.min(1, Math.max(0, st.pitch / 0.5));
    const want = { roll: -lim(dl * 0.016 - db * 0.012 + st.bar * 0.05 + st.lean * 0.012, 0.034) + go * 0.016 * step, nose: lim(Math.max(0, g) * 0.017 + Math.min(0, g) * 0.021 + dp * 0.010 + up * 0.010, 0.040), heave: -0.006 * Math.abs(g) - 0.004 * Math.min(1, Math.abs(st.lean)) };
    for (const [k, f, z] of [['roll', 17, 0.42], ['nose', 14, 0.45], ['heave', 18, 0.6]]) { const s = w[k], n = Math.max(1, Math.ceil(r / 0.008)), h = r / n; for (let i = 0; i < n; i++) { s[1] += (f * f * (want[k] - s[0]) - 2 * z * f * s[1]) * h; s[0] += s[1] * h; } }
    this.chassis.rotation.set(w.nose[0], 0, w.roll[0] + buzz * 0.0011); this.chassis.position.set(0, w.heave[0] - 0.45 * w.nose[0] + buzz * 0.0011, 0);     // the nose turns about the seat, so the screen moves and the seat does not
  }
  settle() { this.trip = [0, 0]; this.cover = [0, 0]; this.pull = [0, 0]; this.dabT = 9; this.dabS = 0; const w = this.sw; for (const k of ['roll', 'nose', 'heave']) w[k][0] = w[k][1] = 0; }

  /** st = interpolated ride state. */
  update(st, dt) {
    this.t += dt; const tp = this.thump, n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n; for (let i = 0; i < n; i++) { tp.v += (-1500 * tp.x - 34 * tp.v) * h; tp.x += tp.v * h; } const dip = st.fork + tp.x;
    this.root.rotation.set(Math.atan(st.g), -(st.h + st.psi), 0); this.lean.rotation.z = -st.lean; this.pitch.rotation.x = st.pitch - dip * 0.7;
    if (st.pitch < 0) { this.pitch.position.z = -0.72; this.bike.position.z = 0.72; } else { this.pitch.position.z = 0.7; this.bike.position.z = -0.7; }
    this.sway(st, dt); this.bars.rotation.y = -st.bar; const spin = Math.min(st.v / 0.32, 26) * dt * (st.back > 0 ? -1 : 1), k = this.model, G = k?.m.groups;      // capped so the spokes never strobe backwards
    const hands = T.riderHands && !this.low; this.ownHands.visible = hands; if (k?.hands) k.hands.visible = hands;
    const brake = this.brakeX = (this.brakeX || 0) + (st.brake - (this.brakeX || 0)) * ease(18, dt), clutch = this.clutchX = (this.clutchX || 0) + (st.clutch - (this.clutchX || 0)) * ease(24, dt), gas = this.wrist(st, dt);
    const travel = Math.max(-0.05, Math.min(0.09, dip * 1.0));
    if (k?.m.known) {
      k.fork.position.y = travel; G.front.rotation.x -= spin; if (G.rear) G.rear.rotation.x -= spin; G.leverR.rotation.y = PULL[1] * this.pull[1]; G.leverL.rotation.y = PULL[0] * this.pull[0];
      G.gripR.quaternion.setFromAxisAngle(k.m.info.gripR.v, gas * TWIST); G.damper.position.x = st.bar * 0.05; G.damper.rotation.y = st.bar * 0.35;
    } else {
      this.ownFork.position.y = travel; this.ownFw.rotation.x -= spin; this.ownRw.rotation.x -= spin; this.ownBrake.rotation.y = -0.16 * brake; this.ownClutch.rotation.y = 0.2 * clutch; this.ownDamper.position.x = st.bar * 0.05;
    }
    this.steerX = (this.steerX || 0) + ((st.steer || 0) - (this.steerX || 0)) * ease(7, dt); const rush = T.shake * (0.12 + 0.88 * Math.min(1, Math.max(0, (st.v * 3.6 - 25) / 260))) * (st.v > 1 && !(st.back > 0) ? 1 : 0) * (1 + 1.5 * (st.onRumble || 0)), w = (f, p) => Math.sin(this.t * f * 6.283 + p);
    // loose cloth: more with every km/h it feels like, quiet behind the screen, shaken by whoever is passed and by the hole behind a lorry
    this.gust = (this.gust || 0) * Math.exp(-dt * 4.5); const fast = Math.max(0, speedSense(st.v * 3.6) - 0.15), hide = (this.hide = (this.hide || 0) + (st.tuck - (this.hide || 0)) * ease(6, dt)), calm = 1 - 0.84 * hide, puff = Math.max(this.gust, (st.draft || 0) * (0.55 + 0.45 * Math.sin((this.flapT = (this.flapT || 0) + dt * 11)))); this.flap = T.fabric * Math.min(2.4, fast * calm * (1 + 1.25 * puff)); WIND.uFlap.value = this.flap; WIND.uFlapT.value = (WIND.uFlapT.value + dt * (24 + 58 * fast) * (0.55 + 0.45 * calm)) % 6283.185;
    this.rush = rush; this.how = { tuck: st.tuck, bar: st.bar, steer: this.steerX, spread: T.armSpread, shiver: (this.shiver ||= new THREE.Vector3()).set(w(9.7, 0) + 0.6 * w(15.1, 2), w(11.3, 1) + 0.7 * w(17.9, 0), w(7.9, 2)).multiplyScalar(0.020 * rush) };
    // hands: where the sliders put them, the right one rolling with the throttle, two fingers of each on the levers
    if (hands) for (const a of this.arms) { const q = this.alive(a.s, st); const side = this.rider.side[a.s > 0 ? 1 : 0], twist = side.twist = a.s > 0 ? gas * TWIST : 0; side.gas = a.s > 0 ? gas : 0; const turn = twist - T.armPitch * Math.PI / 180 + q; a.hand.matrix.copy(a.rest).multiply(this.roll(turn)); this.rider.side[a.s > 0 ? 1 : 0].roll = turn; (this.off ||= new THREE.Vector3()).set(T.armOffsetX, T.armOffsetY, T.armOffsetZ).applyMatrix3(this.m3.setFromMatrix4(a.rest)); const e = a.hand.matrix.elements; e[12] += this.off.x; e[13] += this.off.y; e[14] += this.off.z; a.hand.matrixWorldNeedsUpdate = true; a.glove.squeeze(a.s > 0 ? brake : clutch); }
    // headlight: fixed to the nose, so it lifts in a wheelie and rolls with the lean; it also looks a little into the turn
    this.head.rotation.set(0.0, -st.lean * 0.16, 0);
    // shift glow creeping up the screen from 12,000
    const g = Math.min(1, Math.max(0, (st.rpm - 12000) / 1900)), flash = st.rpm > 13900 ? (Math.floor(this.t * 14) % 2 ? 0.35 : 1.5) : 1, u = this.glass.userData.u; u.uShift.value = g * g * flash; u.uShiftCol.value.setRGB(1, st.rpm > 14300 ? 0.08 : 0.46 - 0.2 * g, st.rpm > 14300 ? 0.03 : 0.07); u.uDash.value = 1; u.uRev.value = Math.min(1, Math.max(0, (st.rpm - 4000) / 10400)); this.dash.revs(st.rpm, this.t);
    M.red.emissiveIntensity = (3.2 + 11 * brake) / (this.exposure || 4);
    this.dashLight.color.setRGB(0.6 + g, 0.75 - 0.2 * g, 1 - 0.8 * g); this.dashLight.intensity = 0.010 + 0.03 * g * flash;
    this.root.updateMatrixWorld(true);
  }
  /** The bike has just changed gear: two left fingers dab the clutch and the right wrist eases for a moment. Only drawn, the shift itself is long done. */
  dab() { this.dabT = 0; }
  /**
   * Two fingers travelling between grip and lever: about 125 ms out, 105 ms back, eased at both ends. It always carries on from where they are,
   * so two quick shifts, or a brake let go half way out, run into each other.
   */
  reach(k, want, dt) { const x = this.trip ||= [0, 0]; x[k] = want ? Math.min(1, x[k] + dt / 0.125) : Math.max(0, x[k] - dt / 0.105); const v = x[k]; return v < 0.5 ? 4 * v * v * v : 1 - 4 * (1 - v) ** 3; }
  /**
   * The right wrist on a spring that lands about a tenth of a second behind the throttle, and the first two fingers of each hand: out to the
   * lever as soon as it is wanted, then in with the pressure. pull: how far each lever is drawn. cover: how far those fingers are out. Left, right.
   */
  wrist(st, dt) {
    const t = this.dabT = (this.dabT ?? 9) + dt, hump = (a, b, c, d) => { const x = Math.min(1, Math.max(0, t < b ? (t - a) / (b - a) : 1 - (t - c) / (d - c))); return x * x * (3 - 2 * x); }, dab = hump(-0.012, 0.035, 0.115, 0.17);      // 90 ms on the lever, quick there and back
    const g = this.gasS ||= [0, 0], p = this.pull ||= [0, 0], cover = this.cover ||= [0, 0], want = st.throttle * (1 - 0.45 * dab), n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n, w = 36;
    for (let i = 0; i < n; i++) { g[1] += (w * w * (want - g[0]) - 2 * 0.86 * w * g[1]) * h; g[0] += g[1] * h; }
    cover[0] = this.reach(0, st.clutch > 0.02 || t < 0.165, dt); cover[1] = this.reach(1, st.brake > 0.02, dt); this.dabS = (this.dabS || 0) + ((t < 0.165 && cover[0] > 0.8 ? 0.6 : 0) - (this.dabS || 0)) * ease(34, dt);
    // the lever only moves once the fingers are on it
    const on = (x) => Math.min(1, Math.max(0, (x - 0.7) / 0.3)); p[0] = Math.max((this.clutchX || 0) * on(cover[0]), this.dabS * on(cover[0])); p[1] = (this.brakeX || 0) * on(cover[1]); return this.gasX = Math.min(1.03, Math.max(-0.02, g[0]));
  }
  /** Road and wind through the bars: a fraction of a degree in the wrists, quicker and stronger with speed. */
  alive(s, st) { return this.rush * 0.0045 * (Math.sin(this.t * 83 + s) + 0.8 * Math.sin(this.t * 131 + 2 * s)) + 0; }
  roll(x) { return (this.rollM ||= new THREE.Matrix4()).makeRotationX(x); }
}
