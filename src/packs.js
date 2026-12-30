// ---------------------------------------------------------------------------
// Three model packs for the road: passenger cars, pines, and the interstate's
// surfaces. Each is a .glb picked in the drawer or found in models/, read once,
// turned into a few instanced shapes, and drawn with the game's own light.
// Without a pack its drawn stand-in stays.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { glbLoader } from './bike-model.js';
import { canvas } from './textures.js';
import { TUNING as T } from './tuning.js';
import { DAYLIGHT } from './day.js';
import { GLASS, TAIL, HEAD, BLINK_L, BLINK_R, STOP, TEX, TYRE } from './vehicles.js';

const f = (x) => Number(x).toFixed(4);
async function read(bytes) {
  const d = new DataView(bytes); if (bytes.byteLength < 20 || d.getUint32(0, true) !== 0x46546c67) throw new Error('not a .glb file');
  const g = await glbLoader().parseAsync(bytes.slice(0), ''); g.scene?.updateMatrixWorld(true); const x = g.asset?.extras || {}, say = (v) => (typeof v === 'string' ? v.slice(0, 200) : ''); return { scene: g.scene, info: { title: say(x.title), author: say(x.author), license: say(x.license) }, parser: g.parser };
}
/** Every triangle of a mesh in world space, flat: [x y z, nx ny nz, u v] three times over. */
function soup(o) {
  const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, ix = g.index, n = ix ? ix.count : P.count, out = new Float32Array(n * 8), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld), flip = o.matrixWorld.determinant() < 0;
  for (let i = 0; i < n; i++) { const k = ix ? ix.getX(i) : i; v.fromBufferAttribute(P, k).applyMatrix4(o.matrixWorld); out.set([v.x, v.y, v.z], i * 8); if (N) v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); else v.set(0, 1, 0); out.set([v.x, v.y, v.z, U ? U.getX(k) : 0, U ? U.getY(k) : 0], i * 8 + 3); } void flip; return out;
}
const pixels = (img, w, h) => { const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); if (img) x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1] || 0; };

// --- cars --------------------------------------------------------------------------------
const SIZE = 1024;
/** What each body is on the road, by name, and how often you meet it. Anything else is a saloon. */
const ROLE = [[/compact/i, 0.13], [/hatch/i, 0.13], [/sedan/i, 0.19], [/wagon/i, 0.10], [/coupe/i, 0.05], [/sport/i, 0.04], [/suv/i, 0.15], [/off/i, 0.05], [/pick/i, 0.09], [/van/i, 0.12]];
/** Reads a car pack: one mesh per vehicle, wheels attached, nose toward -z, standing on 0. */
export async function readCars(bytes) {
  const { scene, info } = await read(bytes), parts = []; scene.traverse((o) => { if (!o.isMesh) return; const b = new THREE.Box3().setFromObject(o), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()); if (s.y > 0.03) parts.push({ o, b, s, c, name: `${o.parent?.name || ''} ${o.name} ${o.material.name}` }); });
  const isWheel = (p) => /whee[lk]|tyre|tire/i.test(p.name) || (p.s.y > 0.3 && p.s.y < 1.1 && Math.max(p.s.x, p.s.z) < 1.15 && Math.abs(p.s.y - Math.max(p.s.x, p.s.z)) < 0.35 && p.b.min.y < 0.1), wheels = parts.filter(isWheel), rest = parts.filter((p) => !isWheel(p));
  // a vehicle is every piece that hangs under one node and is as long as a car; loose pieces join the body they stand in
  const cars = []; for (const p of rest.sort((a, b) => b.s.length() - a.s.length())) { const home = cars.find((c) => c.node === p.o.parent) || cars.find((c) => Math.hypot(c.c.x - p.c.x, c.c.z - p.c.z) < 0.9); if (home) home.parts.push(p); else if (Math.max(p.s.x, p.s.z) > 1.9 && Math.max(p.s.x, p.s.z) < 9 && p.s.y > 0.8) cars.push({ node: p.o.parent, c: p.c, parts: [p], wheels: [] }); }
  for (const w of wheels) { let best = null, d = 4; for (const c of cars) { const q = Math.hypot(c.c.x - w.c.x, c.c.z - w.c.z); if (q < d) { d = q; best = c; } } best?.wheels.push(w); }
  for (const c of cars) { c.all = c.wheels; c.wheels = c.all.filter((w) => w.b.min.y < 0.09); } const good = cars.filter((c) => c.wheels.length === 4); if (!good.length) throw new Error('found no vehicle with four wheels in it');
  const layers = [], slot = new Map(), layer = (tex) => { const i = tex?.image; if (!i) return 0; if (!slot.has(i)) { slot.set(i, layers.length + 1); layers.push({ img: i, paint: null }); } return slot.get(i); }, kinds = []; let tris = 0;
  for (const car of good) {
    // which way it points: the long way between its wheels, then away from the red lamps
    let far = null; for (const a of car.wheels) for (const b of car.wheels) { const d = Math.hypot(a.c.x - b.c.x, a.c.z - b.c.z); if (!far || d > far[0]) far = [d, a, b]; } const A = far[1], rest1 = car.wheels.filter((w) => w !== A).sort((a, b) => Math.hypot(a.c.x - A.c.x, a.c.z - A.c.z) - Math.hypot(b.c.x - A.c.x, b.c.z - A.c.z)), L = rest1[1], ax = new THREE.Vector3(L.c.x - A.c.x, 0, L.c.z - A.c.z).normalize(), mid = car.wheels.reduce((v, w) => v.add(w.c), new THREE.Vector3()).multiplyScalar(0.25), floor = Math.min(...car.wheels.map((w) => w.b.min.y)); const base = Math.hypot(L.c.x - A.c.x, L.c.z - A.c.z), k = base > 1.6 && base < 4.4 ? 1 : 2.65 / base;
    let dir = 1; const turn = (v, i, w = 1) => { const x = v[i] - mid.x * w, z = v[i + 2] - mid.z * w; const back = (x * ax.x + z * ax.z) * dir, right = (-x * -ax.z + -z * ax.x) * -dir; v[i] = right * -1; v[i + 2] = back; };
    const S = []; for (const p of [...car.parts, ...car.all]) { const v = soup(p.o), m = p.o.material, wheel = car.all.includes(p), glass = !wheel && (m.transparent || /glass|window/i.test(m.name)), lamp = !wheel && !glass && /optic|light|lamp/i.test(p.name); S.push({ v, m, wheel, glass, lamp }); }
    // the lamps, told apart by the colour of the picture under them
    const seen = new Map(); for (const q of S) if (q.lamp && q.m.map?.image) { if (!seen.has(q.m.map.image)) seen.set(q.m.map.image, pixels(q.m.map.image, 256, 256)); const D = seen.get(q.m.map.image), n = q.v.length / 24; q.what = new Uint8Array(n); for (let t = 0; t < n; t++) { let r = 0, g = 0, b = 0; for (const [a, e, c] of [[0.34, 0.33, 0.33], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]) { const o = t * 24, u = q.v[o + 6] * a + q.v[o + 14] * e + q.v[o + 22] * c, w = q.v[o + 7] * a + q.v[o + 15] * e + q.v[o + 23] * c, i = ((Math.floor((w - Math.floor(w)) * 255.9) << 8) + Math.floor((u - Math.floor(u)) * 255.9)) * 4; r += D[i]; g += D[i + 1]; b += D[i + 2]; } q.what[t] = r > g * 2.6 && r > 60 ? TAIL : r > b * 2.4 && r > 90 ? BLINK_L : HEAD; } }
    let red = 0, nr = 0; for (const q of S) if (q.what) q.what.forEach((w, t) => { if (w === TAIL) { red += (q.v[t * 24] - mid.x) * ax.x + (q.v[t * 24 + 2] - mid.z) * ax.z; nr++; } }); if (nr && red < 0) dir = -1;
    const p = [], n = [], kind = [], pin = [], uv = [], box = new THREE.Box3(), at = new THREE.Vector3(); let roof = [];
    for (const q of S) for (let i = 0; i < q.v.length; i += 8) { turn(q.v, i); q.v[i] *= k; q.v[i + 1] = (q.v[i + 1] - floor) * k; q.v[i + 2] *= k; turn(q.v, i + 3, 0); if (!q.wheel) box.expandByPoint(at.set(q.v[i], q.v[i + 1], q.v[i + 2])); }
    const cz = (box.min.z + box.max.z) / 2, L1 = box.max.z - box.min.z, H1 = box.max.y; let wide = [];
    // every wheel's axle, so it can turn
    for (const q of S) if (q.wheel) { let y0 = 9, y1 = -9, z0 = 99, z1 = -99; for (let i = 0; i < q.v.length; i += 8) { y0 = Math.min(y0, q.v[i + 1]); y1 = Math.max(y1, q.v[i + 1]); z0 = Math.min(z0, q.v[i + 2]); z1 = Math.max(z1, q.v[i + 2]); } if (y0 < 0.1 && Math.abs(y1 - y0 - (z1 - z0)) < 0.06) q.hub = [(y0 + y1) / 2, (z0 + z1) / 2, (y1 - y0) / 2]; }
    // every lamp's middle, so it can be kept big enough to see from afar
    const lamps = []; for (const q of S) if (q.what) for (let t = 0; t < q.what.length; t++) { const o = t * 24; q.v[o + 2] -= 0; const x = (q.v[o] + q.v[o + 8] + q.v[o + 16]) / 3, y = (q.v[o + 1] + q.v[o + 9] + q.v[o + 17]) / 3, z = (q.v[o + 2] + q.v[o + 10] + q.v[o + 18]) / 3 - cz; let w = q.what[t]; if (w === BLINK_L && x > 0) w = BLINK_R; if (w === TAIL && Math.abs(x) < 0.26) w = STOP; if (w === HEAD && z > 0) w = -1; const e = [q.v[o + 8] - q.v[o], q.v[o + 9] - q.v[o + 1], q.v[o + 10] - q.v[o + 2]], g = [q.v[o + 16] - q.v[o], q.v[o + 17] - q.v[o + 1], q.v[o + 18] - q.v[o + 2]], area = Math.hypot(e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]) / 2; const key = `${w}${x > 0}${z > 0}`; let l = lamps.find((a) => a.key === key); if (!l) lamps.push(l = { key, w, x: 0, y: 0, z: 0, a: 0 }); l.x += x * area; l.y += y * area; l.z += z * area; l.a += area; q.of ||= []; q.of[t] = l; }
    for (const q of S) { const L = q.wheel || !q.glass ? layer(q.m.map) : 0, c = q.m.color; for (let i = 0; i < q.v.length; i += 8) { const v = q.v, l = q.of?.[Math.floor(i / 24)]; p.push(v[i], v[i + 1], v[i + 2] - cz); n.push(v[i + 3], v[i + 4], v[i + 5]); uv.push(v[i + 6], v[i + 7], L); kind.push(q.glass ? GLASS : l && l.w > 0 ? l.w : q.wheel ? TYRE : L ? TEX : c.r + c.g + c.b > 1 ? TEX : TYRE); if (l && l.w > 0 && l.w !== STOP) pin.push(l.x / l.a, l.y / l.a, l.z / l.a, 1); else if (q.hub) pin.push(q.hub[0], q.hub[1] - cz, q.hub[2], 2); else pin.push(0, 0, 0, 0); if (!q.wheel && !q.glass && !l && v[i + 1] > 0.35 && v[i + 1] < 0.8) wide.push(Math.abs(v[i])); if (!q.wheel && !q.glass && !l && v[i + 1] > H1 * 0.45 && v[i + 4] > 0.8 && L) roof.push([L, v[i + 6], v[i + 7]]); } }
    // the paint is whatever covers the roof and the bonnet
    if (roof.length) { const Lr = roof[0][0], D = layers[Lr - 1]; D.data ||= pixels(D.img, SIZE, SIZE); const c = [0, 1, 2].map((q) => median(roof.filter((r) => r[0] === Lr).map((r) => D.data[(Math.floor((r[2] - Math.floor(r[2])) * (SIZE - 0.1)) * SIZE + Math.floor((r[1] - Math.floor(r[1])) * (SIZE - 0.1))) * 4 + q]))); D.paint = c; }
    wide.sort((a, b) => a - b); const W = (wide[Math.floor(wide.length * 0.97)] || 0.9) * 2, tail = lamps.find((l) => l.w === TAIL), name = car.parts[0].name.trim().split(/\s+/)[0].replace(/_.*/, ''), role = ROLE.find(([r]) => r.test(car.parts[0].name)); const near = shape(p, n, kind, pin, uv); tris += p.length / 9;
    kinds.push({ id: name.toLowerCase(), L: L1, W: Math.min(2.05, Math.max(1.5, W)), H: H1, lamp: [tail ? Math.abs(tail.x / tail.a) : 0.65, tail ? tail.y / tail.a : 0.8], share: role ? role[1] : 0.1, pack: true, near, far: coarse(p, n, kind, pin, uv, 0.075) });
  }
  const sum = kinds.reduce((a, q) => a + q.share, 0); for (const q of kinds) q.share /= sum;
  // all pictures go into one stack, so a car is one call. Paint is kept as shade alone (alpha 1) and coloured per car.
  const N = layers.length + 1, data = new Uint8Array(SIZE * SIZE * 4 * N); data.fill(255, 0, SIZE * SIZE * 4); for (let i = 3; i < SIZE * SIZE * 4; i += 4) data[i] = 0;
  layers.forEach((l, i) => { const d = l.data || pixels(l.img, SIZE, SIZE), o = (i + 1) * SIZE * SIZE * 4, c = l.paint; if (c) { const top = Math.max(...c, 1), low = Math.min(...c), sat = (top - low) / top, hot = c.indexOf(Math.max(...c)); for (let j = 0; j < d.length; j += 4) { const m = Math.max(d[j], d[j + 1], d[j + 2]), w = Math.min(d[j], d[j + 1], d[j + 2]); let a; if (sat > 0.3) { const s = m ? (m - w) / m : 0, same = Math.abs(d[j] / (m || 1) - c[0] / top) + Math.abs(d[j + 1] / (m || 1) - c[1] / top) + Math.abs(d[j + 2] / (m || 1) - c[2] / top); a = m > 14 && d[j + hot] === m ? Math.min(1, Math.max(0, (s / sat - 0.55) * 4)) * Math.min(1, Math.max(0, (0.9 - same) * 3)) : 0; } else a = m > top * 0.62 && m < top * 1.7 ? 1 : 0; const sh = Math.min(255, m / top * 235); for (let q = 0; q < 3; q++) data[o + j + q] = d[j + q] * (1 - a) + sh * a; data[o + j + 3] = a * 255; } } else for (let j = 0; j < d.length; j += 4) { data[o + j] = d[j]; data[o + j + 1] = d[j + 1]; data[o + j + 2] = d[j + 2]; data[o + j + 3] = 0; } });
  const skin = new THREE.DataArrayTexture(data, SIZE, SIZE, N); skin.wrapS = skin.wrapT = THREE.RepeatWrapping; skin.minFilter = THREE.LinearMipmapLinearFilter; skin.magFilter = THREE.LinearFilter; skin.generateMipmaps = true; skin.anisotropy = 4; skin.needsUpdate = true; skin.onUpdate = () => { skin.image.data = null; skin.onUpdate = null; };
  scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const t of ['map', 'metalnessMap', 'roughnessMap', 'normalMap', 'aoMap']) o.material[t]?.dispose(); } }); return { kinds, skin, info: { ...info, count: kinds.length, tris, names: kinds.map((q) => q.id) } };
}
function shape(p, n, kind, pin, uv) {
  // weld equal corners again: fewer to compute
  const key = new Map(), P = [], N = [], K = [], Q = [], U = [], ix = []; for (let i = 0; i < kind.length; i++) { const a = `${Math.round(p[i * 3] * 2e3)},${Math.round(p[i * 3 + 1] * 2e3)},${Math.round(p[i * 3 + 2] * 2e3)},${Math.round(n[i * 3] * 30)},${Math.round(n[i * 3 + 1] * 30)},${Math.round(n[i * 3 + 2] * 30)},${Math.round(uv[i * 3] * 4e3)},${Math.round(uv[i * 3 + 1] * 4e3)},${uv[i * 3 + 2]},${kind[i]}`; let j = key.get(a); if (j === undefined) { j = K.length; key.set(a, j); for (let q = 0; q < 3; q++) { P.push(p[i * 3 + q]); N.push(n[i * 3 + q]); U.push(uv[i * 3 + q]); } K.push(kind[i]); for (let q = 0; q < 4; q++) Q.push(pin[i * 4 + q]); } ix.push(j); }
  const g = new THREE.BufferGeometry(), F = (a, s) => new THREE.Float32BufferAttribute(a, s); g.setAttribute('position', F(P, 3)); g.setAttribute('normal', F(N, 3)); g.setAttribute('aKind', F(K, 1)); g.setAttribute('aPin', F(Q, 4)); g.setAttribute('aUv', F(U, 3)); g.setIndex(ix); return g;
}
/** The same car for far away: corners that share a few centimetres become one, and what has no area left is dropped. */
function coarse(p, n, kind, pin, uv, q) {
  const cell = new Map(), id = [], M = kind.length; for (let i = 0; i < M; i++) { const lamp = pin[i * 4 + 3] === 1, g = lamp ? q * 0.6 : q, k = `${Math.round(p[i * 3] / g)},${Math.round(p[i * 3 + 1] / g)},${Math.round(p[i * 3 + 2] / g)},${lamp}`; let c = cell.get(k); if (!c) cell.set(k, c = { x: 0, y: 0, z: 0, n: 0, id: cell.size }); c.x += p[i * 3]; c.y += p[i * 3 + 1]; c.z += p[i * 3 + 2]; c.n++; id.push(c); }
  const P = [], N = [], K = [], Q = [], U = []; for (let i = 0; i < M; i += 3) { if (id[i] === id[i + 1] || id[i + 1] === id[i + 2] || id[i] === id[i + 2]) continue; for (let j = i; j < i + 3; j++) { const c = id[j]; P.push(c.x / c.n, c.y / c.n, c.z / c.n); N.push(n[j * 3], n[j * 3 + 1], n[j * 3 + 2]); K.push(kind[j]); U.push(uv[j * 3], uv[j * 3 + 1], uv[j * 3 + 2]); for (let k = 0; k < 4; k++) Q.push(pin[j * 4 + 3] === 2 ? 0 : pin[j * 4 + k]); } }
  return shape(P, N, K, Q, U);
}

// --- pines -------------------------------------------------------------------------------
const PINE_VS = /* glsl */`
  attribute vec4 iPos, iAt; attribute float iHead, iLeaf; uniform float uTimeV, uSway; varying vec2 vUv; varying vec3 vW, vN, vR; varying vec2 vTan; varying float vLeaf, vRnd, vY, vOut;
  void main() {
    float a = iAt.w * 6.2832, c = cos(a), s = sin(a), k = iPos.w; vec3 p = position * k; p.xz = vec2(c * p.x - s * p.z, s * p.x + c * p.z); vN = vec3(c * normal.x - s * normal.z, normal.y, s * normal.x + c * normal.z); vec3 w = (modelMatrix * vec4(iPos.xyz, 1.)).xyz;
    // wind: the whole tree leans and comes back, twigs shiver on top of it
    float y = position.y / 16., r = length(position.xz), t = uTimeV, g = .55 + .45 * sin(t * .43 + w.x * .02 + w.z * .013); p.x += uSway * (sin(t * 1.15 + iAt.w * 40.) * .16 * y * y * g + iLeaf * r * .016 * sin(t * 3.1 + position.y * 1.7 + iAt.w * 60.)) ; p.z += uSway * (cos(t * .93 + iAt.w * 25.) * .12 * y * y * g + iLeaf * r * .013 * sin(t * 3.7 + position.x * 2.1)); p.y += uSway * iLeaf * r * .020 * sin(t * 2.6 + r * 1.3 + iAt.w * 30.);
    vW = w + p; vUv = uv; vLeaf = iLeaf; vRnd = iAt.w; vY = position.y / 16.; vOut = r; float ch = cos(iHead), sh = sin(iHead); vTan = normalize((modelMatrix * vec4(sh, 0., -ch, 0.)).xz); vR = vec3(iAt.x + dot(p.xz, vTan), iAt.y + dot(p.xz, vec2(-vTan.y, vTan.x)), iAt.z + p.y); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
  }`;
const PINE_FS = /* glsl */`precision highp float; varying vec2 vUv; varying vec3 vW, vN, vR; varying vec2 vTan; varying float vLeaf, vRnd, vY, vOut; uniform sampler2D uBark, uTwig, uBarkN; ${DAYLIGHT}
  void main() {
    vec3 e = normalize(vW - cameraPosition), n = normalize(vN), alb; float a = 1.; if (vLeaf > .5) { vec4 t = texture2D(uTwig, vUv, -.5); vec2 fw = fwidth(vUv) * 1024.; float lod = log2(max(1., max(fw.x, fw.y))); a = t.a * (1. + lod * .22); a = (a - .42) / max(fwidth(a), .03) + .5; if (a < .04) discard; alb = pow(t.rgb, vec3(2.2)); } else { alb = pow(texture2D(uBark, vUv).rgb, vec3(2.2)); vec3 b = texture2D(uBarkN, vUv).xyz * 2. - 1.; n = normalize(n + vec3(b.x, 0., b.y) * .7); }
    if (dot(n, e) > 0.) n = -n; if (vLeaf > .5) n = normalize(n * .55 + vec3(0., .45, 0.) + normalize(vec3(vW.x, 0., vW.z) - vec3(vW.x, 0., vW.z) + vec3(vN.x, 0., vN.z) + 1e-4) * .3); vec3 L = uSunD; float sun = 1. - uRain * .9, crown = smoothstep(.18, .75, vY), inner = mix(.42, 1., smoothstep(.2, 2.4, vOut)); sun *= mix(sunlight(vR.x, vR.y, vR.z, vTan, .3, 0.), 1., .35 + .3 * crown);
    alb *= vLeaf > .5 ? mix(vec3(.74, .92, .80), vec3(1.02, .98, .72), vRnd) * mix(.66, .50, step(1.01, uWood)) : vec3(1.15, 1.05, .95); alb = mix(alb, vec3(dot(alb, vec3(.3, .6, .1))) * vec3(1.04, 1., .9), .5 * uDay.y); float through = vLeaf * pow(max(0., dot(e, L)), 3.) * .42; vec3 lit = uSunC * sun * (max(0., dot(n, L)) * .62 + through * vec3(.95, 1., .55)) * mix(1., inner, vLeaf) + skyFill(n.y * .5 + .3) * inner * mix(.55, 1., vY) + lampLight(vR, n.xzy) * .8 + vec3(1., .97, .92) * dayBeam(vW) * .7; vec3 col = alb * lit; gl_FragColor = vec4(dayAir(col, length(vW - cameraPosition), e), clamp(a, 0., 1.));
  }`;
/** Reads a pine pack that has its own levels of detail. */
export async function readPines(bytes, dayU, renderer) {
  const { scene, info } = await read(bytes), found = new Map(); let bark = null, twig = null; scene.traverse((o) => { if (!o.isMesh) return; let q = o, m = null; while (q && !(m = /^(.*?)_?LOD_?(\d)/i.exec(q.name || '')) ) q = q.parent; if (!m || /billboard|checker|ref_/i.test(`${m[1]} ${o.material.name}`) || +m[2] > 2) return; const leaf = o.material.transparent || o.material.alphaTest > 0 || /cluster|leaf|needle|branch/i.test(o.material.name); if (leaf) twig ||= o.material; else bark ||= o.material; let t = found.get(m[1]); if (!t) found.set(m[1], t = { name: m[1], lod: [[], [], []] }); t.lod[+m[2]].push({ o, leaf }); });
  const trees = [...found.values()].filter((t) => t.lod[0].length); if (!trees.length || !twig) throw new Error('found no trees with LOD0, LOD1 and LOD2 in it'); let tris = 0;
  for (const t of trees) t.geo = t.lod.map((l, i) => { if (!l.length) l = t.lod[i - 1]; const all = l.map(({ o, leaf }) => ({ v: soup(o), leaf })), box = new THREE.Box3(), at = new THREE.Vector3(); for (const { v } of all) for (let k = 0; k < v.length; k += 8) box.expandByPoint(at.set(v[k], v[k + 1], v[k + 2])); 
    // stand it on its trunk: the middle of the lowest bark
    let bx = 0, bz = 0, bn = 0; for (const { v, leaf } of all) if (!leaf) for (let k = 0; k < v.length; k += 8) if (v[k + 1] < box.min.y + 1.2) { bx += v[k]; bz += v[k + 2]; bn++; } bx /= bn || 1; bz /= bn || 1; const y0 = box.min.y; t.h = Math.max(t.h || 0, box.max.y - y0); const P = [], N = [], U = [], F = [], key = new Map(), ix = [];
    for (const { v, leaf } of all) for (let k = 0; k < v.length; k += 8) { const s = `${v[k].toFixed(3)},${v[k + 1].toFixed(3)},${v[k + 2].toFixed(3)},${v[k + 6].toFixed(4)},${v[k + 7].toFixed(4)},${leaf}`; let j = key.get(s); if (j === undefined) { j = F.length; key.set(s, j); P.push(v[k] - bx, v[k + 1] - y0, v[k + 2] - bz); N.push(v[k + 3], v[k + 4], v[k + 5]); U.push(v[k + 6], v[k + 7]); F.push(leaf ? 1 : 0); } ix.push(j); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('iLeaf', new THREE.Float32BufferAttribute(F, 1)); g.setIndex(ix); tris += ix.length / 3; return g; });
  // six are used: three of the usual size, a tall one, two small ones
  const by = [...trees].sort((a, b) => a.h - b.h), pick = (re, n) => trees.filter((t) => re.test(t.name)).slice(0, n), mids = pick(/big/i, 3), tall = pick(/large/i, 1), low = pick(/medium/i, 2), six = mids.length === 3 && tall.length && low.length === 2 ? [...mids, ...tall, ...low] : [0.5, 0.65, 0.8, 1, 0.2, 0.35].map((q) => by[Math.round(q * (by.length - 1))]);
  scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); for (const m of [bark, twig]) for (const t of [m?.map, m?.normalMap]) if (t) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; } return { pines: new Pines(six, bark, twig, dayU, renderer), info: { ...info, count: trees.length, tris } };
}
export class Pines {
  constructor(six, bark, twig, dayU, renderer) {
    this.renderer = renderer; const flat = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); flat.needsUpdate = true; this.group = new THREE.Group(); this.h = six.map((t) => t.h); this.mat = new THREE.ShaderMaterial({ vertexShader: PINE_VS, fragmentShader: PINE_FS, side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { ...dayU, uBark: { value: bark?.map || twig.map }, uBarkN: { value: bark?.normalMap || flat }, uTwig: { value: twig.map }, uSway: { value: 1 } } }); const N = 260;
    this.sets = six.map((t) => t.geo.map((g0, l) => { const g = new THREE.InstancedBufferGeometry(); g.index = g0.index; for (const k of ['position', 'normal', 'uv', 'iLeaf']) g.setAttribute(k, g0.attributes[k]); const a = [['iPos', 4], ['iAt', 4], ['iHead', 1]].map(([k, w]) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(N * w), w).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; }), m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.name = `pine-lod${l}`; this.group.add(m); return { g, a, m, n: 0, N }; }));
  }
  /** Puts each tree of the stand into the level its distance asks for. cx, cz: the eye. */
  update(stand, cx, cz, look, LOD) {
    for (const t of this.sets) for (const s of t) s.n = 0; const fl = Math.hypot(look.x, look.z) || 1, fx = look.x / fl, fz = look.z / fl;
    for (const t of stand) { const dx = t[0] - cx, dz = t[2] - cz, d = Math.hypot(dx, dz); if (d > LOD[2] || dx * fx + dz * fz < -12) continue; const k = t[4], s = this.sets[k][d < LOD[0] ? 0 : d < LOD[1] ? 1 : 2]; if (s.n >= s.N) continue; const [p, a, h] = s.a, i = s.n++; p.array[i * 4] = t[0]; p.array[i * 4 + 1] = t[1]; p.array[i * 4 + 2] = t[2]; p.array[i * 4 + 3] = t[3] / this.h[k]; a.array[i * 4] = t[5]; a.array[i * 4 + 1] = t[6]; a.array[i * 4 + 2] = t[7]; a.array[i * 4 + 3] = t[8]; h.array[i] = t[9]; }
    this.mat.uniforms.uSway.value = T.treeSway; let tr = 0; for (const t of this.sets) for (const s of t) { s.g.instanceCount = s.n; s.m.visible = s.n > 0; tr += s.n * s.g.index.count / 3; if (s.n) for (const b of s.a) { b.clearUpdateRanges(); b.addUpdateRange(0, s.n * b.itemSize); b.needsUpdate = true; } } this.tris = tr;
  }
  /** Draws each pine into the sheet of far-off cards, so the last step out is the same tree. */
  paint(sheet, cells) {
    const S = cells.size, W = sheet.image.width, D = sheet.image.data; sheet.userData.plain ||= D.slice();
    const rt = new THREE.WebGLRenderTarget(S, S, { samples: 4 }), cam = new THREE.OrthographicCamera(-0.5, 0.5, 1, 0, -50, 50), scene = new THREE.Scene(), px = new Uint8Array(S * S * 4), r = this.renderer, was = r.getRenderTarget(), wc = r.getClearColor(new THREE.Color()), wa = r.getClearAlpha(), m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uBark: this.mat.uniforms.uBark, uTwig: this.mat.uniforms.uTwig, k: { value: 1 } }, vertexShader: 'attribute float iLeaf; varying vec2 vUv; varying vec3 vN; varying float vLeaf, vD; uniform float k; void main() { vUv = uv; vN = normal; vLeaf = iLeaf; vD = position.z * k; gl_Position = projectionMatrix * viewMatrix * vec4(position * k, 1.); }', fragmentShader: 'varying vec2 vUv; varying vec3 vN; varying float vLeaf, vD; uniform sampler2D uBark, uTwig; void main() { vec4 t = vLeaf > .5 ? texture2D(uTwig, vUv, -1.) : vec4(texture2D(uBark, vUv).rgb, 1.); if (t.a < .4) discard; float s = vLeaf > .5 ? .66 + .34 * smoothstep(-.18, .18, vD) + .10 * abs(vN.y) : .85; gl_FragColor = vec4(t.rgb * s, 1.); }' });
    for (let c = 0; c < cells.pines; c++) {
      const g = this.sets[c][0].g, q = new THREE.BufferGeometry(); q.index = g.index; for (const k of ['position', 'normal', 'uv', 'iLeaf']) q.setAttribute(k, g.attributes[k]); m.uniforms.k.value = 0.985 / this.h[c]; const o = new THREE.Mesh(q, m); o.frustumCulled = false; scene.clear(); scene.add(o); r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam); r.readRenderTargetPixels(rt, 0, 0, S, S, px);
      // colour bleeds outward from the needles so no dark rim shows when it shrinks
      let R = 0, G = 0, B = 0, n = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) { R += px[i]; G += px[i + 1]; B += px[i + 2]; n++; } R /= n || 1; G /= n || 1; B /= n || 1; const ox = c % cells.cols * S, oy = Math.floor(c / cells.cols) * S; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const a = (j * S + i) * 4, t = px[a + 3] / 255, e = ((oy + S - 1 - j) * W + ox + i) * 4; D[e] = px[a] + R * (1 - t); D[e + 1] = px[a + 1] + G * (1 - t); D[e + 2] = px[a + 2] + B * (1 - t); D[e + 3] = px[a + 3]; }
    }
    r.setRenderTarget(was); r.setClearColor(wc, wa); rt.dispose(); m.dispose(); sheet.needsUpdate = true;
  }
  /** The painted pines again. */
  static unpaint(sheet) { if (sheet.userData.plain) { sheet.image.data.set(sheet.userData.plain); sheet.needsUpdate = true; } }
  dispose() { for (const t of this.sets) for (const s of t) s.g.dispose(); this.mat.dispose(); }
}

// --- surfaces ----------------------------------------------------------------------------
/** Reads a pack of pictures, by the names they carry. */
export async function readGround(bytes, aniso) {
  const { parser, info } = await read(bytes), J = parser.json, set = {}; let n = 0; await Promise.all((J.textures || []).map(async (t, i) => { const name = J.images[t.source]?.name; if (!name) return; const q = (await parser.getDependency('texture', i)); q.colorSpace = THREE.NoColorSpace; q.wrapS = q.wrapT = THREE.RepeatWrapping; q.anisotropy = aniso; q.flipY = false; q.needsUpdate = true; set[name] = q; n++; }));
  if (!set.asphalt || !set.grass) throw new Error('expected pictures named asphalt and grass in it'); return { set, info: { ...info, count: n, size: Math.max(...Object.values(set).map((t) => t.image.width)) } };
}
