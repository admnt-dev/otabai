// ---------------------------------------------------------------------------
// Loads a motorcycle .glb and fits it to the rider.
//
//  1. find the two wheels: near-square outlines, side on, that touch the ground
//  2. wheelbase gives the scale, the fatter tyre is the rear, the ground gives
//     the height, and the wheels' own centre line gives left and right
//  3. for the Ninja H2 model: cut every mesh into loose parts, then sort the parts
//     by place into what steers, what slides on the forks, levers, grips and
//     so on, swapping the flat colours for real materials
// Any other bike is fitted by steps 1 and 2 and keeps its own materials.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MAT, boxUV, paneCoords } from './materials.js';

/** Pictures inside a .glb go through <img>: the usual way fetches a blob, which the Claude page does not allow. */
export const glbLoader = () => new GLTFLoader().register((parser) => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'pictures' }; });

const WHEELBASE = 1.455, REAR_Z = 0.7;
export const STEM = new THREE.Vector3(-0.002, 0.938, -0.432), RAKE = 0.43;

// The model file is kept apart from the engine clips, so neither can disturb the other.
const db = () => new Promise((ok, no) => { const r = indexedDB.open('otabai-bike', 1); r.onupgradeneeded = () => r.result.createObjectStore('model'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('model', mode), r = fn(t.objectStore('model')); t.oncomplete = () => { d.close(); ok(r.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; }); };
export const bikeStore = { put: (v, k = 'bike') => tx('readwrite', (s) => s.put(v, k)), get: (k = 'bike') => tx('readonly', (s) => s.get(k)), drop: (k) => tx('readwrite', (s) => s.delete(k)), clear: () => tx('readwrite', (s) => s.clear()) };

const box3 = (p, ix) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; const n = ix ? ix.length : p.length / 3; for (let i = 0; i < n; i++) { const k = (ix ? ix[i] : i) * 3; for (let a = 0; a < 3; a++) { const v = p[k + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; } } return { lo, hi, c: lo.map((v, a) => (v + hi[a]) / 2), e: lo.map((v, a) => hi[a] - v) }; };

/** Loose parts: triangles that share corner positions. */
function parts(p, ix) {
  const n = p.length / 3, id = new Int32Array(n), map = new Map(), Q = 5000;
  for (let i = 0; i < n; i++) { const k = (Math.round(p[i * 3] * Q) + 32768) * 4294967296 + (Math.round(p[i * 3 + 1] * Q) + 32768) * 65536 + Math.round(p[i * 3 + 2] * Q) + 32768; let v = map.get(k); if (v === undefined) map.set(k, v = map.size); id[i] = v; }
  const par = new Int32Array(map.size).map((_, i) => i), find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (let i = 0; i < ix.length; i += 3) { const a = find(id[ix[i]]); par[find(id[ix[i + 1]])] = a; par[find(id[ix[i + 2]])] = find(a); }
  const out = new Map(); for (let i = 0; i < ix.length; i += 3) { const r = find(id[ix[i]]); let l = out.get(r); if (!l) out.set(r, l = []); l.push(ix[i], ix[i + 1], ix[i + 2]); }
  return [...out.values()];
}

/** Matrix from model space to bike space (ground at y 0, forward -z, rear axle at z .7, metres). */
function fit(meshes) {
  const all = box3(Float32Array.from(meshes.flatMap((m) => [...m.b.lo, ...m.b.hi]))), L = all.e[0] > all.e[2] ? 0 : 2, W = 2 - L, len = all.e[L], cand = [];
  for (const m of meshes) { const e = m.b.e; if (e[L] > len * 0.18 && e[L] < len * 0.5 && Math.abs(e[L] / e[1] - 1) < 0.14 && e[W] < e[1] * 0.7 && m.b.lo[1] - all.lo[1] < all.e[1] * 0.08) cand.push(m.b); }
  const biggest = (l) => l.sort((a, b) => b.e[1] - a.e[1])[0], A = biggest(cand.filter((b) => b.c[L] < all.c[L])), B = biggest(cand.filter((b) => b.c[L] >= all.c[L]));
  let k, rearL, mid, ground, a, wheels = false;
  if (A && B) { const rear = A.e[W] > B.e[W] ? A : B, front = rear === A ? B : A; k = WHEELBASE / Math.abs(A.c[L] - B.c[L]); a = Math.sign(rear.c[L] - front.c[L]); rearL = rear.c[L]; mid = (A.c[W] + B.c[W]) / 2; ground = Math.min(A.lo[1], B.lo[1]); wheels = true; }
  else {   // no clear wheels: go by overall length, and call the end with the wider top (bars, mirrors) the front
    k = 2.08 / len; mid = all.c[W]; ground = all.lo[1]; const wide = (hi) => Math.max(0, ...meshes.filter((m) => m.b.c[1] > all.c[1] && (m.b.c[L] > all.c[L]) === hi).map((m) => m.b.e[W])); a = wide(true) > wide(false) ? -1 : 1; rearL = all.c[L] + a * len * 0.33;
  }
  // z along the length, y up, x = y cross z, so nothing is ever mirrored
  const M = new THREE.Matrix4(), z = REAR_Z - a * k * rearL; if (L === 0) M.set(0, 0, -a * k, a * k * mid, 0, k, 0, -k * ground, a * k, 0, 0, z, 0, 0, 0, 1); else M.set(a * k, 0, 0, -a * k * mid, 0, k, 0, -k * ground, 0, 0, a * k, z, 0, 0, 0, 1);
  return { M, wheels };
}

/** Say what is wrong with a file before the parser trips over it. */
function check(bytes) {
  const d = new DataView(bytes); if (bytes.byteLength < 20) throw new Error(`file is only ${bytes.byteLength} bytes`);
  if (d.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb: it does not start with "glTF"'); if (d.getUint32(4, true) !== 2) throw new Error(`glTF version ${d.getUint32(4, true)}, needs 2`);
  if (d.getUint32(8, true) > bytes.byteLength) throw new Error(`file is cut short: ${bytes.byteLength} of ${d.getUint32(8, true)} bytes`);
}
export async function loadBike(bytes) {
  check(bytes);
  const gltf = await glbLoader().parseAsync(bytes.slice(0), ''); gltf.scene.updateMatrixWorld(true);
  const meshes = []; gltf.scene.traverse((o) => { if (!o.isMesh) return; const g = o.geometry.clone(); if (!g.attributes.normal) g.computeVertexNormals(); for (const k of ['position', 'normal']) { const a = g.attributes[k], f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } g.setAttribute(k, new THREE.BufferAttribute(f, 3)); } g.applyMatrix4(o.matrixWorld); meshes.push({ o, g, p: g.attributes.position.array, b: null }); });
  if (!meshes.length) throw new Error('no meshes in this file');
  for (const m of meshes) m.b = box3(m.p);
  const { M, wheels } = fit(meshes); let tris = 0;
  for (const m of meshes) { m.g.applyMatrix4(M); m.p = m.g.attributes.position.array; m.b = box3(m.p); m.ix = m.g.index ? m.g.index.array : Uint32Array.from({ length: m.p.length / 3 }, (_, i) => i); tris += m.ix.length / 3; }
  const name = (m) => m.o.material.name || '', known = wheels && meshes.some((m) => /^Vt_Liu\.016/.test(name(m))) && meshes.some((m) => /0039/.test(m.o.name));
  const all = box3(Float32Array.from(meshes.flatMap((m) => [...m.b.lo, ...m.b.hi])));
  console.log(`bike model: ${meshes.length} meshes, ${tris} triangles, ${known ? 'ninja h2 recognised' : 'unknown bike'}\n` + meshes.map((m, i) => `${String(i).padStart(3)}  ${m.o.name || '(no name)'}  |  material ${name(m) || '(none)'}  |  ${m.ix.length / 3} tris  |  ${m.b.e.map((v) => v.toFixed(2)).join(' x ')} m at ${m.b.c.map((v) => v.toFixed(2)).join(', ')}`).join('\n'));
  const out = known ? sortH2(meshes, tris) : plain(meshes, tris, wheels); out.count = meshes.length; out.size = all.e; return out;
}

function plain(meshes, tris, wheels) {
  const body = new THREE.Group(); for (const m of meshes) body.add(new THREE.Mesh(m.g, m.o.material));
  return { known: false, wheels, tris, groups: { body }, fork: null };
}

// Material of each original colour in the H2 file.
const BY = { '001': 'carbon', '002': 'titanium', '003': 'satin', '004': 'black', '005': 'rubber', '006': 'frame', '007': 'satin', '008': 'amber', '009': 'steel', '010': 'matte', '011': 'satin', '012': 'matte', '013': 'steel', '015': 'lens', '016': 'black', '017': 'black', '018': 'steel', '019': 'red', '020': 'satin', '021': 'chrome', '': 'steel' };

function sortH2(meshes, tris) {
  const bins = new Map(), put = (group, mat, m, ix) => { const k = group + '|' + mat; let b = bins.get(k); if (!b) bins.set(k, b = []); b.push([m, ix]); };
  const axle = (z) => { const w = meshes.filter((m) => m.b.e[1] > 0.5 && Math.abs(m.b.e[1] / m.b.e[2] - 1) < 0.14 && (m.b.c[2] < 0) === (z < 0) && m.b.lo[1] < 0.05).sort((a, b) => b.b.e[1] - a.b.e[1])[0]; return new THREE.Vector3(w.b.c[0], w.b.c[1], w.b.c[2]); };
  const F = axle(-1), B = axle(1), grips = {}, levers = {}; let glass = null, dash = {};
  for (const m of meshes) {
    const id = (/^Vt_Liu\.?(\d*)/.exec(m.o.material.name || '') || [, ''])[1], base = BY[id] || 'black', cluster = /0166rip/.test(m.o.name), { c, e } = m.b;
    if (Math.hypot(...e) < 0.05) continue;                                                              // two stray specks in the file
    const round = (o) => Math.hypot(c[1] - o.y, c[2] - o.z) < 0.03 && e[1] > 0.15; if (round(F)) { put('front', base, m, m.ix); continue; } if (round(B)) { put('rear', base, m, m.ix); continue; }
    if (/0039/.test(m.o.name)) { for (const ix of parts(m.p, m.ix)) { const b = box3(m.p, ix); if (ix.length === 6) dash.tft = b; else if (!dash.tach || b.e[0] < dash.tach.e[0]) dash.tach = b; } continue; }   // printed dials: replaced by live ones
    for (const ix of parts(m.p, m.ix)) {
      const b = box3(m.p, ix), [x, y, z] = b.c, ax = Math.abs(x), s = x < 0 ? 'L' : 'R', n = ix.length / 3; let mat = base, group = 'body';
      if (ax > 0.15 && y > 0.9 && z < -0.6 && !cluster && b.lo[1] > 0.88) continue;                       // road mirrors: the H2R wears wings here
      if (id === '015' && b.e[0] > 0.3 && y > 1) { glass = [m, ix]; continue; }
      if (id === '015' && z < -0.57 && z > -0.64 && y > 0.94) { if (n < 30) put('body', 'black', m, ix); continue; }   // clear covers over the dials
      if (id === '015' && z > 0.6) mat = 'red'; if (id === '019') mat = z < 0 ? 'alloy' : 'red';
      if (cluster) {
        if (z > -0.57 && y < 1.02) {
          group = 'steer';
          if (id === '016') {
            if (n === 1540 || (n > 300 && n < 340 && b.e[0] > 0.28)) mat = 'clamp';
            else if (b.e[0] > 0.17 && b.e[0] < 0.22 && ax > 0.25 && y > 0.85) { group = 'lever' + s; mat = 'satin'; (levers[s] ||= []).push([m, ix]); }
            else if (b.e[0] > 0.1 && ax > 0.26 && b.e[2] > 0.08) { group = 'grip' + s; mat = 'grip'; (grips[s] ||= []).push([m, ix]); }
            else if (ax > 0.33 && b.e[1] < 0.06) { group = 'grip' + s; mat = 'alloy'; }
            else if (ax > 0.09 && ax < 0.16 && y > 0.985 && z < -0.48) mat = 'black'; else if (ax < 0.03 && y < 0.95 && z > -0.46 && n > 1500) mat = 'alloy';
            else if (b.e[0] < 0.02 && b.e[2] < 0.02 && ax > 0.08 && ax < 0.13 && z > -0.47 && z < -0.43 && y > 0.95) mat = 'gold';
            else if (ax < 0.135 && ax > 0.08 && y > 0.94 && y < 0.97 && z > -0.47 && z < -0.44 && b.e[0] > 0.03) mat = 'green';
            else if (y > 0.955 && z > -0.43 && z < -0.38 && x < 0.08) { group = 'damper'; mat = 'damper'; }
            else if (b.e[0] < 0.02 && n < 140) mat = 'alloy';
          } else if (id === '002') { group = 'damper'; mat = 'damper'; } else if (id === '015') mat = 'fluid'; else if (id === '') mat = 'chrome';
          else if (id === '006') mat = b.e[0] > 0.04 ? 'satin' : b.e[0] < 0.015 ? 'gold' : 'alloy';
        } else if (z < -0.6 && ax < 0.05 && y > 0.94 && y < 0.985) mat = 'satin';
      } else if (b.hi[1] < 0.73 && z < -0.56 && ax < 0.17 && b.e[2] < 0.6) group = b.lo[1] > 0.5 && b.e[0] < 0.08 && ax > 0.07 ? 'steer' : 'fork';
      else if (id === '007' && z < -0.5) group = 'fork';
      if (group === 'fork' && mat === 'carbon' && b.e[2] < 0.25) mat = 'satin';                           // calipers, not fender
      put(group, mat, m, ix);
    }
  }
  const pivot = (o) => new THREE.Matrix4().compose(o, new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)).invert();
  const steer = new THREE.Matrix4().compose(STEM, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), RAKE), new THREE.Vector3(1, 1, 1)), toSteer = steer.clone().invert();
  const collect = (l, inv) => { let n = 0; for (const [, ix] of l) n += ix.length; const p = new Float32Array(n * 3), q = new Float32Array(n * 3); let k = 0; for (const [m, ix] of l) { const N = m.g.attributes.normal; for (let t = 0; t < ix.length; t += 3) {
        // The file winds many triangles against their own normals, which would light them from the inside. Turn those round.
        const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3, P = m.p, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        const n = N.array, d = (uy * vz - uz * vy) * (n[a] + n[b] + n[c]) + (uz * vx - ux * vz) * (n[a + 1] + n[b + 1] + n[c + 1]) + (ux * vy - uy * vx) * (n[a + 2] + n[b + 2] + n[c + 2]);
        for (const i of d < 0 ? [a, c, b] : [a, b, c]) { p[k] = P[i]; p[k + 1] = P[i + 1]; p[k + 2] = P[i + 2]; q[k] = n[i]; q[k + 1] = n[i + 1]; q[k + 2] = n[i + 2]; k += 3; }
      } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); boxUV(g); if (inv) g.applyMatrix4(inv); return g; };
  const groups = {}; const front = F.clone().applyMatrix4(toSteer), info = {};
  /** Long axis of a round bar, from the spread of its corners. */
  const axis = (l) => { const g = collect(l), p = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3(1, -0.6, 0.6), t = new THREE.Vector3(), a = new THREE.Vector3(); for (let i = 0; i < p.count; i++) c.add(t.fromBufferAttribute(p, i)); c.divideScalar(p.count); for (let r = 0; r < 12; r++) { a.set(0, 0, 0); for (let i = 0; i < p.count; i += 2) { t.fromBufferAttribute(p, i).sub(c); a.addScaledVector(t, t.dot(v)); } v.copy(a).normalize(); }
    let lo = 9, hi = -9; const rs = []; for (let i = 0; i < p.count; i++) { const x = t.fromBufferAttribute(p, i).sub(c).dot(v); lo = Math.min(lo, x); hi = Math.max(hi, x); rs.push(t.addScaledVector(v, -x).length()); } return { c, v, lo, hi, r: rs.sort((a, b) => a - b)[rs.length >> 1] }; };
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? -1 : 1, { c, v, lo, hi, r } = axis(grips[s]), mid = c.clone().addScaledVector(v, (lo + hi) / 2); if (v.x * sg < 0) v.negate(); info['grip' + s] = { c: c.clone().applyMatrix4(toSteer), v: v.clone().transformDirection(toSteer), mid: mid.applyMatrix4(toSteer), half: (hi - lo) / 2, r };
    const lb = levers[s].map(([m, ix]) => box3(m.p, ix)).reduce((a, b) => (b.e[0] > a.e[0] ? b : a)); info['lever' + s] = new THREE.Vector3(s === 'L' ? lb.hi[0] - 0.012 : lb.lo[0] + 0.012, lb.hi[1] - 0.012, lb.lo[2] + 0.02).applyMatrix4(toSteer);
  }
  for (const [k, l] of bins) {
    const [group, mat] = k.split('|'), inv = group === 'front' ? new THREE.Matrix4().makeTranslation(-front.x, -front.y, -front.z).multiply(toSteer) : group === 'rear' ? pivot(B) : /^(steer|fork|damper)$/.test(group) ? toSteer : /^(lever|grip)/.test(group) ? new THREE.Matrix4().makeTranslation(...(group.startsWith('lever') ? info[group] : info[group].c).clone().negate().toArray()).multiply(toSteer) : null;
    const g = collect(l, inv);
    if (mat === 'grip') { const { v } = info[group], p = g.attributes.position, uv = g.attributes.uv, a = new THREE.Vector3(0, 1, 0).addScaledVector(v, -v.y).normalize(), b = v.clone().cross(a), t = new THREE.Vector3(); for (let i = 0; i < p.count; i += 3) { let r0 = 0; for (let j = 0; j < 3; j++) { t.fromBufferAttribute(p, i + j); let r = Math.atan2(t.dot(b), t.dot(a)) / 6.2831853; if (j && r - r0 > 0.5) r -= 1; else if (j && r - r0 < -0.5) r += 1; if (!j) r0 = r; uv.setXY(i + j, t.dot(v) / 0.018, r * 7); } } }
    (groups[group] ||= new THREE.Group()).add(new THREE.Mesh(g, MAT[mat]));
  }
  const pane = glass ? paneCoords(collect([glass])) : null;
  return { known: true, wheels: true, tris, groups, front, rear: B, pane, dash, info };
}
