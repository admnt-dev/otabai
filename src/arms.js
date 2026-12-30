// The rider's arms. Shoulders follow the camera, wrists follow the gloves on the grips, and the elbow falls where two bones of fixed length
// put it, so everything the bars and the rider do bends the arms by itself. Either sleeves drawn here, or a rigged .glb of the rider's own.
import * as THREE from 'three';
import { glbLoader } from './bike-model.js';
import { MAT, flutter } from './materials.js';

const v3 = () => new THREE.Vector3(), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const UPPER = 0.30, FORE = 0.275;
/** How the arms and a rigged hand sit. out, down: which way the elbows point. rise, yaw: the hand's tilt and its slant across the grip (°). over: how far from wrist to knuckles the grip lies. */
const ROLLS = [-0.5, -0.25, 0, 0.25, 0.5, 0.75, 1.0, 1.25];
export const LOOK = { out: 0.80, down: -0.30, rise: -51, yaw: 18, over: 0.86, sink: 0.002, thumb: [0.0112, 0.31], lever: [[16, 34, 26], [30, 44, 30]],
  // the forearm of a rigged arm, upright and tucked: how far it slopes down to the bars and how far the elbow stands out (°); then what steering and full throttle (m) do to it
  slope: [11, 2], out2: [13, 4], push: [4, 5], drop: 0.008, twist: 0.12 };
/** Fill o.shoulder, o.elbow, o.n (across the bend) from a wanted shoulder, the wrist and the way the elbow points. Out of reach, as in a tall wheelie when the rider leans out, the arm lengthens a little first: nobody sees that, but a shoulder in front of the camera they would. */
function reach(o, L1, L2) {
  const d = o.d.subVectors(o.wrist, o.shoulder); let l = d.length(); d.divideScalar(l); const more = clamp(l / ((L1 + L2) * 0.985), 1, 1.55); L1 *= more; L2 *= more; const far = (L1 + L2) * 0.985, near = Math.abs(L1 - L2) + 0.09;
  if (l > far || l < near) { l = clamp(l, near, far); o.shoulder.copy(o.wrist).addScaledVector(d, -l); }
  const a = (L1 * L1 - L2 * L2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)); o.pole.addScaledVector(d, -o.pole.dot(d)).normalize(); o.elbow.copy(o.shoulder).addScaledVector(d, a).addScaledVector(o.pole, h); o.n.crossVectors(o.pole, d).normalize(); o.bend = h / L1;
}

const RINGS = 40, SIDES = 28;
/** A jacket sleeve from shoulder to wrist: seams, creases that gather inside the elbow, a stretch panel outside it. */
class Sleeve {
  constructor() {
    const g = this.g = new THREE.BufferGeometry(), n = (RINGS + 1) * (SIDES + 1), uv = new Float32Array(n * 2), ix = []; this.p = new Float32Array(n * 3); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= SIDES; j++) { const k = i * (SIDES + 1) + j; uv[k * 2] = j / SIDES; uv[k * 2 + 1] = i / RINGS; if (i < RINGS && j < SIDES) ix.push(k, k + 1, k + SIDES + 2, k, k + SIDES + 2, k + SIDES + 1); } g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, MAT.suit); this.mesh.frustumCulled = false; this.c = v3(); this.t = v3(); this.m = v3();
  }
  set(o) {
    const { shoulder: S, elbow: E, wrist: W, n, bend } = o, P = this.p, c = this.c, t = this.t, m = this.m, k0 = 0.68, k1 = 0.32;
    for (let i = 0; i <= RINGS; i++) {
      const u = i / RINGS, L = u * 2;                                      // 0..1 upper arm, 1..2 forearm; the corner is rounded between 0.68 and 1.32
      if (L <= k0) { c.lerpVectors(S, E, L); t.subVectors(E, S); } else if (L >= 1 + k1) { c.lerpVectors(E, W, L - 1); t.subVectors(W, E); }
      else { const q = (L - k0) / (1 + k1 - k0), ax = 1 - q; for (const a of ['x', 'y', 'z']) { const A = S[a] + (E[a] - S[a]) * k0, B = E[a] + (W[a] - E[a]) * k1; c[a] = ax * ax * A + 2 * ax * q * E[a] + q * q * B; t[a] = ax * (E[a] - A) + q * (B - E[a]); } }
      t.normalize(); m.crossVectors(t, n); const el = Math.exp(-(((L - 1) / 0.2) ** 2)), wrist = smooth(L, 1.7, 2), r0 = L < 1 ? 0.064 - 0.016 * smooth(L, 0, 0.95) : 0.048 + 0.003 * Math.exp(-(((L - 1.3) / 0.2) ** 2)) - 0.0135 * smooth(L, 1.35, 1.98), cap = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - L / 0.14) ** 2));      // closed at the shoulder
      for (let j = 0; j <= SIDES; j++) {
        const a = j / SIDES * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), inner = Math.max(0, y), outer = Math.max(0, -y), crease = Math.sin(L * 46 + Math.sin(a * 2 + 1) * 1.1 + Math.sin(a * 3) * 0.5), fold = Math.sin(L * 15 + a * 1.0 + 0.7 * Math.sin(a * 2 + L * 5));
        let r = r0 * (1 + 0.05 * x * x) + 0.0036 * el * inner * crease * (0.5 + bend) + 0.0022 * el * outer * Math.sin(L * 92) + 0.0017 * fold * (1 - el) * (1 - 0.5 * wrist) + 0.0011 * Math.sin(L * 62 + a) * smooth(L, 1.5, 1.8);
        r *= cap; const k = (i * (SIDES + 1) + j) * 3; P[k] = c.x + (n.x * x - m.x * y) * r; P[k + 1] = c.y + (n.y * x - m.y * y) * r; P[k + 2] = c.z + (n.z * x - m.z * y) * r;
      }
    }
    const g = this.g; g.attributes.position.needsUpdate = true; g.computeVertexNormals(); const N = g.attributes.normal.array; for (let i = 0; i <= RINGS; i++) { const a = i * (SIDES + 1) * 3, b = a + SIDES * 3; for (let k = 0; k < 3; k++) N[a + k] = N[b + k] = (N[a + k] + N[b + k]) / 2; }
  }
}

export class Arms {
  /** parent: the group that moves as the rider does. */
  constructor(parent) {
    this.group = new THREE.Group(); parent.add(this.group); this.rig = null; this.q = v3(); this.mA = new THREE.Matrix4(); this.mB = new THREE.Matrix4();
    this.side = [-1, 1].map((s) => { const o = { s, shoulder: v3(), elbow: v3(), wrist: v3(), pole: v3(), n: v3(), d: v3(), bend: 0, sleeve: new Sleeve(), frame: new THREE.Matrix4() }; this.group.add(o.sleeve.mesh); return o; });
  }
  setRig(rig) { if (this.rig) { this.group.remove(this.rig.root); this.rig.dispose(); } this.rig = rig; if (rig) this.group.add(rig.root); for (const o of this.side) o.sleeve.mesh.visible = !rig; }
  /**
   * eye: camera in rider space. chest: that camera hangs on the chest, so the shoulders are level with it. frames: hand frames [left, right] in
   * rider space, x out along the grip, y up, z back. how: { tuck, bar, steer, spread, shiver } where shiver is a small moving vector.
   */
  pose(eye, chest, how, frames, wristAt, squeeze, cover) {
    const { tuck, bar, steer, spread, shiver } = how;
    for (const [i, o] of this.side.entries()) {
      const s = o.s, t = smooth(tuck, 0, 1), push = s * steer; o.frame.copy(frames[i]); o.wrist.fromArray(wristAt).applyMatrix4(o.frame);
      // the hand that pushes the bar goes with its shoulder, elbow in and down; the other elbow comes up and out
      o.shoulder.set(eye.x + s * (0.225 - 0.015 * t) + steer * 0.012, eye.y + (chest ? 0.055 - 0.20 * smooth(eye.x, 0.17, 0.40) : -0.19) - 0.03 * t - push * 0.012, eye.z + (chest ? 0.05 : 0.02) + 0.05 * t + s * bar * 0.10 - push * 0.022);
      if (!chest) { const off = smooth(Math.abs(eye.x), 0.12, 0.34); o.shoulder.x += s * 0.03 * off; o.shoulder.y -= 0.16 * off; o.shoulder.z += 0.20 * off; }      // looking round the bike in a wheelie: keep the shoulder out of the picture
      o.pole.set(s * (LOOK.out + 0.7 * spread - 0.22 * t - push * 0.16), LOOK.down - 0.34 * t - push * 0.14, 0.10); o.pole.x += s * shiver.x; o.pole.y += shiver.y * (i ? 1 : -0.8); o.shoulder.z += shiver.z * 0.4;
      if (this.rig) { o.lean = [LOOK.slope[0] + (LOOK.slope[1] - LOOK.slope[0]) * t - LOOK.push[0] * push + shiver.y * 24 * (i ? 1 : -0.8), LOOK.out2[0] + (LOOK.out2[1] - LOOK.out2[0]) * t + 35 * spread - LOOK.push[1] * push + shiver.x * 24]; this.rig.pose(o, i, squeeze[i], cover[i]); } else { reach(o, UPPER, FORE); o.sleeve.set(o); }
    }
  }
}

// --- a rigged file ---------------------------------------------------------------------
const SIDE = [/(^|[^a-z])l([^a-z]|$)|left/i, /(^|[^a-z])r([^a-z]|$)|right/i], FINGER = [['index', 'point'], ['middle', 'mid'], ['ring'], ['pinky', 'little', 'pink']];
const pos = (m) => v3().setFromMatrixPosition(m);
/** Orthonormal frame with x along a and z near b. */
const frame = (a, b, out) => { const x = a.clone().normalize(), z = b.clone().addScaledVector(x, -b.dot(x)).normalize(), y = v3().crossVectors(z, x); return out.makeBasis(x, y, z); };

class RigArms {
  constructor(gltf) {
    this.root = new THREE.Group(); this.root.add(gltf.scene); gltf.scene.updateMatrixWorld(true); const bones = []; let tris = 0; gltf.scene.traverse((o) => { if (o.isBone) bones.push(o); if (o.isMesh) { tris += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3; o.frustumCulled = false; } if (o.isMesh && !o.isSkinnedMesh) o.visible = false; });
    if (!bones.length) throw new Error('no skeleton in this file, so it cannot be posed'); this.tris = tris; this.bones = bones.length; this.T = new THREE.Matrix4(); this.R = new THREE.Matrix4(); this.F = new THREE.Matrix4(); this.q = new THREE.Quaternion();
    const bind = new Map(bones.map((b) => [b, b.matrixWorld.clone()])), find = (l, yes, no) => l.find((b) => yes.test(b.name) && !(no && no.test(b.name)));
    this.arm = SIDE.map((re, i) => {
      const mine = bones.filter((b) => re.test(b.name)), fore = find(mine, /elbow|fore_?arm|lower_?arm|arm_?lower/i), up = find(mine, /arm/i, /fore|lower|elbow|roll|twist/i), hand = find(mine, /wrist|hand/i, /thumb|index|point|mid|ring|pink|little/i); if (!up || !fore || !hand) throw new Error(`could not find the ${i ? 'right' : 'left'} upper arm, forearm and hand by their bone names`);
      const chain = (names) => { let b = mine.filter((q) => names.some((n) => q.name.toLowerCase().includes(n))).sort((a, c) => depth(a) - depth(c)); const l = []; for (let q = b[0]; q; q = q.children.find((c) => c.isBone)) l.push(q); return l; }, fingers = FINGER.map(chain), thumb = chain(['thumb']);
      if (fingers.slice(0, 2).some((f) => !f.length)) throw new Error(`could not find the ${i ? 'right' : 'left'} fingers by their bone names`);
      const P = (b) => pos(bind.get(b)), first = fingers.filter((f) => f.length), f = P(first[1][0]).sub(P(hand)), across = P(first[first.length - 1][0]).sub(P(first[0][0])), H = frame(f, across, new THREE.Matrix4());
      return { up, fore, hand, fingers, thumb, heel: P(hand), row: first.map((l) => P(l[0])).reduce((q, v) => q.add(v), v3()).multiplyScalar(1 / first.length), knuckles: new Set([hand, ...first.map((l) => l[0]), ...mine.filter((b) => /palm/i.test(b.name))]), L1: P(up).distanceTo(P(fore)), L2: P(fore).distanceTo(P(hand)), across, f, rest: [frame(P(fore).sub(P(up)), across, new THREE.Matrix4()), frame(P(hand).sub(P(fore)), across, new THREE.Matrix4()), H].map((m) => m.transpose()), knuckle: f.length() };
    });
    function depth(b) { let n = 0; while ((b = b.parent)) n++; return n; }
    this.start = new Map(); gltf.scene.traverse((o) => { if (o.isSkinnedMesh) this.start.set(o, Array.from({ length: o.geometry.attributes.position.count }, (_, k) => o.getVertexPosition(k, v3()).applyMatrix4(o.matrixWorld))); });
    // for the leather: how much each point belongs to a hand, and how near it is to the knuckles
    for (const [o, at] of this.start) { const { skinIndex: I, skinWeight: W } = o.geometry.attributes, list = o.skeleton.bones, sets = this.arm.map((a) => new Set([a.hand, ...this.under(a.hand)])), v = new Float32Array(at.length * 2), k = 0.275 / ((this.arm[0].L2 + this.arm[1].L2) / 2); at.forEach((q, n) => { for (const [i, a] of this.arm.entries()) { let w = 0; for (let j = 0; j < 4; j++) if (sets[i].has(list[I.getComponent(n, j)])) w += W.getComponent(n, j); v[n * 2] += w; if (w > 0.3) for (const f of a.fingers) if (f[0]) v[n * 2 + 1] = Math.max(v[n * 2 + 1], Math.exp(-((q.distanceTo(pos(bind.get(f[0]))) * k / 0.017) ** 4))); } }); o.geometry.setAttribute('aGlove', new THREE.BufferAttribute(v, 2)); }
    this.bind = bind; this.done = new Map(); this.grasps = []; this.k = 0.275 / ((this.arm[0].L2 + this.arm[1].L2) / 2); for (const b of bones) b.matrixAutoUpdate = false; this.all = bones.sort((a, b) => depth(a) - depth(b));
  }
  dispose() { this.root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) { for (const t of Object.values(m)) if (t?.isTexture) t.dispose(); m.dispose(); } } if (o.isSkinnedMesh) o.skeleton.dispose(); }); }
  /** Place bone b at p, turned by R (a rotation from the way it was modelled). Kept in rider space until the end. */
  put(b, p, R) { let m = this.done.get(b); if (!m) this.done.set(b, m = { M: new THREE.Matrix4(), R: new THREE.Matrix4(), p: v3() }); m.R.copy(R); m.p.copy(p); m.M.copy(this.bind.get(b)).setPosition(0, 0, 0); m.M.premultiply(this.T.makeScale(this.k, this.k, this.k)).premultiply(R).setPosition(p); }
  /** Skin of the palm as modelled, for finding where it touches the rubber. */
  palm(a) {
    const out = []; for (const [o, at] of this.start) { const { skinIndex: I, skinWeight: W } = o.geometry.attributes, list = o.skeleton.bones; at.forEach((v, k) => { let best = 0, w = 0; for (let j = 0; j < 4; j++) if (W.getComponent(k, j) > w) { w = W.getComponent(k, j); best = I.getComponent(k, j); } if (a.knuckles.has(list[best])) out.push(v); }); } return out;
  }
  /**
   * How this hand closes on a grip of radius r, worked out once, in the grip's own frame (x to the rider's right, y up, z back, the grip along x).
   * The palm comes down until its skin touches; then each finger bends joint by joint until it lies against the rubber.
   */
  grasp(i, r, lever, half = 0.065) {
    const a = this.arm[i], L = LOOK, D = Math.PI / 180, k = this.k, s = i ? 1 : -1, rise = L.rise * D, away = (p) => Math.hypot(p.y, p.z);
    const n = v3().set(0, -Math.cos(rise), -Math.sin(rise)), slant = s * L.yaw * D, f = v3().set(0, Math.sin(rise), -Math.cos(rise)).applyAxisAngle(n, -slant), out = v3().set(s, 0, 0).applyAxisAngle(n, -slant), rot = frame(f, out, new THREE.Matrix4()).multiply(a.rest[2]), hinge = v3().crossVectors(f, n);
    const from = (v) => v.clone().sub(a.heel).multiplyScalar(k).applyMatrix4(rot), row = from(a.row), skin = this.palm(a).map(from), W = v3(), t = v3(), lay = (h) => { W.copy(row).multiplyScalar(-L.over).addScaledVector(n, -h); W.x = -row.x; };
    let h = 0.07; for (; h > 0; h -= 0.0005) { lay(h); let near = 9; for (const v of skin) { t.copy(v).add(W); if (Math.abs(t.x) < 0.06) near = Math.min(near, away(t)); } if (near < r - L.sink) break; }
    // close up against the switches: the hand's inner edge meets the inner end of the rubber
    let edge = 9; for (const v of skin) { t.copy(v).add(W); if (away(t) < 0.045) edge = Math.min(edge, s * t.x); } W.x += s * (0.003 - half - edge);
    const fingers = a.fingers.map((c, m) => {
      const thick = r + [0.0092, 0.0094, 0.0088, 0.0078][m], P = c.map((b) => from(pos(this.bind.get(b))).add(W)), sums = []; let at = P[0].clone(), sum = -20;
      for (let j = 0; j + 1 < c.length; j++) { const seg = P[j + 1].clone().sub(P[j]), end = v3(), top = sum + [120, 105, 80][j]; for (; sum < top; sum++) { end.copy(seg).applyAxisAngle(hinge, sum * D).add(at); t.lerpVectors(at, end, 0.5); if (away(end) < thick || away(t) < thick - 0.004) break; } sums.push(sum); at = end; }
      return sums.map((x, j) => x - (sums[j - 1] || 0));
    });
    // first two fingers over the lever: for a few turns of the wrist, lever out and lever in, the bend that lays the fingertip on its front
    const reachFor = a.fingers.slice(0, 2).map((c) => {
      const P = c.map((b) => from(pos(this.bind.get(b))).add(W)), seg = [0, 1, 2].map((j) => P[j + 1].clone().sub(P[j])), x = P[0].x + f.x * 0.05, thick = 0.0085, e = v3(), m = v3(), side = v3(), d = v3();
      return ROLLS.map((roll) => (lever || [[], []]).map((pts) => {
        let y = 0, z = 0, w = 0, rl = 0; const cr = Math.cos(-roll), sr = Math.sin(-roll); for (const v of pts) { const q = Math.max(0, 1 - Math.abs(s * v.x - x) / 0.03); y += q * v.y; z += q * v.z; w += q; } if (!w) return L.lever[0]; y /= w; z /= w;
        rl = 0.006; [y, z] = [y * cr - z * sr, y * sr + z * cr]; let best = 1e9, out = null;
        for (let a1 = -10; a1 <= 95; a1 += 2.5) for (let a2 = 0; a2 <= 90; a2 += 3) {
          const A = [a1, a2, a2 * 0.55]; let sum = 0, cost = 0.00025 * Math.abs(a2 - 32) + 0.00015 * Math.abs(a1 - 35); e.copy(P[0]);
          for (let j = 0; j < 3; j++) { sum += A[j]; d.copy(seg[j]).applyAxisAngle(hinge, sum * D); const ll = d.y * d.y + d.z * d.z, u = Math.min(1, Math.max(0, ((y - e.y) * d.y + (z - e.z) * d.z) / ll)); m.copy(e).addScaledVector(d, u); side.copy(n).applyAxisAngle(hinge, sum * D); const far = Math.hypot(y - m.y, z - m.z) - rl - thick, inside = (y - m.y) * side.y + (z - m.z) * side.z; if (far < 0) cost -= far * 3; if (inside < 0) cost += 0.02; if (j === 2) cost += Math.abs(far) + 0.004 * Math.abs(u - 0.45); const g = Math.hypot(m.y, m.z) - r - thick; if (g < 0) cost -= g; e.add(d); }
          if (cost < best) { best = cost; out = A; }
        }
        return out;
      }));
    });
    // the thumb goes round the other way, under the rubber, and each of its bones ends up lying against it
    const Pt = a.thumb.map((b) => from(pos(this.bind.get(b))).add(W)), thumb = [], q = new THREE.Quaternion(), T = Pt[0].clone();
    for (let j = 0; j < Pt.length; j++) {
      const seg = (j + 1 < Pt.length ? Pt[j + 1].clone().sub(Pt[j]) : Pt[j].clone().sub(Pt[j - 1]).multiplyScalar(0.8)).applyQuaternion(q), l = seg.length(), dx = -s * L.thumb[1] * l, lp = Math.sqrt(l * l - dx * dx), R0 = away(T), R1 = r + L.thumb[0] + (j ? 0 : 0.005), c = Math.min(1, Math.max(-1, (R0 * R0 + R1 * R1 - lp * lp) / (2 * R0 * R1))), ph = Math.atan2(T.y, T.z) - Math.acos(c), e = v3().set(T.x + dx, Math.sin(ph) * R1, Math.cos(ph) * R1);
      q.premultiply(new THREE.Quaternion().setFromUnitVectors(seg.normalize(), e.clone().sub(T).normalize())); thumb.push(new THREE.Matrix4().makeRotationFromQuaternion(q)); T.add(e.sub(T).setLength(l));
    }
    return { rot, W, f, n, hinge, fingers, reachFor, lever, r, h, thumb };
  }
  onLever(table, roll, q) { const x = Math.min(ROLLS.length - 1.001, Math.max(0, (roll - ROLLS[0]) / (ROLLS[1] - ROLLS[0]))), n = Math.floor(x), t = x - n, at = (m) => table[m][0].map((v, j) => v + (table[m][1][j] - v) * q), A = at(n), B = at(n + 1); return A.map((v, j) => v + (B[j] - v) * t); }
  /** Fingers m between holding the grip (cover 0) and lying on the lever (1): they lift and straighten on the way, as they have to clear the grip's edge. */
  finger(g, m, o, squeeze, cover) { const A = g.fingers[m]; if (m > 1 || cover < 0.002) return A; const B = this.onLever(g.reachFor[m], o.roll || 0, squeeze), up = Math.sin(Math.PI * cover); return A.map((a, j) => a + ((B[j] ?? 0) - a) * cover - up * [16, 10, 8][j]); }
  pose(o, i, squeeze, cover) {
    const a = this.arm[i], k = this.k, s = i ? 1 : -1, r = o.grip || 0.0175, g = this.grasps[i]?.r === r && this.grasps[i].lever === o.lever ? this.grasps[i] : (this.grasps[i] = this.grasp(i, r, o.lever, o.half)), e = o.frame.elements, G = (this.G ||= new THREE.Matrix4()).set(s * e[0], e[4], e[8], e[12], s * e[1], e[5], e[9], e[13], s * e[2], e[6], e[10], e[14], 0, 0, 0, 1);
    const Rh = new THREE.Matrix4().extractRotation(G).multiply(g.rot), dir = (v) => v.clone().transformDirection(G), ax = dir(v3().set(s, 0, 0)), hinge = dir(g.hinge), f = dir(g.f); o.wrist.copy(g.W).applyMatrix4(G);
    // The elbow is placed from where the wrist is with the throttle shut, so a turn of the wrist leaves it alone but for a small drop. The shoulder, out of the picture, takes up the rest.
    const L1 = a.L1 * k, L2 = a.L2 * k, D = Math.PI / 180, W0 = v3().set(s * g.W.x, g.W.y, g.W.z).applyMatrix4(this.R.makeRotationX(-(o.twist || 0))).applyMatrix4(o.frame), p = o.lean[0] * D, y = o.lean[1] * D;
    o.elbow.set(W0.x + s * Math.sin(y) * Math.cos(p) * L2, W0.y + Math.sin(p) * L2 - LOOK.drop * (o.gas || 0), W0.z + Math.cos(y) * Math.cos(p) * L2); o.d.subVectors(o.elbow, o.wrist).setLength(L2); o.elbow.copy(o.wrist).add(o.d); o.d.negate();
    o.shoulder.z = Math.max(o.shoulder.z, o.elbow.z + 0.14); { const u = v3().subVectors(o.shoulder, o.elbow), l = u.length(); if (l < L1) o.shoulder.copy(o.elbow).addScaledVector(u, L1 / l); }
    const turn = (d, ref, rest) => frame(d, ref, this.F).clone().multiply(rest), rigid = (top, but) => { for (const b of this.under(top, but)) this.follow(b, top); };
    this.put(a.up, o.shoulder, turn(o.elbow.clone().sub(o.shoulder), ax, a.rest[0])); this.put(a.fore, o.elbow, turn(o.wrist.clone().sub(o.elbow), ax.clone().applyAxisAngle(o.d.normalize(), -s * (o.twist || 0) * LOOK.twist), a.rest[1])); this.put(a.hand, o.wrist, Rh);
    const bendTo = (chain, angles, axis) => { let sum = 0; chain.forEach((b, j) => { const par = b.parent, q = this.done.get(par) || this.follow(par, a.hand); sum += (angles[j] ?? 0) * Math.PI / 180; this.put(b, pos(this.bind.get(b)).sub(pos(this.bind.get(par))).multiplyScalar(k).applyMatrix4(q.R).add(q.p), this.R.makeRotationAxis(axis, sum).multiply(Rh)); }); };
    rigid(a.up, a.fore); rigid(a.fore, a.hand); rigid(a.hand);
    // all four hold the grip; the first two go out to the lever only to use it
    a.fingers.forEach((c, m) => bendTo(c, this.finger(g, m, o, squeeze, cover), hinge)); const RG = new THREE.Matrix4().extractRotation(G);
    a.thumb.forEach((b, j) => { const q = this.done.get(b.parent) || this.follow(b.parent, a.hand); this.put(b, pos(this.bind.get(b)).sub(pos(this.bind.get(b.parent))).multiplyScalar(k).applyMatrix4(q.R).add(q.p), new THREE.Matrix4().multiplyMatrices(RG, g.thumb[j]).multiply(g.rot)); });
    if (i === 1) this.flush();
  }
  under(b, but) { const l = []; for (const c of b.children) if (c.isBone && c !== but) l.push(c, ...this.under(c, but)); return l; }
  /** Carried along stiffly by the hand. */
  follow(b, hand) { const h = this.done.get(hand), p = pos(this.bind.get(b)).sub(pos(this.bind.get(hand))).multiplyScalar(this.k).applyMatrix4(h.R).add(h.p); this.put(b, p, h.R); return this.done.get(b); }
  flush() {
    // everything not on an arm (the chest) hides behind the camera, between the shoulders
    const mid = this.done.get(this.arm[0].up).p.clone().add(this.done.get(this.arm[1].up).p).multiplyScalar(0.5), I = this.T2 ||= new THREE.Matrix4(), base = this.base ||= new THREE.Matrix4(); mid.z += 0.12;
    this.loose ||= this.all.filter((b) => !this.arm.some((a) => a.up === b || this.under(a.up).includes(b))); I.identity(); for (const b of this.loose) this.put(b, mid, I);
    this.root.updateWorldMatrix(true, false); const inv = this.inv ||= new THREE.Matrix4(), W = new Map();
    for (const b of this.all) { const w = this.done.get(b).M, par = b.parent; let pm = W.get(par); if (!pm) { base.identity(); for (let q = par; q && q !== this.root; q = q.parent) base.premultiply(q.matrix); pm = base; } b.matrix.copy(inv.copy(pm).invert()).multiply(w); b.matrixWorldNeedsUpdate = true; W.set(b, w); }
    this.root.updateMatrixWorld(true);
  }
}

/**
 * Bare skin becomes leather. In a painted texture skin is the only warm colour next to black cloth, so it is found by colour, per pixel, and
 * given the look of the glove around it: charcoal, a fine grain, no nails or creases.
 */
function glove(m) {
  m.envMapIntensity = 0.7; m.onBeforeCompile = (s) => {
    flutter(s, m.userData.metre, 'aGlove.x', '');
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest, vRestN; attribute vec2 aGlove; varying vec2 vGlove;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal; vGlove = aGlove;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest, vRestN; varying vec2 vGlove; float skin = 0., grain = 0., hole = 0., knuckle = 0., weave = 0.;
      float gh(vec3 p) { p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float gn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(gh(i), gh(i + vec3(1,0,0)), f.x), mix(gh(i + vec3(0,1,0)), gh(i + vec3(1,1,0)), f.x), f.y), mix(mix(gh(i + vec3(0,0,1)), gh(i + vec3(1,0,1)), f.x), mix(gh(i + vec3(0,1,1)), gh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      skin = smoothstep(.012, .035, diffuseColor.r - diffuseColor.b); vec3 gp = vRest * GRAIN; grain = gn(gp) * .6 + gn(gp * 2.3) * .4;
      diffuseColor.rgb = mix(max(diffuseColor.rgb, vec3(.0075, .0078, .0085)), vec3(.0135, .0138, .0148) * (.65 + .7 * grain), skin); diffuseColor.rgb *= 1. + .9 * smoothstep(.5, .9, vGlove.x);
      // on the hand: rows of punched holes 4 mm apart, and a woven cap over the knuckles
      { vec3 an = abs(vRestN), mp = vRest * METRE; vec2 q = an.x > an.y && an.x > an.z ? mp.yz : an.y > an.z ? mp.xz : mp.xy; vec2 c = q / .0042; c.x += .5 * mod(floor(c.y), 2.); float fw = length(fwidth(q / .0042)); knuckle = vGlove.y * smoothstep(.5, .8, vGlove.x);
        hole = smoothstep(.21, .13, length(fract(c) - .5)) * clamp(1.3 - fw * 1.6, 0., 1.) * smoothstep(.6, .9, vGlove.x) * (1. - knuckle); vec2 wv = floor(q / .0024); weave = mod(wv.x + wv.y, 2.) * clamp(1.3 - fw * 2.6, 0., 1.);
        diffuseColor.rgb *= (1. - .5 * hole) * (1. - .25 * knuckle * weave); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .50 + .22 * grain, skin); roughnessFactor = mix(clamp(roughnessFactor * 1.12 + .10, .60, .95), .40 + .16 * weave, knuckle * .8); roughnessFactor = mix(roughnessFactor, .95, hole);')
      .replace('#include <normal_fragment_maps>', `vec3 flatN = normal;
      #include <normal_fragment_maps>
      { vec3 gd = vec3(dFdx(grain), dFdy(grain), 0.) * .35; normal = normalize(mix(normal, flatN - gd, skin)); normal = normalize(normal - vec3(dFdx(hole), dFdy(hole), 0.) * .30); }`)
      .replace('#include <aomap_fragment>', '');
    s.fragmentShader = s.fragmentShader.replace(/GRAIN/g, m.userData.grain.toFixed(3)).replace(/METRE/g, m.userData.metre.toFixed(6));
  };
}

/** Read a rigged arms file. Gives { rig, info }, info being what the file says about itself. */
export async function loadArms(bytes) {
  const h = new DataView(bytes); if (bytes.byteLength < 20 || h.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb file');
  const gltf = await glbLoader().parseAsync(bytes.slice(0), ''), x = gltf.asset?.extras || {}, say = (v) => (typeof v === 'string' ? v.slice(0, 200) : ''), rig = new RigArms(gltf); rig.root.traverse((o) => { if (o.isSkinnedMesh) for (const m of [].concat(o.material)) { m.userData.grain = 420 * rig.k; m.userData.metre = rig.k; glove(m); } });
  return { rig, info: { title: say(x.title), author: say(x.author), license: say(x.license), source: say(x.source) } };
}
