// ---------------------------------------------------------------------------
// The solid things along the Autobahn, 200 m at a time: road, grass and banks,
// double guardrails, reflector posts, noise walls, bridges, signs.
// Every point is given as metres along the road, across it and above it.
// ---------------------------------------------------------------------------
import * as R from './road.js';
import * as N from './autobahn.js';
import { Skin, CHUNK } from './build-dallas.js';

const E = R.BAHN, M = N.MEDIAN, TURN = 2 * M, UP = [0, 0, 1];
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wave = (s, n, p) => Math.sin(N.wrap(s) / E.len * 6.28318 * n + p);
/** Height of the land beside the road: a shallow ditch, a bank the hedges stand on, then ground that goes on rising under the trees. */
export function land(s, d) {
  const e = N.beyond(d); if (e < 0) return d < N.GRASS && d > TURN - N.GRASS ? 0.05 + 0.05 * smooth(1.6 - Math.abs(d - M), 0, 1.4) : 0; const g = d > M ? 1.7 : 0, high = 1.7 + 0.6 * wave(s, 37, g) + 0.45 * wave(s, 61, g * 2 + 1);
  let h = -0.03 - 0.34 * smooth(e, 1.3, 2.7) * (1 - smooth(e, 2.8, 4.4)) + high * smooth(e, 3.4, 8.2) + smooth(e, 10, 60) * (2.6 + 1.6 * wave(s, 19, g + 2)) + smooth(e, 60, 240) * (7 + 5 * wave(s, 11, g * 3)) + 0.12 * Math.sin(s * 0.9 + e) * smooth(e, 5, 9);
  for (const k of N.DECKS) { const x = Math.abs(N.wrap(s - k.s + E.len / 2) - E.len / 2) - k.half; if (x < 24) h = Math.max(h, N.OVER * smooth(e, 2.6, 11) * (1 - smooth(x, 0.5, 24))); }
  return h;
}
/** Kinds understood by the shader of the solid things. */
export const K = { PLAIN: 0, STEEL: 1, REFLECT: 2, CONCRETE: 4, PIER: 5, POST: 6, WALL: 7, BEACON: 8 };
const CON = [0.30, 0.30, 0.29], GALV = [0.50, 0.52, 0.55], BAR = [0.34, 0.355, 0.37], TONE = { green: [0.040, 0.125, 0.085], grey: [0.185, 0.185, 0.180] };
const inside = (ci, list, s = (x) => x.s) => list.filter((x) => s(x) >= ci * CHUNK && s(x) < (ci + 1) * CHUNK);

const OURS = [N.GRASS, -7.5, -3.75, 0, 3.75, 7.5, N.EDGE];
export function roadChunk(ci) { const k = new Skin(ci, E); k.sweep(() => OURS.map((d) => [d, 0, UP]), [1, 1, 1], 0); k.sweep(() => OURS.map((d) => [TURN - d, 0, UP]), [1, 1, 1], 0); return k.done(); }
const ACROSS = [0, 0.7, 1.4, 2.1, 2.8, 3.6, 4.6, 5.8, 7, 8.4, 10.5, 14, 19, 26, 36, 50, 70, 96, 132, 180, 245, 330], MID = [N.GRASS, -9.2, -10.4, M, TURN + 10.4, TURN + 9.2, TURN - N.GRASS];
export function landChunk(ci) {
  const k = new Skin(ci, E), slope = (s, d) => { const a = land(s, d + 0.4) - land(s, d - 0.4), b = (land(s + 1, d) - land(s - 1, d)) / 2, l = Math.hypot(a / 0.8, b, 1); return [-b / l, -a / 0.8 / l, 1 / l]; };
  for (const g of [0, 1]) k.sweep((s) => ACROSS.map((a) => { const d = g ? N.EDGE + a : N.FAR - a; return [d, a ? land(s, d) : 0, slope(s, d)]; }), [1, 1, 1], 0, 10); k.sweep((s) => MID.map((d, i) => [d, i && i < MID.length - 1 ? land(s, d) : 0, UP]), [1, 1, 1], 0, 10); return k.done();
}

// one W-beam, folds and all: [out from the post, height above its lower edge]
const W = [[0.012, 0], [0.012, 0.028], [0.082, 0.068], [0.082, 0.105], [0.014, 0.140], [0.014, 0.170], [0.082, 0.205], [0.082, 0.242], [0.012, 0.282], [0.012, 0.310]], BEAMS = [0.31, 0.645];
export function steelChunk(ci) {
  const k = new Skin(ci, E), s0 = ci * CHUNK, s1 = s0 + CHUNK, every = (step, from, fn) => { for (let s = Math.ceil((s0 - from) / step) * step + from; s < s1; s += step) fn(s); }, atBridge = (s) => N.DECKS.some((o) => Math.abs(o.s - s) < o.half + 2);
  // four rails, two beams each: both sides of the grass, both edges. g: which way its face looks.
  for (const [d, g] of [[N.RAIL, -1], [N.LEFT, 1], [TURN - N.LEFT, -1], [TURN - N.RAIL, 1]]) {
    for (const b of BEAMS) for (let j = 0; j < W.length - 1; j++) { const [x0, h0] = W[j], [x1, h1] = W[j + 1], l = Math.hypot(x1 - x0, h1 - h0), n = [0, g * (h1 - h0) / l, (x0 - x1) / l]; k.sweep(() => [[d + g * (x0 - 0.08), b + h0, n], [d + g * (x1 - 0.08), b + h1, n]], GALV, K.STEEL, 10); }
    every(4, 2, (s) => { k.box(s, d - g * 0.17, -0.3, 0.97, 0.06, 0.10, BAR, K.STEEL); });
    every(16, 6, (s) => k.box(s, d - g * 0.02, 0.60, 0.65, 0.02, 0.07, [1, 0.62, 0.10], K.REFLECT));
  }
  // reflector posts: white, a black slanted band, a reflector in it
  every(N.POSTS, 12.5, (s) => { if (atBridge(s)) return; for (const d of [N.RAIL + 0.42, TURN - N.RAIL - 0.42]) { const g = land(s, d); k.box(s, d, g - 0.1, 1.12, 0.10, 0.13, [0.62, 0.63, 0.62], K.POST); k.box(s - 0.055, d, 0.86, 1.0, 0.012, 0.055, [0.95, 0.96, 0.95], K.REFLECT); } });
  every(1000, 640, (s) => { const d = N.RAIL + 0.95; k.box(s, d, -0.2, 1.55, 0.34, 0.34, [0.75, 0.22, 0.02], K.PLAIN); k.box(s, d, 1.55, 1.66, 0.38, 0.38, [0.55, 0.16, 0.02], K.PLAIN); });
  every(12, 3, (s) => { if (s > N.WORKS[0] && s < N.WORKS[1]) k.box(s, N.RAIL + 0.03, 0.98, 1.92, 0.04, 0.24, [0.8, 0.8, 0.8], K.BEACON); });
  for (const w of N.WALLS) wall(k, w, s0, s1); for (const o of inside(ci, N.DECKS)) bridge(k, o); for (const o of inside(ci, N.GANTRIES)) gantry(k, o);
  for (const o of inside(ci, N.BOARDS)) { const d = N.RAIL + (o.what.length === 3 ? 3.0 : 1.35); for (const x of o.what.length === 3 ? [-1.1, 1.1] : [0]) k.drum(o.s, d + x, land(o.s, d + x) - 0.3, o.what.length === 3 ? 4.3 : 3.2, 0.045, BAR, K.STEEL, 7); }
  return k.done();
}
/** Panels between steel posts, on a concrete foot. */
function wall(k, { a, b, side, tone, h }, s0, s1) {
  const from = Math.max(a, s0), to = Math.min(b, s1); if (from >= to) return; const D = (e) => (side > 0 ? N.EDGE + e : N.FAR - e), d = D(3.1), n = [0, -side, 0], c = TONE[tone], top = (s) => h * Math.min(1, 0.45 + Math.min(s - a, b - s) / 40);
  for (let s = from; s < to; s += 5) { const e = Math.min(to, s + 5), h0 = top(s), h1 = top(e); k.quad([s, d, -0.6], [e, d, -0.6], [e, d, 0.45], [s, d, 0.45], n, CON, K.CONCRETE); k.quad([s, d, 0.45], [e, d, 0.45], [e, d, h1], [s, d, h0], n, c, K.WALL); k.box(s, D(3.05), -0.4, h0 + 0.06, 0.16, 0.16, BAR, K.STEEL); }
}
/** A clean concrete bridge: one shallow slab on slim round columns, a railing on top. */
function bridge(k, { s, half }) {
  const a = TURN - 27, b = 27, mid = (a + b) / 2, w = b - a, y = N.UNDER, L = half - 1.1;
  k.quad([s - L, a, y], [s + L, a, y], [s + L, b, y], [s - L, b, y], [0, 0, -1], CON, K.CONCRETE); for (const g of [-1, 1]) { k.quad([s + g * L, a, y], [s + g * L, b, y], [s + g * half, b, y + 0.62], [s + g * half, a, y + 0.62], [g * 0.5, 0, -0.86], CON, K.CONCRETE); k.box(s + g * (half + 0.02), mid, y + 0.62, N.OVER + 0.28, 0.26, w, [0.36, 0.36, 0.35], K.CONCRETE); k.box(s + g * half, mid, N.OVER + 1.30, N.OVER + 1.36, 0.07, w, BAR, K.STEEL); k.box(s + g * half, mid, N.OVER + 0.78, N.OVER + 0.81, 0.04, w, BAR, K.STEEL); for (let d = a; d <= b; d += 1.8) k.box(s + g * half, d, N.OVER + 0.2, N.OVER + 1.32, 0.05, 0.05, BAR, K.STEEL); }
  k.box(s, mid, y + 0.6, N.OVER, 2 * half, w, CON, K.CONCRETE); const n = half > 6 ? 3 : 2; for (const d of [M, 14.6, TURN - 14.6]) for (let i = 0; i < n; i++) k.drum(s + (i - (n - 1) / 2) * (half * 0.95), d, -0.6, y, 0.38, CON, K.PIER, 16);
}
/** One slim steel portal across our side, the signs hang on its near face (see signChunk). */
function gantry(k, { s }) { const a = M, b = N.RAIL + 1.5; k.box(s, (a + b) / 2, 7.55, 8.15, 0.55, b - a, BAR, K.STEEL); for (const d of [a, b]) { k.box(s, d, -0.3, 8.15, 0.42, 0.42, BAR, K.STEEL); k.box(s, d, -0.3, 0.35, 1.0, 1.0, CON, K.CONCRETE); } for (let d = a + 1.6; d < b; d += 2.2) k.box(s - 0.32, d, 5.7, 8.3, 0.08, 0.08, BAR, K.STEEL); }

export const COLS = 2; let cells = 0; for (const g of N.GANTRIES) for (const p of g.panels) p.cell = cells++; for (const b of N.BOARDS) b.cell = cells++; export const N_ROWS = Math.ceil(cells / COLS);
/** The faces of the signs, with their place in the picture in aCol: u, v. */
export function signChunk(ci) {
  const k = new Skin(ci, E); let any = false; const put = (cell, s, c, w, h, b, part = 1) => { any = true; const x = cell % COLS / COLS, y = Math.floor(cell / COLS) / N_ROWS, i = [[c - w / 2, b, x, y + 1 / N_ROWS], [c + w / 2, b, x + part / COLS, y + 1 / N_ROWS], [c + w / 2, b + h, x + part / COLS, y], [c - w / 2, b + h, x, y]].map(([d, z, u, q]) => k.v(s, d, z, [-1, 0, 0], [u, q, 0], 0)); k.ix.push(i[0], i[1], i[2], i[0], i[2], i[3]); };
  for (const o of inside(ci, N.GANTRIES)) o.panels.forEach((p, i) => put(p.cell, o.s - 0.38, i ? 6.2 : o.panels.length < 2 ? 0 : -2.4, 7.0, 3.5, 5.55));
  for (const o of inside(ci, N.BOARDS)) if (o.what.length === 3) put(o.cell, o.s - 0.06, N.RAIL + 3.0, 4.6, 2.3, 2.1); else put(o.cell, o.s - 0.06, N.RAIL + 1.35, 1.25, 1.25, 2.05, 0.5);
  return any ? k.done() : null;
}
