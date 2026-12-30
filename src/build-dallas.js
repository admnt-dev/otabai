// ---------------------------------------------------------------------------
// The solid things along the interstate, 200 m at a time: road, land, barriers,
// overpasses, flyovers, high masts and signs.
// Every point is given as metres along the road, across it and above it.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import * as R from './road.js';
import * as N from './interstate.js';

const E = R.OPEN; export const CHUNK = 200; const STEP = 5, M = N.MEDIAN;
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wave = (s, n, p) => Math.sin(N.wrap(s) / E.len * 6.28318 * n + p);            // n whole waves round the loop, so the land joins up
/** Height of the land beside the road: a shallow ditch, then prairie that is nearly flat, banked up to meet a bridge. */
export function land(s, d) {
  const e = N.beyond(d); if (e < 0) return 0; const a = e + 8.95, side = d > M ? 1 : 0, g = side * 1.7, far = smooth(a, 14, 90), out = smooth(a, 60, 240);
  let h = -0.05 - 0.50 * smooth(a, 9.2, 13.4) * (1 - 0.8 * smooth(a, 14.6, 21)) + (wave(s, 31, g) * 0.30 + wave(s, 53, g * 2 + 1) * 0.18) * smooth(a, 14, 34) + far * (1.1 * wave(s, 17, g + 2) + 0.6 * Math.sin(a * 0.055 + wave(s, 23, g) * 2)) + out * (2.4 + 2.2 * wave(s, 11, g * 3));
  for (const k of N.DECKS) { const x = Math.abs(N.wrap(s - k.s + E.len / 2) - E.len / 2) - k.half; if (x < 26) h = Math.max(h, N.OVER * smooth(e, 1.6, 10.5) * (1 - smooth(x, 1, 26))); }
  return h;
}

/** Positions in the chunk's own frame: its first metre at zero, heading -z. */
export function frame(ci, E = R.OPEN) { const o = R.poseOn(E, ci * CHUNK), c = Math.cos(o.h), n = Math.sin(o.h), p = {}; return (s, d, h) => { const end = Math.min(E.len, Math.max(0, s)); R.poseOn(E, end, p); const x = p.x + Math.cos(p.h) * d - o.x, z = p.z + Math.sin(p.h) * d - o.z; return [x * c + z * n, p.y - o.y + h, -x * n + z * c, p.h - o.h]; }; }
export class Skin {
  constructor(ci, e) { this.at = frame(ci, e); this.s0 = ci * CHUNK; this.p = []; this.n = []; this.r = []; this.t = []; this.c = []; this.k = []; this.ix = []; this.base = 0; }
  v(s, d, h, n, col, kind = 0) { const q = this.at(s, d, h); this.p.push(q[0], q[1], q[2]); this.n.push(...n); this.r.push(s, d, h); this.t.push(q[3], this.base); this.c.push(...col); this.k.push(kind); return this.k.length - 1; }
  quad(a, b, c, d, n, col, kind) { const q = [a, b, c, d].map((p) => this.v(p[0], p[1], p[2], n, col, kind)); this.ix.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  /** A line across the road, pulled along it. line(s) gives [d, h, normal] points, or null for a gap. */
  sweep(line, col, kind, step = STEP) { const rows = []; for (let s = this.s0; s <= this.s0 + CHUNK + 1e-6; s += step) { const l = line(s); rows.push(l && l.map(([d, h, n]) => this.v(s, d, h, n, col, kind))); } for (let i = 0; i < rows.length - 1; i++) if (rows[i] && rows[i + 1]) for (let j = 0; j < rows[i].length - 1; j++) this.ix.push(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i][j], rows[i + 1][j + 1], rows[i + 1][j]); }
  /** An upright box at (s, d), l along the road and w across. */
  box(s, d, h0, h1, l, w, col, kind) { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; this.quad(...[[a, h0], [b, h0], [b, h1], [a, h1]].map(([e, h]) => [s + e[0] * l / 2, d + e[1] * w / 2, h]), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0], col, kind); } for (const [h, z] of [[h1, 1], [h0, -1]]) this.quad(...c.map((e) => [s + e[0] * l / 2, d + e[1] * w / 2, h]), [0, 0, z], col, kind); }
  /** A square bar from a to b, w thick. */
  bar(a, b, w, col, kind, t = w) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...u) || 1; for (let i = 0; i < 3; i++) u[i] /= l; const ref = Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], x = [u[1] * ref[2] - u[2] * ref[1], u[2] * ref[0] - u[0] * ref[2], u[0] * ref[1] - u[1] * ref[0]], m = Math.hypot(...x); for (let i = 0; i < 3; i++) x[i] /= m; const y = [u[1] * x[2] - u[2] * x[1], u[2] * x[0] - u[0] * x[2], u[0] * x[1] - u[1] * x[0]], P = (o, i, j) => o.map((v, k) => v + x[k] * i * w / 2 + y[k] * j * t / 2); for (const [i, j, i2, j2, n] of [[-1, -1, 1, -1, y.map((v) => -v)], [1, -1, 1, 1, x], [1, 1, -1, 1, y], [-1, 1, -1, -1, x.map((v) => -v)]]) this.quad(P(a, i, j), P(a, i2, j2), P(b, i2, j2), P(b, i, j), n, col, kind); }
  drum(s, d, h0, h1, r, col, kind, n = 9, top = r) { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, m = (a + b) / 2; this.quad([s + Math.cos(a) * r, d + Math.sin(a) * r, h0], [s + Math.cos(b) * r, d + Math.sin(b) * r, h0], [s + Math.cos(b) * top, d + Math.sin(b) * top, h1], [s + Math.cos(a) * top, d + Math.sin(a) * top, h1], [Math.cos(m), Math.sin(m), 0.1], col, kind); } }
  done() { const g = new THREE.BufferGeometry(), a = (k, v, w) => g.setAttribute(k, new THREE.Float32BufferAttribute(v, w)); a('position', this.p, 3); a('normal', this.n, 3); a('aR', this.r, 3); a('aT', this.t, 2); a('aCol', this.c, 3); a('aKind', this.k, 1); g.setIndex(this.ix); return g; }
}

/** Kinds understood by the shader of the solid things. */
export const K = { PLAIN: 0, STEEL: 1, REFLECT: 2, CONCRETE: 4, PIER: 5, LENS: 8, JERSEY: 10 };
const UP = [0, 0, 1], CON = [0.40, 0.37, 0.315], WALL = [0.47, 0.415, 0.325], GALV = [0.56, 0.575, 0.59], POST = [0.42, 0.43, 0.44], FARM = 2 * M;
const inside = (ci, list, s = (x) => x.s) => list.filter((x) => s(x) >= ci * CHUNK && s(x) < (ci + 1) * CHUNK);
/** d on this side of the median, and the same place on the other side. */
const both = (d) => [d, FARM - d];

export function roadChunk(ci) { const k = new Skin(ci), D = [N.FAR, -27, -23.2, -19.5, -15.7, -12, M, -7.5, -3.8, 0, 3.8, 7.5, N.EDGE]; k.sweep(() => D.map((d) => [d, 0, UP]), [1, 1, 1], 0); return k.done(); }
const ACROSS = [0, 0.5, 1.62, 1.72, 2.6, 4.2, 6.2, 8.6, 14, 21, 31, 45, 63, 87, 121, 166, 231, 321];
export function landChunk(ci) { const k = new Skin(ci), slope = (s, d) => { const a = (land(s, d + 0.5) - land(s, d - 0.5)), b = (land(s + 1, d) - land(s - 1, d)) / 2, l = Math.hypot(a, b, 1); return [-b / l, -a / l, 1 / l]; }; for (const g of [0, 1]) k.sweep((s) => ACROSS.map((a) => { const d = g ? N.EDGE + a : N.FAR - a; return [d, a ? land(s, d) : 0, slope(s, d)]; }), [1, 1, 1], 0, 10); return k.done(); }

const W = [[0.030, 0.485], [0.012, 0.515], [0.012, 0.545], [0.082, 0.585], [0.082, 0.622], [0.014, 0.655], [0.014, 0.675], [0.082, 0.708], [0.082, 0.745], [0.012, 0.785], [0.012, 0.812], [0.030, 0.838]];
const JERSEY = [[0.30, 0], [0.30, 0.075], [0.175, 0.33], [0.10, 1.02], [0.08, 1.07]];      // half the barrier's section: foot, kick, slope, wall
export function steelChunk(ci) {
  const k = new Skin(ci), s0 = ci * CHUNK, s1 = s0 + CHUNK, every = (step, from, fn) => { for (let s = Math.ceil((s0 - from) / step) * step + from; s < s1; s += step) fn(s); };
  // the median: a concrete barrier, cast in place
  for (const g of [-1, 1]) for (let j = 0; j < JERSEY.length - 1; j++) { const [x0, h0] = JERSEY[j], [x1, h1] = JERSEY[j + 1], l = Math.hypot(x1 - x0, h1 - h0); k.sweep(() => [[M + g * x0, h0, [0, g * (h1 - h0) / l, (x0 - x1) / l]], [M + g * x1, h1, [0, g * (h1 - h0) / l, (x0 - x1) / l]]], WALL, K.JERSEY, 10); }
  k.sweep(() => [[M - 0.08, 1.07, UP], [M + 0.08, 1.07, UP]], WALL, K.JERSEY, 10); every(16, 6, (s) => { for (const g of [-1, 1]) k.box(s, M + g * 0.05, 1.07, 1.17, 0.025, 0.10, g > 0 ? [1, 0.62, 0.08] : [1, 0.62, 0.08], K.REFLECT); });
  // guardrails: facets, so each fold of the steel catches the sun on its own
  for (const g of [-1, 1]) { const at = (x) => (g > 0 ? N.RAIL + x : FARM - N.RAIL - x);
    for (let j = 0; j < W.length - 1; j++) { const [x0, h0] = W[j], [x1, h1] = W[j + 1], l = Math.hypot(x1 - x0, h1 - h0), n = [0, -g * (h1 - h0) / l, (x0 - x1) / l * -1]; k.sweep(() => [[at(-x0), h0, n], [at(-x1), h1, n]], GALV, K.STEEL, 10); }
    every(4, 2, (s) => { k.box(s, at(0.13), -0.3, 0.80, 0.055, 0.12, POST, K.STEEL); if (g > 0) k.box(s, at(0.035), 0.55, 0.78, 0.10, 0.07, POST, K.STEEL); });
    every(50, 25, (s) => { k.box(s, at(0.9), -0.2, 1.1, 0.03, 0.09, [0.55, 0.56, 0.55], K.STEEL); k.box(s - 0.02, at(0.9), 0.92, 1.08, 0.012, 0.085, [0.95, 0.95, 0.92], K.REFLECT); }); }
  // high masts: a tall tapered pole on a footing, a ring of floodlights round its head
  for (const [side, off] of [[1, 0.5], [0, 0]]) every(N.MAST.step, N.MAST.step * off, (s) => { const d = side ? N.EDGE + N.MAST.out : N.FAR - N.MAST.out, g = land(s, d), H = N.MAST.h; k.drum(s, d, g - 0.4, g + 0.7, 0.75, CON, K.CONCRETE, 12); k.drum(s, d, g + 0.7, H * 0.5, 0.33, GALV, K.STEEL, 10, 0.24); k.drum(s, d, H * 0.5, H, 0.24, GALV, K.STEEL, 10, 0.13); k.drum(s, d, H - 0.6, H + 0.1, 0.42, POST, K.STEEL, 10);
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832, x = s + Math.cos(a) * 1.55, y = d + Math.sin(a) * 1.55; k.bar([s, d, H - 0.25], [x, y, H - 0.1], 0.06, POST, K.STEEL); k.box(x, y, H - 0.12, H + 0.24, 0.46, 0.46, [0.30, 0.31, 0.32], K.STEEL); k.box(x, y, H - 0.19, H - 0.12, 0.36, 0.36, [1, 0.90, 0.72], K.LENS); } });
  for (const o of inside(ci, N.DECKS)) deck(k, o); for (const o of inside(ci, N.FLYS)) flyover(k, o); for (const o of inside(ci, N.GANTRIES)) gantry(k, o);
  return k.done();
}
/** A road overhead: concrete beams side by side on round columns, a slab, solid parapets. */
function deck(k, { s, half }) {
  const a = -46, b = 26.5, mid = (a + b) / 2, w = b - a, n = Math.round(half * 2 / 2.3), DIM = CON.map((x) => x * 0.82);
  for (let i = 0; i < n; i++) { const x = s - half + 0.6 + i * (2 * half - 1.2) / (n - 1); k.box(x, mid, N.UNDER + 0.12, N.UNDER + 0.95, 0.22, w, DIM, K.CONCRETE); k.box(x, mid, N.UNDER, N.UNDER + 0.16, 0.62, w, DIM, K.CONCRETE); }
  k.box(s, mid, N.UNDER + 0.95, N.UNDER + 1.25, 2 * half, w, CON, K.CONCRETE); for (const g of [-1, 1]) { k.box(s + g * (half - 0.14), mid, N.UNDER + 0.86, N.OVER + 0.62, 0.28, w, CON, K.CONCRETE); k.box(s + g * (half - 0.05), mid, N.OVER + 0.40, N.OVER + 0.62, 0.30, w, CON, K.CONCRETE); }
  const rows = Math.max(2, Math.round(half * 2 / 6)); for (const d of [M, 13.4, FARM - 13.4]) { for (let i = 0; i < rows; i++) k.drum(s - half + 1.5 + i * (2 * half - 3) / (rows - 1), d, -0.6, N.UNDER - 0.8, 0.42, CON, K.PIER, 14); k.box(s, d, N.UNDER - 0.82, N.UNDER, 2 * half - 0.4, 0.95, CON, K.CONCRETE); }
}
/** One ramp of an interchange, sweeping over everything on tall single columns: a hollow box girder with a thin wing each side. */
function flyover(k, o) {
  const W = 4.9, at = (d) => { const p = N.fly(o, d), q = N.fly(o, d + 1), r = N.fly(o, d - 1), x = (q[0] - r[0]) / 2, l = Math.hypot(x, 1); return { s: p[0], h: p[1], d, ns: 1 / l, nd: -x / l }; }, P = (p, x, h) => [p.s + p.ns * x, p.d + p.nd * x, p.h + h], N3 = (p, x, z) => { const l = Math.hypot(x, z) || 1; return [p.ns * x / l, p.nd * x / l, z / l]; };
  const SEC = [[-W, 0.95], [-W - 0.12, 0.95], [-W - 0.12, -0.30], [-2.5, -0.62], [-1.9, -2.15], [1.9, -2.15], [2.5, -0.62], [W + 0.12, -0.30], [W + 0.12, 0.95], [W, 0.95], [W - 0.25, 0], [-W + 0.25, 0], [-W, 0.95]], STEP1 = 8;
  for (let d = M - o.reach; d < M + o.reach - 1; d += STEP1) { const a = at(d), b = at(d + STEP1); for (let i = 0; i < SEC.length - 1; i++) { const [x0, h0] = SEC[i], [x1, h1] = SEC[i + 1], nx = -(h1 - h0), nz = x1 - x0; k.quad(P(a, x0, h0), P(a, x1, h1), P(b, x1, h1), P(b, x0, h0), N3(a, -nx, -nz), CON, K.CONCRETE); } }
  // columns: in the median where it crosses, then every 38 m, flared at the top
  for (const g of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) { const d = g === 0 ? M : g > 0 ? 17 + (g - 1) * 38 : FARM - 17 + (g + 1) * 38; if (Math.abs(d - M) > o.reach - 20) continue; const p = at(d), top = p.h - 2.15; if (top < 1.5) continue; const lo = g ? land(p.s, d) - 0.5 : 0; k.drum(p.s, d, lo, top - 1.6, g ? 1.05 : 0.85, CON, K.PIER, 16); k.drum(p.s, d, top - 1.6, top, g ? 1.05 : 0.85, CON, K.PIER, 16, 1.85); if (!g) k.drum(p.s, d, 0, 1.2, 1.0, WALL, K.JERSEY, 14); }
}
/** A steel truss across this side of the road, the signs hang on its near face (see signChunk). */
function gantry(k, { s }) {
  const a = M, b = 12.0, h0 = 6.9, h1 = 8.3, l = 1.2, c = [0.42, 0.43, 0.44]; for (const x of [-l / 2, l / 2]) { for (const h of [h0, h1]) k.bar([s + x, a, h], [s + x, b, h], 0.13, c, K.STEEL); for (let i = 0; i < 12; i++) { const p = a + (b - a) * i / 12, q = a + (b - a) * (i + 1) / 12; k.bar([s + x, p, i % 2 ? h0 : h1], [s + x, q, i % 2 ? h1 : h0], 0.07, c, K.STEEL); k.bar([s + x, q, h0], [s + x, q, h1], 0.06, c, K.STEEL); } } for (let i = 0; i <= 12; i++) { const p = a + (b - a) * i / 12; for (const h of [h0, h1]) k.bar([s - l / 2, p, h], [s + l / 2, p, h], 0.06, c, K.STEEL); }
  for (const x of [-l / 2, l / 2]) { k.drum(s + x, b, -0.3, h1 + 0.2, 0.15, c, K.STEEL, 10); k.drum(s + x, a, 1.0, h1 + 0.2, 0.13, c, K.STEEL, 10); } k.box(s, b, -0.3, 0.6, 2.1, 0.9, CON, K.CONCRETE);
}
export const PANEL = [6.4, 3.2];
/** The faces of the overhead signs, with their place in the picture in aCol: u, v. */
export function signChunk(ci) {
  const k = new Skin(ci); let any = false; for (const o of inside(ci, N.GANTRIES)) o.panels.forEach((p, i) => { any = true; const c = o.panels.length < 2 ? 2 : i ? 6.0 : -3.6, cell = p.cell, x = cell % 2 / 2, y = Math.floor(cell / 2) / N_ROWS, s = o.s - 0.78, [w, h] = PANEL, b = 5.75, v = [[c - w / 2, b, x, y + 1 / N_ROWS], [c + w / 2, b, x + 0.5, y + 1 / N_ROWS], [c + w / 2, b + h, x + 0.5, y], [c - w / 2, b + h, x, y]].map(([d, z, u, q]) => k.v(s, d, z, [-1, 0, 0], [u, q, 0], 0)); k.ix.push(v[0], v[1], v[2], v[0], v[2], v[3]); });
  return any ? k.done() : null;
}
let cells = 0; for (const g of N.GANTRIES) for (const p of g.panels) p.cell = cells++; export const N_ROWS = Math.ceil(cells / 2);
