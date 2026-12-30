// ---------------------------------------------------------------------------
// Crashes. A short freeze, then slow motion: you leave the bike, tumble down the
// road and look back at it while it flips, scrapes and sheds parts.
// All bodies live in road coordinates (s, d, height), so bouncing off the tarmac
// and the barriers is one-line maths. None of this feeds back into the ride.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { TUNING as T } from './tuning.js';
import * as R from './road.js';
import { isOpen } from './scenery.js';
import { STEM, RAKE } from './bike-model.js';
import { fitBike } from './cockpit.js';
import { MAT } from './materials.js';

const rnd = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const G = 9.81, MAX = 1500, V3 = THREE.Vector3, UP = new V3(0, 1, 0);

/** Glowing streaks. Each is as long as it moves past the camera in a fiftieth of a second. */
export class Sparks {
  constructor(scene) {
    this.p = []; this.a = new Float32Array(MAX * 3); this.b = new Float32Array(MAX * 3); this.c = new Float32Array(MAX * 3); this.vs = 0; this.vd = 0;
    const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [n, k] of [['aA', 'a'], ['aB', 'b'], ['aC', 'c']]) g.setAttribute(n, new THREE.InstancedBufferAttribute(this[k], 3).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0;
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aA, aB, aC; varying vec2 q; varying vec3 c; void main() { vec4 a = viewMatrix * vec4(aA, 1.), b = viewMatrix * vec4(aB, 1.); vec3 m = mix(b.xyz, a.xyz, position.x), along = a.xyz - b.xyz, side = cross(along + vec3(1e-4, 0., 0.), m); side /= max(length(side), 1e-5);
        m += side * position.y * max(.0045, -m.z * .0011); q = vec2(position.x, position.y); c = aC; gl_Position = projectionMatrix * vec4(m, 1.); }`,
      fragmentShader: 'varying vec2 q; varying vec3 c; void main() { float w = 1. - q.y * q.y; gl_FragColor = vec4(c * w * mix(.12, 1., q.x * q.x), 1.); }' }));
    this.m.frustumCulled = false; scene.add(this.m);
  }
  /** Burst at a road position, inheriting forward speed. */
  burst(n, s, d, h, vs, vd, spread = 5, up = 1) {
    for (let i = 0; i < n && this.p.length < MAX; i++) this.p.push({ s, d, h: Math.max(0.03, h), vs: vs * rnd(0.55, 1.02) + rnd(-spread, spread), vd: vd + rnd(-spread, spread) * 0.6, vh: rnd(0.5, spread) * up, life: rnd(0.15, 0.7), t: 0, k: rnd(0.5, 1.3) });
  }
  update(dt, origin) {
    const q = {}; let n = 0, keep = 0;
    for (const p of this.p) {
      if ((p.t += dt) >= p.life) continue; this.p[keep++] = p;
      p.vh -= G * dt; p.s += p.vs * dt; p.d += p.vd * dt; p.h += p.vh * dt; if (p.h < 0.015) { p.h = 0.015; p.vh *= -0.45; }
      R.pose(p.s, q); const c = Math.cos(q.h), z = Math.sin(q.h), x = q.x + c * p.d - origin.x, y = q.y + p.h - origin.y, zz = q.z + z * p.d - origin.z, l = 0.02, a = (p.vs - this.vs) * l, b = (p.vd - this.vd) * l, i = n * 3, f = (1 - p.t / p.life) * p.k;
      this.a[i] = x; this.a[i + 1] = y; this.a[i + 2] = zz; this.b[i] = x - z * a - c * b; this.b[i + 1] = Math.max(q.y - origin.y + 0.005, y - p.vh * l); this.b[i + 2] = zz + c * a - z * b;
      this.c[i] = 6 * f; this.c[i + 1] = 6 * f * (0.28 + 0.4 * f); this.c[i + 2] = 6 * f * (0.04 + 0.22 * f * f); n++;
    }
    this.p.length = keep; this.g.instanceCount = n; for (const k of ['aA', 'aB', 'aC']) this.g.attributes[k].needsUpdate = true;
  }
}

/** A small lump that flies, bounces, slides and spins. Returns how hard it hit something. */
function stepBody(b, dt) {
  let hit = 0; const drag = (b.air || 0) * Math.hypot(b.vs, b.vd) * dt; b.vs -= b.vs * drag; b.vd -= b.vd * drag;
  b.vh -= G * dt; b.s += b.vs * dt; b.d += b.vd * dt; b.h += b.vh * dt;
  if (b.h <= b.r) {
    b.h = b.r;
    if (b.vh < -1.2) { hit = -b.vh; b.vh *= -T.bounce * b.rest; b.vs *= 0.95; b.vd *= 0.92; b.w.multiplyScalar(0.72); b.w.x += rnd(-1, 1) * hit * 0.4; b.w.z += rnd(-1, 1) * hit * 0.4; }
    else b.vh = 0;
    const v = Math.hypot(b.vs, b.vd), dv = Math.min(v, T.slideFriction * G * b.mu * dt);
    if (v > 0) { b.vs -= b.vs / v * dv; b.vd -= b.vd / v * dv; }
    b.w.multiplyScalar(Math.exp(-(v < 1 ? 9 : 1.3) * dt)); b.ground = true;
  } else b.ground = false;
  const lim = R.limits(b.s), lo = lim[0] + b.r, hi = lim[1] - b.r;
  if (b.d < lo || b.d > hi) { b.d = Math.min(hi, Math.max(lo, b.d)); hit = Math.max(hit, Math.abs(b.vd)); b.vd *= -0.45; b.vs *= 0.94; }
  spin(b, dt); return hit;
}
const QT = new THREE.Quaternion(), VT = new V3(), QY = new THREE.Quaternion(), MT = new THREE.Matrix4(), QL = new THREE.Quaternion();
const spin = (b, dt) => { const a = b.w.length() * dt; if (a > 1e-6) b.q.premultiply(QT.setFromAxisAngle(VT.copy(b.w).normalize(), a)); };

// The corners of the bike that can touch the ground, about its middle: x right, y up, z back.
const CORNERS = [[0, -0.5, -0.75], [0, -0.18, -1.06], [0, -0.5, 0.7], [0, -0.18, 1.0], [0, 0.45, -0.86], [0, 0.5, 0.95], [0, 0.46, 0], ...[-1, 1].flatMap((s) => [[s * 0.37, 0.42, -0.36], [s * 0.3, 0.05, -0.35], [s * 0.3, -0.18, 0.3], [s * 0.22, 0.3, 0.6]])].map((p) => new V3(...p));
const INERTIA = 0.24, RP = new V3(), UV = new V3(), JV = new V3(), LV = new V3();

/** The wreck itself: a rigid body that can land on any corner, which is what makes it cartwheel. contact(r, speed) is told where metal meets road. */
function stepWreck(b, dt, contact) {
  let hit = 0, touching = 0; const v = b.v, drag = 0.0036 * Math.hypot(v.x, v.z) * dt; v.x -= v.x * drag; v.z -= v.z * drag; v.y -= G * dt;
  b.d += v.x * dt; b.h += v.y * dt; b.s -= v.z * dt; spin(b, dt);
  const lim = R.limits(b.s); let deep = 0, side = 0;
  const push = (nx, ny, soft) => {                                  // one corner against a flat surface
    UV.crossVectors(b.w, RP).add(v); const un = UV.x * nx + UV.y * ny; if (un >= 0) return; hit = Math.max(hit, -un);
    LV.set(RP.y * 0 - RP.z * ny, RP.z * nx, RP.x * ny - RP.y * nx); const jn = -(1 + (un < -1.6 ? soft : 0)) * un / (1 + LV.lengthSq() / INERTIA);
    UV.x -= un * nx; UV.y -= un * ny; const ut = UV.length(); JV.set(nx * jn, ny * jn, 0); if (ut > 1e-4) JV.addScaledVector(UV, -Math.min(T.slideFriction * 0.9 * jn, ut / (1 + RP.lengthSq() / INERTIA)) / ut);
    v.add(JV); b.w.addScaledVector(LV.crossVectors(RP, JV), 1 / INERTIA); contact(RP, ut, -un);
  };
  for (const c of CORNERS) {
    RP.copy(c).applyQuaternion(b.q); const y = b.h + RP.y; if (y < 0) { touching++; deep = Math.max(deep, -y); push(0, 1, T.bounce * 0.75); }
    const x = b.d + RP.x; if (x < lim[0]) { side = Math.max(side, lim[0] - x); push(1, 0, 0.35); } else if (x > lim[1]) { side = Math.min(side, lim[1] - x); push(-1, 0, 0.35); }
  }
  b.h += deep * 0.6; b.d += side; b.ground = touching > 0; const speed = v.length(), w = b.w.length();
  b.w.multiplyScalar(Math.exp(-(touching > 1 ? (speed < 3 ? 5 : 1.1) : 0.15) * dt)); if (w > 17) b.w.multiplyScalar(17 / w);
  if (touching > 1 && speed < 0.6) { v.multiplyScalar(Math.exp(-6 * dt)); }
  return hit;
}

// Paint and carbon scraped down to grey, more of it with every hit, on the side that took it.
const scars = { uScar: { value: new THREE.Vector2() } };
const scuffed = new Map();
function scuff(m) {
  if (scuffed.has(m)) return scuffed.get(m); const c = m.clone(); scuffed.set(m, c); c.customProgramCacheKey = () => 'scuff';
  c.onBeforeCompile = (s) => {
    s.uniforms.uScar = scars.uScar; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSc;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSc = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSc; uniform vec2 uScar; float scMark;
      float scH(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      float scN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(scH(i), scH(i + vec2(1., 0.)), f.x), mix(scH(i + vec2(0., 1.)), scH(i + 1.), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float a = vSc.x < 0. ? uScar.x : uScar.y, p = smoothstep(.03, .17, abs(vSc.x)), st = scN(vec2(vSc.z * 4., vSc.y * 90. + vSc.z * 9.)) * .55 + scN(vec2(vSc.z * 11., vSc.y * 260.)) * .45, big = scN(vSc.zy * 5.); scMark = p * a * smoothstep(.72 - .42 * a, .80 - .3 * a, st * .65 + big * .45);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34, .33, .32), scMark); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .78, scMark);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, .25, scMark);');
  }; return c;
}

const FLAKES = 110;
/** Up to 110 slivers of glass and carbon, drawn in one go. */
class Flakes {
  constructor(group) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.35, 0.55, 0.03, -0.1, -0.1, 0, 0.6, -0.5, 0, -0.35, -0.1, 0, 0.6, -0.62, 0.05, 0.2], 3)); g.computeVertexNormals();
    this.m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ metalness: 0.35, roughness: 0.14, side: THREE.DoubleSide, envMapIntensity: 2.2 }), FLAKES); this.m.frustumCulled = false; group.add(this.m); this.p = [];
    const c = new THREE.Color(); for (let i = 0; i < FLAKES; i++) this.m.setColorAt(i, c.set(i % 5 < 3 ? '#b9cad6' : i % 5 === 3 ? '#1b1d20' : '#14772f'));
  }
  start(list) { this.p = list; this.m.count = list.length; }
  step(dt) { for (const p of this.p) if (!(p.wait > 0 && (p.wait -= dt) > 0)) stepBody(p, dt); }
  place(origin) { const q = {}; this.p.forEach((p, i) => { R.pose(p.s, q); MT.compose(VT.set(q.x + Math.cos(q.h) * p.d - origin.x, q.y + p.h - origin.y, q.z + Math.sin(q.h) * p.d - origin.z), QL.copy(p.q).premultiply(QY.setFromAxisAngle(UP, -q.h)), UV.setScalar(p.wait > 0 ? 0 : p.size)); this.m.setMatrixAt(i, MT); }); this.m.instanceMatrix.needsUpdate = true; }
}

export class Crash {
  constructor(scene, sparks) {
    this.sparks = sparks; this.active = false; this.bodies = []; this.group = new THREE.Group(); scene.add(this.group); this.scale = 1; this.rt = 0; this.force = 0;
    const { carbon, green, black, steel, satin, alloy, matte } = MAT;
    const box = (w, h, l, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m);
    const wheel = () => { const g = new THREE.Group(), t = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.06, 10, 28), black), r = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 16), satin); t.rotation.y = Math.PI / 2; r.rotation.z = Math.PI / 2; g.add(t, r); return g; };
    const hulk = new THREE.Group(); { const a = box(0.34, 0.4, 0.75, black), b = box(0.3, 0.2, 0.5, satin), c = box(0.2, 0.12, 0.5, carbon), w = wheel(), w2 = wheel(), e = box(0.36, 0.3, 0.3, carbon); b.position.set(0, 0.28, -0.05); c.position.set(0, 0.28, 0.55); c.rotation.x = 0.25; w.position.set(0, -0.18, 0.72); w2.position.set(0, -0.18, -0.75); e.position.set(0, 0.2, -0.5); hulk.add(a, b, c, w, w2, e); }
    // torn plates with a bent middle and a ragged edge, and a few solid bits
    const shard = (m, size, seed) => { const g = new THREE.BufferGeometry(), v = [], n = 7, ring = Array.from({ length: n }, (_, i) => { const a = i / n * 6.283, k = size * (0.45 + 0.75 * Math.abs(Math.sin(seed * 9.1 + i * 2.7))); return [Math.cos(a) * k * 0.6, Math.sin(a * 2 + seed) * size * 0.13, Math.sin(a) * k]; }); for (let i = 0; i < n; i++) v.push(0, size * 0.05, 0, ...ring[i], ...ring[(i + 1) % n]); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(v.filter((_, i) => i % 3 !== 1).map((x) => x / 0.0095), 2)); g.computeVertexNormals(); return new THREE.Mesh(g, m); };
    const lever = () => { const a = box(0.015, 0.012, 0.19, alloy), g = new THREE.Group(), b = box(0.03, 0.03, 0.04, black); b.position.z = 0.1; g.add(a, b); return g; };
    this.parts = Array.from({ length: 40 }, (_, i) => { const k = i % 10; return k === 4 ? lever() : k === 7 ? box(0.05 + 0.02 * (i % 3), 0.035, 0.12, i % 20 < 10 ? steel : matte) : k === 9 ? box(0.022, 0.022, 0.2, alloy) : shard(k === 1 && i > 10 ? green : [carbon, matte, carbon, black, carbon][k % 5], (k === 1 ? 0.06 : 0.09) + (k === 1 ? 0.07 : 0.18) * Math.abs(Math.sin(i * 5.3)) ** 2, i + 1); });
    this.loose = new THREE.Group(); this.hulk = hulk; this.group.add(hulk, this.loose, ...this.parts); this.flakes = new Flakes(this.group);
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,150,50,1)'); gr.addColorStop(0.35, 'rgba(255,95,20,.35)'); gr.addColorStop(1, 'rgba(255,60,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); this.glow.renderOrder = 3; this.group.add(this.glow);
    this.fire = new THREE.PointLight(0xff8a3a, 0, 7, 1.8); scene.add(this.fire); this.group.visible = false; this.head = null; this.heat = 0;
  }

  /** Tumble the loaded bike instead of the block stand-in. Geometry is shared, so this costs nothing until a crash. kit: wings, screen and dials for it. */
  setModel(m, kit) {
    if (this.shell) this.hulk.remove(this.shell); this.shell = null; this.kit = null; this.loose.clear(); for (const o of this.hulk.children) o.visible = !m; if (!m) return;
    const g = new THREE.Group(), turn = this.turn = new THREE.Group(); turn.position.copy(STEM); turn.rotation.order = 'XYZ'; turn.rotation.x = RAKE; this.wheel = null; const copy = (v) => { const c = v.clone(); c.traverse((o) => { if (o.isMesh) o.material = scuff(o.material); }); return c; };
    for (const [k, v] of Object.entries(m.groups)) { const c = copy(v); (/^(body|rear)$/.test(k) ? g : turn).add(c); if (k === 'rear') c.position.copy(m.rear); else if (k === 'front') { c.position.copy(m.front); this.wheel = c; const l = copy(v); l.position.set(0, 0, 0); this.loose.add(l); } else if (/^lever/.test(k)) c.position.copy(m.info[k]); else if (/^grip/.test(k)) c.position.copy(m.info[k].c); else c.position.set(0, 0, 0); }
    if (m.known) g.add(turn); if (kit) { this.kit = kit; for (const o of [kit.L, kit.R, kit.pane, kit.dials]) if (o) g.add(o); }
    this.shell = g; if (this.cell) turn.add(this.cell); this.applyFit(); this.hulk.add(g); this.loose.visible = false;
  }
  /** The phone on its mount, for the wreck's own bars. */
  setPhone(g) { if (this.cell) this.cell.removeFromParent(); this.cell = g; if (g && this.turn && this.shell) this.turn.add(g); }
  applyFit() { if (this.shell) fitBike(this.shell, true, -0.5); }
  /** Where the headlight points while the wreck tumbles. */
  lamp(out) { const h = this.hulk; h.updateMatrixWorld(true); return out.makeTranslation(0, 0.3, -0.93).premultiply(h.matrixWorld); }
  /** True once the readout may show. */
  get told() { return this.active && this.rt > this.slowFor * 0.8; }

  /** Take over from the riding camera. st: last ride state, cam: its camera. */
  start(kind, st, cam, side = 1) {
    this.active = true; this.t = this.rt = 0; this.group.visible = true; this.kind = kind; this.speed = st.v; this.scale = T.slowMo;
    const v = st.v, vs = v * Math.cos(st.psi), vd = v * Math.sin(st.psi), k = this.force = clamp(0.3 + v / 75, 0.3, 1.15), J = T.tumble, I = kind === 'traffic' ? this.into : null, over = I && I.rear && I.H < 1.95, wall = kind === 'barrier' || (I && !I.rear), sg = wall ? -side : Math.sign(st.lean || st.osc || 1) || 1;
    this.slowFor = T.slowMoTime * (0.45 + 0.55 * smooth(v, 6, 30)); this.into = null; this.flat = I && I.rear && !over ? I.c : null; this.clear = I ? { c: I.c, t: over ? 0.7 : 0.12 } : null; this.side = wall ? side : kind === 'highside' ? -sg : sg;
    const body = (o) => ({ s: st.s, d: st.d, h: 0.6, vs, vd, vh: 0, r: 0.15, rest: 1, mu: 1, air: 0, w: new V3(), q: new THREE.Quaternion(), ...o });
    // How the two of you part depends on how it went wrong. rider: speed against the bike, up, sideways. roll: how fast the view spins. ahead: where the rider ends up, seen from the bike.
    const L = {
      barrier: { ds: 4.6, vh: 3.6, dd: -side * 2.6, roll: -side * 9.5, ahead: 1, bike: [vs * 0.86, 3, -side * 3.2], w: [-6.5, side * 5, side * 5] },
      highside: { ds: 5, vh: 4.2, dd: sg * 2.4, roll: sg * 10.5, ahead: 1, bike: [vs * 0.95, 1.3, -sg * 1.2], w: [-3.5, sg * 3, -sg * 9] },
      lowside: { ds: 3.6, vh: 2.2, dd: -sg * 2.6, roll: -sg * 7.5, ahead: 1, bike: [vs * 0.97, 0.5, sg * 1.2], w: [-2.2, -sg * 4.5, -sg * 5.5] },
      // stopped with nowhere to go: over it goes
      boxed: { ds: 1.2, vh: 0.9, dd: -sg * 1.8, roll: -sg * 4, ahead: 1, bike: [vs, 0.3, sg * 0.6], w: [-0.6, -sg * 1.2, -sg * 3] },
      loopout: { ds: -5, vh: 1.8, dd: 1.6, roll: 8, ahead: -1, bike: [vs, 1.2, -0.6], w: [6.5, 1.6, 2.4] },
      endo: { ds: 5.5, vh: 4.4, dd: 1.4, roll: 8.5, ahead: 1, bike: [vs * 0.92, 2, -0.8], w: [-8.5, 1.4, 1.6] },
      // into the side of someone: thrown off and away from them, much like a wall that moves
      clip: { ds: 4.4, vh: 4, dd: -side * 3, roll: -side * 10, ahead: 1, bike: [vs * 0.9, 2.6, -side * 2.6], w: [-6, side * 5, side * 5.5] },
      // into the back of a car: the bike stops short and stands up, you go over the roof
      over: { ds: -2, vh: 6.8, dd: sg * 0.8, roll: sg * 11, ahead: 1, bike: [vs * 0.8, 6, -sg * 1.4], w: [-12, sg * 2.5, sg * 3] },
      // into the back of a lorry: neither of you goes any further
      flat: { ds: 0, vh: 3, dd: sg * 6.5, roll: sg * 12, ahead: 1, bike: [vs, 3.2, -sg * 5], w: [-4, sg * 8, sg * 5] },
    }[I ? (over ? 'over' : I.rear ? 'flat' : 'clip') : kind]; if (this.flat) { const rest = I.v + (vs - I.v) * 0.16; L.ds = (rest - vs) / k; L.bike[0] = rest - 2; }
    R.pose(st.s, this.p = {}); const fx = Math.sin(this.p.h), fz = -Math.cos(this.p.h), e = cam.position, bx = Math.cos(this.p.h) * st.d * 0, along = (e.x - bx) * fx + e.z * fz, across = e.x * -fz + e.z * fx;
    this.head = body({ s: st.s + along, d: st.d + across, h: Math.max(0.35, e.y), r: 0.24, mu: 0.85, rest: 1.05, air: 0.0038, vs: vs + L.ds * k, vd: clamp(vd, -4, 4) + L.dd * k, vh: L.vh * (0.55 + 0.45 * k) });
    this.ahead = L.ahead; this.q0 = cam.quaternion.clone().premultiply(QY.setFromAxisAngle(UP, this.p.h)); this.roll = 0; this.rollV = L.roll * J * (0.5 + 0.5 * k); this.jolt = 0; this.dashFor = rnd(0.9, 1.5);
    const up = Math.max(0, st.pitch), b = this.bike = { s: st.s - 0.7 + 0.7 * Math.cos(up) - 0.5 * Math.sin(up), d: st.d + Math.sin(st.lean) * 0.5, h: 0.7 * Math.sin(up) + 0.5 * Math.cos(up) * Math.cos(st.lean), v: new V3(clamp(vd, -5, 5) * (wall ? 0 : 0.8) + L.bike[2] * k, L.bike[1] * (0.4 + 0.6 * k), -L.bike[0]), w: new V3(...L.w).multiplyScalar(J * (0.35 + 0.65 * k)), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(st.pitch, -st.psi, -st.lean, 'YXZ')), mesh: this.hulk, ground: false };
    // what comes off: the wing and side that took it, the screen, and on a heavy hit against the wall the front wheel
    scars.uScar.value.set(this.side < 0 ? 0.55 * k : 0.12, this.side > 0 ? 0.55 * k : 0.12); const heavy = v > 14;
    if (this.kit) { this.kit.L.visible = !(heavy && (this.side < 0 || v > 60)); this.kit.R.visible = !(heavy && (this.side > 0 || v > 60)); if (this.kit.pane) this.kit.pane.visible = !heavy; }
    const off = (kind === 'barrier' && v > 52 || I && I.rear && Math.abs(I.rel) > 28) && this.wheel; if (this.turn) this.turn.rotation.y = 0; this.bent = heavy ? this.side * rnd(0.35, 0.6) : 0; if (this.wheel) this.wheel.visible = !off; this.loose.visible = !!off;
    this.bodies = []; if (off) this.bodies.push(body({ s: st.s + 0.75, h: 0.4, r: 0.31, rest: 1.5, mu: 0.25, vs: vs * 0.95, vd: -side * 3.5, vh: 5, w: new V3(-14, 2, 3), mesh: this.loose, air: 0.001 }));
    const n = Math.min(this.parts.length, Math.round(T.debrisCount * (0.35 + 0.65 * k))), now = Math.ceil(n * 0.6), dir = this.side; this.held = [];
    this.parts.forEach((m, i) => { m.visible = i < now; if (i >= n) return; if (i < now) this.shed(m, 1); else this.held.push(m); });
    this.flakes.start(heavy ? Array.from({ length: Math.round(FLAKES * (0.5 + 0.5 * k)) }, (_, i) => body({ s: st.s + rnd(0.45, 0.9), d: st.d + rnd(-0.2, 0.2) + (i % 5 > 2 ? dir * 0.25 : 0), h: rnd(0.75, 1.15), r: 0.012, rest: 0.9, mu: rnd(0.7, 1.1), air: 0.004, vs: vs + rnd(-3.5, 5), vd: vd * 0.5 + rnd(-3, 3) - (wall ? dir * 1.5 : 0), vh: rnd(0.5, 5), w: new V3(rnd(-22, 22), rnd(-22, 22), rnd(-22, 22)), size: i % 5 < 3 ? rnd(0.018, 0.06) : rnd(0.03, 0.09) })) : []);
    this.sparks.vs = this.head.vs; this.sparks.vd = this.head.vd; this.sparks.burst(Math.round(130 * k), st.s + 0.8, st.d + (wall ? side * 0.4 : this.side * 0.3), wall || I ? 0.7 : 0.15, vs, wall ? -side * 3 : 0, 6.5); this.heat = 0.9; this.quiet = 0;
  }
  /** One torn piece leaves the bike. */
  shed(m, k) {
    const b = this.bike, a = this.side; m.visible = true;
    this.bodies.push({ s: b.s + rnd(-0.4, 0.9), d: b.d + a * rnd(0.05, 0.4), h: Math.max(0.12, b.h + rnd(-0.2, 0.45)), vs: -b.v.z * rnd(0.88, 1.03) + rnd(-3, 4) * k, vd: b.v.x + rnd(-4, 4) * k - a * 0.8, vh: rnd(1, 5.5) * k + Math.max(0, b.v.y * 0.4), r: 0.03, rest: 1.1, mu: rnd(0.6, 1.1), air: 0.0045, w: new V3(rnd(-15, 15), rnd(-15, 15), rnd(-15, 15)), q: new THREE.Quaternion().random(), mesh: m });
  }
  stop() { this.active = false; this.group.visible = false; this.scale = 1; this.sparks.p.length = 0; this.sparks.vs = this.sparks.vd = 0; this.fire.intensity = 0; this.heat = 0; }

  /** Real seconds in, slow motion worked out here. Returns { hit, slide } for the foley. */
  advance(real) {
    this.rt += real; const L = this.slowFor, S = T.slowMo;
    // slow, then almost a still picture for a moment, then back to full speed
    this.scale = S + (S * 0.3 - S) * smooth(this.rt, L * 0.72, L * 0.84); this.scale += (1 - this.scale) * smooth(this.rt, L, L + 1.2);
    const dt = real * this.scale, n = Math.max(1, Math.ceil(dt * 300)), h = dt / n; let hit = 0, slide = 0;
    for (let i = 0; i < n; i++) { const r = this.step(h); hit = Math.max(hit, r.hit); slide = r.slide; }
    // the view: rolls hard, loses it, comes to rest tipped over
    const d = real * (0.35 + 0.65 * this.scale), rest = Math.round((this.roll - 0.34 * this.side) / 6.283) * 6.283 + 0.34 * this.side, calm = smooth(this.rt, L * 0.35, L * 1.1), m = Math.max(1, Math.ceil(d * 240));
    for (let i = 0; i < m; i++) { const q = d / m; this.rollV += (-(0.9 + 3.6 * calm) * this.rollV - 14 * calm * (this.roll - rest)) * q; this.roll += this.rollV * q; } this.jolt *= Math.exp(-7 * d);
    this.quiet -= real; if (hit > 1.5) { if (this.quiet > 0) hit = 0; else this.quiet = 0.09; }
    return { hit, slide };
  }
  /** Keep something outside the traffic. get, set: its speed along (s, d, h). Returns how hard it hit. */
  against(o, r, vs, vd, vh, set) {
    const q = this.traffic?.solid(o.s, o.d, o.h, r); if (!q || (this.clear && q.c === this.clear.c && this.t < this.clear.t)) return 0; o.s += q.ns * q.deep; o.d += q.nd * q.deep; o.h += q.nh * q.deep; const un = (vs - q.v) * q.ns + vd * q.nd + vh * q.nh; if (un >= 0) return 0;
    const j = -1.35 * un; set(vs + q.ns * j, vd + q.nd * j, vh + q.nh * j); if (un < -2) this.sparks.burst(24, o.s, o.d, Math.max(0.2, o.h), q.v, vd * 0.3, 4); return -un;
  }
  step(dt) {
    this.t += dt; const H = this.head, b = this.bike; const knock = Math.max(this.against(H, H.r, H.vs, H.vd, H.vh, (x, y, z) => { H.vs = x; H.vd = y; H.vh = z; }), this.against(b, 0.42, -b.v.z, b.v.x, b.v.y, (x, y, z) => { b.v.set(y, z, -x); })); let hit = stepBody(H, dt) * 0.8, slide = 0; if (hit > 1.4) { this.rollV += rnd(-1, 1) * hit * 0.7 * T.tumble; this.jolt = Math.min(1, this.jolt + hit * 0.14); }
    // Both slide the same way for a long time. A gentle pull keeps the wreck a few metres off, where it can be seen.
    const gap = b.s - H.s, dv = -b.v.z - H.vs, pull = smooth(this.t, 0.1, 0.5) * Math.min(1, Math.abs(b.v.z) / 7), want = -this.ahead * 4.3; b.v.z -= clamp((want - gap) * 3 - dv * 2.6, -24, 24) * pull * dt;
    const near = b.d - H.d; if (Math.abs(near) > 1.8) b.v.x -= clamp((near - Math.sign(near) * 1.8) * 2.5 + (b.v.x - H.vd) * 1.8, -10, 10) * pull * dt; if (Math.abs(gap) < 2.4 && Math.abs(near) < 1.7 && this.t > 0.12) b.v.x += (near < 0 ? -1 : 1) * 9 * dt;
    const drag = Math.hypot(b.v.x, b.v.z), h = stepWreck(b, dt, (r, speed, un) => {
      if (un > 2.2) { const a = scars.uScar.value; if (r.dot(VT.set(1, 0, 0).applyQuaternion(b.q)) < 0) a.x = Math.min(1, a.x + 0.12); else a.y = Math.min(1, a.y + 0.12); }
      slide = Math.max(slide, speed); const want = speed < 4 ? 0 : (speed * 26 + un * 160) * dt * (un > 1.5 ? 6 : 1); const n = Math.floor(want + Math.random()); if (n) { this.sparks.burst(Math.min(60, n), b.s - r.z, b.d + r.x, 0.03, drag, b.v.x, 2.4 + Math.min(3.5, un), 1); this.heat = Math.min(1.1, this.heat + n * 0.009); this.hot = r.clone(); }
    });
    if (h > 3 && this.held.length) for (let i = 0; i < 4 && this.held.length; i++) this.shed(this.held.pop(), 0.8);
    hit = Math.max(hit, h, Math.min(knock, 14)); this.heat *= Math.exp(-6 * dt); this.sparks.vs = H.vs; this.sparks.vd = H.vd; if (this.turn) this.turn.rotation.y += (this.bent - this.turn.rotation.y) * Math.min(1, dt * 14);
    for (const p of this.bodies) { const x = stepBody(p, dt), v = Math.hypot(p.vs, p.vd); if (x > 2) { this.sparks.burst(3, p.s, p.d, 0.04, p.vs, p.vd, 2.4); hit = Math.max(hit, x * 0.25); } if (p.ground && v > 9 && Math.random() < dt * 14) this.sparks.burst(1, p.s, p.d, 0.03, p.vs * 0.95, p.vd, 1.6); }
    this.flakes.step(dt); return { hit, slide };
  }

  /** Focus point for the origin and road streaming. */
  get s() { return this.head.s; }

  place(cam, origin, dt, aspect, rc) {
    const q = {}, put = (o, s, d, h, r) => { R.pose(s, q); o.position.set(q.x + Math.cos(q.h) * d - origin.x, q.y + h - origin.y, q.z + Math.sin(q.h) * d - origin.z); if (r) o.quaternion.copy(r).premultiply(QY.setFromAxisAngle(UP, -q.h)); };
    const b = this.bike, H = this.head, v = Math.hypot(H.vs, H.vd), L = this.slowFor; put(this.hulk, b.s, b.d, b.h, b.q); for (const p of this.bodies) put(p.mesh, p.s, p.d, p.h, p.q); this.flakes.place(origin);
    const r = this.hot || VT.set(0, 0, 0); put(this.glow, b.s - r.z, b.d + r.x, 0.012); this.glow.rotation.y = -q.h; const f = this.heat * (0.8 + 0.2 * Math.random()); this.glow.scale.setScalar(1 + 1.8 * f); this.glow.material.opacity = Math.min(0.5, f * 0.3); this.glow.visible = f > 0.02; put(this.fire, b.s - r.z, b.d + r.x, 0.25); this.fire.intensity = 5 * f;
    R.pose(H.s, q);
    // Sound walls are taller than the barrier. Keep the view on the road side of them; the tumble itself is unchanged.
    const lim = R.limits(H.s), lo = isOpen(H.s, -1) ? -99 : lim[0] + (H.h > 3 ? 1 : 0.12), hi = isOpen(H.s, 1) ? 99 : lim[1] - (H.h > 3 ? 1 : 0.12), vd = Math.min(hi, Math.max(lo, H.d));
    cam.position.set(q.x + Math.cos(q.h) * vd - origin.x, q.y + H.h - origin.y, q.z + Math.sin(q.h) * vd - origin.z);
    // never inside the bike once you have left it
    const away = UV.copy(cam.position).sub(this.hulk.position), far = away.length(), least = 2 * smooth(this.rt, 0.05, 0.8); if (far < least) { away.y = Math.max(0, away.y); cam.position.addScaledVector(away.lengthSq() < 0.01 ? away.set(Math.sin(q.h), 0.2, -Math.cos(q.h)) : away.normalize(), least - far); cam.position.y = Math.max(cam.position.y, q.y - origin.y + 0.24); }
    // From wherever the eyes were at the moment it went wrong, round to the bike.
    const turn = smooth(this.rt, 0, Math.min(1.1, L * 0.45 + 0.15)), t = VT.copy(this.hulk.position); t.y += 0.12; if (t.distanceToSquared(cam.position) < 0.3) t.y -= 0.8;
    MT.lookAt(cam.position, t, UP); QL.setFromRotationMatrix(MT); cam.quaternion.copy(this.q0).premultiply(QY.setFromAxisAngle(UP, -q.h)).slerp(QL, turn);
    const grind = (H.ground ? Math.min(1, v / 40) * (0.3 + 0.7 * this.scale) : 0.15) * T.shake, loose = 0.32 * T.tumble * Math.exp(-this.rt * 1.5) * Math.sin(this.rt * 8), k = grind + this.jolt * 2.2;
    cam.rotateX(loose); cam.rotateZ(this.roll); cam.position.y += k * rnd(-0.01, 0.012); cam.rotateX(k * rnd(-0.009, 0.009)); cam.rotateZ(k * rnd(-0.012, 0.012));
    const near = smooth(this.rt, L * 0.3, L * 1.05), fov = T.crashFov + (Math.min(T.crashFov, 84) - T.crashFov) * near; rc.fov += (fov - rc.fov) * (1 - Math.exp(-(near > 0 ? 5 : 9) * dt)); rc.setFov(rc.fov, aspect);
    return v;
  }
}
