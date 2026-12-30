// The rider's gloves: perforated leather, mesh-topped fingers with ribbed pads, a carbon guard over the knuckles, a strap at the wrist.
// Modelled as soft solids (distance fields) and turned into triangles once at the start, so fingers and palm flow into each other.
// Local space: x out along the grip, y up, z back to the rider. The left hand is the same shape mirrored.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAT, boxUV } from './materials.js';

const V = (a) => new THREE.Vector3(...a), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a) => Math.hypot(a[0], a[1], a[2]);
/** Round bar from a to b whose thickness runs from r to q. */
const bar = (a, b, r, q = r) => { const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, k = 1 / (dx * dx + dy * dy + dz * dz); return (x, y, z) => { const px = x - ax, py = y - ay, pz = z - az, t = clamp((px * dx + py * dy + pz * dz) * k, 0, 1); return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - r - (q - r) * t; }; };
/** Rounded box, tipped by rx. */
const slab = (c, h, r, rx = 0) => { const n = Math.sin(rx), o = Math.cos(rx); return (x, y, z) => { const px = Math.abs(x - c[0]) - h[0] + r, a = y - c[1], b = z - c[2], py = Math.abs(a * o + b * n) - h[1] + r, pz = Math.abs(-a * n + b * o) - h[2] + r; return Math.hypot(Math.max(px, 0), Math.max(py, 0), Math.max(pz, 0)) + Math.min(0, Math.max(px, py, pz)) - r; }; };
const melt = (k, ...f) => (x, y, z) => { let d = f[0](x, y, z); for (let i = 1; i < f.length; i++) { const e = f[i](x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; } return d; };

/** Triangles for the surface where f is zero, inside the box lo..hi, cells of size h. */
function solid(f, lo, hi, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1), [X, Y, Z] = n, at = (i, j, k) => i + X * (j + Y * k), v = new Float32Array(X * Y * Z), id = new Int32Array(X * Y * Z).fill(-1), pos = [], ix = [];
  for (let k = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) v[at(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    let c = 0, x = 0, y = 0, z = 0; const q = [0, 1, 2, 3, 4, 5, 6, 7].map((b) => v[at(i + (b & 1), j + (b >> 1 & 1), k + (b >> 2))]);
    for (const [a, b] of E) if (q[a] < 0 !== q[b] < 0) { const t = q[a] / (q[a] - q[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; c++; }
    if (c) { id[at(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / c) * h, lo[1] + (j + y / c) * h, lo[2] + (k + z / c) * h); }
  }
  const quad = (a, b, c, d, turn) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; turn ? ix.push(a, c, b, a, d, c) : ix.push(a, b, c, a, c, d); };
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const s = v[at(i, j, k)] < 0; if (s !== v[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== v[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== v[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
  }
  const nor = new Float32Array(pos.length), e = h * 0.4;
  for (let i = 0; i < pos.length; i += 3) for (let r = 0; r < 3; r++) { const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]], g = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], l = len(g) || 1, d = r < 2 ? clamp(f(x, y, z), -h, h) : 0; for (let k = 0; k < 3; k++) { nor[i + k] = g[k] / l; pos[i + k] -= g[k] / l * d; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(ix); return g.toNonIndexed();
}
const plain = (g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!/^(position|normal|uv)$/.test(k)) n.deleteAttribute(k); return n; };
/** Split by which way each triangle faces: test(nx, ny, nz, x, y, z) true goes to the first. */
function halve(g, test) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, o = [[[], []], [[], []]];
  for (let i = 0; i < p.length; i += 9) { const m = (k, a) => (a[i + k] + a[i + 3 + k] + a[i + 6 + k]) / 3, w = test(m(0, n), m(1, n), m(2, n), m(0, p), m(1, p), m(2, p)) ? 0 : 1; for (let k = 0; k < 9; k++) { o[w][0].push(p[i + k]); o[w][1].push(n[i + k]); } }
  return o.map(([a, b]) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(b, 3)); return q; });
}
const thread = (pts, r = 0.0008) => plain(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V)), pts.length * 4, r, 5));
/** Push points onto the surface of f, a hair above it. */
const onto = (f, pts, up = 0.0004) => pts.map((p) => { let q = p; for (let r = 0; r < 6; r++) { const e = 1e-4, d = f(...q), g = [f(q[0] + e, q[1], q[2]) - f(q[0] - e, q[1], q[2]), f(q[0], q[1] + e, q[2]) - f(q[0], q[1] - e, q[2]), f(q[0], q[1], q[2] + e) - f(q[0], q[1], q[2] - e)], l = len(g) || 1; q = q.map((v, i) => v - g[i] / l * (d - up)); } return q; });

const FX = [-0.036, -0.0125, 0.011, 0.0335], FR = [0.0112, 0.0118, 0.0112, 0.0099], REACH = [0, 0.003, 0.001, -0.004];
/** Joints of finger i: wrapped round the grip, or laid over the lever. */
const wrapped = (i) => { const x = FX[i], k = REACH[i]; return [[x, 0.042 - (i === 3 ? 0.002 : 0), 0.004], [x * 1.02, 0.0375, -0.027 - k], [x * 1.03, 0.007, -0.0365 - k], [x * 1.02, -0.0205, -0.0235]]; };
const resting = (i) => { const x = FX[i], k = REACH[i]; return [[x, 0.042, 0.004], [x * 1.0, 0.0395, -0.032 - k], [x * 1.0, 0.0165, -0.063 - k], [x * 1.0, -0.013, -0.079 - k]]; };
export const WRIST = [0.007, 0.024, 0.135];

/** One bone of a finger, along +y from the origin, its back to +z. */
function bone(r, q, l, j) {
  const f = melt(0.004, bar([0, 0, 0], [0, l, 0], r, q), bar([0, l * 0.2, -r * 0.18], [0, l * 0.8, -r * 0.18], r * 0.94)), m = r * 1.35, [top, rest] = halve(solid(f, [-m, -m, -m], [m, l + m, m], 0.0019), (nx, ny, nz) => nz > 0.42 && Math.abs(ny) < 0.8), out = { mesh: [top], leather: [rest], trim: [], stitch: [] };
  // ribbed pads across the back, a seam down each side
  const n = j === 2 ? 0 : 4; for (let i = 0; i < n; i++) { const y = l * (0.30 + 0.17 * i), a = [-r * 0.62, y, r * 0.60], b = [r * 0.62, y, r * 0.60], c = [0, y, r * 0.93]; out.trim.push(solid(melt(0.002, bar(a, c, 0.0021), bar(c, b, 0.0021)), [-r, y - 0.004, 0], [r, y + 0.004, r * 1.5], 0.0012)); }
  for (const s of [-1, 1]) out.stitch.push(thread([[s * r * 0.92, l * 0.05, r * 0.42], [s * r * 0.90, l * 0.5, r * 0.44], [s * q * 0.92, l * 0.95, q * 0.42]], 0.0006));
  if (j === 2) out.stitch.push(thread([[-q * 0.8, l * 0.35, q * 0.62], [0, l * 0.28, q * 1.02], [q * 0.8, l * 0.35, q * 0.62]], 0.0006));
  return out;
}
const basis = new THREE.Matrix4(), X1 = new THREE.Vector3(), Y1 = new THREE.Vector3(), Z1 = new THREE.Vector3();
/** Matrix that lays a finger bone of rest length l from a to b. */
function lay(a, b, l, out = new THREE.Matrix4()) { Y1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const k = Y1.length(); Y1.divideScalar(k); X1.set(1, 0, 0).addScaledVector(Y1, -Y1.x).normalize(); Z1.crossVectors(X1, Y1); return out.copy(basis.makeBasis(X1, Y1.multiplyScalar(k / l), Z1)).setPosition(a[0], a[1], a[2]); }

const NAMES = ['leather', 'mesh', 'trim', 'carbon', 'stitch'], mats = () => ({ leather: MAT.leather, mesh: MAT.mesh, trim: MAT.leather2, carbon: MAT.carbon, stitch: MAT.stitch }), TILE = { leather: 0.026, mesh: 0.012, trim: 0.026, carbon: 0.012, stitch: 0.01 };
const pack = (o) => NAMES.filter((k) => o[k]?.length).map((k) => [boxUV(mergeGeometries(o[k].map((g) => { const n = plain(g); n.deleteAttribute('uv'); return n; })), TILE[k]), mats()[k]]);

let kit = null;
/** { still: [[geometry, material]…], fingers: [index, middle], each three bones of [[geometry, material]…] with their rest length }. Built once. */
export function gloveKit() {
  if (kit) return kit; const still = { leather: [], mesh: [], trim: [], carbon: [], stitch: [] }, K = [0, 1, 2, 3].map((i) => wrapped(i)[0]);
  const hand = melt(0.014, ...K.map((p, i) => bar(p, [p[0] * 0.55 + 0.004, 0.027, 0.086], FR[i] * 1.12, 0.0185)), bar([-0.030, 0.021, 0.027], [0.030, 0.021, 0.027], 0.0095), bar([-0.010, 0.013, 0.056], [0.024, 0.013, 0.056], 0.016), bar([-0.016, 0.020, 0.080], [-0.040, 0.014, 0.044], 0.0185, 0.0165), bar([-0.040, 0.014, 0.044], [-0.050, -0.010, 0.029], 0.0150, 0.0132));
  const thumb = melt(0.004, bar([-0.049, -0.006, 0.031], [-0.049, -0.027, 0.012], 0.0134, 0.0122), bar([-0.049, -0.027, 0.012], [-0.039, -0.031, -0.009], 0.0120, 0.0100)), body = melt(0.007, hand, thumb);
  still.leather.push(solid(body, [-0.070, -0.050, -0.022], [0.058, 0.066, 0.108], 0.0024));
  for (const i of [2, 3]) { const P = wrapped(i); for (let j = 0; j < 3; j++) { const l = len(sub(P[j + 1], P[j])), b = bone(FR[i] * (1 - j * 0.07), FR[i] * (1 - (j + 1) * 0.07), l, j), M = lay(P[j], P[j + 1], l); for (const k in b) still[k].push(...b[k].map((g) => g.applyMatrix4(M))); } }
  // carbon over the knuckles: a curved plate, four raised ribs, a vent between each pair
  const ribs = melt(0.0055, slab([-0.001, 0.0500, 0.009], [0.0465, 0.0044, 0.0185], 0.0040, 0.10), ...FX.map((x, i) => bar([x, 0.0545 - (i === 3 ? 0.002 : 0), -0.0075], [x * 0.97, 0.0520 - (i === 3 ? 0.002 : 0), 0.0250], 0.0082, 0.0046))), vents = [0, 1, 2].map((i) => { const x = (FX[i] + FX[i + 1]) / 2; return bar([x, 0.0565, -0.003], [x, 0.0555, 0.014], 0.0024); });
  still.carbon.push(solid((x, y, z) => { let d = ribs(x, y, z); for (const v of vents) d = Math.max(d, -v(x, y, z)); return d; }, [-0.054, 0.040, -0.022], [0.054, 0.070, 0.036], 0.0013));
  still.trim.push(solid(melt(0.004, slab([0.001, 0.0455, 0.047], [0.026, 0.0055, 0.0125], 0.0045, 0.20)), [-0.030, 0.034, 0.028], [0.034, 0.058, 0.066], 0.0018)); for (const x of [-0.012, 0.001, 0.014]) still.stitch.push(thread([[x, 0.0530, 0.037], [x, 0.0512, 0.047], [x, 0.0492, 0.057]], 0.0009));
  still.trim.push(solid(slab([-0.0575, 0.001, 0.035], [0.0045, 0.0125, 0.0105], 0.0042), [-0.066, -0.016, 0.020], [-0.050, 0.018, 0.050], 0.0018));
  // cuff, strap and its tab
  const tubeAt = (r0, r1, a, b) => { const f = bar([0.003, 0.027, 0.074], [0.008, 0.0235, 0.158], r0, r1); return (x, y, z) => Math.max(f(0.005 + (x - 0.005) / 1.13, y, z), a - z, z - b); }, cuff = tubeAt(0.0275, 0.0415, 0.076, 0.152), strap = tubeAt(0.0312, 0.0440, 0.095, 0.119);
  still.leather.push(solid(cuff, [-0.046, -0.026, 0.070], [0.058, 0.072, 0.156], 0.0026)); still.trim.push(solid(melt(0.002, strap), [-0.046, -0.026, 0.092], [0.058, 0.072, 0.122], 0.0021)); still.mesh.push(solid(slab([0.012, 0.0620, 0.107], [0.0165, 0.0032, 0.0105], 0.0025, -0.12), [-0.008, 0.054, 0.092], [0.032, 0.070, 0.122], 0.0014));
  const ring = (z, r) => Array.from({ length: 25 }, (_, i) => { const a = i / 24 * Math.PI * 2; return [0.005 + Math.cos(a) * r * 1.13, 0.025 + Math.sin(a) * r, z]; }); for (const [z, r] of [[0.0925, 0.031], [0.1215, 0.036], [0.1490, 0.0405]]) still.stitch.push(thread(onto(cuff, ring(z, r).map((p) => p), 0.0005).map((p) => [p[0], p[1], z]), 0.0008));
  for (const x of [-0.024, 0.0245]) still.stitch.push(thread(onto(body, [0.030, 0.042, 0.054, 0.066, 0.078].map((z) => [x * (1.05 - z * 3), 0.055, z])), 0.0007)); still.stitch.push(thread(onto(body, [[-0.030, 0.045, 0.030], [-0.038, 0.034, 0.042], [-0.036, 0.034, 0.058], [-0.028, 0.040, 0.074]]), 0.0007));
  const fingers = [0, 1].map((i) => { const P = resting(i); return [0, 1, 2].map((j) => { const l = len(sub(P[j + 1], P[j])); return { l, parts: pack(bone(FR[i] * (1 - j * 0.07), FR[i] * (1 - (j + 1) * 0.07), l, j)) }; }); });
  return (kit = { still: pack(still), fingers });
}
export const gloveGeometries = () => { const k = gloveKit(); return new Set([...k.still, ...k.fingers.flat().flatMap((b) => b.parts)].map(([g]) => g)); };

/** One glove. squeeze(x): 0 two fingers resting over the lever, 1 pulling it in. */
export function makeGlove() {
  const k = gloveKit(), g = new THREE.Group(), bones = k.fingers.map((f) => f.map((b) => { const o = new THREE.Group(); o.matrixAutoUpdate = false; for (const [geo, m] of b.parts) o.add(new THREE.Mesh(geo, m)); g.add(o); return o; }));
  for (const [geo, m] of k.still) g.add(new THREE.Mesh(geo, m));
  g.squeeze = (x) => { if (g.at === x) return; g.at = x; bones.forEach((f, i) => { const A = resting(i), B = wrapped(i), t = 0.06 + 0.52 * x, P = A.map((p, j) => mix(p, B[j], t)); f.forEach((o, j) => { lay(P[j], P[j + 1], k.fingers[i][j].l, o.matrix); o.matrixWorldNeedsUpdate = true; }); }); }; g.squeeze(0); return g;
}
/** Frame for a hand on a grip: c centre, v pointing outward, both in the bars' space. rollBack tips the wrist down toward the rider. */
export function gripFrame(c, v, rollBack = 0.35) {
  const x = v.clone().normalize(), back = new THREE.Vector3(0, -Math.sin(rollBack), Math.cos(rollBack)), z = back.addScaledVector(x, -back.dot(x)).normalize(), y = new THREE.Vector3().crossVectors(z, x); if (y.y < 0) y.negate();
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(c);
}
